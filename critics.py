# critics.py — IMDb · 메타크리틱 · 로튼토마토 초고속·일관성 통합 조회 블루프린트 (v3)
#
# 최적화 & 일관성 아키텍처:
#   0) IMDb 공식 공개 평점 데이터셋(datasets.imdbws.com/title.ratings.tsv.gz) 컴팩트 RAM 배열
#      + /tmp 바이너리 캐시(재시작 시 ~0.04초 복구) + GIL 양보 스트리밍(초반 API 지연 0)
#   1) v3 네임스페이스 캐시 (이전 불완전 DB 캐시 자동 무시) + 실패/타임아웃 결과 장기 캐시 금지
#   2) IMDb 공개 GraphQL + OMDb(서킷 브레이커) + IMDb HTML + Metacritic(슬러그+검색) + RT(슬러그+검색) 병렬 통합
#   3) fast=1 초고속 선반환 + 백그라운드 이벤트 합류(_RT_BG_EVENTS)로 중복 스크래핑 제거
#   4) 배치 검증 워커 상한(6)으로 사용자 클릭 요청(/api/critics) 최우선 보장

import array
import bisect
import concurrent.futures
import gzip
import html as _html
import json
import os
import re
import struct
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

_CACHE_VER = "v3"
_IMDB_BIN_PATH = "/tmp/fa_imdb_ratings_v1.bin"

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
_IMDB_GQL_HEADERS = {
    "User-Agent": _UA,
    "Accept": "application/json",
    "Content-Type": "application/json",
    "Origin": "https://www.imdb.com",
    "Referer": "https://www.imdb.com/",
}
_MC_HEADERS = {
    "User-Agent": _UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.metacritic.com/",
}

_CACHE = {}           # cache_key -> (expires_at, data_dict)
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 2600

_INFLIGHT = {}        # key -> threading.Event
_INFLIGHT_LOCK = threading.Lock()

_RT_BG_EVENTS = {}    # ckey -> threading.Event
_RT_BG_LOCK = threading.Lock()

_DB_READY = False
_DB_READY_LOCK = threading.Lock()

# 외부 소스 서킷 브레이커 (차단/타임아웃 시 반복 대기를 막아 ~0.2초 응답 유지)
_OMDB_DEAD = {}
_OMDB_DEAD_LOCK = threading.Lock()
_GQL_DEAD_UNTIL = 0.0
_GQL_FAIL_STREAK = 0
_MC_DEAD_UNTIL = 0.0
_MC_FAIL_STREAK = 0
_CB_LOCK = threading.Lock()


def _is_gql_dead():
    with _CB_LOCK:
        return time.time() < _GQL_DEAD_UNTIL


def _gql_report(ok):
    global _GQL_DEAD_UNTIL, _GQL_FAIL_STREAK
    with _CB_LOCK:
        if ok:
            _GQL_FAIL_STREAK = 0
            _GQL_DEAD_UNTIL = 0.0
        else:
            _GQL_FAIL_STREAK += 1
            if _GQL_FAIL_STREAK >= 3:
                _GQL_DEAD_UNTIL = time.time() + 900
                _GQL_FAIL_STREAK = 0


def _is_mc_dead():
    with _CB_LOCK:
        return time.time() < _MC_DEAD_UNTIL


def _mc_report(ok, hard_block=False):
    global _MC_DEAD_UNTIL, _MC_FAIL_STREAK
    with _CB_LOCK:
        if ok:
            _MC_FAIL_STREAK = 0
            _MC_DEAD_UNTIL = 0.0
        else:
            _MC_FAIL_STREAK += (3 if hard_block else 1)
            if _MC_FAIL_STREAK >= 3:
                _MC_DEAD_UNTIL = time.time() + 900
                _MC_FAIL_STREAK = 0

# ── Layer 0: IMDb 공식 공개 평점 데이터셋 (컴팩트 RAM 배열: ~1.6MB, 0.002ms 조회) ──
_IMDB_DS_LOCK = threading.Lock()
_IMDB_DS_IDS = array.array("I")    # 정렬된 uint32 IMDb 숫자 ID (tt0111161 -> 111161)
_IMDB_DS_VALS = array.array("B")   # rating * 10 (예: 9.3 -> 93)
_IMDB_DS_LOADED_AT = 0.0
_IMDB_DS_LOADING = False

