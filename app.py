# app.py — 구글 로그인이 붙은 서버

import os
from flask import Flask, jsonify, session, redirect, url_for, request, Response
from authlib.integrations.flask_client import OAuth
from dotenv import load_dotenv

import db
from cinema import bp as cinema_bp
from nationwide import bp as nationwide_bp
from biff import bp as biff_bp
from watch import bp as watch_bp
from critics import bp as critics_bp

load_dotenv()

# static_url_path="" — static 폴더의 파일을 주소 맨 위에서 바로 내보냅니다
app = Flask(__name__, static_folder="static", static_url_path="")
app.json.ensure_ascii = False

# 쿠키에 서명하는 데 쓰는 열쇠. 이게 없으면 session 을 쓸 수 없습니다.
app.secret_key = os.environ["FLASK_SECRET"]

app.register_blueprint(cinema_bp)
app.register_blueprint(nationwide_bp)
app.register_blueprint(biff_bp)
app.register_blueprint(watch_bp)          # 온라인 시네마(같이 보기) — watch.py
app.register_blueprint(critics_bp)        # IMDb · 메타크리틱 · 로튼토마토 — critics.py

oauth = OAuth(app)
google = oauth.register(
    name="google",
    client_id=os.environ["GOOGLE_CLIENT_ID"],
    client_secret=os.environ["GOOGLE_CLIENT_SECRET"],
    # 구글이 알려주는 설정 파일. 주소를 하나하나 적지 않아도 됩니다.
    server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
    client_kwargs={"scope": "openid email profile"},
)


@app.route("/")
def home():
    # 웹사이트를 서버가 직접 내보냅니다. 배포 직후 구버전 캐시가 남지 않게 no-cache 헤더를 붙입니다.
    resp = app.send_static_file("index.html")
    resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return resp


@app.route("/healthz")
def healthz():
    # 서버 깨우기·상태 확인 전용. DB 를 건드리지 않아 가볍고 빠릅니다.
    return "ok", 200, {"Cache-Control": "no-store"}


@app.route("/login")
def login():
    # 구글 로그인 화면으로 보냅니다. 돌아올 주소를 함께 알려줍니다.
    return google.authorize_redirect(url_for("callback", _external=True))


@app.route("/callback")
def callback():
    # 임시 코드를 사용자 정보로 바꿉니다. Authlib 이 교환을 대신 해줍니다.
    token = google.authorize_access_token()
    info = token["userinfo"]

    with db.connect() as conn:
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

    session["user_id"] = uid          # 번호표 발급
    # /me 는 JSON 만 돌려주는 주소라, 로그인 뒤에 거기로 보내면 글자만 뜹니다.
    # 사이트 첫 화면으로 돌려보내면 화면이 /me 로 로그인 상태를 스스로 확인합니다.
    return redirect("/")


@app.route("/me")
def me():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"logged_in": False}), 401

    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, name, nickname FROM users WHERE id = %s", (uid,)
            )
            row = cur.fetchone()

    # If the user id in session no longer exists in DB, clear session and treat as not logged in.
    if not row:
        session.clear()
        return jsonify({"logged_in": False}), 401

    return jsonify({
        "logged_in": True,
        "id": row[0],
        "email": row[1],
        "name": row[2],
        "nickname": row[3],           # 아직 안 정했으면 null
    })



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


