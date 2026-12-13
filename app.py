# app.py — 구글 로그인이 붙은 서버

import math
import os
import re
from flask import Flask, jsonify, session, redirect, url_for, request, Response
from authlib.integrations.flask_client import OAuth
from dotenv import load_dotenv

import db
from cinema import bp as cinema_bp
from nationwide import bp as nationwide_bp
from biff import bp as biff_bp
import watch as _watch
from watch import bp as watch_bp
from critics import bp as critics_bp
from mood import bp as mood_bp
from talk import bp as talk_bp
from social import bp as social_bp
from lists import bp as lists_bp

load_dotenv()


def _db_conn():
    fn = getattr(db, "pooled_connect", None)
    return fn() if callable(fn) else db.connect()

# static_url_path="" — static 폴더의 파일을 주소 맨 위에서 바로 내보냅니다
app = Flask(__name__, static_folder="static", static_url_path="")
app.json.ensure_ascii = False

# Render 리버스 프록시(HTTPS) 뒤에서 url_for(..., _external=True)가 항상 https:// 로 생성되도록 보정
from werkzeug.middleware.proxy_fix import ProxyFix as _ProxyFix
app.wsgi_app = _ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)

# 쿠키에 서명하는 데 쓰는 열쇠. 이게 없으면 session 을 쓸 수 없습니다.
app.secret_key = os.environ["FLASK_SECRET"]
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_HTTPONLY"] = True
if os.environ.get("RENDER") or os.environ.get("RENDER_EXTERNAL_URL"):
    app.config["SESSION_COOKIE_SECURE"] = True

app.register_blueprint(cinema_bp)
app.register_blueprint(nationwide_bp)
app.register_blueprint(biff_bp)
app.register_blueprint(watch_bp)          # 온라인 시네마(같이 보기) — watch.py
app.register_blueprint(critics_bp)        # IMDb · 메타크리틱 · 로튼토마토 — critics.py
app.register_blueprint(mood_bp)           # 기분 문장 맞춤 영화 추천 — mood.py
app.register_blueprint(talk_bp)           # 이슈 영화 실시간 톡 — talk.py
app.register_blueprint(social_bp)         # 유저 팔로우 · 취향 궁합 분석 — social.py
app.register_blueprint(lists_bp)          # 공개 프로필 · 3D 진열장 공유 · 유저 커스텀 리스트 — lists.py


# ── 주소 이전 ── onrender 주소로 페이지를 열면 Vercel 로 보냅니다.
_OLD_HOST = "filmicarchive-server.onrender.com"
_NEW_ORIGIN = "https://filmicarchive-server.vercel.app"


@app.before_request
def _move_to_vercel():
    path = request.path
    if (request.host != _OLD_HOST
            or request.method != "GET"
            or path.startswith("/api/")
            or "text/html" not in request.headers.get("Accept", "")):
        return None
    query = request.query_string.decode("latin-1")
    return redirect(_NEW_ORIGIN + path + ("?" + query if query else ""), code=302)


# ── 점검 모드 ── Vercel 에서는 상영관만 막습니다 (Render 에서는 아무 일도 하지 않음).
#   환경변수 MAINTENANCE: "theater"(상영관만) · "all"(사이트 전체) · "off"(해제)
_MAINTENANCE = os.environ.get("MAINTENANCE") or ("theater" if os.environ.get("VERCEL") else "off")


@app.before_request
def _maintenance_guard():
    rule = request.url_rule.rule if request.url_rule else ""
    theater = (rule == "/api/watch/rooms" or rule == "/watch/<code>"
               or rule == "/api/watch/<code>" or rule.startswith("/api/watch/<code>/"))
    if not (_MAINTENANCE == "all" or (_MAINTENANCE == "theater" and theater)):
        return None
    msg = "지금은 점검 중이에요. 잠시 후 다시 찾아 주세요."
    headers = {"Cache-Control": "no-store"}
    if request.path.startswith("/api/") or request.path == "/me":
        return jsonify({"ok": False, "error": msg}), 503, headers
    html = ('<!doctype html><html lang="ko"><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1"><title>점검 중</title>'
            '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#111;color:#eee;'
            'font-family:sans-serif;text-align:center;padding:24px;box-sizing:border-box">'
            f'<div><h1>점검 중</h1><p>{msg}</p></div></body></html>')
    return Response(html, status=503, mimetype="text/html", headers=headers)

import gzip as _gzip
try:
    import brotli as _brotli
except Exception:
    _brotli = None
import hashlib as _hashlib
import threading as _threading

_GZIP_CACHE = {}  # (path, raw_len, etag_or_sha) -> gz_bytes
_GZIP_LOCK = _threading.Lock()
_GZIP_MIMES = (
    "text/html", "text/css", "application/javascript", "text/javascript",
    "application/json", "image/svg+xml",
)

import time as _time
from collections import deque as _deque
from urllib.parse import urlparse as _urlparse
import requests as _sec_requests
from requests.adapters import HTTPAdapter as _SecHTTPAdapter

# ── 1단계 서버 방어: 크롤러 · 봇 차단, 동일 출처 API 보호, IP 속도 제한 ──
_BAD_UA_TOKENS = (
    "curl/", "wget/", "python-requests", "python-urllib", "aiohttp", "httpx",
    "scrapy", "httpclient", "go-http-client", "libwww-perl", "java/",
    "node-fetch", "undici", "axios/", "headlesschrome", "phantomjs",
    "selenium", "puppeteer", "playwright",
    "gptbot", "chatgpt-user", "oai-searchbot", "claudebot", "anthropic-ai",
    "ccbot", "bytespider", "petalbot", "semrushbot", "ahrefsbot", "mj12bot",
    "dotbot", "dataforseobot", "amazonbot", "meta-externalagent",
    "google-extended", "applebot-extended", "perplexitybot", "diffbot",
    "barkrowler", "yandexbot", "baiduspider", "sogou",
)
_SOCIAL_PREVIEW_UAS = (
    "kakaotalk-scrap", "facebookexternalhit", "twitterbot",
    "slackbot", "discordbot", "telegrambot", "yeti",
)
_DIRECT_NAV_BLOCKED_API = (
    "/api/tmdb/",
    "/api/critics/snapshot",
    "/api/critics/batch",
    "/api/collection-posters",
    "/api/collection-posters/resolve",
    "/api/home/boot-bundle",
    "/api/home/curated-snapshot",
    "/api/records",
    "/api/mood-recommend",
)
_IMG_EXEMPT_PREFIXES = (
    "/api/watch/tmdb-img/",
    "/api/watch/poster/",
    "/api/watch/logo/",
    "/api/watch/quiz-img",
    "/api/watch/shop-poster/",
    "/api/posts/images/",
)
_STATIC_EXEMPT_PREFIXES = (
    "/app.css",
    "/app.js",
    "/shelf3d.js",
    "/watchroom/",
    "/favicon",
    "/og-v2.png",
    "/apple-touch-icon.png",
    "/shelf-",
    "/shelf-assets/",
    "/tmdb.svg",
    "/tabs/",
)

_RL_BUCKETS = {}  # (ip, tier) -> deque[ts]
_RL_LOCK = _threading.Lock()


def _client_ip():
    xff = (request.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
    return xff or (request.remote_addr or "0.0.0.0")


def _check_rate_limit(ip, tier, limit, window_sec=60.0):
    now = _time.monotonic()
    cutoff = now - window_sec
    key = (ip, tier)
    with _RL_LOCK:
        if len(_RL_BUCKETS) > 2500:
            stale = [k for k, dq in _RL_BUCKETS.items() if not dq or dq[-1] < cutoff]
            for k in stale:
                _RL_BUCKETS.pop(k, None)
            if len(_RL_BUCKETS) > 2500:
                _RL_BUCKETS.clear()
        dq = _RL_BUCKETS.get(key)
        if dq is None:
            dq = _deque()
            _RL_BUCKETS[key] = dq
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= limit:
            return False
        dq.append(now)
        return True


def _host_matches(url_str, req_host):
    if not url_str or not req_host:
        return True
    try:
        netloc = (_urlparse(url_str).netloc or "").lower()
        return (not netloc) or (netloc == req_host.lower())
    except Exception:
        return False


@app.before_request
def _anti_crawl_guard():
    path = request.path or "/"
    if path in ("/healthz", "/robots.txt", "/login", "/callback", "/logout"):
        return None
    if path.startswith(_STATIC_EXEMPT_PREFIXES):
        return None

    ua_raw = (request.headers.get("User-Agent") or "").strip()
    ua = ua_raw.lower()

    # 공유 미리보기 봇은 메인/상영관 HTML에만 허용
    is_social = any(tok in ua for tok in _SOCIAL_PREVIEW_UAS)
    if is_social and not path.startswith("/api/"):
        return None

    # 빈 UA 또는 크롤러/스크래퍼/AI 수집 봇 차단
    if (not ua) or any(tok in ua for tok in _BAD_UA_TOKENS):
        return Response("Forbidden", status=403, mimetype="text/plain")

    is_api = path.startswith("/api/")
    if is_api:
        req_host = request.host or ""
        sfs = (request.headers.get("Sec-Fetch-Site") or "").strip().lower()
        sfm = (request.headers.get("Sec-Fetch-Mode") or "").strip().lower()
        origin = (request.headers.get("Origin") or "").strip()
        referer = (request.headers.get("Referer") or "").strip()

        # 타 사이트에서의 무단 API 호출(크로스 오리진) 차단
        if sfs and sfs not in ("same-origin", "same-site", "none"):
            return jsonify({"error": "접근이 제한된 요청입니다"}), 403
        if origin and not _host_matches(origin, req_host):
            return jsonify({"error": "허용되지 않은 출처입니다"}), 403
        if referer and not _host_matches(referer, req_host):
            return jsonify({"error": "허용되지 않은 참조 경로입니다"}), 403

        # 브라우저 주소창에 직접 JSON API 주소를 쳐서 덤프하는 행위 차단 (이미지·상태 확인 제외)
        if sfm == "navigate" and any(path.startswith(p) for p in _DIRECT_NAV_BLOCKED_API):
            return Response("Forbidden", status=403, mimetype="text/plain")

    # SSE · 이미지 프록시는 속도 제한 제외
    if path.endswith(("/events", "/stream")) or path.startswith(_IMG_EXEMPT_PREFIXES):
        return None

    ip = _client_ip()
    if path.startswith("/api/tmdb/"):
        ok = _check_rate_limit(ip, "tmdb", 260, 60.0)
    elif path == "/api/critics/snapshot":
        ok = _check_rate_limit(ip, "snap", 20, 60.0)
    elif path == "/api/mood-recommend":
        ok = _check_rate_limit(ip, "mood", 25, 60.0)
    elif path.startswith("/api/critics"):
        ok = _check_rate_limit(ip, "crit", 120, 60.0)
    elif path.startswith("/api/watch/") and path.endswith("/act"):
        # 3D 상영관 실시간 이동·테마 전환·재생 조작은 watch.py 내부 토큰 버킷과 별도로 넉넉히 허용
        ok = _check_rate_limit(ip, "watch_act", 900, 60.0)
    elif is_api:
        ok = _check_rate_limit(ip, "api", 260, 60.0)
    elif path in _SPA_PATHS or path in ("/shop3d", "/cut") or path.startswith(("/watch/", "/cut/", "/u/", "/list/")):
        ok = _check_rate_limit(ip, "page", 80, 60.0)
    else:
        ok = True

    if not ok:
        resp = jsonify({"error": "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."})
        resp.status_code = 429
        resp.headers["Retry-After"] = "30"
        return resp
    return None


@app.route("/robots.txt")
def robots_txt():
    return Response("User-agent: *\nDisallow: /\n", mimetype="text/plain", headers={"Cache-Control": "public, max-age=86400"})


# ── 2단계 보안: 서버 전용 TMDB 프록시 (클라이언트 소스에 API 키 0% 노출) ──
_SERVER_TMDB_KEY = (os.environ.get("TMDB_API_KEY") or "03d13268fd8493feaf306767a3791f7a").strip()
_TMDB_PROXY_SESSION = _sec_requests.Session()
_TMDB_PROXY_SESSION.mount("https://", _SecHTTPAdapter(pool_connections=24, pool_maxsize=24, max_retries=0))
_TMDB_PROXY_CACHE = {}  # cache_key -> (expires_at, status_code, body_bytes)
_TMDB_PROXY_LOCK = _threading.Lock()
_TMDB_ALLOWED_PREFIXES = (
    "movie/", "search/", "discover/", "person/", "trending/", "genre/", "configuration",
)


_TMDB_PROXY_INFLIGHT = {}
_TMDB_PROXY_IF_LOCK = _threading.Lock()


@app.route("/api/tmdb/<path:subpath>", methods=["GET"])
def tmdb_proxy(subpath):
    clean = (subpath or "").lstrip("/")
    if not clean or ".." in clean or "\\" in clean or not clean.startswith(_TMDB_ALLOWED_PREFIXES):
        return jsonify({"error": "허용되지 않은 TMDB 경로입니다"}), 400
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"error": "서버 TMDB 키가 설정되지 않았습니다"}), 500

    params = {}
    for k, v in request.args.items():
        if k.lower() == "api_key":
            continue
        params[k] = v
    if "language" not in params:
        params["language"] = "ko-KR"

    ckey = clean + "?" + "&".join(f"{k}={params[k]}" for k in sorted(params.keys()))
    now = _time.monotonic()
    with _TMDB_PROXY_LOCK:
        hit = _TMDB_PROXY_CACHE.get(ckey)
        if hit and hit[0] > now:
            return Response(hit[2], status=hit[1], mimetype="application/json", headers={"Cache-Control": "public, max-age=600, stale-while-revalidate=1800", "X-Cache": "RAM"})

    is_movie_detail = bool(re.match(r"^movie/\d+$", clean))
    db_md_key = f"md:v1:{ckey}" if is_movie_detail else None
    if db_md_key and "_akv_get_one" in globals():
        db_md = _akv_get_one(db_md_key, 7 * 86400)
        if isinstance(db_md, dict) and db_md.get("id"):
            body_db = json.dumps(db_md, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            with _TMDB_PROXY_LOCK:
                if len(_TMDB_PROXY_CACHE) >= 300:
                    _TMDB_PROXY_CACHE.clear()
                _TMDB_PROXY_CACHE[ckey] = (now + 1800.0, 200, body_db)
            return Response(body_db, status=200, mimetype="application/json", headers={"Cache-Control": "public, max-age=600, stale-while-revalidate=1800", "X-Cache": "DB"})

    headers = {"User-Agent": "FILM-ARCHIVE/1.0", "Accept": "application/json"}
    upstream_params = dict(params)
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        upstream_params["api_key"] = key

    wait_ev = None
    with _TMDB_PROXY_IF_LOCK:
        ex_ev = _TMDB_PROXY_INFLIGHT.get(ckey)
        if ex_ev is not None:
            wait_ev = ex_ev
        else:
            _TMDB_PROXY_INFLIGHT[ckey] = _threading.Event()
    if wait_ev is not None:
        wait_ev.wait(timeout=4.5)
        with _TMDB_PROXY_LOCK:
            hit2 = _TMDB_PROXY_CACHE.get(ckey)
            if hit2 and hit2[0] > _time.monotonic():
                return Response(hit2[2], status=hit2[1], mimetype="application/json", headers={"Cache-Control": "public, max-age=600, stale-while-revalidate=1800"})

    try:
        r = None
        for _att in range(2):
            r = _TMDB_PROXY_SESSION.get(
                f"https://api.themoviedb.org/3/{clean}",
                params=upstream_params,
                headers=headers,
                timeout=6.5,
            )
            if r.status_code not in (429, 500, 502, 503, 504) or _att == 1:
                break
            _time.sleep(0.28)
        body = r.content
        if r.status_code == 200 and is_movie_detail and len(body) < 3_500_000:
            # v397: 작품 상세 응답의 비대한 images/credits/videos 배열을 경량 절삭 (~800KB -> ~20KB) + PostgreSQL 영구 캐시!
            try:
                _md_obj = r.json()
                if isinstance(_md_obj, dict) and _md_obj.get("id"):
                    _imgs = _md_obj.get("images")
                    if isinstance(_imgs, dict):
                        if isinstance(_imgs.get("backdrops"), list): _imgs["backdrops"] = _imgs["backdrops"][:24]
                        if isinstance(_imgs.get("posters"), list):   _imgs["posters"]   = _imgs["posters"][:18]
                        if isinstance(_imgs.get("logos"), list):     _imgs["logos"]     = _imgs["logos"][:8]
                    _creds = _md_obj.get("credits")
                    if isinstance(_creds, dict):
                        if isinstance(_creds.get("cast"), list): _creds["cast"] = _creds["cast"][:24]
                        if isinstance(_creds.get("crew"), list):
                            _key_jobs = {"Director", "Screenplay", "Writer", "Director of Photography", "Original Music Composer", "Editor", "Producer"}
                            _pri = [c for c in _creds["crew"] if isinstance(c, dict) and c.get("job") in _key_jobs]
                            _creds["crew"] = _pri[:45] if _pri else _creds["crew"][:45]
                    _vids = _md_obj.get("videos")
                    if isinstance(_vids, dict) and isinstance(_vids.get("results"), list):
                        _vids["results"] = _vids["results"][:16]
                    body = json.dumps(_md_obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
                    if db_md_key and "_akv_save_async" in globals():
                        _akv_save_async({db_md_key: _md_obj})
            except Exception:
                pass
        if r.status_code == 200 and len(body) < 600_000:
            ttl = 3600.0 if clean.startswith(("configuration", "genre/")) else (1800.0 if clean.startswith("movie/") else 900.0)
            with _TMDB_PROXY_LOCK:
                if len(_TMDB_PROXY_CACHE) >= 300:
                    expired = [k for k, v in _TMDB_PROXY_CACHE.items() if v[0] <= now]
                    for k in expired:
                        _TMDB_PROXY_CACHE.pop(k, None)
                    if len(_TMDB_PROXY_CACHE) >= 300:
                        for k in list(_TMDB_PROXY_CACHE.keys())[:80]:
                            _TMDB_PROXY_CACHE.pop(k, None)
                _TMDB_PROXY_CACHE[ckey] = (now + ttl, 200, body)
        return Response(body, status=r.status_code, mimetype="application/json", headers={"Cache-Control": "public, max-age=600, stale-while-revalidate=1800"})
    except Exception:
        return jsonify({"error": "TMDB 서버 연결에 실패했습니다"}), 502
    finally:
        if wait_ev is None:
            with _TMDB_PROXY_IF_LOCK:
                ev_done = _TMDB_PROXY_INFLIGHT.pop(ckey, None)
                if ev_done:
                    ev_done.set()

# ── 홈 상단 큐레이션 1-요청 초고속 일괄 리졸버 (서버 RAM 캐시 + 12병렬 TMDB 조회) ──
import math as _cur_math
import concurrent.futures as _cur_cf

# 4개 풀 완전 분리 (부모 풀 -> 자식 풀 제출 시 스레드풀 데드락 0% 원천 차단!)
_CUR_RESOLVE_POOL = _cur_cf.ThreadPoolExecutor(max_workers=4, thread_name_prefix="cur-user")
_CUR_SUB_POOL     = _cur_cf.ThreadPoolExecutor(max_workers=2, thread_name_prefix="cur-sub")
_CUR_DB_POOL      = _cur_cf.ThreadPoolExecutor(max_workers=1,  thread_name_prefix="cur-db")
_BG_PREWARM_POOL  = _cur_cf.ThreadPoolExecutor(max_workers=2,  thread_name_prefix="bg-prewarm")
_CUR_RESOLVE_CACHE = {}   # cache_key -> (expires_at, norm_dict)
_CUR_RESOLVE_LOCK  = _threading.Lock()
_CUR_DB_LOADED     = False
_CUR_DB_WRITE_BUF  = {}   # cache_key -> norm_dict (pending async DB batch upsert)
_CUR_DB_WRITE_LOCK = _threading.Lock()
_CUR_DB_FLUSH_SCHED = False
_CUR_SNAP_VER      = 1
_CUR_SNAP_MEM      = {"ver": 0, "etag": "", "raw": b"", "gz": b""}
_CUR_SNAP_LOCK     = _threading.Lock()
_USER_CUR_ACTIVE   = 0
_LAST_USER_CUR_AT  = 0.0
_USER_CUR_LOCK     = _threading.Lock()


def _load_cur_resolve_db_cache():
    """서버 기동 시 PostgreSQL 영구 캐시(curated_resolve_cache)를 DDL 락 없이 RAM으로 1회 일괄 적재 (~25ms)."""
    global _CUR_DB_LOADED, _HOME_BASE_CACHE, _HOME_BASE_VER
    if _CUR_DB_LOADED:
        return len(_CUR_RESOLVE_CACHE)
    try:
        import json as _cj
        rows = []
        with _db_conn() as conn:
            try:
                with conn.cursor() as cur:
                    cur.execute("SELECT cache_key, payload FROM curated_resolve_cache")
                    rows = cur.fetchall()
            except Exception:
                conn.rollback()
                with conn.cursor() as cur:
                    cur.execute(
                        "CREATE TABLE IF NOT EXISTS curated_resolve_cache ("
                        "cache_key TEXT PRIMARY KEY, "
                        "payload JSONB NOT NULL, "
                        "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())"
                    )
                conn.commit()
                rows = []
        now = _time.monotonic()
        loaded = 0
        persisted_base = None
        with _CUR_RESOLVE_LOCK:
            for ck, pl in rows:
                if not ck or not pl:
                    continue
                if isinstance(pl, str):
                    try:
                        pl = _cj.loads(pl)
                    except Exception:
                        continue
                if str(ck) == "__home_base_v1__" and isinstance(pl, dict) and pl.get("ok"):
                    persisted_base = pl
                    continue
                if isinstance(pl, dict) and pl.get("id") and pl.get("poster_path"):
                    _CUR_RESOLVE_CACHE[str(ck)] = (now + 14 * 86400.0, pl)
                    loaded += 1
        if persisted_base is not None:
            with _HOME_BASE_LOCK:
                if _HOME_BASE_CACHE[1] is None:
                    # DB 영구 백업으로 콜드스타트 직후 0.02초 응답 (30분 유효 + 만료 후 SWR 백그라운드 갱신)
                    _HOME_BASE_CACHE = (now + 1800.0, persisted_base)
                    _HOME_BASE_VER += 1
        global _CUR_SNAP_VER
        if loaded:
            _CUR_SNAP_VER += 1
        _CUR_DB_LOADED = True
        return loaded
    except Exception:
        return 0


def _flush_cur_resolve_db_buf():
    global _CUR_DB_FLUSH_SCHED
    _time.sleep(1.5)
    with _CUR_DB_WRITE_LOCK:
        batch = dict(_CUR_DB_WRITE_BUF)
        _CUR_DB_WRITE_BUF.clear()
        _CUR_DB_FLUSH_SCHED = False
    if not batch:
        return
    try:
        import json as _cj
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS curated_resolve_cache ("
                    "cache_key TEXT PRIMARY KEY, "
                    "payload JSONB NOT NULL, "
                    "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())"
                )
                rows_to_put = [(ck, _cj.dumps(pl, ensure_ascii=False)) for ck, pl in batch.items()]
                cur.executemany(
                    "INSERT INTO curated_resolve_cache (cache_key, payload, updated_at) "
                    "VALUES (%s, %s::jsonb, now()) "
                    "ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
                    rows_to_put,
                )
            conn.commit()
    except Exception:
        pass


def _queue_cur_resolve_db_save(ck, norm):
    global _CUR_DB_FLUSH_SCHED
    if not ck or not isinstance(norm, dict) or not norm.get("id") or not norm.get("poster_path"):
        return
    with _CUR_DB_WRITE_LOCK:
        _CUR_DB_WRITE_BUF[ck] = norm
        if not _CUR_DB_FLUSH_SCHED:
            _CUR_DB_FLUSH_SCHED = True
            _CUR_DB_POOL.submit(_flush_cur_resolve_db_buf)


def _extract_index_curated_entries():
    """v400: static/chunks/home_decks.js (폴백: app.js / index.html)에서 모든 홈 큐레이션 덱 영화(~520편)를 자동 추출."""
    try:
        sdir = app.static_folder or "static"
        txt = ""
        for cand in (os.path.join("chunks", "home_decks.js"), "app.js", "index.html"):
            fp = os.path.join(sdir, cand)
            if os.path.isfile(fp):
                with open(fp, "r", encoding="utf-8", errors="replace") as f:
                    raw_t = f.read()
                if ("__FA_HOME_DECKS__" in raw_t) or ("HOME_FESTIVAL_DECKS" in raw_t):
                    txt = raw_t
                    break
        if not txt:
            return []
        # home_decks.js는 파일 전체가 덱 정의이므로 그대로 파싱; 레거시 파일이면 구간만 슬라이스
        if "var HOME_FESTIVAL_DECKS = [" in txt:
            s = txt.find("var HOME_FESTIVAL_DECKS = [")
            e = txt.find("var HOME_TREND_DECKS = [", s)
            blk = txt[s:e] if (s != -1 and e != -1) else txt[s:]
        else:
            blk = txt
        chunks = re.split(r'(?=\{\s*"?id"?\s*:\s*"[^"]+")', blk)
        row_re = re.compile(
            r'\[\s*(\d{4})\s*,\s*"([^"]+)"'
            r'(?:\s*,\s*"([^"]*)")?'
            r'(?:\s*,\s*(\d+))?'
            r'(?:\s*,\s*"([^"]*)")?'
            r'(?:\s*,\s*(true|false|1|0))?'
        )
        seen = set()
        out = []
        for ch in chunks:
            if "list:" not in ch and '"list":' not in ch:
                continue
            m_dl = re.search(r'"?defaultLang"?\s*:\s*"([^"]*)"', ch)
            def_lang = m_dl.group(1) if m_dl else ""
            # list:[ ... ] 끝 괄호까지 안전 추출 (단일/멀티라인 모두 지원)
            m_lstart = re.search(r'"?list"?\s*:\s*\[', ch)
            if not m_lstart:
                continue
            pos = m_lstart.end()
            depth = 1
            in_str = False
            esc_c = False
            end_pos = pos
            while end_pos < len(ch) and depth > 0:
                c = ch[end_pos]
                if in_str:
                    if esc_c:
                        esc_c = False
                    elif c == "\\":
                        esc_c = True
                    elif c == '"':
                        in_str = False
                else:
                    if c == '"':
                        in_str = True
                    elif c == "[":
                        depth += 1
                    elif c == "]":
                        depth -= 1
                end_pos += 1
            list_body = ch[pos:max(pos, end_pos - 1)]
            for rm in row_re.finditer(list_body):
                yr = int(rm.group(1))
                ko = rm.group(2)
                en = rm.group(3) or ""
                ftid = int(rm.group(4) or 0)
                wlang = rm.group(5) or def_lang or ""
                is_doc = 1 if rm.group(6) in ("true", "1") else 0
                ck = f"{ko}|{yr}|{wlang}|{ftid}"
                if ck not in seen:
                    seen.add(ck)
                    out.append([yr, ko, en, ftid, wlang, is_doc])
        return out
    except Exception:
        return []
_COL_POSTERS_MEM = (0.0, {})   # (expires_at, { "제목|연도": (tmdb_id, poster_path, year) })
_COL_POSTERS_LOCK = _threading.Lock()


def _get_col_posters_mem():
    global _COL_POSTERS_MEM
    now = _time.monotonic()
    with _COL_POSTERS_LOCK:
        exp, cached = _COL_POSTERS_MEM
        if cached and exp > now:
            return cached
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT key, tmdb_id, poster_path, year FROM collection_posters")
                rows = cur.fetchall()
        data = {r[0]: (int(r[1]), str(r[2]), r[3]) for r in rows if r and r[0] and r[1] and r[2]}
        with _COL_POSTERS_LOCK:
            _COL_POSTERS_MEM = (_time.monotonic() + 1800.0, data)
        return data
    except Exception:
        with _COL_POSTERS_LOCK:
            return _COL_POSTERS_MEM[1] or {}
_CUR_NORM_RE = re.compile(r"[\s·.,'\":!?\-–—()\[\]]+")


def _cur_norm(s):
    return _CUR_NORM_RE.sub("", str(s or "").replace("′", "'").replace("’", "'").replace("‘", "'").replace("`", "'")).lower()


def _cur_lang_ok(actual, want):
    if not want or not actual:
        return True
    if want == actual:
        return True
    if want in ("zh", "cn") and actual in ("zh", "cn", "yue"):
        return True
    if want == "no" and actual in ("no", "nb", "nn"):
        return True
    return False


def _cur_tmdb_get(subpath, params, key, timeout=3.2):
    headers = {"User-Agent": "FILM-ARCHIVE/1.0", "Accept": "application/json"}
    p = dict(params or {})
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        p["api_key"] = key
    url = f"https://api.themoviedb.org/3/{subpath.lstrip('/')}"
    for attempt in range(2):
        try:
            r = _TMDB_PROXY_SESSION.get(url, params=p, headers=headers, timeout=timeout)
            if r.ok:
                return r.json()
            if r.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                _time.sleep(0.25)
                continue
            return None
        except Exception:
            if attempt == 0:
                _time.sleep(0.15)
                continue
            return None
    return None


def _cur_has_vote(pl):
    """v416: 평점이 존재하거나 TMDB 실조회(_vchecked)로 미집계 확인된 항목만 정상 캐시 히트로 간주."""
    if not isinstance(pl, dict):
        return False
    try:
        if float(pl.get("vote_average") or 0) > 0.0:
            return True
    except Exception:
        pass
    return bool(pl.get("_vchecked"))


def _cur_resolve_one(entry, key):
    try:
        yr = int(entry[0] or 0)
    except Exception:
        yr = 0
    ko = str(entry[1] or "").strip()
    en = str(entry[2] or "").strip() if len(entry) > 2 else ""
    try:
        fixed_tid = int(entry[3] or 0) if len(entry) > 3 else 0
    except Exception:
        fixed_tid = 0
    want_lang = str(entry[4] or "").strip() if len(entry) > 4 else ""
    is_doc = bool(entry[5]) if len(entry) > 5 else False

    ck = f"{ko}|{yr}|{want_lang}|{fixed_tid}"
    now = _time.monotonic()
    prev_hit = None
    with _CUR_RESOLVE_LOCK:
        hit = _CUR_RESOLVE_CACHE.get(ck)
        if hit and hit[0] > now and _cur_has_vote(hit[1]):
            return hit[1]
        if hit and isinstance(hit[1], dict) and hit[1].get("id") and hit[1].get("poster_path"):
            prev_hit = hit[1]

    # v416: collection_posters 또는 기존 0점 캐시에서 tmdb_id를 확보했으면 movie/{tid} 단일 조회로 실제 평점 보강
    col_fallback = None
    if prev_hit is not None:
        if not fixed_tid:
            try:
                fixed_tid = int(prev_hit["id"])
            except Exception:
                fixed_tid = 0
        col_fallback = prev_hit
    elif not fixed_tid and not want_lang and ko and yr:
        cmap = _get_col_posters_mem()
        ch = cmap.get(f"{ko}|{yr}") or cmap.get(f"{ko}|{yr + 1}") or cmap.get(f"{ko}|{yr - 1}")
        if ch and ch[0] and ch[1]:
            fixed_tid = int(ch[0])
            col_fallback = {
                "id": fixed_tid,
                "title": ko,
                "original_title": en,
                "release_date": f"{ch[2] or yr}-01-01",
                "poster_path": str(ch[1]),
                "vote_average": 0.0,
                "genre_ids": [],
                "overview": "",
            }

    m = None
    if fixed_tid > 0:
        d = _cur_tmdb_get(f"movie/{fixed_tid}", {"language": "ko-KR"}, key, timeout=2.8)
        if isinstance(d, dict) and d.get("id") and (d.get("poster_path") or (col_fallback and col_fallback.get("poster_path"))):
            if not d.get("poster_path") and col_fallback:
                d = dict(d)
                d["poster_path"] = col_fallback["poster_path"]
            m = d
    else:
        want_ko = _cur_norm(ko)
        want_en = _cur_norm(en)
        is_multi_en = " " in en

        def score_list(lst):
            if not isinstance(lst, list) or not lst:
                return None
            best, best_sc, best_exact = None, -1.0, False
            for cand in lst:
                if not isinstance(cand, dict) or not cand.get("id") or not cand.get("poster_path"):
                    continue
                rd = str(cand.get("release_date") or "")
                my = int(rd[:4]) if len(rd) >= 4 and rd[:4].isdigit() else 0
                yd = abs(my - yr) if (my and yr) else 9
                if my and yr and yd > 2:
                    continue
                mt = _cur_norm(cand.get("title"))
                mo = _cur_norm(cand.get("original_title"))
                exact_ko = bool(want_ko and (mt == want_ko or mo == want_ko))
                exact_en = bool(want_en and (mo == want_en or mt == want_en))
                partial_ko = (not exact_ko) and len(want_ko) >= 3 and (want_ko in mt or want_ko in mo)
                partial_en = (not exact_en) and is_multi_en and len(want_en) >= 7 and (want_en in mo or want_en in mt)
                if not (exact_ko or exact_en or partial_ko or partial_en):
                    continue
                vc = float(cand.get("vote_count") or 0)
                va = float(cand.get("vote_average") or 0)
                sc = 95.0 if yd == 0 else (65.0 if yd == 1 else 35.0)
                if exact_ko:
                    sc += 130.0
                elif exact_en:
                    sc += 115.0
                elif partial_ko:
                    sc += 25.0
                elif partial_en:
                    sc += 16.0
                if want_lang:
                    sc += 145.0 if _cur_lang_ok(cand.get("original_language"), want_lang) else -280.0
                gids = cand.get("genre_ids") or []
                if (not is_doc) and 99 in gids:
                    sc -= 110.0
                if 10770 in gids:
                    sc -= 100.0
                if vc < 5 and yr >= 1970:
                    sc -= 115.0
                elif vc < 15 and yr >= 1985:
                    sc -= 55.0
                if 0 < va < 4.8 and vc >= 2:
                    sc -= 80.0
                sc += min(44.0, _cur_math.log(vc + 1.0) * 6.5)
                if sc > best_sc:
                    best_sc = sc
                    best = cand
                    best_exact = exact_ko or exact_en
            if not best or best_sc < 125.0:
                return None
            return (best, best_exact)

        def search_q(q, use_yr):
            if not q:
                return []
            cq = q.replace("′", "'").replace("’", "'").replace("‘", "'").strip()
            p = {"language": "ko-KR", "query": cq, "include_adult": "false"}
            if use_yr and yr:
                p["primary_release_year"] = str(yr)
            d = _cur_tmdb_get("search/movie", p, key, timeout=2.8)
            return (d.get("results") or []) if isinstance(d, dict) else []

        primary_q = ko if (want_lang == "ko" or not en) else en
        alt_q = en if primary_q == ko else ko
        res1 = search_q(primary_q, True)
        hit1 = score_list(res1)
        min_v = 5 if (yr and yr < 1975) else 12
        if hit1 and (hit1[1] or (hit1[0].get("vote_count") or 0) >= 60) and (hit1[0].get("vote_count") or 0) >= min_v and (not (hit1[0].get("vote_average") or 0) or (hit1[0].get("vote_average") or 0) >= 5.0):
            m = hit1[0]
        else:
            merged = list(res1)
            seen_ids = {x.get("id") for x in merged if isinstance(x, dict)}
            extra_lists = []
            if alt_q and alt_q != primary_q:
                extra_lists.append(search_q(alt_q, False))
            if not score_list(merged + (extra_lists[0] if extra_lists else [])):
                extra_lists.append(search_q(primary_q, False))
            for elist in extra_lists:
                for x in elist:
                    if isinstance(x, dict) and x.get("id") and x["id"] not in seen_ids:
                        seen_ids.add(x["id"])
                        merged.append(x)
            hit2 = score_list(merged)
            if hit2:
                m = hit2[0]

    if not m or not m.get("id") or not m.get("poster_path"):
        if col_fallback is not None:
            # TMDB 일시 실패 시에만 5분 임시 RAM 폴백 (DB에 0.0 영구 저장 금지)
            with _CUR_RESOLVE_LOCK:
                _CUR_RESOLVE_CACHE[ck] = (now + 300.0, col_fallback)
            return col_fallback
        return None

    title_raw = str(m.get("title") or "")
    has_ko = bool(re.search(r"[가-힣]", title_raw))
    gids = m.get("genre_ids")
    if not isinstance(gids, list):
        gids = [g.get("id") for g in (m.get("genres") or []) if isinstance(g, dict) and g.get("id")]
    va = float(m.get("vote_average") or 0)
    norm = {
        "id": int(m["id"]),
        "title": title_raw if has_ko else (ko or title_raw or str(m.get("original_title") or "")),
        "original_title": str(m.get("original_title") or en or ""),
        "release_date": str(m.get("release_date") or (f"{yr}-01-01" if yr else "")),
        "poster_path": str(m["poster_path"]),
        "vote_average": va,
        "genre_ids": gids[:6],
        "overview": str(m.get("overview") or "")[:360],
        "_vchecked": True,
    }
    ttl_sec = (14 * 86400.0) if va > 0.0 else (6 * 3600.0)
    global _CUR_SNAP_VER
    with _CUR_RESOLVE_LOCK:
        if len(_CUR_RESOLVE_CACHE) >= 1200:
            for k in list(_CUR_RESOLVE_CACHE.keys())[:200]:
                _CUR_RESOLVE_CACHE.pop(k, None)
        _CUR_RESOLVE_CACHE[ck] = (now + ttl_sec, norm)
        _CUR_SNAP_VER += 1
    _queue_cur_resolve_db_save(ck, norm)
    return norm


def _get_curated_snapshot_bytes():
    """서버 RAM 큐레이션 캐시 전체(최대 520+편)를 초경량 JSON+Gzip(~10KB)으로 직렬화 캐시."""
    if not _CUR_DB_LOADED:
        _load_cur_resolve_db_cache()
    with _CUR_SNAP_LOCK:
        if _CUR_SNAP_MEM["ver"] == _CUR_SNAP_VER and _CUR_SNAP_MEM["raw"]:
            return _CUR_SNAP_MEM["etag"], _CUR_SNAP_MEM["raw"], _CUR_SNAP_MEM["gz"]
    import json as _cj
    now = _time.monotonic()
    snap = {}
    with _CUR_RESOLVE_LOCK:
        ver_snap = _CUR_SNAP_VER
        items_snap = list(_CUR_RESOLVE_CACHE.items())
    for ck, (exp, norm) in items_snap:
        if exp <= now or not isinstance(norm, dict) or not norm.get("id") or not norm.get("poster_path"):
            continue
        parts = str(ck).split("|")
        if len(parts) < 2:
            continue
        ko_k, yr_k = parts[0], parts[1]
        wl_k = parts[2] if len(parts) > 2 else ""
        cli_k = f"{ko_k}|{yr_k}|{wl_k}" if wl_k else f"{ko_k}|{yr_k}"
        va_r = round(float(norm.get("vote_average") or 0), 1)
        if cli_k in snap and (snap[cli_k][4] > 0 or va_r <= 0):
            continue
        snap[cli_k] = [
            int(norm["id"]),
            str(norm.get("title") or ko_k),
            str(norm.get("release_date") or "")[:4] or yr_k,
            str(norm["poster_path"]),
            va_r,
            (norm.get("genre_ids") or [])[:3],
        ]
    raw = _cj.dumps({"ok": True, "v": ver_snap, "n": len(snap), "m": snap}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    etag = '"' + _hashlib.md5(raw).hexdigest()[:14] + '"'
    gz = _gzip.compress(raw, compresslevel=6)
    with _CUR_SNAP_LOCK:
        _CUR_SNAP_MEM.update({"ver": ver_snap, "etag": etag, "raw": raw, "gz": gz})
    return etag, raw, gz


@app.route("/api/home/curated-snapshot", methods=["GET"])
def curated_snapshot():
    """홈 큐레이션 38개 덱 전체(520편)를 단 1회 ~10KB GET(+ETag/304)으로 즉시 전달."""
    etag, raw, gz = _get_curated_snapshot_bytes()
    if request.headers.get("If-None-Match") == etag:
        resp = Response(status=304)
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "private, max-age=120"
        resp.headers["Vary"] = "Accept-Encoding"
        return resp
    ae = (request.headers.get("Accept-Encoding") or "").lower()
    if "gzip" in ae:
        resp = Response(gz, status=200, mimetype="application/json")
        resp.headers["Content-Encoding"] = "gzip"
        resp.headers["Content-Length"] = str(len(gz))
    else:
        resp = Response(raw, status=200, mimetype="application/json")
        resp.headers["Content-Length"] = str(len(raw))
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=600"
    resp.headers["Vary"] = "Accept-Encoding"
    return resp


@app.route("/api/home/curated-resolve", methods=["POST"])
def curated_resolve_batch():
    global _USER_CUR_ACTIVE, _LAST_USER_CUR_AT
    body = request.get_json(silent=True) or {}
    items = body.get("items")
    if not isinstance(items, list) or not items:
        return jsonify({"ok": True, "items": []})
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"ok": False, "items": []}), 500
    if not _CUR_DB_LOADED:
        _load_cur_resolve_db_cache()
    batch = [x for x in items[:40] if isinstance(x, list) and len(x) >= 2]
    # 1단계: RAM 캐시 적중 항목은 스레드풀조차 거치지 않고 0ms 즉시 반환!
    now = _time.monotonic()
    out = [None] * len(batch)
    miss_idx = []
    with _CUR_RESOLVE_LOCK:
        for i, e in enumerate(batch):
            try:
                yr = int(e[0] or 0)
            except Exception:
                yr = 0
            ko = str(e[1] or "").strip()
            try:
                ftid = int(e[3] or 0) if len(e) > 3 else 0
            except Exception:
                ftid = 0
            wl = str(e[4] or "").strip() if len(e) > 4 else ""
            ck = f"{ko}|{yr}|{wl}|{ftid}"
            hit = _CUR_RESOLVE_CACHE.get(ck)
            if hit and hit[0] > now and _cur_has_vote(hit[1]):
                out[i] = hit[1]
            else:
                miss_idx.append(i)
    if not miss_idx:
        return jsonify({"ok": True, "items": out})

    with _USER_CUR_LOCK:
        _USER_CUR_ACTIVE += 1
        _LAST_USER_CUR_AT = _time.monotonic()
    try:
        futs = [(i, _CUR_RESOLVE_POOL.submit(_cur_resolve_one, batch[i], key)) for i in miss_idx]
        deadline = _time.monotonic() + 7.5
        for i, f in futs:
            rem = max(0.05, deadline - _time.monotonic())
            try:
                out[i] = f.result(timeout=rem)
            except Exception:
                out[i] = None
    finally:
        with _USER_CUR_LOCK:
            _USER_CUR_ACTIVE = max(0, _USER_CUR_ACTIVE - 1)
            _LAST_USER_CUR_AT = _time.monotonic()
    return jsonify({"ok": True, "items": out})

# ── 한국 10개 권역 실시간 날씨 · 지역 맞춤 영화 추천 API (Open-Meteo + MET Norway 이중화) ──
_KR_CITIES = {
    "seoul":     ("서울", 37.5665, 126.9780),
    "busan":     ("부산", 35.1796, 129.0756),
    "incheon":   ("인천", 37.4563, 126.7052),
    "daegu":     ("대구", 35.8714, 128.6014),
    "daejeon":   ("대전", 36.3504, 127.3845),
    "gwangju":   ("광주", 35.1595, 126.8526),
    "ulsan":     ("울산", 35.5384, 129.3114),
    "gangneung": ("강릉", 37.7519, 128.8761),
    "jeonju":    ("전주", 35.8242, 127.1480),
    "jeju":      ("제주", 33.4996, 126.5312),
}

# 지역별 시그니처 무드 문구 & 대표 큐레이션 풀 (지역을 바꿀 때마다 실제로 다른 영화 라인업 구성!)
_CITY_PROFILES = {
    "seoul": {
        "vibe": "도시의 밤과 결",
        "films": [
            [2018, "버닝", "Burning", 491584, "ko"],
            [2019, "기생충", "Parasite", 496243, "ko"],
            [2018, "벌새", "House of Hummingbird", 0, "ko"],
            [2017, "소공녀", "Microhabitat", 0, "ko"],
            [2001, "봄날은 간다", "One Fine Spring Day", 0, "ko"],
            [1998, "8월의 크리스마스", "Christmas in August", 0, "ko"],
            [2023, "패스트 라이브즈", "Past Lives", 0, ""],
            [2003, "사랑도 통역이 되나요?", "Lost in Translation", 0, ""],
            [2011, "북촌방향", "The Day He Arrives", 0, "ko"],
            [2020, "남산의 부장들", "The Man Standing Next", 0, "ko"],
        ],
    },
    "busan": {
        "vibe": "바다와 항구의 여운",
        "films": [
            [2022, "헤어질 결심", "Decision to Leave", 705996, "ko"],
            [2003, "올드보이", "Oldboy", 670, "ko"],
            [2013, "변호인", "The Attorney", 0, "ko"],
            [1999, "인정사정 볼것 없다", "Nowhere to Hide", 0, "ko"],
            [2016, "부산행", "Train to Busan", 0, "ko"],
            [2015, "바닷마을 다이어리", "Our Little Sister", 0, "ja"],
            [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 531428, "fr"],
            [1997, "해피 투게더", "Happy Together", 0, "cn"],
            [2006, "스틸 라이프", "Still Life", 0, "zh"],
            [1968, "휴일", "A Day Off", 0, "ko"],
        ],
    },
    "incheon": {
        "vibe": "부두와 경계의 공명",
        "films": [
            [2001, "고양이를 부탁해", "Take Care of My Cat", 0, "ko"],
            [1974, "차이나타운", "Chinatown", 0, ""],
            [1994, "중경삼림", "Chungking Express", 11104, "cn"],
            [2001, "밀레니엄 맘보", "Millennium Mambo", 0, "zh"],
            [2021, "드라이브 마이 카", "Drive My Car", 758866, "ja"],
            [1982, "블레이드 러너", "Blade Runner", 0, ""],
            [2013, "로크", "Locke", 0, ""],
            [1995, "타락천사", "Fallen Angels", 0, "cn"],
            [2011, "드라이브", "Drive", 0, ""],
            [2017, "블레이드 러너 2049", "Blade Runner 2049", 335984, ""],
        ],
    },
    "daegu": {
        "vibe": "분지의 선명한 색채",
        "films": [
            [2014, "위플래쉬", "Whiplash", 244786, ""],
            [2016, "라라랜드", "La La Land", 313369, ""],
            [2007, "밀양", "Secret Sunshine", 0, "ko"],
            [2010, "시", "Poetry", 0, "ko"],
            [1984, "아마데우스", "Amadeus", 0, ""],
            [2016, "싱 스트리트", "Sing Street", 0, ""],
            [2017, "플로리다 프로젝트", "The Florida Project", 0, ""],
            [2017, "콜 미 바이 유어 네임", "Call Me by Your Name", 0, ""],
            [2013, "어바웃 타임", "About Time", 0, ""],
            [1962, "태양은 외로워", "L'Eclisse", 0, "it"],
        ],
    },
    "daejeon": {
        "vibe": "시간과 사색의 정적",
        "films": [
            [2014, "인터스텔라", "Interstellar", 157336, ""],
            [2016, "컨택트", "Arrival", 329865, ""],
            [1968, "2001: 스페이스 오디세이", "2001: A Space Odyssey", 62, ""],
            [2013, "그녀", "Her", 152601, ""],
            [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind", 38, ""],
            [2013, "코히어런스", "Coherence", 0, ""],
            [1997, "가타카", "Gattaca", 0, ""],
            [1972, "솔라리스", "Solaris", 593, "ru"],
            [2014, "엑스 마키나", "Ex Machina", 0, ""],
            [2004, "프라이머", "Primer", 0, ""],
        ],
    },
    "gwangju": {
        "vibe": "사람과 시대의 기억",
        "films": [
            [2017, "택시운전사", "A Taxi Driver", 0, "ko"],
            [2017, "1987", "1987: When the Day Comes", 0, "ko"],
            [1999, "박하사탕", "Peppermint Candy", 0, "ko"],
            [1996, "꽃잎", "A Petal", 0, "ko"],
            [2015, "스포트라이트", "Spotlight", 0, ""],
            [1957, "12명의 성난 사람들", "12 Angry Men", 0, ""],
            [2016, "나, 다니엘 블레이크", "I, Daniel Blake", 0, ""],
            [1948, "자전거 도둑", "Bicycle Thieves", 0, "it"],
            [1976, "모두가 대통령의 사람들", "All the President's Men", 0, ""],
            [1993, "쉰들러 리스트", "Schindler's List", 0, ""],
        ],
    },
    "ulsan": {
        "vibe": "동해 바람과 묵직한 스케일",
        "films": [
            [2023, "오펜하이머", "Oppenheimer", 872585, ""],
            [2017, "덩케르크", "Dunkirk", 374720, ""],
            [2007, "데어 윌 비 블러드", "There Will Be Blood", 0, ""],
            [2007, "노인을 위한 나라는 없다", "No Country for Old Men", 6977, ""],
            [2015, "매드 맥스: 분노의 도로", "Mad Max: Fury Road", 76341, ""],
            [2019, "라이트하우스", "The Lighthouse", 0, ""],
            [2015, "시카리오: 암살자의 도시", "Sicario", 0, "en"],
            [2010, "그을린 사랑", "Incendies", 0, "fr"],
            [1962, "아라비아의 로렌스", "Lawrence of Arabia", 0, ""],
            [2013, "그래비티", "Gravity", 49047, ""],
        ],
    },
    "gangneung": {
        "vibe": "동해안 솔향과 고요한 시선",
        "films": [
            [1998, "강원도의 힘", "The Power of Kangwon Province", 0, "ko"],
            [2019, "윤희에게", "Moonlit Winter", 0, "ko"],
            [1995, "러브레터", "Love Letter", 0, "ja"],
            [2023, "퍼펙트 데이즈", "Perfect Days", 0, "ja"],
            [2008, "걸어도 걸어도", "Still Walking", 0, "ja"],
            [2018, "리틀 포레스트", "Little Forest", 0, "ko"],
            [1963, "겨울 빛", "Winter Light", 0, "sv"],
            [1953, "동경 이야기", "Tokyo Story", 18148, "ja"],
            [1949, "만춘", "Late Spring", 0, "ja"],
            [2001, "봄날은 간다", "One Fine Spring Day", 0, "ko"],
        ],
    },
    "jeonju": {
        "vibe": "독립영화와 느린 산책",
        "films": [
            [2016, "우리들", "The World of Us", 0, "ko"],
            [2019, "남매의 여름밤", "Moving On", 0, "ko"],
            [2019, "찬실이는 복도 많지", "Lucky Chan-sil", 0, "ko"],
            [2022, "애프터썬", "Aftersun", 0, ""],
            [2012, "프란시스 하", "Frances Ha", 0, ""],
            [2020, "퍼스트 카우", "First Cow", 0, ""],
            [1995, "비포 선라이즈", "Before Sunrise", 76, ""],
            [1990, "클로즈 업", "Close-Up", 0, "fa"],
            [2000, "하나 그리고 둘", "Yi Yi", 25538, "zh"],
            [2017, "고스트 스토리", "A Ghost Story", 0, ""],
        ],
    },
    "jeju": {
        "vibe": "섬 바람과 바다의 서사",
        "films": [
            [2012, "지슬: 끝나지 않은 세월 2", "Jiseul", 0, "ko"],
            [1977, "이어도", "Iodo", 0, "ko"],
            [2020, "노매드랜드", "Nomadland", 0, ""],
            [2008, "벼랑 위의 포뇨", "Ponyo", 0, "ja"],
            [2012, "문라이즈 킹덤", "Moonrise Kingdom", 0, ""],
            [2022, "알카라스의 여름", "Alcarràs", 0, "ca"],
            [1989, "비정성시", "A City of Sadness", 0, "zh"],
            [1988, "이웃집 토토로", "My Neighbor Totoro", 0, "ja"],
            [2021, "파워 오브 도그", "The Power of the Dog", 0, ""],
            [2001, "센과 치히로의 행방불명", "Spirited Away", 129, "ja"],
        ],
    },
}

# 날씨 상태별 정밀 영화 풀 (눈은 실제 강설 시에만, 비/흐림/안개/쌀쌀/맑음 엄격 분리!)
_WEATHER_DECKS = {
    "snow": {
        "tpl": "눈 내리는 {city}, 겨울 영화",
        "tag": "눈 내리는 날",
        "list": [
            [1995, "러브레터", "Love Letter", 0, "ja"],
            [2019, "윤희에게", "Moonlit Winter", 0, "ko"],
            [1996, "파고", "Fargo", 0, ""],
            [2023, "바튼 아카데미", "The Holdovers", 0, ""],
            [2008, "렛 미 인", "Let the Right One In", 0, "sv"],
            [1982, "괴물", "The Thing", 1091, ""],
            [2013, "설국열차", "Snowpiercer", 0, ""],
            [2015, "레버넌트: 죽음에서 돌아온 자", "The Revenant", 281957, ""],
            [2015, "캐롤", "Carol", 0, ""],
            [1963, "겨울 빛", "Winter Light", 0, "sv"],
            [2018, "콜드 워", "Cold War", 440298, "pl"],
            [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind", 38, ""],
            [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel", 120467, ""],
            [1980, "샤이닝", "The Shining", 694, ""],
            [2021, "드라이브 마이 카", "Drive My Car", 758866, "ja"],
            [2015, "헤이트풀 8", "The Hateful Eight", 0, ""],
        ],
    },
    "rain_heavy": {
        "tpl": "비 쏟아지는 {city}, 빗소리 영화",
        "tag": "강한 비",
        "list": [
            [2003, "살인의 추억", "Memories of Murder", 11423, "ko"],
            [1995, "세븐", "Se7en", 807, "en"],
            [1982, "블레이드 러너", "Blade Runner", 0, ""],
            [2019, "기생충", "Parasite", 496243, "ko"],
            [2013, "프리즈너스", "Prisoners", 0, "en"],
            [2010, "셔터 아일랜드", "Shutter Island", 0, "en"],
            [2007, "조디악", "Zodiac", 0, "en"],
            [2017, "블레이드 러너 2049", "Blade Runner 2049", 335984, ""],
            [1997, "큐어", "Cure", 0, "ja"],
            [2016, "곡성", "The Wailing", 293670, "ko"],
            [2022, "헤어질 결심", "Decision to Leave", 705996, "ko"],
            [2002, "무간도", "Infernal Affairs", 0, "cn"],
            [1995, "타락천사", "Fallen Angels", 0, "cn"],
            [2019, "라이트하우스", "The Lighthouse", 0, ""],
            [1954, "7인의 사무라이", "Seven Samurai", 0, "ja"],
            [2012, "마스터", "The Master", 0, ""],
        ],
    },
    "rain": {
        "tpl": "비 오는 {city}, 어울리는 영화",
        "tag": "비 오는 날",
        "list": [
            [2000, "화양연화", "In the Mood for Love", 843, "cn"],
            [2022, "헤어질 결심", "Decision to Leave", 705996, "ko"],
            [1994, "중경삼림", "Chungking Express", 11104, "cn"],
            [2013, "언어의 정원", "The Garden of Words", 0, "ja"],
            [1964, "쉘부르의 우산", "The Umbrellas of Cherbourg", 0, "fr"],
            [2003, "살인의 추억", "Memories of Murder", 11423, "ko"],
            [2018, "버닝", "Burning", 491584, "ko"],
            [1952, "사랑은 비를 타고", "Singin' in the Rain", 0, ""],
            [2019, "기생충", "Parasite", 496243, "ko"],
            [2016, "태풍이 지나가고", "After the Storm", 0, "ja"],
            [1995, "세븐", "Se7en", 807, "en"],
            [1982, "블레이드 러너", "Blade Runner", 0, ""],
            [2011, "미드나잇 인 파리", "Midnight in Paris", 0, ""],
            [1979, "잠입자", "Stalker", 1398, "ru"],
            [2003, "사랑도 통역이 되나요?", "Lost in Translation", 0, ""],
            [2013, "어바웃 타임", "About Time", 0, ""],
        ],
    },
    "fog": {
        "tpl": "안개 낀 {city}, 몽환적인 영화",
        "tag": "안개 · 박무",
        "list": [
            [2022, "헤어질 결심", "Decision to Leave", 705996, "ko"],
            [2001, "멀홀랜드 드라이브", "Mulholland Drive", 0, ""],
            [1988, "안개 속의 풍경", "Landscape in the Mist", 0, "el"],
            [1979, "잠입자", "Stalker", 1398, "ru"],
            [1958, "현기증", "Vertigo", 426, "en"],
            [2017, "고스트 스토리", "A Ghost Story", 0, ""],
            [1967, "안개", "Mist", 0, "ko"],
            [1975, "거울", "Mirror", 1396, "ru"],
            [2016, "컨택트", "Arrival", 329865, ""],
            [1961, "지난해 마리앙바드에서", "Last Year at Marienbad", 0, "fr"],
            [2004, "열대병", "Tropical Malady", 0, "th"],
            [2018, "버닝", "Burning", 491584, "ko"],
            [1997, "로스트 하이웨이", "Lost Highway", 0, ""],
            [2010, "셔터 아일랜드", "Shutter Island", 0, "en"],
            [2019, "라이트하우스", "The Lighthouse", 0, ""],
            [1991, "베로니카의 이중생활", "The Double Life of Veronique", 0, "fr"],
        ],
    },
    "overcast_cold": {
        "tpl": "흐리고 쌀쌀한 {city}, 여운 영화",
        "tag": "흐림 · 쌀쌀",
        "list": [
            [2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"],
            [2016, "맨체스터 바이 더 씨", "Manchester by the Sea", 0, ""],
            [2023, "바튼 아카데미", "The Holdovers", 0, ""],
            [2013, "인사이드 르윈", "Inside Llewyn Davis", 0, ""],
            [2018, "콜드 워", "Cold War", 440298, "pl"],
            [2021, "드라이브 마이 카", "Drive My Car", 758866, "ja"],
            [2011, "토리노의 말", "The Turin Horse", 0, "hu"],
            [2023, "사랑은 낙엽을 타고", "Fallen Leaves", 0, "fi"],
            [2017, "팬텀 스레드", "Phantom Thread", 0, ""],
            [2014, "윈터 슬립", "Winter Sleep", 0, "tr"],
            [2016, "컨택트", "Arrival", 329865, ""],
            [2023, "괴물", "Monster", 0, "ja"],
            [2013, "이다", "Ida", 0, "pl"],
            [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind", 38, ""],
            [2012, "아무르", "Amour", 0, "fr"],
            [2023, "패스트 라이브즈", "Past Lives", 0, ""],
        ],
    },
    "overcast": {
        "tpl": "흐린 {city}, 사색에 잠기는 영화",
        "tag": "흐림",
        "list": [
            [2016, "컨택트", "Arrival", 329865, ""],
            [2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"],
            [2022, "애프터썬", "Aftersun", 0, ""],
            [2023, "괴물", "Monster", 0, "ja"],
            [2001, "멀홀랜드 드라이브", "Mulholland Drive", 0, ""],
            [2023, "퍼펙트 데이즈", "Perfect Days", 0, "ja"],
            [2023, "패스트 라이브즈", "Past Lives", 0, ""],
            [2010, "시", "Poetry", 0, "ko"],
            [2007, "밀양", "Secret Sunshine", 0, "ko"],
            [2023, "존 오브 인터레스트", "The Zone of Interest", 0, "de"],
            [2022, "타르", "Tár", 0, ""],
            [2014, "나를 찾아줘", "Gone Girl", 0, "en"],
            [2022, "이니셰린의 밴시", "The Banshees of Inisherin", 0, ""],
            [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"],
            [2000, "하나 그리고 둘", "Yi Yi", 25538, "zh"],
            [2016, "문라이트", "Moonlight", 0, ""],
        ],
    },
    "partly_cloudy": {
        "tpl": "구름 낀 {city}, 여유로운 영화",
        "tag": "구름 많음",
        "list": [
            [2023, "퍼펙트 데이즈", "Perfect Days", 0, "ja"],
            [2021, "사랑할 땐 누구나 최악이 된다", "The Worst Person in the World", 0, "no"],
            [2015, "바닷마을 다이어리", "Our Little Sister", 0, "ja"],
            [2014, "보이후드", "Boyhood", 0, ""],
            [2020, "어나더 라운드", "Another Round", 0, "da"],
            [2012, "프란시스 하", "Frances Ha", 0, ""],
            [2017, "레이디 버드", "Lady Bird", 0, ""],
            [2018, "어느 가족", "Shoplifters", 505192, "ja"],
            [2020, "미나리", "Minari", 0, ""],
            [2013, "그렇게 아버지가 된다", "Like Father, Like Son", 0, "ja"],
            [2004, "비포 선셋", "Before Sunset", 0, ""],
            [2020, "소울", "Soul", 508442, ""],
            [2006, "미스 리틀 선샤인", "Little Miss Sunshine", 0, ""],
            [2008, "걸어도 걸어도", "Still Walking", 0, "ja"],
            [2019, "페어웰", "The Farewell", 0, ""],
            [2021, "우연과 상상", "Wheel of Fortune and Fantasy", 0, "ja"],
        ],
    },
    "cold_clear": {
        "tpl": "맑고 쌀쌀한 {city}, 추천 영화",
        "tag": "맑음 · 쌀쌀",
        "list": [
            [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind", 38, ""],
            [2023, "바튼 아카데미", "The Holdovers", 0, ""],
            [2019, "윤희에게", "Moonlit Winter", 0, "ko"],
            [2015, "캐롤", "Carol", 0, ""],
            [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel", 120467, ""],
            [2021, "드라이브 마이 카", "Drive My Car", 758866, "ja"],
            [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 531428, "fr"],
            [2018, "콜드 워", "Cold War", 440298, "pl"],
            [1995, "러브레터", "Love Letter", 0, "ja"],
            [1988, "시네마 천국", "Cinema Paradiso", 11216, "it"],
            [2017, "팬텀 스레드", "Phantom Thread", 0, ""],
            [2013, "그녀", "Her", 152601, ""],
            [2016, "라라랜드", "La La Land", 313369, ""],
            [1963, "겨울 빛", "Winter Light", 0, "sv"],
            [2023, "사랑은 낙엽을 타고", "Fallen Leaves", 0, "fi"],
            [2016, "맨체스터 바이 더 씨", "Manchester by the Sea", 0, ""],
        ],
    },
    "clear_day": {
        "tpl": "맑은 {city}, 기분 좋은 영화",
        "tag": "맑음",
        "list": [
            [2018, "리틀 포레스트", "Little Forest", 0, "ko"],
            [2016, "라라랜드", "La La Land", 313369, ""],
            [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel", 120467, ""],
            [2015, "바닷마을 다이어리", "Our Little Sister", 0, "ja"],
            [1995, "비포 선라이즈", "Before Sunrise", 76, ""],
            [2013, "어바웃 타임", "About Time", 0, ""],
            [2017, "콜 미 바이 유어 네임", "Call Me by Your Name", 0, ""],
            [2001, "아멜리에", "Amélie", 0, "fr"],
            [2012, "문라이즈 킹덤", "Moonrise Kingdom", 0, ""],
            [1988, "이웃집 토토로", "My Neighbor Totoro", 0, "ja"],
            [2006, "미스 리틀 선샤인", "Little Miss Sunshine", 0, ""],
            [2013, "월터의 상상은 현실이 된다", "The Secret Life of Walter Mitty", 0, ""],
            [2020, "소울", "Soul", 508442, ""],
            [2001, "센과 치히로의 행방불명", "Spirited Away", 129, "ja"],
            [2014, "아메리칸 셰프", "Chef", 0, ""],
            [2022, "파벨만스", "The Fabelmans", 0, ""],
        ],
    },
    "clear_night": {
        "tpl": "고요한 {city}의 밤, 심야 영화",
        "tag": "맑은 밤",
        "list": [
            [2000, "화양연화", "In the Mood for Love", 843, "cn"],
            [2003, "사랑도 통역이 되나요?", "Lost in Translation", 0, ""],
            [2011, "드라이브", "Drive", 0, ""],
            [1976, "택시 드라이버", "Taxi Driver", 103, ""],
            [2013, "그녀", "Her", 152601, ""],
            [2011, "미드나잇 인 파리", "Midnight in Paris", 0, ""],
            [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 531428, "fr"],
            [2004, "비포 선셋", "Before Sunset", 0, ""],
            [1984, "파리, 텍사스", "Paris, Texas", 0, ""],
            [2016, "라라랜드", "La La Land", 313369, ""],
            [2018, "콜드 워", "Cold War", 440298, "pl"],
            [2016, "문라이트", "Moonlight", 0, ""],
            [1988, "시네마 천국", "Cinema Paradiso", 11216, "it"],
            [2014, "위플래쉬", "Whiplash", 244786, ""],
            [1994, "중경삼림", "Chungking Express", 11104, "cn"],
            [1985, "특근", "After Hours", 0, ""],
        ],
    },
    "hot": {
        "tpl": "무더운 {city}, 여름의 영화",
        "tag": "무더위",
        "list": [
            [2017, "콜 미 바이 유어 네임", "Call Me by Your Name", 0, ""],
            [1975, "죠스", "Jaws", 0, ""],
            [2019, "미드소마", "Midsommar", 530385, ""],
            [2017, "겟 아웃", "Get Out", 419430, ""],
            [1998, "8월의 크리스마스", "Christmas in August", 0, "ko"],
            [2009, "썸머 워즈", "Summer Wars", 0, "ja"],
            [1999, "기쿠지로의 여름", "Kikujiro", 0, "ja"],
            [2006, "괴물", "The Host", 0, "ko"],
            [2022, "알카라스의 여름", "Alcarràs", 0, "ca"],
            [2016, "아가씨", "The Handmaiden", 290098, "ko"],
            [2015, "매드 맥스: 분노의 도로", "Mad Max: Fury Road", 76341, ""],
            [2018, "리틀 포레스트", "Little Forest", 0, "ko"],
            [2004, "비포 선셋", "Before Sunset", 0, ""],
            [2017, "플로리다 프로젝트", "The Florida Project", 0, ""],
            [2022, "애프터썬", "Aftersun", 0, ""],
            [1986, "스탠 바이 미", "Stand by Me", 0, ""],
        ],
    },
    "neutral": {
        "tpl": "{city}의 오늘, 추천 영화",
        "tag": "오늘의 추천",
        "list": [
            [2023, "퍼펙트 데이즈", "Perfect Days", 0, "ja"],
            [2022, "헤어질 결심", "Decision to Leave", 705996, "ko"],
            [2019, "기생충", "Parasite", 496243, "ko"],
            [2016, "라라랜드", "La La Land", 313369, ""],
            [2021, "드라이브 마이 카", "Drive My Car", 758866, "ja"],
            [2000, "화양연화", "In the Mood for Love", 843, "cn"],
            [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 531428, "fr"],
            [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel", 120467, ""],
            [2016, "컨택트", "Arrival", 329865, ""],
            [2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"],
            [2022, "애프터썬", "Aftersun", 0, ""],
            [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind", 38, ""],
            [1988, "시네마 천국", "Cinema Paradiso", 11216, "it"],
            [2014, "위플래쉬", "Whiplash", 244786, ""],
        ],
    },
}

_WEATHER_CACHE = {}   # city_key -> (expires_at, payload_dict)
_WEATHER_LOCK = _threading.Lock()
_WX_OBS_CACHE = {}    # city_key -> (expires_at, obs_dict)
_WX_OBS_LOCK = _threading.Lock()
_WX_REFRESHING = set()


def _parse_open_meteo_current(cur, kst_hour):
    if not isinstance(cur, dict) or cur.get("temperature_2m") is None:
        return None
    return {
        "live": True,
        "temp": round(float(cur["temperature_2m"]), 1),
        "feels": round(float(cur["apparent_temperature"]), 1) if cur.get("apparent_temperature") is not None else None,
        "humidity": int(round(float(cur["relative_humidity_2m"]))) if cur.get("relative_humidity_2m") is not None else None,
        "precip": float(cur.get("precipitation") or 0.0),
        "rain": float(cur.get("rain") or 0.0) + float(cur.get("showers") or 0.0),
        "snow": float(cur.get("snowfall") or 0.0),
        "wcode": int(cur.get("weather_code") or 0),
        "cloud": int(round(float(cur["cloud_cover"]))) if cur.get("cloud_cover") is not None else None,
        "wind": float(cur.get("wind_speed_10m") or 0.0),
        "is_day": int(cur["is_day"]) if cur.get("is_day") is not None else (1 if 6 <= kst_hour < 19 else 0),
        "sym": "",
    }


def _fetch_all_kr_weather_batch(kst_hour):
    """Open-Meteo 다중 좌표 배치 호출 단 1회로 한국 10개 권역 실시간 날씨를 동시에 수집합니다 (~180ms)."""
    keys = list(_KR_CITIES.keys())
    lats = ",".join(f"{_KR_CITIES[k][1]:.4f}" for k in keys)
    lons = ",".join(f"{_KR_CITIES[k][2]:.4f}" for k in keys)
    try:
        r = _TMDB_PROXY_SESSION.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lats,
                "longitude": lons,
                "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m,is_day",
                "timezone": "Asia/Seoul",
            },
            headers={"User-Agent": "FILM-ARCHIVE/1.0"},
            timeout=3.2,
        )
        if not r.ok:
            return {}
        data = r.json()
        rows = data if isinstance(data, list) else ([data] if isinstance(data, dict) else [])
        out = {}
        now = _time.monotonic()
        for k, row in zip(keys, rows):
            obs = _parse_open_meteo_current((row or {}).get("current"), kst_hour)
            if obs:
                out[k] = obs
        if out:
            with _WX_OBS_LOCK:
                for k, obs in out.items():
                    _WX_OBS_CACHE[k] = (now + 600.0, obs)
        return out
    except Exception:
        return {}


def _fetch_live_kr_weather(lat, lon, kst_hour):
    """Open-Meteo(실측 강수·적설·운량·습도·풍속) 우선 조회, 실패 시 MET Norway 자동 폴백."""
    # 1순위: Open-Meteo (현재 실측 + 강수/적설/운량/체감온도/습도)
    try:
        r = _TMDB_PROXY_SESSION.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lat,
                "longitude": lon,
                "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m,is_day",
                "timezone": "Asia/Seoul",
            },
            headers={"User-Agent": "FILM-ARCHIVE/1.0"},
            timeout=3.5,
        )
        if r.ok:
            cur = (r.json() or {}).get("current") or {}
            if cur.get("temperature_2m") is not None:
                return {
                    "live": True,
                    "temp": round(float(cur["temperature_2m"]), 1),
                    "feels": round(float(cur["apparent_temperature"]), 1) if cur.get("apparent_temperature") is not None else None,
                    "humidity": int(round(float(cur["relative_humidity_2m"]))) if cur.get("relative_humidity_2m") is not None else None,
                    "precip": float(cur.get("precipitation") or 0.0),
                    "rain": float(cur.get("rain") or 0.0) + float(cur.get("showers") or 0.0),
                    "snow": float(cur.get("snowfall") or 0.0),
                    "wcode": int(cur.get("weather_code") or 0),
                    "cloud": int(round(float(cur["cloud_cover"]))) if cur.get("cloud_cover") is not None else None,
                    "wind": float(cur.get("wind_speed_10m") or 0.0),
                    "is_day": int(cur["is_day"]) if cur.get("is_day") is not None else (1 if 6 <= kst_hour < 19 else 0),
                    "sym": "",
                }
    except Exception:
        pass

    # 2순위: MET Norway Locationforecast 2.0 (글로벌 고정밀 기상 백업)
    try:
        r2 = _TMDB_PROXY_SESSION.get(
            "https://api.met.no/weatherapi/locationforecast/2.0/compact",
            params={"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"},
            headers={"User-Agent": "FilmicArchive/1.0 (https://filmicarchive-server.onrender.com)"},
            timeout=3.5,
        )
        if r2.ok:
            ts = (((r2.json() or {}).get("properties") or {}).get("timeseries") or [])
            if ts:
                data0 = ts[0].get("data") or {}
                inst = (data0.get("instant") or {}).get("details") or {}
                n1 = data0.get("next_1_hours") or data0.get("next_6_hours") or {}
                sym = str(((n1.get("summary") or {}).get("symbol_code") or "")).lower()
                p_mm = float(((n1.get("details") or {}).get("precipitation_amount") or 0.0))
                if inst.get("air_temperature") is not None:
                    is_snow_sym = ("snow" in sym or "sleet" in sym)
                    is_rain_sym = ("rain" in sym or "drizzle" in sym or "thunder" in sym)
                    return {
                        "live": True,
                        "temp": round(float(inst["air_temperature"]), 1),
                        "feels": None,
                        "humidity": int(round(float(inst["relative_humidity"]))) if inst.get("relative_humidity") is not None else None,
                        "precip": p_mm,
                        "rain": p_mm if (is_rain_sym and not is_snow_sym) else 0.0,
                        "snow": p_mm if is_snow_sym else 0.0,
                        "wcode": 71 if is_snow_sym else (61 if is_rain_sym else (45 if "fog" in sym else (3 if "cloudy" in sym else (2 if "partly" in sym else 0)))),
                        "cloud": int(round(float(inst["cloud_area_fraction"]))) if inst.get("cloud_area_fraction") is not None else None,
                        "wind": float(inst.get("wind_speed") or 0.0) * 3.6,
                        "is_day": 1 if ("day" in sym or (not "night" in sym and 6 <= kst_hour < 19)) else 0,
                        "sym": sym,
                    }
    except Exception:
        pass
    return None


def _classify_kr_weather(obs, kst_hour):
    """실제 관측값(적설·강수·운량·습도·기온·WMO 코드)으로 정확히 분류 — 눈이 안 오면 절대 '눈'이라 하지 않음."""
    if not obs or not obs.get("live"):
        return "neutral", "실시간 확인 중"

    wcode = int(obs.get("wcode") or 0)
    temp = obs.get("temp")
    rain = float(obs.get("rain") or 0.0)
    snow = float(obs.get("snow") or 0.0)
    precip = float(obs.get("precip") or 0.0)
    cloud = obs.get("cloud")
    hum = obs.get("humidity")
    is_day = int(obs.get("is_day") if obs.get("is_day") is not None else (1 if 6 <= kst_hour < 19 else 0))

    # 1) 실제 눈 내릴 때만 snow!
    if snow > 0.0 or wcode in (71, 73, 75, 77, 85, 86):
        return "snow", "눈"
    # 2) 강한 비 · 소나기 · 천둥번개
    if rain >= 1.5 or wcode in (63, 65, 81, 82, 95, 96, 99):
        lbl = "천둥·비" if wcode >= 95 else ("소나기" if wcode in (81, 82) else "비")
        return "rain_heavy", lbl
    # 3) 약한 비 · 이슬비 · 강수 관측
    if rain > 0.0 or precip > 0.0 or wcode in (51, 53, 55, 56, 57, 61, 66, 67, 80):
        lbl = "이슬비" if wcode in (51, 53, 55, 56, 57) else "약한 비" if (rain > 0 and rain < 0.8) else "비"
        return "rain", lbl
    # 4) 안개 · 짙은 박무
    if wcode in (45, 48) or (hum is not None and hum >= 90 and cloud is not None and cloud >= 70):
        return "fog", "안개"
    # 5) 흐림 (기온에 따라 흐리고 쌀쌀 / 일반 흐림 구분)
    if wcode == 3 or (cloud is not None and cloud >= 75):
        if temp is not None and temp <= 8.0:
            return "overcast_cold", "흐림"
        return "overcast", "흐림"
    # 6) 구름 많음 / 구름 조금
    if wcode == 2 or (cloud is not None and cloud >= 35):
        return "partly_cloudy", "구름 많음" if (cloud is not None and cloud >= 55) else "구름 조금"
    # 7) 맑은 하늘 — 기온·낮밤에 따라 정밀 분기 (추워도 눈 안 오면 절대 snow 아님!)
    if temp is not None and temp >= 27.0:
        return "hot", "무더위"
    if not is_day or kst_hour >= 19 or kst_hour < 6:
        return "clear_night", "맑은 밤"
    if temp is not None and temp <= 5.0:
        return "cold_clear", "맑음 · 쌀쌀"
    return "clear_day", "맑음"


def _pick_city_weather_movies(city_key, mood_key, kst_date_str):
    """지역 시그니처 영화(4~5편) + 날씨 무드 영화(10편)를 지역·날짜별 결정적 순서로 섞어 지역마다 다른 추천을 만듭니다."""
    city_prof = _CITY_PROFILES.get(city_key) or _CITY_PROFILES["seoul"]
    deck = _WEATHER_DECKS.get(mood_key) or _WEATHER_DECKS["neutral"]

    def _det_sort(entries, salt):
        return sorted(
            entries,
            key=lambda e: hashlib.md5(f"{city_key}|{mood_key}|{kst_date_str}|{salt}|{e[1]}|{e[0]}".encode("utf-8")).hexdigest(),
        )

    city_sorted = _det_sort(city_prof["films"], "city")[:5]
    wx_sorted = _det_sort(deck["list"], "wx")

    merged = []
    seen = set()

    def _add(entry):
        k = (str(entry[1]).strip(), int(entry[0] or 0))
        if k in seen:
            return False
        seen.add(k)
        merged.append(entry)
        return True

    # 지역 대표작과 날씨 대표작을 자연스럽게 교차 배치 (첫 화면 6장부터 지역 특색이 바로 드러나도록!)
    ci, wi = 0, 0
    pattern = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1]  # 0=city, 1=weather
    for pick_wx in pattern:
        if len(merged) >= 14:
            break
        if pick_wx == 0:
            while ci < len(city_sorted) and not _add(city_sorted[ci]):
                ci += 1
            ci += 1
        else:
            while wi < len(wx_sorted) and not _add(wx_sorted[wi]):
                wi += 1
            wi += 1
    for e in wx_sorted + city_sorted:
        if len(merged) >= 14:
            break
        _add(e)
    return merged


def _build_weather_rec(city_key, force=False, bg=False):
    if city_key not in _KR_CITIES:
        city_key = "seoul"
    city_name, lat, lon = _KR_CITIES[city_key]
    now = _time.monotonic()

    if not force:
        with _WEATHER_LOCK:
            hit = _WEATHER_CACHE.get(city_key)
            if hit:
                if hit[0] > now:
                    return hit[1]
                # 만료 직후라도 기존 캐시가 있으면 0ms 즉시 반환하고 백그라운드에서 조용히 갱신!
                if city_key not in _WX_REFRESHING:
                    _WX_REFRESHING.add(city_key)
                    def _bg_refresh(ck=city_key):
                        try:
                            _build_weather_rec(ck, force=True, bg=True)
                        finally:
                            with _WEATHER_LOCK:
                                _WX_REFRESHING.discard(ck)
                    _BG_PREWARM_POOL.submit(_bg_refresh)
                return hit[1]

    kst_dt = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    kst_hour = kst_dt.hour
    kst_date_str = kst_dt.strftime("%Y-%m-%d")

    obs = None
    with _WX_OBS_LOCK:
        oh = _WX_OBS_CACHE.get(city_key)
        if oh and oh[0] > now and not force:
            obs = oh[1]
    if obs is None:
        batch_obs = _fetch_all_kr_weather_batch(kst_hour)
        obs = batch_obs.get(city_key) or _fetch_live_kr_weather(lat, lon, kst_hour)
        if obs:
            with _WX_OBS_LOCK:
                _WX_OBS_CACHE[city_key] = (_time.monotonic() + 600.0, obs)

    live_ok = bool(obs and obs.get("live"))
    mood_key, cond_label = _classify_kr_weather(obs, kst_hour)
    deck = _WEATHER_DECKS.get(mood_key) or _WEATHER_DECKS["neutral"]
    city_prof = _CITY_PROFILES.get(city_key) or _CITY_PROFILES["seoul"]

    temp_c = obs.get("temp") if live_ok else None
    feels_c = obs.get("feels") if live_ok else None
    hum = obs.get("humidity") if live_ok else None
    wind = obs.get("wind") if live_ok else None

    extra_bits = []
    if feels_c is not None and temp_c is not None and abs(feels_c - temp_c) >= 3.0:
        extra_bits.append(f"체감 {round(feels_c)}°C")
    elif hum is not None and (mood_key in ("rain", "rain_heavy", "fog", "overcast", "overcast_cold") or hum >= 75):
        extra_bits.append(f"습도 {hum}%")
    if wind is not None and wind >= 25.0:
        extra_bits.append("바람 강함")

    raw_list = _pick_city_weather_movies(city_key, mood_key, kst_date_str)
    tmdb_key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    items = []
    if tmdb_key:
        wx_pool = _BG_PREWARM_POOL if bg else _CUR_RESOLVE_POOL
        futs = [wx_pool.submit(_cur_resolve_one, e, tmdb_key) for e in raw_list]
        for f in futs:
            try:
                res = f.result(timeout=4.2)
                if res:
                    items.append(res)
            except Exception:
                pass

    title_str = deck["tpl"].format(city=city_name)
    payload = {
        "ok": True,
        "city": city_key,
        "cityName": city_name,
        "cityVibe": city_prof["vibe"],
        "temp": temp_c,
        "feels": feels_c,
        "humidity": hum,
        "cond": cond_label,
        "extra": " · ".join(extra_bits),
        "mood": mood_key,
        "live": live_ok,
        "title": title_str,
        "tag": deck["tag"],
        "items": items,
        "cities": [{"id": k, "name": v[0]} for k, v in _KR_CITIES.items()],
    }
    if items:
        with _WEATHER_LOCK:
            _WEATHER_CACHE[city_key] = (_time.monotonic() + (600.0 if live_ok else 120.0), payload)
    return payload


@app.route("/api/home/weather-rec", methods=["GET"])
def home_weather_rec():
    city_key = (request.args.get("city") or "seoul").strip().lower()
    if city_key not in _KR_CITIES:
        city_key = "seoul"
    payload = _build_weather_rec(city_key, force=False)
    resp = jsonify(payload)
    resp.headers["Cache-Control"] = "private, max-age=180"
    return resp


# ── 홈 큐레이션 1-요청 베이스 번들 (SWR + DB 영구 백업 + Gzip 완성 바이트 캐시) ──
_HOME_BASE_CACHE = (0.0, None)   # (expires_at, payload_dict)
_HOME_BASE_VER = 0
_HOME_BASE_REFRESHING = False
_HOME_BASE_LOCK = _threading.Lock()
_BOOT_BUNDLE_CACHE = {}          # (city, base_ver, cur_ver, wx_key) -> (etag, raw, gz)
_BOOT_BUNDLE_LOCK = _threading.Lock()


_HOME_EXCLUDED_TMDB_IDS = {13855}  # 공식 한글 포스터 훼손작(추격자 2008) 홈 피드 제외


def _slim_tmdb_list(raw_results):
    out = []
    for m in (raw_results or []):
        if not isinstance(m, dict) or not m.get("id") or not m.get("poster_path"):
            continue
        if int(m["id"]) in _HOME_EXCLUDED_TMDB_IDS:
            continue
        out.append({
            "id": int(m["id"]),
            "title": str(m.get("title") or m.get("original_title") or ""),
            "original_title": str(m.get("original_title") or ""),
            "release_date": str(m.get("release_date") or ""),
            "poster_path": str(m["poster_path"]),
            "vote_average": float(m.get("vote_average") or 0),
            "vote_count": int(m.get("vote_count") or 0),
            "genre_ids": (m.get("genre_ids") or [])[:6],
            "overview": str(m.get("overview") or "")[:320],
        })
    return out


def _persist_home_base_db(res):
    try:
        import json as _cj
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO curated_resolve_cache (cache_key, payload, updated_at) "
                    "VALUES (%s, %s::jsonb, now()) "
                    "ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
                    ("__home_base_v1__", _cj.dumps(res, ensure_ascii=False)),
                )
            conn.commit()
    except Exception:
        pass


def _build_home_base_bundle(force=False, bg=False):
    global _HOME_BASE_CACHE, _HOME_BASE_VER, _HOME_BASE_REFRESHING
    now = _time.monotonic()
    if not force:
        if not _CUR_DB_LOADED:
            _load_cur_resolve_db_cache()
        with _HOME_BASE_LOCK:
            exp, cached = _HOME_BASE_CACHE
            if cached is not None:
                if exp > now:
                    return cached
                # Stale-While-Revalidate: 만료된 캐시가 있어도 0ms 즉시 반환하고 백그라운드에서만 최신화!
                if not bg and not _HOME_BASE_REFRESHING:
                    _HOME_BASE_REFRESHING = True
                    def _swr_base():
                        global _HOME_BASE_REFRESHING
                        try:
                            _build_home_base_bundle(force=True, bg=True)
                        finally:
                            with _HOME_BASE_LOCK:
                                _HOME_BASE_REFRESHING = False
                    _BG_PREWARM_POOL.submit(_swr_base)
                return cached

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return {"ok": False, "most": [], "trending": [], "ko": [], "top": []}

    specs = {
        "most":     ("discover/movie", {"language": "ko-KR", "include_adult": "false", "page": "1", "sort_by": "vote_count.desc", "vote_count.gte": "500", "vote_average.gte": "7.3", "with_runtime.gte": "75", "without_genres": "10770,99"}),
        "trending": ("discover/movie", {"language": "ko-KR", "include_adult": "false", "page": "1", "sort_by": "popularity.desc", "vote_count.gte": "250", "vote_average.gte": "6.9", "with_runtime.gte": "75", "without_genres": "10770,99"}),
        "ko":       ("discover/movie", {"language": "ko-KR", "include_adult": "false", "page": "1", "sort_by": "vote_count.desc", "with_original_language": "ko", "vote_count.gte": "150", "vote_average.gte": "7.0", "with_runtime.gte": "75", "without_genres": "10770,99"}),
        "top":      ("discover/movie", {"language": "ko-KR", "include_adult": "false", "page": "1", "sort_by": "vote_average.desc", "vote_count.gte": "1500", "vote_average.gte": "7.5", "with_runtime.gte": "75", "without_genres": "10770,99"}),
        "now":      ("movie/now_playing", {"language": "ko-KR", "region": "KR", "page": "1"}),
    }
    futs = {k: _CUR_RESOLVE_POOL.submit(_cur_tmdb_get, ep, p, key, 3.6) for k, (ep, p) in specs.items()}
    res = {"ok": False}
    got_any = False
    for k, fut in futs.items():
        try:
            d = fut.result(timeout=4.2)
            lst = _slim_tmdb_list(d.get("results") if isinstance(d, dict) else [])
        except Exception:
            lst = []
        res[k] = lst
        if lst:
            got_any = True
    if got_any:
        res["ok"] = True
        with _HOME_BASE_LOCK:
            _HOME_BASE_CACHE = (_time.monotonic() + 1200.0, res)
            _HOME_BASE_VER += 1
        _CUR_DB_POOL.submit(_persist_home_base_db, res)
    return res


@app.route("/api/home/base-bundle", methods=["GET"])
def home_base_bundle():
    data = _build_home_base_bundle(force=False)
    resp = jsonify(data)
    resp.headers["Cache-Control"] = "private, max-age=300"
    return resp


_CUR_SNAP_DICT_MEM = {"ver": 0, "snap": {}, "exp": 0.0}
_CUR_SNAP_DICT_LOCK = _threading.Lock()


def _get_curated_snapshot_dict():
    if not _CUR_DB_LOADED:
        _load_cur_resolve_db_cache()
    now = _time.monotonic()
    with _CUR_SNAP_DICT_LOCK:
        if _CUR_SNAP_DICT_MEM["ver"] == _CUR_SNAP_VER and _CUR_SNAP_DICT_MEM["snap"] and _CUR_SNAP_DICT_MEM["exp"] > now:
            return _CUR_SNAP_DICT_MEM["ver"], _CUR_SNAP_DICT_MEM["snap"]
    snap = {}
    with _CUR_RESOLVE_LOCK:
        ver_snap = _CUR_SNAP_VER
        items_snap = list(_CUR_RESOLVE_CACHE.items())
    for ck, (exp, norm) in items_snap:
        if exp <= now or not isinstance(norm, dict) or not norm.get("id") or not norm.get("poster_path"):
            continue
        parts = str(ck).split("|")
        if len(parts) < 2:
            continue
        ko_k, yr_k = parts[0], parts[1]
        wl_k = parts[2] if len(parts) > 2 else ""
        cli_k = f"{ko_k}|{yr_k}|{wl_k}" if wl_k else f"{ko_k}|{yr_k}"
        va_r = round(float(norm.get("vote_average") or 0), 1)
        if cli_k in snap and (snap[cli_k][4] > 0 or va_r <= 0):
            continue
        snap[cli_k] = [
            int(norm["id"]),
            str(norm.get("title") or ko_k),
            str(norm.get("release_date") or "")[:4] or yr_k,
            str(norm["poster_path"]),
            va_r,
            (norm.get("genre_ids") or [])[:3],
        ]
    if snap:
        with _CUR_SNAP_DICT_LOCK:
            _CUR_SNAP_DICT_MEM.update({"ver": ver_snap, "snap": snap, "exp": now + 180.0})
    return ver_snap, snap


def _wx_bundle_sig(w):
    if not isinstance(w, dict) or not w.get("ok"):
        return ""
    return f"{w.get('mood', '')}|{w.get('cond', '')}|{w.get('temp', '')}"


@app.route("/api/home/boot-bundle", methods=["GET"])
def home_boot_bundle():
    """왓챠피디아/레터박스식 통합 부트 번들:
       base(5개 레일: most/trending/ko/top/now) + curated(520편 전체) + weather(예열 캐시)를 단 1회 요청으로 반환!"""
    city = (request.args.get("city") or "seoul").strip().lower()
    if city not in _KR_CITIES:
        city = "seoul"
    now = _time.monotonic()
    # v419: 60초 SWR 캐시 적중 시 큐레이션 딕셔너리 재조립·락 경합 없이 즉시 반환
    if _CUR_DB_LOADED:
        with _BOOT_BUNDLE_LOCK:
            fast_bb = _BOOT_BUNDLE_CACHE.get(city)
        if fast_bb is not None and fast_bb[0] > now and fast_bb[4][0] == _HOME_BASE_VER:
            f_wx_sig = fast_bb[4][2]
            with _WEATHER_LOCK:
                f_wh = _WEATHER_CACHE.get(city)
                cur_wx_sig = _wx_bundle_sig(f_wh[1] if f_wh else None)
            if cur_wx_sig == f_wx_sig:
                _, etag, raw, gz, _, br = fast_bb
                if request.headers.get("If-None-Match") == etag:
                    resp = Response(status=304)
                    resp.headers["ETag"] = etag
                    resp.headers["Cache-Control"] = "private, max-age=120"
                    resp.headers["Vary"] = "Accept-Encoding"
                    return resp
                ae = (request.headers.get("Accept-Encoding") or "").lower()
                if br is not None and "br" in ae:
                    resp = Response(br, status=200, mimetype="application/json")
                    resp.headers["Content-Encoding"] = "br"
                    resp.headers["Content-Length"] = str(len(br))
                elif "gzip" in ae:
                    resp = Response(gz, status=200, mimetype="application/json")
                    resp.headers["Content-Encoding"] = "gzip"
                    resp.headers["Content-Length"] = str(len(gz))
                else:
                    resp = Response(raw, status=200, mimetype="application/json")
                    resp.headers["Content-Length"] = str(len(raw))
                resp.headers["ETag"] = etag
                resp.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=600"
                resp.headers["Vary"] = "Accept-Encoding"
                return resp
    base_data = _build_home_base_bundle(force=False)
    cur_ver, cur_map = _get_curated_snapshot_dict()
    wx_data = None
    with _WEATHER_LOCK:
        wh = _WEATHER_CACHE.get(city)
        if wh and wh[1]:
            wx_data = wh[1]
            if wh[0] <= now and city not in _WX_REFRESHING:
                _WX_REFRESHING.add(city)
                def _bg_w(ck=city):
                    try:
                        _build_weather_rec(ck, force=True, bg=True)
                    finally:
                        with _WEATHER_LOCK:
                            _WX_REFRESHING.discard(ck)
                _BG_PREWARM_POOL.submit(_bg_w)
    if wx_data is None:
        # 날씨 미예열 시 부트 번들을 지연시키지 않고 백그라운드 예열만 트리거
        with _WEATHER_LOCK:
            if city not in _WX_REFRESHING:
                _WX_REFRESHING.add(city)
                def _bg_w2(ck=city):
                    try:
                        _build_weather_rec(ck, force=False, bg=True)
                    finally:
                        with _WEATHER_LOCK:
                            _WX_REFRESHING.discard(ck)
                _BG_PREWARM_POOL.submit(_bg_w2)
    # v400: 도시 단위 60초 SWR + 사전 Brotli-4/Gzip-5 캐시 (백그라운드 1편 예열마다 JSON 재압축 폭증 제거!)
    base_ok = bool(isinstance(base_data, dict) and base_data.get("ok") and (base_data.get("most") or base_data.get("trending")))
    cacheable = base_ok and (len(cur_map) > 0)
    wx_sig = _wx_bundle_sig(wx_data)
    sig_tuple = (_HOME_BASE_VER, cur_ver, wx_sig, len(cur_map))
    hit_bb = None
    if cacheable:
        with _BOOT_BUNDLE_LOCK:
            prev_c = _BOOT_BUNDLE_CACHE.get(city)
            if prev_c is not None:
                # 60초 이내이거나 시그니처가 동일하면 0ms 즉시 반환 (단, 큐레이션 편수가 30편 이상 크게 늘면 즉시 갱신)
                if prev_c[4] == sig_tuple or (prev_c[0] > now and (len(cur_map) - prev_c[4][3]) < 30):
                    hit_bb = prev_c
    if hit_bb is not None:
        _, etag, raw, gz, _, br = hit_bb
    else:
        payload = {
            "ok": True,
            "base": base_data,
            "cur": {"v": cur_ver, "n": len(cur_map), "m": cur_map},
            "wx": wx_data,
        }
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        etag = '"' + _hashlib.md5(raw).hexdigest()[:16] + '"'
        gz = _gzip.compress(raw, compresslevel=5)
        br = None
        if _brotli is not None:
            try:
                br = _brotli.compress(raw, quality=4)
            except Exception:
                br = None
        if cacheable:
            with _BOOT_BUNDLE_LOCK:
                if len(_BOOT_BUNDLE_CACHE) >= 16:
                    _BOOT_BUNDLE_CACHE.clear()
                _BOOT_BUNDLE_CACHE[city] = (now + 60.0, etag, raw, gz, sig_tuple, br)
    if request.headers.get("If-None-Match") == etag:
        resp = Response(status=304)
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "private, max-age=120"
        resp.headers["Vary"] = "Accept-Encoding"
        return resp
    ae = (request.headers.get("Accept-Encoding") or "").lower()
    if br is not None and "br" in ae:
        resp = Response(br, status=200, mimetype="application/json")
        resp.headers["Content-Encoding"] = "br"
        resp.headers["Content-Length"] = str(len(br))
    elif "gzip" in ae:
        resp = Response(gz, status=200, mimetype="application/json")
        resp.headers["Content-Encoding"] = "gzip"
        resp.headers["Content-Length"] = str(len(gz))
    else:
        resp = Response(raw, status=200, mimetype="application/json")
        resp.headers["Content-Length"] = str(len(raw))
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "public, max-age=120, stale-while-revalidate=600" if cacheable else "no-store"
    resp.headers["Vary"] = "Accept-Encoding"
    return resp


def _prewarm_static_gzip_list(rels, gap=0.15):
    sdir = app.static_folder or "static"
    for rel in rels:
        try:
            fp = os.path.join(sdir, rel)
            if not os.path.isfile(fp):
                continue
            with open(fp, "rb") as fh:
                raw = fh.read()
            if len(raw) < 1024 or len(raw) > 1_600_000:
                continue
            ckey = ("/" + rel, len(raw), _hashlib.md5(raw[:512] + raw[-512:]).hexdigest())
            with _GZIP_LOCK:
                if ckey in _GZIP_CACHE:
                    continue
            gz = _gzip.compress(raw, compresslevel=4)
            with _GZIP_LOCK:
                _GZIP_CACHE[ckey] = gz
            _time.sleep(gap)
        except Exception:
            pass


_HOT_STATIC_PATHS = frozenset((
    "/app.css", "/app.js", "/chunks/films_catalog.js", "/chunks/home_decks.js", "/chunks/modals_extra.js", "/chunks/dynamic_theme.js", "/chunks/tab_injects.js", "/chunks/taste_sync.js",
    "/shelf3d.js", "/diorama25d.js", "/xray.js", "/profile.html",
    "/tabs/shelf.html", "/tabs/collection.html", "/tabs/together.html",
    "/tabs/lens.html", "/tabs/tasting.html", "/tabs/bedtime.html", "/tabs/atlas.html", "/tabs/alchemy.html",
    "/tabs/record.html", "/tabs/rate.html", "/tabs/taste.html",
    "/tabs/calendar.html", "/tabs/biff.html", "/tabs/board.html",
    "/tabs/cinema.html", "/tabs/collage.html", "/tabs/quiz.html", "/tabs/coverage.html", "/tabs/ranker.html", "/tabs/yearindex.html", "/tabs/marquee.html",
    "/tabs/mypage.html", "/tabs/seatview.html", "/tabs/shop.html",
    "/watchroom/room.html", "/watchroom/room.css", "/watchroom/room.js",
    "/watchroom/cut.css", "/watchroom/cut.js", "/watchroom/glb_lite.js",
    "/watchroom/theater.js", "/watchroom/theater_themes.js", "/watchroom/architect.js",
    "/watchroom/chunks/arch_worlds.js", "/watchroom/chunks/arch_liminal.js",
    "/watchroom/chunks/arch_retro.js", "/watchroom/chunks/arch_lounge.js",
    "/watchroom/net.js", "/watchroom/audio.js", "/watchroom/players.js",
    "/watchroom/subs.js", "/watchroom/voice.js", "/watchroom/live.js",
    "/watchroom/stream.js", "/watchroom/slides.js", "/watchroom/mkvsubs.js",
    "/watchroom/vendor/three/build/three.module.js",
    "/watchroom/vendor/three/examples/jsm/renderers/CSS3DRenderer.js",
))
_HOT_STATIC_MEM = {}   # path -> (mtime, etag, mime, raw, gz)
_HOT_STATIC_LOCK = _threading.Lock()
_HOT_STATIC_PATH_LOCKS = {}


def _minify_js_safe_ram(src_text):
    """v402: 문자열·정규식·템플릿 리터럴·줄바꿈(ASI)을 100% 보존하면서 주석과 불필요한 들여쓰기만 RAM 적재 시 1회 제거."""
    out = []
    st, qch, prev, in_cc = "code", "", "", False
    i, n = 0, len(src_text)
    while i < n:
        ch = src_text[i]
        nxt = src_text[i + 1] if i + 1 < n else ""
        if st == "code":
            if ch == "/" and nxt == "/":
                st = "lc"
                i += 2
                continue
            if ch == "/" and nxt == "*":
                st = "bc"
                i += 2
                continue
            if ch == "/" and (prev in ("", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", ";", "\n", "~", "+", "-", "*", "%", "^", "<", ">") or prev.isalpha()):
                if prev.isalpha():
                    tail_w = src_text[max(0, i - 32):i].rstrip()
                    wm = re.search(r"(?:^|[^A-Za-z0-9_$])(return|case|else|throw|in|of|typeof|delete|void|yield|await|new|do)$", tail_w)
                    if not wm:
                        out.append(ch)
                        prev = "/"
                        i += 1
                        continue
                st = "re"
                in_cc = False
                out.append(ch)
                i += 1
                continue
            if ch in ('"', "'", "`"):
                st = "str"
                qch = ch
                out.append(ch)
                i += 1
                continue
            out.append(ch)
            if not ch.isspace():
                prev = ch
        elif st == "lc":
            if ch == "\n":
                st = "code"
                out.append("\n")
                prev = "\n"
        elif st == "bc":
            if ch == "*" and nxt == "/":
                st = "code"
                out.append(" ")
                i += 2
                continue
        elif st == "str":
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(src_text[i + 1])
                i += 2
                continue
            if ch == qch:
                st = "code"
                prev = qch
        elif st == "re":
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(src_text[i + 1])
                i += 2
                continue
            if ch == "[":
                in_cc = True
            elif ch == "]":
                in_cc = False
            elif ch == "/" and not in_cc:
                st = "code"
                prev = "/"
        i += 1
    if st not in ("code", "lc"):
        return src_text
    lines = [ln.strip() for ln in "".join(out).splitlines()]
    return "\n".join(ln for ln in lines if ln)


def _get_hot_static_entry(url_path):
    """핵심 CSS/JS/HTML 에셋을 RAM 에 상주(ETag + 최고압축 사전 Gzip + 30초 0-Syscall)시켜 ~0.3ms 응답."""
    now = _time.monotonic()
    with _HOT_STATIC_LOCK:
        hit = _HOT_STATIC_MEM.get(url_path)
        if hit and hit[5] > now:
            return hit
        plock = _HOT_STATIC_PATH_LOCKS.get(url_path)
        if plock is None:
            plock = _threading.Lock()
            _HOT_STATIC_PATH_LOCKS[url_path] = plock
    with plock:
        now = _time.monotonic()
        with _HOT_STATIC_LOCK:
            hit = _HOT_STATIC_MEM.get(url_path)
            if hit and hit[5] > now:
                return hit
        return _build_hot_static_entry(url_path, hit, now)


def _build_hot_static_entry(url_path, hit, now):
    rel = url_path.lstrip("/")
    fp = os.path.join(app.static_folder or "static", rel)
    if not os.path.isfile(fp):
        return None
    mt = os.path.getmtime(fp)
    if hit and hit[0] == mt:
        refreshed = (hit[0], hit[1], hit[2], hit[3], hit[4], now + 300.0, hit[6])
        with _HOT_STATIC_LOCK:
            _HOT_STATIC_MEM[url_path] = refreshed
        return refreshed
    with open(fp, "rb") as fh:
        raw = fh.read()
    etag = '"' + _hashlib.md5(raw).hexdigest()[:16] + '"'
    if rel.endswith(".js"):
        mime = "application/javascript; charset=utf-8"
        if not url_path.startswith("/watchroom/vendor/"):
            try:
                _js_m = _minify_js_safe_ram(raw.decode("utf-8"))
                if len(_js_m) > 200:
                    raw = _js_m.encode("utf-8")
            except Exception:
                pass
    elif rel.endswith(".css"):
        mime = "text/css; charset=utf-8"
        try:
            # RAM 적재 시 1회 안전 CSS 주석·공백 압축 (url() 문자열 보존, 요청 시 CPU 0ms)
            _cs = raw.decode("utf-8")
            _cs = re.sub(r"/\*[\s\S]*?\*/", "", _cs)
            _cs = re.sub(r"[ \t]*\r?\n[ \t]*", "\n", _cs)
            _cs = re.sub(r"\n{2,}", "\n", _cs).strip()
            raw = _cs.encode("utf-8")
        except Exception:
            pass
    else:
        mime = "text/html; charset=utf-8"
    # v395: 고속 Gzip-5 + 핵심 부트 4개만 경량 Brotli-4 사전 압축 (Render 공유 CPU 부하 대폭 절감)
    gz = _gzip.compress(raw, compresslevel=5)
    br = None
    if _brotli is not None and url_path in (
        "/app.css", "/app.js", "/chunks/films_catalog.js", "/chunks/home_decks.js", "/chunks/modals_extra.js",
        "/tabs/lens.html", "/tabs/ranker.html", "/tabs/shelf.html", "/tabs/together.html", "/tabs/collection.html",
        "/watchroom/cut.js", "/watchroom/room.js", "/watchroom/theater.js",
    ):
        try:
            br = _brotli.compress(raw, quality=4)
        except Exception:
            br = None
    entry = (mt, etag, mime, raw, gz, now + 300.0, br)
    with _HOT_STATIC_LOCK:
        _HOT_STATIC_MEM[url_path] = entry
    return entry


@app.before_request
def _serve_hot_static_from_ram():
    if request.method != "GET":
        return None
    path = request.path or ""
    if path not in _HOT_STATIC_PATHS:
        return None
    try:
        entry = _get_hot_static_entry(path)
        if not entry:
            return None
        _, etag, mime, raw, gz = entry[:5]
        br = entry[6] if len(entry) > 6 else None
        has_ver = bool(request.args.get("v"))
        cc = "public, max-age=31536000, immutable" if (has_ver or path.startswith("/watchroom/vendor/")) else "public, max-age=3600"
        if request.headers.get("If-None-Match") == etag:
            resp = Response(status=304)
            resp.headers["ETag"] = etag
            resp.headers["Cache-Control"] = cc
            resp.headers["Vary"] = "Accept-Encoding"
            return resp
        ae = (request.headers.get("Accept-Encoding") or "").lower()
        if br is not None and "br" in ae:
            resp = Response(br, status=200, mimetype=mime)
            resp.headers["Content-Encoding"] = "br"
            resp.headers["Content-Length"] = str(len(br))
        elif "gzip" in ae:
            resp = Response(gz, status=200, mimetype=mime)
            resp.headers["Content-Encoding"] = "gzip"
            resp.headers["Content-Length"] = str(len(gz))
        else:
            resp = Response(raw, status=200, mimetype=mime)
            resp.headers["Content-Length"] = str(len(raw))
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = cc
        resp.headers["Vary"] = "Accept-Encoding"
        return resp
    except Exception:
        return None


def _prewarm_hot_static_gzip():
    """1단계: 메인 홈 핵심 에셋 즉시 RAM 상주 + Gzip 예열."""
    for p in ("/app.css", "/app.js", "/chunks/films_catalog.js", "/chunks/home_decks.js"):
        try:
            _get_hot_static_entry(p)
        except Exception:
            pass
        _time.sleep(0.05)


def _ensure_perf_indexes_once():
    """누락된 조회 성능 인덱스를 기동 시 1회 유휴 스레드에서 보강."""
    stmts = (
        "CREATE INDEX IF NOT EXISTS idx_records_user_updated ON records (user_id, updated_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_records_tmdb ON records (tmdb_id)",
        "CREATE INDEX IF NOT EXISTS idx_posts_active_id ON posts (id DESC) WHERE deleted_at IS NULL",
        "CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments (post_id, id) WHERE deleted_at IS NULL",
        "CREATE INDEX IF NOT EXISTS idx_post_likes_user ON post_likes (user_id, post_id)",
    )
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                for sql in stmts:
                    cur.execute(sql)
            conn.commit()
    except Exception:
        pass


def _boot_prewarm_home_worker():
    """v278 초고속 부팅 워커: 기동 0.4초 내 index/CSS/JS Gzip + DB 캐시를 즉시 적재해 첫 접속 대기 최소화."""
    _time.sleep(0.4)
    try:
        _get_index_bundle()
    except Exception:
        pass
    try:
        _load_cur_resolve_db_cache()
    except Exception:
        pass
    try:
        _prewarm_hot_static_gzip()
    except Exception:
        pass
    try:
        with _HOME_BASE_LOCK:
            has_base = _HOME_BASE_CACHE[1] is not None
        base_d = _HOME_BASE_CACHE[1] if has_base else _build_home_base_bundle(force=False, bg=True)
        cur_v, cur_m = _get_curated_snapshot_dict()
        _raw = json.dumps({"ok": True, "base": base_d, "cur": {"v": cur_v, "n": len(cur_m), "m": cur_m}, "wx": None}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        _et = '"' + _hashlib.md5(_raw).hexdigest()[:16] + '"'
        _gz = _gzip.compress(_raw, compresslevel=4)
        _br = None
        if _brotli is not None:
            try:
                _br = _brotli.compress(_raw, quality=4)
            except Exception:
                _br = None
        _sig0 = (_HOME_BASE_VER, cur_v, "", len(cur_m))
        _exp0 = _time.monotonic() + 60.0
        with _BOOT_BUNDLE_LOCK:
            for _ck in ("seoul", "busan"):
                _BOOT_BUNDLE_CACHE[_ck] = (_exp0, _et, _raw, _gz, _sig0, _br)
    except Exception:
        pass
    _time.sleep(2.8)
    try:
        _ensure_perf_indexes_once()
    except Exception:
        pass
    # v350: 비핵심 22개 대형 에셋의 부팅 강제 압축 제거 -> 첫 요청 시 온디맨드 RAM 캐싱 (부팅 CPU/RAM 대폭 절감!)
    first_pass = True
    while True:
        try:
            _get_col_posters_mem()
            _get_col_posters_http_bundle()
        except Exception:
            pass
        _time.sleep(1.0)
        try:
            _build_weather_rec("seoul", force=False, bg=True)
            _time.sleep(1.0)
            _build_weather_rec("busan", force=False, bg=True)
        except Exception:
            pass
        try:
            _build_home_base_bundle(force=False)
        except Exception:
            pass
        if first_pass:
            first_pass = False
            try:
                key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
                if key:
                    all_entries = _extract_index_curated_entries()
                    now_m = _time.monotonic()
                    missing_entries = []
                    with _CUR_RESOLVE_LOCK:
                        for e in all_entries:
                            ck = f"{e[1]}|{e[0]}|{e[4]}|{e[3]}"
                            hit = _CUR_RESOLVE_CACHE.get(ck)
                            if not (hit and hit[0] > now_m and _cur_has_vote(hit[1])):
                                missing_entries.append(e)
                    # 미캐시 항목만 4편씩 저부하 예열 (사용자 요청 유입 시 즉시 양보해 TMDB 대역폭 100% 보호!)
                    if missing_entries:
                        _time.sleep(2.0)
                    for i in range(0, len(missing_entries), 6):
                        while True:
                            with _USER_CUR_LOCK:
                                busy = (_USER_CUR_ACTIVE > 0) or ((_time.monotonic() - _LAST_USER_CUR_AT) < 3.5)
                            if not busy:
                                break
                            _time.sleep(0.6)
                        chunk = missing_entries[i:i + 6]
                        futs = [_CUR_SUB_POOL.submit(_cur_resolve_one, e, key) for e in chunk]
                        for ft in futs:
                            try:
                                ft.result(timeout=4.5)
                            except Exception:
                                pass
                        _time.sleep(0.30)
            except Exception:
                pass
        try:
            kst_h = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).hour
            _fetch_all_kr_weather_batch(kst_h)
            for ck in ("seoul", "busan", "jeju"):
                if ck in _KR_CITIES:
                    try:
                        _build_weather_rec(ck, force=True, bg=True)
                        _time.sleep(1.2)
                    except Exception:
                        pass
        except Exception:
            pass
        try:
            _prewarm_featured_years_bg()
        except Exception:
            pass
        _time.sleep(600.0)


if os.environ.get("CRITICS_SKIP_BOOT_DS") != "1":
    _threading.Thread(target=_boot_prewarm_home_worker, daemon=True, name="home-prewarm").start()





@app.after_request
def _optimize_response(resp):
    path = request.path or ""
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    if path == "/cut" or path.startswith("/cut/"):
        resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    else:
        resp.headers.setdefault("Referrer-Policy", "same-origin")
    if path.startswith("/api/") or (resp.mimetype or "").lower() == "text/html":
        resp.headers.setdefault("X-Robots-Tag", "noindex, nofollow, noarchive")
    # 불변/정적 에셋(Three.js, PBR 텍스처, 버전 쿼리 JS/CSS, 블루레이 쉘)에 장기 브라우저 캐시 부여
    if path == "/watch-sw.js":
        resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        resp.headers["Service-Worker-Allowed"] = "/"
    elif not resp.headers.get("Cache-Control"):
        has_ver = bool(request.args.get("v"))
        if has_ver and (
                path.startswith("/watchroom/")
                or path.startswith("/tabs/")
                or path.endswith((".js", ".css", ".webp", ".png", ".jpg", ".woff2", ".svg"))):
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path.startswith("/watchroom/vendor/"):
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path.startswith(("/watchroom/textures/", "/shelf-assets/")) or path.endswith((".webp", ".woff2")):
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path.startswith("/tabs/"):
            resp.headers["Cache-Control"] = "public, max-age=604800"

    # SSE, 범위 요청, 이미 인코딩된 응답, 소용량 응답은 압축 제외
    if (resp.status_code != 200
            or resp.headers.get("Content-Encoding")
            or "gzip" not in (request.headers.get("Accept-Encoding") or "").lower()):
        return resp
    mt = (resp.mimetype or "").lower()
    if mt == "text/event-stream" or mt not in _GZIP_MIMES:
        return resp
    try:
        cl = resp.calculate_content_length()
        if cl is not None and (cl < 1024 or cl > 3_500_000):
            return resp
        resp.direct_passthrough = False
        raw = resp.get_data()
        if len(raw) < 1024 or len(raw) > 3_500_000:
            return resp
        # 정적 대형 파일(three.module.js, index.html, shop3d.js 등)은 압축 결과를 메모리 캐시
        ckey = None
        if path.endswith((".js", ".css", ".html", ".svg")) or path in _SPA_PATHS or path == "/shop3d":
            cpath = "/" if path in _SPA_PATHS else path
            ckey = (cpath, len(raw), _hashlib.md5(raw[:512] + raw[-512:]).hexdigest())
            with _GZIP_LOCK:
                gz = _GZIP_CACHE.get(ckey)
        else:
            gz = None
        if gz is None:
            gz = _gzip.compress(raw, compresslevel=3)
            if ckey is not None:
                with _GZIP_LOCK:
                    if len(_GZIP_CACHE) >= 24:
                        _GZIP_CACHE.clear()
                    _GZIP_CACHE[ckey] = gz
        resp.set_data(gz)
        resp.headers["Content-Encoding"] = "gzip"
        resp.headers["Content-Length"] = str(len(gz))
        resp.headers.add("Vary", "Accept-Encoding")
    except Exception:
        pass
    return resp

oauth = OAuth(app)
google = oauth.register(
    name="google",
    client_id=os.environ["GOOGLE_CLIENT_ID"].strip(),
    client_secret=os.environ["GOOGLE_CLIENT_SECRET"].strip(),
    # 구글이 알려주는 설정 파일. 주소를 하나하나 적지 않아도 됩니다.
    server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
    client_kwargs={"scope": "openid email profile"},
)


# SPA History API 경로 목록 (정적 파일/API/상영관 경로와 충돌하지 않도록 명시 등록)
_SPA_ROUTES = (
    "home", "rate", "mypage", "shelf", "record", "collage", "taste",
    "collection", "tasting", "bedtime", "atlas", "alchemy", "calendar", "biff", "cinema", "seatview", "together",
    "quiz", "shop", "board", "search", "show", "lab", "all", "coverage", "ranker", "yearindex", "marquee", "lens",
)
_SPA_PATHS = {"/"} | {"/" + r for r in _SPA_ROUTES} | {"/" + r + "/" for r in _SPA_ROUTES}


_INDEX_CACHE = {"etag": None, "mtime": 0.0, "raw": None, "gz": None}
_INDEX_LOCK = _threading.Lock()


def _get_index_bundle():
    now = _time.monotonic()
    with _INDEX_LOCK:
        if _INDEX_CACHE["raw"] is not None and _INDEX_CACHE.get("exp", 0.0) > now:
            return _INDEX_CACHE["etag"], _INDEX_CACHE["raw"], _INDEX_CACHE["gz"], _INDEX_CACHE.get("br")
    p = os.path.join(app.static_folder or "static", "index.html")
    mt = os.path.getmtime(p)
    with _INDEX_LOCK:
        if _INDEX_CACHE["raw"] is not None and _INDEX_CACHE["mtime"] == mt:
            _INDEX_CACHE["exp"] = now + 300.0
            return _INDEX_CACHE["etag"], _INDEX_CACHE["raw"], _INDEX_CACHE["gz"], _INDEX_CACHE.get("br")
    with open(p, "rb") as fh:
        raw = fh.read()
    etag = '"' + _hashlib.md5(raw).hexdigest()[:16] + '"'
    gz = _gzip.compress(raw, compresslevel=9)
    br = None
    if _brotli is not None:
        try:
            br = _brotli.compress(raw, quality=6)
        except Exception:
            br = None
    with _INDEX_LOCK:
        _INDEX_CACHE.update({"etag": etag, "mtime": mt, "raw": raw, "gz": gz, "br": br, "exp": now + 300.0})
    return etag, raw, gz, br


@app.route("/")
def home():
    # 강한 ETag + 304 Not Modified: 재방문·새로고침 시 816KB index.html 재전송 0바이트 (새 배포 시 즉시 갱신!)
    try:
        etag, raw, gz, br = _get_index_bundle()
        if request.headers.get("If-None-Match") == etag:
            resp = Response(status=304)
            resp.headers["ETag"] = etag
            resp.headers["Cache-Control"] = "no-cache"
            resp.headers["Vary"] = "Accept-Encoding"
            return resp
        ae = (request.headers.get("Accept-Encoding") or "").lower()
        if br is not None and "br" in ae:
            resp = Response(br, status=200, mimetype="text/html; charset=utf-8")
            resp.headers["Content-Encoding"] = "br"
            resp.headers["Content-Length"] = str(len(br))
        elif "gzip" in ae:
            resp = Response(gz, status=200, mimetype="text/html; charset=utf-8")
            resp.headers["Content-Encoding"] = "gzip"
            resp.headers["Content-Length"] = str(len(gz))
        else:
            resp = Response(raw, status=200, mimetype="text/html; charset=utf-8")
            resp.headers["Content-Length"] = str(len(raw))
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "no-cache"
        resp.headers["Vary"] = "Accept-Encoding"
        resp.headers["Link"] = "</app.css?v=420>; rel=preload; as=style; fetchpriority=high, </app.js?v=431>; rel=preload; as=script; fetchpriority=high, </chunks/films_catalog.js?v=420>; rel=preload; as=script, </chunks/home_decks.js?v=420>; rel=preload; as=script"
        return resp
    except Exception:
        resp = app.send_static_file("index.html")
        resp.headers["Cache-Control"] = "no-cache"
        return resp


for _spa_r in _SPA_ROUTES:
    app.add_url_rule("/" + _spa_r, endpoint="spa_" + _spa_r, view_func=home, strict_slashes=False)


@app.route("/zine", strict_slashes=False)
def legacy_zine_redirect():
    return redirect("/", code=302)


@app.route("/healthz")
def healthz():
    # 서버 깨우기·상태 확인 전용. DB 를 건드리지 않아 가볍고 빠릅니다.
    return "ok", 200, {"Cache-Control": "no-store"}


def _clear_stale_oauth_state():
    for k in [k for k in list(session.keys()) if str(k).startswith("_state_google")]:
        session.pop(k, None)


def _callback_redirect_uri():
    is_https = request.is_secure or (request.headers.get("X-Forwarded-Proto", "").split(",")[0].strip().lower() == "https")
    if is_https:
        return url_for("callback", _external=True, _scheme="https")
    return url_for("callback", _external=True)


_OAUTH_CODE_LOCK = _threading.Lock()
_OAUTH_CODE_INFLIGHT = {}   # code_hash -> threading.Event
_OAUTH_CODE_DONE = {}       # code_hash -> (expires_at, uid, nxt)


def _no_store_resp(resp):
    resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    resp.headers["Pragma"] = "no-cache"
    return resp


@app.route("/login")
def login():
    # 로그인 직전 보던 SPA 경로(?next=/collage 등)가 유효하면 기억해 로그인 후 복귀합니다.
    nxt = (request.args.get("next") or "").strip()
    if (nxt in _SPA_PATHS and nxt != "/") or nxt == "/cut" or bool(re.match(r"^/cut/[a-z0-9]{6,12}$", nxt)):
        session["login_next"] = nxt.rstrip("/") or "/"
    elif not request.args.get("retry"):
        session.pop("login_next", None)
    if not request.args.get("retry"):
        session.pop("_oauth_retried", None)
    _clear_stale_oauth_state()
    # 구글 로그인 화면으로 보냅니다. 돌아올 주소를 함께 알려줍니다.
    return _no_store_resp(google.authorize_redirect(_callback_redirect_uri()))


@app.route("/callback")
def callback():
    # 사용자가 구글 로그인을 취소했거나 OAuth 에러 파라미터가 온 경우 500 대신 홈으로 복귀
    if request.args.get("error"):
        _clear_stale_oauth_state()
        session.pop("_oauth_retried", None)
        return _no_store_resp(redirect("/"))

    # v373: Navigation Preload · 중복 클릭 · 프리페치 등으로 동일한 (code, state)가 2회 도착해도
    #       구글 1회용 code를 재교환(invalid_grant)하지 않도록 단일 실행 + 35초 결과 공유!
    code_raw = (request.args.get("code") or "").strip()
    state_raw = (request.args.get("state") or "").strip()
    code_key = _hashlib.sha256(f"{code_raw}|{state_raw}".encode("utf-8")).hexdigest() if (code_raw and state_raw) else ""
    is_leader = True
    my_ev = None

    if code_key:
        now_m = _time.monotonic()
        wait_ev = None
        cached_res = None
        with _OAUTH_CODE_LOCK:
            for k_old in [k for k, v in _OAUTH_CODE_DONE.items() if v[0] <= now_m]:
                _OAUTH_CODE_DONE.pop(k_old, None)
            hit = _OAUTH_CODE_DONE.get(code_key)
            if hit and hit[0] > now_m:
                cached_res = hit
            elif code_key in _OAUTH_CODE_INFLIGHT:
                wait_ev = _OAUTH_CODE_INFLIGHT[code_key]
                is_leader = False
            else:
                my_ev = _threading.Event()
                _OAUTH_CODE_INFLIGHT[code_key] = my_ev
                is_leader = True

        if cached_res is not None:
            session.pop("_oauth_retried", None)
            _clear_stale_oauth_state()
            session["user_id"] = cached_res[1]
            return _no_store_resp(redirect(cached_res[2]))

        if not is_leader and wait_ev is not None:
            wait_ev.wait(timeout=6.0)
            with _OAUTH_CODE_LOCK:
                hit2 = _OAUTH_CODE_DONE.get(code_key)
            if hit2 and hit2[0] > _time.monotonic():
                session.pop("_oauth_retried", None)
                _clear_stale_oauth_state()
                session["user_id"] = hit2[1]
                return _no_store_resp(redirect(hit2[2]))

    try:
        # 임시 코드를 사용자 정보로 바꿉니다. state 불일치·네트워크 지연 시 1회 자동 재시도합니다.
        try:
            token = google.authorize_access_token()
            info = (token.get("userinfo") if isinstance(token, dict) else None) or google.userinfo(token=token)
            if not info or not info.get("sub"):
                raise ValueError("Google userinfo missing sub")
        except Exception as e:
            err_desc = getattr(e, "description", "") or ""
            print(f"[oauth callback] token/state error: {e!r} desc={err_desc!r} preload={request.headers.get('Service-Worker-Navigation-Preload')!r}", flush=True)
            _clear_stale_oauth_state()
            if not session.get("_oauth_retried"):
                session["_oauth_retried"] = 1
                return _no_store_resp(redirect(url_for("login", retry="1")))
            session.pop("_oauth_retried", None)
            return _no_store_resp(redirect("/"))

        uid = None
        last_db_err = None
        for _attempt in range(2):
            try:
                with _db_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "INSERT INTO users (google_sub, email, name) VALUES (%s, %s, %s) "
                            "ON CONFLICT (google_sub) DO UPDATE "
                            "SET email = EXCLUDED.email, name = EXCLUDED.name "
                            "RETURNING id",
                            (info["sub"], info.get("email"), info.get("name")),
                        )
                        uid = cur.fetchone()[0]
                    conn.commit()
                last_db_err = None
                break
            except Exception as e:
                last_db_err = e
                print(f"[oauth callback] db upsert retry ({_attempt + 1}/2):", repr(e), flush=True)
        if last_db_err is not None or uid is None:
            raise last_db_err or RuntimeError("Failed to upsert user")

        session.pop("_oauth_retried", None)
        session["user_id"] = uid          # 번호표 발급
        nxt = session.pop("login_next", None)
        if nxt not in _SPA_PATHS and nxt != "/cut" and not re.match(r"^/cut/[a-z0-9]{6,12}$", str(nxt or "")):
            nxt = "/"

        if code_key:
            with _OAUTH_CODE_LOCK:
                if len(_OAUTH_CODE_DONE) > 64:
                    _OAUTH_CODE_DONE.clear()
                _OAUTH_CODE_DONE[code_key] = (_time.monotonic() + 35.0, uid, nxt)

        return _no_store_resp(redirect(nxt))
    finally:
        if is_leader and my_ev is not None and code_key:
            with _OAUTH_CODE_LOCK:
                if _OAUTH_CODE_INFLIGHT.get(code_key) is my_ev:
                    _OAUTH_CODE_INFLIGHT.pop(code_key, None)
            my_ev.set()


@app.route("/me")
def me():
    want_rec = (request.args.get("with_records") == "1")
    uid = session.get("user_id")
    if not uid:
        out = {"logged_in": False}
        if want_rec:
            out["records"] = None
        resp = jsonify(out)
        resp.headers["Cache-Control"] = "no-store"
        return resp, 200

    rec_rows = None
    purged_tids = []
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, name, nickname FROM users WHERE id = %s", (uid,)
            )
            row = cur.fetchone()
            if row and want_rec:
                purged_tids = _purge_empty_records_once(conn, uid)
                cur.execute(
                    "SELECT tmdb_id, score, comment, watched_at, status, spoiler "
                    f"FROM records WHERE user_id = %s AND {_NON_EMPTY_REC_SQL} "
                    "ORDER BY updated_at DESC",
                    (uid,),
                )
                rec_rows = cur.fetchall()

    # If the user id in session no longer exists in DB, clear session and treat as not logged in.
    if not row:
        session.clear()
        out = {"logged_in": False}
        if want_rec:
            out["records"] = None
        resp = jsonify(out)
        resp.headers["Cache-Control"] = "no-store"
        return resp, 200

    out = {
        "logged_in": True,
        "id": row[0],
        "email": row[1],
        "name": row[2],
        "nickname": row[3],           # 아직 안 정했으면 null
    }
    if want_rec and rec_rows is not None:
        if purged_tids:
            out["purged_tids"] = purged_tids
        out["records"] = [
            {
                "tmdb_id": r[0],
                "score": float(r[1]) if r[1] is not None else None,
                "comment": r[2],
                "watched_at": r[3].isoformat() if r[3] else None,
                "status": r[4],
                "spoiler": bool(r[5]),
            }
            for r in rec_rows
        ]
        # v395: 클라이언트 localStorage에 이미 동일 계정의 서재 캐시가 있으면 285편 meta_map 재조회·재전송 생략!
        have_meta_uid = (request.args.get("have_meta") or "").strip()
        if have_meta_uid != str(row[0]):
            try:
                rec_tids = [int(r[0]) for r in rec_rows if r[0]]
                if rec_tids:
                    mm = _film_meta_get_many(rec_tids)
                    if mm:
                        out["meta_map"] = {str(k): v for k, v in mm.items()}
                    out["meta_missing"] = max(0, len(rec_tids) - len(mm))
            except Exception:
                pass
    resp = jsonify(out)
    resp.headers["Cache-Control"] = "no-store"
    return resp, 200



# ── 로그인 문지기 ──
# 모든 API 앞에 붙여, 로그인 안 한 요청을 여기서 끊습니다.
from functools import wraps


def login_required(fn):
    @wraps(fn)
    def guard(*a, **kw):
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "로그인이 필요합니다"}), 401
        return fn(uid, *a, **kw)
    return guard


_NON_EMPTY_REC_SQL = (
    "(COALESCE(score, 0) > 0 "
    "OR COALESCE(btrim(comment), '') <> '' "
    "OR watched_at IS NOT NULL "
    "OR COALESCE(btrim(status), '') <> '')"
)
_EMPTY_REC_SQL = (
    "(COALESCE(score, 0) <= 0 "
    "AND COALESCE(btrim(comment), '') = '' "
    "AND watched_at IS NULL "
    "AND COALESCE(btrim(status), '') = '')"
)
_PURGED_EMPTY_REC_UIDS = set()
_PURGED_EMPTY_REC_LOCK = _threading.Lock()


def _is_empty_record_tuple(got):
    """v420: 별점·코멘트·감상일·관람 상태가 모두 비어 있으면 True (빈 유령 행 저장 방지)."""
    _, score, comment, watched_at, status, _ = got
    has_score = (score is not None) and (score > 0)
    has_comment = bool((comment or "").strip())
    has_date = watched_at is not None
    has_status = bool((status or "").strip())
    return not (has_score or has_comment or has_date or has_status)


def _purge_empty_records_once(conn, uid):
    """v420: 과거에 취소·초기화로 남은 빈 records 행을 계정당 1회 정리하고 삭제된 tmdb_id를 반환."""
    try:
        uid_i = int(uid)
    except Exception:
        return []
    with _PURGED_EMPTY_REC_LOCK:
        if uid_i in _PURGED_EMPTY_REC_UIDS:
            return []
    purged = []
    try:
        with conn.cursor() as pcur:
            pcur.execute(
                f"DELETE FROM records WHERE user_id = %s AND {_EMPTY_REC_SQL} RETURNING tmdb_id",
                (uid_i,),
            )
            purged = [int(r[0]) for r in pcur.fetchall() if r and r[0]]
        if purged:
            conn.commit()
        with _PURGED_EMPTY_REC_LOCK:
            if len(_PURGED_EMPTY_REC_UIDS) > 2000:
                _PURGED_EMPTY_REC_UIDS.clear()
            _PURGED_EMPTY_REC_UIDS.add(uid_i)
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        return []
    return purged


def _invalidate_cf_cache(uid):
    try:
        with _CF_LOCK:
            _CF_CACHE.pop(uid, None)
            _CF_CACHE.pop(int(uid), None)
    except Exception:
        pass


@app.route("/api/records", methods=["GET"])
@login_required
def get_records(uid):
    with _db_conn() as conn:
        _purge_empty_records_once(conn, uid)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT tmdb_id, score, comment, watched_at, status, spoiler "
                f"FROM records WHERE user_id = %s AND {_NON_EMPTY_REC_SQL} "
                "ORDER BY updated_at DESC",
                (uid,),
            )
            rows = cur.fetchall()

    resp = jsonify([
        {
            "tmdb_id": r[0],
            "score": float(r[1]) if r[1] is not None else None,
            "comment": r[2],
            "watched_at": r[3].isoformat() if r[3] else None,
            "status": r[4],
            "spoiler": bool(r[5]),
        }
        for r in rows
    ])
    resp.headers["Cache-Control"] = "no-store"
    return resp


import datetime

UPSERT_RECORD = (
    "INSERT INTO records "
    "  (user_id, tmdb_id, score, comment, watched_at, status, spoiler) "
    "VALUES (%s, %s, %s, %s, %s, %s, %s) "
    "ON CONFLICT (user_id, tmdb_id) DO UPDATE SET "
    "  score = EXCLUDED.score, comment = EXCLUDED.comment, "
    "  watched_at = EXCLUDED.watched_at, status = EXCLUDED.status, "
    "  spoiler = EXCLUDED.spoiler, updated_at = now()"
)


def _clean_record(body):
    """들어온 값을 검사해 (tmdb_id, score, comment, watched_at, status, spoiler) 로 돌려줍니다.
       문제가 있으면 (None, 오류 글) 을 돌려줍니다."""
    try:
        tmdb_id = int(body["tmdb_id"])
    except (KeyError, TypeError, ValueError):
        return None, "tmdb_id 가 필요합니다"

    score = body.get("score")
    if score is not None:
        try:
            score = float(score)
        except (TypeError, ValueError):
            return None, "score 가 숫자가 아닙니다"
        if not (0 <= score <= 5):
            return None, "score 는 0 에서 5 사이입니다"

    comment = body.get("comment")
    if comment is not None:
        comment = str(comment)[:4000]

    status = body.get("status")
    if status is not None:
        status = str(status)[:20]

    spoiler = bool(body.get("spoiler"))

    # 날짜가 아닌 글이 들어오면 DB 가 오류를 내 저장이 통째로 실패합니다.
    # 읽을 수 없는 날짜는 없는 값으로 바꿉니다.
    watched_at = None
    raw = body.get("watched_at")
    if raw:
        try:
            watched_at = datetime.date.fromisoformat(str(raw).strip()[:10])
        except ValueError:
            watched_at = None

    return (tmdb_id, score, comment, watched_at, status, spoiler), None


@app.route("/api/records", methods=["POST"])
@login_required
def save_record(uid):
    got, err = _clean_record(request.get_json(silent=True) or {})
    if err:
        return jsonify({"error": err}), 400

    is_empty = _is_empty_record_tuple(got)
    gone = 0
    with _db_conn() as conn:
        with conn.cursor() as cur:
            if is_empty:
                cur.execute(
                    "DELETE FROM records WHERE user_id = %s AND tmdb_id = %s",
                    (uid, got[0]),
                )
                gone = cur.rowcount
            else:
                cur.execute(UPSERT_RECORD, (uid,) + got)
        conn.commit()

    _invalidate_cf_cache(uid)
    out = {"ok": True, "tmdb_id": got[0]}
    if is_empty:
        out["deleted"] = gone
    resp = jsonify(out)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/api/records/bulk", methods=["POST"])
@login_required
def save_records_bulk(uid):
    """여러 기록을 한 번에 저장·삭제합니다. 빈 행과 delete_ids는 DB에서 제거합니다."""
    body = request.get_json(silent=True) or {}
    raw_items = body.get("records")
    raw_dels = body.get("delete_ids")
    if raw_items is None and isinstance(raw_dels, list):
        raw_items = []
    if not isinstance(raw_items, list):
        return jsonify({"error": "records 배열이 필요합니다"}), 400

    upsert_map = {}
    del_set = set()
    bad = 0
    if isinstance(raw_dels, list):
        for raw_tid in raw_dels[:500]:
            try:
                tid_i = int(raw_tid)
                if tid_i > 0:
                    del_set.add(tid_i)
            except (TypeError, ValueError):
                pass
    for it in raw_items[:500]:
        got, err = _clean_record(it if isinstance(it, dict) else {})
        if err:
            bad += 1
            continue
        tid_i = got[0]
        if _is_empty_record_tuple(got):
            upsert_map.pop(tid_i, None)
            del_set.add(tid_i)
        else:
            del_set.discard(tid_i)
            upsert_map[tid_i] = (uid,) + got

    rows = list(upsert_map.values())
    del_ids = sorted(del_set)
    deleted_cnt = 0
    if rows or del_ids:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                if del_ids:
                    cur.execute(
                        "DELETE FROM records WHERE user_id = %s AND tmdb_id = ANY(%s)",
                        (uid, del_ids),
                    )
                    deleted_cnt = cur.rowcount
                if rows:
                    cur.executemany(UPSERT_RECORD, rows)
            conn.commit()
        _invalidate_cf_cache(uid)

    resp = jsonify({"ok": True, "saved": len(rows), "deleted": deleted_cnt, "skipped": bad})
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/api/records", methods=["DELETE"])
@login_required
def delete_all_records(uid):
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM records WHERE user_id = %s", (uid,))
            gone = cur.rowcount
        conn.commit()

    _invalidate_cf_cache(uid)
    resp = jsonify({"ok": True, "deleted": gone})
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/api/records/<int:tmdb_id>", methods=["DELETE"])
@login_required
def delete_record(uid, tmdb_id):
    with _db_conn() as conn:
        with conn.cursor() as cur:
            # user_id 조건이 반드시 있어야 합니다. 없으면 남의 기록도 지워집니다.
            cur.execute(
                "DELETE FROM records WHERE user_id = %s AND tmdb_id = %s",
                (uid, tmdb_id),
            )
            gone = cur.rowcount
        conn.commit()

    _invalidate_cf_cache(uid)
    resp = jsonify({"ok": True, "deleted": gone})
    resp.headers["Cache-Control"] = "no-store"
    return resp



# 한글·영문·숫자·밑줄만. 2~16자.
NICK_OK = re.compile(r"^[가-힣a-zA-Z0-9_]{2,16}$")


@app.route("/api/nickname", methods=["POST"])
@login_required
def set_nickname(uid):
    body = request.get_json(silent=True) or {}
    nick = str(body.get("nickname", "")).strip()

    if not NICK_OK.match(nick):
        return jsonify({
            "error": "닉네임은 한글·영문·숫자·밑줄 2~16자입니다"
        }), 400

    with _db_conn() as conn:
        with conn.cursor() as cur:
            # 대소문자만 다른 이름도 같은 것으로 봅니다
            cur.execute(
                "SELECT id FROM users WHERE lower(nickname) = lower(%s) AND id <> %s",
                (nick, uid),
            )
            if cur.fetchone():
                return jsonify({"error": "이미 쓰는 닉네임입니다"}), 409

            cur.execute("UPDATE users SET nickname = %s WHERE id = %s", (nick, uid))
        conn.commit()

    return jsonify({"ok": True, "nickname": nick})



_CF_CACHE = {}  # uid -> (ts, payload_dict)
_CF_LOCK = _threading.Lock()
_CF_TTL = 300   # 5분 캐시


@app.route("/api/cf-predictions", methods=["GET"])
@login_required
def cf_predictions(uid):
    """왓챠피디아식 User-User 협업 필터링(평균 보정 피어슨 상관계수 + 공통 작품 수축 + Z-score 복원)으로
       나와 취향이 비슷한 회원들이 평가한 미관람 작품의 예상 별점을 계산합니다."""
    import math
    now = _time.time()
    force = request.args.get("refresh") == "1"
    if not force:
        with _CF_LOCK:
            hit = _CF_CACHE.get(uid)
        if hit and now - hit[0] < _CF_TTL:
            return jsonify(hit[1])

    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT user_id, tmdb_id, score FROM records "
                "WHERE score IS NOT NULL AND score > 0"
            )
            rows = cur.fetchall()

    by_user = {}
    for u, tid, sc in rows:
        u_i, t_i, s_f = int(u), int(tid), float(sc)
        d = by_user.get(u_i)
        if d is None:
            d = {}
            by_user[u_i] = d
        d[t_i] = s_f

    me = by_user.get(int(uid)) or {}
    if len(me) < 3:
        payload = {"ok": True, "peers": 0, "preds": {}}
        with _CF_LOCK:
            _CF_CACHE[uid] = (now, payload)
        return jsonify(payload)

    me_mean = sum(me.values()) / len(me)
    me_var = sum((v - me_mean) ** 2 for v in me.values()) / len(me)
    me_std = math.sqrt(me_var) if me_var > 1e-4 else 0.75

    neighbors = []
    for other_uid, omap in by_user.items():
        if other_uid == int(uid) or len(omap) < 3:
            continue
        common = [t for t in me if t in omap]
        n_c = len(common)
        if n_c < 2:
            continue
        o_mean = sum(omap.values()) / len(omap)
        num = 0.0
        den_a = 0.0
        den_b = 0.0
        for t in common:
            da = me[t] - me_mean
            db_v = omap[t] - o_mean
            num += da * db_v
            den_a += da * da
            den_b += db_v * db_v
        if den_a <= 1e-6 or den_b <= 1e-6:
            diff_avg = sum(abs(me[t] - omap[t]) for t in common) / n_c
            sim = max(0.0, 1.0 - diff_avg / 2.5) * 0.35
        else:
            sim = num / math.sqrt(den_a * den_b)
        if sim <= 0.08:
            continue
        w = sim * (n_c / (n_c + 4.0))
        o_var = sum((v - o_mean) ** 2 for v in omap.values()) / len(omap)
        o_std = math.sqrt(o_var) if o_var > 1e-4 else 0.75
        neighbors.append((w, o_mean, o_std, omap))

    neighbors.sort(key=lambda x: x[0], reverse=True)
    neighbors = neighbors[:40]

    acc = {}
    for w, o_mean, o_std, omap in neighbors:
        for tid, sc in omap.items():
            if tid in me:
                continue
            z = (sc - o_mean) / o_std
            st = acc.get(tid)
            if st is None:
                acc[tid] = [w * z, w, 1]
            else:
                st[0] += w * z
                st[1] += w
                st[2] += 1

    preds = {}
    for tid, (wz, ws, cnt) in acc.items():
        if ws <= 0.05:
            continue
        pred_val = me_mean + (wz / (ws + 0.6)) * me_std
        pred_val = max(0.5, min(5.0, round(pred_val * 10.0) / 10.0))
        preds[str(tid)] = {
            "score": pred_val,
            "n": cnt,
            "conf": round(min(1.0, ws / (ws + 0.8)), 3),
        }

    payload = {"ok": True, "peers": len(neighbors), "preds": preds}
    with _CF_LOCK:
        if len(_CF_CACHE) > 200:
            _CF_CACHE.clear()
        _CF_CACHE[uid] = (now, payload)
    return jsonify(payload)


@app.route("/api/comments")
def public_comments():
    """한 작품에 달린 다른 사람들의 코멘트.
       로그인하지 않아도 읽을 수 있게 문지기를 붙이지 않습니다."""
    try:
        tmdb_id = int(request.args.get("tmdb_id", ""))
    except ValueError:
        return jsonify({"error": "tmdb_id 가 필요합니다"}), 400

    me = session.get("user_id")

    with _db_conn() as conn:
        with conn.cursor() as cur:
            # 닉네임을 정하지 않은 사람의 글은 보여주지 않습니다.
            # 커뮤니티에 이름 없는 글이 섞이면 누가 썼는지 알 수 없습니다.
            cur.execute(
                "SELECT u.nickname, r.score, r.comment, r.spoiler, r.watched_at, "
                "       (r.user_id = %s) AS mine, r.user_id "
                "FROM records r JOIN users u ON u.id = r.user_id "
                "WHERE r.tmdb_id = %s "
                "  AND r.comment IS NOT NULL AND btrim(r.comment) <> '' "
                "  AND u.nickname IS NOT NULL "
                "ORDER BY r.updated_at DESC LIMIT 50",
                (me, tmdb_id),
            )
            rows = cur.fetchall()

    return jsonify([
        {
            "who": r[0],
            "score": float(r[1]) if r[1] is not None else None,
            "text": r[2],
            "spoiler": bool(r[3]),
            "at": r[4].isoformat() if r[4] else None,
            "mine": bool(r[5]),
            "user_id": int(r[6]) if r[6] is not None else 0,
        }
        for r in rows
    ])



# ══════════ 컬렉션 표지 저장소 ══════════
# 표지를 브라우저마다 TMDB 에서 편마다 찾으면 느리고, 브라우저를 비우면 처음부터입니다.
# 한 번 찾은 결과를 서버에 모아 두면 누가 열어도 요청 한 번으로 전부 받습니다.
# 읽기는 누구나, 올리기는 로그인한 사람만 됩니다.

import hashlib
import json

# TMDB 이미지 경로만 받습니다: "/abc123.jpg". 다른 모양은 모두 버립니다.
POSTER_PATH_OK = re.compile(r"^/[A-Za-z0-9_-]{5,80}\.(jpg|jpeg|png|webp)$")
_posters_ready = False


def _ensure_posters_table():
    """표가 없으면 한 번만 만듭니다. migrate5.py 를 안 돌려도 동작하게 하려는 것입니다."""
    global _posters_ready
    if _posters_ready:
        return
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS collection_posters ("
                "  key TEXT PRIMARY KEY, tmdb_id INTEGER, "
                "  poster_path TEXT NOT NULL, year INTEGER, "
                "  updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
        conn.commit()
    _posters_ready = True


_COL_HTTP_LOCK = _threading.Lock()
_COL_HTTP_CACHE = {"ts": 0.0, "etag": "", "raw": b"", "gz": b""}


def _invalidate_col_posters_cache():
    global _COL_POSTERS_MEM
    with _COL_HTTP_LOCK:
        _COL_HTTP_CACHE["ts"] = 0.0
    with _COL_POSTERS_LOCK:
        _COL_POSTERS_MEM = (0.0, {})


def _get_col_posters_http_bundle():
    now = _time.monotonic()
    with _COL_HTTP_LOCK:
        if _COL_HTTP_CACHE["raw"] and (now - _COL_HTTP_CACHE["ts"] < 600.0):
            return _COL_HTTP_CACHE["etag"], _COL_HTTP_CACHE["raw"], _COL_HTTP_CACHE["gz"]
    _ensure_posters_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT key, tmdb_id, poster_path, year FROM collection_posters")
            rows = cur.fetchall()
    data = {r[0]: [r[1], r[2], r[3]] for r in rows}
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")
    etag = '"' + hashlib.md5(raw).hexdigest()[:16] + '"'
    gz = _gzip.compress(raw, compresslevel=3)
    with _COL_HTTP_LOCK:
        _COL_HTTP_CACHE.update({"ts": _time.monotonic(), "etag": etag, "raw": raw, "gz": gz})
    return etag, raw, gz


@app.route("/api/collection-posters", methods=["GET"])
def get_collection_posters():
    """모아 둔 표지 전부를 RAM+Gzip 캐시에서 0.5ms 반환 (+ ETag 304)."""
    etag, raw, gz = _get_col_posters_http_bundle()
    headers = {"ETag": etag, "Cache-Control": "public, max-age=180", "Vary": "Accept-Encoding"}
    if request.headers.get("If-None-Match") == etag:
        return Response(status=304, headers=headers)
    ae = (request.headers.get("Accept-Encoding") or "").lower()
    if "gzip" in ae:
        headers["Content-Encoding"] = "gzip"
        headers["Content-Length"] = str(len(gz))
        return Response(gz, mimetype="application/json", headers=headers)
    headers["Content-Length"] = str(len(raw))
    return Response(raw, mimetype="application/json", headers=headers)


@app.route("/api/collection-posters/resolve", methods=["POST"])
def resolve_collection_posters_batch():
    """컬렉션 화면에 현재 보이는 미캐시 작품(최대 24편)만 서버 24병렬로 1회 일괄 해결 + DB 영구 저장!
       처음 들어오는 비로그인 모바일 방문자도 폰에서 TMDB 검색을 수백 번 쏘지 않습니다."""
    body = request.get_json(silent=True) or {}
    items = body.get("items")
    if not isinstance(items, list) or not items:
        return jsonify({"ok": True, "resolved": {}})
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"ok": False, "resolved": {}}), 500
    if not _CUR_DB_LOADED:
        _load_cur_resolve_db_cache()
    # item format: [col_key, year, ko, en, fixed_tid, want_lang]
    req = [x for x in items[:24] if isinstance(x, list) and len(x) >= 3]
    if not req:
        return jsonify({"ok": True, "resolved": {}})
    futs = []
    for x in req:
        ck = str(x[0] or "").strip()
        if not ck or len(ck) > 200:
            continue
        entry = [x[1] or 0, x[2] or "", x[3] if len(x) > 3 else "", x[4] if len(x) > 4 else 0, x[5] if len(x) > 5 else "", 0]
        futs.append((ck, _CUR_RESOLVE_POOL.submit(_cur_resolve_one, entry, key)))
    resolved = {}
    db_rows = []
    deadline = _time.monotonic() + 6.5
    for ck, f in futs:
        rem = max(0.05, deadline - _time.monotonic())
        try:
            norm = f.result(timeout=rem)
        except Exception:
            norm = None
        if norm and norm.get("id") and norm.get("poster_path"):
            p = str(norm["poster_path"])
            if POSTER_PATH_OK.match(p):
                rd = str(norm.get("release_date") or "")[:4]
                yr_i = int(rd) if rd.isdigit() and 1880 <= int(rd) <= 2100 else None
                resolved[ck] = [int(norm["id"]), p, yr_i]
                db_rows.append((ck, int(norm["id"]), p, yr_i))
    if db_rows:
        def _save_col_bg(rows_arg=db_rows):
            try:
                _ensure_posters_table()
                with _db_conn() as conn:
                    with conn.cursor() as cur:
                        cur.executemany(
                            "INSERT INTO collection_posters (key, tmdb_id, poster_path, year) "
                            "VALUES (%s, %s, %s, %s) ON CONFLICT (key) DO NOTHING",
                            rows_arg,
                        )
                    conn.commit()
                _invalidate_col_posters_cache()
            except Exception:
                pass
        _CUR_DB_POOL.submit(_save_col_bg)
    return jsonify({"ok": True, "resolved": resolved})


@app.route("/api/collection-posters", methods=["POST"])
@login_required
def save_collection_posters(uid):
    """{"items": [[key, tmdb_id, "/경로.jpg", year], ...], "replace": false}
       replace=false 면 이미 있는 것은 건드리지 않습니다(먼저 들어온 것이 기준).
       '저장된 표지 정보 비우기' 로 다시 찾은 경우에만 replace=true 로 덮어씁니다."""
    body = request.get_json(silent=True) or {}
    items = body.get("items")
    if not isinstance(items, list):
        return jsonify({"error": "items 배열이 필요합니다"}), 400
    replace = bool(body.get("replace"))

    rows = []
    for it in items[:300]:
        if not isinstance(it, (list, tuple)) or len(it) < 3:
            continue
        k, tid, path = it[0], it[1], it[2]
        year = it[3] if len(it) > 3 else None
        if not isinstance(k, str) or not (1 <= len(k) <= 200):
            continue
        if not isinstance(path, str) or not POSTER_PATH_OK.match(path):
            continue
        try:
            tid = int(tid) if tid else None
        except (TypeError, ValueError):
            tid = None
        try:
            year = int(year) if year else None
            if year is not None and not (1880 <= year <= 2100):
                year = None
        except (TypeError, ValueError):
            year = None
        rows.append((k, tid, path, year))

    if rows:
        _ensure_posters_table()
        sql = (
            "INSERT INTO collection_posters (key, tmdb_id, poster_path, year) "
            "VALUES (%s, %s, %s, %s) "
            + ("ON CONFLICT (key) DO UPDATE SET tmdb_id = EXCLUDED.tmdb_id, "
               "poster_path = EXCLUDED.poster_path, year = EXCLUDED.year, "
               "updated_at = now()"
               if replace else "ON CONFLICT (key) DO NOTHING"))
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.executemany(sql, rows)
            conn.commit()

        _invalidate_col_posters_cache()
    return jsonify({"ok": True, "received": len(rows)})


# ══════════ 자유게시판 (글 · 사진 첨부 · 좋아요 · 댓글 — 초고속 풀링 + RAM 캐시 v2) ══════════
# 글쓰기·댓글·좋아요·사진 업로드는 로그인(+닉네임)이 필요하고, 읽기는 누구나 됩니다.

import base64 as _b64
from collections import OrderedDict as _OrderedDict

TITLE_MAX = 80
BODY_MAX = 4000
COMMENT_MAX = 1000
POST_IMG_MAX_COUNT = 4
POST_IMG_MAX_BYTES = 5 * 1024 * 1024   # 최대 5MB (클라이언트에서 자동 리사이즈·압축)

_board_ready = False
_board_ready_lock = _threading.Lock()

# 목록 RAM 캐시 (공용 데이터 25초 캐시 + 변경 시 즉시 무효화 -> 목록 응답 < 2ms!)
_BOARD_LIST_CACHE = {}       # page -> (expires_at, total, size, raw_items)
_BOARD_POST_CACHE = {}       # pid -> (expires_at, base_post_dict)
_BOARD_LIST_LOCK = _threading.Lock()
_BOARD_LIST_TTL = 25.0
_BOARD_POST_TTL = 45.0

# 게시글 이미지 LRU RAM 캐시 (최대 64장 / 20MB -> 썸네일 다중 DB 커넥션 폭주 완전 제거!)
_POST_IMG_CACHE = _OrderedDict()  # img_id -> (mime, data, etag)
_POST_IMG_BYTES = 0
_POST_IMG_MAX_CACHE_BYTES = 8 * 1024 * 1024
_POST_IMG_MAX_CACHE_ITEMS = 24
_POST_IMG_LOCK = _threading.Lock()


def _board_invalidate_list():
    with _BOARD_LIST_LOCK:
        _BOARD_LIST_CACHE.clear()
        _BOARD_POST_CACHE.clear()


def _post_img_cache_get(img_id):
    with _POST_IMG_LOCK:
        hit = _POST_IMG_CACHE.get(img_id)
        if hit is not None:
            _POST_IMG_CACHE.move_to_end(img_id)
        return hit


def _post_img_cache_put(img_id, mime, data, etag):
    global _POST_IMG_BYTES
    sz = len(data)
    if sz > 3 * 1024 * 1024:
        return
    with _POST_IMG_LOCK:
        if img_id in _POST_IMG_CACHE:
            _POST_IMG_BYTES -= len(_POST_IMG_CACHE[img_id][1])
            _POST_IMG_CACHE.move_to_end(img_id)
        _POST_IMG_CACHE[img_id] = (mime, data, etag)
        _POST_IMG_BYTES += sz
        while len(_POST_IMG_CACHE) > _POST_IMG_MAX_CACHE_ITEMS or _POST_IMG_BYTES > _POST_IMG_MAX_CACHE_BYTES:
            _, old_val = _POST_IMG_CACHE.popitem(last=False)
            _POST_IMG_BYTES -= len(old_val[1])


def _post_img_cache_evict(img_ids):
    global _POST_IMG_BYTES
    with _POST_IMG_LOCK:
        for iid in img_ids:
            old = _POST_IMG_CACHE.pop(iid, None)
            if old is not None:
                _POST_IMG_BYTES -= len(old[1])


def _ensure_board_tables():
    """자유게시판(글·댓글·좋아요·사진) 표가 없으면 한 번만 자동 생성합니다."""
    global _board_ready
    if _board_ready:
        return
    with _board_ready_lock:
        if _board_ready:
            return
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS posts ("
                    "  id SERIAL PRIMARY KEY,"
                    "  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,"
                    "  title TEXT NOT NULL,"
                    "  body TEXT NOT NULL,"
                    "  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),"
                    "  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),"
                    "  deleted_at TIMESTAMPTZ)"
                )
                cur.execute(
                    "CREATE INDEX IF NOT EXISTS posts_recent "
                    "ON posts (created_at DESC) WHERE deleted_at IS NULL"
                )
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS post_comments ("
                    "  id SERIAL PRIMARY KEY,"
                    "  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,"
                    "  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,"
                    "  body TEXT NOT NULL,"
                    "  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),"
                    "  deleted_at TIMESTAMPTZ)"
                )
                cur.execute(
                    "CREATE INDEX IF NOT EXISTS post_comments_post "
                    "ON post_comments (post_id, created_at ASC) WHERE deleted_at IS NULL"
                )
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS post_likes ("
                    "  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,"
                    "  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,"
                    "  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),"
                    "  PRIMARY KEY (post_id, user_id))"
                )
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS post_images ("
                    "  id SERIAL PRIMARY KEY,"
                    "  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,"
                    "  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,"
                    "  mime TEXT NOT NULL,"
                    "  data BYTEA NOT NULL,"
                    "  created_at TIMESTAMPTZ NOT NULL DEFAULT now())"
                )
                cur.execute(
                    "CREATE INDEX IF NOT EXISTS post_images_post "
                    "ON post_images (post_id, id ASC)"
                )
            conn.commit()
        _board_ready = True


def _detect_image_mime(raw):
    """이미지 파일의 매직 바이트로 실제 형식만 허용합니다 (SVG 등 스크립트 차단)."""
    if not raw or len(raw) < 12:
        return None
    if raw[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if raw[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    return None


def _need_nick(uid, conn=None):
    """닉네임이 없으면 글·댓글을 쓸 수 없습니다."""
    if conn is not None:
        with conn.cursor() as cur:
            cur.execute("SELECT nickname FROM users WHERE id = %s", (uid,))
            r = cur.fetchone()
    else:
        with _db_conn() as c2:
            with c2.cursor() as cur:
                cur.execute("SELECT nickname FROM users WHERE id = %s", (uid,))
                r = cur.fetchone()
    return (r and r[0]) or None


@app.route("/api/posts", methods=["GET"])
def list_posts():
    """목록. 단일 CTE 쿼리 + 커넥션 풀 + RAM 캐시 + 로그인 상태 동시 반환 (/me 왕복 제거!)."""
    _ensure_board_tables()
    try:
        page = max(1, int(request.args.get("page", 1)))
    except ValueError:
        page = 1
    size = 20
    me = session.get("user_id")
    now = _time.monotonic()

    cached_base = None
    with _BOARD_LIST_LOCK:
        hit = _BOARD_LIST_CACHE.get(page)
        if hit and hit[0] > now:
            cached_base = hit

    me_info = None
    liked_set = set()

    if cached_base is not None:
        _, total, size, raw_items = cached_base
        post_ids = [it["id"] for it in raw_items]
        if me and post_ids:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT id, nickname FROM users WHERE id = %s", (me,))
                    ur = cur.fetchone()
                    if ur:
                        me_info = {"logged_in": True, "id": ur[0], "nickname": ur[1]}
                    cur.execute(
                        "SELECT post_id FROM post_likes WHERE user_id = %s AND post_id = ANY(%s)",
                        (me, post_ids),
                    )
                    liked_set = {r[0] for r in cur.fetchall()}
        elif me:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT id, nickname FROM users WHERE id = %s", (me,))
                    ur = cur.fetchone()
                    if ur:
                        me_info = {"logged_in": True, "id": ur[0], "nickname": ur[1]}
    else:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                if me:
                    cur.execute("SELECT id, nickname FROM users WHERE id = %s", (me,))
                    ur = cur.fetchone()
                    if ur:
                        me_info = {"logged_in": True, "id": ur[0], "nickname": ur[1]}

                cur.execute(
                    "WITH page_posts AS ("
                    "  SELECT p.id, p.user_id, u.nickname, p.title, left(p.body, 140) AS preview, "
                    "         p.created_at, COUNT(*) OVER() AS total_cnt "
                    "  FROM posts p JOIN users u ON u.id = p.user_id "
                    "  WHERE p.deleted_at IS NULL "
                    "  ORDER BY p.created_at DESC LIMIT %s OFFSET %s"
                    "), "
                    "lk AS (SELECT post_id, count(*) AS cnt FROM post_likes WHERE post_id IN (SELECT id FROM page_posts) GROUP BY post_id), "
                    "cm AS (SELECT post_id, count(*) AS cnt FROM post_comments WHERE deleted_at IS NULL AND post_id IN (SELECT id FROM page_posts) GROUP BY post_id), "
                    "im AS (SELECT post_id, count(*) AS cnt, min(id) AS thumb_id FROM post_images WHERE post_id IN (SELECT id FROM page_posts) GROUP BY post_id) "
                    "SELECT pp.id, pp.user_id, pp.nickname, pp.title, pp.preview, pp.created_at, pp.total_cnt, "
                    "       COALESCE(lk.cnt, 0), COALESCE(cm.cnt, 0), COALESCE(im.cnt, 0), im.thumb_id "
                    "FROM page_posts pp "
                    "LEFT JOIN lk ON lk.post_id = pp.id "
                    "LEFT JOIN cm ON cm.post_id = pp.id "
                    "LEFT JOIN im ON im.post_id = pp.id "
                    "ORDER BY pp.created_at DESC",
                    (size, (page - 1) * size),
                )
                rows = cur.fetchall()
                if rows:
                    total = int(rows[0][6] or 0)
                elif page > 1:
                    cur.execute("SELECT count(*) FROM posts WHERE deleted_at IS NULL")
                    total = int(cur.fetchone()[0] or 0)
                else:
                    total = 0

                post_ids = [r[0] for r in rows]
                if me and post_ids:
                    cur.execute(
                        "SELECT post_id FROM post_likes WHERE user_id = %s AND post_id = ANY(%s)",
                        (me, post_ids),
                    )
                    liked_set = {r[0] for r in cur.fetchall()}

            scr_map = _watch.get_screening_brief_map(post_ids, conn=conn) if post_ids else {}

        raw_items = [{
            "id": r[0],
            "uid": r[1],
            "who": r[2] or "익명",
            "title": r[3],
            "preview": r[4],
            "at": r[5].isoformat(),
            "likes": int(r[7] or 0),
            "comments": int(r[8] or 0),
            "image_count": int(r[9] or 0),
            "thumb": (f"/api/posts/images/{r[10]}" if r[10] else None),
            "screening": scr_map.get(r[0]),
        } for r in rows]

        with _BOARD_LIST_LOCK:
            if len(_BOARD_LIST_CACHE) > 20:
                _BOARD_LIST_CACHE.clear()
            _BOARD_LIST_CACHE[page] = (now + _BOARD_LIST_TTL, total, size, raw_items)

    items = [{
        "id": it["id"],
        "uid": it["uid"],
        "who": it["who"],
        "title": it["title"],
        "preview": it["preview"],
        "at": it["at"],
        "mine": bool(me and it["uid"] == me),
        "likes": it["likes"],
        "comments": it["comments"],
        "image_count": it["image_count"],
        "thumb": it["thumb"],
        "liked": (it["id"] in liked_set),
        "screening": _watch.overlay_live_screening(it["screening"]),
    } for it in raw_items]

    return jsonify({
        "total": total,
        "page": page,
        "size": size,
        "me": me_info or {"logged_in": False},
        "items": items,
    })


@app.route("/api/posts/<int:pid>", methods=["GET"])
def read_post(pid):
    """게시글 상세 조회(v367): 비로그인 시 PostgreSQL IndeterminateDatatype(%s IS NOT NULL) 크래시 수정 + 45초 RAM 캐시(~1ms)."""
    _ensure_board_tables()
    me = session.get("user_id")
    now = _time.monotonic()

    cached = None
    with _BOARD_LIST_LOCK:
        hit = _BOARD_POST_CACHE.get(pid)
        if hit and hit[0] > now:
            cached = hit[1]

    if cached is not None:
        post_uid = cached["uid"]
        liked_now = False
        if me:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT 1 FROM post_likes WHERE post_id = %s AND user_id = %s LIMIT 1",
                        (pid, me),
                    )
                    liked_now = cur.fetchone() is not None
        out = dict(cached)
        out["mine"] = bool(me and post_uid == me)
        out["liked"] = liked_now
        out["comments"] = [
            dict(c, mine=bool(me and c["uid"] == me)) for c in cached["comments"]
        ]
        return jsonify(out)

    with _db_conn() as conn:
        with conn.cursor() as cur:
            # 비로그인(me is None)일 때 NULL 파라미터를 CASE WHEN %s IS NOT NULL에 넘기지 않도록 분기!
            if me:
                cur.execute(
                    "SELECT p.id, p.user_id, u.nickname, p.title, p.body, p.created_at, "
                    "       p.updated_at, "
                    "       (SELECT count(*) FROM post_likes l WHERE l.post_id = p.id) AS likes, "
                    "       EXISTS(SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = %s) AS liked "
                    "FROM posts p JOIN users u ON u.id = p.user_id "
                    "WHERE p.id = %s AND p.deleted_at IS NULL",
                    (me, pid),
                )
            else:
                cur.execute(
                    "SELECT p.id, p.user_id, u.nickname, p.title, p.body, p.created_at, "
                    "       p.updated_at, "
                    "       (SELECT count(*) FROM post_likes l WHERE l.post_id = p.id) AS likes, "
                    "       false AS liked "
                    "FROM posts p JOIN users u ON u.id = p.user_id "
                    "WHERE p.id = %s AND p.deleted_at IS NULL",
                    (pid,),
                )
            r = cur.fetchone()
            if not r:
                return jsonify({"error": "없는 글입니다"}), 404

            post_uid = r[1]
            cur.execute(
                "SELECT id FROM post_images WHERE post_id = %s ORDER BY id ASC",
                (pid,),
            )
            images = [{"id": row[0], "url": f"/api/posts/images/{row[0]}"} for row in cur.fetchall()]

            cur.execute(
                "SELECT c.id, c.user_id, u.nickname, c.body, c.created_at "
                "FROM post_comments c JOIN users u ON u.id = c.user_id "
                "WHERE c.post_id = %s AND c.deleted_at IS NULL "
                "ORDER BY c.created_at ASC, c.id ASC",
                (pid,),
            )
            base_comments = [{
                "id": c[0],
                "uid": c[1],
                "who": c[2] or "익명",
                "body": c[3],
                "at": c[4].isoformat(),
                "mine": False,
                "is_author": (c[1] == post_uid),
            } for c in cur.fetchall()]

        scr = _watch.get_screening_for_post(pid, conn=conn)

    base_obj = {
        "id": r[0],
        "uid": post_uid,
        "who": r[2] or "익명",
        "title": r[3],
        "body": r[4],
        "at": r[5].isoformat(),
        "edited": (r[6].isoformat() if r[6] else None),
        "mine": False,
        "likes": int(r[7] or 0),
        "liked": False,
        "images": images,
        "comments": base_comments,
        "screening": scr,
    }
    with _BOARD_LIST_LOCK:
        if len(_BOARD_POST_CACHE) >= 80:
            _BOARD_POST_CACHE.clear()
        _BOARD_POST_CACHE[pid] = (now + _BOARD_POST_TTL, base_obj)

    out = dict(base_obj)
    out["mine"] = bool(me and post_uid == me)
    out["liked"] = bool(r[8])
    out["comments"] = [dict(c, mine=bool(me and c["uid"] == me)) for c in base_comments]
    return jsonify(out)


def _parse_image_ids(raw_ids):
    if not isinstance(raw_ids, list):
        return []
    out, seen = [], set()
    for x in raw_ids:
        try:
            n = int(x)
        except (TypeError, ValueError):
            continue
        if n > 0 and n not in seen:
            seen.add(n)
            out.append(n)
            if len(out) >= POST_IMG_MAX_COUNT:
                break
    return out


def _read_post_body():
    """제목·본문·첨부 사진 ID·상영회 예약 정보를 검사해 돌려줍니다."""
    b = request.get_json(silent=True) or {}
    title = str(b.get("title", "")).strip()
    body = str(b.get("body", "")).strip()
    has_img_field = "image_ids" in b
    image_ids = _parse_image_ids(b.get("image_ids")) if has_img_field else None
    screening = b.get("screening") if "screening" in b else None
    has_scr = isinstance(screening, dict) and bool(screening.get("enabled"))
    if not title:
        return None, (jsonify({"error": "제목을 적어주세요"}), 400)
    if not body and not (image_ids and len(image_ids) > 0) and not has_scr:
        return None, (jsonify({"error": "내용이나 사진(또는 상영회 예약)을 넣어주세요"}), 400)
    return (title[:TITLE_MAX], body[:BODY_MAX], image_ids, screening), None


@app.route("/api/posts/images", methods=["POST"])
@login_required
def upload_post_image(uid):
    """자유게시판 사진 1장을 DB에 저장하고 URL을 반환합니다."""
    _ensure_board_tables()

    raw = None
    if "file" in request.files:
        f = request.files["file"]
        raw = f.read(POST_IMG_MAX_BYTES + 1)
    else:
        b = request.get_json(silent=True) or {}
        du = str(b.get("data_url", "")).strip()
        if du.startswith("data:") and "," in du:
            try:
                raw = _b64.b64decode(du.split(",", 1)[1], validate=True)
            except Exception:
                raw = None

    if not raw:
        return jsonify({"error": "사진 파일이 비어 있습니다"}), 400
    if len(raw) > POST_IMG_MAX_BYTES:
        return jsonify({"error": "사진은 한 장당 최대 5MB까지 올릴 수 있어요"}), 400

    mime = _detect_image_mime(raw)
    if not mime:
        return jsonify({"error": "JPG · PNG · WebP · GIF 이미지만 올릴 수 있어요"}), 400

    with _db_conn() as conn:
        if not _need_nick(uid, conn=conn):
            return jsonify({"error": "닉네임을 먼저 정해주세요"}), 400
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM post_images "
                "WHERE post_id IS NULL AND created_at < now() - interval '24 hours'"
            )
            cur.execute(
                "INSERT INTO post_images (post_id, user_id, mime, data) "
                "VALUES (NULL, %s, %s, %s) RETURNING id",
                (uid, mime, raw),
            )
            img_id = cur.fetchone()[0]
        conn.commit()
    etag = f'"pimg-{img_id}-{len(raw)}"'
    _post_img_cache_put(img_id, mime, raw, etag)
    return jsonify({"ok": True, "id": img_id, "url": f"/api/posts/images/{img_id}"})


@app.route("/api/posts/images/<int:img_id>", methods=["GET"])
def serve_post_image(img_id):
    _ensure_board_tables()
    cached = _post_img_cache_get(img_id)
    if cached is not None:
        mime, data, etag = cached
    else:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT mime, data FROM post_images WHERE id = %s",
                    (img_id,),
                )
                r = cur.fetchone()
        if not r:
            return Response("not found", status=404)
        mime, data = r[0], bytes(r[1])
        etag = f'"pimg-{img_id}-{len(data)}"'
        _post_img_cache_put(img_id, mime, data, etag)

    headers = {
        "Cache-Control": "public, max-age=31536000, immutable",
        "ETag": etag,
        "X-Content-Type-Options": "nosniff",
    }
    if request.headers.get("If-None-Match") == etag:
        return Response(status=304, headers=headers)
    return Response(data, mimetype=mime, headers=headers)


@app.route("/api/posts", methods=["POST"])
@login_required
def write_post(uid):
    _ensure_board_tables()
    got, err = _read_post_body()
    if err:
        return err
    title, body, image_ids, screening = got

    scr_on = isinstance(screening, dict) and bool(screening.get("enabled"))
    if scr_on and not str(screening.get("start_at") or "").strip():
        return jsonify({"error": "상영 시작 시각을 선택해주세요"}), 400

    with _db_conn() as conn:
        if not _need_nick(uid, conn=conn):
            return jsonify({"error": "닉네임을 먼저 정해주세요"}), 400
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO posts (user_id, title, body) "
                "VALUES (%s, %s, %s) RETURNING id",
                (uid, title, body),
            )
            pid = cur.fetchone()[0]
            if image_ids:
                cur.execute(
                    "UPDATE post_images SET post_id = %s "
                    "WHERE id = ANY(%s) AND user_id = %s AND post_id IS NULL",
                    (pid, image_ids, uid),
                )
        conn.commit()

    scr_out = None
    if scr_on:
        try:
            scr_out = _watch.create_or_update_screening(
                title=screening.get("title") or title,
                start_at_iso=screening.get("start_at"),
                theme=screening.get("theme") or "classic",
                control=screening.get("control") or "host",
                max_people=screening.get("max") or 30,
                media_url=screening.get("media_url") or "",
                lp_url=screening.get("lp_url") or "",
                lp_title=screening.get("lp_title") or "",
                post_id=pid,
                host_user_id=uid,
                ip=request.remote_addr or "",
            )
        except ValueError as ve:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM posts WHERE id = %s AND user_id = %s", (pid, uid))
                conn.commit()
            _board_invalidate_list()
            return jsonify({"error": str(ve)}), 400
    _board_invalidate_list()
    return jsonify({"ok": True, "id": pid, "screening": scr_out})


@app.route("/api/posts/<int:pid>", methods=["PUT"])
@login_required
def edit_post(uid, pid):
    _ensure_board_tables()
    got, err = _read_post_body()
    if err:
        return err
    title, body, image_ids, screening = got

    removed_imgs = []
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE posts SET title = %s, body = %s, updated_at = now() "
                "WHERE id = %s AND user_id = %s AND deleted_at IS NULL",
                (title, body, pid, uid),
            )
            n = cur.rowcount
            if n and image_ids is not None:
                if image_ids:
                    cur.execute(
                        "DELETE FROM post_images WHERE post_id = %s AND NOT (id = ANY(%s)) RETURNING id",
                        (pid, image_ids),
                    )
                    removed_imgs = [r[0] for r in cur.fetchall()]
                    cur.execute(
                        "UPDATE post_images SET post_id = %s "
                        "WHERE id = ANY(%s) AND user_id = %s AND (post_id IS NULL OR post_id = %s)",
                        (pid, image_ids, uid, pid),
                    )
                else:
                    cur.execute("DELETE FROM post_images WHERE post_id = %s RETURNING id", (pid,))
                    removed_imgs = [r[0] for r in cur.fetchall()]
        conn.commit()
    if removed_imgs:
        _post_img_cache_evict(removed_imgs)
    if not n:
        return jsonify({"error": "내 글이 아니거나 없는 글입니다"}), 403

    scr_out = None
    if isinstance(screening, dict):
        if screening.get("enabled"):
            prev_scr = _watch.get_screening_for_post(pid)
            try:
                scr_out = _watch.create_or_update_screening(
                    title=screening.get("title") or title,
                    start_at_iso=screening.get("start_at"),
                    theme=screening.get("theme") or "classic",
                    control=screening.get("control") or "host",
                    max_people=screening.get("max") or 30,
                    media_url=screening.get("media_url") or "",
                    lp_url=screening.get("lp_url") or "",
                    lp_title=screening.get("lp_title") or "",
                    post_id=pid,
                    host_user_id=uid,
                    existing_code=(prev_scr["code"] if prev_scr else None),
                    ip=request.remote_addr or "",
                )
            except ValueError as ve:
                _board_invalidate_list()
                return jsonify({"error": str(ve)}), 400
        else:
            _watch.delete_screening_by_post(pid)
    _board_invalidate_list()
    return jsonify({"ok": True, "screening": scr_out})


@app.route("/api/posts/<int:pid>", methods=["DELETE"])
@login_required
def remove_post(uid, pid):
    _ensure_board_tables()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE posts SET deleted_at = now() "
                "WHERE id = %s AND user_id = %s AND deleted_at IS NULL",
                (pid, uid),
            )
            n = cur.rowcount
        conn.commit()
    if not n:
        return jsonify({"error": "내 글이 아니거나 없는 글입니다"}), 403
    _watch.delete_screening_by_post(pid)
    _board_invalidate_list()
    return jsonify({"ok": True})


@app.route("/api/posts/<int:pid>/like", methods=["POST"])
@login_required
def toggle_post_like(uid, pid):
    _ensure_board_tables()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM posts WHERE id = %s AND deleted_at IS NULL",
                (pid,),
            )
            if not cur.fetchone():
                return jsonify({"error": "없는 글입니다"}), 404

            cur.execute(
                "DELETE FROM post_likes WHERE post_id = %s AND user_id = %s RETURNING 1",
                (pid, uid),
            )
            if cur.fetchone():
                liked = False
            else:
                cur.execute(
                    "INSERT INTO post_likes (post_id, user_id) VALUES (%s, %s) "
                    "ON CONFLICT (post_id, user_id) DO NOTHING",
                    (pid, uid),
                )
                liked = True

            cur.execute("SELECT count(*) FROM post_likes WHERE post_id = %s", (pid,))
            likes = int(cur.fetchone()[0] or 0)
        conn.commit()
    _board_invalidate_list()
    return jsonify({"ok": True, "liked": liked, "likes": likes})


@app.route("/api/posts/<int:pid>/comments", methods=["POST"])
@login_required
def add_post_comment(uid, pid):
    _ensure_board_tables()
    b = request.get_json(silent=True) or {}
    body = str(b.get("body", "")).strip()
    if not body:
        return jsonify({"error": "댓글 내용을 적어주세요"}), 400
    body = body[:COMMENT_MAX]

    with _db_conn() as conn:
        nick = _need_nick(uid, conn=conn)
        if not nick:
            return jsonify({"error": "닉네임을 먼저 정해주세요"}), 400
        with conn.cursor() as cur:
            cur.execute(
                "SELECT user_id FROM posts WHERE id = %s AND deleted_at IS NULL",
                (pid,),
            )
            pr = cur.fetchone()
            if not pr:
                return jsonify({"error": "없는 글입니다"}), 404
            post_uid = pr[0]

            cur.execute(
                "INSERT INTO post_comments (post_id, user_id, body) "
                "VALUES (%s, %s, %s) RETURNING id, created_at",
                (pid, uid, body),
            )
            cid, created_at = cur.fetchone()
        conn.commit()

    _board_invalidate_list()
    return jsonify({
        "ok": True,
        "comment": {
            "id": cid,
            "who": nick,
            "body": body,
            "at": created_at.isoformat(),
            "mine": True,
            "is_author": (uid == post_uid),
        },
    })


@app.route("/api/posts/<int:pid>/comments/<int:cid>", methods=["DELETE"])
@login_required
def remove_post_comment(uid, pid, cid):
    _ensure_board_tables()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE post_comments SET deleted_at = now() "
                "WHERE id = %s AND post_id = %s AND user_id = %s AND deleted_at IS NULL",
                (cid, pid, uid),
            )
            n = cur.rowcount
        conn.commit()
    if not n:
        return jsonify({"error": "내 댓글이 아니거나 없는 댓글입니다"}), 403
    _board_invalidate_list()
    return jsonify({"ok": True})


# ── 필모그래피 외국어 제목 한글 통일 번역 API (메모리 캐시 + 병렬 처리) ──
import concurrent.futures as _cf
import re as _re
import requests as _requests

_TR_CACHE = {}           # (tl, text) -> (expires_at, translated)
_TR_LOCK = _threading.Lock()
_TR_MAX = 1000
_TR_TTL = 7 * 86400
_TR_SESSION = _requests.Session()
_TR_HANGUL_RE = _re.compile(r"[가-힣]")
_TR_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
}


def _tr_cache_get(tl, text):
    now = _time.time()
    with _TR_LOCK:
        hit = _TR_CACHE.get((tl, text))
        if hit and hit[0] > now:
            return hit[1]
        if hit:
            _TR_CACHE.pop((tl, text), None)
    return None


def _tr_cache_set(tl, text, val):
    now = _time.time()
    with _TR_LOCK:
        if len(_TR_CACHE) >= _TR_MAX:
            # 오래된 항목 일부 정리
            for k in list(_TR_CACHE.keys())[: _TR_MAX // 4]:
                _TR_CACHE.pop(k, None)
        _TR_CACHE[(tl, text)] = (now + _TR_TTL, val)


def _translate_one_title(text, tl="ko"):
    s = (text or "").strip()
    if not s:
        return ""
    if tl == "ko" and _TR_HANGUL_RE.search(s):
        return s
    cached = _tr_cache_get(tl, s)
    if cached is not None:
        return cached
    out = None
    try:
        r = _TR_SESSION.get(
            "https://translate.googleapis.com/translate_a/single",
            params={"client": "gtx", "sl": "auto", "tl": tl, "dt": "t", "q": s},
            headers=_TR_HEADERS,
            timeout=3.5,
        )
        if r.ok:
            data = r.json()
            if isinstance(data, list) and data and isinstance(data[0], list):
                joined = "".join(
                    str(seg[0]) for seg in data[0] if isinstance(seg, list) and seg and seg[0]
                ).strip()
                if joined:
                    out = joined
    except Exception:
        out = None

    if not out:
        try:
            r2 = _TR_SESSION.get(
                "https://api.mymemory.translated.net/get",
                params={"q": s, "langpair": f"en|{tl}"},
                headers=_TR_HEADERS,
                timeout=3.5,
            )
            if r2.ok:
                j2 = r2.json()
                t2 = ((j2.get("responseData") or {}).get("translatedText") or "").strip()
                if t2 and "MYMEMORY WARNING" not in t2.upper():
                    out = t2
        except Exception:
            out = None

    final = out or s
    if out:
        _tr_cache_set(tl, s, final)
    return final


@app.route("/api/translate/titles", methods=["POST"])
def translate_titles():
    body = request.get_json(silent=True) or {}
    raw_texts = body.get("texts")
    tl = str(body.get("to") or "ko").strip()[:8] or "ko"
    if not isinstance(raw_texts, list):
        return jsonify({"ok": True, "map": {}})

    uniq = []
    seen = set()
    for item in raw_texts:
        s = str(item or "").strip()
        if not s or len(s) > 220 or s in seen:
            continue
        seen.add(s)
        uniq.append(s)
        if len(uniq) >= 80:
            break

    result = {}
    todo = []
    for s in uniq:
        if tl == "ko" and _TR_HANGUL_RE.search(s):
            result[s] = s
            continue
        hit = _tr_cache_get(tl, s)
        if hit is not None:
            result[s] = hit
        else:
            todo.append(s)

    if todo:
        workers = min(8, len(todo))
        with _cf.ThreadPoolExecutor(max_workers=workers) as ex:
            futs = {ex.submit(_translate_one_title, s, tl): s for s in todo}
            for fut in _cf.as_completed(futs):
                orig = futs[fut]
                try:
                    result[orig] = fut.result()
                except Exception:
                    result[orig] = orig

    return jsonify({"ok": True, "map": result})


@app.route("/logout")
def logout():
    session.clear()
    return _no_store_resp(redirect("/"))


# Render 무료 플랜이 15분 뒤 서버를 끄지 않도록 스스로 깨우는 스레드.
# gunicorn 으로 불러올 때도 실행되도록 __main__ 밖에 둡니다.
# (RENDER_EXTERNAL_URL 이 없는 내 컴퓨터에서는 아무 일도 하지 않습니다)
import keepalive
keepalive.start()

# v431: _boot_prewarm_home_worker로 부팅 정적 에셋 예열을 단일화해 기동 시 중복 압축 경쟁 제거




# ──────────────────────────── 시네마 DNA 연금술사 스토리 생성 API (v313) ────────────────────────────
_ALCHEMY_BRIEF_CACHE = {}  # tid -> (expires_at, brief_dict)
_ALCHEMY_BRIEF_LOCK = _threading.Lock()


def _fetch_tmdb_film_brief(tmdb_id, key):
    tid = int(tmdb_id or 0)
    if tid <= 0:
        return None
    now = _time.monotonic()
    with _ALCHEMY_BRIEF_LOCK:
        hit = _ALCHEMY_BRIEF_CACHE.get(tid)
        if hit and hit[0] > now:
            return dict(hit[1])
    try:
        d = _cur_tmdb_get(f"movie/{tid}", {"language": "ko-KR", "append_to_response": "credits,keywords,images", "include_image_language": "null,en,ko"}, key, 3.6)
        if not isinstance(d, dict) or not d.get("id"):
            return None
        crew = (d.get("credits") or {}).get("crew") or []
        cast = (d.get("credits") or {}).get("cast") or []
        director = next((c.get("name") for c in crew if c.get("job") == "Director"), "") or "감독 미상"
        dop = next((c.get("name") for c in crew if c.get("job") == "Director of Photography"), "")
        composer = next((c.get("name") for c in crew if c.get("job") in ("Original Music Composer", "Music")), "")
        genres = [g.get("name") for g in (d.get("genres") or []) if g.get("name")][:3]
        kws = [k.get("name") for k in ((d.get("keywords") or {}).get("keywords") or []) if k.get("name")][:8]
        countries = [c.get("iso_3166_1") for c in (d.get("production_countries") or []) if c.get("iso_3166_1")][:3]
        out = {
            "id": int(d["id"]),
            "ko": d.get("title") or d.get("original_title") or "",
            "en": d.get("original_title") or "",
            "year": str(d.get("release_date") or "")[:4],
            "runtime": int(d.get("runtime") or 115),
            "overview": str(d.get("overview") or "").strip(),
            "tagline": str(d.get("tagline") or "").strip(),
            "genres": genres or ["드라마"],
            "countries": countries,
            "director": director,
            "dop": dop,
            "composer": composer,
            "cast": [c.get("name") for c in cast[:4] if c.get("name")],
            "keywords": kws,
            "backdrop_path": str(d.get("backdrop_path") or ""),
            "poster_path": str(d.get("poster_path") or ""),
            "stills": [b.get("file_path") for b in ((d.get("images") or {}).get("backdrops") or []) if b.get("file_path")][:8],
        }
        with _ALCHEMY_BRIEF_LOCK:
            if len(_ALCHEMY_BRIEF_CACHE) > 600:
                _ALCHEMY_BRIEF_CACHE.clear()
            _ALCHEMY_BRIEF_CACHE[tid] = (now + 86400.0, out)
        return dict(out)
    except Exception:
        return None


def _try_gemini_alchemy(fa, fb, tone, twist, seed=0, prev_setting=""):
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    avoid_line = f"\n직전에 쓴 배경('{prev_setting}')과 겹치는 장소는 절대 쓰지 말고 완전히 새로운 공간·직업·사건을 창작해라." if prev_setting else ""
    src_a = f"{fa['ko']} ({fa['year']}) / 감독: {fa['director']} / 장르: {', '.join(fa['genres'])} / 키워드: {', '.join(fa.get('keywords') or [])}" if fa.get("id") else "사용자 자유 단어 기반 오리지널 축"
    src_b = f"{fb['ko']} ({fb['year']}) / 감독: {fb['director']} / 장르: {', '.join(fb['genres'])} / 키워드: {', '.join(fb.get('keywords') or [])}" if fb.get("id") else "사용자 자유 단어 기반 미장센 축"
    prompt = (
        "너는 베를린/칸 영화제 수석 프로그래머이자 오리지널 시나리오 작가다. "
        "사용자가 던진 어떤 단어·개념·두 영화의 DNA든 고정 프리셋이나 뻔한 클리셰 없이 완전히 새로운 오리지널 영화 기획안으로 연성해 JSON으로 출력해라.\n"
        "중요 규칙:\n"
        "1. 기존 영화 주인공이 만나는 팬픽 크로스오버를 절대 쓰지 마라.\n"
        "2. 사용자가 자유 단어/설정을 입력했다면 그 모든 핵심 단어와 정서를 제목·공간·사건·소품·연출 문법에 유기적으로 녹여내라.\n"
        "3. 매번 완전히 다른 장소·직업·소품·사건 구조를 창작해라." + avoid_line + "\n\n"
        f"[DNA 원천 A] {src_a}\n"
        f"[DNA 원천 B] {src_b}\n"
        f"요청 장르 톤: {tone} / 변주 시드: {seed}\n사용자 자유 단어 · 핵심 개념: {twist or '완전 자유 창작'}\n\n"
        '반드시 다음 키를 가진 순수 JSON 객체만 출력:\n'
        '{"title":"한국어 오리지널 제목","en_title":"ENGLISH TITLE","setting":"구체적 주요 배경 1구절","logline":"한 문장 오리지널 로그라인",'
        '"act1":"1막 발단 (2~3문장)","act2":"2막 전개 (2~3문장)","act3":"3막 결말 (2~3문장)",'
        '"opening_scene":"오프닝 씬 묘사 (INT./EXT. 형식 2~3문장)","visual_note":"촬영·화면비·조명 문법 1문장","sound_note":"음악·사운드 디자인 컨셉 1문장"}'
    )
    for model in ("gemini-2.5-flash", "gemini-2.0-flash"):
        try:
            r = _requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}",
                json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.96, "responseMimeType": "application/json"}},
                timeout=9.0,
            )
            if not r.ok:
                continue
            txt = r.json()["candidates"][0]["content"]["parts"][0]["text"]
            m = re.search(r"\{[\s\S]*\}", txt)
            if not m:
                continue
            obj = json.loads(m.group(0))
            if obj.get("title") and obj.get("act1") and obj.get("act2"):
                return obj
        except Exception:
            continue
    return None


# ── 무한 조합 절차적 시네마 DNA 합성 축 (9개 독립 축 -> 수억 가지 비중복 조합 · v346) ──
_ALC_ATMOS = [
    "해무가 창문까지 차오르는 새벽", "장대비가 셔터를 두드리는 자정", "폭설로 국도가 끊긴 겨울 오후",
    "매미 소리만 공명하는 장마 직전", "오후 네 시의 기울어진 역광 아래", "형광등 하나만 깜박이는 정전 직후",
    "첫서리가 내린 인적 없는 새벽", "강풍 주의보가 내려진 비수기 저녁", "황사 먼지가 유리창에 쌓이는 낮",
    "네온 불빛이 젖은 아스팔트에 번지는 밤", "조수간만의 차가 가장 큰 만조 직전", "태풍의 눈이 지나가는 기묘한 정적 속",
    "안개비와 석탄 냄새가 뒤섞인 새벽", "유리 천장으로 흰 구름이 천천히 흐르는 오후", "한겨울 난방이 끊긴 회색빛 아침",
    "해 질 녘 붉은 수평선이 길게 눕는 시각", "밤새 내린 눈이 모든 발자국을 지운 아침", "습도 95%의 무더운 열대야",
    "간헐적 지진 경보가 울린 직후의 정적", "새벽 첫차가 들어오기 직전의 푸른 어스름",
]
_ALC_SPACES = [
    "폐관을 앞둔 단관 극장 영사실", "재개발이 멈춘 14층 주상복합 지하 상가", "외딴 항구 도시의 낡은 세관 검역 창고",
    "바다 절벽 끝에 지어진 기상 관측소", "활판 인쇄기가 남아 있는 2층 골목 공방", "국경선을 넘는 야간 침대열차 6호차",
    "유리 지붕이 깨진 옛 식물원 온실", "40년 된 복도식 아파트의 멈춘 승강기", "지하 3층의 국가 필름 냉동 보존고",
    "비수기 산간 케이블카 상부 승강장", "폐교된 해안 마을 분교의 목조 복도", "새벽 4시에만 여는 진공관 라디오 수리점",
    "리모델링이 중단된 지방 오페라 극장 지하 무대", "심야 경매가 끝난 수산물 냉동 부두", "외곽 터널의 무인 CCTV 관제실",
    "하루 두 번만 배가 닿는 섬마을 연락선 대합실", "철거 직전 방직공장 기숙사 마당", "해수면 아래로 이어지는 해저 케이블 정비소",
    "고산 지대 태양광 반사 거울 플랜트", "산골 저수지의 낡은 수문 관리 초소", "구도심 시계 수리 골목 끝 2층 전당포",
    "대학 구관의 폐쇄된 음향 실험실", "안개 낀 트램 종점의 중고 LP 아카이브", "폐원한 산간 요양원의 지하 보일러실",
    "물류 자동화 부두의 무인 크레인 관제탑", "24시간 무인 세탁소 위층의 암실 사진관", "낡은 공중목욕탕의 새벽 보일러실",
    "사막 한가운데 전파 망원경 수신 기지",
]
_ALC_ROLES = [
    "35mm 필름 영사기사", "야간 지반 측량기사", "무대 음향 채집가", "고서 복원 제본가",
    "보험 손해사정사", "암실 흑백 인화 기사", "동시통역사", "항만 검역관",
    "건축 기록 사진가", "진공관 오디오 수리공", "수문 점검원", "심야 선로 유지보수 기사",
    "기상 관측원", "퇴직을 앞둔 강력계 형사", "독립 출판 교정 편집자", "저온 보관실 아키비스트",
    "원격 드론 조종사", "야간 프런트 지배인", "빈집 유품 정리사", "전직 금고 기술자",
    "폐교 마지막 음악 교사", "지방지 탐사 기자", "해저 케이블 잠수 기술자", "계약직 미술관 복원가",
    "심야 번역가", "철도 매점 승무원", "연락선 매표소 직원", "꿈 파형 편집 기사",
]
_ALC_ARTIFACTS = [
    "주인 없는 35mm 미현상 롤필름", "수신인 불명의 젖은 등기 우편물", "0.4초씩 스스로 덮어쓰기 되는 감시 테이프",
    "도면에는 존재하지 않는 밀폐된 복도 열쇠", "반품된 재즈 음반 속 연필 메모", "발신 번호 없이 출력된 20년 전 팩스 조서",
    "이미 철거된 층에서 매일 호출되는 승강기 로그", "카세트 플레이어 안에 남아 있던 7분짜리 육성",
    "일지 여백에 빼곡히 적힌 날짜 미상의 좌표", "현상액 속에서 드러난 두 번째 그림자",
    "사물함 깊숙이 봉인된 오래된 영화 티켓 묶음", "멈춘 회중시계 뒷면의 낡은 전당포 번호",
    "룸톤 녹음 파형 속에서 검출된 규칙적 호흡음", "승객 명부보다 한 명 더 많은 하차 무게 기록",
    "벽지를 뜯자 드러난 수백 번 덧그려진 창문 스케치", "1974년 열람 대장에 자신의 필체로 적힌 경고문",
    "만조 때마다 수문 철창에 걸려 올라오는 금속 함", "삭제 승인된 타인의 유년기 영상 속 익숙한 얼굴",
    "책갈피 대신 꽂혀 있던 미발송 흑백 여권 사진", "전원을 차단했는데도 돌아가는 영사기 릴",
]
_ALC_TWISTS = [
    "추적하던 사건의 최초 기록자가 사실 오래전의 자기 자신이었다는 사실",
    "침묵을 지키던 목격자가 말 대신 소리와 물건의 배치로 진실을 전달하고 있었다는 깨달음",
    "안전하다고 믿었던 내부 공간이 바깥보다 더 치밀하게 감시되고 있었다는 역전",
    "사라진 인물이 떠난 것이 아니라 같은 공간의 다른 시간대에 머물고 있었다는 단서",
    "모든 알리바이가 완벽하게 맞아떨어지는 순간 단 하나의 미세한 오차가 전체를 무너뜨리는 구조",
    "서로를 의심하던 두 사람이 사실 같은 거짓말의 피해자였음이 드러나는 순간",
    "사건을 은폐하려 남긴 흔적이 역설적으로 가장 투명한 고백이 되어 돌아오는 결말",
    "기억을 복원할수록 진실에 가까워지는 것이 아니라 자신이 감추고 싶었던 선택과 마주하게 되는 구조",
]
_ALC_CAMERA = [
    "4:3 아카데미 비율의 고대비 흑백 고정 롱테이크",
    "2.39:1 아나모픽 와이드 렌즈와 깊은 그림자 로우키",
    "35mm 필름 입자와 창문 프레이밍(Frame-within-a-frame) 구도",
    "인물의 뒷모습을 천천히 따라가는 절제된 트래킹 숏",
    "수직 하프프레임 대비와 과감한 여백(Negative Space) 배치",
    "자연광의 시간 변화를 끊지 않고 담아내는 1.66:1 정적 숏",
    "거울·유리·수면 반사를 활용한 이중 시점 미장센",
    "네온 색온도와 텅스텐 조명이 충돌하는 핸드헬드 스텝프린팅",
]
_ALC_SOUND = [
    "대사를 극도로 덜어낸 정적 룸톤과 공간의 물리적 마찰음",
    "긴 침묵 끝에 예고 없이 치고 들어오는 날카로운 현악 스타카토",
    "단선율 첼로·피아노 테마와 빗소리·발소리 앰비언스의 얇은 중첩",
    "저주파 아날로그 신스 드론과 공간 잔향(Reverb)의 느린 호흡",
    "라디오 노이즈·테이프 히스(Hiss)·기계 초침이 만드는 리듬적 긴장",
    "장면의 온도와 정반대로 배치된 고전 실내악의 아이러니한 대비",
]
_ALC_TITLE_ADJ = [
    "젖은", "닫힌", "느린", "사라진", "어긋난", "침묵하는", "마지막", "투명한",
    "미발송", "오래된", "고립된", "번지는", "되감기 없는", "지워진", "낮은", "차가운",
    "이름 없는", "두 번째", "텅 빈", "밤의",
]
_ALC_TITLE_NOUN = [
    "좌표", "프레임", "복도", "계절", "파형", "그림자", "증인", "온도",
    "기록", "수평선", "영사실", "여백", "초침", "잔향", "거울", "호흡",
    "창문", "부두", "신호", "시간선",
]
_ALC_TITLE_EN_A = [
    "SILENT", "DAMP", "LATE", "FADED", "BROKEN", "STATIC", "UNSENT", "STILL",
    "PALE", "HOLLOW", "DRIFTING", "SECOND", "GLASS", "COLD", "QUIET", "AFTER",
]
_ALC_TITLE_EN_B = [
    "COORDINATES", "FRAME", "CORRIDOR", "MONSOON", "SIGNAL", "SHADOW", "REEL", "TIDE",
    "ARCHIVE", "ECHO", "WINDOW", "HARBOR", "SHIFT", "INTERVAL", "MIRROR", "HOUR",
]


def _extract_user_motifs(text):
    """사용자가 자유 입력한 어떤 단어/구절도 조사 정리 후 스토리 핵심 모티프 리스트로 추출."""
    s = str(text or "").strip()
    if not s:
        return []
    parts = [p.strip() for p in re.split(r"[,+/·|]+|\s{2,}", s) if p.strip()]
    if len(parts) == 1:
        toks = [w.strip() for w in re.findall(r"[가-힣A-Za-z0-9]{2,}", s)]
        stop = {"영화", "느낌", "스타일", "분위기", "배경", "같은", "있는", "없는", "하는", "정말", "진짜", "그리고"}
        parts = [re.sub(r"(?:에서|으로|에게|처럼|은|는|이|가|을|를|의|에|로|와|과|도|만)$", "", t) for t in toks if t not in stop]
        parts = [p for p in parts if len(p) >= 2]
    uniq = []
    for p in parts:
        if p and p not in uniq:
            uniq.append(p)
    return uniq[:6]


def _build_local_alchemy(fa, fb, tone, twist, seed=0, prev_setting=""):
    """고정 프리셋 0개 — 9개 독립 조합 축 + 실제 TMDB A/B 메타데이터 + 사용자 자유 단어를 실시간 직조."""
    import secrets as _sec
    g_a_list = (fa.get("genres") or ["드라마"])[:2]
    g_b_list = (fb.get("genres") or ["미스터리"])[:2]
    g_a = ", ".join(g_a_list)
    g_b = ", ".join(g_b_list)
    kw_a = [k for k in (fa.get("keywords") or []) if k][:4]
    kw_b = [k for k in (fb.get("keywords") or []) if k][:4]
    user_twist = str(twist or "").strip()
    user_motifs = _extract_user_motifs(user_twist)

    # 시드 + 암호학적 난수 엔트로피를 결합해 '다시 연성' 시 매번 수억 가지 중 완전히 새로운 조합 생성!
    entropy = _sec.randbits(32)
    h_raw = hashlib.sha256(
        f"{fa.get('id',0)}|{fb.get('id',0)}|{tone}|{user_twist}|{seed}|{entropy}".encode("utf-8")
    ).digest()

    def _pick(seq, offset):
        idx = int.from_bytes(h_raw[offset:offset + 4], "big") % len(seq)
        return seq[idx]

    atmos = _pick(_ALC_ATMOS, 0)
    space = _pick(_ALC_SPACES, 4)
    if prev_setting and space in prev_setting:
        space = _ALC_SPACES[(_ALC_SPACES.index(space) + 1 + (h_raw[2] % (len(_ALC_SPACES) - 1))) % len(_ALC_SPACES)]
    protag = _pick(_ALC_ROLES, 8)
    artifact = _pick(_ALC_ARTIFACTS, 12)
    core_twist = _pick(_ALC_TWISTS, 16)
    cam_style = _pick(_ALC_CAMERA, 20)
    snd_style = _pick(_ALC_SOUND, 24)

    # 사용자가 입력한 자유 단어가 있으면 배경·사건·제목에 직접 중심축으로 결합!
    if user_motifs:
        m0 = user_motifs[0]
        m1 = user_motifs[1] if len(user_motifs) > 1 else ""
        m2 = user_motifs[2] if len(user_motifs) > 2 else ""
        setting = f"{atmos}, '{m0}'의 흔적이 감도는 {space}" if len(user_twist) <= 18 else f"{atmos}, {user_twist}"
        inciting = f"'{m1 or m0}'와 맞물린 {artifact}"
        if m2:
            inciting += f" 그리고 '{m2}'의 단서"
        # 사용자 단어가 자연스럽게 녹아든 오리지널 제목 생성
        t_adj = _pick(_ALC_TITLE_ADJ, 1)
        t_noun = _pick(_ALC_TITLE_NOUN, 5)
        if m1:
            orig_ko = f"{m0}의 {t_noun}, 그리고 {m1}"
        else:
            orig_ko = f"{t_adj} {m0}의 {t_noun}"
        orig_en = f"{_pick(_ALC_TITLE_EN_A, 9)} {_pick(_ALC_TITLE_EN_B, 13)}"
    else:
        setting = f"{atmos}, {space}"
        inciting = artifact
        orig_ko = f"{_pick(_ALC_TITLE_ADJ, 1)} {_pick(_ALC_TITLE_NOUN, 5)}"
        orig_en = f"{_pick(_ALC_TITLE_EN_A, 9)} {_pick(_ALC_TITLE_EN_B, 13)}"

    has_real_films = bool(int(fa.get("id") or 0) > 0 and int(fb.get("id") or 0) > 0)
    if has_real_films:
        dna_tag = f"<{fa['ko']}>({g_a})의 서사 문법 × <{fb['ko']}>({g_b})의 미장센"
    elif user_motifs:
        dna_tag = f"{' × '.join(user_motifs[:3])} 자유 크로스오버"
    else:
        dna_tag = "오리지널 시네마 크로스오버"

    dop_ref = fa.get("dop") or fb.get("dop") or fa.get("director") or ""
    comp_ref = fb.get("composer") or fa.get("composer") or ""
    dir_a = fa.get("director") or "작가 A"
    dir_b = fb.get("director") or "작가 B"

    tone_desc = {
        "melo": "절제된 멜로 드라마",
        "sf": "사색적 SF 미스터리",
        "comedy": "건조한 블랙코미디",
        "noir": "고대비 심리 누아르",
        "arthouse": "정적 모더니즘 슬로우 시네마",
        "horror": "폐쇄 공간 심리 호러",
        "thriller": "치밀한 서스펜스 스릴러",
    }.get(tone, "오리지널 시네마")

    extra_motif_line = f" 특히 '{', '.join(user_motifs)}'의 정서와 이미지가 화면 전체를 관통하는 핵심 모티프로 기능한다." if user_motifs else ""

    logline = f"{dna_tag} — {setting}에서 {protag}가 '{inciting}'을(를) 마주하며 균열 속으로 걸어 들어가는 {tone_desc}."
    act1 = (
        f"무대는 {setting}. 반복되는 일상을 지키던 {protag} 앞에 '{inciting}'이(가) 불쑥 나타난다. "
        + (f"<{fa['ko']}>({dir_a})의 {g_a}식 도입처럼, 사소해 보이던 징후 하나가 공간의 균형을 서서히 무너뜨린다." if has_real_films
           else f"설명을 거부하는 이 징후는 {protag}가 외면해 왔던 일상의 틈을 날카롭게 벌려 놓는다.")
        + extra_motif_line
    )
    act2 = (
        (f"<{fb['ko']}>({dir_b})의 {g_b} 정서가 깊어지며 " if has_real_films else "이야기가 중반으로 접어들며 ")
        + f"대사보다 시선과 공간의 여백이 긴장을 견인한다. {protag}가 단서를 따라갈수록 주변 인물들의 기억과 기록이 어긋나고, "
        + f"결국 '{core_twist}'에 한 걸음씩 다가가게 된다."
    )
    act3 = (
        f"퇴로와 시간이 동시에 좁혀지는 마지막 국면. {setting} 한가운데서 {protag}는 모든 조각을 맞춰 본 뒤 "
        f"완전한 해답 대신 묵직한 침묵과 비가역적 선택을 택하며, 엔딩 크레딧 이후까지 오래 남는 잔향을 남긴다."
    )
    opening = (
        f"EXT./INT. {setting}. 고정된 프레임 속으로 {protag}가 천천히 걸어 들어온다. "
        f"카메라가 움직이지 않은 채 15초간 공간의 소리를 듣는 사이, 화면 한켠에서 '{inciting}'의 첫 흔적이 포착된다."
    )
    v_note = (f"{dop_ref}의 빛의 리듬을 참조해 " if dop_ref else "") + f"{cam_style}로 {setting}의 질감을 조형한다."
    s_note = (f"{comp_ref}의 사운드 결처럼 " if comp_ref else "") + f"{snd_style}을 전면에 배치한다."

    kw_all = [k for k in (user_motifs + kw_a + kw_b) if k]
    tags_out = kw_all[:5]

    return {
        "title": orig_ko,
        "en_title": orig_en,
        "setting": setting,
        "logline": logline,
        "act1": act1,
        "act2": act2,
        "act3": act3,
        "acts": [act1, act2, act3],
        "opening_scene": opening,
        "visual_note": v_note,
        "sound_note": s_note,
        "tags": tags_out,
        "source": "infinite_procedural_engine",
    }


# ──────────────────────────── 초고속 배치 TMDB 메타 & 포스터 후보 API (v328) ────────────────────────────
_TMDB_BRIEF_CACHE = {}   # tid -> (exp, dict)
_TMDB_BRIEF_LOCK = _threading.Lock()
_TMDB_POSTERS_CACHE = {} # tid -> (exp, list)
_TMDB_POSTERS_LOCK = _threading.Lock()



# ──────────────────────────── 영구 영화 메타데이터 캐시 (재로그인 285편 0.05초 즉시 복원 · v340) ────────────────────────────
_FILM_META_CACHE = {}   # tid(int) -> dict
_FILM_META_LOCK = _threading.Lock()
_FILM_META_DB_OK = False


def _ensure_film_meta_table():
    global _FILM_META_DB_OK
    if _FILM_META_DB_OK:
        return True
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS tmdb_film_meta ("
                    "  tmdb_id INTEGER PRIMARY KEY,"
                    "  payload JSONB NOT NULL,"
                    "  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
                    ")"
                )
            conn.commit()
        _FILM_META_DB_OK = True
        return True
    except Exception:
        return False


def _film_meta_get_many(tids):
    """RAM → PostgreSQL 순서로 최대 수백 편 영화 메타데이터를 단 1회 쿼리(~3ms)로 일괄 조회."""
    clean = []
    seen = set()
    for x in (tids or []):
        try:
            n = int(x)
            if n > 0 and n not in seen:
                seen.add(n)
                clean.append(n)
        except Exception:
            pass
    if not clean:
        return {}

    out = {}
    missing = []
    with _FILM_META_LOCK:
        for tid in clean:
            hit = _FILM_META_CACHE.get(tid)
            if hit:
                out[tid] = hit
            else:
                missing.append(tid)

    if missing and _ensure_film_meta_table():
        try:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT tmdb_id, payload FROM tmdb_film_meta WHERE tmdb_id = ANY(%s)",
                        (missing,),
                    )
                    rows = cur.fetchall()
            with _FILM_META_LOCK:
                if len(_FILM_META_CACHE) > 1000:
                    _FILM_META_CACHE.clear()
                for tid_r, pl in rows:
                    if isinstance(pl, str):
                        try:
                            pl = json.loads(pl)
                        except Exception:
                            continue
                    if isinstance(pl, dict) and pl.get("ko"):
                        tid_i = int(tid_r)
                        _FILM_META_CACHE[tid_i] = pl
                        out[tid_i] = pl
        except Exception:
            pass
    return out


def _film_meta_save_many(items_dict):
    """RAM + PostgreSQL에 영화 메타데이터 다건을 일괄 영구 저장."""
    if not items_dict:
        return
    clean_rows = []
    with _FILM_META_LOCK:
        if len(_FILM_META_CACHE) > 1000:
            _FILM_META_CACHE.clear()
        for tid_k, pl in items_dict.items():
            try:
                tid_i = int(tid_k)
            except Exception:
                continue
            if tid_i <= 0 or not isinstance(pl, dict) or not pl.get("ko"):
                continue
            _FILM_META_CACHE[tid_i] = pl
            clean_rows.append((tid_i, json.dumps(pl, ensure_ascii=False, separators=(",", ":"))))
    if not clean_rows or not _ensure_film_meta_table():
        return
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO tmdb_film_meta (tmdb_id, payload, updated_at) "
                    "VALUES (%s, %s::jsonb, NOW()) "
                    "ON CONFLICT (tmdb_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()",
                    clean_rows,
                )
            conn.commit()
    except Exception:
        pass


def _pack_library_meta_from_tmdb(d):
    if not isinstance(d, dict) or not d.get("id"):
        return None
    tid = int(d["id"])
    credits = d.get("credits") or {}
    crew_raw = credits.get("crew") or []
    cast_raw = credits.get("cast") or []
    dir_c = next((c for c in crew_raw if c.get("job") == "Director"), None)
    dir_name = (dir_c.get("name") if dir_c else "") or "미상"
    dir_id = dir_c.get("id") if dir_c else None
    cr = [["감독", dir_name, dir_id]]
    seen_names = {dir_name}
    for label, job in (
        ("각본", "Screenplay"), ("각본", "Writer"),
        ("촬영", "Director of Photography"),
        ("음악", "Original Music Composer"), ("편집", "Editor"),
    ):
        p = next((c for c in crew_raw if c.get("job") == job), None)
        if p and p.get("name") and p["name"] not in seen_names:
            seen_names.add(p["name"])
            cr.append([label, p["name"], p.get("id")])
    yr_s = str(d.get("release_date") or "")[:4]
    return {
        "tmdbId": tid,
        "ko": str(d.get("title") or d.get("original_title") or ""),
        "en": str(d.get("original_title") or d.get("title") or ""),
        "year": int(yr_s) if yr_s.isdigit() else 0,
        "runtime": int(d.get("runtime") or 0),
        "poster_path": str(d.get("poster_path") or ""),
        "dir": dir_name,
        "dirId": dir_id,
        "genres": [str(g.get("name") or "") for g in (d.get("genres") or []) if g.get("name")][:3],
        "imdb": round(float(d.get("vote_average") or 0), 1),
        "imdbId": str(d.get("imdb_id") or "") or None,
        "crew": cr,
        "cast": [[str(c.get("name") or ""), str(c.get("character") or ""), c.get("id")] for c in cast_raw[:6] if c.get("name")],
    }


@app.route("/api/tmdb/hydrate-library", methods=["POST"])
def api_tmdb_hydrate_library():
    """서버 기록(예: 285편)의 작품 메타데이터를 RAM → PostgreSQL → 16-병렬 TMDB 조회로 초고속 배치 복원."""
    body = request.get_json(silent=True) or {}
    raw_ids = body.get("ids") or []
    ids = []
    seen = set()
    for x in raw_ids[:70]:
        try:
            n = int(x)
            if n > 0 and n not in seen:
                seen.add(n)
                ids.append(n)
        except Exception:
            pass
    if not ids:
        return jsonify({"ok": True, "items": {}})

    found = _film_meta_get_many(ids)
    missing = [tid for tid in ids if tid not in found]

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if missing and key:
        def _fetch_one(tid):
            d = _cur_tmdb_get(f"movie/{tid}", {"language": "ko-KR", "append_to_response": "credits"}, key, 3.0)
            return _pack_library_meta_from_tmdb(d)

        newly = {}
        futs = {tid: _CUR_RESOLVE_POOL.submit(_fetch_one, tid) for tid in missing[:60]}
        for tid, fut in futs.items():
            try:
                pl = fut.result(timeout=4.0)
                if pl:
                    found[tid] = pl
                    newly[tid] = pl
            except Exception:
                pass
        if newly:
            _BG_PREWARM_POOL.submit(_film_meta_save_many, newly)

    resp = jsonify({"ok": True, "items": {str(k): v for k, v in found.items()}})
    resp.headers["Cache-Control"] = "private, max-age=300"
    return resp


@app.route("/api/tmdb/seed-meta", methods=["POST"])
def api_tmdb_seed_meta():
    """로그인 유저 브라우저에 이미 있는 서재 메타데이터를 서버 PostgreSQL 캐시에 1회 백그라운드 동기화."""
    if not session.get("user_id"):
        return jsonify({"ok": False}), 401
    body = request.get_json(silent=True) or {}
    raw_items = body.get("items") or []
    to_save = {}
    for it in raw_items[:400]:
        if not isinstance(it, dict):
            continue
        try:
            tid = int(it.get("tmdbId") or 0)
        except Exception:
            continue
        ko = str(it.get("ko") or "").strip()
        if tid <= 0 or not ko:
            continue
        pp = str(it.get("poster_path") or "").strip()
        if not pp:
            p_url = str(it.get("poster") or "")
            m_pp = re.search(r"/t/p/w\d+(/[^\s?#]+)$", p_url)
            if m_pp:
                pp = m_pp.group(1)
        to_save[tid] = {
            "tmdbId": tid,
            "ko": ko[:160],
            "en": str(it.get("en") or ko)[:160],
            "year": int(it.get("year") or 0),
            "runtime": int(it.get("runtime") or 0),
            "poster_path": pp[:120],
            "dir": str(it.get("dir") or "미상")[:80],
            "dirId": it.get("dirId") or None,
            "genres": [str(g)[:30] for g in (it.get("genres") or [])[:3]],
            "imdb": round(float(it.get("imdb") or 0), 1),
            "imdbId": str(it.get("imdbId") or "")[:20] or None,
            "crew": (it.get("crew") or [])[:6],
            "cast": (it.get("cast") or [])[:6],
        }
    if to_save:
        _BG_PREWARM_POOL.submit(_film_meta_save_many, to_save)
    return jsonify({"ok": True, "queued": len(to_save)})



# ──────────────────────────── 취침 전 딱 끝나는 영화 (Exact Bedtime Picker · v341) ────────────────────────────
_BEDTIME_DISC_CACHE = {}   # (min_rt, max_rt, genre, ott_only) -> (expires_at, [tid, ...])
_BEDTIME_DET_CACHE  = {}   # tid -> (expires_at, packed_dict)
_BEDTIME_LOCK = _threading.Lock()

_BEDTIME_KR_OTT = {
    "netflix": ("넷플릭스", "https://www.netflix.com/search?q="),
    "netflix standard with ads": ("넷플릭스", "https://www.netflix.com/search?q="),
    "watcha": ("왓챠", "https://watcha.com/search?query="),
    "wavve": ("웨이브", "https://www.wavve.com/search?searchWord="),
    "tving": ("티빙", "https://www.tving.com/search/main?keyword="),
    "disney plus": ("디즈니+", "https://www.disneyplus.com/ko-kr/search?q="),
    "coupang play": ("쿠팡플레이", "https://www.coupangplay.com/search?query="),
    "apple tv plus": ("Apple TV+", "https://tv.apple.com/kr/search?term="),
    "apple tv+": ("Apple TV+", "https://tv.apple.com/kr/search?term="),
    "apple tv": ("Apple TV", "https://tv.apple.com/kr/search?term="),
    "amazon prime video": ("프라임 비디오", "https://www.primevideo.com/search/ref=atv_nb_sr?phrase="),
    "google play movies": ("Google Play", "https://play.google.com/store/search?c=movies&q="),
    "naver store": ("시리즈온", "https://serieson.naver.com/v3/search?query="),
}


def _extract_bedtime_kr_ott(wp_obj, title):
    from urllib.parse import quote as _uquote
    kr = ((wp_obj or {}).get("results") or {}).get("KR") or {}
    fb_link = str(kr.get("link") or "")
    q = _uquote(str(title or "").strip())

    def _map(arr):
        seen = set()
        out = []
        for p in (arr or []):
            if not isinstance(p, dict):
                continue
            raw_n = str(p.get("provider_name") or "").strip()
            if not raw_n:
                continue
            info = _BEDTIME_KR_OTT.get(raw_n.lower())
            name = info[0] if info else raw_n
            if name in seen:
                continue
            seen.add(name)
            url = (info[1] + q) if (info and q) else fb_link
            lp = str(p.get("logo_path") or "")
            out.append({
                "name": name,
                "logo": ("https://image.tmdb.org/t/p/w92" + lp) if lp else "",
                "url": url,
            })
        return out

    flat = _map((kr.get("flatrate") or []) + (kr.get("free") or []) + (kr.get("ads") or []))
    rent = _map((kr.get("rent") or []) + (kr.get("buy") or []))
    return {"link": fb_link, "flatrate": flat[:6], "rent": rent[:4]}


def _fetch_bedtime_movie_detail(tid, key):
    tid_i = int(tid or 0)
    if tid_i <= 0 or not key:
        return None
    now = _time.monotonic()
    with _BEDTIME_LOCK:
        hit = _BEDTIME_DET_CACHE.get(tid_i)
        if hit and hit[0] > now:
            return dict(hit[1])
    d = _cur_tmdb_get(
        f"movie/{tid_i}",
        {"language": "ko-KR", "append_to_response": "credits,watch/providers"},
        key,
        3.0,
    )
    if not isinstance(d, dict) or not d.get("id"):
        return None
    rt = int(d.get("runtime") or 0)
    if rt < 45 or rt > 260:
        return None
    title_ko = str(d.get("title") or d.get("original_title") or "").strip()
    title_en = str(d.get("original_title") or title_ko).strip()
    crew = (d.get("credits") or {}).get("crew") or []
    dir_name = next((str(c.get("name") or "") for c in crew if c.get("job") == "Director"), "")
    genres = [str(g.get("name") or "") for g in (d.get("genres") or []) if g.get("name")][:3]
    pp = str(d.get("poster_path") or "")
    bp = str(d.get("backdrop_path") or "")
    ott = _extract_bedtime_kr_ott(d.get("watch/providers"), title_ko or title_en)
    out = {
        "tmdbId": tid_i,
        "ko": title_ko,
        "en": title_en,
        "year": str(d.get("release_date") or "")[:4],
        "runtime": rt,
        "director": dir_name,
        "genres": genres,
        "vote": round(float(d.get("vote_average") or 0), 1),
        "overview": str(d.get("overview") or "").strip()[:160],
        "poster": ("https://image.tmdb.org/t/p/w342" + pp) if pp else "",
        "backdrop": ("https://image.tmdb.org/t/p/w780" + bp) if bp else "",
        "ott": ott,
        "hasFlatrate": bool(ott["flatrate"]),
    }
    with _BEDTIME_LOCK:
        if len(_BEDTIME_DET_CACHE) >= 400:
            _BEDTIME_DET_CACHE.clear()
        _BEDTIME_DET_CACHE[tid_i] = (now + 86400.0, out)
    return dict(out)


@app.route("/api/bedtime/recommend", methods=["POST"])
def api_bedtime_recommend():
    """취침 전 딱 끝나는 영화: 희망 최대 러닝타임(max_runtime)에 딱 맞는 명작 + 한국 OTT 바로가기 고속 반환."""
    body = request.get_json(silent=True) or {}
    try:
        max_rt = max(55, min(240, int(body.get("max_runtime") or 120)))
    except Exception:
        max_rt = 120
    try:
        min_rt = max(45, min(max_rt - 5, int(body.get("min_runtime") or max(65, max_rt - 38))))
    except Exception:
        min_rt = max(65, max_rt - 38)
    genre_s = str(body.get("genre") or "").strip()
    genre_id = genre_s if re.match(r"^\d+(?:,\d+)*$", genre_s) else ""
    ott_only = bool(body.get("ott_only"))

    ex_set = set()
    for x in (body.get("exclude") or [])[:3000]:
        try:
            n = int(x)
            if n > 0:
                ex_set.add(n)
        except Exception:
            pass

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"ok": False, "items": []}), 500

    # 캐시 효율을 위해 5분 단위로 버킷화하여 다이얼 조작 시 즉시 응답!
    b_max = min(240, ((max_rt + 4) // 5) * 5)
    b_min = max(45, (min_rt // 5) * 5)
    ck = (b_min, b_max, genre_id, ott_only)
    now = _time.monotonic()
    cand_ids = None
    with _BEDTIME_LOCK:
        hit = _BEDTIME_DISC_CACHE.get(ck)
        if hit and hit[0] > now:
            cand_ids = list(hit[1])

    if cand_ids is None:
        base_p = {
            "language": "ko-KR",
            "include_adult": "false",
            "include_video": "false",
            "sort_by": "vote_average.desc",
            "vote_count.gte": "350" if (b_max - b_min <= 25 or genre_id) else "700",
            "with_runtime.gte": str(b_min),
            "with_runtime.lte": str(b_max),
        }
        if genre_id:
            base_p["with_genres"] = genre_id
        if ott_only:
            base_p["watch_region"] = "KR"
            base_p["with_watch_monetization_types"] = "flatrate|free"

        # 2페이지 병렬 조회로 충분한 미평가 명작 풀 확보
        f1 = _CUR_RESOLVE_POOL.submit(_cur_tmdb_get, "discover/movie", dict(base_p, page="1"), key, 3.0)
        f2 = _CUR_RESOLVE_POOL.submit(_cur_tmdb_get, "discover/movie", dict(base_p, page="2"), key, 3.0)
        ids_seen = set()
        cand_ids = []
        for fut in (f1, f2):
            try:
                res = fut.result(timeout=3.4) or {}
                for row in (res.get("results") or []):
                    tid = int((row or {}).get("id") or 0)
                    if tid > 0 and tid not in ids_seen and row.get("poster_path"):
                        ids_seen.add(tid)
                        cand_ids.append(tid)
            except Exception:
                pass
        # 결과가 너무 적으면 투표수 문턱을 낮춰 1회 보강
        if len(cand_ids) < 8:
            p_fb = dict(base_p, page="1")
            p_fb["vote_count.gte"] = "120"
            d_fb = _cur_tmdb_get("discover/movie", p_fb, key, 2.8) or {}
            for row in (d_fb.get("results") or []):
                tid = int((row or {}).get("id") or 0)
                if tid > 0 and tid not in ids_seen and row.get("poster_path"):
                    ids_seen.add(tid)
                    cand_ids.append(tid)
        if cand_ids:
            with _BEDTIME_LOCK:
                if len(_BEDTIME_DISC_CACHE) >= 300:
                    _BEDTIME_DISC_CACHE.clear()
                _BEDTIME_DISC_CACHE[ck] = (now + 1200.0, list(cand_ids))

    filtered = [tid for tid in cand_ids if tid not in ex_set][:12]
    if not filtered:
        filtered = cand_ids[:12]

    # 단일 전체 마감(3.2초)으로 병렬 수집 -> TMDB 지연 시 60초 블로킹/무한 로딩 원천 차단!
    fut_map = {_CUR_RESOLVE_POOL.submit(_fetch_bedtime_movie_detail, tid, key): tid for tid in filtered}
    items = []
    try:
        for fut in _cur_cf.as_completed(fut_map, timeout=3.2):
            try:
                it = fut.result()
                if not it:
                    continue
                if it["runtime"] > max_rt or it["runtime"] < min_rt:
                    continue
                if ott_only and not it["hasFlatrate"]:
                    continue
                items.append(it)
            except Exception:
                pass
    except _cur_cf.TimeoutError:
        pass

    # 취침 목표 시각에 가장 딱 맞게 끝나는 작품 우선(여유 0~15분), 동률 시 평점순
    items.sort(key=lambda x: (abs(max_rt - x["runtime"]), -x["vote"]))
    resp = jsonify({"ok": True, "items": items[:14]})
    resp.headers["Cache-Control"] = "private, max-age=180"
    return resp


@app.route("/api/bedtime/enrich-library", methods=["POST"])
def api_bedtime_enrich_library():
    """유저의 미관람·보고 싶어요 서재 작품들에 정확한 러닝타임과 한국 OTT 바로가기를 병렬 보강."""
    body = request.get_json(silent=True) or {}
    ids = []
    seen = set()
    for x in (body.get("ids") or [])[:24]:
        try:
            n = int(x)
            if n > 0 and n not in seen:
                seen.add(n)
                ids.append(n)
        except Exception:
            pass
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not ids or not key:
        return jsonify({"ok": True, "items": {}})
    futs = {tid: _CUR_RESOLVE_POOL.submit(_fetch_bedtime_movie_detail, tid, key) for tid in ids}
    out = {}
    for tid, fut in futs.items():
        try:
            it = fut.result(timeout=3.6)
            if it:
                out[str(tid)] = it
        except Exception:
            pass
    return jsonify({"ok": True, "items": out})


def _boot_prewarm_bedtime():
    """서버 기동 1.8초 후: 취침 전 영화 대표 시간대(95·125·145·165분)를 RAM에 미리 채워 첫 진입 ~5ms 응답!"""
    _time.sleep(1.8)
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return
    windows = [(65, 100), (85, 130), (105, 150), (125, 170)]
    all_tids = []
    seen = set()
    now = _time.monotonic()
    for b_min, b_max in windows:
        ck = (b_min, b_max, "", False)
        base_p = {
            "language": "ko-KR", "include_adult": "false", "include_video": "false",
            "sort_by": "vote_average.desc", "vote_count.gte": "700",
            "with_runtime.gte": str(b_min), "with_runtime.lte": str(b_max), "page": "1",
        }
        try:
            res = _cur_tmdb_get("discover/movie", base_p, key, 3.0) or {}
            cands = []
            for row in (res.get("results") or []):
                tid = int((row or {}).get("id") or 0)
                if tid > 0 and row.get("poster_path"):
                    cands.append(tid)
                    if tid not in seen:
                        seen.add(tid)
                        all_tids.append(tid)
            if cands:
                with _BEDTIME_LOCK:
                    _BEDTIME_DISC_CACHE[ck] = (now + 1800.0, cands)
        except Exception:
            pass
    # 상위 28편 상세+OTT 병렬 예열
    if all_tids:
        futs = [_BG_PREWARM_POOL.submit(_fetch_bedtime_movie_detail, tid, key) for tid in all_tids[:28]]
        for fut in futs:
            try:
                fut.result(timeout=4.0)
            except Exception:
                pass


# v350: 부팅 TMDB 폭주 방지를 위해 취침 전 영화는 탭 진입 시 온디맨드 캐싱으로 전환


@app.route("/api/tmdb/batch-brief", methods=["POST"])
def api_tmdb_batch_brief():
    """프로필·커스텀 리스트의 미조회 영화(영화 #ID) 제목·포스터를 서버 RAM 캐시 + 병렬 TMDB 조회로 1회에 일괄 해결."""
    body = request.get_json(silent=True) or {}
    raw_ids = body.get("ids") or []
    ids = []
    seen = set()
    for x in raw_ids[:40]:
        try:
            n = int(x)
            if n > 0 and n not in seen:
                seen.add(n)
                ids.append(n)
        except Exception:
            pass
    if not ids:
        return jsonify({"ok": True, "items": {}})

    now = _time.monotonic()
    out = {}
    missing = []
    global _CUR_SNAP_VER
    with _TMDB_BRIEF_LOCK:
        for tid in ids:
            hit = _TMDB_BRIEF_CACHE.get(tid)
            if hit and hit[0] > now and _cur_has_vote(hit[1]):
                out[str(tid)] = {k: v for k, v in hit[1].items() if k != "_vchecked"}
            else:
                missing.append(tid)

    if missing:
        still = []
        with _CUR_RESOLVE_LOCK:
            by_id = {}
            for _ck, (_exp, pl) in _CUR_RESOLVE_CACHE.items():
                if isinstance(pl, dict) and pl.get("id") and pl.get("poster_path") and _cur_has_vote(pl):
                    pid = int(pl["id"])
                    prev_p = by_id.get(pid)
                    if prev_p is None or (float(pl.get("vote_average") or 0) > float(prev_p.get("vote_average") or 0)):
                        by_id[pid] = pl
        for tid in missing:
            hit = by_id.get(tid)
            if hit:
                va_h = float(hit.get("vote_average") or 0)
                item = {
                    "id": tid,
                    "title": str(hit.get("title") or hit.get("original_title") or ""),
                    "original_title": str(hit.get("original_title") or ""),
                    "year": str(hit.get("release_date") or "")[:4],
                    "poster_path": str(hit.get("poster_path") or ""),
                    "vote_average": va_h,
                    "_vchecked": True,
                }
                out[str(tid)] = {k: v for k, v in item.items() if k != "_vchecked"}
                with _TMDB_BRIEF_LOCK:
                    _TMDB_BRIEF_CACHE[tid] = (now + (86400.0 if va_h > 0.0 else 21600.0), item)
            else:
                still.append(tid)
        missing = still

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if missing and key:
        def _fetch_one(tid):
            d = _cur_tmdb_get(f"movie/{tid}", {"language": "ko-KR"}, key, 2.8)
            if isinstance(d, dict) and d.get("id"):
                return {
                    "id": int(d["id"]),
                    "title": str(d.get("title") or d.get("original_title") or ""),
                    "original_title": str(d.get("original_title") or ""),
                    "year": str(d.get("release_date") or "")[:4],
                    "poster_path": str(d.get("poster_path") or ""),
                    "vote_average": float(d.get("vote_average") or 0),
                    "_vchecked": True,
                }
            return None

        healed_votes = {}
        futs = {tid: _CUR_RESOLVE_POOL.submit(_fetch_one, tid) for tid in missing[:24]}
        for tid, fut in futs.items():
            try:
                item = fut.result(timeout=3.4)
                if item:
                    va_f = float(item.get("vote_average") or 0)
                    out[str(tid)] = {k: v for k, v in item.items() if k != "_vchecked"}
                    with _TMDB_BRIEF_LOCK:
                        if len(_TMDB_BRIEF_CACHE) > 600:
                            _TMDB_BRIEF_CACHE.clear()
                        _TMDB_BRIEF_CACHE[tid] = (now + (86400.0 if va_f > 0.0 else 21600.0), item)
                    if va_f > 0.0:
                        healed_votes[tid] = va_f
            except Exception:
                pass
        if healed_votes:
            to_save = []
            with _CUR_RESOLVE_LOCK:
                for ck_m, (exp_m, pl_m) in list(_CUR_RESOLVE_CACHE.items()):
                    if not isinstance(pl_m, dict):
                        continue
                    try:
                        pid_m = int(pl_m.get("id") or 0)
                    except Exception:
                        continue
                    new_va = healed_votes.get(pid_m)
                    if new_va and float(pl_m.get("vote_average") or 0) <= 0.0:
                        patched = dict(pl_m)
                        patched["vote_average"] = new_va
                        patched["_vchecked"] = True
                        _CUR_RESOLVE_CACHE[ck_m] = (now + 14 * 86400.0, patched)
                        _CUR_SNAP_VER += 1
                        to_save.append((ck_m, patched))
            for ck_s, pl_s in to_save:
                _queue_cur_resolve_db_save(ck_s, pl_s)

    resp = jsonify({"ok": True, "items": out})
    resp.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
    return resp


@app.route("/api/tmdb/posters/<int:tmdb_id>", methods=["GET"])
def api_tmdb_posters(tmdb_id):
    """3D 진열장 포스터 전환/선택용 다국어 포스터 후보 목록 (24시간 RAM 캐시)."""
    if tmdb_id <= 0:
        return jsonify({"ok": False, "posters": []}), 400
    now = _time.monotonic()
    with _TMDB_POSTERS_LOCK:
        hit = _TMDB_POSTERS_CACHE.get(tmdb_id)
        if hit and hit[0] > now:
            resp = jsonify({"ok": True, "posters": hit[1]})
            resp.headers["Cache-Control"] = "public, max-age=3600"
            return resp

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    posters = []
    if key:
        try:
            d = _cur_tmdb_get(f"movie/{tmdb_id}/images", {"include_image_language": "ko,en,null,ja,fr"}, key, 3.2)
            raw = (d.get("posters") if isinstance(d, dict) else []) or []
            lang_rank = {"ko": 0, None: 1, "": 1, "en": 2}
            raw.sort(key=lambda p: (lang_rank.get(p.get("iso_639_1"), 3), -(float(p.get("vote_average") or 0) * 10 + float(p.get("vote_count") or 0))))
            seen_fp = set()
            for p in raw:
                fp = str(p.get("file_path") or "")
                if not fp or fp in seen_fp:
                    continue
                seen_fp.add(fp)
                posters.append({
                    "thumb": f"https://image.tmdb.org/t/p/w185{fp}",
                    "full": f"https://image.tmdb.org/t/p/w500{fp}",
                    "lang": str(p.get("iso_639_1") or "무텍스트"),
                })
                if len(posters) >= 30:
                    break
        except Exception:
            posters = []

    with _TMDB_POSTERS_LOCK:
        if len(_TMDB_POSTERS_CACHE) > 250:
            _TMDB_POSTERS_CACHE.clear()
        _TMDB_POSTERS_CACHE[tmdb_id] = (now + (86400.0 if posters else 120.0), posters)

    resp = jsonify({"ok": True, "posters": posters})
    resp.headers["Cache-Control"] = "public, max-age=3600"
    return resp


_ATLAS_POSTER_CACHE = {}  # cache_key -> (expires_at, final_url)
_ATLAS_POSTER_LOCK = _threading.Lock()



def _resolve_atlas_poster_url(raw_q, en_arg, yr_s, want_lang, tmdb_id, sz="w342"):
    en_m = re.search(r"\(([A-Za-z0-9 :'!&,.-]{2,})\)", raw_q)
    en_q = en_arg or (en_m.group(1).strip() if en_m else "")
    q = raw_q.split("·")[0].strip()
    if "영화제" in q and "·" in raw_q:
        q = raw_q.split("·", 1)[1].strip()
    q = re.sub(r"\s*\([^)]*\)\s*", " ", q).strip() or raw_q

    ck = ("v2", q.lower(), en_q.lower(), yr_s, want_lang, tmdb_id, sz)
    now = _time.monotonic()
    with _ATLAS_POSTER_LOCK:
        hit = _ATLAS_POSTER_CACHE.get(ck)
        if hit and hit[0] > now:
            return hit[1]

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    target_y = int(yr_s) if yr_s.isdigit() else 0
    best_pp = ""
    best_id = 0
    best_score = -999

    def _lang_match(orig_lang):
        if not want_lang:
            return 0
        ol = str(orig_lang or "").lower()
        if want_lang in ("cn", "zh"):
            return 55 if ol in ("cn", "zh", "yue") else -40
        if ol == want_lang:
            return 55
        if want_lang != "en":
            return -45
        return -15

    # 0차: 이미 RAM에 올라온 큐레이션/브리프 캐시에서 0ms 즉시 검색!
    if tmdb_id > 0:
        with _TMDB_BRIEF_LOCK:
            bh = _TMDB_BRIEF_CACHE.get(tmdb_id)
            if bh and bh[0] > now and bh[1].get("poster_path"):
                by = str(bh[1].get("year") or "")[:4]
                if not target_y or not by.isdigit() or abs(int(by) - target_y) <= 2:
                    best_pp = str(bh[1]["poster_path"])
                    best_score = 300

    if not best_pp:
        with _CUR_RESOLVE_LOCK:
            for _ck2, (_e2, pl) in _CUR_RESOLVE_CACHE.items():
                if not isinstance(pl, dict) or not pl.get("poster_path"):
                    continue
                if tmdb_id > 0 and int(pl.get("id") or 0) == tmdb_id:
                    best_pp = str(pl["poster_path"])
                    best_score = 300
                    break
                ry_s = str(pl.get("release_date") or "")[:4]
                if target_y and ry_s.isdigit() and abs(int(ry_s) - target_y) <= 1:
                    pt = str(pl.get("title") or "").strip().lower()
                    po = str(pl.get("original_title") or "").strip().lower()
                    if (q and pt == q.lower()) or (en_q and (pt == en_q.lower() or po == en_q.lower())):
                        best_pp = str(pl["poster_path"])
                        best_score = 260
                        break

    if key and not best_pp and tmdb_id > 0:
        try:
            d_id = _cur_tmdb_get(f"movie/{tmdb_id}", {"language": "ko-KR"}, key, 2.8)
            if isinstance(d_id, dict) and d_id.get("poster_path"):
                ry_s = str(d_id.get("release_date") or "")[:4]
                ry = int(ry_s) if ry_s.isdigit() else 0
                if (not target_y) or (ry and abs(ry - target_y) <= 2):
                    best_pp = str(d_id["poster_path"])
                    best_id = tmdb_id
                    best_score = 300
        except Exception:
            pass

    def _eval_search(query_str, api_lang):
        nonlocal best_pp, best_id, best_score
        if not query_str or not key:
            return
        try:
            params = {"language": api_lang, "include_adult": "false", "query": query_str}
            if target_y:
                params["primary_release_year"] = str(target_y)
            d = _cur_tmdb_get("search/movie", params, key, 2.8)
            rows = (d.get("results") if isinstance(d, dict) else []) or []
            if not rows and target_y:
                params.pop("primary_release_year", None)
                d = _cur_tmdb_get("search/movie", params, key, 2.8)
                rows = (d.get("results") if isinstance(d, dict) else []) or []
            ql, enl = q.lower(), en_q.lower()
            for r in rows[:10]:
                pp = r.get("poster_path") or ""
                if not pp:
                    continue
                ry_s = str(r.get("release_date") or "")[:4]
                ry = int(ry_s) if ry_s.isdigit() else 0
                sc = 0
                if target_y:
                    if not ry: sc -= 50
                    else:
                        diff = abs(ry - target_y)
                        if diff == 0: sc += 120
                        elif diff == 1: sc += 75
                        elif diff == 2: sc += 25
                        else: sc -= 140
                sc += _lang_match(r.get("original_language"))
                t_loc = (r.get("title") or "").strip().lower()
                t_org = (r.get("original_title") or "").strip().lower()
                if (ql and (t_loc == ql or t_org == ql)) or (enl and (t_loc == enl or t_org == enl)):
                    sc += 80
                elif (ql and (ql in t_loc or ql in t_org)) or (enl and (enl in t_loc or enl in t_org)):
                    sc += 22
                sc += min(18, float(r.get("popularity") or 0) * 0.25)
                if sc > best_score:
                    best_score, best_pp, best_id = sc, pp, int(r.get("id") or 0)
        except Exception:
            pass

    if key and not best_pp:
        if want_lang == "ko":
            _eval_search(q, "ko-KR")
            if best_score < 160 and en_q:
                _eval_search(en_q, "ko-KR")
        else:
            if en_q:
                _eval_search(en_q, "ko-KR")
                if best_score < 140:
                    _eval_search(en_q, "en-US")
            if best_score < 120 and q:
                _eval_search(q, "ko-KR")
        if best_score < 60:
            best_pp = ""

    final_url = f"https://image.tmdb.org/t/p/{sz}{best_pp}" if best_pp else ""
    with _ATLAS_POSTER_LOCK:
        if len(_ATLAS_POSTER_CACHE) >= 1200:
            _ATLAS_POSTER_CACHE.clear()
        _ATLAS_POSTER_CACHE[ck] = (now + (86400.0 if final_url else 60.0), final_url)
    return final_url



# ──────────────────────────── 성지순례 3D 지역별 무한 영화 촬영지 엔진 (Wikidata SPARQL + TMDB + PG 캐시 · v359) ────────────────────────────
_ATLAS_REGION_CACHE = {}   # cache_key -> (exp, payload_dict)
_ATLAS_REGION_LOCK = _threading.Lock()
_ATLAS_REGION_DB_OK = False

# 주요 영화 도시 기본 좌표·Wikidata QID·정밀 로컬 랜드마크 앵커 (Wikidata 실시간 결과와 병합!)
_ATLAS_HUBS = {
    "부산": {"name": "부산", "en": "Busan", "country": "대한민국", "lat": 35.125, "lon": 129.065, "qid": "Q16520", "radius_km": 22, "zoom_deg": 0.22},
    "서울": {"name": "서울", "en": "Seoul", "country": "대한민국", "lat": 37.556, "lon": 126.978, "qid": "Q8684", "radius_km": 22, "zoom_deg": 0.22},
    "제주": {"name": "제주", "en": "Jeju", "country": "대한민국", "lat": 33.380, "lon": 126.545, "qid": "Q41164", "radius_km": 42, "zoom_deg": 0.55},
    "전주": {"name": "전주", "en": "Jeonju", "country": "대한민국", "lat": 35.824, "lon": 127.148, "qid": "Q42117", "radius_km": 18, "zoom_deg": 0.18},
    "강릉": {"name": "강릉", "en": "Gangneung", "country": "대한민국", "lat": 37.752, "lon": 128.876, "qid": "Q42082", "radius_km": 25, "zoom_deg": 0.28},
    "도쿄": {"name": "도쿄", "en": "Tokyo", "country": "일본", "lat": 35.676, "lon": 139.650, "qid": "Q1490", "radius_km": 22, "zoom_deg": 0.22},
    "교토": {"name": "교토", "en": "Kyoto", "country": "일본", "lat": 35.011, "lon": 135.768, "qid": "Q34600", "radius_km": 18, "zoom_deg": 0.18},
    "홍콩": {"name": "홍콩", "en": "Hong Kong", "country": "홍콩", "lat": 22.302, "lon": 114.177, "qid": "Q8646", "radius_km": 18, "zoom_deg": 0.18},
    "타이베이": {"name": "타이베이", "en": "Taipei", "country": "대만", "lat": 25.033, "lon": 121.565, "qid": "Q1867", "radius_km": 20, "zoom_deg": 0.20},
    "파리": {"name": "파리", "en": "Paris", "country": "프랑스", "lat": 48.856, "lon": 2.352, "qid": "Q90", "radius_km": 16, "zoom_deg": 0.16},
    "런던": {"name": "런던", "en": "London", "country": "영국", "lat": 51.507, "lon": -0.127, "qid": "Q84", "radius_km": 20, "zoom_deg": 0.20},
    "뉴욕": {"name": "뉴욕", "en": "New York", "country": "미국", "lat": 40.730, "lon": -73.995, "qid": "Q60", "radius_km": 20, "zoom_deg": 0.20},
    "로마": {"name": "로마", "en": "Rome", "country": "이탈리아", "lat": 41.902, "lon": 12.496, "qid": "Q220", "radius_km": 18, "zoom_deg": 0.18},
    "LA": {"name": "LA", "en": "Los Angeles", "country": "미국", "lat": 34.052, "lon": -118.243, "qid": "Q65", "radius_km": 28, "zoom_deg": 0.30},
    "베를린": {"name": "베를린", "en": "Berlin", "country": "독일", "lat": 52.520, "lon": 13.405, "qid": "Q64", "radius_km": 18, "zoom_deg": 0.18},
    "빈": {"name": "빈", "en": "Vienna", "country": "오스트리아", "lat": 48.208, "lon": 16.373, "qid": "Q1741", "radius_km": 16, "zoom_deg": 0.16},
}

# ★ v364 3계층 성지순례 엔진:
#   1) 16개 주요 도시 전면 검증 앵커 (Zero-Trust fixed_tid=0 — 연도·제목·원어 교차검증)
#   2) 초고속 Wikidata SPARQL (타임아웃 원인인 P31/P279* 경로 제거 -> P4947 단독 0.3초 조회!)
#   3) 전 세계 임의 도시용 TMDB 지역 키워드(/search/keyword -> /discover/movie) 보강 (0편 방지!)
_ATLAS_ANCHOR_SPOTS = {
    "부산": [
        {"id": "bs-oldboy", "ko": "올드보이", "en": "Oldboy", "year": 2003, "lang": "ko", "spot": "부산역 차이나타운 장성향", "area": "동구 초량동", "lat": 35.1155, "lon": 129.0389, "note": "오대수가 15년 감금의 단서인 군만두를 찾아낸 바로 그 중국집"},
        {"id": "bs-dtl", "ko": "헤어질 결심", "en": "Decision to Leave", "year": 2022, "lang": "ko", "spot": "해운대·기장 해안 & 안개 낀 포구", "area": "해운대구·기장", "lat": 35.1614, "lon": 129.1886, "note": "해준과 서래의 시선이 교차하는 부산 해안선과 짙은 해무의 정서"},
        {"id": "bs-attorney", "ko": "변호인", "en": "The Attorney", "year": 2013, "lang": "ko", "spot": "영도 흰여울문화마을 절벽 골목", "area": "영도구 영선동", "lat": 35.0789, "lon": 129.0448, "note": "바다가 바로 내려다보이는 계단식 절벽 골목과 국밥집의 기억"},
        {"id": "bs-friend", "ko": "친구", "en": "Friend", "year": 2001, "lang": "ko", "spot": "영도대교 & 자갈치·남포동 거리", "area": "중구·영도구", "lat": 35.0954, "lon": 129.0365, "note": "도개교가 올라가는 영도다리와 네 친구가 달리던 원도심 거리"},
        {"id": "bs-ode", "ko": "국제시장", "en": "Ode to My Father", "year": 2014, "lang": "ko", "spot": "국제시장 꽃분이네 골목", "area": "중구 신창동", "lat": 35.1011, "lon": 129.0283, "note": "피란 시절부터 이어진 부산 원도심 시장 골목의 세월"},
        {"id": "bs-broker", "ko": "브로커", "en": "Broker", "year": 2022, "lang": "ko", "spot": "초량 이바구길 & 부산항 야경", "area": "동구 초량동", "lat": 35.1188, "lon": 129.0352, "note": "고레에다 히로카즈가 담아낸 비 오는 부산의 좁은 언덕 골목과 세탁소"},
        {"id": "bs-nameless", "ko": "범죄와의 전쟁: 나쁜놈들 전성시대", "en": "Nameless Gangster", "year": 2012, "lang": "ko", "spot": "중앙동 40계단 & 부두가 거리", "area": "중구 중앙동", "lat": 35.1047, "lon": 129.0345, "note": "1980년대 부산 세관과 항만 뒷골목의 거친 누아르 공기"},
        {"id": "bs-bp", "ko": "블랙 팬서", "en": "Black Panther", "year": 2018, "lang": "en", "spot": "광안대교 & 자갈치시장", "area": "수영구·중구", "lat": 35.1476, "lon": 129.1292, "note": "자갈치 어시장 지하 카지노와 광안대교 위를 질주하는 심야 추격전"},
        {"id": "bs-newworld", "ko": "신세계", "en": "New World", "year": 2013, "lang": "ko", "spot": "영도 조선소 부두 & 부산항 컨테이너 터미널", "area": "영도구·남구", "lat": 35.0919, "lon": 129.0398, "note": "항만 창고와 부두를 무대로 펼쳐진 한국 범죄 누아르의 명장면"},
        {"id": "bs-thieves", "ko": "도둑들", "en": "The Thieves", "year": 2012, "lang": "ko", "spot": "중구 중앙동 옛 부산데파트 & 센텀시티", "area": "중구·해운대구", "lat": 35.1710, "lon": 129.1271, "note": "화려한 해운대 야경과 원도심 건물 외벽을 넘나드는 와이어 액션"},
        {"id": "bs-haeundae", "ko": "해운대", "en": "Tidal Wave", "year": 2009, "lang": "ko", "spot": "해운대 해수욕장 & 미포 철길", "area": "해운대구 중동", "lat": 35.1587, "lon": 129.1604, "note": "동백섬에서 달맞이길로 이어지는 부산의 대표 해안선"},
        {"id": "bs-train", "ko": "부산행", "en": "Train to Busan", "year": 2016, "lang": "ko", "spot": "부산역 광장 & KTX 종착 승강장", "area": "동구 초량동", "lat": 35.1152, "lon": 129.0422, "note": "종착지 부산을 향해 달리던 생존 서사의 마지막 도착점"},
    ],
    "서울": [
        {"id": "sl-parasite", "ko": "기생충", "en": "Parasite", "year": 2019, "lang": "ko", "spot": "자하문터널 계단 & 아현동 우리슈퍼", "area": "종로구·마포구", "lat": 37.5907, "lon": 126.9682, "note": "폭우 속 기택 가족이 수직 계급을 따라 끝없이 내려가던 터널 계단"},
        {"id": "sl-host", "ko": "괴물", "en": "The Host", "year": 2006, "lang": "ko", "spot": "원효대교 남단 한강 둔치", "area": "영등포구 여의도동", "lat": 37.5268, "lon": 126.9429, "note": "한강 매점과 교각 아래를 배경으로 펼쳐진 봉준호의 괴수 드라마"},
        {"id": "sl-pastlives", "ko": "패스트 라이브즈", "en": "Past Lives", "year": 2023, "lang": "en", "spot": "낙산공원 성곽길 & 창신동 갈림길", "area": "종로구 이화동", "lat": 37.5806, "lon": 127.0075, "note": "어린 나영과 해성이 각자의 길로 갈라지던 야경 성곽 계단"},
        {"id": "sl-burning", "ko": "버닝", "en": "Burning", "year": 2018, "lang": "ko", "spot": "서래마을 & 한강변 저녁 노을", "area": "서초구 반포동", "lat": 37.4979, "lon": 126.9958, "note": "종수와 벤의 세계가 극명하게 갈리는 서울의 공간 대비"},
        {"id": "sl-chaser", "ko": "추격자", "en": "The Chaser", "year": 2008, "lang": "ko", "spot": "망원동 좁은 주택가 골목", "area": "마포구 망원동", "lat": 37.5562, "lon": 126.9056, "note": "빗속을 숨 가쁘게 뛰어다니던 서부 서울의 미로 같은 골목길"},
        {"id": "sl-dayoff", "ko": "휴일", "en": "A Day Off", "year": 1968, "lang": "ko", "spot": "명동·종로 1960년대 모더니즘 거리", "area": "중구 명동", "lat": 37.5636, "lon": 126.9827, "note": "이만희 감독이 흑백 4:3으로 포착한 겨울 서울의 고독한 산책"},
        {"id": "sl-hummingbird", "ko": "벌새", "en": "House of Hummingbird", "year": 2018, "lang": "ko", "spot": "성수대교 & 대치동 1994년 골목", "area": "성동구·강남구", "lat": 37.5372, "lon": 127.0349, "note": "1994년 서울을 살아가는 열네 살 은희의 기억이 머문 한강 다리"},
    ],
    "제주": [
        {"id": "jj-arch", "ko": "건축학개론", "en": "Architecture 101", "year": 2012, "lang": "ko", "spot": "위미리 서연의 집", "area": "서귀포시 남원읍", "lat": 33.2725, "lon": 126.6552, "note": "승민이 서연을 위해 바다를 향해 지어 준 통유리 주택"},
        {"id": "jj-jiseul", "ko": "지슬", "en": "Jiseul", "year": 2012, "lang": "ko", "spot": "안덕면 동광리 큰넓궤 & 곶자왈", "area": "서귀포시 안덕면", "lat": 33.3075, "lon": 126.3484, "note": "1948년 겨울 제주 동굴 속에 숨어 지내던 마을 사람들의 흑백 기록"},
        {"id": "jj-mermaid", "ko": "인어공주", "en": "My Mother, the Mermaid", "year": 2004, "lang": "ko", "spot": "우도 하고수동 해변 & 연평리", "area": "제주시 우도면", "lat": 33.5143, "lon": 126.9565, "note": "스무 살 해녀 연순과 우체부 진국이 마주치던 에메랄드빛 섬마을"},
        {"id": "jj-canola", "ko": "계춘할망", "en": "Canola", "year": 2016, "lang": "ko", "spot": "김녕·구좌 돌담길 & 해녀의 집", "area": "제주시 구좌읍", "lat": 33.5568, "lon": 126.7595, "note": "12년 만에 제주로 돌아온 손녀 혜지와 계춘 할망의 바닷가 집"},
        {"id": "jj-lovewind", "ko": "연풍연가", "en": "Love Wind Love Song", "year": 1999, "lang": "ko", "spot": "산굼부리 & 섭지코지 억새길", "area": "제주시 조천읍", "lat": 33.4347, "lon": 126.6887, "note": "태희와 영서가 제주 바람을 맞으며 걷던 1990년대 감성 산책로"},
        {"id": "jj-seobok", "ko": "서복", "en": "Seobok", "year": 2021, "lang": "ko", "spot": "성산일출봉 인근 해안 & 애월 도로", "area": "서귀포시 성산읍", "lat": 33.4581, "lon": 126.9425, "note": "처음으로 바다를 마주한 서복의 시선이 머물던 제주 해안 절벽"},
    ],
    "전주": [
        {"id": "jn-promise", "ko": "약속", "en": "A Promise", "year": 1998, "lang": "ko", "spot": "전주 전동성당", "area": "완산구 태조로", "lat": 35.8133, "lon": 127.1492, "note": "공상두와 채희주가 텅 빈 성당 안에서 애절한 결혼식을 올리던 명장면"},
        {"id": "jn-masquerade", "ko": "광해, 왕이 된 남자", "en": "Masquerade", "year": 2012, "lang": "ko", "spot": "전주 경기전 대나무숲 & 어진박물관", "area": "완산구 풍남동", "lat": 35.8154, "lon": 127.1499, "note": "조선 궁궐의 깊은 고요함과 울창한 대나무숲을 담아낸 촬영지"},
        {"id": "jn-facereader", "ko": "관상", "en": "The Face Reader", "year": 2013, "lang": "ko", "spot": "전주향교 대성전 & 은행나무 마당", "area": "완산구 교동", "lat": 35.8124, "lon": 127.1573, "note": "수백 년 된 은행나무 아래 고즈넉한 한옥 회랑을 배경으로 한 사극 명소"},
        {"id": "jn-malmoe", "ko": "말모이", "en": "MAL-MO-E: The Secret Mission", "year": 2019, "lang": "ko", "spot": "전주한옥마을 & 오목대 골목", "area": "완산구 기린대로", "lat": 35.8147, "lon": 127.1526, "note": "일제강점기 우리말 사전을 지키려던 조선어학회 사람들의 발자취"},
        {"id": "jn-ymca", "ko": "YMCA 야구단", "en": "YMCA Baseball Team", "year": 2002, "lang": "ko", "spot": "전주향교 명륜당 & 한옥마을 돌담", "area": "완산구 교동", "lat": 35.8129, "lon": 127.1566, "note": "개화기 선비들이 갓을 쓰고 야구를 배우던 유쾌한 서당 마당"},
        {"id": "jn-fatal", "ko": "역린", "en": "The Fatal Encounter", "year": 2014, "lang": "ko", "spot": "전주 경기전 회랑 & 한옥마을", "area": "완산구 풍남동", "lat": 35.8159, "lon": 127.1491, "note": "정조 암살을 둘러싼 하루의 긴장감이 감돌던 고궁 촬영지"},
        {"id": "jn-kundo", "ko": "군도: 민란의 시대", "en": "Kundo: Age of the Rampant", "year": 2014, "lang": "ko", "spot": "전주영화종합촬영소 & 완산권", "area": "완산구 상림동", "lat": 35.8180, "lon": 127.0785, "note": "대규모 조선 시대 오픈 세트와 액션 신이 촬영된 전주 시네마 거점"},
    ],
    "강릉": [
        {"id": "gn-spring", "ko": "봄날은 간다", "en": "One Fine Spring Day", "year": 2001, "lang": "ko", "spot": "경포대 & 강릉 동해안 해송숲", "area": "강릉시 저동", "lat": 37.7955, "lon": 128.8965, "note": "상우와 은수가 바람 소리·파도 소리를 채집하며 걸었던 겨울 바다"},
        {"id": "gn-beach", "ko": "밤의 해변에서 혼자", "en": "On the Beach at Night Alone", "year": 2017, "lang": "ko", "spot": "강릉 주문진·안목 해변 & 시내 카페", "area": "강릉시 견소동", "lat": 37.7728, "lon": 128.9472, "note": "영희가 겨울 바닷가를 홀로 거닐며 사랑과 고독을 되묻던 공간"},
        {"id": "gn-bwy", "ko": "지금 만나러 갑니다", "en": "Be with You", "year": 2018, "lang": "ko", "spot": "주문진 해변 & 강릉 소나무 숲길", "area": "강릉시 주문진읍", "lat": 37.9082, "lon": 128.8204, "note": "장마철 기적처럼 돌아온 수아와 우진 가족의 해변 산책로"},
        {"id": "gn-tomb", "ko": "강릉", "en": "Tomb of the River", "year": 2021, "lang": "ko", "spot": "강문해변 & 경포호수 일대", "area": "강릉시 강문동", "lat": 37.7958, "lon": 128.9182, "note": "안개 낀 동해안 리조트와 해변을 배경으로 펼쳐진 범죄 누아르"},
        {"id": "gn-present", "ko": "선물", "en": "Last Present", "year": 2001, "lang": "ko", "spot": "정동진역 바다 기차역", "area": "강릉시 강동면", "lat": 37.6915, "lon": 129.0338, "note": "바다 바로 옆 철길과 플랫폼에서 마지막 여행을 나누던 역"},
    ],
    "도쿄": [
        {"id": "ty-perfect", "ko": "퍼펙트 데이즈", "en": "Perfect Days", "year": 2023, "lang": "ja", "spot": "시부야 THE TOKYO TOILET & 아사쿠사 지하상가", "area": "시부야·다이토구", "lat": 35.6732, "lon": 139.6948, "note": "히라야마가 카세트테이프를 들으며 매일 아침 햇살을 맞이하던 도쿄"},
        {"id": "ty-lit", "ko": "사랑도 통역이 되나요?", "en": "Lost in Translation", "year": 2003, "lang": "en", "spot": "신주쿠 파크 하얏트 뉴욕 바 & 시부야 스크램블", "area": "신주쿠구", "lat": 35.6854, "lon": 139.6908, "note": "불면의 밤 두 이방인이 도쿄 야경을 내려다보며 위스키를 나누던 바"},
        {"id": "ty-yourname", "ko": "너의 이름은.", "en": "Your Name.", "year": 2016, "lang": "ja", "spot": "요쓰야 스가 신사 붉은 난간 계단", "area": "신주쿠구 스가초", "lat": 35.6852, "lon": 139.7224, "note": "타키와 미츠하가 스쳐 지나가다 뒤돌아보는 마지막 계단"},
        {"id": "ty-tokyo", "ko": "동경 이야기", "en": "Tokyo Story", "year": 1953, "lang": "ja", "spot": "우에노 공원 & 츠키지 옛 골목", "area": "다이토구 우에노", "lat": 35.7148, "lon": 139.7731, "note": "오즈 야스지로의 낮은 시선으로 바라본 전후 도쿄의 오후"},
        {"id": "ty-shoplifters", "ko": "어느 가족", "en": "Shoplifters", "year": 2018, "lang": "ja", "spot": "아라카와구 미노와 낡은 목조 주택가", "area": "아라카와구", "lat": 35.7296, "lon": 139.7918, "note": "고레에다 히로카즈가 담아낸 도쿄 서민 골목의 여름밤과 불꽃놀이"},
        {"id": "ty-killbill", "ko": "킬 빌 - 1부", "en": "Kill Bill: Vol. 1", "year": 2003, "lang": "en", "spot": "니시아자부 곤파치 (청엽정 모티프)", "area": "미나토구 니시아자부", "lat": 35.6606, "lon": 139.7236, "note": "크레이지 88과의 전설적인 결투 무대의 모티프가 된 목조 이자카야"},
    ],
    "교토": [
        {"id": "ky-geisha", "ko": "게이샤의 추억", "en": "Memoirs of a Geisha", "year": 2005, "lang": "en", "spot": "후시미 이나리 신사 센본도리이", "area": "후시미구", "lat": 34.9671, "lon": 135.7727, "note": "끝없이 이어진 붉은 도리이 터널 사이를 어린 치요가 달려가던 명장면"},
        {"id": "ky-lit", "ko": "사랑도 통역이 되나요?", "en": "Lost in Translation", "year": 2003, "lang": "en", "spot": "난젠지 & 헤이안 신궁 정원", "area": "사쿄구", "lat": 35.0112, "lon": 135.7936, "note": "샬럿이 도쿄를 잠시 떠나 비 오는 교토 사찰을 거닐며 고요를 찾던 날"},
        {"id": "ky-latespring", "ko": "만춘", "en": "Late Spring", "year": 1949, "lang": "ja", "spot": "료안지 석정 & 아라시야마", "area": "우쿄구", "lat": 35.0345, "lon": 135.7183, "note": "오즈 야스지로가 부녀의 마지막 교토 여행을 정적인 숏으로 담은 사찰"},
        {"id": "ky-tomorrow", "ko": "나는 내일, 어제의 너와 만난다", "en": "My Tomorrow, Your Yesterday", "year": 2016, "lang": "ja", "spot": "가모가와 델타 징검다리 & 다카라가이케", "area": "사쿄구", "lat": 35.0301, "lon": 135.7718, "note": "거꾸로 흐르는 시간 속 두 연인이 데이트하던 강변 징검다리"},
        {"id": "ky-rashomon", "ko": "라쇼몽", "en": "Rashomon", "year": 1950, "lang": "ja", "spot": "교토 남부 숲 & 옛 라쇼몽 터", "area": "미나미구", "lat": 34.9794, "lon": 135.7430, "note": "구로사와 아키라가 쏟아지는 빗속에서 인간의 진실을 묻던 고전 무대"},
        {"id": "ky-conan", "ko": "명탐정 코난: 미궁의 십자로", "en": "Detective Conan: Crossroad in the Ancient Capital", "year": 2003, "lang": "ja", "spot": "기요미즈데라 & 고조 대교", "area": "히가시야마구", "lat": 34.9949, "lon": 135.7850, "note": "벚꽃 흩날리는 교토 사찰과 다리를 누비는 추리 여정"},
    ],
    "홍콩": [
        {"id": "hk-chungking", "ko": "중경삼림", "en": "Chungking Express", "year": 1994, "lang": "cn", "spot": "침사추이 청킹맨션 & 미드레벨 에스컬레이터", "area": "침사추이·센트럴", "lat": 22.2966, "lon": 114.1726, "note": "금성무와 양조위, 왕페이의 네온 불빛과 캘리포니아 드리밍이 흐르던 공간"},
        {"id": "hk-itmfl", "ko": "화양연화", "en": "In the Mood for Love", "year": 2000, "lang": "cn", "spot": "센트럴 두델 스트리트 가스등 계단", "area": "홍콩섬 센트럴", "lat": 22.2800, "lon": 114.1575, "note": "국수 통을 들고 스쳐 지나가던 비 오는 밤의 좁은 돌계단"},
        {"id": "hk-fallen", "ko": "타락천사", "en": "Fallen Angels", "year": 1995, "lang": "cn", "spot": "구룡성채 인근 심야 터널 & 몽콕 네온가", "area": "구룡 몽콕", "lat": 22.3193, "lon": 114.1694, "note": "광각 렌즈와 스텝프린팅으로 질주하던 1990년대 홍콩의 밤"},
        {"id": "hk-infernal", "ko": "무간도", "en": "Infernal Affairs", "year": 2002, "lang": "cn", "spot": "노스포인트 정부합서 옥상", "area": "홍콩섬 노스포인트", "lat": 22.2916, "lon": 114.2001, "note": "유건명과 진영인이 마주 섰던 홍콩 누아르 최고의 옥상 대치 신"},
        {"id": "hk-darkknight", "ko": "다크 나이트", "en": "The Dark Knight", "year": 2008, "lang": "en", "spot": "센트럴 IFC 타워 & 빅토리아 하버", "area": "홍콩섬 센트럴", "lat": 22.2855, "lon": 114.1582, "note": "배트맨이 고층 마천루 사이를 활강하던 IMAX 야경 시퀀스"},
    ],
    "타이베이": [
        {"id": "tp-yiyi", "ko": "하나 그리고 둘", "en": "Yi Yi", "year": 2000, "lang": "zh", "spot": "타이베이 원산대반점 & 다안구 육교", "area": "중산구·다안구", "lat": 25.0785, "lon": 121.5262, "note": "에드워드 양이 담아낸 2000년 타이베이 가족의 결혼식과 도시의 유리창"},
        {"id": "tp-brighter", "ko": "고령가 소년 살인사건", "en": "A Brighter Summer Day", "year": 1991, "lang": "zh", "spot": "구링제(고령가) & 중산당 일대", "area": "중정구", "lat": 25.0282, "lon": 121.5159, "note": "1960년대 타이베이의 뜨거운 여름밤과 소년들의 비극이 깃든 거리"},
        {"id": "tp-secret", "ko": "말할 수 없는 비밀", "en": "Secret", "year": 2007, "lang": "zh", "spot": "단수이 담강중학교 & 진리대학", "area": "신베이시 단수이구", "lat": 25.1746, "lon": 121.4383, "note": "피아노 선율을 따라 시간을 넘나들던 붉은 벽돌 캠퍼스와 자전거 길"},
        {"id": "tp-hear", "ko": "청설", "en": "Hear Me", "year": 2009, "lang": "zh", "spot": "시먼딩 & 다안삼림공원", "area": "완화구·다안구", "lat": 25.0422, "lon": 121.5081, "note": "티엔커와 양양이 수어로 마음을 나누던 타이베이 여름 거리와 야시장"},
        {"id": "tp-mambo", "ko": "밀레니엄 맘보", "en": "Millennium Mambo", "year": 2001, "lang": "zh", "spot": "중산 육교 & 타이베이 심야 클럽가", "area": "타이베이·지룽", "lat": 25.0525, "lon": 121.5208, "note": "서기가 슬로우 모션으로 푸른 육교를 걸어가는 오프닝 롱테이크"},
        {"id": "tp-lucy", "ko": "루시", "en": "Lucy", "year": 2014, "lang": "en", "spot": "타이베이 101 & 리젠트 호텔·용산사", "area": "신이구·완화구", "lat": 25.0339, "lon": 121.5645, "note": "루시의 각성이 시작되는 타이베이 도심과 101 빌딩 스카이라인"},
        {"id": "tp-dragon", "ko": "안녕, 용문객잔", "en": "Goodbye, Dragon Inn", "year": 2003, "lang": "zh", "spot": "융허 옛 푸허 대극장 일대", "area": "신베이시 융허구", "lat": 25.0082, "lon": 121.5180, "note": "폐관 전날 밤 빗속의 낡은 단관 극장을 담아낸 차이밍량의 걸작"},
    ],
    "파리": [
        {"id": "pr-before", "ko": "비포 선셋", "en": "Before Sunset", "year": 2004, "lang": "en", "spot": "셰익스피어 앤 컴퍼니 서점 & 생마르탱 운하", "area": "파리 5구", "lat": 48.8526, "lon": 2.3471, "note": "9년 만에 재회한 제시와 셀린이 80분간 파리를 걸으며 나누던 대화"},
        {"id": "pr-breathless", "ko": "네 멋대로 해라", "en": "Breathless", "year": 1960, "lang": "fr", "spot": "샹젤리제 거리 & 몽파르나스 카페", "area": "파리 8구", "lat": 48.8698, "lon": 2.3075, "note": "장뤽 고다르가 핸드헬드로 찍어낸 누벨바그의 탄생지"},
        {"id": "pr-inception", "ko": "인셉션", "en": "Inception", "year": 2010, "lang": "en", "spot": "비르아켐 다리 (Pont de Bir-Hakeim)", "area": "파리 15구", "lat": 48.8556, "lon": 2.2877, "note": "거울이 무한히 펼쳐지며 꿈의 건축을 설명하던 철교 회랑"},
        {"id": "pr-amelie", "ko": "아멜리에", "en": "Amélie", "year": 2001, "lang": "fr", "spot": "몽마르트 카페 데 되 물랭", "area": "파리 18구", "lat": 48.8849, "lon": 2.3336, "note": "몽마르트 언덕 아래 아멜리에가 일하던 따뜻한 붉은 카페"},
        {"id": "pr-midnight", "ko": "미드나잇 인 파리", "en": "Midnight in Paris", "year": 2011, "lang": "en", "spot": "생테티엔 뒤 몽 성당 계단", "area": "파리 5구", "lat": 48.8465, "lon": 2.3481, "note": "자정 종이 울리면 1920년대 클래식 푸조가 도착하던 돌계단"},
        {"id": "pr-cleo", "ko": "클레오 from 5 to 7", "en": "Cléo from 5 to 7", "year": 1962, "lang": "fr", "spot": "몽수리 공원 & 르 돔 카페", "area": "파리 14구", "lat": 48.8223, "lon": 2.3383, "note": "아녜스 바르다가 실시간 두 시간 동안 파리의 빛과 인물을 쫓은 산책"},
    ],
    "런던": [
        {"id": "ld-notting", "ko": "노팅 힐", "en": "Notting Hill", "year": 1999, "lang": "en", "spot": "포토벨로 로드 & 더 노팅힐 북숍", "area": "켄싱턴·노팅힐", "lat": 51.5152, "lon": -0.2054, "note": "윌리엄의 여행 서점과 사계절이 한 롱테이크로 흐르던 마켓 거리"},
        {"id": "ld-hp1", "ko": "해리 포터와 마법사의 돌", "en": "Harry Potter and the Philosopher's Stone", "year": 2001, "lang": "en", "spot": "킹스크로스역 9와 3/4 승강장 & 리든홀 마켓", "area": "캠든·시티오브런던", "lat": 51.5308, "lon": -0.1238, "note": "호그와트 급행열차를 타던 벽돌 기둥과 다이애건 앨리 입구"},
        {"id": "ld-skyfall", "ko": "007 스카이폴", "en": "Skyfall", "year": 2012, "lang": "en", "spot": "내셔널 갤러리 & 화이트홀 옥상", "area": "웨스트민스터", "lat": 51.5089, "lon": -0.1283, "note": "제임스 본드와 Q가 터너의 명화 앞에서 처음 조우하던 미술관"},
        {"id": "ld-abouttime", "ko": "어바웃 타임", "en": "About Time", "year": 2013, "lang": "en", "spot": "마이다 베일역 & 소호 단 르 누아르", "area": "웨스트민스터·소호", "lat": 51.5298, "lon": -0.1856, "note": "팀과 메리가 시간을 되돌리며 사랑을 키워 가던 런던 지하철역과 거리"},
        {"id": "ld-loveactually", "ko": "러브 액츄얼리", "en": "Love Actually", "year": 2003, "lang": "en", "spot": "사우스뱅크 템스강 벤치 & 세인트루크 뮤즈", "area": "램버스·노팅힐", "lat": 51.5055, "lon": -0.1144, "note": "크리스마스의 런던 스케치북 고백과 템스강변의 대화"},
        {"id": "ld-closer", "ko": "클로저", "en": "Closer", "year": 2004, "lang": "en", "spot": "포스트맨스 파크 기념 타일 벽", "area": "시티오브런던", "lat": 51.5169, "lon": -0.0977, "note": "앨리스 에어스의 이름에 얽힌 마지막 진실이 드러나는 조용한 공원"},
        {"id": "ld-paddington", "ko": "패딩턴", "en": "Paddington", "year": 2014, "lang": "en", "spot": "패딩턴역 & 찰콧 크레센트 파스텔 주택가", "area": "웨스트민스터·프림로즈힐", "lat": 51.5154, "lon": -0.1755, "note": "페루에서 온 작은 곰이 브라운 가족을 처음 만난 런던 기차역"},
    ],
    "뉴욕": [
        {"id": "ny-taxi", "ko": "택시 드라이버", "en": "Taxi Driver", "year": 1976, "lang": "en", "spot": "타임스퀘어 & 이스트빌리지 심야 거리", "area": "맨해튼 미드타운", "lat": 40.7580, "lon": -73.9855, "note": "김이 피어오르는 1970년대 맨해튼의 밤을 배회하던 노란 택시"},
        {"id": "ny-past", "ko": "패스트 라이브즈", "en": "Past Lives", "year": 2023, "lang": "en", "spot": "매디슨 스퀘어 파크 & 이스트 빌리지 바", "area": "맨해튼", "lat": 40.7420, "lon": -73.9875, "note": "12년의 세월을 건너 뉴욕의 벤치에서 다시 마주한 두 사람"},
        {"id": "ny-joker", "ko": "조커", "en": "Joker", "year": 2019, "lang": "en", "spot": "브롱크스 167번가 계단 (Joker Stairs)", "area": "브롱크스", "lat": 40.8359, "lon": -73.9239, "note": "아서 플렉이 춤을 추며 내려오던 가파른 도시 계단"},
        {"id": "ny-tiffany", "ko": "티파니에서 아침을", "en": "Breakfast at Tiffany's", "year": 1961, "lang": "en", "spot": "5번가 티파니 플래그십 스토어", "area": "맨해튼 미드타운", "lat": 40.7627, "lon": -73.9738, "note": "새벽 5번가 쇼윈도 앞에서 크루아상을 먹던 홀리 골라이틀리"},
        {"id": "ny-harry", "ko": "해리가 샐리를 만났을 때", "en": "When Harry Met Sally...", "year": 1989, "lang": "en", "spot": "카츠 델리카테슨 & 워싱턴 스퀘어 아치", "area": "로어 이스트 사이드", "lat": 40.7222, "lon": -73.9874, "note": "뉴욕 최고의 로맨틱 코미디 명대사가 탄생한 유서 깊은 델리"},
        {"id": "ny-manhattan", "ko": "맨해튼", "en": "Manhattan", "year": 1979, "lang": "en", "spot": "서튼 플레이스 퀸스보로 브리지 벤치", "area": "맨해튼 미드타운 이스트", "lat": 40.7587, "lon": -73.9597, "note": "새벽빛 퀸스보로 다리를 바라보던 흑백 시네마스코프 포스터의 벤치"},
    ],
    "로마": [
        {"id": "rm-holiday", "ko": "로마의 휴일", "en": "Roman Holiday", "year": 1953, "lang": "en", "spot": "스페인 계단 & 진실의 입", "area": "로마 중심가", "lat": 41.9058, "lon": 12.4823, "note": "앤 공주가 젤라토를 먹으며 앉아 있던 스페인 광장과 베스파 질주 코스"},
        {"id": "rm-dolce", "ko": "달콤한 인생", "en": "La Dolce Vita", "year": 1960, "lang": "it", "spot": "트레비 분수 & 비아 베네토", "area": "트레비 지구", "lat": 41.9009, "lon": 12.4833, "note": "펠리니의 흑백 프레임 속 새벽 트레비 분수의 전설적인 시퀀스"},
        {"id": "rm-bicycle", "ko": "자전거 도둑", "en": "Bicycle Thieves", "year": 1948, "lang": "it", "spot": "포르타 포르테세 시장 & 트라스테베레", "area": "트라스테베레", "lat": 41.8842, "lon": 12.4737, "note": "전후 로마의 빗속 시장 골목을 헤매던 이탈리아 네오리얼리즘의 정수"},
        {"id": "rm-beauty", "ko": "그레이트 뷰티", "en": "The Great Beauty", "year": 2013, "lang": "it", "spot": "콜로세움 테라스 & 나보나 광장", "area": "첸트로 스토리코", "lat": 41.8902, "lon": 12.4922, "note": "젭 감바르델라의 시선으로 포착한 로마의 화려하고 공허한 새벽"},
        {"id": "rm-angels", "ko": "천사와 악마", "en": "Angels & Demons", "year": 2009, "lang": "en", "spot": "판테온 & 산탄젤로 성", "area": "로마 중심가", "lat": 41.8986, "lon": 12.4769, "note": "로마 성당과 광장의 조각상 단서를 따라 질주하는 미스터리 동선"},
        {"id": "rm-ripley", "ko": "리플리", "en": "The Talented Mr. Ripley", "year": 1999, "lang": "en", "spot": "나보나 광장 & 카페 산테우스타키오", "area": "로마 중심가", "lat": 41.8992, "lon": 12.4731, "note": "1950년대 로마 광장의 햇살과 재즈가 흐르던 심리 스릴러 무대"},
    ],
    "LA": [
        {"id": "la-lalaland", "ko": "라라랜드", "en": "La La Land", "year": 2016, "lang": "en", "spot": "그리피스 천문대 & 엔젤스 플라이트", "area": "그리피스 파크·다운타운", "lat": 34.1184, "lon": -118.3004, "note": "보랏빛 LA 야경 아래 미아와 세바스찬이 춤추던 언덕과 철도"},
        {"id": "la-mulholland", "ko": "멀홀랜드 드라이브", "en": "Mulholland Drive", "year": 2001, "lang": "en", "spot": "멀홀랜드 드라이브 전망대 & 할리우드 힐스", "area": "할리우드 힐스", "lat": 34.1322, "lon": -118.3688, "note": "데이비드 린치가 꿈과 악몽의 할리우드를 펼쳐 놓은 야간 도로"},
        {"id": "la-bladerunner", "ko": "블레이드 러너", "en": "Blade Runner", "year": 1982, "lang": "en", "spot": "브래드버리 빌딩 (Bradbury Building)", "area": "LA 다운타운", "lat": 34.0505, "lon": -118.2478, "note": "빗방울과 탐조등이 교차하던 2019년 네오누아르의 철제 아트리움"},
        {"id": "la-drive", "ko": "드라이브", "en": "Drive", "year": 2011, "lang": "en", "spot": "LA 리버 수로 & 6번가 다리", "area": "다운타운 이스트", "lat": 34.0397, "lon": -118.2275, "note": "신스웨이브 음악과 함께 도심을 미끄러지듯 달리던 야간 주행 무대"},
        {"id": "la-ouatih", "ko": "원스 어폰 어 타임... 인 할리우드", "en": "Once Upon a Time... in Hollywood", "year": 2019, "lang": "en", "spot": "할리우드 대로 & 무소 앤 프랭크 그릴", "area": "할리우드", "lat": 34.1016, "lon": -118.3347, "note": "1969년 할리우드의 황금기를 고스란히 되살려 낸 거리와 노포 레스토랑"},
        {"id": "la-500days", "ko": "500일의 썸머", "en": "500 Days of Summer", "year": 2009, "lang": "en", "spot": "엔젤스 놀 공원 벤치 & 그랜드 센트럴 마켓", "area": "LA 다운타운", "lat": 34.0510, "lon": -118.2506, "note": "톰이 LA 스카이라인을 내려다보며 사랑의 계절을 회상하던 벤치"},
        {"id": "la-heat", "ko": "히트", "en": "Heat", "year": 1995, "lang": "en", "spot": "다운타운 5번가 & 사우스 피게로아", "area": "LA 다운타운", "lat": 34.0518, "lon": -118.2554, "note": "영화사 최고의 도심 시가전 사운드가 울려 퍼진 마천루 도로"},
    ],
    "베를린": [
        {"id": "bl-wings", "ko": "베를린 천사의 시", "en": "Wings of Desire", "year": 1987, "lang": "de", "spot": "전승기념탑(지크조일레) & 베를린 주립도서관", "area": "티어가르텐", "lat": 52.5145, "lon": 13.3501, "note": "천사 다미엘이 회색빛 분단 베를린을 내려다보며 인간의 목소리를 듣던 탑"},
        {"id": "bl-lola", "ko": "롤라 런", "en": "Run Lola Run", "year": 1998, "lang": "de", "spot": "오버바움 다리 (Oberbaumbrücke)", "area": "크로이츠베르크·프리드리히스하인", "lat": 52.5018, "lon": 13.4457, "note": "빨간 머리 롤라가 20분의 시간을 뚫고 전력 질주하던 붉은 벽돌 다리"},
        {"id": "bl-lives", "ko": "타인의 삶", "en": "The Lives of Others", "year": 2006, "lang": "de", "spot": "카를 마르크스 알레 & 슈타지 박물관", "area": "미테·리히텐베르크", "lat": 52.5178, "lon": 13.4418, "note": "1984년 동베를린의 도청과 침묵, 그리고 예술가의 선율이 깃든 거리"},
        {"id": "bl-lenin", "ko": "굿바이 레닌", "en": "Good Bye, Lenin!", "year": 2003, "lang": "de", "spot": "알렉산더 광장 TV 타워 & 카를 마르크스 알레", "area": "미테", "lat": 52.5219, "lon": 13.4132, "note": "장벽 붕괴 직후 어머니를 위해 동독을 지키려던 아들의 거리"},
        {"id": "bl-bourne", "ko": "본 슈프리머시", "en": "The Bourne Supremacy", "year": 2004, "lang": "en", "spot": "알렉산더 광장 & 프리드리히슈트라세역", "area": "미테", "lat": 52.5203, "lon": 13.3870, "note": "제이슨 본의 치밀한 베를린 추격전과 광장 시계탑 장면"},
        {"id": "bl-victoria", "ko": "빅토리아", "en": "Victoria", "year": 2015, "lang": "de", "spot": "크로이츠베르크 & 미테 심야 골목", "area": "크로이츠베르크", "lat": 52.5065, "lon": 13.3903, "note": "단 한 번의 138분 원테이크로 새벽 베를린을 관통한 걸작"},
    ],
    "빈": [
        {"id": "vn-before", "ko": "비포 선라이즈", "en": "Before Sunrise", "year": 1995, "lang": "en", "spot": "프라터 대관람차 · 알베르티나 · 클라이네스 카페", "area": "빈 1구·2구", "lat": 48.2167, "lon": 16.3959, "note": "제시와 셀린이 하룻밤 동안 트램을 타고 걸으며 사랑에 빠지던 빈의 명소들"},
        {"id": "vn-thirdman", "ko": "제3의 사나이", "en": "The Third Man", "year": 1949, "lang": "en", "spot": "프라터 대관람차 & 빈 중앙묘지 가로수길", "area": "빈 2구·11구", "lat": 48.2165, "lon": 16.3962, "note": "전후 빈의 흑백 그림자와 해리 라임의 뻐꾸기 시계 대사가 울려 퍼진 관람차"},
        {"id": "vn-amadeus", "ko": "아마데우스", "en": "Amadeus", "year": 1984, "lang": "en", "spot": "쇤브룬 궁전 & 빈 구시가지", "area": "빈 13구", "lat": 48.1845, "lon": 16.3122, "note": "모차르트와 살리에리의 천재성과 질투가 교차하던 제국 수도의 무대"},
        {"id": "vn-mi5", "ko": "미션 임파서블: 로그네이션", "en": "Mission: Impossible - Rogue Nation", "year": 2015, "lang": "en", "spot": "빈 국립 오페라 극장 (Wiener Staatsoper)", "area": "빈 1구", "lat": 48.2033, "lon": 16.3691, "note": "투란도트 공연 도중 무대 위 캣워크에서 펼쳐진 긴박한 암살 저지 시퀀스"},
        {"id": "vn-pianist", "ko": "피아니스트", "en": "The Piano Teacher", "year": 2001, "lang": "fr", "spot": "빈 국립음악원 & 링슈트라세", "area": "빈 3구", "lat": 48.2016, "lon": 16.3765, "note": "미하엘 하네케가 차가운 빈의 클래식 권위 속 욕망을 해부한 공간"},
    ],
}

_ATLAS_GENERIC_COUNTRIES = frozenset((
    "대한민국", "한국", "south korea", "korea", "일본", "japan", "미국", "united states",
    "united states of america", "프랑스", "france", "영국", "united kingdom", "이탈리아", "italy",
    "독일", "germany", "중국", "china", "스페인", "spain", "캐나다", "canada",
))


def _ensure_atlas_region_table():
    global _ATLAS_REGION_DB_OK
    if _ATLAS_REGION_DB_OK:
        return True
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS atlas_region_cache ("
                    "  cache_key TEXT PRIMARY KEY,"
                    "  payload JSONB NOT NULL,"
                    "  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
                    ")"
                )
                # 구버전 v1/v2 캐시(오매칭 또는 0편 빈 결과 포함) 1회 자동 정리!
                cur.execute("DELETE FROM atlas_region_cache WHERE cache_key LIKE 'v1|%' OR cache_key LIKE 'v2|%'")
            conn.commit()
        _ATLAS_REGION_DB_OK = True
        return True
    except Exception:
        return False


def _resolve_region_center(query_raw):
    """프리셋 허브 매칭 또는 OpenStreetMap Nominatim으로 전 세계 어떤 도시/지역이든 좌표·영문명·QID 해결."""
    q = str(query_raw or "").strip()
    if not q:
        return dict(_ATLAS_HUBS["부산"])
    ql = q.lower()
    for hk, hinfo in _ATLAS_HUBS.items():
        if ql == hk.lower() or ql == hinfo["en"].lower() or ql.replace("시", "") == hk.lower():
            return dict(hinfo)

    try:
        r = _TMDB_PROXY_SESSION.get(
            "https://nominatim.openstreetmap.org/search",
            params={"q": q, "format": "jsonv2", "limit": "1", "extratags": "1", "namedetails": "1", "accept-language": "ko,en"},
            headers={"User-Agent": "FilmicArchive/1.0 (https://filmicarchive-server.onrender.com)"},
            timeout=3.2,
        )
        if r.ok:
            arr = r.json() or []
            if arr:
                top = arr[0]
                lat = float(top.get("lat") or 0)
                lon = float(top.get("lon") or 0)
                ext = top.get("extratags") or {}
                nd = top.get("namedetails") or {}
                qid = str(ext.get("wikidata") or "").strip()
                disp = str(nd.get("name:ko") or top.get("name") or q).strip()
                en_name = str(nd.get("name:en") or nd.get("int_name") or top.get("name") or q).strip()
                addr_parts = [p.strip() for p in str(top.get("display_name") or "").split(",") if p.strip()]
                country = addr_parts[-1] if len(addr_parts) >= 2 else ""
                bb = top.get("boundingbox") or []
                span = 0.22
                if len(bb) == 4:
                    try:
                        dlat = abs(float(bb[1]) - float(bb[0]))
                        dlon = abs(float(bb[3]) - float(bb[2]))
                        span = max(0.12, min(1.4, max(dlat, dlon) * 0.7))
                    except Exception:
                        pass
                rad_km = max(14, min(55, int(span * 85)))
                return {
                    "name": disp, "en": en_name, "country": country,
                    "lat": lat, "lon": lon, "qid": qid,
                    "radius_km": rad_km, "zoom_deg": round(span, 3),
                }
    except Exception:
        pass
    return None


def _fetch_wikidata_region_films(hub, radius_km=22, limit=30):
    """초고속 Wikidata SPARQL(v364): 타임아웃 주범 `P31/P279*` 제거!
       `wdt:P4947`(TMDB 영화 ID) 자체로 영화만 필터링해 런던·파리·뉴욕도 ~0.4초 내 즉시 반환."""
    lat = float(hub["lat"])
    lon = float(hub["lon"])
    qid = str(hub.get("qid") or "").strip()
    rad = max(8, min(80, int(radius_km or hub.get("radius_km") or 22)))

    # 1) 좌표 반경 내 구체적 장소(P915) 촬영 영화 (P31/P279* 제거 -> 50배 이상 빠름!)
    sparql_geo = f"""
SELECT ?film ?filmLabel ?tmdb ?year ?locLabel ?coord WHERE {{
  SERVICE wikibase:around {{
    ?loc wdt:P625 ?coord .
    bd:serviceParam wikibase:center "Point({lon:.4f} {lat:.4f})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "{rad}" .
  }}
  ?film wdt:P915 ?loc .
  ?film wdt:P4947 ?tmdb .
  OPTIONAL {{ ?film wdt:P577 ?pub . BIND(YEAR(?pub) AS ?year) }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "ko,en" . }}
}}
LIMIT {limit}
"""

    # 2) 도시 QID 직접 연결 영화 (UNION/P131 제거로 런던/뉴욕/파리 타임아웃 원천 차단!)
    sparql_city = ""
    if qid and re.match(r"^Q\d+$", qid):
        sparql_city = f"""
SELECT ?film ?filmLabel ?tmdb ?year WHERE {{
  ?film wdt:P915 wd:{qid} .
  ?film wdt:P4947 ?tmdb .
  OPTIONAL {{ ?film wdt:P577 ?pub . BIND(YEAR(?pub) AS ?year) }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "ko,en" . }}
}}
LIMIT {limit}
"""

    def _run_sparql(q_str):
        if not q_str:
            return []
        try:
            r = _TMDB_PROXY_SESSION.get(
                "https://query.wikidata.org/sparql",
                params={"format": "json", "query": q_str},
                headers={
                    "User-Agent": "FilmicArchive/1.0 (https://filmicarchive-server.onrender.com)",
                    "Accept": "application/sparql-results+json",
                },
                timeout=3.8,
            )
            if not r.ok:
                return []
            return ((r.json() or {}).get("results") or {}).get("bindings") or []
        except Exception:
            return []

    f_geo = _CUR_RESOLVE_POOL.submit(_run_sparql, sparql_geo)
    f_city = _CUR_RESOLVE_POOL.submit(_run_sparql, sparql_city) if sparql_city else None
    rows = []
    try:
        rows.extend(f_geo.result(timeout=4.0) or [])
    except Exception:
        pass
    if f_city:
        try:
            rows.extend(f_city.result(timeout=4.0) or [])
        except Exception:
            pass

    out = []
    seen_tids = set()
    wkt_re = re.compile(r"Point\(\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*\)", re.I)

    for b in rows:
        try:
            tid_s = str((b.get("tmdb") or {}).get("value") or "").strip()
            if not tid_s.isdigit():
                continue
            tid = int(tid_s)
            if tid <= 0 or tid in seen_tids:
                continue
            title_lbl = str((b.get("filmLabel") or {}).get("value") or "").strip()
            if not title_lbl or re.match(r"^Q\d+$", title_lbl):
                continue
            loc_lbl = str((b.get("locLabel") or {}).get("value") or hub["name"]).strip()
            if re.match(r"^Q\d+$", loc_lbl) or loc_lbl.lower() in _ATLAS_GENERIC_COUNTRIES:
                loc_lbl = hub["name"]
            yr_s = str((b.get("year") or {}).get("value") or "").strip()[:4]
            yr = int(yr_s) if yr_s.isdigit() else 0

            coord_s = str((b.get("coord") or {}).get("value") or "")
            m_pt = wkt_re.search(coord_s)
            if m_pt:
                plon, plat = float(m_pt.group(1)), float(m_pt.group(2))
            else:
                plat, plon = lat, lon

            if abs(plat - lat) < 0.0025 and abs(plon - lon) < 0.0025:
                ang = ((tid * 137.508) % 360.0) * (3.14159265 / 180.0)
                dist_deg = 0.007 + ((tid % 14) * 0.0018)
                plat = lat + math.sin(ang) * dist_deg * 0.72
                plon = lon + math.cos(ang) * dist_deg

            seen_tids.add(tid)
            out.append({
                "id": f"wd-{tid}",
                "tmdb": tid,
                "ko": title_lbl,
                "en": title_lbl,
                "wd_label": title_lbl,
                "year": yr,
                "lang": "",
                "spot": loc_lbl,
                "area": hub["name"],
                "lat": round(plat, 5),
                "lon": round(plon, 5),
                "note": f"Wikidata 실측 촬영지 · {loc_lbl}",
                "source": "wikidata",
            })
        except Exception:
            continue
    return out


def _fetch_tmdb_city_keyword_films(hub, key, exclude_tids=None, limit=14):
    """전 세계 임의 도시 보강 엔진(v364): Wikidata 데이터가 희박한 도시(전주·타이베이·오사카·베니스 등)에서도
       TMDB 지역 키워드(/search/keyword -> /discover/movie)로 검증된 지역 배경·촬영작을 자동 확보!"""
    if not key or not hub:
        return []
    en_city = str(hub.get("en") or hub.get("name") or "").strip()
    if len(en_city) < 2:
        return []
    ex = set(exclude_tids or ())
    try:
        dk = _cur_tmdb_get("search/keyword", {"query": en_city, "page": "1"}, key, 2.0) or {}
        kw_rows = dk.get("results") or []
        el = en_city.lower()
        # 정확히 그 도시를 가리키는 키워드만 선별 (예: "london, england", "taipei, taiwan", "osaka, japan", "venice, italy")
        good_kids = []
        for kr in kw_rows[:12]:
            kn = str(kr.get("name") or "").strip().lower()
            kid = int(kr.get("id") or 0)
            if not kid:
                continue
            if kn == el or kn.startswith(el + ",") or kn.startswith(el + " ") or kn.endswith(" " + el):
                good_kids.append(kid)
                if len(good_kids) >= 3:
                    break
        if not good_kids:
            return []

        dm = _cur_tmdb_get(
            "discover/movie",
            {
                "language": "ko-KR",
                "include_adult": "false",
                "include_video": "false",
                "with_keywords": "|".join(str(k) for k in good_kids),
                "sort_by": "vote_count.desc",
                "vote_count.gte": "25",
                "page": "1",
            },
            key,
            2.4,
        ) or {}
        m_rows = dm.get("results") or []
    except Exception:
        return []

    lat = float(hub["lat"])
    lon = float(hub["lon"])
    out = []
    for row in m_rows:
        tid = int((row or {}).get("id") or 0)
        pp = str((row or {}).get("poster_path") or "")
        if tid <= 0 or tid in ex or not pp:
            continue
        yr_s = str(row.get("release_date") or "")[:4]
        yr = int(yr_s) if yr_s.isdigit() else 0
        # 도시 중심 일대에 겹치지 않게 고르게 배치
        ang = ((tid * 137.508) % 360.0) * (3.14159265 / 180.0)
        dist_deg = 0.008 + ((tid % 16) * 0.0020)
        plat = lat + math.sin(ang) * dist_deg * 0.72
        plon = lon + math.cos(ang) * dist_deg
        ex.add(tid)
        out.append({
            "id": f"tk-{tid}",
            "tmdb": tid,
            "ko": str(row.get("title") or row.get("original_title") or ""),
            "en": str(row.get("original_title") or row.get("title") or ""),
            "year": yr,
            "poster": f"https://image.tmdb.org/t/p/w342{pp}",
            "vote": round(float(row.get("vote_average") or 0), 1),
            "overview": str(row.get("overview") or "")[:120],
            "spot": f"{hub['name']} 도심 로케이션",
            "area": hub["name"],
            "lat": round(plat, 5),
            "lon": round(plon, 5),
            "note": f"TMDB {hub['name']} 배경·촬영작",
            "source": "tmdb_kw",
        })
        if len(out) >= limit:
            break
    return out


def _atlas_title_compatible(expected_lbl, tmdb_title, tmdb_orig):
    """Wikidata 라벨과 TMDB 제목이 같은 영화를 가리키는지 교차 검증 (잘못된 P4947 TMDB ID 차단!)."""
    el = _cur_norm(expected_lbl)
    if not el or len(el) < 2:
        return True
    t1 = _cur_norm(tmdb_title)
    t2 = _cur_norm(tmdb_orig)
    if el in (t1, t2) or (len(el) >= 3 and (el in t1 or el in t2 or t1 in el or t2 in el)):
        return True
    el_is_ascii = bool(re.fullmatch(r"[a-z0-9]+", el))
    t1_is_ascii = bool(re.fullmatch(r"[a-z0-9]+", t1))
    t2_is_ascii = bool(re.fullmatch(r"[a-z0-9]+", t2))
    if el_is_ascii and not (t1_is_ascii or t2_is_ascii):
        return True
    if not el_is_ascii and (t1_is_ascii and t2_is_ascii):
        return True
    el_toks = set(re.findall(r"[가-힣]{2,}|[a-z0-9]{3,}", str(expected_lbl or "").lower()))
    tm_toks = set(re.findall(r"[가-힣]{2,}|[a-z0-9]{3,}", (str(tmdb_title or "") + " " + str(tmdb_orig or "")).lower()))
    if el_toks and tm_toks and not (el_toks & tm_toks):
        return False
    return True


def _resolve_verified_atlas_spots(anchors, wd_spots, key):
    """Zero-Trust 단일 패스 병렬 검증 엔진:
       - 큐레이션 앵커: 하드코딩 ID 없이 (연도·한국어제목·영문제목·원어)로 TMDB 정확 매칭!
       - Wikidata 항목: TMDB 조회 후 연도(±2년)·제목 교차검증 통과작만 채택, 오매칭 P4947 자동 폐기!"""
    if not key:
        return list(anchors)

    def _resolve_curated(sp):
        entry = [int(sp.get("year") or 0), sp.get("ko") or "", sp.get("en") or "", 0, sp.get("lang") or ""]
        norm = _cur_resolve_one(entry, key)
        out = dict(sp)
        if isinstance(norm, dict) and norm.get("id"):
            out["tmdb"] = int(norm["id"])
            if norm.get("poster_path"):
                out["poster"] = f"https://image.tmdb.org/t/p/w342{norm['poster_path']}"
            if norm.get("vote_average"):
                out["vote"] = round(float(norm["vote_average"]), 1)
            if norm.get("original_title") and not out.get("en"):
                out["en"] = str(norm["original_title"])
        else:
            out["tmdb"] = 0
        return out

    wd_tids = [int(s["tmdb"]) for s in wd_spots if int(s.get("tmdb") or 0) > 0]
    meta_db = _film_meta_get_many(wd_tids) if wd_tids else {}

    def _verify_wd(sp):
        tid = int(sp.get("tmdb") or 0)
        if tid <= 0:
            return None
        wd_yr = int(sp.get("year") or 0)
        wd_lbl = str(sp.get("wd_label") or sp.get("ko") or "")
        m_hit = meta_db.get(tid)
        if m_hit:
            tm_yr = int(m_hit.get("year") or 0)
            tm_ko = str(m_hit.get("ko") or "")
            tm_en = str(m_hit.get("en") or "")
            pp = str(m_hit.get("poster_path") or "")
            vt = float(m_hit.get("imdb") or 0)
            if not pp:
                return None
            if wd_yr and tm_yr and abs(tm_yr - wd_yr) > 2:
                return None
            if not _atlas_title_compatible(wd_lbl, tm_ko, tm_en):
                return None
            out = dict(sp)
            out["ko"] = tm_ko or out["ko"]
            out["en"] = tm_en or out["en"]
            out["year"] = tm_yr or wd_yr
            out["poster"] = f"https://image.tmdb.org/t/p/w342{pp}"
            out["vote"] = round(vt, 1)
            out.pop("wd_label", None)
            return out

        d = _cur_tmdb_get(f"movie/{tid}", {"language": "ko-KR"}, key, 2.2)
        if not isinstance(d, dict) or not d.get("id"):
            return None
        pp = str(d.get("poster_path") or "")
        if not pp or int(d.get("vote_count") or 0) < 8:
            return None
        yr_s = str(d.get("release_date") or "")[:4]
        tm_yr = int(yr_s) if yr_s.isdigit() else 0
        tm_ko = str(d.get("title") or d.get("original_title") or "").strip()
        tm_en = str(d.get("original_title") or tm_ko).strip()
        if wd_yr and tm_yr and abs(tm_yr - wd_yr) > 2:
            return None
        if not _atlas_title_compatible(wd_lbl, tm_ko, tm_en):
            return None
        out = dict(sp)
        out["ko"] = tm_ko or out["ko"]
        out["en"] = tm_en or out["en"]
        out["year"] = tm_yr or wd_yr
        out["poster"] = f"https://image.tmdb.org/t/p/w342{pp}"
        out["vote"] = round(float(d.get("vote_average") or 0), 1)
        ov = str(d.get("overview") or "").strip()[:120]
        if ov:
            out["overview"] = ov
        out.pop("wd_label", None)
        return out

    f_cur = [_CUR_RESOLVE_POOL.submit(_resolve_curated, sp) for sp in anchors]
    f_wd  = [_CUR_RESOLVE_POOL.submit(_verify_wd, sp) for sp in wd_spots[:24]]

    verified_cur = []
    seen_tids = set()
    for fut in f_cur:
        try:
            r = fut.result(timeout=3.0)
            if r:
                tid = int(r.get("tmdb") or 0)
                if tid > 0:
                    seen_tids.add(tid)
                verified_cur.append(r)
        except Exception:
            pass

    verified_wd = []
    try:
        for fut in _cur_cf.as_completed(f_wd, timeout=2.8):
            try:
                r = fut.result()
                if not r:
                    continue
                tid = int(r.get("tmdb") or 0)
                if tid > 0 and tid in seen_tids:
                    continue
                if tid > 0:
                    seen_tids.add(tid)
                verified_wd.append(r)
            except Exception:
                pass
    except _cur_cf.TimeoutError:
        pass

    verified_wd.sort(key=lambda x: -(float(x.get("vote") or 0)))
    return (verified_cur + verified_wd)[:34]


@app.route("/api/atlas/region-films", methods=["GET", "POST"])
def api_atlas_region_films():
    """지역 선택형 성지순례 3D API (16개 도시 앵커 + 초고속 Wikidata + TMDB 지역 키워드 보강 · v364)."""
    body = request.get_json(silent=True) if request.method == "POST" else {}
    body = body if isinstance(body, dict) else {}
    q = str(body.get("region") or request.args.get("region") or "부산").strip()[:60]
    try:
        rad_override = int(body.get("radius_km") or request.args.get("radius_km") or 0)
    except Exception:
        rad_override = 0

    hub = _resolve_region_center(q)
    if not hub:
        return jsonify({"ok": False, "error": f"'{q}' 지역의 좌표를 찾지 못했습니다. 도시나 지역 이름으로 다시 검색해 주세요."}), 404

    rad = max(10, min(75, rad_override if rad_override > 0 else int(hub.get("radius_km") or 22)))
    ck = f"v3|{hub['name'].lower()}|{round(hub['lat'], 2)}|{round(hub['lon'], 2)}|{rad}"
    now = _time.monotonic()

    def _send_payload(pl, cacheable=True):
        raw = json.dumps(pl, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        etag = '"' + _hashlib.md5(raw).hexdigest()[:16] + '"'
        if request.method == "GET" and request.headers.get("If-None-Match") == etag:
            r304 = Response(status=304)
            r304.headers["ETag"] = etag
            r304.headers["Cache-Control"] = "public, max-age=600"
            return r304
        ae = (request.headers.get("Accept-Encoding") or "").lower()
        if "gzip" in ae and len(raw) >= 512:
            gz = _gzip.compress(raw, compresslevel=5)
            resp = Response(gz, status=200, mimetype="application/json")
            resp.headers["Content-Encoding"] = "gzip"
            resp.headers["Content-Length"] = str(len(gz))
        else:
            resp = Response(raw, status=200, mimetype="application/json")
            resp.headers["Content-Length"] = str(len(raw))
        resp.headers["ETag"] = etag
        resp.headers["Vary"] = "Accept-Encoding"
        resp.headers["Cache-Control"] = "public, max-age=600, stale-while-revalidate=3600" if cacheable else "no-store"
        return resp

    # 1) RAM 캐시 즉시 조회 (~1ms)
    with _ATLAS_REGION_LOCK:
        hit = _ATLAS_REGION_CACHE.get(ck)
        if hit and hit[0] > now:
            return _send_payload(hit[1], True)

    # 2) PostgreSQL v3 영구 캐시 조회 (~5ms)
    if _ensure_atlas_region_table():
        try:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT payload FROM atlas_region_cache WHERE cache_key = %s", (ck,))
                    row = cur.fetchone()
            if row and row[0]:
                pl = json.loads(row[0]) if isinstance(row[0], str) else row[0]
                if isinstance(pl, dict) and pl.get("ok") and len(pl.get("spots") or []) >= 2:
                    with _ATLAS_REGION_LOCK:
                        _ATLAS_REGION_CACHE[ck] = (now + 43200.0, pl)
                    return _send_payload(pl, True)
        except Exception:
            pass

    # 3) 3계층 동시 병렬 실행: (A) 로컬 정밀 앵커 + (B) 초고속 Wikidata SPARQL + (C) TMDB 지역 키워드 보강!
    anchors = [dict(s, source="curated") for s in _ATLAS_ANCHOR_SPOTS.get(hub["name"], [])]
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()

    f_wd_q = _CUR_SUB_POOL.submit(_fetch_wikidata_region_films, hub, rad, 28)
    f_tk_q = _CUR_SUB_POOL.submit(_fetch_tmdb_city_keyword_films, hub, key, set(), 14)

    verified_cur = _resolve_verified_atlas_spots(anchors, [], key) if anchors else []
    try:
        wd_spots = f_wd_q.result(timeout=4.0) or []
    except Exception:
        wd_spots = []
    verified_wd = _resolve_verified_atlas_spots([], wd_spots, key) if wd_spots else []

    seen_tids = set()
    merged = []
    for sp in (verified_cur + verified_wd):
        tid = int(sp.get("tmdb") or 0)
        if tid > 0 and tid in seen_tids:
            continue
        if tid > 0:
            seen_tids.add(tid)
        merged.append(sp)

    # 큐레이션 + Wikidata 합산이 14편 미만이면 TMDB 지역 키워드 영화로 자연스럽게 보강 (전주·타이베이·오사카·베니스 0편 차단!)
    if len(merged) < 14:
        try:
            tk_spots = f_tk_q.result(timeout=2.6) or []
        except Exception:
            tk_spots = []
        for sp in tk_spots:
            tid = int(sp.get("tmdb") or 0)
            if tid > 0 and tid in seen_tids:
                continue
            if tid > 0:
                seen_tids.add(tid)
            merged.append(sp)
            if len(merged) >= 22:
                break

    merged = merged[:34]

    payload = {
        "ok": True,
        "region": {
            "name": hub["name"],
            "en": hub.get("en", hub["name"]),
            "country": hub.get("country", ""),
            "lat": hub["lat"],
            "lon": hub["lon"],
            "qid": hub.get("qid", ""),
            "radius_km": rad,
            "zoom_deg": hub.get("zoom_deg", 0.22),
        },
        "spots": merged,
        "wikidata_count": len(wd_spots),
    }

    has_posters = any(bool(s.get("poster")) for s in merged)
    if len(merged) >= 2 and has_posters:
        with _ATLAS_REGION_LOCK:
            if len(_ATLAS_REGION_CACHE) >= 240:
                _ATLAS_REGION_CACHE.clear()
            _ATLAS_REGION_CACHE[ck] = (now + 43200.0, payload)
        if _ensure_atlas_region_table():
            def _save_pg(k_s, p_s):
                try:
                    with _db_conn() as conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                "INSERT INTO atlas_region_cache (cache_key, payload, updated_at) "
                                "VALUES (%s, %s::jsonb, NOW()) "
                                "ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()",
                                (k_s, json.dumps(p_s, ensure_ascii=False, separators=(",", ":"))),
                            )
                        conn.commit()
                except Exception:
                    pass
            _BG_PREWARM_POOL.submit(_save_pg, ck, payload)

    return _send_payload(payload, bool(len(merged) >= 2 and has_posters))


@app.route("/api/atlas/posters-batch", methods=["POST"])
def api_atlas_posters_batch():
    """성지순례 3D 촬영지 포스터 최대 40편을 1회 병렬 배치 호출로 ~0.3초 만에 일괄 반환!"""
    body = request.get_json(silent=True) or {}
    items = body.get("items") or []
    sz = str(body.get("sz") or "w342").strip()
    if sz not in ("w185", "w342", "w500"):
        sz = "w342"
    out = {}
    futs = {}
    for it in items[:40]:
        if not isinstance(it, dict):
            continue
        sid = str(it.get("id") or "").strip()
        if not sid:
            continue
        raw_q = str(it.get("q") or "").strip()
        en_arg = str(it.get("en") or "").strip()
        yr_s = str(it.get("y") or "").strip()[:4]
        want_lang = str(it.get("lang") or "").strip().lower()
        tmdb_id = int(it.get("tmdb") or 0)
        futs[sid] = _CUR_RESOLVE_POOL.submit(_resolve_atlas_poster_url, raw_q, en_arg, yr_s, want_lang, tmdb_id, sz)
    for sid, fut in futs.items():
        try:
            u = fut.result(timeout=4.2)
            if u:
                out[sid] = u
        except Exception:
            pass
    resp = jsonify({"ok": True, "urls": out})
    resp.headers["Cache-Control"] = "public, max-age=600, stale-while-revalidate=3600"
    return resp


@app.route("/api/atlas/poster", methods=["GET"])
def api_atlas_poster():
    raw_q = (request.args.get("q") or "").strip()
    en_arg = (request.args.get("en") or "").strip()
    yr_s = (request.args.get("y") or "").strip()[:4]
    want_lang = (request.args.get("lang") or "").strip().lower()
    tmdb_s = (request.args.get("tmdb") or "").strip()
    tmdb_id = int(tmdb_s) if tmdb_s.isdigit() else 0
    sz = (request.args.get("sz") or "w342").strip()
    if sz not in ("w185", "w342", "w500", "w780"):
        sz = "w342"
    if not raw_q and not en_arg and not tmdb_id:
        return "", 404
    final_url = _resolve_atlas_poster_url(raw_q, en_arg, yr_s, want_lang, tmdb_id, sz)
    if final_url:
        resp = redirect(final_url, code=302)
        resp.headers["Cache-Control"] = "public, max-age=86400"
        return resp
    return "", 404


@app.route("/api/alchemy/random-pair", methods=["GET", "POST"])
def api_alchemy_random_pair():
    """전 세계 TMDB 모든 영화 풀에서 매번 완전히 다른 2편을 즉시 뽑아 DNA 연금술에 공급."""
    import secrets as _sec
    rng = _sec.SystemRandom()
    picked = []
    try:
        cands = _watch._discover_global_movie_candidates(kind="tasting", exclude_set=set(), want=12)
        if len(cands) >= 2:
            rng.shuffle(cands)
            for row in cands[:2]:
                picked.append({"id": int(row[0]), "ko": row[1], "en": row[2], "year": row[3]})
    except Exception:
        picked = []
    if len(picked) < 2:
        cat = list(getattr(_watch, "_TASTING_ARTHOUSE_CATALOG", [])) + list(getattr(_watch, "_QUIZ_CATALOG", []))
        if len(cat) >= 2:
            for row in rng.sample(cat, 2):
                picked.append({"id": int(row[0]), "ko": row[1], "en": row[2], "year": row[3]})
    return jsonify({"ok": len(picked) >= 2, "pair": picked[:2]})


@app.route("/api/alchemy/fuse", methods=["POST"])
def api_alchemy_fuse():
    body = request.get_json(silent=True) or {}
    tid_a = int(body.get("tmdb_a") or 0)
    tid_b = int(body.get("tmdb_b") or 0)
    tone = str(body.get("tone") or "thriller").strip().lower()
    twist = str(body.get("twist") or body.get("free_prompt") or "").strip()[:180]
    seed = int(body.get("seed") or 0)
    prev_setting = str(body.get("prev_setting") or "").strip()[:120]
    if tid_a <= 0 and tid_b <= 0 and not twist:
        return jsonify({"ok": False, "error": "영화나 자유 단어를 하나 이상 입력해 주세요"}), 400

    # 두 영화의 TMDB 브리프를 병렬 + 24시간 RAM 캐시로 동시 조회 (기존 순차 호출 대비 2~10배 고속화!)
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    fa, fb = None, None
    if key:
        fut_a = _CUR_RESOLVE_POOL.submit(_fetch_tmdb_film_brief, tid_a, key)
        fut_b = _CUR_RESOLVE_POOL.submit(_fetch_tmdb_film_brief, tid_b, key)
        try:
            fa = fut_a.result(timeout=4.0)
        except Exception:
            fa = None
        try:
            fb = fut_b.result(timeout=4.0)
        except Exception:
            fb = None
    if not fa:
        fa = {"id": tid_a, "ko": str(body.get("ko_a") or ""), "en": str(body.get("en_a") or ""), "year": str(body.get("year_a") or ""), "runtime": 110, "overview": "", "genres": ["드라마"], "director": str(body.get("dir_a") or ""), "cast": []}
    if not fb:
        fb = {"id": tid_b, "ko": str(body.get("ko_b") or ""), "en": str(body.get("en_b") or ""), "year": str(body.get("year_b") or ""), "runtime": 115, "overview": "", "genres": ["미스터리"], "director": str(body.get("dir_b") or ""), "cast": []}

    story = _try_gemini_alchemy(fa, fb, tone, twist, seed=seed, prev_setting=prev_setting)
    if story:
        story["source"] = "gemini"
    else:
        story = _build_local_alchemy(fa, fb, tone, twist, seed=seed, prev_setting=prev_setting)
    return jsonify({"ok": True, "filmA": fa, "filmB": fb, "story": story})



# ──────────────────────────── v387: 감상 공백 지도 · 필모그래피 완주율 · 영화제 싱크로율 · 연도별 영화사 (Year Index) ────────────────────────────
_COV_META_CACHE = {}     # tid -> (exp, dict)
_COV_META_LOCK = _threading.Lock()
_COV_GAP_CACHE = {}      # (decade, region) -> (exp, list)
_COV_GAP_LOCK = _threading.Lock()
_DIR_FILMO_CACHE = {}    # key -> (exp, dict)
_DIR_FILMO_LOCK = _threading.Lock()
_YEAR_IDX_CACHE = {}     # year -> (exp, dict)
_YEAR_IDX_LOCK = _threading.Lock()
_AWARD_RES_CACHE = {}    # (kind, year) -> (exp, dict)
_AWARD_RES_LOCK = _threading.Lock()
_YEAR_IDX_POOL = _cur_cf.ThreadPoolExecutor(max_workers=4, thread_name_prefix="yr-idx")

# ── v396: PostgreSQL 영구 통합 캐시 (archive_kv_cache) ──
# 서버 재배포·재시작 후에도 연도별 영화사·감독 필모·국가 메타·공백 추천·수상작 캐시가 유지되어 외부 API 재호출을 최소화합니다.
_AKV_TABLE_READY = False
_AKV_TABLE_LOCK = _threading.Lock()


def _ensure_akv_table():
    global _AKV_TABLE_READY
    if _AKV_TABLE_READY:
        return True
    with _AKV_TABLE_LOCK:
        if _AKV_TABLE_READY:
            return True
        try:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "CREATE TABLE IF NOT EXISTS archive_kv_cache ("
                        "  cache_key TEXT PRIMARY KEY,"
                        "  payload JSONB NOT NULL,"
                        "  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
                        ")"
                    )
                conn.commit()
            _AKV_TABLE_READY = True
            return True
        except Exception:
            return False


def _akv_get_many(keys, max_age_sec):
    """PostgreSQL archive_kv_cache에서 다건 캐시를 단 1회 쿼리(~3ms)로 일괄 조회."""
    clean = [str(k) for k in (keys or ()) if k]
    if not clean or not _ensure_akv_table():
        return {}
    out = {}
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT cache_key, payload FROM archive_kv_cache "
                    "WHERE cache_key = ANY(%s) AND updated_at > NOW() - (%s * INTERVAL '1 second')",
                    (clean, int(max_age_sec)),
                )
                rows = cur.fetchall()
        for ck, pl in rows:
            if isinstance(pl, str):
                try:
                    pl = json.loads(pl)
                except Exception:
                    continue
            if pl is not None:
                out[str(ck)] = pl
    except Exception:
        pass
    return out


def _akv_get_one(cache_key, max_age_sec):
    res = _akv_get_many([cache_key], max_age_sec)
    return res.get(str(cache_key))


def _akv_save_many_sync(items_dict):
    """archive_kv_cache에 다건 업서트 (백그라운드 워커에서 호출되어 응답 지연 0ms)."""
    if not items_dict or not _ensure_akv_table():
        return
    rows = []
    for k, v in items_dict.items():
        if not k or v is None:
            continue
        try:
            rows.append((str(k), json.dumps(v, ensure_ascii=False, separators=(",", ":"))))
        except Exception:
            continue
    if not rows:
        return
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO archive_kv_cache (cache_key, payload, updated_at) "
                    "VALUES (%s, %s::jsonb, NOW()) "
                    "ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()",
                    rows,
                )
            conn.commit()
    except Exception:
        pass


def _akv_save_async(items_dict):
    if not items_dict:
        return
    try:
        _BG_PREWARM_POOL.submit(_akv_save_many_sync, dict(items_dict))
    except Exception:
        pass

_COV_REGION_QUERY = {
    "kr":        {"with_origin_country": "KR", "with_original_language": "ko"},
    "us":        {"with_origin_country": "US|CA", "with_original_language": "en"},
    "jp":        {"with_origin_country": "JP", "with_original_language": "ja"},
    "fr":        {"with_origin_country": "FR|BE", "with_original_language": "fr"},
    "uk":        {"with_origin_country": "GB|IE"},
    "it":        {"with_origin_country": "IT|ES|PT"},
    "de_nordic": {"with_origin_country": "DE|AT|CH|SE|DK|NO|FI"},
    "east_eu":   {"with_origin_country": "PL|RU|SU|HU|CZ|CS|RO|GR"},
    "zh":        {"with_origin_country": "HK|TW|CN"},
    "other":     {"with_origin_country": "IR|MX|BR|AR|IN|TR|TH"},
}

# 역대 4대 영화제·아카데미 대표 수상작 DB (개봉/수상 연도 기준 · 1950~2024)
# (year, ko, en, director)
_FESTIVAL_AWARDS_DB = {
    "cannes": [
        (1946, "밀회", "Brief Encounter", "데이빗 린"),
        (1947, "덤보", "Dumbo", "벤 샤프스틴"),
        (1949, "제3의 사나이", "The Third Man", "캐럴 리드"),
        (1951, "밀라노의 기적", "Miracle in Milan", "비토리오 데 시카"),
        (1952, "오델로", "Othello", "오슨 웰스"),
        (1953, "공포의 보수", "The Wages of Fear", "앙리-조르주 클루조"),
        (1954, "지옥문", "Gate of Hell", "기누가사 데이노스케"),
        (1955, "마티", "Marty", "델버트 만"),
        (1956, "침묵의 세계", "The Silent World", "자크 쿠스토 · 루이 말"),
        (1957, "우정어린 설득", "Friendly Persuasion", "윌리엄 와일러"),
        (1958, "학이 난다", "The Cranes Are Flying", "미하일 칼라토조프"),
        (1959, "흑인 올페", "Black Orpheus", "마르셀 카뮈"),
        (1960, "달콤한 인생", "La Dolce Vita", "페데리코 펠리니"),
        (1961, "비리디아나", "Viridiana", "루이스 부뉴엘"),
        (1962, "약속의 이행", "O Pagador de Promessas", "안셀모 두아르테"),
        (1963, "레오파드", "The Leopard", "루키노 비스콘티"),
        (1964, "쉘부르의 우산", "The Umbrellas of Cherbourg", "자크 드미"),
        (1965, "낵", "The Knack ...and How to Get It", "리처드 레스터"),
        (1966, "남과 여", "A Man and a Woman", "클로드 를르슈"),
        (1967, "욕망", "Blow-Up", "미켈란젤로 안토니오니"),
        (1969, "만약에...", "If....", "린지 앤더슨"),
        (1970, "매시", "M*A*S*H", "로버트 알트만"),
        (1971, "사랑의 메신저", "The Go-Between", "조셉 로지"),
        (1972, "천국에 간 노동계급", "The Working Class Goes to Heaven", "엘리오 페트리"),
        (1973, "허수아비", "Scarecrow", "제리 샤츠버그"),
        (1974, "컨버세이션", "The Conversation", "프란시스 포드 코폴라"),
        (1975, "불의 연대기", "Chronicle of the Years of Fire", "모하메드 라크다르-하미나"),
        (1976, "택시 드라이버", "Taxi Driver", "마틴 스코세이지"),
        (1977, "파드레 파드로네", "Padre Padrone", "타비아니 형제"),
        (1978, "나막신 나무", "The Tree of Wooden Clogs", "에르만노 올미"),
        (1979, "지옥의 묵시록", "Apocalypse Now", "프란시스 포드 코폴라"),
        (1980, "카게무샤", "Kagemusha", "구로사와 아키라"),
        (1981, "철의 사나이", "Man of Iron", "안제이 바이다"),
        (1982, "의문의 실종", "Missing", "코스타 가브라스"),
        (1983, "나라야마 부시코", "The Ballad of Narayama", "이마무라 쇼헤이"),
        (1984, "파리, 텍사스", "Paris, Texas", "빔 벤더스"),
        (1985, "아빠는 출장 중", "When Father Was Away on Business", "에밀 쿠스투리차"),
        (1986, "미션", "The Mission", "롤랑 조페"),
        (1987, "사탄의 태양 아래", "Under the Sun of Satan", "모리스 피알라"),
        (1988, "정복자 펠레", "Pelle the Conqueror", "빌레 아우구스트"),
        (1989, "섹스, 거짓말 그리고 비디오테이프", "Sex, Lies, and Videotape", "스티븐 소더버그"),
        (1990, "광란의 사랑", "Wild at Heart", "데이빗 린치"),
        (1991, "바톤 핑크", "Barton Fink", "코엔 형제"),
        (1992, "최선의 의도", "The Best Intentions", "빌레 아우구스트"),
        (1993, "패왕별희", "Farewell My Concubine", "천카이거"),
        (1994, "펄프 픽션", "Pulp Fiction", "쿠엔틴 타란티노"),
        (1995, "언더그라운드", "Underground", "에밀 쿠스투리차"),
        (1996, "비밀과 거짓말", "Secrets & Lies", "마이크 리"),
        (1997, "체리 향기", "Taste of Cherry", "압바스 키아로스타미"),
        (1998, "영원과 하루", "Eternity and a Day", "테오 앙겔로풀로스"),
        (1999, "로제타", "Rosetta", "다르덴 형제"),
        (2000, "어둠 속의 댄서", "Dancer in the Dark", "라스 폰 트리에"),
        (2001, "아들의 방", "The Son's Room", "난니 모레티"),
        (2002, "피아니스트", "The Pianist", "로만 폴란스키"),
        (2003, "엘리펀트", "Elephant", "구스 반 산트"),
        (2004, "화씨 9/11", "Fahrenheit 9/11", "마이클 무어"),
        (2005, "더 차일드", "L'Enfant", "다르덴 형제"),
        (2006, "보리밭을 흔드는 바람", "The Wind That Shakes the Barley", "켄 로치"),
        (2007, "4개월, 3주... 그리고 2일", "4 Months, 3 Weeks and 2 Days", "크리스티안 문주"),
        (2008, "클래스", "The Class", "로랑 캉테"),
        (2009, "하얀 리본", "The White Ribbon", "미카엘 하네케"),
        (2010, "엉클 분미", "Uncle Boonmee Who Can Recall His Past Lives", "아피찻퐁 위라세타쿤"),
        (2011, "트리 오브 라이프", "The Tree of Life", "테렌스 맬릭"),
        (2012, "아무르", "Amour", "미카엘 하네케"),
        (2013, "가장 따뜻한 색, 블루", "Blue Is the Warmest Colour", "압델라티프 케시시"),
        (2014, "윈터 슬립", "Winter Sleep", "누리 빌게 제일란"),
        (2015, "디판", "Dheepan", "자크 오디아르"),
        (2016, "나, 다니엘 블레이크", "I, Daniel Blake", "켄 로치"),
        (2017, "더 스퀘어", "The Square", "루벤 외스틀룬드"),
        (2018, "어느 가족", "Shoplifters", "고레에다 히로카즈"),
        (2019, "기생충", "Parasite", "봉준호"),
        (2021, "티탄", "Titane", "쥘리아 뒤쿠르노"),
        (2022, "슬픔의 삼각형", "Triangle of Sadness", "루벤 외스틀룬드"),
        (2023, "추락의 해부", "Anatomy of a Fall", "쥐스틴 트리에"),
        (2024, "아노라", "Anora", "션 베이커"),
        (2025, "그저 사고였을 뿐", "It Was Just an Accident", "자파르 파나히"),
    ],
    "berlin": [
        (1951, "지프차의 4인", "Four in a Jeep", "레오폴드 린트베르그"),
        (1952, "행복의 한 여름", "One Summer of Happiness", "아르네 마트손"),
        (1953, "공포의 보수", "The Wages of Fear", "앙리-조르주 클루조"),
        (1954, "홉슨의 사위 고르기", "Hobson's Choice", "데이빗 린"),
        (1955, "쥐", "Die Ratten", "로베르트 시오드마크"),
        (1956, "무도회의 초대", "Invitation to the Dance", "진 켈리"),
        (1957, "12명의 성난 사람들", "12 Angry Men", "시드니 루멧"),
        (1958, "산딸기", "Wild Strawberries", "잉마르 베리만"),
        (1959, "사촌들", "Les Cousins", "클로드 샤브롤"),
        (1960, "라사리요 데 토르메스", "El Lazarillo de Tormes", "세사르 페르난데스 아르다빈"),
        (1961, "밤", "La Notte", "미켈란젤로 안토니오니"),
        (1962, "어 카인드 오브 러빙", "A Kind of Loving", "존 슐레진저"),
        (1963, "무사도 잔혹이야기", "Bushido: The Cruel Code of the Samurai", "이마이 다다시"),
        (1964, "메마른 여름", "Susuz Yaz", "메틴 에륵산"),
        (1965, "알파빌", "Alphaville", "장뤽 고다르"),
        (1966, "궁지", "Cul-de-sac", "로만 폴란스키"),
        (1967, "출발", "Le Départ", "예르지 스콜리모프스키"),
        (1968, "그가 죽는 것을 누가 보았는가", "Ole dole doff", "얀 트로엘"),
        (1969, "초기 작품", "Rani radovi", "젤리미르 질니크"),
        (1971, "핀지 콘티니가의 정원", "The Garden of the Finzi-Continis", "비토리오 데 시카"),
        (1972, "캔터베리 이야기", "The Canterbury Tales", "피에르 파올로 파졸리니"),
        (1973, "먼 천둥", "Distant Thunder", "사티야지트 레이"),
        (1974, "더디 크래비츠의 수습 기간", "The Apprenticeship of Duddy Kravitz", "테드 코체프"),
        (1975, "입양", "Adoption", "마르타 메자로시"),
        (1976, "버팔로 빌과 인디언", "Buffalo Bill and the Indians", "로버트 알트만"),
        (1977, "상승", "The Ascent", "라리사 셰피트코"),
        (1978, "송어", "Las truchas", "호세 루이스 가르시아 산체스"),
        (1979, "다비드", "David", "페터 릴리엔탈"),
        (1980, "하트랜드", "Heartland", "리처드 피어스"),
        (1981, "서둘러, 서둘러", "Deprisa, deprisa", "카를로스 사우라"),
        (1982, "베로니카 포스의 갈망", "Veronika Voss", "라이너 베르너 파스빈더"),
        (1983, "어센던시", "Ascendancy", "에드워드 베넷"),
        (1984, "러브 스트림스", "Love Streams", "존 카사베츠"),
        (1985, "여자와 이방인", "The Woman and the Stranger", "라이너 지몬"),
        (1986, "슈탐하임", "Stammheim", "라인하르트 하우프"),
        (1987, "주제", "The Theme", "글렙 판필로프"),
        (1988, "붉은 수수밭", "Red Sorghum", "장이머우"),
        (1989, "레인 맨", "Rain Man", "배리 레빈슨"),
        (1990, "뮤직 박스", "Music Box", "코스타 가브라스"),
        (1991, "미소의 집", "La casa del sorriso", "마르코 페레리"),
        (1992, "그랜드 캐년", "Grand Canyon", "로렌스 캐스단"),
        (1993, "결혼 피로연", "The Wedding Banquet", "이안"),
        (1994, "아버지의 이름으로", "In the Name of the Father", "짐 셰리단"),
        (1995, "라빠", "L'Appât", "베르트랑 타베르니에"),
        (1996, "센스 앤 센서빌리티", "Sense and Sensibility", "이안"),
        (1997, "래리 플린트", "The People vs. Larry Flynt", "밀로스 포만"),
        (1998, "중앙역", "Central Station", "월터 살레스"),
        (1999, "씬 레드 라인", "The Thin Red Line", "테렌스 맬릭"),
        (2000, "매그놀리아", "Magnolia", "폴 토마스 앤더슨"),
        (2001, "인티머시", "Intimacy", "파트리스 셰로"),
        (2002, "센과 치히로의 행방불명", "Spirited Away", "미야자키 하야오"),
        (2003, "인 디스 월드", "In This World", "마이클 윈터바텀"),
        (2004, "미치고 싶을 때", "Head-On", "파티 아킨"),
        (2005, "카르멘 인 카옐리차", "U-Carmen eKhayelitsha", "마크 돈포드-메이"),
        (2006, "그르바비차", "Grbavica", "야스밀라 즈바니치"),
        (2007, "투야의 결혼", "Tuya's Marriage", "왕취안안"),
        (2008, "엘리트 스쿼드", "Elite Squad", "호세 파딜라"),
        (2009, "슬픈 모유", "The Milk of Sorrow", "클라우디아 로사"),
        (2010, "허니", "Honey", "세미 카플라노글루"),
        (2011, "씨민과 나데르의 별거", "A Separation", "아스가르 파르하디"),
        (2012, "시저는 죽어야 한다", "Caesar Must Die", "타비아니 형제"),
        (2013, "아들의 자리", "Child's Pose", "칼린 피터 네처"),
        (2014, "백일염화", "Black Coal, Thin Ice", "디아오 이난"),
        (2015, "택시", "Taxi", "자파르 파나히"),
        (2016, "화염의 바다", "Fire at Sea", "잔프랑코 로시"),
        (2017, "우리는 같은 꿈을 꾼다", "On Body and Soul", "일디코 엔예디"),
        (2018, "터치 미 낫", "Touch Me Not", "아디나 핀틸리에"),
        (2019, "시너님즈", "Synonyms", "나다브 라피드"),
        (2020, "사탄은 없다", "There Is No Evil", "모함마드 라술로프"),
        (2021, "배드 럭 뱅잉", "Bad Luck Banging or Loony Porn", "라두 주데"),
        (2022, "알카라스의 여름", "Alcarràs", "카를라 시몬"),
        (2023, "아다망에서", "On the Adamant", "니콜라 필리베르"),
        (2024, "다호메이", "Dahomey", "마티 디옵"),
        (2025, "드림스", "Drømmer", "다그 요한 하우게루드"),
    ],
    "venice": [
        (1947, "시레나", "Siréna", "카렐 스테클리"),
        (1948, "햄릿", "Hamlet", "로렌스 올리비에"),
        (1949, "마농", "Manon", "앙리-조르주 클루조"),
        (1950, "정의는 이루어졌다", "Justice est faite", "앙드레 카야트"),
        (1951, "라쇼몽", "Rashomon", "구로사와 아키라"),
        (1952, "금지된 장난", "Forbidden Games", "르네 클레망"),
        (1954, "로미오와 줄리엣", "Romeo and Juliet", "레나토 카스텔라니"),
        (1955, "오데트", "Ordet", "칼 테오도르 드레이어"),
        (1957, "아파라지토", "Aparajito", "사티야지트 레이"),
        (1958, "무호마츠의 일생", "Rickshaw Man", "이나가키 히로시"),
        (1959, "델라 로베레 장군", "General Della Rovere", "로베르토 로셀리니"),
        (1960, "라인강의 여로", "Tomorrow Is My Turn", "앙드레 카야트"),
        (1961, "지난 해 마리앙바드에서", "Last Year at Marienbad", "알랭 레네"),
        (1962, "이반의 어린 시절", "Ivan's Childhood", "안드레이 타르코프스키"),
        (1963, "도시 위의 손", "Hands Over the City", "프란체스코 로시"),
        (1964, "붉은 사막", "Red Desert", "미켈란젤로 안토니오니"),
        (1965, "희미한 곰별자리", "Vaghe stelle dell'Orsa", "루키노 비스콘티"),
        (1966, "알제리 전투", "The Battle of Algiers", "질로 폰테코르보"),
        (1967, "세브린느", "Belle de Jour", "루이스 부뉴엘"),
        (1968, "서커스 천막 아래의 곡예사들", "Artists Under the Big Top: Perplexed", "알렉산더 클루게"),
        (1980, "아틀란틱 시티", "Atlantic City", "루이 말"),
        (1981, "독일 자매", "Marianne and Juliane", "마르가레테 폰 트로타"),
        (1982, "사물의 상태", "The State of Things", "빔 벤더스"),
        (1983, "카르멘이라는 이름", "First Name: Carmen", "장뤽 고다르"),
        (1984, "조용한 태양의 해", "A Year of the Quiet Sun", "크시슈토프 자누시"),
        (1985, "방랑자", "Vagabond", "아녜스 바르다"),
        (1986, "녹색 광선", "The Green Ray", "에릭 로메르"),
        (1987, "굿바이 칠드런", "Au revoir les enfants", "루이 말"),
        (1988, "성스러운 술꾼의 전설", "The Legend of the Holy Drinker", "에르만노 올미"),
        (1989, "비정성시", "A City of Sadness", "허우 샤오시엔"),
        (1990, "로젠크란츠와 길덴스턴은 죽었다", "Rosencrantz & Guildenstern Are Dead", "톰 스토파드"),
        (1991, "우르가", "Close to Eden", "니키타 미할코프"),
        (1992, "귀주 이야기", "The Story of Qiu Ju", "장이머우"),
        (1993, "세 가지 색: 블루", "Three Colors: Blue", "크시슈토프 키에슬로프스키"),
        (1994, "애정만세", "Vive L'Amour", "차이밍량"),
        (1995, "씨클로", "Cyclo", "트란 안 훙"),
        (1996, "마이클 콜린스", "Michael Collins", "닐 조던"),
        (1997, "하나비", "Hana-bi", "기타노 다케시"),
        (1998, "우리가 웃던 방식", "The Way We Laughed", "지아니 아멜리오"),
        (1999, "책상 서랍 속의 동화", "Not One Less", "장이머우"),
        (2000, "써클", "The Circle", "자파르 파나히"),
        (2001, "몬순 웨딩", "Monsoon Wedding", "미라 네어"),
        (2002, "막달레나 시스터즈", "The Magdalene Sisters", "피터 뮬란"),
        (2003, "리턴", "The Return", "안드레이 즈뱌긴체프"),
        (2004, "베라 드레이크", "Vera Drake", "마이크 리"),
        (2005, "브로크백 마운틴", "Brokeback Mountain", "이안"),
        (2006, "스틸 라이프", "Still Life", "지아장커"),
        (2007, "색, 계", "Lust, Caution", "이안"),
        (2008, "더 레슬러", "The Wrestler", "대런 아로노프스키"),
        (2009, "레바논", "Lebanon", "사무엘 마오즈"),
        (2010, "썸웨어", "Somewhere", "소피아 코폴라"),
        (2011, "파우스트", "Faust", "알렉산드르 소쿠로프"),
        (2012, "피에타", "Pietà", "김기덕"),
        (2013, "성스러운 도로", "Sacro GRA", "잔프랑코 로시"),
        (2014, "비둘기, 가지에 앉아 존재를 성찰하다", "A Pigeon Sat on a Branch Reflecting on Existence", "로이 안데르손"),
        (2015, "먼 곳으로부터", "From Afar", "로렌소 비가스"),
        (2016, "떠나간 여인", "The Woman Who Left", "라브 디아즈"),
        (2017, "셰이프 오브 워터: 사랑의 모양", "The Shape of Water", "기예르모 델 토로"),
        (2018, "로마", "Roma", "알폰소 쿠아론"),
        (2019, "조커", "Joker", "토드 필립스"),
        (2020, "노매드랜드", "Nomadland", "클로이 자오"),
        (2021, "레벤느망", "Happening", "오드리 디완"),
        (2022, "낸 골딘, 모든 아름다움과 유혈사태", "All the Beauty and the Bloodshed", "로라 포이트러스"),
        (2023, "가여운 것들", "Poor Things", "요르고스 란티모스"),
        (2024, "룸 넥스트 도어", "The Room Next Door", "페드로 알모도바르"),
        (2025, "파더 마더 시스터 브라더", "Father Mother Sister Brother", "짐 자무쉬"),
    ],
    "oscar": [
        (1927, "날개", "Wings", "윌리엄 A. 웰먼"),
        (1929, "브로드웨이 멜로디", "The Broadway Melody", "해리 보몬트"),
        (1930, "서부 전선 이상 없다", "All Quiet on the Western Front", "루이스 마일스톤"),
        (1931, "시마론", "Cimarron", "웨슬리 러글스"),
        (1932, "그랜드 호텔", "Grand Hotel", "에드먼드 굴딩"),
        (1933, "캐벌케이드", "Cavalcade", "프랭크 로이드"),
        (1934, "어느 날 밤에 생긴 일", "It Happened One Night", "프랭크 카프라"),
        (1935, "바운티 호의 반란", "Mutiny on the Bounty", "프랭크 로이드"),
        (1936, "위대한 지그펠드", "The Great Ziegfeld", "로버트 Z. 레너드"),
        (1937, "에밀 졸라의 생애", "The Life of Emile Zola", "윌리엄 디털리"),
        (1938, "우리 집의 낙원", "You Can't Take It with You", "프랭크 카프라"),
        (1939, "바람과 함께 사라지다", "Gone with the Wind", "빅터 플레밍"),
        (1940, "레베카", "Rebecca", "알프레드 히치콕"),
        (1941, "나의 계곡은 푸르렀다", "How Green Was My Valley", "존 포드"),
        (1942, "미니버 부인", "Mrs. Miniver", "윌리엄 와일러"),
        (1943, "카사블랑카", "Casablanca", "마이클 커티즈"),
        (1944, "나의 길을 가련다", "Going My Way", "리오 맥캐리"),
        (1945, "잃어버린 주말", "The Lost Weekend", "빌리 와일더"),
        (1946, "우리 생애 최고의 해", "The Best Years of Our Lives", "윌리엄 와일러"),
        (1947, "신사협정", "Gentleman's Agreement", "엘리아 카잔"),
        (1948, "햄릿", "Hamlet", "로렌스 올리비에"),
        (1949, "모두가 왕의 부하들", "All the King's Men", "로버트 로센"),
        (1950, "이브의 모든 것", "All About Eve", "조셉 L. 맨키위즈"),
        (1951, "파리의 아메리카인", "An American in Paris", "빈센트 미넬리"),
        (1952, "지상 최대의 쇼", "The Greatest Show on Earth", "세실 B. 드밀"),
        (1953, "지상에서 영원으로", "From Here to Eternity", "프레드 진네만"),
        (1954, "워터프론트", "On the Waterfront", "엘리아 카잔"),
        (1955, "마티", "Marty", "델버트 만"),
        (1956, "80일간의 세계 일주", "Around the World in 80 Days", "마이클 앤더슨"),
        (1957, "콰이강의 다리", "The Bridge on the River Kwai", "데이빗 린"),
        (1958, "지지", "Gigi", "빈센트 미넬리"),
        (1959, "벤허", "Ben-Hur", "윌리엄 와일러"),
        (1960, "아파트 열쇠를 빌려드립니다", "The Apartment", "빌리 와일더"),
        (1961, "웨스트 사이드 스토리", "West Side Story", "로버트 와이즈 · 제롬 로빈스"),
        (1962, "아라비아의 로렌스", "Lawrence of Arabia", "데이빗 린"),
        (1963, "톰 존스의 화려한 모험", "Tom Jones", "토니 리처드슨"),
        (1964, "마이 페어 레이디", "My Fair Lady", "조지 큐커"),
        (1965, "사운드 오브 뮤직", "The Sound of Music", "로버트 와이즈"),
        (1966, "사계절의 사나이", "A Man for All Seasons", "프레드 진네만"),
        (1967, "밤의 열기 속으로", "In the Heat of the Night", "노먼 주이슨"),
        (1968, "올리버!", "Oliver!", "캐럴 리드"),
        (1969, "미드나잇 카우보이", "Midnight Cowboy", "존 슐레진저"),
        (1970, "패튼 대전차 군단", "Patton", "프랭클린 J. 샤프너"),
        (1971, "프렌치 커넥션", "The French Connection", "윌리엄 프리드킨"),
        (1972, "대부", "The Godfather", "프란시스 포드 코폴라"),
        (1973, "스팅", "The Sting", "조지 로이 힐"),
        (1974, "대부 2", "The Godfather Part II", "프란시스 포드 코폴라"),
        (1975, "뻐꾸기 둥지 위로 날아간 새", "One Flew Over the Cuckoo's Nest", "밀로스 포만"),
        (1976, "록키", "Rocky", "존 G. 아빌드센"),
        (1977, "애니 홀", "Annie Hall", "우디 앨런"),
        (1978, "디어 헌터", "The Deer Hunter", "마이클 치미노"),
        (1979, "크레이머 대 크레이머", "Kramer vs. Kramer", "로버트 벤튼"),
        (1980, "보통 사람들", "Ordinary People", "로버트 레드포드"),
        (1981, "불의 전차", "Chariots of Fire", "휴 허드슨"),
        (1982, "간디", "Gandhi", "리처드 애튼버러"),
        (1983, "애정의 조건", "Terms of Endearment", "제임스 L. 브룩스"),
        (1984, "아마데우스", "Amadeus", "밀로스 포만"),
        (1985, "아웃 오브 아프리카", "Out of Africa", "시드니 폴락"),
        (1986, "플래툰", "Platoon", "올리버 스톤"),
        (1987, "마지막 황제", "The Last Emperor", "베르나르도 베르톨루치"),
        (1988, "레인 맨", "Rain Man", "배리 레빈슨"),
        (1989, "드라이빙 미스 데이지", "Driving Miss Daisy", "브루스 베레스포드"),
        (1990, "늑대와 춤을", "Dances with Wolves", "케빈 코스트너"),
        (1991, "양들의 침묵", "The Silence of the Lambs", "조나단 드미"),
        (1992, "용서받지 못한 자", "Unforgiven", "클린트 이스트우드"),
        (1993, "쉰들러 리스트", "Schindler's List", "스티븐 스필버그"),
        (1994, "포레스트 검프", "Forrest Gump", "로버트 저메키스"),
        (1995, "브레이브하트", "Braveheart", "멜 깁슨"),
        (1996, "잉글리쉬 페이션트", "The English Patient", "안소니 밍겔라"),
        (1997, "타이타닉", "Titanic", "제임스 카메론"),
        (1998, "셰익스피어 인 러브", "Shakespeare in Love", "존 매든"),
        (1999, "아메리칸 뷰티", "American Beauty", "샘 멘데스"),
        (2000, "글래디에이터", "Gladiator", "리들리 스콧"),
        (2001, "뷰티풀 마인드", "A Beautiful Mind", "론 하워드"),
        (2002, "시카고", "Chicago", "롭 마샬"),
        (2003, "반지의 제왕: 왕의 귀환", "The Lord of the Rings: The Return of the King", "피터 잭슨"),
        (2004, "밀리언 달러 베이비", "Million Dollar Baby", "클린트 이스트우드"),
        (2005, "크래쉬", "Crash", "폴 해기스"),
        (2006, "디파티드", "The Departed", "마틴 스코세이지"),
        (2007, "노인을 위한 나라는 없다", "No Country for Old Men", "코엔 형제"),
        (2008, "슬럼독 밀리어네어", "Slumdog Millionaire", "대니 보일"),
        (2009, "허트 로커", "The Hurt Locker", "캐스린 비글로우"),
        (2010, "킹스 스피치", "The King's Speech", "톰 후퍼"),
        (2011, "아티스트", "The Artist", "미셸 하자나비시우스"),
        (2012, "아르고", "Argo", "벤 애플렉"),
        (2013, "노예 12년", "12 Years a Slave", "스티브 맥퀸"),
        (2014, "버드맨", "Birdman", "알레한드로 G. 이냐리투"),
        (2015, "스포트라이트", "Spotlight", "토마스 맥카시"),
        (2016, "문라이트", "Moonlight", "배리 젠킨스"),
        (2017, "셰이프 오브 워터: 사랑의 모양", "The Shape of Water", "기예르모 델 토로"),
        (2018, "그린 북", "Green Book", "피터 패럴리"),
        (2019, "기생충", "Parasite", "봉준호"),
        (2020, "노매드랜드", "Nomadland", "클로이 자오"),
        (2021, "코다", "CODA", "션 헤이더"),
        (2022, "에브리씽 에브리웨어 올 앳 원스", "Everything Everywhere All at Once", "다니엘 콴 · 다니엘 쉐이너트"),
        (2023, "오펜하이머", "Oppenheimer", "크리스토퍼 놀란"),
        (2024, "아노라", "Anora", "션 베이커"),
    ],
}


def _festival_missing_reason(kind, year):
    if kind == "cannes":
        if year < 1946:
            return "1946년 칸 영화제 출범 이전"
        if year in (1948, 1950):
            return f"{year}년 칸 영화제 미개최"
        if year == 1968:
            return "68혁명 시위로 중도 취소"
        if year == 2020:
            return "코로나19로 개최 취소"
        return "수상작 발표 예정"
    if kind == "berlin":
        if year < 1951:
            return "1951년 베를린 영화제 창설 이전"
        if year == 1970:
            return "심사위원단 사퇴로 미시상"
        return "수상작 발표 예정"
    if kind == "venice":
        if year < 1947:
            return "초창기 · 제2차 세계대전 중단기"
        if year in (1953, 1956):
            return "황금사자상 미시상 연도"
        if 1969 <= year <= 1979:
            return "1969~1979 비경쟁 전환기 · 미시상"
        return "수상작 발표 예정"
    if kind == "oscar":
        if year < 1927:
            return "아카데미 시상식 창설 이전"
        if year == 1928:
            return "초기 시상 연도 통합(1927·1929)"
        return "시상 정보 업데이트 예정"
    return "미시상 연도"

_ERA_NOTES = {
    1950: "고전 할리우드 황금기와 일본·이탈리아 거장들의 전성기",
    1960: "누벨바그와 유럽 모더니즘, 한국 영화 르네상스가 교차한 시대",
    1970: "아메리칸 뉴시네마와 유럽 작가주의의 절정기",
    1980: "홍콩·대만 뉴웨이브와 대중 장르 영화가 폭발한 시대",
    1990: "독립 영화의 약진과 동아시아 작가주의의 부상",
    2000: "한국 영화 르네상스와 디지털 시네마 전환기",
    2010: "장르와 아트하우스의 경계가 확장된 동시대 영화사",
    2020: "글로벌 스트리밍과 극장 미학이 공존하는 현재의 영화사",
}


@app.route("/api/taste/festival-db", methods=["GET"])
def api_taste_festival_db():
    resp = jsonify({"ok": True, "pools": _FESTIVAL_AWARDS_DB})
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.route("/api/coverage/meta", methods=["POST"])
def api_coverage_meta():
    """서재 영화들의 제작 국가·원어·개봉연도·감독 ID를 RAM → PostgreSQL 영구 캐시 → 병렬 TMDB 조회로 고속 반환(v396)."""
    body = request.get_json(silent=True) or {}
    raw_ids = body.get("ids") or []
    ids = []
    seen = set()
    for x in raw_ids[:100]:
        try:
            n = int(x)
            if n > 0 and n not in seen:
                seen.add(n)
                ids.append(n)
        except Exception:
            pass
    if not ids:
        return jsonify({"ok": True, "items": {}})

    now = _time.monotonic()
    out = {}
    missing = []
    with _COV_META_LOCK:
        for tid in ids:
            hit = _COV_META_CACHE.get(tid)
            if hit and hit[0] > now:
                out[str(tid)] = hit[1]
            else:
                missing.append(tid)

    # 2단계: PostgreSQL 영구 캐시(90일) 일괄 조회 — 배포·재시작 후에도 외부 API 재호출 방지
    if missing:
        db_keys = [f"cm:v1:{tid}" for tid in missing]
        db_hits = _akv_get_many(db_keys, 90 * 86400)
        still = []
        for tid in missing:
            pl = db_hits.get(f"cm:v1:{tid}")
            if isinstance(pl, dict):
                out[str(tid)] = pl
                with _COV_META_LOCK:
                    if len(_COV_META_CACHE) > 1000:
                        _COV_META_CACHE.clear()
                    _COV_META_CACHE[tid] = (now + 86400.0, pl)
            else:
                still.append(tid)
        missing = still

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if missing and key:
        def _fetch_one(tid):
            d = _cur_tmdb_get(f"movie/{tid}", {"language": "ko-KR", "append_to_response": "credits"}, key, 3.0)
            if not isinstance(d, dict) or not d.get("id"):
                return None
            pcs = [c.get("iso_3166_1") for c in (d.get("production_countries") or []) if isinstance(c, dict) and c.get("iso_3166_1")]
            if not pcs and isinstance(d.get("origin_country"), list):
                pcs = [str(x).upper() for x in d["origin_country"] if x]
            crew = ((d.get("credits") or {}).get("crew")) or []
            dir_c = next((c for c in crew if c.get("job") == "Director"), None)
            yr_s = str(d.get("release_date") or "")[:4]
            return {
                "lang": str(d.get("original_language") or "").lower(),
                "countries": pcs[:4],
                "year": int(yr_s) if yr_s.isdigit() else 0,
                "dir": (dir_c.get("name") if dir_c else "") or "",
                "dirId": (dir_c.get("id") if dir_c else None),
            }

        newly_db = {}
        futs = {tid: _CUR_RESOLVE_POOL.submit(_fetch_one, tid) for tid in missing[:80]}
        for tid, fut in futs.items():
            try:
                pl = fut.result(timeout=4.2)
                if pl:
                    out[str(tid)] = pl
                    newly_db[f"cm:v1:{tid}"] = pl
                    with _COV_META_LOCK:
                        if len(_COV_META_CACHE) > 1000:
                            _COV_META_CACHE.clear()
                        _COV_META_CACHE[tid] = (now + 86400.0, pl)
            except Exception:
                pass
        if newly_db:
            _akv_save_async(newly_db)

    resp = jsonify({"ok": True, "items": out})
    resp.headers["Cache-Control"] = "private, max-age=300"
    return resp


@app.route("/api/coverage/gap-picks", methods=["GET"])
def api_coverage_gap_picks():
    """선택한 시대 × 국가 공백 셀을 채울 대표 명작을 RAM → PostgreSQL 영구 캐시(30일) → TMDB 순으로 조회(v396)."""
    try:
        dec = int(request.args.get("decade") or 1970)
    except Exception:
        dec = 1970
    reg = str(request.args.get("region") or "fr").strip().lower()
    if reg not in _COV_REGION_QUERY:
        return jsonify({"ok": False, "items": []}), 400

    ck = (dec, reg)
    db_key = f"gp:v1:{dec}:{reg}"
    now = _time.monotonic()
    with _COV_GAP_LOCK:
        hit = _COV_GAP_CACHE.get(ck)
        if hit and hit[0] > now:
            resp = jsonify({"ok": True, "items": hit[1]})
            resp.headers["Cache-Control"] = "public, max-age=3600"
            resp.headers["X-Cache"] = "RAM"
            return resp

    db_hit = _akv_get_one(db_key, 30 * 86400)
    if isinstance(db_hit, list) and db_hit:
        with _COV_GAP_LOCK:
            if len(_COV_GAP_CACHE) > 200:
                _COV_GAP_CACHE.clear()
            _COV_GAP_CACHE[ck] = (now + 86400.0, db_hit)
        resp = jsonify({"ok": True, "items": db_hit})
        resp.headers["Cache-Control"] = "public, max-age=3600"
        resp.headers["X-Cache"] = "DB"
        return resp

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"ok": False, "items": []}), 503

    gte = "1920-01-01" if dec <= 1950 else f"{dec}-01-01"
    lte = "1959-12-31" if dec <= 1950 else f"{dec + 9}-12-31"
    params = {
        "language": "ko-KR",
        "sort_by": "vote_count.desc",
        "primary_release_date.gte": gte,
        "primary_release_date.lte": lte,
        "vote_average.gte": "6.7",
        "vote_count.gte": "30" if dec >= 1980 else "15",
        "include_adult": "false",
        "page": "1",
    }
    params.update(_COV_REGION_QUERY[reg])
    d = _cur_tmdb_get("discover/movie", params, key, 4.0)
    raw = (d.get("results") if isinstance(d, dict) else None) or []
    if len(raw) < 6:
        params["vote_count.gte"] = "5"
        params["vote_average.gte"] = "6.0"
        d2 = _cur_tmdb_get("discover/movie", params, key, 4.0)
        raw = (d2.get("results") if isinstance(d2, dict) else None) or raw

    items = []
    for m in raw[:14]:
        if not isinstance(m, dict) or not m.get("id"):
            continue
        items.append({
            "id": int(m["id"]),
            "title": str(m.get("title") or m.get("original_title") or ""),
            "original_title": str(m.get("original_title") or ""),
            "year": str(m.get("release_date") or "")[:4],
            "poster_path": str(m.get("poster_path") or ""),
            "vote_average": round(float(m.get("vote_average") or 0), 1),
        })

    if items:
        with _COV_GAP_LOCK:
            if len(_COV_GAP_CACHE) > 200:
                _COV_GAP_CACHE.clear()
            _COV_GAP_CACHE[ck] = (now + 86400.0, items)
        _akv_save_async({db_key: items})

    resp = jsonify({"ok": True, "items": items})
    resp.headers["Cache-Control"] = "public, max-age=3600"
    resp.headers["X-Cache"] = "MISS"
    return resp


_DIR_JUNK_TITLE_RE = re.compile(
    r"(?:\bmaking\s+of\b|\bbehind\s+the\s+scenes\b|\bfeaturette\b|\bdeleted\s+scenes?\b|"
    r"\baudio\s+commentary\b|\btrailer\b|\bteaser\b|"
    r"메이킹\s*필름|비하인드\s*스토리|예고편|티저\s*영상|코멘터리)",
    re.IGNORECASE,
)


@app.route("/api/coverage/director-filmo", methods=["POST"])
def api_coverage_director_filmo():
    """2편 이상 감상한 감독들의 전체 연출 필모그래피를 RAM → PostgreSQL 영구 캐시(14일) → 병렬 TMDB 순으로 조회(v396)."""
    body = request.get_json(silent=True) or {}
    raw_dirs = body.get("directors") or []
    if not isinstance(raw_dirs, list) or not raw_dirs:
        return jsonify({"ok": True, "items": {}})

    now = _time.monotonic()
    out = {}
    missing = []
    for item in raw_dirs[:14]:
        if not isinstance(item, dict):
            continue
        dkey = str(item.get("key") or "").strip()
        did = int(item.get("id") or 0)
        dname = str(item.get("name") or "").strip()
        sample_tid = int(item.get("sampleTid") or 0)
        if not dkey:
            dkey = f"id:{did}" if did > 0 else f"nm:{dname}"
        with _DIR_FILMO_LOCK:
            hit = _DIR_FILMO_CACHE.get(dkey)
            if hit and hit[0] > now:
                out[dkey] = hit[1]
                continue
        missing.append((dkey, did, dname, sample_tid))

    # 2단계: PostgreSQL 영구 캐시(14일) 일괄 조회
    if missing:
        db_keys = [f"df:v2:{dkey}" for dkey, _, _, _ in missing]
        db_hits = _akv_get_many(db_keys, 14 * 86400)
        still = []
        for entry in missing:
            dkey = entry[0]
            pl = db_hits.get(f"df:v2:{dkey}")
            if isinstance(pl, dict) and isinstance(pl.get("films"), list):
                out[dkey] = pl
                with _DIR_FILMO_LOCK:
                    if len(_DIR_FILMO_CACHE) > 600:
                        _DIR_FILMO_CACHE.clear()
                    _DIR_FILMO_CACHE[dkey] = (now + 86400.0, pl)
            else:
                still.append(entry)
        missing = still

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if missing and key:
        cur_year = 2026

        def _fetch_dir(dkey, did, dname, sample_tid):
            pid = did
            profile = ""
            if pid <= 0 and sample_tid > 0:
                mc = _cur_tmdb_get(f"movie/{sample_tid}/credits", {"language": "ko-KR"}, key, 2.8)
                crew0 = (mc.get("crew") if isinstance(mc, dict) else None) or []
                dirs0 = [c for c in crew0 if isinstance(c, dict) and c.get("job") == "Director" and c.get("id")]
                if dirs0:
                    dn_low = dname.lower()
                    matched = next((c for c in dirs0 if dn_low and dn_low in str(c.get("name") or "").lower()), dirs0[0])
                    pid = int(matched["id"])
                    profile = str(matched.get("profile_path") or "")
            if pid <= 0 and dname:
                sr = _cur_tmdb_get("search/person", {"query": dname, "language": "ko-KR"}, key, 3.0)
                res = (sr.get("results") if isinstance(sr, dict) else None) or []
                pick = next((p for p in res if p.get("known_for_department") == "Directing"), res[0] if res else None)
                if pick and pick.get("id"):
                    pid = int(pick["id"])
                    profile = str(pick.get("profile_path") or "")
            if pid <= 0:
                return None
            if not profile:
                pdet = _cur_tmdb_get(f"person/{pid}", {"language": "ko-KR"}, key, 2.5)
                if isinstance(pdet, dict):
                    profile = str(pdet.get("profile_path") or "")
            cr = _cur_tmdb_get(f"person/{pid}/movie_credits", {"language": "ko-KR"}, key, 3.8)
            crew = (cr.get("crew") if isinstance(cr, dict) else None) or []
            seen_mid = set()
            films = []
            for c in crew:
                if not isinstance(c, dict) or c.get("job") != "Director":
                    continue
                if c.get("adult") is True or c.get("video") is True:
                    continue
                mid = int(c.get("id") or 0)
                if mid <= 0 or mid in seen_mid:
                    continue
                seen_mid.add(mid)
                rd = str(c.get("release_date") or "")
                yr = int(rd[:4]) if len(rd) >= 4 and rd[:4].isdigit() else 0
                if yr <= 0 or yr > cur_year:
                    continue
                ko_t = str(c.get("title") or c.get("original_title") or "").strip()
                en_t = str(c.get("original_title") or "").strip()
                if _DIR_JUNK_TITLE_RE.search(en_t) or _DIR_JUNK_TITLE_RE.search(ko_t):
                    continue
                vc = int(c.get("vote_count") or 0)
                films.append({
                    "id": mid,
                    "title": ko_t or en_t,
                    "original_title": en_t or ko_t,
                    "year": yr,
                    "poster_path": str(c.get("poster_path") or ""),
                    "vote_average": round(float(c.get("vote_average") or 0), 1),
                    "vote_count": vc,
                })
            films.sort(key=lambda x: (0 if x["poster_path"] else 1, -x["vote_count"], -x["year"]))
            return {"id": pid, "name": dname, "profile": profile, "films": films[:260]}

        newly_db = {}
        futs = {dkey: _YEAR_IDX_POOL.submit(_fetch_dir, dkey, did, dname, sample_tid) for dkey, did, dname, sample_tid in missing}
        for dkey, fut in futs.items():
            try:
                pl = fut.result(timeout=6.0)
                if pl:
                    out[dkey] = pl
                    newly_db[f"df:v2:{dkey}"] = pl
                    with _DIR_FILMO_LOCK:
                        if len(_DIR_FILMO_CACHE) > 600:
                            _DIR_FILMO_CACHE.clear()
                        _DIR_FILMO_CACHE[dkey] = (now + 86400.0, pl)
            except Exception:
                pass
        if newly_db:
            _akv_save_async(newly_db)

    resp = jsonify({"ok": True, "items": out})
    resp.headers["Cache-Control"] = "private, max-age=300"
    return resp


def _build_year_index_payload(year, key):
    """연도별 영화사 단면(Year Index) 생성기: RAM → PostgreSQL 영구 캐시 → TMDB 병렬 조회(v396)."""
    now = _time.monotonic()
    with _YEAR_IDX_LOCK:
        hit = _YEAR_IDX_CACHE.get(year)
        if hit and hit[0] > now:
            return hit[1], "RAM"

    # 2단계: PostgreSQL 영구 캐시 조회 (과거 연도 30일, 최근 2025~2026년 3일)
    db_ttl = (3 * 86400) if year >= 2025 else (30 * 86400)
    db_key = f"yi:v2:{year}"
    db_hit = _akv_get_one(db_key, db_ttl)
    if isinstance(db_hit, dict) and db_hit.get("ok") and db_hit.get("complete"):
        with _YEAR_IDX_LOCK:
            if len(_YEAR_IDX_CACHE) > 120:
                _YEAR_IDX_CACHE.clear()
            _YEAR_IDX_CACHE[year] = (now + 43200.0, db_hit)
        return db_hit, "DB"

    award_order = ("cannes", "berlin", "venice", "oscar")
    award_labels = {
        "cannes": "칸 황금종려상",
        "berlin": "베를린 황금곰상",
        "venice": "베니스 황금사자상",
        "oscar":  "아카데미 작품상",
    }
    raw_awards = []
    for kind in award_order:
        hit_row = next((r for r in _FESTIVAL_AWARDS_DB.get(kind, ()) if r[0] == year), None)
        if hit_row:
            raw_awards.append((kind, award_labels[kind], hit_row[1], hit_row[2], hit_row[3], None))
        else:
            raw_awards.append((kind, award_labels[kind], "", "", "", _festival_missing_reason(kind, year)))

    # 개별 수상작 DB 캐시도 1회 배치 조회해 중복 TMDB 검색 생략
    aw_db_hits = _akv_get_many([f"aw:v2:{item[0]}:{year}" for item in raw_awards if not item[5]], 90 * 86400)

    def _award_fallback(item):
        kind, lbl, ko, en, director, reason = item
        if reason:
            return {"kind": kind, "award": lbl, "empty": True, "reason": reason, "id": 0, "title": ""}
        return {
            "kind": kind, "award": lbl, "empty": False,
            "ko": ko, "en": en, "director": director,
            "id": 0, "title": ko or en, "original_title": en or ko,
            "year": str(year), "poster_path": "", "vote_average": 0.0,
        }

    def _norm_title(s):
        return re.sub(r"[^a-z0-9가-힣]", "", str(s or "").lower())

    def _pick_best_award_hit(res, en, ko):
        if not res:
            return None
        n_en = _norm_title(en)
        n_ko = _norm_title(ko)
        def _rank(m):
            rd = str(m.get("release_date") or "")[:4]
            ry = int(rd) if rd.isdigit() else 0
            diff = abs(ry - year) if ry > 0 else 99
            tier = 0 if diff <= 1 else (1 if diff <= 2 else (2 if diff <= 4 else 3))
            has_poster = 0 if m.get("poster_path") else 1
            mt = _norm_title(m.get("title") or "")
            mo = _norm_title(m.get("original_title") or "")
            exact = (n_en and (mt == n_en or mo == n_en)) or (n_ko and (mt == n_ko or mo == n_ko))
            if exact:
                t_rank = 0
            elif (n_en and len(n_en) >= 4 and (mt.startswith(n_en) or mo.startswith(n_en))) or (n_ko and len(n_ko) >= 2 and (n_ko in mt)):
                t_rank = 1
            else:
                t_rank = 2
            return (tier, t_rank, has_poster, diff, -int(m.get("vote_count") or 0))
        return sorted(res, key=_rank)[0]

    newly_db = {}

    def _resolve_award(item):
        kind, lbl, ko, en, director, reason = item
        if reason:
            return _award_fallback(item)
        ac_key = (kind, year)
        with _AWARD_RES_LOCK:
            ac_hit = _AWARD_RES_CACHE.get(ac_key)
            if ac_hit and ac_hit[0] > now:
                return ac_hit[1]
        db_aw = aw_db_hits.get(f"aw:v2:{kind}:{year}")
        if isinstance(db_aw, dict) and int(db_aw.get("id") or 0) > 0:
            with _AWARD_RES_LOCK:
                if len(_AWARD_RES_CACHE) > 800:
                    _AWARD_RES_CACHE.clear()
                _AWARD_RES_CACHE[ac_key] = (now + 86400.0, db_aw)
            return db_aw
        sr = _cur_tmdb_get("search/movie", {"query": en, "language": "ko-KR"}, key, 2.8)
        pool = list((sr.get("results") if isinstance(sr, dict) else None) or [])
        top = _pick_best_award_hit(pool, en, ko)
        top_yr = int(str(top.get("release_date") or "0")[:4]) if (top and str(top.get("release_date") or "")[:4].isdigit()) else 0
        n_en, n_ko = _norm_title(en), _norm_title(ko)
        top_exact = bool(top and (
            (n_en and (_norm_title(top.get("title")) == n_en or _norm_title(top.get("original_title")) == n_en)) or
            (n_ko and (_norm_title(top.get("title")) == n_ko or _norm_title(top.get("original_title")) == n_ko))
        ))
        need_extra = (not top) or (abs(top_yr - year) > 2) or (not top_exact) or (int(top.get("vote_count") or 0) < 40)
        if need_extra and ko:
            sr2 = _cur_tmdb_get("search/movie", {"query": ko, "language": "ko-KR"}, key, 3.2)
            pool.extend((sr2.get("results") if isinstance(sr2, dict) else None) or [])
        uniq_map = {}
        for m in pool:
            if isinstance(m, dict) and m.get("id"):
                uniq_map[int(m["id"])] = m
        top = _pick_best_award_hit(list(uniq_map.values()), en, ko)
        out_item = {
            "kind": kind,
            "award": lbl,
            "empty": False,
            "ko": ko,
            "en": en,
            "director": director,
            "id": int(top["id"]) if top and top.get("id") else 0,
            "title": str((top.get("title") if top else "") or ko),
            "original_title": str((top.get("original_title") if top else "") or en),
            "year": str((top.get("release_date") if top else "") or year)[:4],
            "poster_path": str((top.get("poster_path") if top else "") or ""),
            "vote_average": round(float((top.get("vote_average") if top else 0) or 0), 1),
        }
        if out_item["id"] > 0:
            newly_db[f"aw:v2:{kind}:{year}"] = out_item
            with _AWARD_RES_LOCK:
                if len(_AWARD_RES_CACHE) > 800:
                    _AWARD_RES_CACHE.clear()
                _AWARD_RES_CACHE[ac_key] = (now + 86400.0, out_item)
        return out_item

    def _pack_disc(d, limit):
        res = (d.get("results") if isinstance(d, dict) else None) or []
        out_l = []
        seen_id = set()
        for m in res:
            if not isinstance(m, dict) or not m.get("id"):
                continue
            mid = int(m["id"])
            if mid in seen_id or not m.get("poster_path"):
                continue
            seen_id.add(mid)
            out_l.append({
                "id": mid,
                "title": str(m.get("title") or m.get("original_title") or ""),
                "original_title": str(m.get("original_title") or ""),
                "year": str(m.get("release_date") or year)[:4],
                "poster_path": str(m.get("poster_path") or ""),
                "vote_average": round(float(m.get("vote_average") or 0), 1),
            })
            if len(out_l) >= limit:
                break
        return out_l

    min_vc = "400" if year >= 2000 else ("180" if year >= 1980 else ("80" if year >= 1960 else "35"))
    fut_awards = [_YEAR_IDX_POOL.submit(_resolve_award, a) for a in raw_awards]
    fut_kr = _YEAR_IDX_POOL.submit(_cur_tmdb_get, "discover/movie", {
        "language": "ko-KR", "primary_release_year": str(year),
        "with_original_language": "ko", "sort_by": "vote_count.desc", "include_adult": "false", "page": "1",
    }, key, 3.6)
    fut_rev = _YEAR_IDX_POOL.submit(_cur_tmdb_get, "discover/movie", {
        "language": "ko-KR", "primary_release_year": str(year),
        "sort_by": "revenue.desc", "vote_count.gte": "25" if year >= 1980 else "10",
        "include_adult": "false", "page": "1",
    }, key, 4.2)
    fut_rat = _YEAR_IDX_POOL.submit(_cur_tmdb_get, "discover/movie", {
        "language": "ko-KR", "primary_release_year": str(year),
        "sort_by": "vote_average.desc", "vote_count.gte": min_vc, "include_adult": "false", "page": "1",
    }, key, 4.2)

    awards_out = []
    for raw_item, f in zip(raw_awards, fut_awards):
        try:
            res_a = f.result(timeout=6.0)
            awards_out.append(res_a if isinstance(res_a, dict) else _award_fallback(raw_item))
        except Exception:
            awards_out.append(_award_fallback(raw_item))
    try:
        korean_out = _pack_disc(fut_kr.result(timeout=5.5), 12)
    except Exception:
        korean_out = []
    try:
        rev_list = _pack_disc(fut_rev.result(timeout=6.0), 18)
    except Exception:
        rev_list = []
    world_out = list(rev_list)
    # 고전 연도 등 흥행 집계 작품이 12편 미만일 때만 vote_count.desc 폴백 1회 추가 호출
    if len(world_out) < 12:
        try:
            pop_list = _pack_disc(_cur_tmdb_get("discover/movie", {
                "language": "ko-KR", "primary_release_year": str(year),
                "sort_by": "vote_count.desc", "include_adult": "false", "page": "1",
            }, key, 4.0), 18)
        except Exception:
            pop_list = []
        seen_w = {m["id"] for m in world_out}
        for m in pop_list:
            if len(world_out) >= 18:
                break
            if m["id"] not in seen_w:
                seen_w.add(m["id"])
                world_out.append(m)
    try:
        rated_out = _pack_disc(fut_rat.result(timeout=5.5), 18)
    except Exception:
        rated_out = []

    dec_key = (year // 10) * 10
    era_note = f"{year}년 · " + _ERA_NOTES.get(dec_key, "동시대 세계 영화사의 주요 작품 단면")
    all_awards_ok = len(awards_out) == 4 and all(a.get("empty") or int(a.get("id") or 0) > 0 for a in awards_out)
    payload = {
        "ok": True,
        "year": year,
        "eraNote": era_note,
        "awards": awards_out,
        "korean": korean_out,
        "world": world_out,
        "worldRated": rated_out,
        "complete": bool(all_awards_ok and len(world_out) >= 6),
    }
    if payload["complete"]:
        newly_db[db_key] = payload
        with _YEAR_IDX_LOCK:
            if len(_YEAR_IDX_CACHE) > 120:
                _YEAR_IDX_CACHE.clear()
            _YEAR_IDX_CACHE[year] = (now + 43200.0, payload)
    if newly_db:
        _akv_save_async(newly_db)
    return payload, "MISS"


def _prewarm_featured_years_bg():
    """유휴 백그라운드에서 대표 영화사의 해(12개) 중 PostgreSQL 미적재 연도만 천천히 선적재(최대 4개/회)."""
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return
    featured = (1994, 2019, 1999, 2003)
    existing = _akv_get_many([f"yi:v2:{y}" for y in featured], 25 * 86400)
    todo = [y for y in featured if f"yi:v2:{y}" not in existing]
    for y in todo[:2]:
        # 사용자 요청 유입 시 즉시 양보
        for _ in range(10):
            with _USER_CUR_LOCK:
                busy = (_USER_CUR_ACTIVE > 0) or ((_time.monotonic() - _LAST_USER_CUR_AT) < 4.0)
            if not busy:
                break
            _time.sleep(1.0)
        try:
            _build_year_index_payload(y, key)
        except Exception:
            pass
        _time.sleep(1.6)


@app.route("/api/year-index/<int:year>", methods=["GET"])
def api_year_index(year):
    """연도별 영화사 단면(Year Index): RAM → PostgreSQL 영구 캐시 → TMDB 병렬 조회(v396)."""
    if year < 1920 or year > 2026:
        return jsonify({"ok": False, "error": "지원 연도 범위는 1920~2026년입니다"}), 400
    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"ok": False, "error": "TMDB 키가 설정되지 않았습니다"}), 503
    payload, cache_src = _build_year_index_payload(year, key)
    resp = jsonify(payload)
    resp.headers["Cache-Control"] = "public, max-age=300" if payload.get("complete") else "no-store"
    resp.headers["X-Cache"] = cache_src
    return resp


# ──────────────────────────── v394: Elo 인생 영화 정밀 서열 엔진 (Canon Ranker · 계정 동기화 API) ────────────────────────────
_RANKER_TABLE_READY = False
_RANKER_TABLE_LOCK = _threading.Lock()


def _ensure_ranker_table(conn):
    global _RANKER_TABLE_READY
    if _RANKER_TABLE_READY:
        return
    with _RANKER_TABLE_LOCK:
        if _RANKER_TABLE_READY:
            return
        with conn.cursor() as cur:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS user_canon_ranker ("
                "user_id INTEGER PRIMARY KEY, "
                "payload JSONB NOT NULL, "
                "updated_at TIMESTAMPTZ NOT NULL DEFAULT now())"
            )
        conn.commit()
        _RANKER_TABLE_READY = True


@app.route("/api/ranker/state", methods=["GET", "POST"])
def api_ranker_state():
    """로그인 유저의 Elo 서열 상태(풀별 레이팅·대결 기록)를 PostgreSQL에 안전하게 동기화."""
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401

    import json as _rjson

    if request.method == "GET":
        try:
            with _db_conn() as conn:
                _ensure_ranker_table(conn)
                with conn.cursor() as cur:
                    cur.execute("SELECT payload FROM user_canon_ranker WHERE user_id = %s", (int(uid),))
                    row = cur.fetchone()
            pl = row[0] if row else None
            if isinstance(pl, str):
                pl = _rjson.loads(pl)
            resp = jsonify({"ok": True, "state": pl})
            resp.headers["Cache-Control"] = "no-store"
            return resp
        except Exception:
            return jsonify({"ok": True, "state": None})

    body = request.get_json(silent=True) or {}
    st = body.get("state")
    if not isinstance(st, dict) or not isinstance(st.get("pools"), dict):
        return jsonify({"ok": False, "error": "유효하지 않은 서열 데이터입니다"}), 400
    raw_txt = _rjson.dumps(st, ensure_ascii=False)
    if len(raw_txt.encode("utf-8")) > 350_000:
        return jsonify({"ok": False, "error": "서열 데이터 크기가 너무 큽니다"}), 413

    try:
        with _db_conn() as conn:
            _ensure_ranker_table(conn)
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO user_canon_ranker (user_id, payload, updated_at) "
                    "VALUES (%s, %s::jsonb, now()) "
                    "ON CONFLICT (user_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
                    (int(uid), raw_txt),
                )
            conn.commit()
        return jsonify({"ok": True})
    except Exception:
        return jsonify({"ok": False, "error": "저장에 실패했습니다"}), 500



# ──────────────────────────── v397: 특정 날짜의 극장가 타임머신 (Time-Machine Marquee) ────────────────────────────
_MARQUEE_CACHE = {}     # week_key -> (exp, dict)
_MARQUEE_LOCK = _threading.Lock()

# 연도별 한국·미국 평균 영화 관람권 가격 참고치(역사적 연평균 추정 테이블)
_TICKET_KR_BY_DECADE = [
    (1960, "약 30~80원"), (1970, "약 200~500원"), (1980, "약 1,500~2,500원"),
    (1990, "약 4,500~6,000원"), (1995, "약 6,000원"), (2000, "약 6,500~7,000원"),
    (2005, "약 7,000~8,000원"), (2010, "약 8,000~9,000원"), (2015, "약 9,000~10,000원"),
    (2020, "약 12,000원"), (2022, "약 14,000원"), (2024, "약 15,000원"),
]
_TICKET_US_BY_DECADE = [
    (1960, "$0.70~$1.30"), (1970, "$1.55~$2.50"), (1980, "$2.70~$4.00"),
    (1990, "$4.20"), (1995, "$4.35"), (2000, "$5.40"),
    (2005, "$6.40"), (2010, "$7.90"), (2015, "$8.40"),
    (2020, "$9.20"), (2022, "$10.50"), (2024, "$11.00+"),
]


def _estimate_ticket_price(year, table):
    val = table[0][1]
    for y_floor, txt in table:
        if year >= y_floor:
            val = txt
    return val


@app.route("/api/marquee", methods=["GET"])
def api_marquee():
    """특정 날짜(YYYY-MM-DD)에 극장 간판에 걸려 있던 글로벌·한국 상영작을 RAM → PostgreSQL → TMDB 순으로 복원(v397)."""
    raw_dt = (request.args.get("date") or "1994-10-14").strip()
    try:
        dt = datetime.date.fromisoformat(raw_dt)
    except Exception:
        return jsonify({"ok": False, "error": "날짜 형식은 YYYY-MM-DD 여야 합니다"}), 400
    if dt.year < 1950 or dt.year > 2026:
        return jsonify({"ok": False, "error": "지원 범위는 1950~2026년입니다"}), 400

    week_bucket = min(4, (dt.day - 1) // 7 + 1)
    wk_key = f"{dt.year:04d}-{dt.month:02d}-W{week_bucket}"
    db_key = f"mq:v1:{wk_key}"
    wd_names = ("월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일")
    date_ko = f"{dt.year}년 {dt.month}월 {dt.day}일"
    weekday_ko = wd_names[dt.weekday()]

    def _personalize(base_pl):
        out = dict(base_pl)
        out["date"] = dt.isoformat()
        out["dateKo"] = date_ko
        out["weekdayKo"] = weekday_ko
        return out

    now = _time.monotonic()
    with _MARQUEE_LOCK:
        hit = _MARQUEE_CACHE.get(wk_key)
        if hit and hit[0] > now:
            resp = jsonify(_personalize(hit[1]))
            resp.headers["Cache-Control"] = "public, max-age=600"
            resp.headers["X-Cache"] = "RAM"
            return resp

    db_ttl = (2 * 86400) if dt.year >= 2025 else (30 * 86400)
    db_hit = _akv_get_one(db_key, db_ttl)
    if isinstance(db_hit, dict) and db_hit.get("ok") and (db_hit.get("globalNow") or db_hit.get("koreanNow")):
        with _MARQUEE_LOCK:
            if len(_MARQUEE_CACHE) > 200:
                _MARQUEE_CACHE.clear()
            _MARQUEE_CACHE[wk_key] = (now + 43200.0, db_hit)
        resp = jsonify(_personalize(db_hit))
        resp.headers["Cache-Control"] = "public, max-age=600"
        resp.headers["X-Cache"] = "DB"
        return resp

    key = (os.environ.get("TMDB_API_KEY") or _SERVER_TMDB_KEY or "").strip()
    if not key:
        return jsonify({"ok": False, "error": "TMDB 키가 설정되지 않았습니다"}), 503

    # 고전 시기(<1980)는 일별 개봉 기록이 드물어 전후 60일로 창을 넓히고, 현대는 직전 42일 극장 상영권 조회
    if dt.year < 1980:
        g_from = (dt - datetime.timedelta(days=60)).isoformat()
        g_to = (dt + datetime.timedelta(days=30)).isoformat()
        k_from = (dt - datetime.timedelta(days=120)).isoformat()
        k_to = (dt + datetime.timedelta(days=60)).isoformat()
        win_lbl = "동시기 극장 개봉권 (±2개월)"
    else:
        g_from = (dt - datetime.timedelta(days=42)).isoformat()
        g_to = dt.isoformat()
        k_from = (dt - datetime.timedelta(days=56)).isoformat()
        k_to = dt.isoformat()
        win_lbl = "개봉 6주 이내 극장 상영권"

    g_params = {
        "language": "ko-KR",
        "primary_release_date.gte": g_from,
        "primary_release_date.lte": g_to,
        "sort_by": "revenue.desc" if dt.year >= 1980 else "vote_count.desc",
        "vote_count.gte": "20" if dt.year >= 1985 else "5",
        "include_adult": "false",
        "page": "1",
    }
    k_params = {
        "language": "ko-KR",
        "with_original_language": "ko",
        "primary_release_date.gte": k_from,
        "primary_release_date.lte": k_to,
        "sort_by": "vote_count.desc",
        "include_adult": "false",
        "page": "1",
    }

    fut_g = _YEAR_IDX_POOL.submit(_cur_tmdb_get, "discover/movie", g_params, key, 4.2)
    fut_k = _YEAR_IDX_POOL.submit(_cur_tmdb_get, "discover/movie", k_params, key, 4.2)

    def _pack_mq(d, limit):
        res = (d.get("results") if isinstance(d, dict) else None) or []
        out_l, seen_id = [], set()
        for m in res:
            if not isinstance(m, dict) or not m.get("id"):
                continue
            mid = int(m["id"])
            if mid in seen_id or not m.get("poster_path"):
                continue
            seen_id.add(mid)
            rd = str(m.get("release_date") or "")
            out_l.append({
                "id": mid,
                "title": str(m.get("title") or m.get("original_title") or ""),
                "original_title": str(m.get("original_title") or ""),
                "release_date": rd,
                "year": rd[:4] or str(dt.year),
                "poster_path": str(m.get("poster_path") or ""),
                "vote_average": round(float(m.get("vote_average") or 0), 1),
            })
            if len(out_l) >= limit:
                break
        return out_l

    try:
        g_list = _pack_mq(fut_g.result(timeout=5.5), 18)
    except Exception:
        g_list = []
    if len(g_list) < 8:
        g_fb = dict(g_params)
        g_fb["sort_by"] = "vote_count.desc"
        g_fb["vote_count.gte"] = "3"
        fb_res = _pack_mq(_cur_tmdb_get("discover/movie", g_fb, key, 4.0), 18)
        seen_g = {m["id"] for m in g_list}
        for m in fb_res:
            if len(g_list) >= 18:
                break
            if m["id"] not in seen_g:
                seen_g.add(m["id"])
                g_list.append(m)

    try:
        k_list = _pack_mq(fut_k.result(timeout=5.5), 12)
    except Exception:
        k_list = []

    dec_key = (dt.year // 10) * 10
    base_payload = {
        "ok": True,
        "windowLabel": win_lbl,
        "eraNote": f"{dt.year}년 · " + _ERA_NOTES.get(dec_key, "동시대 극장가 개봉작 아카이브"),
        "ticketKr": _estimate_ticket_price(dt.year, _TICKET_KR_BY_DECADE),
        "ticketUs": _estimate_ticket_price(dt.year, _TICKET_US_BY_DECADE),
        "globalNow": g_list,
        "koreanNow": k_list,
    }
    if len(g_list) >= 4:
        with _MARQUEE_LOCK:
            if len(_MARQUEE_CACHE) > 200:
                _MARQUEE_CACHE.clear()
            _MARQUEE_CACHE[wk_key] = (now + 43200.0, base_payload)
        _akv_save_async({db_key: base_payload})

    resp = jsonify(_personalize(base_payload))
    resp.headers["Cache-Control"] = "public, max-age=600" if len(g_list) >= 4 else "no-store"
    resp.headers["X-Cache"] = "MISS"
    return resp



# ──────────────────────────── v400: /api/* JSON 오류 보장 + 시네마 아키텍트(/api/watch/*) 안정화 래퍼 ────────────────────────────
from werkzeug.exceptions import HTTPException as _WerkzeugHTTPExc
import traceback as _tb


@app.errorhandler(_WerkzeugHTTPExc)
def _handle_http_exc_json(err):
    if (request.path or "").startswith("/api/"):
        resp = jsonify({"ok": False, "error": f"{err.name} ({err.code})"})
        resp.status_code = err.code or 500
        resp.headers["Cache-Control"] = "no-store"
        return resp
    return err


@app.errorhandler(Exception)
def _handle_unhandled_exc_json(err):
    if (request.path or "").startswith("/api/"):
        print(f"[api 500] {request.method} {request.path}: {err!r}", flush=True)
        _tb.print_exc()
        resp = jsonify({"ok": False, "error": f"서버 처리 오류 ({type(err).__name__}: {str(err)[:120]})"})
        resp.status_code = 500
        resp.headers["Cache-Control"] = "no-store"
        return resp
    raise err


def _install_watch_api_resilience():
    """v400: 시네마 아키텍트(custom-theaters)·상영관 개설 POST API의 일시적 DB 끊김 자동 복구 + HTML 500 원천 차단."""
    from functools import wraps as _wraps

    has_custom_theaters = any(r.rule == "/api/watch/custom-theaters" for r in app.url_map.iter_rules())

    for rule in list(app.url_map.iter_rules()):
        if not rule.rule.startswith("/api/watch/"):
            continue
        if not (rule.methods & {"POST", "PUT", "PATCH", "DELETE"}):
            continue
        ep = rule.endpoint
        orig_fn = app.view_functions.get(ep)
        if not orig_fn or getattr(orig_fn, "_fa_v400_wrapped", False):
            continue

        @_wraps(orig_fn)
        def _safe_watch_view(*args, __orig=orig_fn, __rule=rule.rule, **kwargs):
            last_err = None
            for attempt in range(2):
                try:
                    return __orig(*args, **kwargs)
                except _WerkzeugHTTPExc:
                    raise
                except Exception as exc:
                    last_err = exc
                    ename = type(exc).__name__
                    emsg = str(exc)
                    print(f"[watch api err] {request.method} {__rule} (try {attempt + 1}/2): {ename}: {emsg}", flush=True)
                    _tb.print_exc()
                    # Render Postgres 유휴 SSL 연결 끊김·트랜잭션 중단 시 1회 자동 재시도
                    is_transient = any(tok in (ename + " " + emsg).lower() for tok in (
                        "operational", "interface", "ssl", "closed", "connection", "broken pipe", "timeout", "infailedsqltransaction"
                    ))
                    if attempt == 0 and is_transient:
                        _time.sleep(0.15)
                        continue
                    break
            resp = jsonify({
                "ok": False,
                "error": f"상영관 요청 처리 중 오류가 발생했습니다 ({type(last_err).__name__}: {str(last_err)[:110]})"
            })
            resp.status_code = 500
            resp.headers["Cache-Control"] = "no-store"
            return resp

        _safe_watch_view._fa_v400_wrapped = True
        app.view_functions[ep] = _safe_watch_view

    # 혹시 배포 환경의 watch.py에 /api/watch/custom-theaters 라우트가 누락된 경우를 대비한 안전 폴백
    if not has_custom_theaters:
        @app.route("/api/watch/custom-theaters", methods=["GET", "POST"])
        def _fallback_custom_theaters():
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "CREATE TABLE IF NOT EXISTS custom_theaters ("
                        "id SERIAL PRIMARY KEY, user_id INTEGER, name TEXT NOT NULL, "
                        "tagline TEXT NOT NULL DEFAULT '', config JSONB NOT NULL, "
                        "is_public BOOLEAN NOT NULL DEFAULT TRUE, "
                        "created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())"
                    )
                conn.commit()
            if request.method == "GET":
                uid = session.get("user_id")
                with _db_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "SELECT id, user_id, name, tagline, config, is_public FROM custom_theaters "
                            "WHERE is_public = TRUE OR user_id = %s ORDER BY id DESC LIMIT 60",
                            (uid,),
                        )
                        rows = cur.fetchall()
                items = [
                    {"id": r[0], "user_id": r[1], "name": r[2], "tagline": r[3], "config": r[4], "is_public": bool(r[5])}
                    for r in rows
                ]
                return jsonify({"ok": True, "theaters": items, "items": items})
            uid = session.get("user_id")
            if not uid:
                return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
            body = request.get_json(silent=True) or {}
            name = str(body.get("name") or "").strip()[:60]
            if not name:
                return jsonify({"ok": False, "error": "상영관 이름을 입력해 주세요"}), 400
            tagline = str(body.get("tagline") or body.get("desc") or "").strip()[:120]
            is_pub = bool(body.get("is_public", body.get("public", True)))
            cfg = body.get("config") if isinstance(body.get("config"), dict) else body
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "INSERT INTO custom_theaters (user_id, name, tagline, config, is_public) "
                        "VALUES (%s, %s, %s, %s::jsonb, %s) RETURNING id",
                        (int(uid), name, tagline, json.dumps(cfg, ensure_ascii=False), is_pub),
                    )
                    new_id = cur.fetchone()[0]
                conn.commit()
            return jsonify({"ok": True, "id": new_id, "theater": {"id": new_id, "name": name, "tagline": tagline, "config": cfg, "is_public": is_pub}})


try:
    _install_watch_api_resilience()
except Exception as _w_err:
    print("[watch api resilience init warn]", repr(_w_err), flush=True)



def _install_low_mem_guard():
    """v418: 512MB 환경용 이미지 프록시 RAM 우회·tasting 동시성 제한·RSS 자동 정리."""
    import ctypes
    import gc
    from collections import OrderedDict
    from functools import wraps
    from itertools import islice

    img_re = re.compile(
        r"^(?:w92|w154|w185|w300|w342|w500|w780|w1280|h632|original)/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$"
    )
    probe_prefixes = ("w92/", "w154/", "w185/", "w300/")
    skip_cache_tokens = ("ROOM", "SESSION", "CLIENT", "USER", "LIVE", "SSE", "CHAT", "VOICE", "SIGNAL", "PEER", "P2P")
    img_lru = OrderedDict()  # subpath -> (bytes, mime)
    img_bytes = [0]
    img_lock = _threading.Lock()
    inflight = {}            # subpath -> [Event, result_tuple_or_None]
    inflight_lock = _threading.Lock()
    img_sem = _threading.BoundedSemaphore(8)
    max_img_bytes = 6 * 1024 * 1024
    max_img_items = 48
    max_single_stream = 4 * 1024 * 1024
    tasting_sem = _threading.BoundedSemaphore(2)
    trim_lock = _threading.Lock()
    last_trim = [0.0]

    try:
        libc = ctypes.CDLL("libc.so.6")
        libc.malloc_trim.argtypes = [ctypes.c_size_t]
        libc.malloc_trim.restype = ctypes.c_int
    except Exception:
        libc = None

    def read_rss_mb():
        try:
            with open("/proc/self/status", "r", encoding="utf-8") as fh:
                for line in fh:
                    if line.startswith("VmRSS:"):
                        return int(line.split()[1]) / 1024.0
        except Exception:
            return 0.0
        return 0.0

    def _entry_has_bytes(val):
        if isinstance(val, (bytes, bytearray)):
            return True
        if isinstance(val, (tuple, list)):
            return any(isinstance(x, (bytes, bytearray)) for x in val)
        return False

    def trim_watch_caches(max_items=20, trim_large_meta=False):
        lock = getattr(_watch, "_MEDIA_CACHE_LOCK", None)
        if lock is not None and not lock.acquire(timeout=0.05):
            return
        try:
            for attr, obj in list(vars(_watch).items()):
                if not (attr.endswith("_CACHE") and isinstance(obj, dict)):
                    continue
                if any(tok in attr for tok in skip_cache_tokens):
                    continue
                cur_len = len(obj)
                if cur_len <= max_items:
                    continue
                samples = list(islice(obj.values(), 5))
                if any(_entry_has_bytes(v) for v in samples):
                    drop_n = cur_len - max_items
                    for k in list(obj.keys())[:drop_n]:
                        obj.pop(k, None)
                elif trim_large_meta and cur_len > 300:
                    drop_n = cur_len - 150
                    for k in list(obj.keys())[:drop_n]:
                        obj.pop(k, None)
        finally:
            if lock is not None:
                lock.release()

    def maybe_trim(force=False):
        now_t = _time.monotonic()
        if not force and (now_t - last_trim[0] < 5.0):
            return
        if not trim_lock.acquire(blocking=False):
            return
        try:
            now_t = _time.monotonic()
            if not force and (now_t - last_trim[0] < 5.0):
                return
            rss = read_rss_mb()
            if not force and rss < 260.0:
                return
            last_trim[0] = now_t
            high = rss >= 320.0
            trim_watch_caches(0 if high else 20, trim_large_meta=high)
            with img_lock:
                img_lru.clear()
                img_bytes[0] = 0
            with _TMDB_PROXY_LOCK:
                if len(_TMDB_PROXY_CACHE) > 80:
                    for k in list(_TMDB_PROXY_CACHE.keys())[: len(_TMDB_PROXY_CACHE) - 80]:
                        _TMDB_PROXY_CACHE.pop(k, None)
            with _GZIP_LOCK:
                _GZIP_CACHE.clear()
            if high:
                keep_static = {"/app.css", "/app.js", "/chunks/films_catalog.js", "/chunks/home_decks.js"}
                with _HOT_STATIC_LOCK:
                    for k in list(_HOT_STATIC_MEM.keys()):
                        if k not in keep_static:
                            _HOT_STATIC_MEM.pop(k, None)
                if rss >= 360.0:
                    with _CUR_RESOLVE_LOCK:
                        if len(_CUR_RESOLVE_CACHE) > 650:
                            for k in list(_CUR_RESOLVE_CACHE.keys())[: len(_CUR_RESOLVE_CACHE) - 650]:
                                _CUR_RESOLVE_CACHE.pop(k, None)
                gc.collect()
                if libc is not None:
                    try:
                        libc.malloc_trim(0)
                    except Exception:
                        pass
        finally:
            trim_lock.release()

    def _fetch_tmdb_img_bounded(sub):
        if not img_sem.acquire(timeout=10.0):
            return (503, b"busy", "text/plain")
        try:
            url = f"https://image.tmdb.org/t/p/{sub}"
            with _TMDB_PROXY_SESSION.get(url, timeout=(4.0, 6.0), stream=True) as r:
                if not r.ok:
                    return (r.status_code, b"not found", "text/plain")
                cl_raw = r.headers.get("Content-Length")
                if cl_raw and cl_raw.isdigit() and int(cl_raw) > max_single_stream:
                    return (502, b"too large", "text/plain")
                buf = bytearray()
                for chunk in r.iter_content(chunk_size=65536):
                    if not chunk:
                        continue
                    buf.extend(chunk)
                    if len(buf) > max_single_stream:
                        return (502, b"too large", "text/plain")
                if not buf:
                    return (502, b"empty", "text/plain")
                mime = (r.headers.get("Content-Type") or "image/jpeg").split(";")[0].strip()
                return (200, bytes(buf), mime)
        except Exception:
            return (502, b"upstream error", "text/plain")
        finally:
            img_sem.release()

    for rule in list(app.url_map.iter_rules()):
        ep = rule.endpoint
        orig = app.view_functions.get(ep)
        if not orig or getattr(orig, "_fa_v418_guarded", False):
            continue
        if rule.rule == "/api/watch/tmdb-img/<path:subpath>":
            def _light_tmdb_img(subpath):
                sub = str(subpath or "").lstrip("/")
                if ".." in sub or not img_re.match(sub):
                    return "invalid path", 400
                skip_ram = sub.startswith(probe_prefixes)
                if not skip_ram:
                    with img_lock:
                        hit = img_lru.get(sub)
                        if hit is not None:
                            img_lru.move_to_end(sub)
                            return Response(hit[0], mimetype=hit[1], headers={"Cache-Control": "public, max-age=2592000, immutable"})
                slot = None
                is_owner = False
                with inflight_lock:
                    slot = inflight.get(sub)
                    if slot is None:
                        slot = [_threading.Event(), None]
                        inflight[sub] = slot
                        is_owner = True
                if is_owner:
                    try:
                        res = _fetch_tmdb_img_bounded(sub)
                        slot[1] = res
                    finally:
                        with inflight_lock:
                            inflight.pop(sub, None)
                        slot[0].set()
                else:
                    slot[0].wait(timeout=11.0)
                    res = slot[1] or (504, b"timeout", "text/plain")
                status_c, data, mime = res
                if status_c != 200:
                    hdrs = {"Retry-After": "1", "Cache-Control": "no-store"} if status_c == 503 else {"Cache-Control": "no-store"}
                    return Response(data, status=status_c, mimetype=mime, headers=hdrs)
                if not skip_ram and len(data) <= 600_000:
                    with img_lock:
                        if sub in img_lru:
                            old_b, _ = img_lru.pop(sub)
                            img_bytes[0] -= len(old_b)
                        img_lru[sub] = (data, mime)
                        img_bytes[0] += len(data)
                        while len(img_lru) > max_img_items or img_bytes[0] > max_img_bytes:
                            _, (ev_b, _) = img_lru.popitem(last=False)
                            img_bytes[0] -= len(ev_b)
                maybe_trim(False)
                return Response(data, mimetype=mime, headers={"Cache-Control": "public, max-age=2592000, immutable"})

            _light_tmdb_img._fa_v418_guarded = True
            app.view_functions[ep] = _light_tmdb_img
        elif rule.rule == "/api/watch/tasting-batch":
            @wraps(orig)
            def _guarded_tasting(*args, __orig=orig, **kwargs):
                if not tasting_sem.acquire(timeout=12.0):
                    resp = jsonify({"ok": False, "items": [], "error": "요청이 몰려 잠시 후 다시 시도해 주세요"})
                    resp.status_code = 503
                    resp.headers["Cache-Control"] = "no-store"
                    return resp
                try:
                    return __orig(*args, **kwargs)
                finally:
                    tasting_sem.release()
                    maybe_trim(False)

            _guarded_tasting._fa_v418_guarded = True
            app.view_functions[ep] = _guarded_tasting
        elif rule.rule.startswith(("/api/watch/quiz-img", "/api/watch/poster/", "/api/watch/shop-poster/")):
            @wraps(orig)
            def _guarded_media(*args, __orig=orig, **kwargs):
                try:
                    return __orig(*args, **kwargs)
                finally:
                    trim_watch_caches(20)
                    maybe_trim(False)

            _guarded_media._fa_v418_guarded = True
            app.view_functions[ep] = _guarded_media


try:
    _install_low_mem_guard()
except Exception as _lm_err:
    print("[low mem guard warn]", repr(_lm_err), flush=True)


if __name__ == "__main__":
    app.run(debug=True, port=5000)