_SESSION = requests.Session()
_ADAPTER = HTTPAdapter(pool_connections=32, pool_maxsize=32, max_retries=0)
_SESSION.mount("https://", _ADAPTER)
_SESSION.mount("http://", _ADAPTER)


def _imdb_ds_ready():
    with _IMDB_DS_LOCK:
        return len(_IMDB_DS_IDS) > 10000


def _try_load_imdb_bin():
    """재시작 시 /tmp 바이너리 캐시가 24시간 이내면 ~0.04초 만에 즉시 복원합니다."""
    global _IMDB_DS_IDS, _IMDB_DS_VALS, _IMDB_DS_LOADED_AT
    try:
        st = os.stat(_IMDB_BIN_PATH)
        if time.time() - st.st_mtime > 86400:
            return False
        with open(_IMDB_BIN_PATH, "rb") as f:
            hdr = f.read(8)
            if len(hdr) < 8 or hdr[:4] != b"FADS":
                return False
            cnt = struct.unpack("<I", hdr[4:8])[0]
            if cnt < 10000 or cnt > 5_000_000:
                return False
            ids = array.array("I")
            ids.frombytes(f.read(cnt * 4))
            vals = array.array("B")
            vals.frombytes(f.read(cnt))
        if len(ids) == cnt and len(vals) == cnt:
            with _IMDB_DS_LOCK:
                _IMDB_DS_IDS = ids
                _IMDB_DS_VALS = vals
                _IMDB_DS_LOADED_AT = st.st_mtime
            return True
    except Exception:
        pass
    return False


def _save_imdb_bin(ids, vals):
    try:
        tmp = _IMDB_BIN_PATH + ".tmp"
        with open(tmp, "wb") as f:
            f.write(b"FADS")
            f.write(struct.pack("<I", len(ids)))
            f.write(ids.tobytes())
            f.write(vals.tobytes())
        os.replace(tmp, _IMDB_BIN_PATH)
    except Exception:
        pass


def _load_imdb_dataset_sync():
    """IMDb 공식 공개 평점 파일(title.ratings.tsv.gz)을 GIL 친화적으로 스트리밍 파싱해 적재합니다."""
    global _IMDB_DS_IDS, _IMDB_DS_VALS, _IMDB_DS_LOADED_AT, _IMDB_DS_LOADING
    with _IMDB_DS_LOCK:
        if _IMDB_DS_LOADING:
            return
        _IMDB_DS_LOADING = True
    try:
        if _try_load_imdb_bin():
            return
        r = _SESSION.get(
            "https://datasets.imdbws.com/title.ratings.tsv.gz",
            headers={"User-Agent": _UA},
            stream=True,
            timeout=(5.0, 22.0),
        )
        if not r.ok:
            return
        r.raw.decode_content = False
        ids = array.array("I")
        vals = array.array("B")
        prev_id = -1
        sorted_ok = True
        line_no = 0
        with gzip.GzipFile(fileobj=r.raw) as gz:
            gz.readline()  # header
            for raw_line in gz:
                line_no += 1
                if (line_no & 0x7FFF) == 0:
                    time.sleep(0.002)
                t1 = raw_line.find(b"\t")
                if t1 <= 2:
                    continue
                t2 = raw_line.find(b"\t", t1 + 1)
                if t2 <= t1 + 1:
                    continue
                votes_b = raw_line[t2 + 1 :].strip()
                if len(votes_b) < 2:
                    continue
                try:
                    if int(votes_b) < 50:
                        continue
                    if not raw_line.startswith(b"tt"):
                        continue
                    tid_num = int(raw_line[2:t1])
                    rb = raw_line[t1 + 1 : t2]
                    dot = rb.find(b".")
                    if dot > 0:
                        r10 = int(rb[:dot]) * 10 + int(rb[dot + 1 : dot + 2])
                    else:
                        r10 = int(rb) * 10
                    if r10 < 10 or r10 > 100 or tid_num <= 0 or tid_num > 0xFFFFFFFF:
                        continue
                except Exception:
                    continue
                if tid_num < prev_id:
                    sorted_ok = False
                prev_id = tid_num
                ids.append(tid_num)
                vals.append(r10)
        if not ids:
            return
        if not sorted_ok:
            pairs = sorted(zip(ids, vals), key=lambda x: x[0])
            ids = array.array("I", (p[0] for p in pairs))
            vals = array.array("B", (p[1] for p in pairs))
        with _IMDB_DS_LOCK:
            _IMDB_DS_IDS = ids
            _IMDB_DS_VALS = vals
            _IMDB_DS_LOADED_AT = time.time()
        _save_imdb_bin(ids, vals)
    except Exception:
        pass
    finally:
        with _IMDB_DS_LOCK:
            _IMDB_DS_LOADING = False


