# talk.py — 최근 이슈 영화 실시간 톡 (PostgreSQL 영구 저장 + SSE 실시간 브로드캐스트)

import json
import queue
import threading
import time
from flask import Blueprint, Response, jsonify, request, session, stream_with_context

import db

def _db_conn():
    fn = getattr(db, "pooled_connect", None)
    return fn() if callable(fn) else db.connect()

bp = Blueprint("talk", __name__)

_TABLE_READY = False
_TABLE_LOCK = threading.Lock()

_ROOMS_LOCK = threading.Lock()
_SUBS = {}          # tmdb_id -> set[queue.Queue]
_ROOM_META = {}     # tmdb_id -> {"title": ..., "poster": ...}
_RATE_LIMIT = {}    # user_id -> last_post_ts


def _ensure_table():
    global _TABLE_READY
    if _TABLE_READY:
        return
    with _TABLE_LOCK:
        if _TABLE_READY:
            return
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS talk_messages (
                      id          SERIAL PRIMARY KEY,
                      tmdb_id     INTEGER NOT NULL,
                      movie_title TEXT NOT NULL DEFAULT '',
                      poster_path TEXT NOT NULL DEFAULT '',
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      body        TEXT NOT NULL,
                      spoiler     BOOLEAN NOT NULL DEFAULT false,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
                    )
                    """
                )
                cur.execute(
                    "CREATE INDEX IF NOT EXISTS idx_talk_tmdb_id ON talk_messages (tmdb_id, id DESC)"
                )
            conn.commit()
        _TABLE_READY = True


def _online_count(tmdb_id):
    with _ROOMS_LOCK:
        return len(_SUBS.get(tmdb_id) or ())


def _broadcast(tmdb_id, event_name, payload):
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    frame = f"event: {event_name}\ndata: {data}\n\n"
    with _ROOMS_LOCK:
        qs = list(_SUBS.get(tmdb_id) or ())
    for q in qs:
        try:
            q.put_nowait(frame)
        except queue.Full:
            pass


def _broadcast_presence(tmdb_id):
    _broadcast(tmdb_id, "presence", {"tmdb_id": tmdb_id, "online": _online_count(tmdb_id)})


@bp.route("/api/talk/rooms", methods=["GET"])
def list_talk_rooms():
    """대화가 오간 활성 톡방 목록 + 현재 실시간 접속자 수를 반환합니다."""
    _ensure_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                WITH agg AS (
                  SELECT tmdb_id, COUNT(*)::int AS msg_count, MAX(id) AS last_id
                  FROM talk_messages
                  GROUP BY tmdb_id
                )
                SELECT a.tmdb_id, a.msg_count,
                       m.movie_title, m.poster_path, m.body, m.spoiler, m.created_at,
                       COALESCE(u.nickname, '시네필') AS nickname
                FROM agg a
                JOIN talk_messages m ON m.id = a.last_id
                LEFT JOIN users u ON u.id = m.user_id
                ORDER BY m.created_at DESC
                LIMIT 36
                """
            )
            rows = cur.fetchall()

    with _ROOMS_LOCK:
        online_map = {tid: len(qs) for tid, qs in _SUBS.items() if qs}
        meta_snap = dict(_ROOM_META)

    seen = set()
    rooms = []
    for r in rows:
        tid = int(r[0])
        seen.add(tid)
        m_meta = meta_snap.get(tid) or {}
        rooms.append({
            "tmdb_id": tid,
            "msg_count": int(r[1] or 0),
            "title": r[2] or m_meta.get("title") or "",
            "poster_path": r[3] or m_meta.get("poster") or "",
            "last_body": "스포일러가 포함된 메시지입니다" if r[5] else str(r[4] or ""),
            "last_spoiler": bool(r[5]),
            "last_at": r[6].isoformat() if r[6] else "",
            "last_nick": r[7] or "시네필",
            "online": online_map.get(tid, 0),
        })

    # 아직 메시지는 없지만 지금 누군가 접속 중인 방도 상단에 포함
    for tid, cnt in online_map.items():
        if tid in seen or cnt <= 0:
            continue
        m_meta = meta_snap.get(tid) or {}
        if not m_meta.get("title"):
            continue
        rooms.append({
            "tmdb_id": tid,
            "msg_count": 0,
            "title": m_meta.get("title") or "",
            "poster_path": m_meta.get("poster") or "",
            "last_body": "",
            "last_spoiler": False,
            "last_at": "",
            "last_nick": "",
            "online": cnt,
        })

    rooms.sort(key=lambda x: (1 if x["online"] > 0 else 0, x["online"], x["last_at"]), reverse=True)
    online_total = sum(online_map.values())
    return jsonify({"ok": True, "online_total": online_total, "rooms": rooms})


