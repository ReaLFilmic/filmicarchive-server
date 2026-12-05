# critics.py — IMDb · 메타크리틱 · 로튼토마토 초고속 통합 조회 블루프린트
#
# 최적화 아키텍처:
#   1) L1 메모리 캐시 (~0ms) + L2 PostgreSQL 영구 캐시 (critics_cache, 재시작/슬립 후에도 유지)
#   2) HTTPAdapter 커넥션 풀(32) + 동일 작품 동시 요청 병합(In-flight Deduplication)
#   3) TMDB + OMDb 병렬 호출 + 2단계 즉시 반환(fast=1: IMDb·메타크리틱 선표시 후 백그라운드 RT 보강)
#   4) RT 직접 보강 시 검색 + 대표 슬러그 병렬 조회로 최악 대기 시간 단축

import concurrent.futures
import html as _html
import json
import os
import re
import threading
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from urllib.parse import quote_plus

import requests
from requests.adapters import HTTPAdapter
from flask import Blueprint, jsonify, request

import db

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

_IMDB_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

_MC_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.metacritic.com/",
}

_CACHE = {}           # cache_key -> (expires_at, data_dict)
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 2400

_INFLIGHT = {}        # key -> threading.Event
_INFLIGHT_LOCK = threading.Lock()

_RT_BG_RUNNING = set()
_RT_BG_LOCK = threading.Lock()

_DB_READY = False
_DB_READY_LOCK = threading.Lock()

_SESSION = requests.Session()
_ADAPTER = HTTPAdapter(pool_connections=32, pool_maxsize=32, max_retries=0)
_SESSION.mount("https://", _ADAPTER)
_SESSION.mount("http://", _ADAPTER)


def _ensure_critics_table():
    global _DB_READY
    if _DB_READY:
        return True
    if not os.environ.get("DATABASE_URL"):
        return False
    with _DB_READY_LOCK:
        if _DB_READY:
            return True
        try:
            with db.connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS critics_cache (
                          cache_key  TEXT PRIMARY KEY,
                          payload    JSONB NOT NULL,
                          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                          expires_at TIMESTAMPTZ NOT NULL
                        )
                        """
                    )
                conn.commit()
            _DB_READY = True
            return True
        except Exception:
            return False


def _ram_get(key):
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


def _ram_set(key, data, ttl):
    now = time.time()
    with _CACHE_LOCK:
        if len(_CACHE) >= _CACHE_MAX:
            expired = [k for k, (e, _) in _CACHE.items() if now > e]
            for k in expired:
                _CACHE.pop(k, None)
            if len(_CACHE) >= _CACHE_MAX:
                for k in list(_CACHE.keys())[:300]:
                    _CACHE.pop(k, None)
        _CACHE[key] = (now + ttl, dict(data))


def _db_get_one(key):
    if not _ensure_critics_table():
        return None
    try:
        with db.connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT payload FROM critics_cache WHERE cache_key = %s AND expires_at > now()",
                    (key,),
                )
                row = cur.fetchone()
        if not row or not row[0]:
            return None
        val = row[0]
        if isinstance(val, str):
            val = json.loads(val)
        return dict(val) if isinstance(val, dict) else None
    except Exception:
        return None


def _db_get_many(keys):
    if not keys or not _ensure_critics_table():
        return {}
    try:
        with db.connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT cache_key, payload FROM critics_cache WHERE cache_key = ANY(%s) AND expires_at > now()",
                    (list(keys),),
                )
                rows = cur.fetchall()
        out = {}
        for k, val in rows:
            if isinstance(val, str):
                try:
                    val = json.loads(val)
                except Exception:
                    continue
            if isinstance(val, dict):
                out[k] = dict(val)
        return out
    except Exception:
        return {}


def _db_set_one(key, data, ttl_sec):
    if not _ensure_critics_table():
        return
    try:
        exp = datetime.now(timezone.utc) + timedelta(seconds=int(ttl_sec))
        raw = json.dumps(data, ensure_ascii=False)
        with db.connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO critics_cache (cache_key, payload, updated_at, expires_at)
                    VALUES (%s, %s::jsonb, now(), %s)
                    ON CONFLICT (cache_key) DO UPDATE
                    SET payload = EXCLUDED.payload,
                        updated_at = now(),
                        expires_at = EXCLUDED.expires_at
                    """,
                    (key, raw, exp),
                )
            conn.commit()
    except Exception:
        pass