def _imdb_dataset_boot_loop():
    time.sleep(0.4)
    while True:
        _load_imdb_dataset_sync()
        time.sleep(86400 if _imdb_ds_ready() else 300)


if os.environ.get("CRITICS_SKIP_BOOT_DS") != "1":
    threading.Thread(target=_imdb_dataset_boot_loop, daemon=True).start()


def _imdb_dataset_rating(imdb_id):
    """IMDb ID(tt...)로 공식 데이터셋 평점을 ~0.002ms 만에 조회합니다."""
    if not imdb_id:
        return None
    s = str(imdb_id).strip()
    if not s.startswith("tt") or not s[2:].isdigit():
        return None
    num = int(s[2:])
    with _IMDB_DS_LOCK:
        ids = _IMDB_DS_IDS
        vals = _IMDB_DS_VALS
    if not ids:
        return None
    idx = bisect.bisect_left(ids, num)
    if idx < len(ids) and ids[idx] == num:
        return round(vals[idx] / 10.0, 1)
    return None


def _hydrate_imdb_from_ds(out):
    if not isinstance(out, dict):
        return out
    if out.get("imdb") is None and out.get("imdbId"):
        ds_val = _imdb_dataset_rating(out["imdbId"])
        if ds_val is not None:
            out["imdb"] = ds_val
    return out


def _is_omdb_dead(omdb_key):
    if not omdb_key:
        return True
    now = time.time()
    with _OMDB_DEAD_LOCK:
        until = _OMDB_DEAD.get(omdb_key, 0.0)
        if until > now:
            return True
    return False


def _mark_omdb_dead(omdb_key, seconds=1800):
    if not omdb_key:
        return
    with _OMDB_DEAD_LOCK:
        _OMDB_DEAD[omdb_key] = time.time() + seconds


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
        return _hydrate_imdb_from_ds(dict(data))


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
        return _hydrate_imdb_from_ds(dict(val)) if isinstance(val, dict) else None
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
                out[k] = _hydrate_imdb_from_ds(dict(val))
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
    s = s.lower().replace("&", " and ").replace("'", "").replace("’", "")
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


def _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=2.0):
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


def _fetch_imdb_graphql(imdb_id, timeout=1.15):
    """IMDb 공개 GraphQL 엔드포인트 (단일 고속 호출 + 서킷 브레이커로 차단 시 0ms 우회)."""
    if not imdb_id or not re.match(r"^tt\d+$", str(imdb_id)) or _is_gql_dead():
        return {}
    payload = {
        "query": "query($id:ID!){title(id:$id){ratingsSummary{aggregateRating}metacritic{metascore{score}}}}",
        "variables": {"id": str(imdb_id)},
    }
    try:
        r = _SESSION.post("https://caching.graphql.imdb.com/", json=payload, headers=_IMDB_GQL_HEADERS, timeout=timeout)
        if not r.ok:
            _gql_report(False)
            return {}
        d = r.json()
        t = (d.get("data") or {}).get("title") or {}
        if not t:
            _gql_report(False)
            return {}
        _gql_report(True)
        rs = t.get("ratingsSummary") or {}
        mc = (t.get("metacritic") or {}).get("metascore") or {}
        imdb = _safe_float(rs.get("aggregateRating"))
        meta = _safe_int(mc.get("score"))
        out = {}
        if imdb is not None:
            out["imdb"] = imdb
        if meta is not None:
            out["meta"] = meta
        return out
    except Exception:
        _gql_report(False)
        return {}


def _fetch_omdb(imdb_id, en_title, year, omdb_key, timeout=1.9):
    """OMDb API 조회 (일일 한도 서킷 브레이커 + 영화 타입 제한)."""
    if not omdb_key or _is_omdb_dead(omdb_key):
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
        if r.status_code in (401, 403, 429):
            _mark_omdb_dead(omdb_key, 1800)
            return {}
        if not r.ok:
            return {}
        d = r.json()
        if not d or d.get("Response") == "False":
            err = str(d.get("Error") or "").lower() if isinstance(d, dict) else ""
            if "limit" in err or "invalid api key" in err:
                _mark_omdb_dead(omdb_key, 1800)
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
    if not search_html:
        return None
    target_norm = _norm_title(en_title)
    ty = int(str(target_year)) if (target_year and re.match(r"^\d{4}$", str(target_year))) else None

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
        r = _SESSION.get(url, headers=_RT_HEADERS, timeout=2.5)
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
        r = _SESSION.get(surl, headers=_RT_HEADERS, timeout=2.5)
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