@bp.route("/api/talk/<int:tmdb_id>/messages", methods=["GET"])
def get_talk_messages(tmdb_id):
    """특정 영화 톡방의 최근 메시지 80건과 현재 접속자 수를 반환합니다."""
    if tmdb_id <= 0:
        return jsonify({"error": "잘못된 영화 ID입니다"}), 400
    _ensure_table()
    me = session.get("user_id")
    title = str(request.args.get("title") or "").strip()[:120]
    poster = str(request.args.get("poster") or "").strip()[:240]
    if title or poster:
        with _ROOMS_LOCK:
            cur_m = _ROOM_META.get(tmdb_id) or {}
            _ROOM_META[tmdb_id] = {
                "title": title or cur_m.get("title") or "",
                "poster": poster or cur_m.get("poster") or "",
            }

    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*)::int FROM talk_messages WHERE tmdb_id = %s", (tmdb_id,))
            total_cnt = int((cur.fetchone() or [0])[0] or 0)
            cur.execute(
                """
                SELECT m.id, m.user_id, COALESCE(u.nickname, '시네필') AS nickname,
                       m.body, m.spoiler, m.created_at, r.score
                FROM talk_messages m
                LEFT JOIN users u ON u.id = m.user_id
                LEFT JOIN records r ON r.user_id = m.user_id AND r.tmdb_id = m.tmdb_id
                WHERE m.tmdb_id = %s
                ORDER BY m.id DESC
                LIMIT 80
                """,
                (tmdb_id,),
            )
            rows = cur.fetchall()

    rows.reverse()
    msgs = [
        {
            "id": int(r[0]),
            "user_id": int(r[1]),
            "nickname": r[2] or "시네필",
            "body": r[3] or "",
            "spoiler": bool(r[4]),
            "created_at": r[5].isoformat() if r[5] else "",
            "score": float(r[6]) if r[6] is not None and float(r[6]) > 0 else 0,
            "mine": bool(me and int(r[1]) == int(me)),
        }
        for r in rows
    ]
    return jsonify({
        "ok": True,
        "tmdb_id": tmdb_id,
        "online": _online_count(tmdb_id),
        "msg_count": total_cnt,
        "messages": msgs,
    })


@bp.route("/api/talk/<int:tmdb_id>/stream", methods=["GET"])
def stream_talk(tmdb_id):
    """영화 톡방 실시간 SSE 스트림 (메시지·삭제·접속자 수 실시간 Push)."""
    if tmdb_id <= 0:
        return "invalid tmdb_id", 400
    _ensure_table()
    title = str(request.args.get("title") or "").strip()[:120]
    poster = str(request.args.get("poster") or "").strip()[:240]
    if title or poster:
        with _ROOMS_LOCK:
            cur_m = _ROOM_META.get(tmdb_id) or {}
            _ROOM_META[tmdb_id] = {
                "title": title or cur_m.get("title") or "",
                "poster": poster or cur_m.get("poster") or "",
            }

    q = queue.Queue(maxsize=64)
    with _ROOMS_LOCK:
        _SUBS.setdefault(tmdb_id, set()).add(q)
        cur_online = len(_SUBS[tmdb_id])

    _broadcast_presence(tmdb_id)

    @stream_with_context
    def _gen():
        try:
            init_payload = json.dumps({"tmdb_id": tmdb_id, "online": cur_online}, separators=(",", ":"))
            yield f"event: presence\ndata: {init_payload}\n\n"
            while True:
                try:
                    frame = q.get(timeout=20.0)
                    yield frame
                except queue.Empty:
                    yield ": ping\n\n"
        finally:
            with _ROOMS_LOCK:
                subs = _SUBS.get(tmdb_id)
                if subs is not None:
                    subs.discard(q)
                    if not subs:
                        _SUBS.pop(tmdb_id, None)
            _broadcast_presence(tmdb_id)

    headers = {
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }
    return Response(_gen(), mimetype="text/event-stream", headers=headers)