def _cache_get(key):
    hit = _ram_get(key)
    if hit is not None:
        return hit
    db_hit = _db_get_one(key)
    if db_hit is not None:
        _ram_set(key, db_hit, 3600)
        return db_hit
    return None


def _cache_set(key, data, ram_ttl, db_ttl=None):
    _ram_set(key, data, ram_ttl)
    if db_ttl is None:
        db_ttl = ram_ttl
    if db_ttl >= 600:
        threading.Thread(target=_db_set_one, args=(key, dict(data), db_ttl), daemon=True).start()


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


def _mc_slugify(title):
    if not title:
        return ""
    s = unicodedata.normalize("NFKD", str(title))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ").replace("'", "").replace("’", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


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


def _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=2.8):
    """TMDB 영문 메타데이터(영문 제목 · 원제 · 개봉연도 · IMDb ID)를 빠르게 조회합니다."""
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


def _fetch_omdb(imdb_id, en_title, year, omdb_key, timeout=2.8):
    """OMDb API 조회 (IMDb ID 우선, 없으면 영문 제목+연도 폴백)."""
    if not omdb_key:
        return {}
    params = {"apikey": omdb_key, "tomatoes": "true"}
    by_title = False
    if imdb_id and re.match(r"^tt\d+$", imdb_id):
        params["i"] = imdb_id
    elif en_title:
        by_title = True
        params["t"] = en_title
        params["type"] = "movie"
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
        if by_title and str(d.get("Type") or "").lower() not in ("", "movie"):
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


def _probe_rt_url(url, year=""):
    try:
        r = _SESSION.get(url, headers=_RT_HEADERS, timeout=3.0)
        if not r.ok:
            return None
        parsed = _parse_rt_movie_html(r.text, target_year=year)
        if parsed:
            parsed["rt_url"] = url
            return parsed
    except Exception:
        pass
    return None


def _probe_rt_search(en_title, year=""):
    try:
        surl = "https://www.rottentomatoes.com/search?search=" + quote_plus(en_title)
        r = _SESSION.get(surl, headers=_RT_HEADERS, timeout=3.0)
        if not r.ok:
            return None
        hit = _parse_rt_search_html(r.text, en_title, target_year=year)
        if not hit:
            return None
        if hit.get("rt") is not None:
            return {
                "rt": hit["rt"],
                "rt_audience": None,
                "rt_certified": False,
                "rt_url": hit["rt_url"],
            }
        return _probe_rt_url(hit["rt_url"], year=year)
    except Exception:
        return None


def _fetch_rt_direct(en_title, year="", known_url=""):
    """Rotten Tomatoes 에서 평론가/관객 점수를 병렬 고속 조회합니다 (최대 ~3.5초)."""
    if known_url and "rottentomatoes.com/m/" in known_url:
        hit = _probe_rt_url(known_url, year=year)
        if hit:
            return hit

    if not en_title:
        return {}

    base_slug = _slugify(en_title)
    slugs = []
    if base_slug:
        if year and re.match(r"^\d{4}$", str(year)):
            slugs.append("https://www.rottentomatoes.com/m/%s_%s" % (base_slug, year))
        slugs.append("https://www.rottentomatoes.com/m/%s" % base_slug)

    # 검색 페이지 + 유력 슬러그 URL 1~2개를 동시에 병렬 프로브 (기존 최대 22초 → ~3초!)
    tasks = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
        tasks.append(ex.submit(_probe_rt_search, en_title, year))
        for u in slugs[:2]:
            tasks.append(ex.submit(_probe_rt_url, u, year))
        done, _ = concurrent.futures.wait(tasks, timeout=3.6)
        best = None
        for fut in done:
            try:
                res = fut.result()
            except Exception:
                res = None
            if not res:
                continue
            if res.get("rt") is not None:
                return res
            if best is None:
                best = res
        if best:
            return best
    return {}