def _fetch_rt_direct(en_title, year="", known_url="", orig_title=""):
    """Rotten Tomatoes 평론가/관객 점수 고속 병렬 조회 (영문 제목 · 원제 · 부제 제거 슬러그 포함)."""
    if known_url and "rottentomatoes.com/m/" in known_url:
        hit = _probe_rt_url(known_url, year=year)
        if hit:
            return hit, False
    titles = []
    for t in (en_title, orig_title):
        t = str(t or "").strip()
        if t and re.search(r"[A-Za-z]", t) and t not in titles:
            titles.append(t)
    if not titles:
        return {}, False

    slugs = []
    for t in titles[:2]:
        bs = _slugify(t)
        if bs:
            if year and re.match(r"^\d{4}$", str(year)):
                u1 = "https://www.rottentomatoes.com/m/%s_%s" % (bs, year)
                if u1 not in slugs:
                    slugs.append(u1)
            u2 = "https://www.rottentomatoes.com/m/%s" % bs
            if u2 not in slugs:
                slugs.append(u2)
        if ":" in t:
            hs = _slugify(t.split(":", 1)[0])
            if hs and year and re.match(r"^\d{4}$", str(year)):
                u3 = "https://www.rottentomatoes.com/m/%s_%s" % (hs, year)
                if u3 not in slugs:
                    slugs.append(u3)

    tasks = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        tasks.append(ex.submit(_probe_rt_search, titles[0], year))
        for u in slugs[:3]:
            tasks.append(ex.submit(_probe_rt_url, u, year))
        done, not_done = concurrent.futures.wait(tasks, timeout=2.1)
        best = None
        for fut in done:
            try:
                res = fut.result()
            except Exception:
                res = None
            if not res:
                continue
            if res.get("rt") is not None:
                return res, False
            if best is None:
                best = res
        if best:
            return best, bool(not_done)
        return {}, bool(not_done)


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
        m_ms = re.search(r'"metascore"\s*:\s*\{[^{}]{0,220}?"score"\s*:\s*(\d{1,3})', raw_nd)
        if m_ms:
            meta = _safe_int(m_ms.group(1))
        if meta is None:
            m_ms2 = re.search(r'"metacritic"\s*:\s*\{[^{}]{0,260}?"score"\s*:\s*(\d{1,3})', raw_nd)
            if m_ms2:
                meta = _safe_int(m_ms2.group(1))
        m_im = re.search(r'"ratingsSummary"\s*:\s*\{[^{}]{0,260}?"aggregateRating"\s*:\s*(\d+(?:\.\d+)?)', raw_nd)
        if m_im:
            imdb = _safe_float(m_im.group(1))

    if meta is None:
        m_fallback = re.search(r'metacritic-score-box[^>]*>\s*(\d{1,3})\s*<', page_html, re.I)
        if m_fallback:
            meta = _safe_int(m_fallback.group(1))

    if imdb is None:
        for m_ld in re.finditer(
            r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
            page_html,
            re.S | re.I,
        ):
            try:
                ld = json.loads(m_ld.group(1).strip())
                if isinstance(ld, dict):
                    ar = ld.get("aggregateRating") or {}
                    val = _safe_float(ar.get("ratingValue"))
                    if val is not None:
                        imdb = val
                        break
            except Exception:
                continue

    out = {}
    if meta is not None:
        out["meta"] = meta
    if imdb is not None:
        out["imdb"] = imdb
    return out


def _probe_imdb_meta(imdb_id, timeout=2.2):
    if not imdb_id or not re.match(r"^tt\d+$", str(imdb_id)):
        return {}
    try:
        r = _SESSION.get(
            f"https://www.imdb.com/title/{imdb_id}/",
            headers=_IMDB_HEADERS,
            timeout=timeout,
        )
        if not r.ok or r.status_code == 202:
            return {}
        return _parse_imdb_meta_html(r.text)
    except Exception:
        return {}


def _parse_mc_movie_html(page_html, target_year=None):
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


