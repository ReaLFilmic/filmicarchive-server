# critics.py — IMDb · 메타크리틱 · 로튼토마토 통합 조회 블루프린트
#
# OMDb API 는 신작·비영어권·일부 작품에서 로튼토마토 점수를 누락하는 경우가 많습니다.
# 서버에서 OMDb 조회 + TMDB 영문 제목 보완 + Rotten Tomatoes 직접 조회(검색/상세 JSON)를
# 조합하고 메모리 캐싱해 빠르고 안정적으로 평론가/관객 점수를 반환합니다.

import html as _html
import json
import os
import re
import concurrent.futures
import threading
import time
import unicodedata
from urllib.parse import quote_plus

import requests
from flask import Blueprint, jsonify, request

bp = Blueprint("critics", __name__)

DEFAULT_OMDB_KEY = os.environ.get("OMDB_API_KEY") or "b81b71a0"
DEFAULT_TMDB_KEY = os.environ.get("TMDB_API_KEY") or "e53ea7068757d4d6b5cc2304714492d9"

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
_RT_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.rottentomatoes.com/",
}

_CACHE = {}           # cache_key -> (expires_at, data_dict)
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 1500

_SESSION = requests.Session()


def _cache_get(key):
    now = time.time()
    with _CACHE_LOCK:
        hit = _CACHE.get(key)
        if not hit:
            return None
        exp, data = hit
        if now > exp:
            _CACHE.pop(key, None)
            return None
        return dict(data)


def _cache_set(key, data, ttl):
    now = time.time()
    with _CACHE_LOCK:
        if len(_CACHE) >= _CACHE_MAX:
            # 만료된 항목 우선 정리 후 오래된 항목 일부 제거
            expired = [k for k, (e, _) in _CACHE.items() if now > e]
            for k in expired:
                _CACHE.pop(k, None)
            if len(_CACHE) >= _CACHE_MAX:
                for k in list(_CACHE.keys())[:200]:
                    _CACHE.pop(k, None)
        _CACHE[key] = (now + ttl, dict(data))


def _norm_title(s):
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", str(s))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "", s)


def _slugify(title):
    if not title:
        return ""
    s = unicodedata.normalize("NFKD", str(title))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ").replace("'", "")
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def _safe_int(val, lo=0, hi=100):
    if val is None:
        return None
    m = re.search(r"(\d{1,3})", str(val))
    if not m:
        return None
    n = int(m.group(1))
    return n if lo <= n <= hi else None


def _safe_float(val, lo=0.0, hi=10.0):
    if val is None:
        return None
    m = re.search(r"(\d+(?:\.\d+)?)", str(val))
    if not m:
        return None
    f = float(m.group(1))
    return round(f, 1) if lo <= f <= hi else None


def _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=4.5):
    """TMDB 영문 메타데이터(영문 제목 · 원제 · 개봉연도 · IMDb ID)를 조회합니다."""
    if not tmdb_id or not tmdb_key:
        return {}
    url = "https://api.themoviedb.org/3/movie/%s" % tmdb_id
    params = {"language": "en-US", "append_to_response": "external_ids"}
    headers = {"User-Agent": _UA}
    if len(tmdb_key) > 80 or tmdb_key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + tmdb_key
    else:
        params["api_key"] = tmdb_key
    try:
        r = _SESSION.get(url, params=params, headers=headers, timeout=timeout)
        if not r.ok:
            return {}
        d = r.json()
        ext = d.get("external_ids") or {}
        return {
            "imdb_id": d.get("imdb_id") or ext.get("imdb_id") or "",
            "en_title": (d.get("title") or "").strip(),
            "orig_title": (d.get("original_title") or "").strip(),
            "year": str(d.get("release_date") or "")[:4],
        }
    except Exception:
        return {}