def _parse_imdb_meta_html(page_html):
    """IMDb 작품 페이지 HTML(__NEXT_DATA__ / JSON-LD)에서 Metascore 와 IMDb 평점을 추출합니다."""
    if not page_html:
        return {}
    meta = None
    imdb = None

    m_nd = re.search(
        r'<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>',
        page_html,
        re.S | re.I,
    )
    if m_nd:
        raw_nd = m_nd.group(1)
        m_ms = re.search(r'"metacritic"\s*:\s*\{[^{}]{0,220}?"score"\s*:\s*(\d{1,3})', raw_nd)
        if m_ms:
            meta = _safe_int(m_ms.group(1))
        if meta is None:
            m_ms2 = re.search(r'"metascore"\s*:\s*\{\s*"score"\s*:\s*(\d{1,3})', raw_nd)
            if m_ms2:
                meta = _safe_int(m_ms2.group(1))
        m_im = re.search(r'"ratingsSummary"\s*:\s*\{\s*"aggregateRating"\s*:\s*(\d+(?:\.\d+)?)', raw_nd)
        if m_im:
            imdb = _safe_float(m_im.group(1))

    if meta is None:
        m_fallback = re.search(r'metacritic-score-box[^>]*>\s*(\d{1,3})\s*<', page_html, re.I)
        if m_fallback:
            meta = _safe_int(m_fallback.group(1))

    if imdb is None:
        m_ld = re.search(
            r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
            page_html,
            re.S | re.I,
        )
        if m_ld:
            try:
                ld = json.loads(m_ld.group(1).strip())
                if isinstance(ld, dict):
                    ar = ld.get("aggregateRating") or {}
                    imdb = _safe_float(ar.get("ratingValue"))
            except Exception:
                pass

    out = {}
    if meta is not None:
        out["meta"] = meta
    if imdb is not None:
        out["imdb"] = imdb
    return out


def _probe_imdb_meta(imdb_id, timeout=2.8):
    """IMDb ID(tt...)로 IMDb 페이지를 직접 조회해 OMDb 누락 Metascore를 확보합니다 (제목 불일치 0%)."""
    if not imdb_id or not re.match(r"^tt\d+$", str(imdb_id)):
        return {}
    try:
        r = _SESSION.get(
            f"https://www.imdb.com/title/{imdb_id}/",
            headers=_IMDB_HEADERS,
            timeout=timeout,
        )
        if not r.ok:
            return {}
        return _parse_imdb_meta_html(r.text)
    except Exception:
        return {}


def _parse_mc_movie_html(page_html, target_year=None):
    """Metacritic.com 작품 페이지 HTML(JSON-LD / Nuxt SSR)에서 Metascore를 추출하고 연도를 검증합니다."""
    if not page_html:
        return None

    page_years = set()
    for m in re.finditer(r'"(?:datePublished|releaseDate|premiereYear)"\s*:\s*"?(19\d\d|20\d\d)', page_html):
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

    meta = None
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
                if obj.get("@type") and str(obj.get("@type")).lower() not in ("movie", "film", "creativework"):
                    continue
                ar = obj.get("aggregateRating")
                if isinstance(ar, dict) and ar.get("ratingValue") is not None:
                    val = _safe_int(ar.get("ratingValue"))
                    if val is not None and val > 0:
                        meta = val
                        break
            if meta is not None:
                break
        except Exception:
            continue

    if meta is None:
        for pat in (
            r'"criticScoreSummary"\s*:\s*\{[^{}]{0,220}?"score"\s*:\s*(\d{1,3})',
            r'"metascore"\s*:\s*(\d{1,3})',
            r'c-siteReviewScore_background-critic[^>]*>\s*<span[^>]*>\s*(\d{1,3})\s*<',
        ):
            m = re.search(pat, page_html, re.I | re.S)
            if m:
                val = _safe_int(m.group(1))
                if val is not None and val > 0:
                    meta = val
                    break

    return {"meta": meta} if meta is not None else None


def _probe_mc_url(url, year="", timeout=3.0):
    try:
        r = _SESSION.get(url, headers=_MC_HEADERS, timeout=timeout)
        if not r.ok:
            return None
        return _parse_mc_movie_html(r.text, target_year=year)
    except Exception:
        return None