def _probe_mc_url(url, year="", timeout=1.6):
    if _is_mc_dead():
        return None
    try:
        r = _SESSION.get(url, headers=_MC_HEADERS, timeout=timeout)
        if r.status_code in (403, 429):
            _mc_report(False, hard_block=True)
            return None
        if not r.ok:
            return None
        _mc_report(True)
        return _parse_mc_movie_html(r.text, target_year=year)
    except Exception:
        _mc_report(False)
        return None


def _probe_mc_search(en_title, year="", timeout=1.7):
    """Metacritic.com 검색 페이지에서 정확한 영화 슬러그를 찾아 Metascore를 추출합니다."""
    if not en_title or _is_mc_dead():
        return None
    try:
        surl = "https://www.metacritic.com/search/" + quote_plus(en_title) + "/?category=2"
        r = _SESSION.get(surl, headers=_MC_HEADERS, timeout=timeout)
        if r.status_code in (403, 429):
            _mc_report(False, hard_block=True)
            return None
        if not r.ok:
            return None
        _mc_report(True)
        target_norm = _norm_title(en_title)
        ty = int(str(year)[:4]) if (year and re.match(r"^\d{4}", str(year))) else None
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
            hit = _probe_mc_url(url, year=year, timeout=2.1)
            if hit and hit.get("meta") is not None:
                return hit
    except Exception:
        pass
    return None


def _fetch_meta_direct(imdb_id="", en_title="", year="", orig_title=""):
    """OMDb 누락 시 IMDb GraphQL + IMDb HTML + Metacritic(직접 슬러그 + 검색)을 병렬 조회합니다."""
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
        if ":" in t:
            hs = _mc_slugify(t.split(":", 1)[0])
            if hs and year and re.match(r"^\d{4}$", str(year)):
                u_hd = f"https://www.metacritic.com/movie/{hs}-{year}/"
                if u_hd not in mc_urls:
                    mc_urls.append(u_hd)

    tasks = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        if imdb_id and re.match(r"^tt\d+$", str(imdb_id)):
            tasks.append(ex.submit(_fetch_imdb_graphql, imdb_id, 1.8))
            tasks.append(ex.submit(_probe_imdb_meta, imdb_id, 2.2))
        for u in mc_urls[:2]:
            tasks.append(ex.submit(_probe_mc_url, u, year, 2.2))
        if titles:
            tasks.append(ex.submit(_probe_mc_search, titles[0], year, 2.4))

        if not tasks:
            return {}, False
        done, not_done = concurrent.futures.wait(tasks, timeout=2.1)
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
                return merged, False
        return merged, bool(not_done)