@bp.route("/api/talk/<int:tmdb_id>/messages", methods=["POST"])
def post_talk_message(tmdb_id):
    """영화 톡방에 새 메시지를 등록하고 모든 접속자에게 실시간 브로드캐스트합니다."""
    if tmdb_id <= 0:
        return jsonify({"error": "잘못된 영화 ID입니다"}), 400
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "로그인이 필요합니다"}), 401

    now = time.time()
    prev_ts = _RATE_LIMIT.get(uid, 0.0)
    if now - prev_ts < 0.7:
        return jsonify({"error": "잠시 후 다시 전송해 주세요"}), 429
    _RATE_LIMIT[uid] = now

    body_json = request.get_json(silent=True) or {}
    text = str(body_json.get("body") or "").strip()
    if not text:
        return jsonify({"error": "메시지를 입력해 주세요"}), 400
    if len(text) > 500:
        text = text[:500]

    spoiler = bool(body_json.get("spoiler"))
    movie_title = str(body_json.get("title") or "").strip()[:120]
    poster_path = str(body_json.get("poster_path") or "").strip()[:240]

    _ensure_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT nickname FROM users WHERE id = %s", (uid,))
            urow = cur.fetchone()
            nick = (urow[0] or "").strip() if urow else ""
            if not nick:
                return jsonify({"error": "먼저 닉네임을 설정해 주세요", "need_nick": True}), 400

            cur.execute(
                "SELECT score FROM records WHERE user_id = %s AND tmdb_id = %s",
                (uid, tmdb_id),
            )
            rrow = cur.fetchone()
            my_score = float(rrow[0]) if rrow and rrow[0] is not None and float(rrow[0]) > 0 else 0

            cur.execute(
                """
                INSERT INTO talk_messages (tmdb_id, movie_title, poster_path, user_id, body, spoiler)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id, created_at
                """,
                (tmdb_id, movie_title, poster_path, uid, text, spoiler),
            )
            mid, created_at = cur.fetchone()
        conn.commit()

    if movie_title or poster_path:
        with _ROOMS_LOCK:
            cur_m = _ROOM_META.get(tmdb_id) or {}
            _ROOM_META[tmdb_id] = {
                "title": movie_title or cur_m.get("title") or "",
                "poster": poster_path or cur_m.get("poster") or "",
            }

    msg_obj = {
        "id": int(mid),
        "user_id": int(uid),
        "nickname": nick,
        "body": text,
        "spoiler": spoiler,
        "created_at": created_at.isoformat() if created_at else "",
        "score": my_score,
    }
    _broadcast(tmdb_id, "msg", msg_obj)
    return jsonify({"ok": True, "message": dict(msg_obj, mine=True)})


@bp.route("/api/talk/<int:tmdb_id>/messages/<int:mid>", methods=["DELETE"])
def delete_talk_message(tmdb_id, mid):
    """내가 작성한 톡 메시지를 삭제하고 실시간으로 반영합니다."""
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "로그인이 필요합니다"}), 401
    _ensure_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM talk_messages WHERE id = %s AND tmdb_id = %s AND user_id = %s RETURNING id",
                (mid, tmdb_id, uid),
            )
            deleted = cur.fetchone()
        conn.commit()
    if not deleted:
        return jsonify({"error": "삭제할 수 없는 메시지입니다"}), 404
    _broadcast(tmdb_id, "delete", {"id": int(mid), "tmdb_id": int(tmdb_id)})
    return jsonify({"ok": True, "id": int(mid)})