def _probe_mc_search(en_title, year="", timeout=3.0):
    if not en_title:
        return None
    try:
        surl = "https://www.metacritic.com/search/" + quote_plus(en_title) + "/?category=2"
        r = _SESSION.get(surl, headers=_MC_HEADERS, timeout=timeout)
        if not r.ok:
            return None
        target_norm = _norm_title(en_title)
        ty = int(str(year)[:4]) if (year and re.match(r"^\d{4}", str(year))) else None

        # 검색 페이지에서 /movie/<slug>/ 링크 후보를 추출해 제목·연도 일치도가 높은 슬러그 프로브
        seen = set()
        cands = []
        for m in re.finditer(r'href=["\'](/movie/[a-z0-9\-]+/?)["\']', r.text, re.I):
            path = m.group(1).rstrip("/")
            if path in seen:
                continue
            seen.add(path)
            slug = path.split("/")[-1]
            sn = _norm_title(slug.replace("-", " "))
            rank = 0
            if target_norm and sn:
                if sn == target_norm:
                    rank += 120
                elif target_norm in sn or sn in target_norm:
                    rank += 60
                else:
                    rank -= 20
            if ty and str(ty) in slug:
                rank += 45
            cands.append((rank, "https://www.metacritic.com" + path + "/"))
        cands.sort(key=lambda x: -x[0])
        for _, url in cands[:2]:
            hit = _probe_mc_url(url, year=year, timeout=2.6)
            if hit and hit.get("meta") is not None:
                return hit
    except Exception:
        pass
    return None


def _fetch_meta_direct(imdb_id="", en_title="", year="", orig_title=""):
    """OMDb에 Metascore가 누락된 경우 IMDb(tt ID) + Metacritic.com 을 병렬로 직접 조회합니다."""
    titles = []
    for t in (en_title, orig_title):
        t = str(t or "").strip()
        if t and re.search(r"[A-Za-z]", t) and t not in titles:
            titles.append(t)

    mc_urls = []
    for t in titles[:2]:
        sl = _mc_slugify(t)
        if sl:
            if year and re.match(r"^\d{4}$", str(year)):
                u_yr = f"https://www.metacritic.com/movie/{sl}-{year}/"
                if u_yr not in mc_urls:
                    mc_urls.append(u_yr)
            u_base = f"https://www.metacritic.com/movie/{sl}/"
            if u_base not in mc_urls:
                mc_urls.append(u_base)
        # 콜론(:) 부제 제거 슬러그 보조 후보 (예: "Resident Evil: Welcome to Raccoon City" 등)
        if ":" in t:
            head_sl = _mc_slugify(t.split(":", 1)[0])
            if head_sl and year and re.match(r"^\d{4}$", str(year)):
                u_hd = f"https://www.metacritic.com/movie/{head_sl}-{year}/"
                if u_hd not in mc_urls:
                    mc_urls.append(u_hd)

    tasks = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        if imdb_id and re.match(r"^tt\d+$", str(imdb_id)):
            tasks.append(ex.submit(_probe_imdb_meta, imdb_id, 2.8))
        for u in mc_urls[:2]:
            tasks.append(ex.submit(_probe_mc_url, u, year, 2.8))
        if titles:
            tasks.append(ex.submit(_probe_mc_search, titles[0], year, 2.8))

        if not tasks:
            return {}
        done, _ = concurrent.futures.wait(tasks, timeout=3.4)
        merged = {}
        for fut in done:
            try:
                res = fut.result()
            except Exception:
                res = None
            if not isinstance(res, dict):
                continue
            if res.get("meta") is not None and merged.get("meta") is None:
                merged["meta"] = res["meta"]
            if res.get("imdb") is not None and merged.get("imdb") is None:
                merged["imdb"] = res["imdb"]
            if merged.get("meta") is not None and (merged.get("imdb") is not None or not imdb_id):
                break
        return merged