def _fetch_omdb(imdb_id, en_title, year, omdb_key, timeout=4.5):
    """OMDb API 조회 (IMDb ID 우선, 없으면 영문 제목+연도 폴백)."""
    if not omdb_key:
        return {}
    params = {"apikey": omdb_key, "tomatoes": "true"}
    if imdb_id and re.match(r"^tt\d+$", imdb_id):
        params["i"] = imdb_id
    elif en_title:
        params["t"] = en_title
        if year and re.match(r"^\d{4}$", str(year)):
            params["y"] = str(year)
    else:
        return {}
    try:
        r = _SESSION.get("https://www.omdbapi.com/", params=params, timeout=timeout)
        if not r.ok:
            return {}
        d = r.json()
        if not d or d.get("Response") == "False":
            return {}
        ratings = d.get("Ratings") or []
        rt_row = next((x for x in ratings if x and x.get("Source") == "Rotten Tomatoes"), None)
        mc_row = next((x for x in ratings if x and x.get("Source") == "Metacritic"), None)
        im_row = next((x for x in ratings if x and x.get("Source") == "Internet Movie Database"), None)

        meta = _safe_int(d.get("Metascore")) if d.get("Metascore") not in (None, "N/A") else None
        if meta is None and mc_row:
            meta = _safe_int(mc_row.get("Value"))

        rt = _safe_int(rt_row.get("Value")) if rt_row else None
        if rt is None and d.get("tomatoMeter") not in (None, "N/A"):
            rt = _safe_int(d.get("tomatoMeter"))

        rt_aud = _safe_int(d.get("tomatoUserMeter")) if d.get("tomatoUserMeter") not in (None, "N/A") else None

        imdb = _safe_float(d.get("imdbRating")) if d.get("imdbRating") not in (None, "N/A") else None
        if imdb is None and im_row:
            imdb = _safe_float(im_row.get("Value"))

        turl = str(d.get("tomatoURL") or "").strip()
        if not turl.startswith("http"):
            turl = ""

        yr_m = re.search(r"(\d{4})", str(d.get("Year") or ""))
        return {
            "imdb_id": d.get("imdbID") or imdb_id or "",
            "en_title": str(d.get("Title") or "").strip(),
            "year": yr_m.group(1) if yr_m else "",
            "imdb": imdb,
            "meta": meta,
            "rt": rt,
            "rt_audience": rt_aud,
            "rt_url": turl,
        }
    except Exception:
        return {}