def _resolve_fast_scores(tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key, skip_omdb=False):
    """1단계 초고속 조회 (~0.15~0.55초):
       TMDB(imdb_id 확보) + 공식 IMDb 데이터셋(0.002ms) + IMDb GraphQL(IMDb+Meta) + OMDb(가능 시) 병렬 실행."""
    has_ascii_en = bool(en_title and re.search(r"[A-Za-z]", en_title))
    om = {}
    tm = {}
    gql = {}
    use_omdb = (not skip_omdb) and (not _is_omdb_dead(omdb_key))

    if imdb_id:
        ds_now = _imdb_dataset_rating(imdb_id)
        need_gql_fast = (ds_now is None or not use_omdb) and (not _is_gql_dead())
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
            f_gql = ex.submit(_fetch_imdb_graphql, imdb_id, 1.1) if need_gql_fast else None
            f_om = ex.submit(_fetch_omdb, imdb_id, en_title, year, omdb_key, 1.2) if use_omdb else None
            f_tm = ex.submit(_fetch_tmdb_en, tmdb_id, tmdb_key, 1.2) if (tmdb_id and tmdb_key and not has_ascii_en) else None
            if f_gql is not None:
                try:
                    gql = f_gql.result(timeout=1.25) or {}
                except Exception:
                    gql = {}
            if f_om is not None:
                try:
                    om = f_om.result(timeout=1.35) or {}
                except Exception:
                    om = {}
            if f_tm is not None:
                try:
                    tm = f_tm.result(timeout=1.35) or {}
                except Exception:
                    tm = {}
    elif tmdb_id and tmdb_key:
        if has_ascii_en and use_omdb:
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                f_tm = ex.submit(_fetch_tmdb_en, tmdb_id, tmdb_key, 1.25)
                f_om = ex.submit(_fetch_omdb, "", en_title, year, omdb_key, 1.25)
                try:
                    tm = f_tm.result(timeout=1.4) or {}
                except Exception:
                    tm = {}
                try:
                    om = f_om.result(timeout=1.4) or {}
                except Exception:
                    om = {}
        else:
            tm = _fetch_tmdb_en(tmdb_id, tmdb_key, timeout=1.25)

        tm_iid = (tm.get("imdb_id") or "").strip()
        om_iid = (om.get("imdb_id") or "").strip()
        if tm_iid:
            if om and om_iid != tm_iid:
                om = {}
            ds_now = _imdb_dataset_rating(tm_iid)
            need_om = use_omdb and not om
            need_gql = (not _is_gql_dead()) and (ds_now is None or skip_omdb)
            if need_om or need_gql:
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                    f_gql = ex.submit(_fetch_imdb_graphql, tm_iid, 1.1) if need_gql else None
                    f_om2 = ex.submit(_fetch_omdb, tm_iid, tm.get("en_title") or en_title, tm.get("year") or year, omdb_key, 1.2) if need_om else None
                    if f_gql is not None:
                        try:
                            gql = f_gql.result(timeout=1.25) or {}
                        except Exception:
                            gql = {}
                    if f_om2 is not None:
                        try:
                            om = f_om2.result(timeout=1.35) or {}
                        except Exception:
                            om = {}
    elif en_title and use_omdb:
        om = _fetch_omdb("", en_title, year, omdb_key, timeout=1.25)

    final_iid = tm.get("imdb_id") or om.get("imdb_id") or imdb_id or ""
    final_en = tm.get("en_title") or om.get("en_title") or tm.get("orig_title") or en_title or ""
    final_orig = tm.get("orig_title") or om.get("en_title") or ""
    final_yr = tm.get("year") or om.get("year") or year or ""

    imdb_val = _imdb_dataset_rating(final_iid)
    if imdb_val is None:
        imdb_val = gql.get("imdb")
    if imdb_val is None:
        imdb_val = om.get("imdb")

    meta_val = gql.get("meta") if gql.get("meta") is not None else om.get("meta")

    out = {
        "imdbId": final_iid or None,
        "imdb": imdb_val,
        "meta": meta_val,
        "rt": om.get("rt"),
        "rtAudience": om.get("rt_audience"),
        "rtCertified": False,
        "rtUrl": om.get("rt_url") or None,
        "_en": final_en,
        "_orig": final_orig,
        "_year": final_yr,
        "_rtDone": om.get("rt") is not None,
        "_metaDone": meta_val is not None,
        "_complete": bool(imdb_val is not None and meta_val is not None and om.get("rt") is not None),
    }
    return out


def _enrich_rt_and_store(ckey, base_out):
    """2단계 보강: 누락된 RT · Metascore · IMDb를 병렬 직접 조회하고,
       타임아웃이나 초기 데이터셋 미적재 상태는 장기 캐시하지 않아 불완전 결과를 방지합니다."""
    out = _hydrate_imdb_from_ds(dict(base_out))
    en_title = out.get("_en") or ""
    orig_title = out.get("_orig") or ""
    year = out.get("_year") or ""
    imdb_id = out.get("imdbId") or ""
    known_url = out.get("rtUrl") or ""

    want_rt = out.get("rt") is None and bool(en_title or orig_title or known_url)
    want_meta = (out.get("meta") is None or out.get("imdb") is None) and bool(imdb_id or en_title or orig_title)

    rt_timed_out = False
    mc_timed_out = False

    if want_rt or want_meta:
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            f_rt = ex.submit(_fetch_rt_direct, en_title, year, known_url, orig_title) if want_rt else None
            f_mc = ex.submit(_fetch_meta_direct, imdb_id, en_title, year, orig_title) if want_meta else None
            if f_rt is not None:
                try:
                    rt_hit, rt_timed_out = f_rt.result(timeout=2.3)
                except Exception:
                    rt_hit, rt_timed_out = {}, True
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
                    mc_hit, mc_timed_out = f_mc.result(timeout=2.3)
                except Exception:
                    mc_hit, mc_timed_out = {}, True
                if mc_hit.get("meta") is not None and out.get("meta") is None:
                    out["meta"] = mc_hit["meta"]
                if mc_hit.get("imdb") is not None and out.get("imdb") is None:
                    out["imdb"] = mc_hit["imdb"]

    _hydrate_imdb_from_ds(out)
    ds_ready = _imdb_ds_ready()
    imdb_missing_cold = bool(out.get("imdb") is None and out.get("imdbId") and not ds_ready)
    rt_incomplete = bool(want_rt and out.get("rt") is None and rt_timed_out)
    meta_incomplete = bool(want_meta and out.get("meta") is None and mc_timed_out)

    out["_rtDone"] = not rt_incomplete
    out["_metaDone"] = (not meta_incomplete) and (not imdb_missing_cold)
    is_complete = bool(out["_rtDone"] and out["_metaDone"])
    out["_complete"] = is_complete

    if is_complete and (out.get("rt") is not None or out.get("meta") is not None or out.get("imdb") is not None):
        has_all = (out.get("imdb") is not None and out.get("meta") is not None and out.get("rt") is not None)
        _cache_set(ckey, out, ram_ttl=86400 if has_all else 7200, db_ttl=86400 * (14 if has_all else 4))
    elif imdb_missing_cold:
        _ram_set(ckey, out, 30)
    elif out.get("imdb") is not None or out.get("meta") is not None or out.get("rt") is not None:
        _ram_set(ckey, out, 300)
    else:
        _ram_set(ckey, out, 120)
    return out