def _resolve_fast_omdb(tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key):
    """TMDB 와 OMDb 를 최대한 병렬로 호출해 ~0.4~1.0초 안에 IMDb · 메타크리틱 · 1차 RT를 확보합니다."""
    has_ascii_en = bool(en_title and re.search(r"[A-Za-z]", en_title))
    om = {}
    tm = {}

    if imdb_id:
        om = _fetch_omdb(imdb_id, en_title, year, omdb_key, timeout=2.8)
        if not om.get("en_title") and not has_ascii_en and tmdb_id and tmdb_key:
            tm = _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=2.5)
    elif has_ascii_en and tmdb_id and tmdb_key:
        # 영문 제목이 이미 있으면 OMDb 와 TMDB(IMDb ID 확보용)를 동시에 병렬 호출!
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            f_om = ex.submit(_fetch_omdb, "", en_title, year, omdb_key, 2.8)
            f_tm = ex.submit(_fetch_tmdb_en, tmdb_id, tmdb_key, 2.5)
            try:
                om = f_om.result(timeout=3.0) or {}
            except Exception:
                om = {}
            try:
                tm = f_tm.result(timeout=3.0) or {}
            except Exception:
                tm = {}
        # 제목 기반 OMDb가 실패했거나, 다른 작품(게임/구작/동명이작)으로 매칭됐으면 TMDB IMDb ID 로 강제 보정!
        tm_iid = (tm.get("imdb_id") or "").strip()
        om_iid = (om.get("imdb_id") or "").strip()
        if tm_iid and (not om or om_iid != tm_iid):
            om2 = _fetch_omdb(tm_iid, tm.get("en_title") or en_title, tm.get("year") or year, omdb_key, timeout=2.6)
            if om2:
                om = om2
        elif not om and tm.get("en_title") and tm.get("en_title") != en_title:
            om = _fetch_omdb("", tm["en_title"], tm.get("year") or year, omdb_key, timeout=2.6)
    elif tmdb_id and tmdb_key:
        tm = _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=2.6)
        iid = tm.get("imdb_id") or ""
        et = tm.get("en_title") or tm.get("orig_title") or en_title
        yr = tm.get("year") or year
        if iid or et:
            om = _fetch_omdb(iid, et, yr, omdb_key, timeout=2.8)
    elif en_title:
        om = _fetch_omdb("", en_title, year, omdb_key, timeout=2.8)

    # imdb_id 로 직접 조회했는데 OMDb 에 영문 제목이 비어 있거나 en_title 이 한글인 경우 TMDB 영문 제목 보강
    if not tm and tmdb_id and tmdb_key and (not om.get("en_title") or om.get("meta") is None or om.get("rt") is None):
        tm = _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=2.2)

    final_iid = om.get("imdb_id") or tm.get("imdb_id") or imdb_id or ""
    final_en = tm.get("en_title") or om.get("en_title") or tm.get("orig_title") or en_title or ""
    final_orig = tm.get("orig_title") or om.get("en_title") or ""
    final_yr = tm.get("year") or om.get("year") or year or ""

    out = {
        "imdbId": final_iid or None,
        "imdb": om.get("imdb"),
        "meta": om.get("meta"),
        "rt": om.get("rt"),
        "rtAudience": om.get("rt_audience"),
        "rtCertified": False,
        "rtUrl": om.get("rt_url") or None,
        "_en": final_en,
        "_orig": final_orig,
        "_year": final_yr,
        "_rtDone": om.get("rt") is not None,
        "_metaDone": om.get("meta") is not None,
    }
    return out