def _parse_rt_movie_html(page_html, target_year=None):
    """Rotten Tomatoes 작품 상세 HTML 에서 평론가 점수 · 관객 점수 · 인증 여부 · 연도를 추출합니다."""
    if not page_html:
        return None

    # 1) 연도 검증용 추출 (다른 동명 작품 오매칭 방지)
    page_years = set()
    for m in re.finditer(r'"(?:datePublished|dateCreated|releaseYear)"\s*:\s*"?(\d{4})', page_html):
        page_years.add(int(m.group(1)))
    for m in re.finditer(r'<rt-text[^>]*slot="metadataProp"[^>]*>\s*(\d{4})\s*</rt-text>', page_html):
        page_years.add(int(m.group(1)))
    if not page_years:
        m_t = re.search(r"<title[^>]*>([^<]+)</title>", page_html, re.I)
        if m_t:
            for ym in re.findall(r"\b(19\d\d|20\d\d)\b", m_t.group(1)):
                page_years.add(int(ym))

    if target_year and page_years:
        try:
            ty = int(str(target_year)[:4])
            if not any(abs(py - ty) <= 2 for py in page_years):
                return None
        except ValueError:
            pass

    rt = None
    rt_aud = None
    certified = False

    # 2) <script id="media-scorecard-json" type="application/json">
    m_sc = re.search(
        r'<script[^>]+id=["\']media-scorecard-json["\'][^>]*>(.*?)</script>',
        page_html,
        re.S | re.I,
    )
    if m_sc:
        try:
            sc = json.loads(m_sc.group(1).strip())
            cs = sc.get("criticsScore") or {}
            aus = sc.get("audienceScore") or {}
            if rt is None:
                rt = _safe_int(cs.get("score") or cs.get("scorePercent"))
            if rt_aud is None:
                rt_aud = _safe_int(aus.get("score") or aus.get("scorePercent"))
            certified = bool(cs.get("certified"))
        except Exception:
            pass

    # 3) <script type="application/ld+json">
    if rt is None:
        for m_ld in re.finditer(
            r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
            page_html,
            re.S | re.I,
        ):
            try:
                ld = json.loads(m_ld.group(1).strip())
                objs = ld if isinstance(ld, list) else [ld]
                for obj in objs:
                    if not isinstance(obj, dict):
                        continue
                    ar = obj.get("aggregateRating")
                    if isinstance(ar, dict) and ar.get("ratingValue") is not None:
                        val = _safe_int(ar.get("ratingValue"))
                        if val is not None:
                            rt = val
                            break
                if rt is not None:
                    break
            except Exception:
                continue

    # 4) <rt-text slot="criticsScore"> / <score-board-deprecated tomatometerscore="..."> / JSON regex
    if rt is None:
        for pat in (
            r'<rt-text[^>]*slot=["\']criticsScore["\'][^>]*>\s*(\d{1,3})\s*%',
            r'tomatometerscore=["\'](\d{1,3})["\']',
            r'"criticsScore"\s*:\s*\{[^}]*"score"\s*:\s*"?(\d{1,3})"?',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                rt = _safe_int(m.group(1))
                if rt is not None:
                    break

    if rt_aud is None:
        for pat in (
            r'<rt-text[^>]*slot=["\']audienceScore["\'][^>]*>\s*(\d{1,3})\s*%',
            r'audiencescore=["\'](\d{1,3})["\']',
            r'"audienceScore"\s*:\s*\{[^}]*"score"\s*:\s*"?(\d{1,3})"?',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                rt_aud = _safe_int(m.group(1))
                if rt_aud is not None:
                    break

    if rt is None and rt_aud is None:
        return None
    return {"rt": rt, "rt_audience": rt_aud, "rt_certified": certified}


def _parse_rt_search_html(search_html, en_title, target_year=None):
    """Rotten Tomatoes /search 결과 HTML 에서 가장 일치하는 영화의 점수와 상세 주소를 찾습니다."""
    if not search_html:
        return None
    target_norm = _norm_title(en_title)
    ty = None
    if target_year and re.match(r"^\d{4}$", str(target_year)):
        ty = int(str(target_year))

    best = None
    best_rank = -999

    for m in re.finditer(r"<search-page-media-row([^>]*)>(.*?)</search-page-media-row>", search_html, re.S | re.I):
        attrs = m.group(1)
        body = m.group(2)

        # 영화(/m/...)만 대상 (TV 쇼 /tv/... 제외)
        m_href = re.search(r'href=["\'](https?://www\.rottentomatoes\.com/m/[a-z0-9_\-]+|/m/[a-z0-9_\-]+)["\']', body, re.I)
        if not m_href:
            continue
        href = m_href.group(1)
        if href.startswith("/"):
            href = "https://www.rottentomatoes.com" + href

        m_yr = re.search(r'releaseyear=["\'](\d{4})["\']', attrs, re.I)
        ry = int(m_yr.group(1)) if m_yr else None

        m_sc = re.search(r'tomatometerscore=["\'](\d{1,3})["\']', attrs, re.I)
        sc = _safe_int(m_sc.group(1)) if m_sc else None

        m_name = re.search(r'slot=["\']title["\'][^>]*>(.*?)</a>', body, re.S | re.I)
        if not m_name:
            m_name = re.search(r"<a[^>]+href=[\"'][^\"']*/m/[^\"']+[\"'][^>]*>(.*?)</a>", body, re.S | re.I)
        row_title = _html.unescape(re.sub(r"<[^>]+>", "", m_name.group(1))).strip() if m_name else ""
        row_norm = _norm_title(row_title)

        rank = 0
        if target_norm and row_norm:
            if row_norm == target_norm:
                rank += 120
            elif target_norm in row_norm or row_norm in target_norm:
                rank += 50
            else:
                rank -= 40
        if ty and ry:
            diff = abs(ty - ry)
            if diff == 0:
                rank += 90
            elif diff == 1:
                rank += 60
            elif diff == 2:
                rank += 15
            else:
                rank -= 120
        if sc is not None:
            rank += 15

        if rank > best_rank:
            best_rank = rank
            best = {"rt": sc, "rt_url": href, "year": ry, "title": row_title}

    if best and best_rank >= 30:
        return best
    return None


def _fetch_rt_direct(en_title, year="", known_url=""):
    """Rotten Tomatoes 에서 평론가/관객 점수를 직접 가져옵니다 (OMDb 누락 보완용)."""
    # 1) OMDb 가 알려준 tomatoURL 이 있으면 가장 먼저 조회
    if known_url and "rottentomatoes.com/m/" in known_url:
        try:
            r = _SESSION.get(known_url, headers=_RT_HEADERS, timeout=4.5)
            if r.ok:
                parsed = _parse_rt_movie_html(r.text, target_year=year)
                if parsed:
                    parsed["rt_url"] = known_url
                    return parsed
        except Exception:
            pass

    if not en_title:
        return {}

    # 2) Rotten Tomatoes 검색 페이지 조회 (단일 요청으로 점수 + 정확한 /m/ URL 확보)
    try:
        surl = "https://www.rottentomatoes.com/search?search=" + quote_plus(en_title)
        r = _SESSION.get(surl, headers=_RT_HEADERS, timeout=4.5)
        if r.ok:
            hit = _parse_rt_search_html(r.text, en_title, target_year=year)
            if hit:
                if hit.get("rt") is not None:
                    # 검색 행에서 이미 평론가 점수를 확보!
                    return {
                        "rt": hit["rt"],
                        "rt_audience": None,
                        "rt_certified": False,
                        "rt_url": hit["rt_url"],
                    }
                # 검색 행에 점수가 비어 있으면 해당 상세 페이지 조회 (관객 점수 포함)
                r2 = _SESSION.get(hit["rt_url"], headers=_RT_HEADERS, timeout=4.5)
                if r2.ok:
                    parsed = _parse_rt_movie_html(r2.text, target_year=year)
                    if parsed:
                        parsed["rt_url"] = hit["rt_url"]
                        return parsed
    except Exception:
        pass

    # 3) 슬러그 직접 프로브 폴백 (/m/title_year, /m/title)
    base_slug = _slugify(en_title)
    if not base_slug:
        return {}
    slugs = []
    if year and re.match(r"^\d{4}$", str(year)):
        slugs.append("%s_%s" % (base_slug, year))
    slugs.append(base_slug)
    no_art = re.sub(r"^(the|a|an)_", "", base_slug)
    if no_art and no_art != base_slug:
        slugs.append(no_art)

    for slug in slugs[:3]:
        u = "https://www.rottentomatoes.com/m/" + slug
        try:
            r = _SESSION.get(u, headers=_RT_HEADERS, timeout=4.0)
            if not r.ok:
                continue
            parsed = _parse_rt_movie_html(r.text, target_year=year)
            if parsed:
                parsed["rt_url"] = u
                return parsed
        except Exception:
            continue

    return {}


@bp.route("/api/critics", methods=["GET"])
def get_critics():
    imdb_id = (request.args.get("imdb_id") or "").strip()
    tmdb_id = (request.args.get("tmdb_id") or "").strip()
    en_title = (request.args.get("en") or "").strip()
    year = (request.args.get("year") or "").strip()[:4]
    omdb_key = (request.args.get("omdb_key") or DEFAULT_OMDB_KEY or "").strip()
    tmdb_key = (request.args.get("tmdb_key") or DEFAULT_TMDB_KEY or "").strip()

    if tmdb_id and not tmdb_id.isdigit():
        tmdb_id = ""
    if imdb_id and not re.match(r"^tt\d+$", imdb_id):
        imdb_id = ""

    if not imdb_id and not tmdb_id and not en_title:
        return jsonify({"error": "조회할 작품 정보가 필요합니다"}), 400

    ckey = "t:%s" % tmdb_id if tmdb_id else ("i:%s" % imdb_id if imdb_id else "q:%s:%s" % (_norm_title(en_title), year))
    cached = _cache_get(ckey)
    if cached is not None:
        return jsonify(cached)

    # 1) IMDb ID 또는 영문 제목이 없으면 TMDB 영문 정보 조회
    has_ascii_en = bool(en_title and re.search(r"[A-Za-z]", en_title))
    if tmdb_id and (not imdb_id or not has_ascii_en):
        tm = _fetch_tmdb_en(tmdb_id, tmdb_key)
        if tm.get("imdb_id") and not imdb_id:
            imdb_id = tm["imdb_id"]
        if tm.get("en_title"):
            en_title = tm["en_title"]
        elif tm.get("orig_title") and not en_title:
            en_title = tm["orig_title"]
        if tm.get("year") and not year:
            year = tm["year"]

    # 2) OMDb 조회 (IMDb · 메타크리틱 · 로튼토마토 1차)
    om = _fetch_omdb(imdb_id, en_title, year, omdb_key)
    if om.get("imdb_id") and not imdb_id:
        imdb_id = om["imdb_id"]
    if om.get("en_title"):
        en_title = om["en_title"]
    if om.get("year") and not year:
        year = om["year"]

    out = {
        "imdbId": imdb_id or None,
        "imdb": om.get("imdb"),
        "meta": om.get("meta"),
        "rt": om.get("rt"),
        "rtAudience": om.get("rt_audience"),
        "rtCertified": False,
        "rtUrl": om.get("rt_url") or None,
    }

    # 3) OMDb 에서 로튼토마토 점수가 비어 있으면 Rotten Tomatoes 직접 조회
    if out["rt"] is None:
        rt_hit = _fetch_rt_direct(en_title, year=year, known_url=om.get("rt_url") or "")
        if rt_hit.get("rt") is not None:
            out["rt"] = rt_hit["rt"]
        if rt_hit.get("rt_audience") is not None and out["rtAudience"] is None:
            out["rtAudience"] = rt_hit["rt_audience"]
        if rt_hit.get("rt_certified"):
            out["rtCertified"] = True
        if rt_hit.get("rt_url"):
            out["rtUrl"] = rt_hit["rt_url"]

    # 캐시 TTL: 로튼토마토까지 확보되면 24시간, 부분 확보 30분, 전부 없으면 5분
    if out["rt"] is not None:
        ttl = 86400
    elif out["imdb"] is not None or out["meta"] is not None or out["rtAudience"] is not None:
        ttl = 1800
    else:
        ttl = 300
    _cache_set(ckey, out, ttl)

    return jsonify(out)


def _lookup_meta_fast(tmdb_id, en_title, year, omdb_key, tmdb_key):
    """OMDb 중심 초고속 메타크리틱 · IMDb 조회 (홈 걸작 섹션 품질 필터 전용, RT 스크래핑 생략)."""
    tid = str(tmdb_id or "").strip()
    if tid and tid.isdigit():
        full = _cache_get("t:%s" % tid)
        if full is not None:
            return {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt")}
        mc_hit = _cache_get("mc:%s" % tid)
        if mc_hit is not None:
            return mc_hit

    en = str(en_title or "").strip()
    yr = str(year or "").strip()[:4]
    imdb_id = ""
    om = {}

    has_ascii = bool(en and re.search(r"[A-Za-z]", en))
    if has_ascii and re.match(r"^\d{4}$", yr):
        om = _fetch_omdb("", en, yr, omdb_key, timeout=2.4)

    if not om and tid and tid.isdigit() and tmdb_key:
        tm = _fetch_tmdb_en(tid, tmdb_key, timeout=2.4)
        imdb_id = tm.get("imdb_id") or ""
        if tm.get("en_title"):
            en = tm["en_title"]
        if tm.get("year") and not yr:
            yr = tm["year"]
        if imdb_id or en:
            om = _fetch_omdb(imdb_id, en, yr, omdb_key, timeout=2.4)

    res = {
        "meta": om.get("meta"),
        "imdb": om.get("imdb"),
        "rt": om.get("rt"),
    }
    if tid and tid.isdigit():
        ttl = 86400 if (res["meta"] is not None or res["imdb"] is not None) else 1800
        _cache_set("mc:%s" % tid, res, ttl)
    return res


@bp.route("/api/critics/batch", methods=["POST"])
def get_critics_batch():
    """여러 작품의 메타크리틱 · IMDb 점수를 병렬로 빠르게 조회합니다 (최대 30편)."""
    body = request.get_json(silent=True) or {}
    items = body.get("items")
    if not isinstance(items, list):
        return jsonify({"ok": True, "scores": {}})

    omdb_key = (body.get("omdb_key") or DEFAULT_OMDB_KEY or "").strip()
    tmdb_key = (body.get("tmdb_key") or DEFAULT_TMDB_KEY or "").strip()

    uniq = []
    seen = set()
    for it in items:
        if not isinstance(it, dict):
            continue
        tid = str(it.get("id") or "").strip()
        if not tid or not tid.isdigit() or tid in seen:
            continue
        seen.add(tid)
        uniq.append((tid, str(it.get("en") or "").strip(), str(it.get("year") or "").strip()[:4]))
        if len(uniq) >= 30:
            break

    scores = {}
    todo = []
    for tid, en, yr in uniq:
        full = _cache_get("t:%s" % tid)
        if full is not None:
            scores[tid] = {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt")}
            continue
        mc_hit = _cache_get("mc:%s" % tid)
        if mc_hit is not None:
            scores[tid] = mc_hit
            continue
        todo.append((tid, en, yr))

    if todo:
        workers = min(12, len(todo))
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
            futs = {
                ex.submit(_lookup_meta_fast, tid, en, yr, omdb_key, tmdb_key): tid
                for (tid, en, yr) in todo
            }
            for fut in concurrent.futures.as_completed(futs):
                tid = futs[fut]
                try:
                    scores[tid] = fut.result()
                except Exception:
                    scores[tid] = {"meta": None, "imdb": None, "rt": None}

    return jsonify({"ok": True, "scores": scores})