def _spawn_rt_bg(ckey, base_out):
    with _RT_BG_LOCK:
        ev = _RT_BG_EVENTS.get(ckey)
        if ev is not None:
            return ev
        ev = threading.Event()
        _RT_BG_EVENTS[ckey] = ev

    def _job():
        try:
            _enrich_rt_and_store(ckey, base_out)
        finally:
            ev.set()
            with _RT_BG_LOCK:
                if _RT_BG_EVENTS.get(ckey) is ev:
                    _RT_BG_EVENTS.pop(ckey, None)

    threading.Thread(target=_job, daemon=True).start()
    return ev


def _public_payload(out, rt_pending=False):
    _hydrate_imdb_from_ds(out)
    ds_ready = _imdb_ds_ready()
    complete = bool(
        (not rt_pending)
        and out.get("_complete", False)
        and (out.get("imdb") is not None or not out.get("imdbId") or ds_ready)
    )
    return {
        "imdbId": out.get("imdbId"),
        "imdb": out.get("imdb"),
        "meta": out.get("meta"),
        "rt": out.get("rt"),
        "rtAudience": out.get("rtAudience"),
        "rtCertified": bool(out.get("rtCertified")),
        "rtUrl": out.get("rtUrl"),
        "rtPending": bool(rt_pending),
        "dsReady": ds_ready,
        "complete": complete,
    }