def _enrich_rt_and_store(ckey, base_out):
    """OMDb에 RT 또는 Metascore가 비어 있는 경우 IMDb · Metacritic · RT를 병렬 직접 보강해 RAM + DB 영구 캐시에 저장합니다."""
    out = dict(base_out)
    en_title = out.get("_en") or ""
    orig_title = out.get("_orig") or ""
    year = out.get("_year") or ""
    imdb_id = out.get("imdbId") or ""
    known_url = out.get("rtUrl") or ""

    want_rt = out.get("rt") is None and bool(en_title or known_url)
    want_meta = out.get("meta") is None and bool(imdb_id or en_title or orig_title)

    if want_rt or want_meta:
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            f_rt = ex.submit(_fetch_rt_direct, en_title, year, known_url) if want_rt else None
            f_mc = ex.submit(_fetch_meta_direct, imdb_id, en_title, year, orig_title) if want_meta else None
            if f_rt is not None:
                try:
                    rt_hit = f_rt.result(timeout=4.0) or {}
                except Exception:
                    rt_hit = {}
                if rt_hit.get("rt") is not None:
                    out["rt"] = rt_hit["rt"]
                if rt_hit.get("rt_audience") is not None and out.get("rtAudience") is None:
                    out["rtAudience"] = rt_hit["rt_audience"]
                if rt_hit.get("rt_certified"):
                    out["rtCertified"] = True
                if rt_hit.get("rt_url"):
                    out["rtUrl"] = rt_hit["rt_url"]
            if f_mc is not None:
                try:
                    mc_hit = f_mc.result(timeout=4.0) or {}
                except Exception:
                    mc_hit = {}
                if mc_hit.get("meta") is not None and out.get("meta") is None:
                    out["meta"] = mc_hit["meta"]
                if mc_hit.get("imdb") is not None and out.get("imdb") is None:
                    out["imdb"] = mc_hit["imdb"]

    out["_rtDone"] = True
    out["_metaDone"] = True

    if out.get("rt") is not None or out.get("meta") is not None:
        _cache_set(ckey, out, ram_ttl=86400, db_ttl=86400 * 14)
    elif out.get("imdb") is not None or out.get("rtAudience") is not None:
        _cache_set(ckey, out, ram_ttl=3600, db_ttl=86400 * 3)
    else:
        _cache_set(ckey, out, ram_ttl=300, db_ttl=0)
    return out


def _spawn_rt_bg(ckey, base_out):
    with _RT_BG_LOCK:
        if ckey in _RT_BG_RUNNING:
            return
        _RT_BG_RUNNING.add(ckey)

    def _job():
        try:
            _enrich_rt_and_store(ckey, base_out)
        finally:
            with _RT_BG_LOCK:
                _RT_BG_RUNNING.discard(ckey)

    threading.Thread(target=_job, daemon=True).start()


def _public_payload(out, rt_pending=False):
    return {
        "imdbId": out.get("imdbId"),
        "imdb": out.get("imdb"),
        "meta": out.get("meta"),
        "rt": out.get("rt"),
        "rtAudience": out.get("rtAudience"),
        "rtCertified": bool(out.get("rtCertified")),
        "rtUrl": out.get("rtUrl"),
        "rtPending": bool(rt_pending),
    }


@bp.route("/api/critics", methods=["GET"])
def get_critics():
    imdb_id = (request.args.get("imdb_id") or "").strip()
    tmdb_id = (request.args.get("tmdb_id") or "").strip()
    en_title = (request.args.get("en") or "").strip()
    year = (request.args.get("year") or "").strip()[:4]
    fast_mode = (request.args.get("fast") or "").strip() == "1"
    rt_only = (request.args.get("rt_only") or "").strip() == "1"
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
        rt_done = bool(cached.get("_rtDone") or cached.get("rt") is not None)
        meta_done = bool(cached.get("_metaDone") or cached.get("meta") is not None)
        need_rt = (not rt_done) and bool(cached.get("_en") or cached.get("rtUrl"))
        need_meta = (not meta_done) and bool(cached.get("imdbId") or cached.get("_en"))
        need_enrich = need_rt or need_meta
        if (not need_enrich) or fast_mode:
            if need_enrich and fast_mode:
                _spawn_rt_bg(ckey, cached)
            return jsonify(_public_payload(cached, rt_pending=need_enrich))

    # 동일 작품 동시 요청 병합 (In-flight Deduplication)
    inflight_key = f"{ckey}:{'f' if fast_mode else 'r'}"
    wait_ev = None
    with _INFLIGHT_LOCK:
        existing = _INFLIGHT.get(inflight_key)
        if existing is not None:
            wait_ev = existing
        else:
            my_ev = threading.Event()
            _INFLIGHT[inflight_key] = my_ev

    if wait_ev is not None:
        wait_ev.wait(timeout=5.0)
        after = _cache_get(ckey)
        if after is not None:
            rt_done = bool(after.get("_rtDone") or after.get("rt") is not None)
            return jsonify(_public_payload(after, rt_pending=(fast_mode and not rt_done)))

    try:
        base = cached if (rt_only and cached is not None) else _resolve_fast_omdb(
            tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key
        )

        if fast_mode:
            need_rt = (base.get("rt") is None) and bool(base.get("_en") or base.get("rtUrl"))
            need_meta = (base.get("meta") is None) and bool(base.get("imdbId") or base.get("_en"))
            need_enrich = need_rt or need_meta
            if not need_enrich:
                base["_rtDone"] = True
                base["_metaDone"] = True
                _cache_set(ckey, base, ram_ttl=86400, db_ttl=86400 * 14)
                return jsonify(_public_payload(base, rt_pending=False))
            # 1단계: OMDb 결과 즉시 반환, 누락된 RT 또는 Metascore는 서버 백그라운드에서 바로 병렬 보강!
            if base.get("imdb") is not None or base.get("meta") is not None or base.get("rt") is not None:
                _ram_set(ckey, base, 600)
            _spawn_rt_bg(ckey, base)
            return jsonify(_public_payload(base, rt_pending=True))

        full = _enrich_rt_and_store(ckey, base)
        return jsonify(_public_payload(full, rt_pending=False))
    finally:
        if wait_ev is None:
            with _INFLIGHT_LOCK:
                ev = _INFLIGHT.pop(inflight_key, None)
                if ev:
                    ev.set()