@app.route("/api/records", methods=["GET"])
@login_required
def get_records(uid):
    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT tmdb_id, score, comment, watched_at, status, spoiler "
                "FROM records WHERE user_id = %s ORDER BY updated_at DESC",
                (uid,),
            )
            rows = cur.fetchall()

    return jsonify([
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

    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(UPSERT_RECORD, (uid,) + got)
        conn.commit()

    return jsonify({"ok": True, "tmdb_id": got[0]})


@app.route("/api/records/bulk", methods=["POST"])
@login_required
def save_records_bulk(uid):
    """여러 기록을 한 번에 저장합니다. 왓챠피디아·레터박스 가져오기처럼
       수백 편이 한꺼번에 바뀔 때, 요청을 편수만큼 보내면 DB 연결이 몰립니다."""
    body = request.get_json(silent=True) or {}
    items = body.get("records")
    if not isinstance(items, list):
        return jsonify({"error": "records 배열이 필요합니다"}), 400

    rows, bad = [], 0
    for it in items[:500]:
        got, err = _clean_record(it if isinstance(it, dict) else {})
        if err:
            bad += 1
            continue
        rows.append((uid,) + got)

    if rows:
        with db.connect() as conn:
            with conn.cursor() as cur:
                cur.executemany(UPSERT_RECORD, rows)
            conn.commit()

    return jsonify({"ok": True, "saved": len(rows), "skipped": bad})


@app.route("/api/records/<int:tmdb_id>", methods=["DELETE"])
@login_required
def delete_record(uid, tmdb_id):
    with db.connect() as conn:
        with conn.cursor() as cur:
            # user_id 조건이 반드시 있어야 합니다. 없으면 남의 기록도 지워집니다.
            cur.execute(
                "DELETE FROM records WHERE user_id = %s AND tmdb_id = %s",
                (uid, tmdb_id),
            )
            gone = cur.rowcount
        conn.commit()

    return jsonify({"ok": True, "deleted": gone})



import re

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

    with db.connect() as conn:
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



@app.route("/api/comments")
def public_comments():
    """한 작품에 달린 다른 사람들의 코멘트.
       로그인하지 않아도 읽을 수 있게 문지기를 붙이지 않습니다."""
    try:
        tmdb_id = int(request.args.get("tmdb_id", ""))
    except ValueError:
        return jsonify({"error": "tmdb_id 가 필요합니다"}), 400

    me = session.get("user_id")

    with db.connect() as conn:
        with conn.cursor() as cur:
            # 닉네임을 정하지 않은 사람의 글은 보여주지 않습니다.
            # 커뮤니티에 이름 없는 글이 섞이면 누가 썼는지 알 수 없습니다.
            cur.execute(
                "SELECT u.nickname, r.score, r.comment, r.spoiler, r.watched_at, "
                "       (r.user_id = %s) AS mine "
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
    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS collection_posters ("
                "  key TEXT PRIMARY KEY, tmdb_id INTEGER, "
                "  poster_path TEXT NOT NULL, year INTEGER, "
                "  updated_at TIMESTAMPTZ NOT NULL DEFAULT now())")
        conn.commit()
    _posters_ready = True


@app.route("/api/collection-posters", methods=["GET"])
def get_collection_posters():
    """모아 둔 표지 전부를 한 번에. {"제목|연도": [tmdb_id, "/경로.jpg", 연도], ...}
       ETag 가 같으면 304 로 본문 없이 답해 가볍게 다시 확인할 수 있습니다."""
    _ensure_posters_table()
    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT key, tmdb_id, poster_path, year FROM collection_posters")
            rows = cur.fetchall()

    data = {r[0]: [r[1], r[2], r[3]] for r in rows}
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    etag = '"' + hashlib.md5(body.encode("utf-8")).hexdigest() + '"'

    # no-cache = 매번 서버에 물어보되, 같으면 304 로 끝냅니다.
    # (max-age 를 주면 다른 사람이 고친 표지가 한참 뒤에야 보입니다)
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    if request.headers.get("If-None-Match") == etag:
        return Response(status=304, headers=headers)
    return Response(body, mimetype="application/json", headers=headers)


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
        with db.connect() as conn:
            with conn.cursor() as cur:
                cur.executemany(sql, rows)
            conn.commit()

    return jsonify({"ok": True, "received": len(rows)})


# ══════════ 자유게시판 ══════════
# 글쓰기는 로그인 + 닉네임이 있어야 하고, 읽기는 누구나 됩니다.

TITLE_MAX = 80
BODY_MAX = 4000


def _need_nick(uid):
    """닉네임이 없으면 글을 쓸 수 없습니다.
       게시판에 이름 없는 글이 섞이면 누가 썼는지 알 수 없습니다."""
    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT nickname FROM users WHERE id = %s", (uid,))
            r = cur.fetchone()
    return (r and r[0]) or None


@app.route("/api/posts", methods=["GET"])
def list_posts():
    """목록. 본문은 미리보기만 잘라 보냅니다."""
    try:
        page = max(1, int(request.args.get("page", 1)))
    except ValueError:
        page = 1
    size = 20
    me = session.get("user_id")

    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT count(*) FROM posts WHERE deleted_at IS NULL")
            total = cur.fetchone()[0]

            cur.execute(
                "SELECT p.id, u.nickname, p.title, "
                "       left(p.body, 120), p.created_at, "
                "       (p.user_id = %s) AS mine "
                "FROM posts p JOIN users u ON u.id = p.user_id "
                "WHERE p.deleted_at IS NULL "
                "ORDER BY p.created_at DESC LIMIT %s OFFSET %s",
                (me, size, (page - 1) * size))
            rows = cur.fetchall()

    return jsonify({
        "total": total, "page": page, "size": size,
        "items": [{
            "id": r[0], "who": r[1], "title": r[2],
            "preview": r[3], "at": r[4].isoformat(), "mine": bool(r[5]),
        } for r in rows],
    })


@app.route("/api/posts/<int:pid>", methods=["GET"])
def read_post(pid):
    me = session.get("user_id")
    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT p.id, u.nickname, p.title, p.body, p.created_at, "
                "       p.updated_at, (p.user_id = %s) AS mine "
                "FROM posts p JOIN users u ON u.id = p.user_id "
                "WHERE p.id = %s AND p.deleted_at IS NULL",
                (me, pid))
            r = cur.fetchone()
    if not r:
        return jsonify({"error": "없는 글입니다"}), 404
    return jsonify({"id": r[0], "who": r[1], "title": r[2], "body": r[3],
                    "at": r[4].isoformat(), "edited": (r[5].isoformat() if r[5] else None),
                    "mine": bool(r[6])})


def _read_post_body():
    """제목·본문을 검사해 돌려줍니다. 문제가 있으면 (None, 오류응답)."""
    b = request.get_json(silent=True) or {}
    title = str(b.get("title", "")).strip()
    body = str(b.get("body", "")).strip()
    if not title:
        return None, (jsonify({"error": "제목을 적어주세요"}), 400)
    if not body:
        return None, (jsonify({"error": "내용을 적어주세요"}), 400)
    return (title[:TITLE_MAX], body[:BODY_MAX]), None


@app.route("/api/posts", methods=["POST"])
@login_required
def write_post(uid):
    # 값 검사를 먼저 합니다. DB 에 다녀오기 전에 걸러내면
    # 잘못된 요청 때문에 DB 를 건드리는 일이 없습니다.
    got, err = _read_post_body()
    if err:
        return err
    title, body = got

    if not _need_nick(uid):
        return jsonify({"error": "닉네임을 먼저 정해주세요"}), 400

    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO posts (user_id, title, body) "
                "VALUES (%s, %s, %s) RETURNING id",
                (uid, title, body))
            pid = cur.fetchone()[0]
        conn.commit()
    return jsonify({"ok": True, "id": pid})


@app.route("/api/posts/<int:pid>", methods=["PUT"])
@login_required
def edit_post(uid, pid):
    got, err = _read_post_body()
    if err:
        return err
    title, body = got

    with db.connect() as conn:
        with conn.cursor() as cur:
            # user_id 조건이 반드시 있어야 합니다. 없으면 남의 글도 고쳐집니다.
            cur.execute(
                "UPDATE posts SET title = %s, body = %s, updated_at = now() "
                "WHERE id = %s AND user_id = %s AND deleted_at IS NULL",
                (title, body, pid, uid))
            n = cur.rowcount
        conn.commit()
    if not n:
        return jsonify({"error": "내 글이 아니거나 없는 글입니다"}), 403
    return jsonify({"ok": True})


@app.route("/api/posts/<int:pid>", methods=["DELETE"])
@login_required
def remove_post(uid, pid):
    with db.connect() as conn:
        with conn.cursor() as cur:
            # 실제로 지우지 않고 표시만 합니다. 되살릴 수 있고,
            # 실수로 남의 글을 지우는 사고에도 대비가 됩니다.
            cur.execute(
                "UPDATE posts SET deleted_at = now() "
                "WHERE id = %s AND user_id = %s AND deleted_at IS NULL",
                (pid, uid))
            n = cur.rowcount
        conn.commit()
    if not n:
        return jsonify({"error": "내 글이 아니거나 없는 글입니다"}), 403
    return jsonify({"ok": True})



# ── 필모그래피 외국어 제목 한글 통일 번역 API (메모리 캐시 + 병렬 처리) ──
import concurrent.futures as _cf
import re as _re
import threading as _threading
import time as _time
import requests as _requests

_TR_CACHE = {}           # (tl, text) -> (expires_at, translated)
_TR_LOCK = _threading.Lock()
_TR_MAX = 4000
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
    return redirect("/")


# Render 무료 플랜이 15분 뒤 서버를 끄지 않도록 스스로 깨우는 스레드.
# gunicorn 으로 불러올 때도 실행되도록 __main__ 밖에 둡니다.
# (RENDER_EXTERNAL_URL 이 없는 내 컴퓨터에서는 아무 일도 하지 않습니다)
import keepalive
keepalive.start()


if __name__ == "__main__":
    app.run(debug=True, port=5000)