@bp.route("/api/critics/status", methods=["GET"])
def critics_status():
    with _IMDB_DS_LOCK:
        ds_cnt = len(_IMDB_DS_IDS)
        ds_loading = _IMDB_DS_LOADING
    with _CACHE_LOCK:
        ram_cnt = len(_CACHE)
    return jsonify({
        "ok": True,
        "ver": _CACHE_VER,
        "dsCount": ds_cnt,
        "dsReady": ds_cnt > 10000,
        "dsLoading": ds_loading,
        "omdbAlive": not _is_omdb_dead(DEFAULT_OMDB_KEY),
        "ramEntries": ram_cnt,
    })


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

    base_id = "t:%s" % tmdb_id if tmdb_id else ("i:%s" % imdb_id if imdb_id else "q:%s:%s" % (_norm_title(en_title), year))
    ckey = f"{_CACHE_VER}:{base_id}"

    if rt_only:
        with _RT_BG_LOCK:
            bg_ev = _RT_BG_EVENTS.get(ckey)
        if bg_ev is not None:
            bg_ev.wait(timeout=2.5)
            after_bg = _cache_get(ckey)
            if after_bg is not None:
                return jsonify(_public_payload(after_bg, rt_pending=False))

    cached = _cache_get(ckey)
    if cached is None and tmdb_id:
        leg = _db_get_one("t:%s" % tmdb_id)
        if leg is not None and (leg.get("imdb") is not None or leg.get("meta") is not None or leg.get("rt") is not None):
            cached = _hydrate_imdb_from_ds(leg)
            _ram_set(ckey, cached, 1800)
    if cached is not None:
        rt_done = bool(cached.get("_rtDone") or cached.get("rt") is not None)
        meta_done = bool(cached.get("_metaDone") or cached.get("meta") is not None)
        need_rt = (not rt_done) and bool(cached.get("_en") or cached.get("_orig") or cached.get("rtUrl"))
        need_meta = (not meta_done) and bool(cached.get("imdbId") or cached.get("_en") or cached.get("_orig"))
        need_enrich = need_rt or need_meta
        if (not need_enrich) or fast_mode:
            if need_enrich and fast_mode:
                _spawn_rt_bg(ckey, cached)
            return jsonify(_public_payload(cached, rt_pending=need_enrich))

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
        wait_ev.wait(timeout=2.5)
        after = _cache_get(ckey)
        if after is not None:
            rt_done = bool(after.get("_rtDone") or after.get("rt") is not None)
            meta_done = bool(after.get("_metaDone") or after.get("meta") is not None)
            return jsonify(_public_payload(after, rt_pending=(fast_mode and not (rt_done and meta_done))))

    try:
        base = cached if (rt_only and cached is not None) else _resolve_fast_scores(
            tmdb_id, imdb_id, en_title, year, omdb_key, tmdb_key
        )

        if fast_mode:
            need_rt = (base.get("rt") is None) and bool(base.get("_en") or base.get("_orig") or base.get("rtUrl"))
            need_meta = (base.get("meta") is None or base.get("imdb") is None) and bool(base.get("imdbId") or base.get("_en") or base.get("_orig"))
            need_enrich = need_rt or need_meta
            if not need_enrich:
                base["_rtDone"] = True
                base["_metaDone"] = True
                base["_complete"] = True
                _cache_set(ckey, base, ram_ttl=86400, db_ttl=86400 * 14)
                return jsonify(_public_payload(base, rt_pending=False))
            if base.get("imdb") is not None or base.get("meta") is not None or base.get("rt") is not None or base.get("imdbId"):
                _ram_set(ckey, base, 180)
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
    """홈 큐레이션 배치 검증 전용 초고속 조회 (OMDb 쿼터 보호, 공식 데이터셋 + IMDb GraphQL)."""
    tid = str(tmdb_id or "").strip()
    ck = f"{_CACHE_VER}:t:{tid}"
    mc_k = f"{_CACHE_VER}:mc:{tid}"
    if tid and tid.isdigit():
        full = _ram_get(ck)
        if full is not None:
            return {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt"), "imdbId": full.get("imdbId")}
        mc_hit = _ram_get(mc_k)
        if mc_hit is not None:
            return mc_hit

    base = _resolve_fast_scores(tid, "", str(en_title or "").strip(), str(year or "").strip()[:4], omdb_key, tmdb_key, skip_omdb=True)
    res = {
        "meta": base.get("meta"),
        "imdb": base.get("imdb"),
        "rt": base.get("rt"),
        "imdbId": base.get("imdbId"),
    }
    if tid and tid.isdigit():
        if base.get("meta") is not None or base.get("imdb") is not None:
            _ram_set(mc_k, res, 7200)
        else:
            _ram_set(mc_k, res, 180)
    return res


@bp.route("/api/critics/batch", methods=["POST"])
def get_critics_batch():
    """여러 작품의 IMDb · 메타크리틱 점수를 DB 캐시 + 공식 데이터셋 + GraphQL로 반환 (워커 6 상한)."""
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
        if len(uniq) >= 24:
            break

    scores = {}
    miss_ram = []
    for tid, en, yr in uniq:
        full = _ram_get(f"{_CACHE_VER}:t:{tid}")
        if full is not None:
            scores[tid] = {"meta": full.get("meta"), "imdb": full.get("imdb"), "rt": full.get("rt"), "imdbId": full.get("imdbId")}
            continue
        mc_hit = _ram_get(f"{_CACHE_VER}:mc:{tid}")
        if mc_hit is not None:
            scores[tid] = mc_hit
            continue
        miss_ram.append((tid, en, yr))

    todo = []
    if miss_ram:
        db_hits = _db_get_many([f"{_CACHE_VER}:t:{t[0]}" for t in miss_ram])
        for tid, en, yr in miss_ram:
            hit = db_hits.get(f"{_CACHE_VER}:t:{tid}")
            if hit is not None:
                _ram_set(f"{_CACHE_VER}:t:{tid}", hit, 3600)
                scores[tid] = {"meta": hit.get("meta"), "imdb": hit.get("imdb"), "rt": hit.get("rt"), "imdbId": hit.get("imdbId")}
            else:
                todo.append((tid, en, yr))

    if todo:
        workers = min(6, len(todo))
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