def _lookup_meta_fast(tmdb_id, en_title, year, omdb_key, tmdb_key):
    """OMDb 중심 초고속 메타크리틱 · IMDb · RT(1차) 조회 (홈/서재 배치 워밍업 전용)."""
    tid = str(tmdb_id or "").strip()
    if tid and tid.isdigit():
        full = _ram_get("t:%s" % tid)
        if full is not None:
            return {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt"), "imdbId": full.get("imdbId")}
        mc_hit = _ram_get("mc:%s" % tid)
        if mc_hit is not None:
            return mc_hit

    base = _resolve_fast_omdb(tid, "", str(en_title or "").strip(), str(year or "").strip()[:4], omdb_key, tmdb_key)
    if base.get("meta") is None and base.get("imdbId"):
        im_hit = _probe_imdb_meta(base["imdbId"], timeout=2.4)
        if im_hit.get("meta") is not None:
            base["meta"] = im_hit["meta"]
            base["_metaDone"] = True
        if im_hit.get("imdb") is not None and base.get("imdb") is None:
            base["imdb"] = im_hit["imdb"]
    res = {
        "meta": base.get("meta"),
        "imdb": base.get("imdb"),
        "rt": base.get("rt"),
        "imdbId": base.get("imdbId"),
    }
    if tid and tid.isdigit():
        if base.get("rt") is not None:
            _cache_set("t:%s" % tid, base, ram_ttl=86400, db_ttl=86400 * 14)
        elif base.get("meta") is not None or base.get("imdb") is not None:
            _cache_set("t:%s" % tid, base, ram_ttl=1800, db_ttl=86400 * 3)
        ttl = 86400 if (res["meta"] is not None or res["imdb"] is not None) else 1800
        _ram_set("mc:%s" % tid, res, ttl)
    return res


@bp.route("/api/critics/batch", methods=["POST"])
def get_critics_batch():
    """여러 작품의 IMDb · 메타크리틱 · 로튼토마토 점수를 DB 캐시 + 병렬 조회로 빠르게 반환합니다 (최대 30편)."""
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
    miss_ram = []
    for tid, en, yr in uniq:
        full = _ram_get("t:%s" % tid)
        if full is not None:
            scores[tid] = {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt"), "imdbId": full.get("imdbId")}
            continue
        mc_hit = _ram_get("mc:%s" % tid)
        if mc_hit is not None:
            scores[tid] = mc_hit
            continue
        miss_ram.append((tid, en, yr))

    # L2 PostgreSQL 영구 캐시 일괄 1회 조회!
    todo = []
    if miss_ram:
        db_hits = _db_get_many(["t:%s" % t[0] for t in miss_ram])
        for tid, en, yr in miss_ram:
            hit = db_hits.get("t:%s" % tid)
            if hit is not None:
                _ram_set("t:%s" % tid, hit, 3600)
                scores[tid] = {"meta": hit.get("meta"), "imdb": hit.get("imdb"), "rt": hit.get("rt"), "imdbId": hit.get("imdbId")}
            else:
                todo.append((tid, en, yr))

    if todo:
        workers = min(14, len(todo))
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
                    scores[tid] = {"meta": None, "imdb": None, "rt": None, "imdbId": None}

    return jsonify({"ok": True, "scores": scores})
