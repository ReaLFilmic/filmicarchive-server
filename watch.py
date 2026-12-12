# watch.py — 온라인 시네마(같이 보기) 방 서버
#
# 한 줄 요약
#   방을 만들면 3D 극장이 열리고, 들어온 사람들이 좌석에 앉아 같은 영상을 같은 순간에 봅니다.
#   이 파일은 "방" 의 상태(누가 어디 앉았는지, 지금 몇 초를 재생 중인지, 자막, 채팅)를 들고 있다가
#   방 안의 모든 사람에게 전달하는 일만 합니다. 영상 파일 자체는 서버를 지나가지 않습니다.
#
# 통신 방식
#   서버 → 브라우저 : SSE (EventSource).  GET  /api/watch/<방>/events?mid=…
#   브라우저 → 서버 : 일반 POST.          POST /api/watch/<방>/act
#   WebSocket 을 쓰지 않은 이유 — 새 라이브러리 없이 Flask 만으로 돌아가서 배포할 때 걸릴 게 없습니다.
#
# 주의 (배포)
#   방 상태는 이 프로세스의 메모리에 있습니다. 그래서 gunicorn 일꾼(worker)이 반드시 1개여야 하고,
#   SSE 연결이 일꾼을 붙잡으므로 스레드가 많아야 합니다 → 같은 폴더의 gunicorn.conf.py 가 그렇게 설정합니다.
#   서버가 재시작되면 방은 사라집니다(DB 에 저장하지 않습니다).

import base64
import concurrent.futures
import html as _html
import json
import math
import os
import queue
import re
import unicodedata
import secrets
import requests
import threading
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, quote_plus, unquote, urlparse
from urllib.request import Request, urlopen

from flask import Blueprint, Response, current_app, jsonify, request, session, stream_with_context
from slides_parser import parse_presentation
import db

bp = Blueprint("watch", __name__)

# ── 극장 규격 (클라이언트 theater.js 의 좌석 배치와 같아야 합니다) ──
SEAT_ROWS = 16
SEAT_COLS = 18
THEATER_SEAT_COUNT = SEAT_ROWS * SEAT_COLS
LOUNGE_SEAT_COUNT = 24
SEAT_COUNT = THEATER_SEAT_COUNT + LOUNGE_SEAT_COUNT

THEMES = ("classic", "chanel", "hk94", "imax", "sphere", "frutiger", "nostalgia", "dreamcore", "y2k", "y2k_future", "starwars", "dragoninn", "mallsoft", "twinpeaks", "poolcore", "kdept89", "kmart90", "again2016", "wallgirl", "allianz", "hogwarts", "starklab", "jackrabbit", "parasite", "ivory", "custom")
CONTROLS = ("all", "host")
EMOJIS = ("👏", "😂", "😮", "😢", "❤️", "🔥", "👍", "🍿")
AVATAR_COLORS = 10

MAX_ROOMS = 300
MAX_ROOMS_PER_IP = 5
DEFAULT_MAX_PEOPLE = 30
GRACE_SECONDS = 20          # 연결이 끊겨도 이 시간 안에 돌아오면 자리를 지켜 줍니다
EMPTY_ROOM_TTL = 600        # 아무도 없는 방은 10분 뒤에 지웁니다
CHAT_KEEP = 60
SUB_MAX_CUES = 30000
SUB_MAX_BYTES = 3_000_000
RTC_KINDS = ("want", "offer", "answer", "ice", "bye", "nosrc", "qual",
             "s-want", "s-offer", "s-answer", "s-ice",   # s- 는 파일 조각 스트리밍(stream.js)
             "s-pjoin", "s-poffer", "s-panswer", "s-pice", "s-pbye",  # 시청자 간 P2P 스웜 릴레이
             "v-join", "v-leave", "v-offer", "v-answer", "v-ice")  # v- 는 카페 라운지 보이스(voice.js)
RTC_MAX_BYTES = 24_000      # SDP 한 통이 보통 3~10KB 입니다
CODE_RE = re.compile(r"^[a-z0-9]{4,12}$")
YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
CTRL_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f<>]")
# 자막 대사는 줄바꿈(\n)과 부등호를 그대로 둡니다. 화면에 그릴 때 글자로만 그리기 때문에 안전합니다.
CUE_CTRL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")

LOCK = threading.RLock()
ROOMS = {}          # 방 코드 → Room
_gc_started = False


# ──────────────────────────── 데이터 ────────────────────────────

class Member:
    def __init__(self, name, color, cid, ip):
        self.mid = secrets.token_hex(16)       # 비밀 번호표. 본인만 압니다
        self.uid = secrets.token_hex(3)        # 다른 사람에게 보이는 번호
        self.name = name
        self.color = color
        self.cid = cid
        self.ip = ip
        self.x, self.z, self.ry, self.hp = 0.0, 26.6, 0.0, 0.0   # ry 0 = 화면(앞쪽) 보기
        self.seat = -1
        self.zone = "theater"
        self.mic = False
        self.queues = []                        # 열려 있는 SSE 연결들
        self.joined = time.time()
        self.last_seen = time.time()
        self.buckets = {}

    def public(self, room):
        return {
            "uid": self.uid, "name": self.name, "color": self.color,
            "x": round(self.x, 2), "z": round(self.z, 2),
            "ry": round(self.ry, 2), "hp": round(self.hp, 2),
            "seat": self.seat, "zone": self.zone, "mic": self.mic, "host": room.host_mid == self.mid,
        }


class Room:
    def __init__(self, code, title, public, control, theme, max_people, ip):
        self.code = code
        self.title = title
        self.public = public
        self.control = control
        self.theme = theme
        self.max = max_people
        self.ip = ip
        self.host_key = secrets.token_hex(12)   # 만든 사람만 가진 열쇠(새로고침해도 방장 복귀)
        self.host_mid = None
        self.created = time.time()
        self.empty_since = time.time()
        self.members = {}                       # mid → Member
        self.banned = set()                     # 강퇴된 cid
        self.media = None
        self.media_v = 0
        self.deck = None
        self.swarm = set()
        self.lounge_music = None
        self.lounge_music_v = 0
        self.posters = {}                       # slot -> {"tmdb_id": int, "title": str, "sub": str}
        self.schedule = None                    # 상영회 예약 정보 {start_at, started, post_id, has_lp}
        self.play = {"playing": False, "pos": 0.0, "ref": time.time(), "rate": 1.0}
        self.sub = None                         # {"name","v","by","offset","cues"}
        self.sub_v = 0
        self.chat = []
        self.custom_theater = None  # {"id", "name", "author", "config"}
        self.projection = {"mode": "digital", "grain": 0.0, "jitter": 0.0, "vignette": 0.0, "focus": 0.0, "mask": "none"}

    # 사람 목록을 uid 로 찾기
    def by_uid(self, uid):
        for m in self.members.values():
            if m.uid == uid:
                return m
        return None

    def seat_map(self):
        return {m.seat: m.uid for m in self.members.values() if m.seat >= 0}

    def host_uid(self):
        h = self.members.get(self.host_mid)
        return h.uid if h else None


# ──────────────────────────── 도우미 ────────────────────────────

def _now():
    return time.time()


def _clean(s, n):
    s = CTRL_CHARS.sub("", str(s or ""))
    return re.sub(r"\s+", " ", s).strip()[:n]


def _ip():
    # Render 같은 프록시 뒤에서는 실제 접속자 주소가 X-Forwarded-For 첫 칸에 있습니다.
    fwd = request.headers.get("X-Forwarded-For", "")
    return (fwd.split(",")[0].strip() or request.remote_addr or "?")[:64]


def _num(v, lo, hi, default=0.0):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return default
    if f != f or f in (float("inf"), float("-inf")):
        return default
    return max(lo, min(hi, f))


def _allow(m, key, per_sec, burst):
    """아주 단순한 토큰 통. 한 사람이 요청을 쏟아붓는 것을 막습니다."""
    t = time.monotonic()
    last, tok = m.buckets.get(key, (t, burst))
    tok = min(burst, tok + (t - last) * per_sec)
    if tok < 1:
        m.buckets[key] = (t, tok)
        return False
    m.buckets[key] = (t, tok - 1)
    return True


def _expected(room, at=None):
    """지금(또는 at) 시점에 재생 위치가 몇 초여야 하는지."""
    p = room.play
    at = _now() if at is None else at
    if not p["playing"]:
        return p["pos"]
    return p["pos"] + (at - p["ref"]) * p["rate"]


def _sse(event, data):
    return "event: %s\ndata: %s\n\n" % (
        event, json.dumps(data, ensure_ascii=False, separators=(",", ":")))


def _broadcast(room, event, data, skip_mid=None):
    msg = _sse(event, data)
    for m in list(room.members.values()):
        if m.mid == skip_mid:
            continue
        for q in list(m.queues):
            try:
                q.put_nowait(msg)
            except queue.Full:
                # 너무 밀린 연결은 끊습니다. 브라우저가 알아서 다시 붙고, 그때 전체 상태를 새로 받습니다.
                try:
                    q.put_nowait(None)
                except queue.Full:
                    pass


def _send_to(m, event, data):
    """한 사람에게만 보냅니다 (WebRTC 연결 신호처럼 둘만 알면 되는 것)."""
    msg = _sse(event, data)
    for q in list(m.queues):
        try:
            q.put_nowait(msg)
        except queue.Full:
            pass


def _close_room(room, why="deleted"):
    """방을 지웁니다. 안에 있던 사람들에게 알리고 연결을 끊습니다."""
    _broadcast(room, "closed", {"why": why})
    for m in list(room.members.values()):
        for q in list(m.queues):
            try:
                q.put_nowait(None)
            except queue.Full:
                pass
        m.queues.clear()
    room.deck = None
    room.swarm.clear()
    room.members.clear()
    ROOMS.pop(room.code, None)


def _snapshot(room):
    sub = room.sub
    return {
        "code": room.code, "title": room.title, "public": room.public,
        "control": room.control, "theme": room.theme, "max": room.max,
        "host": room.host_uid(),
        "members": [m.public(room) for m in room.members.values()],
        "media": room.media,
        "swarm": sorted(room.swarm),
        "lounge_music": dict(room.lounge_music) if room.lounge_music else None,
        "posters": {k: dict(v) for k, v in (room.posters or {}).items()},
        "custom_theater": dict(room.custom_theater) if room.custom_theater else None,
        "projection": dict(room.projection) if room.projection else None,
        "schedule": dict(room.schedule) if room.schedule else None,
        "play": {"playing": room.play["playing"], "pos": room.play["pos"],
                 "ref": room.play["ref"], "rate": room.play["rate"]},
        "sub": ({"name": sub["name"], "v": sub["v"], "by": sub["by"],
                 "offset": sub["offset"], "count": len(sub["cues"])} if sub else None),
        "chat": room.chat[-30:],
        "t": _now(),
    }


def _pick_host(room):
    """방장이 나가면 가장 오래 있던 사람에게 넘깁니다."""
    if room.host_mid in room.members:
        return
    room.host_mid = None
    if room.members:
        nxt = min(room.members.values(), key=lambda m: m.joined)
        room.host_mid = nxt.mid
        _broadcast(room, "host", {"uid": nxt.uid})


def _remove_member(room, m, why="leave"):
    if m.mid not in room.members:
        return
    del room.members[m.mid]
    was_swarm = m.uid in room.swarm
    if was_swarm:
        room.swarm.discard(m.uid)
    for q in list(m.queues):
        try:
            q.put_nowait(None)
        except queue.Full:
            pass
    m.queues.clear()
    _broadcast(room, "leave", {"uid": m.uid, "why": why})
    if was_swarm:
        _broadcast(room, "swarm", {"v": room.media_v, "peers": sorted(room.swarm)})
    _pick_host(room)
    if not room.members:
        room.empty_since = _now()



# ──────────────────────────── 상영회 예약 (DB 영속 + 정시 자동 시작) ────────────────────────────

_screenings_ready = False
_YT_URL_PAT = re.compile(
    r"(?:youtube\.com/(?:watch\?[^\s]*v=|embed/|shorts/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})"
)


def parse_youtube_url(raw):
    s = str(raw or "").strip()
    if not s:
        return None
    if YT_ID_RE.match(s):
        return s
    m = _YT_URL_PAT.search(s)
    if m:
        return m.group(1)
    try:
        u = urlparse(s)
        qs = parse_qs(u.query)
        v = (qs.get("v") or [""])[0]
        if YT_ID_RE.match(v):
            return v
    except Exception:
        pass
    return None


def _wp_db_conn():
    fn = getattr(db, "pooled_connect", None)
    return fn() if callable(fn) else db.connect()

_db_conn = _wp_db_conn


def _ensure_screenings_table():
    global _screenings_ready
    if _screenings_ready:
        return True
    try:
        with _wp_db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "CREATE TABLE IF NOT EXISTS screenings ("
                    "  room_code TEXT PRIMARY KEY,"
                    "  post_id INTEGER,"
                    "  host_user_id INTEGER,"
                    "  host_key TEXT NOT NULL,"
                    "  title TEXT NOT NULL,"
                    "  theme TEXT NOT NULL DEFAULT 'classic',"
                    "  control TEXT NOT NULL DEFAULT 'host',"
                    "  max_people INTEGER NOT NULL DEFAULT 30,"
                    "  start_at TIMESTAMPTZ NOT NULL,"
                    "  media_json JSONB,"
                    "  lp_json JSONB,"
                    "  started BOOLEAN NOT NULL DEFAULT false,"
                    "  created_at TIMESTAMPTZ NOT NULL DEFAULT now())"
                )
                cur.execute("CREATE INDEX IF NOT EXISTS screenings_start ON screenings (start_at DESC)")
                cur.execute("CREATE INDEX IF NOT EXISTS screenings_post ON screenings (post_id)")
            conn.commit()
        _screenings_ready = True
        return True
    except Exception as e:
        print("[watch] screenings 테이블 준비 오류:", e, flush=True)
        return False


def _materialize_room_from_row(row):
    """DB screenings 행을 메모리 Room 인스턴스로 복원합니다."""
    code, post_id, host_uid, host_key, title, theme, control, max_p, start_dt, media_j, lp_j, started = row
    start_ts = start_dt.timestamp() if start_dt else _now()
    room = Room(
        code,
        title or "상영회",
        True,
        control if control in CONTROLS else "host",
        theme if theme in THEMES else "classic",
        int(max_p or DEFAULT_MAX_PEOPLE),
        "screening",
    )
    room.host_key = host_key
    is_started = bool(started) or (_now() >= start_ts)
    room.schedule = {
        "start_at": start_ts,
        "started": is_started,
        "post_id": post_id,
        "has_lp": bool(lp_j and lp_j.get("id")),
    }
    if isinstance(media_j, dict) and media_j.get("kind"):
        room.media_v = 1
        m = dict(media_j)
        m["v"] = 1
        room.media = m
        if is_started:
            elapsed = max(0.0, _now() - start_ts)
            room.play = {"playing": True, "pos": float(m.get("start", 0.0)) + elapsed, "ref": _now(), "rate": 1.0}
        else:
            room.play = {"playing": False, "pos": float(m.get("start", 0.0)), "ref": _now(), "rate": 1.0}
    if isinstance(lp_j, dict) and lp_j.get("id") and not is_started:
        room.lounge_music_v = 1
        room.lounge_music = {
            "v": 1,
            "id": lp_j["id"],
            "title": lp_j.get("title") or "라운지 대기 LP 음악",
            "playing": True,
            "pos": 0.0,
            "ref": _now(),
            "by": "system",
        }
    return room


def _hydrate_screening(code):
    if not CODE_RE.match(code or "") or not _ensure_screenings_table():
        return None
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT room_code, post_id, host_user_id, host_key, title, theme, control, "
                    "       max_people, start_at, media_json, lp_json, started "
                    "FROM screenings "
                    "WHERE room_code = %s AND start_at > now() - interval '12 hours'",
                    (code,),
                )
                row = cur.fetchone()
    except Exception:
        return None
    if not row:
        return None
    room = _materialize_room_from_row(row)
    ROOMS[code] = room
    _ensure_gc()
    return room


def _sync_upcoming_screenings():
    """공개 방 목록 조회 시 DB 의 예정/진행 상영회를 메모리와 동기화합니다."""
    if not _ensure_screenings_table():
        return
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT room_code, post_id, host_user_id, host_key, title, theme, control, "
                    "       max_people, start_at, media_json, lp_json, started "
                    "FROM screenings "
                    "WHERE start_at > now() - interval '4 hours' "
                    "  AND start_at < now() + interval '14 days' "
                    "ORDER BY start_at ASC LIMIT 30"
                )
                rows = cur.fetchall()
    except Exception:
        return
    with LOCK:
        for row in rows:
            if row[0] not in ROOMS:
                ROOMS[row[0]] = _materialize_room_from_row(row)
    _ensure_gc()


def _mark_screening_started_db(code):
    if not _ensure_screenings_table():
        return
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("UPDATE screenings SET started = true WHERE room_code = %s", (code,))
            conn.commit()
    except Exception:
        pass


def _trigger_screening_start(room, now=None):
    """정시 도래(또는 방장 조기 시작) 시: 라운지 LP 종료 → 전원 상영관 착석 → 완전 암전 & 자동 상영 신호 송출."""
    now = now or _now()
    if not room.schedule or room.schedule.get("started"):
        return False
    room.schedule["started"] = True
    threading.Thread(target=_mark_screening_started_db, args=(room.code,), daemon=True).start()

    # 1) 라운지 대기 LP 음악 정지
    if room.lounge_music:
        room.lounge_music = None
        _broadcast(room, "lounge_music", {"music": None, "by": "system", "t": now})

    # 2) 라운지 대기 인원 및 서 있는 관객을 상영관 명당 좌석부터 자동 착석
    is_vip = (room.theme == "chanel")
    is_ms  = (room.theme == "mallsoft")
    is_tp  = (room.theme in ("twinpeaks", "poolcore", "kdept89", "kmart90"))
    cap = 30 if is_vip else (32 if is_ms else (24 if is_tp else THEATER_SEAT_COUNT))
    cols = 6 if is_vip else (8 if (is_ms or is_tp) else SEAT_COLS)
    mid_r = 2 if is_vip else (1 if (is_ms or is_tp) else 7)
    taken = {m.seat for m in room.members.values() if 0 <= m.seat < cap}
    free = [s for s in range(cap) if s not in taken]
    free.sort(key=lambda s: (abs((s // cols) - mid_r), abs((s % cols) - (cols - 1) / 2.0)))
    for mem in room.members.values():
        if mem.zone == "lounge" or mem.seat < 0 or mem.seat >= THEATER_SEAT_COUNT:
            if free:
                mem.seat = free.pop(0)
                mem.zone = "theater"
                mem.ry = 0.0
                _broadcast(room, "seat", {"uid": mem.uid, "seat": mem.seat, "ry": 0, "forced": True})

    # 3) 등록된 영상(유튜브/URL/파일)이 있으면 정시 자동 재생 시작
    if room.media:
        pos = float(room.media.get("start", 0.0)) if not room.play.get("playing") else _expected(room, now)
        room.play = {"playing": True, "pos": pos, "ref": now, "rate": 1.0}
        _broadcast(room, "play", {"play": dict(room.play), "by": "system", "mode": "play", "t": now})

    # 4) 개막 암전 & 안내 이벤트 방송
    _broadcast(room, "screening_start", {
        "schedule": dict(room.schedule),
        "has_media": bool(room.media),
        "t": now,
    })
    return True


def create_or_update_screening(
    title, start_at_iso, theme="classic", control="host", max_people=30,
    media_url="", lp_url="", lp_title="", post_id=None, host_user_id=None,
    existing_code=None, ip="",
):
    """게시판 글과 연동되는 예약 상영회 방을 생성·수정하고 DB에 저장합니다."""
    _ensure_gc()
    _ensure_screenings_table()

    title_c = _clean(title, 40) or "상영회"
    theme_c = theme if theme in THEMES else "classic"
    control_c = control if control in CONTROLS else "host"
    max_p = int(_num(max_people, 2, 60, DEFAULT_MAX_PEOPLE))

    raw_dt = str(start_at_iso or "").strip()
    if not raw_dt:
        raise ValueError("상영 시작 시각을 선택해주세요")
    try:
        if raw_dt.endswith("Z"):
            raw_dt = raw_dt[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw_dt)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone(timedelta(hours=9)))
        start_ts = dt.timestamp()
    except Exception:
        raise ValueError("상영 시작 시각 형식이 올바르지 않습니다")

    media_dict = None
    m_url = str(media_url or "").strip()
    if m_url:
        yt_id = parse_youtube_url(m_url)
        if yt_id:
            media_dict = {"kind": "youtube", "id": yt_id, "title": title_c, "start": 0.0}
        elif m_url.startswith(("http://", "https://")) and len(m_url) <= 2000:
            media_dict = {"kind": "url", "url": m_url, "title": title_c}
        else:
            raise ValueError("상영작 링크는 유튜브 주소나 http(s) 영상 주소여야 합니다")

    lp_dict = None
    l_url = str(lp_url or "").strip()
    if l_url:
        lp_id = parse_youtube_url(l_url)
        if not lp_id:
            raise ValueError("라운지 LP 음악은 유튜브 링크를 넣어주세요")
        lp_dict = {"id": lp_id, "title": _clean(lp_title, 100) or "라운지 대기 LP 음악"}

    now = _now()
    is_started = (now >= start_ts)

    with LOCK:
        code = existing_code if (existing_code and CODE_RE.match(existing_code)) else None
        room = ROOMS.get(code) if code else None
        host_key = room.host_key if room else None

        if code and not host_key:
            try:
                with _db_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute("SELECT host_key FROM screenings WHERE room_code = %s", (code,))
                        hr = cur.fetchone()
                        if hr:
                            host_key = hr[0]
            except Exception:
                pass

        if not code:
            code = _new_code()
        if not host_key:
            host_key = secrets.token_hex(12)

        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO screenings "
                    "  (room_code, post_id, host_user_id, host_key, title, theme, control, "
                    "   max_people, start_at, media_json, lp_json, started) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s) "
                    "ON CONFLICT (room_code) DO UPDATE SET "
                    "  post_id = COALESCE(EXCLUDED.post_id, screenings.post_id), "
                    "  title = EXCLUDED.title, theme = EXCLUDED.theme, control = EXCLUDED.control, "
                    "  max_people = EXCLUDED.max_people, start_at = EXCLUDED.start_at, "
                    "  media_json = EXCLUDED.media_json, lp_json = EXCLUDED.lp_json, "
                    "  started = EXCLUDED.started",
                    (
                        code, post_id, host_user_id, host_key, title_c, theme_c, control_c,
                        max_p, dt,
                        json.dumps(media_dict, ensure_ascii=False) if media_dict else None,
                        json.dumps(lp_dict, ensure_ascii=False) if lp_dict else None,
                        is_started,
                    ),
                )
            conn.commit()

        if not room:
            room = Room(code, title_c, True, control_c, theme_c, max_p, ip or "screening")
            room.host_key = host_key
            ROOMS[code] = room
        else:
            room.title = title_c
            room.theme = theme_c
            room.control = control_c
            room.max = max_p

        room.schedule = {
            "start_at": start_ts,
            "started": is_started,
            "post_id": post_id,
            "has_lp": bool(lp_dict),
        }
        if media_dict:
            room.media_v += 1
            m_obj = dict(media_dict)
            m_obj["v"] = room.media_v
            room.media = m_obj
            room.play = {"playing": is_started, "pos": 0.0, "ref": now, "rate": 1.0}
        if lp_dict and not is_started:
            room.lounge_music_v += 1
            room.lounge_music = {
                "v": room.lounge_music_v,
                "id": lp_dict["id"],
                "title": lp_dict["title"],
                "playing": True,
                "pos": 0.0,
                "ref": now,
                "by": "system",
            }
        elif not lp_dict and room.lounge_music and room.lounge_music.get("by") == "system":
            room.lounge_music = None

        _broadcast(room, "schedule", {"schedule": dict(room.schedule), "t": now})

    return {
        "code": code,
        "host_key": host_key,
        "title": title_c,
        "theme": theme_c,
        "control": control_c,
        "max": max_p,
        "start_at": dt.isoformat(),
        "start_ts": start_ts,
        "started": is_started,
        "has_media": bool(media_dict),
        "media_url": m_url,
        "has_lp": bool(lp_dict),
        "lp_url": l_url,
        "lp_title": (lp_dict["title"] if lp_dict else ""),
        "count": len(room.members),
    }


def _screening_row_to_public(row):
    code, post_id, title, theme, control, max_p, start_dt, media_j, lp_j, started = row
    room = ROOMS.get(code)
    start_ts = start_dt.timestamp() if start_dt else 0
    is_started = bool(room.schedule.get("started")) if (room and room.schedule) else (bool(started) or _now() >= start_ts)
    m_url = ""
    if isinstance(media_j, dict):
        if media_j.get("kind") == "youtube" and media_j.get("id"):
            m_url = "https://www.youtube.com/watch?v=" + media_j["id"]
        elif media_j.get("kind") == "url" and media_j.get("url"):
            m_url = media_j["url"]
    lp_url = ("https://www.youtube.com/watch?v=" + lp_j["id"]) if (isinstance(lp_j, dict) and lp_j.get("id")) else ""
    return {
        "code": code,
        "post_id": post_id,
        "title": (room.title if room else title),
        "theme": (room.theme if room else theme),
        "control": (room.control if room else control),
        "max": int(room.max if room else (max_p or DEFAULT_MAX_PEOPLE)),
        "count": len(room.members) if room else 0,
        "start_at": start_dt.isoformat() if start_dt else None,
        "start_ts": start_ts,
        "started": is_started,
        "live": bool(room and room.play.get("playing")),
        "has_media": bool((room and room.media) or media_j),
        "media_url": m_url,
        "has_lp": bool((room and room.lounge_music) or lp_j),
        "lp_url": lp_url,
        "lp_title": (lp_j.get("title") if isinstance(lp_j, dict) else "") or "",
    }


def get_screening_brief_map(post_ids, conn=None):
    if not post_ids or not _ensure_screenings_table():
        return {}
    try:
        sql = (
            "SELECT room_code, post_id, title, theme, control, max_people, "
            "       start_at, media_json, lp_json, started "
            "FROM screenings WHERE post_id = ANY(%s)"
        )
        if conn is not None:
            with conn.cursor() as cur:
                cur.execute(sql, (list(post_ids),))
                rows = cur.fetchall()
        else:
            with _wp_db_conn() as c2:
                with c2.cursor() as cur:
                    cur.execute(sql, (list(post_ids),))
                    rows = cur.fetchall()
    except Exception:
        return {}
    return {r[1]: _screening_row_to_public(r) for r in rows}


def get_screening_for_post(post_id, conn=None):
    return get_screening_brief_map([post_id], conn=conn).get(post_id)


def overlay_live_screening(scr):
    """캐시된 상영회 정보에 실시간 인원수·재생 상태를 RAM에서 0ms로 갱신합니다."""
    if not isinstance(scr, dict) or not scr.get("code"):
        return scr
    room = ROOMS.get(scr["code"])
    if not room:
        return scr
    out = dict(scr)
    out["count"] = len(room.members)
    out["live"] = bool(room.play.get("playing"))
    if room.schedule and room.schedule.get("started"):
        out["started"] = True
    return out


def delete_screening_by_post(post_id):
    if not _ensure_screenings_table():
        return
    codes = []
    try:
        with _wp_db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM screenings WHERE post_id = %s RETURNING room_code", (post_id,))
                codes = [r[0] for r in cur.fetchall()]
            conn.commit()
    except Exception:
        return
    with LOCK:
        for c in codes:
            rm = ROOMS.get(c)
            if rm:
                _close_room(rm, "deleted")


def _gc_loop():
    while True:
        time.sleep(1.5)
        try:
            with LOCK:
                now = _now()
                for code in list(ROOMS):
                    room = ROOMS[code]
                    for m in list(room.members.values()):
                        gone = (not m.queues) and (now - m.last_seen > GRACE_SECONDS)
                        if gone:
                            _remove_member(room, m, "timeout")
                    if room.schedule and not room.schedule.get('started') and now >= room.schedule.get('start_at', 0):
                        _trigger_screening_start(room, now)
                    keep_until = (room.schedule['start_at'] + 4 * 3600) if room.schedule else 0
                    if not room.members and now > keep_until and room.empty_since and now - room.empty_since > EMPTY_ROOM_TTL:
                        del ROOMS[code]
        except Exception as e:                              # 청소 실패가 서버를 죽이면 안 됩니다
            print("[watch] gc 오류:", e, flush=True)


def _ensure_gc():
    global _gc_started
    if not _gc_started:
        _gc_started = True
        threading.Thread(target=_gc_loop, daemon=True, name="watch-gc").start()


def _err(msg, code=400):
    return jsonify({"ok": False, "error": msg}), code


def _find(code):
    if not CODE_RE.match(code or ""):
        return None
    rm = ROOMS.get(code)
    if rm:
        return rm
    return _hydrate_screening(code)


def _member(room, mid):
    m = room.members.get(mid or "")
    if m:
        m.last_seen = _now()
    return m


def _can_control(room, m):
    return room.control == "all" or room.host_mid == m.mid


def _new_code():
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    for _ in range(20):
        c = "".join(secrets.choice(alphabet) for _ in range(6))
        if c not in ROOMS:
            return c
    return secrets.token_hex(5)


# ──────────────────────────── 영상 정보 검사 ────────────────────────────

def _clean_media(body):
    """클라이언트가 보낸 영상 정보를 검사해 저장할 모양으로 돌려줍니다."""
    kind = body.get("kind")
    start = _num(body.get("start"), 0, 86400 * 2, 0.0)

    if kind == "youtube":
        vid = str(body.get("id", ""))
        if not YT_ID_RE.match(vid):
            return None, "유튜브 주소를 알아볼 수 없어요"
        return {"kind": "youtube", "id": vid, "title": _clean(body.get("title"), 120),
                "start": start}, None

    if kind == "url":
        url = str(body.get("url", "")).strip()
        try:
            u = urlparse(url)
        except ValueError:
            return None, "주소가 올바르지 않아요"
        if u.scheme not in ("http", "https") or not u.netloc or len(url) > 800:
            return None, "http:// 또는 https:// 로 시작하는 영상 주소만 쓸 수 있어요"
        name = _clean(body.get("title"), 120) or _clean(u.path.rsplit("/", 1)[-1], 120) or u.netloc
        return {"kind": "url", "url": url, "title": name, "start": start}, None

    if kind == "file":
        name = _clean(body.get("name"), 200)
        if not name:
            return None, "파일 이름이 없어요"
        size = int(_num(body.get("size"), 0, 1 << 50, 0))
        dur = _num(body.get("duration"), 0, 86400, 0.0)
        return {"kind": "file", "name": name, "size": size, "duration": dur,
                "title": name, "start": start}, None

    return None, "지원하지 않는 영상 종류예요"


def _clean_cues(raw):
    if not isinstance(raw, list) or not raw:
        return None, "자막 내용이 비어 있어요"
    if len(raw) > SUB_MAX_CUES:
        return None, "자막이 너무 길어요 (%d줄까지)" % SUB_MAX_CUES
    out = []
    for c in raw:
        if not isinstance(c, (list, tuple)) or len(c) < 3:
            continue
        s, e = _num(c[0], 0, 86400 * 2, -1), _num(c[1], 0, 86400 * 2, -1)
        if s < 0 or e < s:
            continue
        text = CUE_CTRL.sub("", str(c[2]))[:500]
        if text.strip():
            out.append([round(s, 3), round(e, 3), text])
    if not out:
        return None, "읽을 수 있는 자막 줄이 없어요"
    return out, None


# ──────────────────────────── 방 목록 · 만들기 ────────────────────────────

def _brief(room):
    media = room.media
    return {
        "code": room.code, "title": room.title, "count": len(room.members),
        "max": room.max, "theme": room.theme, "public": room.public,
        "control": room.control,
        "playing": (media or {}).get("title") if media else None,
        "kind": (media or {}).get("kind") if media else None,
        "vid": (media or {}).get("id") if media and media.get("kind") == "youtube" else None,
        "live": bool(room.play["playing"]),
        "schedule": dict(room.schedule) if room.schedule else None,
    }


@bp.route("/api/watch/rooms", methods=["GET"])
def list_rooms():
    _sync_upcoming_screenings()
    with LOCK:
        rows = [_brief(r) for r in ROOMS.values() if r.public]
    rows.sort(key=lambda r: (-r["count"], r["title"]))
    return jsonify({"rooms": rows[:60]})


@bp.route("/api/watch/rooms", methods=["POST"])
def create_room():
    _ensure_gc()
    body = request.get_json(silent=True) or {}
    title = _clean(body.get("title"), 40) or "같이 영화 봐요"
    public = bool(body.get("public", True))
    control = body.get("control") if body.get("control") in CONTROLS else "all"
    raw_theme = str(body.get("theme") or "classic").strip()
    custom_spec = None
    if raw_theme.startswith("custom:"):
        try:
            ct_id = int(raw_theme.split(":", 1)[1])
            custom_spec = _load_custom_theater_by_id(ct_id, bump_use=True)
        except Exception:
            custom_spec = None
        theme = "custom" if custom_spec else "classic"
    else:
        theme = raw_theme if raw_theme in THEMES else "classic"
    max_people = int(_num(body.get("max"), 2, 60, DEFAULT_MAX_PEOPLE))
    ip = _ip()

    with LOCK:
        if len(ROOMS) >= MAX_ROOMS:
            return _err("지금은 방이 너무 많아요. 잠시 뒤에 다시 만들어 주세요", 503)
        mine = sum(1 for r in ROOMS.values() if r.ip == ip)
        if mine >= MAX_ROOMS_PER_IP:
            return _err("한 번에 만들 수 있는 방은 %d개까지예요" % MAX_ROOMS_PER_IP, 429)
        room = Room(_new_code(), title, public, control, theme, max_people, ip)
        if custom_spec:
            room.custom_theater = custom_spec
        ROOMS[room.code] = room
        return jsonify({"ok": True, "code": room.code, "host_key": room.host_key})


@bp.route("/api/watch/<code>", methods=["GET"])
def room_info(code):
    with LOCK:
        room = _find(code)
        if not room:
            return _err("방을 찾을 수 없어요. 이미 닫혔을 수 있어요", 404)
        return jsonify({"ok": True, **_brief(room)})


@bp.route("/api/watch/<code>/delete", methods=["POST"])
def delete_room(code):
    """방 지우기. 방을 만든 사람(host_key)이나 지금 방장(mid)만 할 수 있습니다."""
    body = request.get_json(silent=True) or {}
    with LOCK:
        room = _find(code)
        if not room:
            return jsonify({"ok": True, "gone": True})        # 이미 없으면 지운 것과 같습니다
        key = str(body.get("host_key") or "")
        mid = str(body.get("mid") or "")
        ok = (key and secrets.compare_digest(key, room.host_key)) or \
             (mid and room.host_mid and secrets.compare_digest(mid, room.host_mid))
        if not ok:
            return _err("방을 만든 사람이나 방장만 지울 수 있어요", 403)
        _close_room(room, "deleted")
    return jsonify({"ok": True})


_YT_CACHE = {}  # query -> (ts, items, source)
_YT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
_TMDB_KEY_FALLBACK = "03d13268fd8493feaf306767a3791f7a"
_YT_ID_EXTRACT_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?(?:[^#\"'\s<>]*&)?v=|shorts/|embed/)|youtu\.be/)([A-Za-z0-9_-]{11})"
)


def _yt_text(obj):
    if not isinstance(obj, dict):
        return ""
    if obj.get("simpleText"):
        return str(obj["simpleText"]).strip()
    runs = obj.get("runs")
    if isinstance(runs, list):
        return "".join(str(r.get("text", "")) for r in runs if isinstance(r, dict)).strip()
    return ""


def _walk_yt_videos(data, limit=10):
    out, seen = [], set()

    def walk(node):
        if len(out) >= limit:
            return
        if isinstance(node, dict):
            lvm = node.get("lockupViewModel")
            if isinstance(lvm, dict):
                vid = str(lvm.get("contentId") or "").strip()
                if vid and YT_ID_RE.match(vid) and vid not in seen:
                    md = (lvm.get("metadata") or {}).get("lockupMetadataViewModel") or {}
                    title = str((md.get("title") or {}).get("content") or "").strip()
                    if title:
                        seen.add(vid)
                        out.append({
                            "id": vid,
                            "title": title[:100],
                            "channel": "YouTube",
                            "duration": "",
                            "views": "",
                            "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                        })
                return
            vr = (
                node.get("videoRenderer")
                or node.get("videoWithContextRenderer")
                or node.get("compactVideoRenderer")
                or node.get("gridVideoRenderer")
            )
            if isinstance(vr, dict):
                vid = vr.get("videoId")
                if vid and YT_ID_RE.match(vid) and vid not in seen:
                    seen.add(vid)
                    title = _yt_text(vr.get("title")) or _yt_text(vr.get("headline"))
                    channel = (
                        _yt_text(vr.get("ownerText"))
                        or _yt_text(vr.get("longBylineText"))
                        or _yt_text(vr.get("shortBylineText"))
                    )
                    dur = _yt_text(vr.get("lengthText"))
                    views = _yt_text(vr.get("shortViewCountText")) or _yt_text(vr.get("viewCountText"))
                    if title:
                        out.append({
                            "id": vid,
                            "title": title[:100],
                            "channel": channel[:50],
                            "duration": dur[:20],
                            "views": views[:30],
                            "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                        })
                return
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(data)
    return out


def _yt_search_api_v3(q, limit=10):
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        return []
    r = requests.get(
        "https://www.googleapis.com/youtube/v3/search",
        params={
            "part": "snippet", "type": "video", "maxResults": limit,
            "q": q, "relevanceLanguage": "ko", "regionCode": "KR", "key": api_key,
        },
        timeout=5,
    )
    if not r.ok:
        return []
    out = []
    for it in (r.json().get("items") or []):
        vid = ((it.get("id") or {}).get("videoId") or "").strip()
        sn = it.get("snippet") or {}
        if vid and YT_ID_RE.match(vid):
            out.append({
                "id": vid,
                "title": _html.unescape(sn.get("title") or "")[:100],
                "channel": _html.unescape(sn.get("channelTitle") or "")[:50],
                "duration": "",
                "views": "",
                "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
            })
    return out


_YT_SESSION = requests.Session()
try:
    from requests.adapters import HTTPAdapter as _YTHTTPAdapter
    _yt_adapter = _YTHTTPAdapter(pool_connections=32, pool_maxsize=64)
    _YT_SESSION.mount("https://", _yt_adapter)
    _YT_SESSION.mount("http://", _yt_adapter)
except Exception:
    pass
_YT_POOL = concurrent.futures.ThreadPoolExecutor(max_workers=6)


def _yt_search_innertube(q, client_name="WEB", client_ver="2.20250501.00.00", client_id="1", ua=None, limit=10):
    payload = {
        "context": {
            "client": {
                "clientName": client_name,
                "clientVersion": client_ver,
                "hl": "ko",
                "gl": "KR",
            }
        },
        "query": q,
    }
    headers = {
        "User-Agent": ua or _YT_UA,
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8",
        "Origin": "https://www.youtube.com",
        "Referer": "https://www.youtube.com/",
        "Content-Type": "application/json",
        "X-YouTube-Client-Name": str(client_id),
        "X-YouTube-Client-Version": client_ver,
    }
    r = _YT_SESSION.post(
        "https://www.youtube.com/youtubei/v1/search?prettyPrint=false",
        json=payload,
        headers=headers,
        timeout=2.6,
    )
    if not r.ok:
        return []
    return _walk_yt_videos(r.json(), limit=limit)


_DURATION_ONLY_RE = re.compile(
    r"^(?:재생시간\s*)?(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\s*(?:재생시간|재생|HD|4K|LIVE|실시간))?$",
    re.I,
)
_JUNK_TITLE_RE = re.compile(
    r"^(?:youtube|유튜브|동영상|재생|미리보기|영상|바로가기|더보기|play|video|watch|shorts?|live|hd|4k)$",
    re.I,
)


def _clean_yt_title(t):
    t = re.sub(r"\s+", " ", str(t or "")).strip()
    t = re.sub(r"^(?:재생시간\s*)?(?:\d{1,2}:)?\d{1,2}:\d{2}\s+", "", t).strip()
    t = re.sub(r"\s+(?:\d{1,2}:)?\d{1,2}:\d{2}$", "", t).strip()
    t = re.sub(r"\s*[-–—|]\s*YouTube\s*$", "", t, flags=re.I).strip()
    if len(t) < 2 or t.lower().startswith("http"):
        return ""
    if _DURATION_ONLY_RE.match(t) or _JUNK_TITLE_RE.match(t):
        return ""
    return t


def _extract_yt_from_anchors(html_text, limit=10, decode_fn=None):
    """같은 영상에 대해 썸네일 <a>(재생시간 01:01:25)와 제목 <a>가 따로 있을 때
    vid 별로 묶어서 재생시간은 duration 으로, 실제 텍스트는 title 로 정확히 분리합니다."""
    by_id = {}
    order = []

    for m in re.finditer(r"<a\b([^>]*)>([\s\S]*?)</a>", html_text):
        attrs = m.group(1)
        body = m.group(2)
        urls = re.findall(r'(?:href|data-url|data-link|data-rurl)="([^"]+)"', attrs)
        vid = None
        for u in urls:
            hu = _html.unescape(u)
            if decode_fn:
                hu = decode_fn(hu)
            vm = _YT_ID_EXTRACT_RE.search(hu) or _YT_ID_EXTRACT_RE.search(unquote(hu))
            if vm:
                vid = vm.group(1)
                break
        if not vid:
            continue

        entry = by_id.get(vid)
        if entry is None:
            if len(order) >= limit * 2:
                continue
            entry = {
                "id": vid,
                "title": "",
                "alt": "",
                "channel": "YouTube",
                "duration": "",
                "views": "",
                "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
            }
            by_id[vid] = entry
            order.append(vid)

        raw_txt = re.sub(r"<[^>]+>", " ", body)
        txt = re.sub(r"\s+", " ", _html.unescape(raw_txt)).strip()

        # 1) 재생시간만 들어있는 썸네일 링크 처리 (예: "01:01:25", "재생시간 19:00")
        if txt and _DURATION_ONLY_RE.match(txt):
            dm = re.search(r"(?:\d{1,2}:)?\d{1,2}:\d{2}", txt)
            if dm and not entry["duration"]:
                entry["duration"] = dm.group(0)
        else:
            # 텍스트 안쪽에 재생시간이 섞여 있으면 duration 만 추출해 두고 제목에서 제거
            if not entry["duration"]:
                dm = re.search(r"\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b", txt)
                if dm:
                    entry["duration"] = dm.group(0)
            cand = _clean_yt_title(txt)
            if cand and len(cand) > len(entry["title"]):
                entry["title"] = cand

        # 2) 속성(title/aria-label) 및 내부 <img alt="..."> 보조 제목 추출
        for am in re.finditer(r'(?:title|aria-label)="([^"]+)"', attrs):
            cand = _clean_yt_title(_html.unescape(am.group(1)))
            if cand and len(cand) > len(entry["title"]):
                entry["title"] = cand
        if not entry["alt"]:
            im = re.search(r'<img\b[^>]+alt="([^"]+)"', body)
            if im:
                alt_cand = _clean_yt_title(_html.unescape(im.group(1)))
                if alt_cand:
                    entry["alt"] = alt_cand

    out = []
    for vid in order:
        e = by_id[vid]
        title = e["title"] or e["alt"]
        out.append({
            "id": vid,
            "title": title[:100],
            "channel": e["channel"][:50],
            "duration": e["duration"][:20],
            "views": e["views"][:30],
            "thumb": e["thumb"],
        })
        if len(out) >= limit:
            break
    return out


def _enrich_yt_oembed(items):
    """제목이 비어 있거나 채널명이 기본값('YouTube')인 항목을 YouTube 공식 oEmbed 로 빠르게 보강합니다."""
    if not items:
        return items
    targets = [
        it for it in items
        if (not it.get("title")) or _DURATION_ONLY_RE.match(it.get("title", "")) or it.get("channel") == "YouTube"
    ]
    if not targets:
        return items

    def fetch_one(it):
        try:
            r = _YT_SESSION.get(
                "https://www.youtube.com/oembed",
                params={"url": f"https://www.youtube.com/watch?v={it['id']}", "format": "json"},
                headers={"User-Agent": _YT_UA},
                timeout=1.6,
            )
            if r.ok:
                j = r.json()
                t = str(j.get("title") or "").strip()
                au = str(j.get("author_name") or "").strip()
                if t:
                    it["title"] = t[:100]
                if au:
                    it["channel"] = au[:50]
        except Exception:
            pass

    futs = [_YT_POOL.submit(fetch_one, it) for it in targets[:8]]
    concurrent.futures.wait(futs, timeout=1.8)

    # 끝까지 제목이 없는 항목(삭제·비공개 영상 등)은 제외
    return [it for it in items if it.get("title") and not _DURATION_ONLY_RE.match(it["title"])]


def _yt_search_naver(q, limit=10):
    """네이버 동영상 검색에서 유튜브 영상(제목·재생시간 정확 분리)을 추출합니다."""
    r = requests.get(
        "https://search.naver.com/search.naver",
        params={"where": "video", "sm": "tab_jum", "query": q},
        headers={
            "User-Agent": _YT_UA,
            "Accept-Language": "ko-KR,ko;q=0.9",
            "Referer": "https://www.naver.com/",
        },
        timeout=5,
    )
    if not r.ok:
        return []
    return _extract_yt_from_anchors(r.text, limit=limit)


def _yt_search_daum(q, limit=10):
    """다음 동영상 검색에서 유튜브 영상을 추출합니다."""
    r = requests.get(
        "https://search.daum.net/search",
        params={"w": "vclip", "q": q},
        headers={
            "User-Agent": _YT_UA,
            "Accept-Language": "ko-KR,ko;q=0.9",
            "Referer": "https://www.daum.net/",
        },
        timeout=5,
    )
    if not r.ok:
        return []
    return _extract_yt_from_anchors(r.text, limit=limit)


def _decode_bing_ck_url(href):
    """Bing 리다이렉트 링크(bing.com/ck/a?...&u=a1<base64>)에서 원본 URL 을 복원합니다."""
    if "bing.com/ck/a" not in href:
        return href
    m = re.search(r"[?&]u=a1([A-Za-z0-9_-]+)", href)
    if not m:
        return href
    b64 = m.group(1)
    b64 += "=" * ((4 - len(b64) % 4) % 4)
    try:
        return base64.urlsafe_b64decode(b64).decode("utf-8", errors="ignore")
    except Exception:
        return href


def _yt_search_bing_videos(q, limit=10):
    """Bing 동영상 검색 + Bing 웹 검색(base64 u=a1 복원)에서 유튜브 영상을 추출합니다."""
    out, seen = [], set()
    headers = {
        "User-Agent": _YT_UA,
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8",
    }

    try:
        r = requests.get(
            "https://www.bing.com/videos/search",
            params={"q": q + " youtube", "setlang": "ko", "cc": "KR"},
            headers=headers,
            timeout=5,
        )
        if r.ok:
            for m in re.finditer(r'\bm="(\{&quot;[^"]+\})"', r.text):
                try:
                    meta = json.loads(_html.unescape(m.group(1)))
                except Exception:
                    continue
                u = str(meta.get("murl") or meta.get("purl") or meta.get("surl") or "")
                vm = _YT_ID_EXTRACT_RE.search(u)
                if not vm:
                    continue
                vid = vm.group(1)
                if vid in seen:
                    continue
                title = _clean_yt_title(meta.get("tit") or meta.get("title") or meta.get("desc") or "")
                if not title:
                    continue
                seen.add(vid)
                out.append({
                    "id": vid,
                    "title": title[:100],
                    "channel": str(meta.get("ch") or meta.get("pub") or "YouTube")[:50],
                    "duration": str(meta.get("dur") or "")[:20],
                    "views": "",
                    "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                })
                if len(out) >= limit:
                    return out
    except Exception:
        pass

    try:
        r2 = requests.get(
            "https://www.bing.com/search",
            params={"q": f"site:youtube.com/watch {q}", "setlang": "ko", "cc": "KR"},
            headers=headers,
            timeout=5,
        )
        if r2.ok:
            extra = _extract_yt_from_anchors(r2.text, limit=limit, decode_fn=_decode_bing_ck_url)
            for it in extra:
                if it["id"] not in seen:
                    seen.add(it["id"])
                    out.append(it)
                    if len(out) >= limit:
                        break
    except Exception:
        pass
    return out


def _decode_yahoo_ru(href):
    ru = re.search(r"/RU=([^/]+)/", href)
    return unquote(ru.group(1)) if ru else href


def _yt_search_yahoo(q, limit=10):
    """Yahoo 동영상 검색에서 유튜브 영상(RU= 리다이렉트 포함)을 추출합니다."""
    r = requests.get(
        "https://video.search.yahoo.com/search/video",
        params={"p": q + " youtube"},
        headers={"User-Agent": _YT_UA, "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8"},
        timeout=5,
    )
    if not r.ok:
        return []
    return _extract_yt_from_anchors(r.text, limit=limit, decode_fn=_decode_yahoo_ru)


def _norm_ko(s):
    return re.sub(r"[^0-9a-z가-힣]", "", str(s or "").lower())


def _korean_query_variants(q):
    """'베로니카의 이중생활'처럼 띄어쓰기가 다른 한국어 영화 제목도 TMDB 에서 정확히 찾도록 후보를 만듭니다."""
    q = str(q or "").strip()
    out = []
    def add(v):
        v = re.sub(r"\s+", " ", v).strip()
        if len(v) >= 2 and v not in out:
            out.append(v)

    add(q)
    words = q.split()
    # 1) 4글자 한글 합성어 분할 (예: 이중생활 -> 이중 생활 => '베로니카의 이중 생활')
    for i, w in enumerate(words):
        if len(w) == 4 and re.fullmatch(r"[가-힣]{4}", w):
            add(" ".join(words[:i] + [w[:2], w[2:]] + words[i + 1:]))
    # 2) 조사(의·은·는·이·가·을·를·에·와·과) 제거한 핵심 토큰 (예: '베로니카의' -> '베로니카')
    core_tokens = []
    for w in words:
        st = re.sub(r"(에서|으로|에게|까지|부터|의|은|는|이|가|을|를|에|와|과|로|도|만)$", "", w)
        if len(st) >= 2:
            core_tokens.append(st)
    for tok in sorted(core_tokens, key=lambda x: -len(x))[:2]:
        add(tok)
    if len(core_tokens) >= 2:
        add(" ".join(core_tokens))
    # 3) 5글자 이상 붙여 쓴 한글 제목 분할 (예: 기생충예고편 등)
    for i, w in enumerate(words):
        if len(w) >= 5 and re.fullmatch(r"[가-힣]+", w) and not re.search(r"(의|은|는|이|가|을|를)$", w):
            add(" ".join(words[:i] + [w[:2], w[2:]] + words[i + 1:]))
            add(" ".join(words[:i] + [w[:3], w[3:]] + words[i + 1:]))
    return out[:6]


def _yt_search_tmdb(q, limit=10):
    """영화·시리즈 제목 검색 시 한국어 띄어쓰기 차이를 보정해 TMDB 공식 유튜브 영상을 가져옵니다."""
    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    if not key:
        return []

    target_norm = _norm_ko(q)
    variants = _korean_query_variants(q)
    cand_movies = []
    seen_ids = set()

    for vq in variants:
        r = requests.get(
            "https://api.themoviedb.org/3/search/movie",
            params={"api_key": key, "language": "ko-KR", "query": vq, "include_adult": "false"},
            timeout=5,
        )
        if not r.ok:
            continue
        rows = r.json().get("results") or []
        for mv in rows:
            mid = mv.get("id")
            if mid and mid not in seen_ids:
                seen_ids.add(mid)
                cand_movies.append(mv)
        # 공백 무시 정확 일치 작품이 이미 잡혔으면 추가 검색 중단
        if any(_norm_ko(m.get("title")) == target_norm or _norm_ko(m.get("original_title")) == target_norm for m in cand_movies):
            break

    if not cand_movies:
        return []

    # 공백 무시 제목 일치도 순으로 정렬 (예: '베로니카의 이중 생활' 이 최상단)
    def score_movie(m):
        nt = _norm_ko(m.get("title"))
        no = _norm_ko(m.get("original_title"))
        if nt == target_norm or no == target_norm:
            return 10000 + (m.get("vote_count") or 0) * 0.01
        if target_norm and (target_norm in nt or nt in target_norm):
            return 5000 + (m.get("popularity") or 0)
        return float(m.get("popularity") or 0)

    cand_movies.sort(key=score_movie, reverse=True)
    out, seen = [], set()
    for mv in cand_movies[:4]:
        mid = mv.get("id")
        mtitle = str(mv.get("title") or mv.get("original_title") or "").strip()
        yr = str(mv.get("release_date") or "")[:4]
        if not mid:
            continue
        # 한국어 → 영어 → 언어 무관(프랑스어·폴란드어·일본어 등 원어 예고편 포함) 순으로 조회
        for lang in ("ko-KR", "en-US", None):
            params = {"api_key": key}
            if lang:
                params["language"] = lang
            vr = requests.get(
                f"https://api.themoviedb.org/3/movie/{mid}/videos",
                params=params,
                timeout=4,
            )
            if not vr.ok:
                continue
            for v in (vr.json().get("results") or []):
                if v.get("site") != "YouTube":
                    continue
                vid = str(v.get("key") or "").strip()
                if not (vid and YT_ID_RE.match(vid)) or vid in seen:
                    continue
                seen.add(vid)
                vname = str(v.get("name") or v.get("type") or "Trailer").strip()
                label = f"{mtitle} ({yr}) — {vname}" if yr else f"{mtitle} — {vname}"
                out.append({
                    "id": vid,
                    "title": label[:100],
                    "channel": f"TMDB · {v.get('type') or 'YouTube'}",
                    "duration": "",
                    "views": "",
                    "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                })
                if len(out) >= limit:
                    return out
    return out


_YT_AUDIO_CACHE = {}        # vid -> (ts, dict_or_None)
_YT_AUDIO_LOCK = threading.Lock()
_YT_VID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YT_AUDIO_POS_TTL = 1200    # 20분 캐시 (GoogleVideo 서명 URL 유효 기간 내)
_YT_AUDIO_NEG_TTL = 60      # 실패 시 60초 쿨다운


_YT_COOKIE_FILE = None
_YT_COOKIE_LOCK = threading.Lock()


def _get_yt_cookie_file():
    """Render 환경변수 YOUTUBE_COOKIES 또는 YOUTUBE_COOKIES_B64 가 설정돼 있으면 임시 cookies.txt 로 준비합니다."""
    global _YT_COOKIE_FILE
    if _YT_COOKIE_FILE and os.path.exists(_YT_COOKIE_FILE):
        return _YT_COOKIE_FILE
    raw = os.environ.get("YOUTUBE_COOKIES", "").strip()
    b64 = os.environ.get("YOUTUBE_COOKIES_B64", "").strip()
    if not raw and b64:
        try:
            raw = base64.b64decode(b64).decode("utf-8", errors="ignore").strip()
        except Exception:
            raw = ""
    if not raw:
        return None
    with _YT_COOKIE_LOCK:
        if _YT_COOKIE_FILE and os.path.exists(_YT_COOKIE_FILE):
            return _YT_COOKIE_FILE
        try:
            import tempfile as _tf
            fd, path = _tf.mkstemp(prefix="yt_cookies_", suffix=".txt")
            with os.fdopen(fd, "w", encoding="utf-8") as cf:
                cf.write(raw.replace("\\n", "\n"))
            _YT_COOKIE_FILE = path
            return path
        except Exception:
            return None


def _extract_yt_audio_ytdlp(vid):
    """전략 1: yt-dlp Python API (android/ios/tv_embedded 클라이언트 우선)."""
    try:
        import yt_dlp
    except Exception:
        return None

    url = f"https://www.youtube.com/watch?v={vid}"
    base_opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
        "format": "bestaudio[ext=m4a][protocol^=http]/bestaudio[ext=webm][protocol^=http]/bestaudio[protocol^=http]/bestaudio",
        "socket_timeout": 6,
        "extractor_retries": 1,
        "nocheckcertificate": True,
    }
    cfile = _get_yt_cookie_file()
    if cfile:
        base_opts["cookiefile"] = cfile
    client_sets = [
        ["android", "ios"],
        ["tv_embedded", "web"],
    ]
    for clients in client_sets:
        opts = dict(base_opts)
        opts["extractor_args"] = {"youtube": {"player_client": clients}}
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=False)
            if not isinstance(info, dict):
                continue
            if info.get("is_live"):
                return {"error": "라이브 방송은 듀얼 싱크를 지원하지 않아요"}
            stream_url = info.get("url") or ""
            ext = str(info.get("ext") or "").lower()
            hdrs = dict(info.get("http_headers") or {})
            if not stream_url or ".m3u8" in stream_url:
                fmts = info.get("formats") or []
                audio_only = [
                    f for f in fmts
                    if f and f.get("url") and f.get("vcodec") == "none"
                    and f.get("acodec") not in (None, "none")
                    and ".m3u8" not in str(f.get("url") or "")
                ]
                audio_only.sort(
                    key=lambda f: (
                        1 if str(f.get("ext") or "").lower() == "m4a" else 0,
                        float(f.get("abr") or f.get("tbr") or 0),
                    ),
                    reverse=True,
                )
                if audio_only:
                    best = audio_only[0]
                    stream_url = best.get("url") or ""
                    ext = str(best.get("ext") or "").lower()
                    if isinstance(best.get("http_headers"), dict):
                        hdrs = dict(best["http_headers"])
            if stream_url and ".m3u8" not in stream_url:
                if ext in ("m4a", "mp4"):
                    mime = "audio/mp4"
                elif ext in ("webm", "opus"):
                    mime = "audio/webm"
                else:
                    mime = "audio/mp4"
                return {
                    "url": stream_url,
                    "mime": mime,
                    "duration": float(info.get("duration") or 0),
                    "headers": hdrs,
                    "via": "yt-dlp",
                }
        except Exception:
            continue
    return None


def _extract_yt_audio_innertube(vid):
    """전략 2: 순수 파이썬 YouTube InnerTube /youtubei/v1/player (ANDROID_VR · IOS 클라이언트)."""
    clients = [
        {
            "clientName": "ANDROID_VR",
            "clientVersion": "1.60.19",
            "androidSdkVersion": 32,
            "osName": "Android",
            "osVersion": "12L",
            "deviceMake": "Oculus",
            "deviceModel": "Quest 3",
            "hl": "ko",
            "gl": "KR",
            "_ua": "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
            "_id": "28",
        },
        {
            "clientName": "IOS",
            "clientVersion": "20.10.4",
            "deviceMake": "Apple",
            "deviceModel": "iPhone16,2",
            "osName": "iPhone",
            "osVersion": "18.3.2.22D82",
            "hl": "ko",
            "gl": "KR",
            "_ua": "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
            "_id": "5",
        },
    ]
    for cl in clients:
        ua = cl["_ua"]
        cid = cl["_id"]
        ctx_client = {k: v for k, v in cl.items() if not k.startswith("_")}
        payload = {
            "videoId": vid,
            "context": {"client": ctx_client},
            "contentCheckOk": True,
            "racyCheckOk": True,
        }
        headers = {
            "User-Agent": ua,
            "Content-Type": "application/json",
            "X-YouTube-Client-Name": cid,
            "X-YouTube-Client-Version": ctx_client["clientVersion"],
            "Origin": "https://www.youtube.com",
        }
        try:
            r = _YT_SESSION.post(
                "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
                json=payload,
                headers=headers,
                timeout=4.5,
            )
            if not r.ok:
                continue
            data = r.json() or {}
            ps = data.get("playabilityStatus") or {}
            if ps.get("status") != "OK":
                continue
            vd = data.get("videoDetails") or {}
            if vd.get("isLiveContent"):
                return {"error": "라이브 방송은 듀얼 싱크를 지원하지 않아요"}
            af = (data.get("streamingData") or {}).get("adaptiveFormats") or []
            cands = []
            for f in af:
                u = f.get("url") or ""
                mt = str(f.get("mimeType") or "")
                if not u or not mt.startswith("audio/"):
                    continue
                base_mime = mt.split(";")[0].strip().lower()
                br = int(f.get("bitrate") or f.get("averageBitrate") or 0)
                pref = 1 if base_mime == "audio/mp4" else 0
                cands.append((pref, br, u, base_mime))
            if not cands:
                continue
            cands.sort(key=lambda x: (x[0], x[1]), reverse=True)
            _, _, best_u, best_mime = cands[0]
            return {
                "url": best_u,
                "mime": best_mime,
                "duration": float(vd.get("lengthSeconds") or 0),
                "headers": {"User-Agent": ua},
                "via": "innertube",
            }
        except Exception:
            continue
    return None


def _extract_yt_audio_piped(vid):
    """전략 3: 퍼블릭 Piped API 오디오 스트림 비상 폴백."""
    hosts = (
        "https://pipedapi.kavin.rocks",
        "https://api.piped.private.coffee",
        "https://pipedapi.adminforge.de",
    )
    for host in hosts:
        try:
            r = _YT_SESSION.get(
                f"{host}/streams/{vid}",
                headers={"User-Agent": _YT_UA, "Accept": "application/json"},
                timeout=2.6,
            )
            if not r.ok:
                continue
            d = r.json() or {}
            if d.get("livestream"):
                return {"error": "라이브 방송은 듀얼 싱크를 지원하지 않아요"}
            streams = d.get("audioStreams") or []
            cands = []
            for s in streams:
                u = str(s.get("url") or "").strip()
                mt = str(s.get("mimeType") or "").split(";")[0].strip().lower()
                if not u.startswith("https://") or not mt.startswith("audio/"):
                    continue
                br = int(s.get("bitrate") or 0)
                pref = 1 if mt == "audio/mp4" else 0
                cands.append((pref, br, u, mt))
            if not cands:
                continue
            cands.sort(key=lambda x: (x[0], x[1]), reverse=True)
            _, _, best_u, best_mime = cands[0]
            return {
                "url": best_u,
                "mime": best_mime,
                "duration": float(d.get("duration") or 0),
                "headers": {"User-Agent": _YT_UA},
                "via": "piped",
            }
        except Exception:
            continue
    return None


def _resolve_yt_audio_stream(vid, force_refresh=False):
    if not _YT_VID_RE.match(str(vid or "")):
        return None
    now = _now()
    if not force_refresh:
        with _YT_AUDIO_LOCK:
            hit = _YT_AUDIO_CACHE.get(vid)
        if hit:
            ts, info = hit
            ttl = _YT_AUDIO_POS_TTL if (info and info.get("url")) else _YT_AUDIO_NEG_TTL
            if now - ts < ttl:
                return info

    info = None
    for fn in (_extract_yt_audio_ytdlp, _extract_yt_audio_innertube, _extract_yt_audio_piped):
        res = fn(vid)
        if res and (res.get("url") or res.get("error")):
            info = res
            break

    with _YT_AUDIO_LOCK:
        if len(_YT_AUDIO_CACHE) >= 200:
            oldest = min(_YT_AUDIO_CACHE.items(), key=lambda kv: kv[1][0])[0]
            _YT_AUDIO_CACHE.pop(oldest, None)
        _YT_AUDIO_CACHE[vid] = (now, info)
    return info


@bp.route("/api/watch/yt-audio-check/<vid>", methods=["GET"])
def watch_yt_audio_check(vid):
    """유튜브 듀얼 싱크 시네마 음향용 오디오 스트림 가용 여부를 사전 확인합니다."""
    if not _YT_VID_RE.match(str(vid or "")):
        return jsonify({"ok": False, "error": "올바른 유튜브 영상 ID가 아닙니다"}), 400
    info = _resolve_yt_audio_stream(vid, force_refresh=(request.args.get("refresh") == "1"))
    if not info or not info.get("url"):
        err = (info.get("error") if isinstance(info, dict) else None) or "유튜브 서버 제한으로 오디오 스트림을 분리하지 못했어요"
        return jsonify({"ok": False, "error": err})
    return jsonify({
        "ok": True,
        "url": f"/api/watch/yt-audio/{vid}",
        "mime": info.get("mime") or "audio/mp4",
        "duration": info.get("duration") or 0,
        "via": info.get("via") or "",
    })


@bp.route("/api/watch/yt-audio/<vid>", methods=["GET"])
def watch_yt_audio_proxy(vid):
    """유튜브 오디오 스트림 동일 출처 Range 프록시 (CORS 차단 없이 Web Audio 시네마 DSP 연결)."""
    if not _YT_VID_RE.match(str(vid or "")):
        return "invalid video id", 400
    info = _resolve_yt_audio_stream(vid)
    if not info or not info.get("url"):
        return "audio unavailable", 404

    rng = request.headers.get("Range")

    def _open_upstream(inf):
        hdrs = {"User-Agent": _YT_UA}
        if isinstance(inf.get("headers"), dict):
            for k, v in inf["headers"].items():
                if k.lower() in ("user-agent", "accept-language", "referer", "origin"):
                    hdrs[k] = v
        if rng:
            hdrs["Range"] = rng
        return _YT_SESSION.get(inf["url"], headers=hdrs, stream=True, timeout=(6.0, 20.0))

    try:
        up = _open_upstream(info)
        if up.status_code in (403, 410):
            try:
                up.close()
            except Exception:
                pass
            info = _resolve_yt_audio_stream(vid, force_refresh=True)
            if not info or not info.get("url"):
                return "audio expired", 404
            up = _open_upstream(info)
    except Exception:
        return "upstream error", 502

    if up.status_code not in (200, 206):
        code = up.status_code
        try:
            up.close()
        except Exception:
            pass
        return "upstream status error", 502 if code >= 500 else 404

    resp_headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=300",
    }
    for h in ("Content-Range", "Content-Length"):
        val = up.headers.get(h)
        if val:
            resp_headers[h] = val
    ct = (up.headers.get("Content-Type") or info.get("mime") or "audio/mp4").split(";")[0].strip()

    @stream_with_context
    def _gen():
        try:
            for chunk in up.iter_content(chunk_size=65536):
                if chunk:
                    yield chunk
        finally:
            try:
                up.close()
            except Exception:
                pass

    return Response(_gen(), status=up.status_code, content_type=ct, headers=resp_headers)


@bp.route("/api/watch/ytsearch", methods=["GET"])
def yt_search():
    q = _clean(request.args.get("q", ""), 80)
    if not q:
        return _err("검색어를 입력해 주세요")
    want_dbg = request.args.get("debug") == "1"
    now = _now()
    ckey = " ".join(q.lower().split())
    cached = _YT_CACHE.get(ckey)
    if not want_dbg and cached and cached[1] and now - cached[0] < 600:
        return jsonify({"ok": True, "items": cached[1], "source": cached[2]})

    # 1. 공식 YouTube Data API v3 키가 환경변수에 있으면 최우선으로 사용
    diag = []
    if os.environ.get("YOUTUBE_API_KEY", "").strip():
        try:
            got = _yt_search_api_v3(q, 10)
            diag.append({"s": "api_v3", "n": len(got)})
            if got:
                _YT_CACHE[ckey] = (now, got, "api_v3")
                resp = {"ok": True, "items": got, "source": "api_v3"}
                if want_dbg:
                    resp["diag"] = diag
                return jsonify(resp)
        except Exception as e:
            diag.append({"s": "api_v3", "err": str(e)[:80]})

    # 2. 빠른 우선순위 레이스: InnerTube(YouTube 직접 검색) 성공 시 느린 소스 대기 없이 즉시 반환
    providers = [
        ("innertube_web", lambda: _yt_search_innertube(q, "WEB", "2.20250501.00.00", "1", _YT_UA, 10)),
        ("innertube_android", lambda: _yt_search_innertube(
            q, "ANDROID", "19.29.37", "3",
            "com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip", 10)),
        ("naver", lambda: _yt_search_naver(q, 10)),
        ("daum", lambda: _yt_search_daum(q, 10)),
        ("bing", lambda: _yt_search_bing_videos(q, 10)),
        ("tmdb", lambda: _yt_search_tmdb(q, 10)),
    ]
    tier1 = {"innertube_web", "innertube_android"}
    tier2 = {"naver", "daum", "bing"}

    futs = {_YT_POOL.submit(fn): name for name, fn in providers}
    pending = set(futs.keys())
    results_by_name = {}
    items, source = [], ""
    deadline = time.monotonic() + 3.8
    fallback_grace_until = None

    while pending:
        rem = deadline - time.monotonic()
        if fallback_grace_until is not None:
            rem = min(rem, fallback_grace_until - time.monotonic())
        if rem <= 0:
            break
        done, pending = concurrent.futures.wait(
            pending, timeout=rem, return_when=concurrent.futures.FIRST_COMPLETED
        )
        if not done:
            break
        for fut in done:
            name = futs[fut]
            try:
                got = fut.result() or []
                results_by_name[name] = got
                diag.append({"s": name, "n": len(got)})
            except Exception as e:
                results_by_name[name] = []
                diag.append({"s": name, "err": str(e)[:80]})
            if name in tier1 and results_by_name.get(name):
                items, source = results_by_name[name], name
                break
        if items:
            break
        tier1_pending = any(futs[f] in tier1 for f in pending)
        has_t2 = any(results_by_name.get(n) for n in tier2)
        if has_t2 and not tier1_pending:
            break
        if has_t2 and fallback_grace_until is None:
            fallback_grace_until = time.monotonic() + 0.35

    if not items:
        for name, _ in providers:
            got = results_by_name.get(name) or []
            if got:
                if name in tier2:
                    got = _enrich_yt_oembed(got)
                if got:
                    items, source = got, name
                    break

    if items:
        if len(_YT_CACHE) > 400:
            _YT_CACHE.clear()
        _YT_CACHE[ckey] = (now, items, source)

    resp = {"ok": True, "items": items, "source": source}
    if want_dbg:
        resp["diag"] = diag
    return jsonify(resp)




_POSTER_CACHE = {}   # (tmdb_id, lang) -> (ts, bytes, mimetype)
_POSTER_TTL = 86400
_POSTER_FALLBACK_PATHS = {
    238: "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",   # The Godfather (1972)
    155: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",   # The Dark Knight (2008)
}
_MEDIA_CACHE_LOCK = threading.Lock()
_POSTER_PATH_CACHE = {}   # (tmdb_id, lang) -> (ts, poster_path)
_SHOP_RESOLVED_ID = {}    # film_id -> (ts, tmdb_id)
_SHOP_BUNDLE_CACHE = {}   # (diff, aisle, sz) -> (ts, json_bytes)
_SHOP_BUNDLE_LOCKS = {}   # (diff, aisle, sz) -> threading.Lock
_SHOP_BUNDLE_META_LOCK = threading.Lock()
_SHOP_CATALOG_META = {'s1': {'sf': [('interstellar', 157336, 'Interstellar', 2014, 'en'), ('inception', 27205, 'Inception', 2010, 'en'), ('darkknight', 155, 'The Dark Knight', 2008, 'en'), ('matrix', 603, 'The Matrix', 1999, 'en'), ('avatar', 19995, 'Avatar', 2009, 'en'), ('martian', 286217, 'The Martian', 2015, 'en'), ('dune', 438631, 'Dune', 2021, 'en'), ('jurassic', 0, 'Jurassic Park', 1993, 'en'), ('t2', 280, 'Terminator 2: Judgment Day', 1991, 'en'), ('bttf', 0, 'Back to the Future', 1985, 'en'), ('endgame', 299534, 'Avengers: Endgame', 2019, 'en'), ('spiderverse', 0, 'Spider-Man: Into the Spider-Verse', 2018, 'en')], 'horror': [('lotr1', 0, 'The Lord of the Rings: The Fellowship of the Ring', 2001, 'en'), ('hp3', 673, 'Harry Potter and the Prisoner of Azkaban', 2004, 'en'), ('pirates1', 22, 'Pirates of the Caribbean: The Curse of the Black Pearl', 2003, 'en'), ('gladiator', 98, 'Gladiator', 2000, 'en'), ('m1917', 530915, '1917', 2019, 'en'), ('topgun2', 361743, 'Top Gun: Maverick', 2022, 'en'), ('mifallout', 353081, 'Mission: Impossible - Fallout', 2018, 'en'), ('skyfall', 37724, 'Skyfall', 2012, 'en'), ('madmax', 76341, 'Mad Max: Fury Road', 2015, 'en'), ('getout', 419430, 'Get Out', 2017, 'en'), ('quietplace', 0, 'A Quiet Place', 2018, 'en'), ('knivesout', 0, 'Knives Out', 2019, 'en')], 'kr': [('parasite', 496243, 'Parasite', 2019, 'ko'), ('memories', 11423, 'Memories of Murder', 2003, 'ko'), ('oldboy', 670, 'Oldboy', 2003, 'ko'), ('busan', 0, 'Train to Busan', 2016, 'ko'), ('extremejob', 0, 'Extreme Job', 2019, 'ko'), ('veteran', 0, 'Veteran', 2015, 'ko'), ('outlaws', 0, 'The Outlaws', 2017, 'ko'), ('taxidriver_kr', 0, 'A Taxi Driver', 2017, 'ko'), ('seoulspring', 0, '12.12: The Day', 2023, 'ko'), ('exhuma', 0, 'Exhuma', 2024, 'ko'), ('newworld', 0, 'New World', 2013, 'ko'), ('tazza', 0, 'Tazza: The High Rollers', 2006, 'ko')], 'auteur': [('shawshank', 278, 'The Shawshank Redemption', 1994, 'en'), ('forrest', 0, 'Forrest Gump', 1994, 'en'), ('titanic', 597, 'Titanic', 1997, 'en'), ('truman', 37165, 'The Truman Show', 1998, 'en'), ('greenbook', 0, 'Green Book', 2018, 'en'), ('goodwill', 0, 'Good Will Hunting', 1997, 'en'), ('deadpoets', 0, 'Dead Poets Society', 1989, 'en'), ('intern', 0, 'The Intern', 2015, 'en'), ('oppenheimer', 872585, 'Oppenheimer', 2023, 'en'), ('bohemian', 0, 'Bohemian Rhapsody', 2018, 'en'), ('catchme', 0, 'Catch Me If You Can', 2002, 'en'), ('walter', 0, 'The Secret Life of Walter Mitty', 2013, 'en')], 'drama': [('lalaland', 313369, 'La La Land', 2016, 'en'), ('abouttime', 0, 'About Time', 2013, 'en'), ('beginagain', 0, 'Begin Again', 2013, 'en'), ('notebook', 0, 'The Notebook', 2004, 'en'), ('spirited', 129, 'Spirited Away', 2001, 'ja'), ('yourname', 372058, 'Your Name.', 2016, 'ja'), ('howl', 0, "Howl's Moving Castle", 2004, 'ja'), ('totoro', 0, 'My Neighbor Totoro', 1988, 'ja'), ('toystory', 0, 'Toy Story', 1995, 'en'), ('insideout', 150540, 'Inside Out', 2015, 'en'), ('coco', 354912, 'Coco', 2017, 'en'), ('soul', 508442, 'Soul', 2020, 'en')]}, 's2': {'sf': [('br2049', 335984, 'Blade Runner 2049', 2017, 'en'), ('bladerunner', 0, 'Blade Runner', 1982, 'en'), ('arrival', 329865, 'Arrival', 2016, 'en'), ('2001', 62, '2001: A Space Odyssey', 1968, 'en'), ('alien', 348, 'Alien', 1979, 'en'), ('gravity', 49047, 'Gravity', 2013, 'en'), ('childrenofmen', 0, 'Children of Men', 2006, 'en'), ('exmachina', 0, 'Ex Machina', 2014, 'en'), ('district9', 0, 'District 9', 2009, 'en'), ('minority', 180, 'Minority Report', 2002, 'en'), ('dunkirk', 374720, 'Dunkirk', 2017, 'en'), ('eeaao', 0, 'Everything Everywhere All at Once', 2022, 'en')], 'horror': [('psycho', 539, 'Psycho', 1960, 'en'), ('shining', 694, 'The Shining', 1980, 'en'), ('lambs', 274, 'The Silence of the Lambs', 1991, 'en'), ('midsommar', 530385, 'Midsommar', 2019, 'en'), ('hereditary', 493922, 'Hereditary', 2018, 'en'), ('exorcist', 9552, 'The Exorcist', 1973, 'en'), ('thing', 1091, 'The Thing', 1982, 'en'), ('sixthsense', 0, 'The Sixth Sense', 1999, 'en'), ('shutter', 0, 'Shutter Island', 2010, 'en'), ('blackswan', 0, 'Black Swan', 2010, 'en'), ('nightcrawler', 0, 'Nightcrawler', 2014, 'en'), ('gonegirl', 0, 'Gone Girl', 2014, 'en')], 'kr': [('decision', 705996, 'Decision to Leave', 2022, 'ko'), ('handmaiden', 290098, 'The Handmaiden', 2016, 'ko'), ('wailing', 293670, 'The Wailing', 2016, 'ko'), ('chaser', 0, 'The Chaser', 2008, 'ko'), ('mother_kr', 0, 'Mother', 2009, 'ko'), ('godfather', 238, 'The Godfather', 1972, 'en'), ('godfather2', 0, 'The Godfather Part II', 1974, 'en'), ('goodfellas', 0, 'GoodFellas', 1990, 'en'), ('pulpfiction', 680, 'Pulp Fiction', 1994, 'en'), ('se7en', 807, 'Se7en', 1995, 'en'), ('taxidriver', 103, 'Taxi Driver', 1976, 'en'), ('nocountry', 6977, 'No Country for Old Men', 2007, 'en')], 'auteur': [('whiplash', 244786, 'Whiplash', 2014, 'en'), ('fightclub', 0, 'Fight Club', 1999, 'en'), ('socialnet', 0, 'The Social Network', 2010, 'en'), ('zodiac', 0, 'Zodiac', 2007, 'en'), ('twbb', 0, 'There Will Be Blood', 2007, 'en'), ('birdman', 0, 'Birdman', 2014, 'en'), ('gbh', 120467, 'Grand Budapest Hotel', 2014, 'en'), ('paradiso', 11216, 'Cinema Paradiso', 1988, 'it'), ('lifeisb', 0, 'Life Is Beautiful', 1997, 'it'), ('amelie', 0, 'Amélie', 2001, 'fr'), ('schindler', 0, "Schindler's List", 1993, 'en'), ('panslab', 0, "Pan's Labyrinth", 2006, 'es')], 'drama': [('beforesunrise', 76, 'Before Sunrise', 1995, 'en'), ('eternal', 38, 'Eternal Sunshine of the Spotless Mind', 2004, 'en'), ('her', 152601, 'Her', 2013, 'en'), ('summer500', 0, '(500) Days of Summer', 2009, 'en'), ('brokeback', 0, 'Brokeback Mountain', 2005, 'en'), ('carol', 0, 'Carol', 2015, 'en'), ('cmbyn', 0, 'Call Me by Your Name', 2017, 'en'), ('moonlight', 0, 'Moonlight', 2016, 'en'), ('mononoke', 128, 'Princess Mononoke', 1997, 'ja'), ('akira', 0, 'Akira', 1988, 'ja'), ('gits', 0, 'Ghost in the Shell', 1995, 'ja'), ('perfectblue', 0, 'Perfect Blue', 1997, 'ja')]}, 's3': {'sf': [('stalker', 1398, 'Stalker', 1979, 'ru'), ('solaris', 593, 'Solaris', 1972, 'ru'), ('clockwork', 0, 'A Clockwork Orange', 1971, 'en'), ('brazil', 0, 'Brazil', 1985, 'en'), ('monkeys12', 0, 'Twelve Monkeys', 1995, 'en'), ('strangelove', 0, 'Dr. Strangelove', 1964, 'en'), ('metropolis', 0, 'Metropolis', 1927, 'de'), ('lajetee', 0, 'La Jetée', 1962, 'fr'), ('undertheskin', 0, 'Under the Skin', 2013, 'en'), ('melancholia', 0, 'Melancholia', 2011, 'en'), ('holymotors', 0, 'Holy Motors', 2012, 'fr'), ('videodrome', 0, 'Videodrome', 1983, 'en')], 'horror': [('vertigo', 426, 'Vertigo', 1958, 'en'), ('rearwindow', 567, 'Rear Window', 1954, 'en'), ('rosemary', 805, "Rosemary's Baby", 1968, 'en'), ('kane', 15, 'Citizen Kane', 1941, 'en'), ('mulholland', 0, 'Mulholland Drive', 2001, 'en'), ('bluevelvet', 0, 'Blue Velvet', 1986, 'en'), ('suspiria77', 0, 'Suspiria', 1977, 'it'), ('eyeswithout', 0, 'Eyes Without a Face', 1960, 'fr'), ('dontlooknow', 0, "Don't Look Now", 1973, 'en'), ('repulsion', 0, 'Repulsion', 1965, 'en'), ('funnygames', 0, 'Funny Games', 1997, 'de'), ('m1931', 832, 'M', 1931, 'de')], 'kr': [('burning', 491584, 'Burning', 2018, 'ko'), ('oasis', 0, 'Oasis', 2002, 'ko'), ('peppermint', 0, 'Peppermint Candy', 1999, 'ko'), ('poetry', 0, 'Poetry', 2010, 'ko'), ('springgoes', 0, 'One Fine Spring Day', 2001, 'ko'), ('augxmas', 0, 'Christmas in August', 1998, 'ko'), ('housemaid60', 0, 'The Housemaid', 1960, 'ko'), ('savegreen', 0, 'Save the Green Planet!', 2003, 'ko'), ('sympathy', 0, 'Sympathy for Mr. Vengeance', 2002, 'ko'), ('bittersweet', 0, 'A Bittersweet Life', 2005, 'ko'), ('thirdman', 0, 'The Third Man', 1949, 'en'), ('samourai', 0, 'Le Samouraï', 1967, 'fr')], 'auteur': [('mirror', 1396, 'Mirror', 1975, 'ru'), ('sacrifice', 0, 'The Sacrifice', 1986, 'sv'), ('nostalghia', 0, 'Nostalghia', 1983, 'it'), ('coldwar', 440298, 'Cold War', 2018, 'pl'), ('ida', 0, 'Ida', 2013, 'pl'), ('persona', 0, 'Persona', 1966, 'sv'), ('seventhseal', 0, 'The Seventh Seal', 1957, 'sv'), ('eighthalf', 0, '8½', 1963, 'it'), ('dolcevita', 0, 'La Dolce Vita', 1960, 'it'), ('blows400', 0, 'The 400 Blows', 1959, 'fr'), ('breathless', 0, 'Breathless', 1960, 'fr'), ('paristexas', 0, 'Paris, Texas', 1984, 'en')], 'drama': [('itmfl', 843, 'In the Mood for Love', 2000, 'cn'), ('chungking', 11104, 'Chungking Express', 1994, 'cn'), ('happytog', 0, 'Happy Together', 1997, 'cn'), ('yiyi', 25538, 'Yi Yi', 2000, 'zh'), ('brighter', 0, 'A Brighter Summer Day', 1991, 'zh'), ('tokyostory', 18148, 'Tokyo Story', 1953, 'ja'), ('sevensamurai', 0, 'Seven Samurai', 1954, 'ja'), ('shoplifters', 505192, 'Shoplifters', 2018, 'ja'), ('drivemycar', 758866, 'Drive My Car', 2021, 'ja'), ('portrait', 531428, 'Portrait of a Lady on Fire', 2019, 'fr'), ('aftersun', 0, 'Aftersun', 2022, 'en'), ('pastlives', 0, 'Past Lives', 2023, 'en')]}, 's4': {'sf': [('alphaville', 0, 'Alphaville', 1965, 'fr'), ('marienbad', 0, 'Last Year at Marienbad', 1961, 'fr'), ('cleo5to7', 0, 'Cléo from 5 to 7', 1962, 'fr'), ('contempt', 0, 'Contempt', 1963, 'fr'), ('pierrot', 0, 'Pierrot le Fou', 1965, 'fr'), ('julesjim', 0, 'Jules and Jim', 1962, 'fr'), ('cherbourg', 0, 'The Umbrellas of Cherbourg', 1964, 'fr'), ('playtime', 0, 'PlayTime', 1967, 'fr'), ('mononcle', 0, 'Mon Oncle', 1958, 'fr'), ('reddesert', 0, 'Red Desert', 1964, 'it'), ('lavventura', 0, "L'Avventura", 1960, 'it'), ('leclisse', 0, "L'Eclisse", 1962, 'it')], 'horror': [('blowout', 0, 'Blow Out', 1981, 'en'), ('dressedkill', 0, 'Dressed to Kill', 1980, 'en'), ('wagesfear', 0, 'The Wages of Fear', 1953, 'fr'), ('diabolique', 0, 'Diabolique', 1955, 'fr'), ('nighthunter', 0, 'The Night of the Hunter', 1955, 'en'), ('doubleindem', 0, 'Double Indemnity', 1944, 'en'), ('sunsetblvd', 0, 'Sunset Boulevard', 1950, 'en'), ('chinatown', 0, 'Chinatown', 1974, 'en'), ('conversation', 0, 'The Conversation', 1974, 'en'), ('cure97', 0, 'Cure', 1997, 'ja'), ('cache05', 0, 'Caché', 2005, 'fr'), ('whiteribbon', 0, 'The White Ribbon', 2009, 'de')], 'kr': [('dayoff68', 0, 'A Day Off', 1968, 'ko'), ('aimless61', 0, 'Aimless Bullet', 1961, 'ko'), ('marchfools', 0, 'The March of Fools', 1975, 'ko'), ('sopyonje', 0, 'Sopyonje', 1993, 'ko'), ('gilsoddeum', 0, 'Gilsoddeum', 1985, 'ko'), ('pigwell', 0, 'The Day a Pig Fell into the Well', 1996, 'ko'), ('kangwon', 0, 'The Power of Kangwon Province', 1998, 'ko'), ('rightnow', 0, 'Right Now, Wrong Then', 2015, 'ko'), ('takecarecat', 0, 'Take Care of My Cat', 2001, 'ko'), ('hummingbird', 0, 'House of Hummingbird', 2018, 'ko'), ('breathlesskr', 0, 'Breathless', 2008, 'ko'), ('musan', 0, 'The Journals of Musan', 2010, 'ko')], 'auteur': [('pickpocket', 0, 'Pickpocket', 1959, 'fr'), ('condemned', 0, 'A Man Escaped', 1956, 'fr'), ('balthazar', 0, 'Au Hasard Balthazar', 1966, 'fr'), ('greenray', 0, 'The Green Ray', 1986, 'fr'), ('maud', 0, "My Night at Maud's", 1969, 'fr'), ('veronique', 0, 'The Double Life of Véronique', 1991, 'fr'), ('threeblue', 0, 'Three Colors: Blue', 1993, 'fr'), ('threered', 0, 'Three Colors: Red', 1994, 'fr'), ('fannyalex', 0, 'Fanny and Alexander', 1982, 'sv'), ('wildstraw', 0, 'Wild Strawberries', 1957, 'sv'), ('discreet', 0, 'The Discreet Charm of the Bourgeoisie', 1972, 'fr'), ('manwithout', 0, 'The Man Without a Past', 2002, 'fi')], 'drama': [('closeup90', 0, 'Close-Up', 1990, 'fa'), ('friendhouse', 0, "Where Is the Friend's House?", 1987, 'fa'), ('tastecherry', 0, 'Taste of Cherry', 1997, 'fa'), ('separation', 0, 'A Separation', 2011, 'fa'), ('citysadness', 0, 'A City of Sadness', 1989, 'zh'), ('millmambo', 0, 'Millennium Mambo', 2001, 'zh'), ('vivelamour', 0, "Vive L'Amour", 1994, 'zh'), ('ugetsu', 0, 'Ugetsu', 1953, 'ja'), ('sansho', 0, 'Sansho the Bailiff', 1954, 'ja'), ('harakiri', 0, 'Harakiri', 1962, 'ja'), ('latespring', 0, 'Late Spring', 1949, 'ja'), ('ikiru', 0, 'Ikiru', 1952, 'ja')]}, 's5': {'sf': [('celinejulie', 0, 'Celine and Julie Go Boating', 1974, 'fr'), ('hiroshima', 0, 'Hiroshima Mon Amour', 1959, 'fr'), ('teorema', 0, 'Teorema', 1968, 'it'), ('mammaroma', 0, 'Mamma Roma', 1962, 'it'), ('redbeard', 0, 'Red Beard', 1965, 'ja'), ('highandlow', 0, 'High and Low', 1963, 'ja'), ('womandunes', 0, 'Woman in the Dunes', 1964, 'ja'), ('kwaidan', 0, 'Kwaidan', 1964, 'ja'), ('threewomen', 0, '3 Women', 1977, 'en'), ('nashville', 0, 'Nashville', 1975, 'en'), ('dogville', 0, 'Dogville', 2003, 'en'), ('breakingwaves', 0, 'Breaking the Waves', 1996, 'en')], 'horror': [('passion12', 0, 'Passion', 2012, 'en'), ('bodydouble', 0, 'Body Double', 1984, 'en'), ('thedevils', 0, 'The Devils', 1971, 'en'), ('peepingtom', 0, 'Peeping Tom', 1960, 'en'), ('carnivalsouls', 0, 'Carnival of Souls', 1962, 'en'), ('vampyr32', 0, 'Vampyr', 1932, 'de'), ('eraserhead', 0, 'Eraserhead', 1977, 'en'), ('losthighway', 0, 'Lost Highway', 1997, 'en'), ('crash96', 0, 'Crash', 1996, 'en'), ('pulse01', 0, 'Pulse', 2001, 'ja'), ('audition99', 0, 'Audition', 1999, 'ja'), ('pianoteacher', 0, 'The Piano Teacher', 2001, 'fr')], 'kr': [('womanfire71', 0, 'Woman of Fire', 1971, 'ko'), ('ieodo77', 0, 'Io Island', 1977, 'ko'), ('roadsampo', 0, 'The Road to Sampo', 1975, 'ko'), ('homebound67', 0, 'Homebound', 1967, 'ko'), ('houseguest61', 0, 'The Houseguest and My Mother', 1961, 'ko'), ('flowerhell58', 0, 'The Flower in Hell', 1958, 'ko'), ('mandala81', 0, 'Mandala', 1981, 'ko'), ('bodhidharma', 0, 'Why Has Bodhi-Dharma Left for the East?', 1989, 'ko'), ('nowherehide', 0, 'Nowhere to Hide', 1999, 'ko'), ('mementomori', 0, 'Memento Mori', 1999, 'ko'), ('greenfish97', 0, 'Green Fish', 1997, 'ko'), ('onbeachnight', 0, 'On the Beach at Night Alone', 2017, 'ko')], 'auteur': [('satantango', 0, 'Sátántangó', 1994, 'hu'), ('werckmeister', 0, 'Werckmeister Harmonies', 2000, 'hu'), ('turinhorse', 0, 'The Turin Horse', 2011, 'hu'), ('landscapemist', 0, 'Landscape in the Mist', 1988, 'el'), ('eternityday', 0, 'Eternity and a Day', 1998, 'el'), ('travplayers', 0, 'The Travelling Players', 1975, 'el'), ('jeannedielman', 0, 'Jeanne Dielman, 23, quai du Commerce, 1080 Bruxelles', 1975, 'fr'), ('newsfromhome', 0, 'News from Home', 1977, 'fr'), ('ordet55', 0, 'Ordet', 1955, 'da'), ('joanofarc28', 0, 'The Passion of Joan of Arc', 1928, 'fr'), ('motherson97', 0, 'Mother and Son', 1997, 'ru'), ('russianark', 0, 'Russian Ark', 2002, 'ru')], 'drama': [('boonmee', 0, 'Uncle Boonmee Who Can Recall His Past Lives', 2010, 'th'), ('tropicalmal', 0, 'Tropical Malady', 2004, 'th'), ('syndromes', 0, 'Syndromes and a Century', 2006, 'th'), ('taipeistory', 0, 'Taipei Story', 1985, 'zh'), ('terrorizers', 0, 'Terrorizers', 1986, 'zh'), ('dustinwind', 0, 'Dust in the Wind', 1986, 'zh'), ('puppetmaster', 0, 'The Puppetmaster', 1993, 'zh'), ('dragoninn03', 0, 'Goodbye, Dragon Inn', 2003, 'zh'), ('thehole98', 0, 'The Hole', 1998, 'zh'), ('stilllife06', 0, 'Still Life', 2006, 'zh'), ('platform00', 0, 'Platform', 2000, 'zh'), ('longdays', 0, "Long Day's Journey into Night", 2018, 'zh')]}, 's6': {'sf': [('sunrise27', 0, 'Sunrise: A Song of Two Humans', 1927, 'en'), ('manmoviecam', 0, 'Man with a Movie Camera', 1929, 'ru'), ('sherlockjr', 0, 'Sherlock Jr.', 1924, 'en'), ('thegeneral', 0, 'The General', 1926, 'en'), ('potemkin', 0, 'Battleship Potemkin', 1925, 'ru'), ('greed24', 0, 'Greed', 1924, 'en'), ('andalou', 0, 'Un Chien Andalou', 1929, 'fr'), ('citylights', 0, 'City Lights', 1931, 'en'), ('moderntimes', 0, 'Modern Times', 1936, 'en'), ('iwasborn', 0, 'I Was Born, But...', 1932, 'ja'), ('latalante', 0, "L'Atalante", 1934, 'fr'), ('zeroconduct', 0, 'Zero for Conduct', 1933, 'fr')], 'horror': [('searchers56', 0, 'The Searchers', 1956, 'en'), ('riobravo', 0, 'Rio Bravo', 1959, 'en'), ('notorious46', 0, 'Notorious', 1946, 'en'), ('shadowdoubt', 0, 'Shadow of a Doubt', 1943, 'en'), ('touchevil', 0, 'Touch of Evil', 1958, 'en'), ('ambersons', 0, 'The Magnificent Ambersons', 1942, 'en'), ('catpeople42', 0, 'Cat People', 1942, 'en'), ('outofpast', 0, 'Out of the Past', 1947, 'en'), ('laura44', 0, 'Laura', 1944, 'en'), ('lonelyplace', 0, 'In a Lonely Place', 1950, 'en'), ('allheaven', 0, 'All That Heaven Allows', 1955, 'en'), ('unknownwoman', 0, 'Letter from an Unknown Woman', 1948, 'en')], 'kr': [('vitalina', 0, 'Vitalina Varela', 2019, 'pt'), ('vandaroom', 0, "In Vanda's Room", 2000, 'pt'), ('colossal', 0, 'Colossal Youth', 2006, 'pt'), ('tabu12', 0, 'Tabu', 2012, 'pt'), ('zama17', 0, 'Zama', 2017, 'es'), ('lacienaga', 0, 'La Ciénaga', 2001, 'es'), ('silentlight', 0, 'Silent Light', 2007, 'de'), ('memoria21', 0, 'Memoria', 2021, 'en'), ('firstcow', 0, 'First Cow', 2019, 'en'), ('wendylucy', 0, 'Wendy and Lucy', 2008, 'en'), ('4months3w', 0, '4 Months, 3 Weeks and 2 Days', 2007, 'ro'), ('lazarescu', 0, 'The Death of Mr. Lazarescu', 2005, 'ro')], 'auteur': [('rulesgame', 0, 'The Rules of the Game', 1939, 'fr'), ('grandillus', 0, 'La Grande Illusion', 1937, 'fr'), ('journeyitaly', 0, 'Journey to Italy', 1954, 'it'), ('opencity', 0, 'Rome, Open City', 1945, 'it'), ('bicycle48', 0, 'Bicycle Thieves', 1948, 'it'), ('leopard63', 0, 'The Leopard', 1963, 'it'), ('rocco60', 0, 'Rocco and His Brothers', 1960, 'it'), ('motherwhore', 0, 'The Mother and the Whore', 1973, 'fr'), ('aloves', 0, 'À Nos Amours', 1983, 'fr'), ('secretchild', 0, 'The Secret Son', 1979, 'fr'), ('reglovers', 0, 'Regular Lovers', 2005, 'fr'), ('alieatsoul', 0, 'Ali: Fear Eats the Soul', 1974, 'de')], 'drama': [('pomegranates', 0, 'The Color of Pomegranates', 1969, 'hy'), ('marketa67', 0, 'Marketa Lazarová', 1967, 'cs'), ('saragossa65', 0, 'The Saragossa Manuscript', 1965, 'pl'), ('redpsalm', 0, 'Red Psalm', 1972, 'hu'), ('comeandsee', 0, 'Come and See', 1985, 'ru'), ('rublev66', 0, 'Andrei Rublev', 1966, 'ru'), ('barrylyndon', 0, 'Barry Lyndon', 1975, 'en'), ('womanunder', 0, 'A Woman Under the Influence', 1974, 'en'), ('floatclouds', 0, 'Floating Clouds', 1955, 'ja'), ('flowersshang', 0, 'Flowers of Shanghai', 1998, 'zh'), ('erosmassacre', 0, 'Eros + Massacre', 1969, 'ja'), ('windcarryus', 0, 'The Wind Will Carry Us', 1999, 'fa')]}}
_SHOP_LEGACY_DIFF = {'normal': 's1', 'hard': 's2', 'cinephile': 's3'}
_SHOP_FILM_LOOKUP = {
    item[0]: item
    for dmap in _SHOP_CATALOG_META.values()
    for items in dmap.values()
    for item in items
}
_ALLOWED_POSTER_SZ = ("w185", "w342", "w500", "w780")
_SHOP_KO_TITLES = {'interstellar': '인터스텔라', 'inception': '인셉션', 'darkknight': '다크 나이트', 'matrix': '매트릭스', 'avatar': '아바타', 'martian': '마션', 'dune': '듄', 'jurassic': '쥬라기 공원', 't2': '터미네이터 2: 심판의 날', 'bttf': '백 투 더 퓨처', 'endgame': '어벤져스: 엔드게임', 'spiderverse': '스파이더맨: 뉴 유니버스', 'lotr1': '반지의 제왕: 반지 원정대', 'hp3': '해리 포터와 아즈카반의 죄수', 'pirates1': '캐리비안의 해적: 블랙펄의 저주', 'gladiator': '글래디에이터', 'm1917': '1917', 'topgun2': '탑건: 매버릭', 'mifallout': '미션 임파서블: 폴아웃', 'skyfall': '007 스카이폴', 'madmax': '매드맥스: 분노의 도로', 'getout': '겟 아웃', 'quietplace': '콰이어트 플레이스', 'knivesout': '나이브스 아웃', 'parasite': '기생충', 'memories': '살인의 추억', 'oldboy': '올드보이', 'busan': '부산행', 'extremejob': '극한직업', 'veteran': '베테랑', 'outlaws': '범죄도시', 'taxidriver_kr': '택시운전사', 'seoulspring': '서울의 봄', 'exhuma': '파묘', 'newworld': '신세계', 'tazza': '타짜', 'shawshank': '쇼생크 탈출', 'forrest': '포레스트 검프', 'titanic': '타이타닉', 'truman': '트루먼 쇼', 'greenbook': '그린 북', 'goodwill': '굿 윌 헌팅', 'deadpoets': '죽은 시인의 사회', 'intern': '인턴', 'oppenheimer': '오펜하이머', 'bohemian': '보헤미안 랩소디', 'catchme': '캐치 미 이프 유 캔', 'walter': '월터의 상상은 현실이 된다', 'lalaland': '라라랜드', 'abouttime': '어바웃 타임', 'beginagain': '비긴 어게인', 'notebook': '노트북', 'spirited': '센과 치히로의 행방불명', 'yourname': '너의 이름은.', 'howl': '하울의 움직이는 성', 'totoro': '이웃집 토토로', 'toystory': '토이 스토리', 'insideout': '인사이드 아웃', 'coco': '코코', 'soul': '소울', 'br2049': '블레이드 러너 2049', 'bladerunner': '블레이드 러너', 'arrival': '컨택트', '2001': '2001 스페이스 오디세이', 'alien': '에이리언', 'gravity': '그래비티', 'childrenofmen': '칠드런 오브 멘', 'exmachina': '엑스 마키나', 'district9': '디스트릭트 9', 'minority': '마이너리티 리포트', 'dunkirk': '덩케르크', 'eeaao': '에브리씽 에브리웨어 올 앳 원스', 'psycho': '싸이코', 'shining': '샤이닝', 'lambs': '양들의 침묵', 'midsommar': '미드소마', 'hereditary': '유전', 'exorcist': '엑소시스트', 'thing': '괴물 (1982)', 'sixthsense': '식스 센스', 'shutter': '셔터 아일랜드', 'blackswan': '블랙 스완', 'nightcrawler': '나이트크롤러', 'gonegirl': '나를 찾아줘', 'decision': '헤어질 결심', 'handmaiden': '아가씨', 'wailing': '곡성', 'chaser': '추격자', 'mother_kr': '마더', 'godfather': '대부', 'godfather2': '대부 2', 'goodfellas': '좋은 친구들', 'pulpfiction': '펄프 픽션', 'se7en': '세븐', 'taxidriver': '택시 드라이버', 'nocountry': '노인을 위한 나라는 없다', 'whiplash': '위플래쉬', 'fightclub': '파이트 클럽', 'socialnet': '소셜 네트워크', 'zodiac': '조디악', 'twbb': '데어 윌 비 블러드', 'birdman': '버드맨', 'gbh': '그랜드 부다페스트 호텔', 'paradiso': '시네마 천국', 'lifeisb': '인생은 아름다워', 'amelie': '아멜리에', 'schindler': '쉰들러 리스트', 'panslab': '판의 미로: 오필리아와 세 개의 열쇠', 'beforesunrise': '비포 선라이즈', 'eternal': '이터널 선샤인', 'her': '그녀', 'summer500': '500일의 썸머', 'brokeback': '브로크백 마운틴', 'carol': '캐롤', 'cmbyn': '콜 미 바이 유어 네임', 'moonlight': '문라이트', 'mononoke': '모노노케 히메', 'akira': '아키라', 'gits': '공각기동대', 'perfectblue': '퍼펙트 블루', 'stalker': '스토커', 'solaris': '솔라리스', 'clockwork': '시계태엽 오렌지', 'brazil': '브라질', 'monkeys12': '12 몽키즈', 'strangelove': '닥터 스트레인지러브', 'metropolis': '메트로폴리스', 'lajetee': '라 제테', 'undertheskin': '언더 더 스킨', 'melancholia': '멜랑콜리아', 'holymotors': '홀리 모터스', 'videodrome': '비디오드롬', 'vertigo': '현기증', 'rearwindow': '이창', 'rosemary': '로즈메리의 아기', 'kane': '시민 케인', 'mulholland': '멀홀랜드 드라이브', 'bluevelvet': '블루 벨벳', 'suspiria77': '서스페리아 (1977)', 'eyeswithout': '눈 없는 얼굴', 'dontlooknow': '지금 보면 안 돼', 'repulsion': '혐오', 'funnygames': '퍼니 게임 (1997)', 'm1931': 'M', 'burning': '버닝', 'oasis': '오아시스', 'peppermint': '박하사탕', 'poetry': '시', 'springgoes': '봄날은 간다', 'augxmas': '8월의 크리스마스', 'housemaid60': '하녀 (1960)', 'savegreen': '지구를 지켜라!', 'sympathy': '복수는 나의 것', 'bittersweet': '달콤한 인생', 'thirdman': '제3의 사나이', 'samourai': '한밤의 암살자', 'mirror': '거울', 'sacrifice': '희생', 'nostalghia': '노스탤지아', 'coldwar': '콜드 워', 'ida': '이다', 'persona': '페르소나', 'seventhseal': '제7의 봉인', 'eighthalf': '8과 1/2', 'dolcevita': '달콤한 인생 (1960)', 'blows400': '400번의 구타', 'breathless': '네 멋대로 해라', 'paristexas': '파리, 텍사스', 'itmfl': '화양연화', 'chungking': '중경삼림', 'happytog': '해피 투게더', 'yiyi': '하나 그리고 둘', 'brighter': '고령가 소년 살인사건', 'tokyostory': '동경 이야기', 'sevensamurai': '7인의 사무라이', 'shoplifters': '어느 가족', 'drivemycar': '드라이브 마이 카', 'portrait': '타오르는 여인의 초상', 'aftersun': '애프터썬', 'pastlives': '패스트 라이브즈', 'alphaville': '알파빌', 'marienbad': '지난해 마리앙바드에서', 'cleo5to7': '5시부터 7시까지의 클레오', 'contempt': '경멸', 'pierrot': '미치광이 피에로', 'julesjim': '쥴 앤 짐', 'cherbourg': '쉘부르의 우산', 'playtime': '플레이타임', 'mononcle': '나의 아저씨', 'reddesert': '붉은 사막', 'lavventura': '정사 (1960)', 'leclisse': '태양은 외로워', 'blowout': '필사의 추적', 'dressedkill': '드레스드 투 킬', 'wagesfear': '공포의 보수', 'diabolique': '디아볼릭', 'nighthunter': '사냥꾼의 밤', 'doubleindem': '이중 배상', 'sunsetblvd': '선셋 대로', 'chinatown': '차이나타운', 'conversation': '컨버세이션', 'cure97': '큐어', 'cache05': '히든', 'whiteribbon': '하얀 리본', 'dayoff68': '휴일 (1968)', 'aimless61': '오발탄', 'marchfools': '바보들의 행진', 'sopyonje': '서편제', 'gilsoddeum': '길소뜸', 'pigwell': '돼지가 우물에 빠진 날', 'kangwon': '강원도의 힘', 'rightnow': '지금은맞고그때는틀리다', 'takecarecat': '고양이를 부탁해', 'hummingbird': '벌새', 'breathlesskr': '똥파리', 'musan': '무산일기', 'pickpocket': '소매치기', 'condemned': '사형수 탈옥하다', 'balthazar': '당나귀 발타자르', 'greenray': '녹색 광선', 'maud': '모드 집에서의 하룻밤', 'veronique': '베로니카의 이중생활', 'threeblue': '세 가지 색: 블루', 'threered': '세 가지 색: 레드', 'fannyalex': '화니와 알렉산더', 'wildstraw': '산딸기', 'discreet': '부르주아의 은밀한 매력', 'manwithout': '과거가 없는 남자', 'closeup90': '클로즈업', 'friendhouse': '내 친구의 집은 어디인가', 'tastecherry': '체리 향기', 'separation': '씨민과 나데르의 별거', 'citysadness': '비정성시', 'millmambo': '밀레니엄 맘보', 'vivelamour': '애정만세', 'ugetsu': '우게츠 이야기', 'sansho': '산쇼 다유', 'harakiri': '할복', 'latespring': '만춘', 'ikiru': '이키루', 'celinejulie': '셀린느와 줄리 배 타러 가다', 'hiroshima': '히로시마 내 사랑', 'teorema': '테오레마', 'mammaroma': '마마 로마', 'redbeard': '붉은 수염', 'highandlow': '천국과 지옥', 'womandunes': '모래의 여자', 'kwaidan': '괴담 (1964)', 'threewomen': '세 여인', 'nashville': '내슈빌', 'dogville': '도그빌', 'breakingwaves': '브레이킹 더 웨이브', 'passion12': '패션, 위험한 열정', 'bodydouble': '바디 더블', 'thedevils': '악마들', 'peepingtom': '피핑 톰', 'carnivalsouls': '영혼의 카니발', 'vampyr32': '뱀파이어 (1932)', 'eraserhead': '이레이저헤드', 'losthighway': '로스트 하이웨이', 'crash96': '크래쉬 (1996)', 'pulse01': '회로', 'audition99': '오디션', 'pianoteacher': '피아니스트 (2001)', 'womanfire71': '화녀', 'ieodo77': '이어도', 'roadsampo': '삼포가는 길', 'homebound67': '귀로', 'houseguest61': '사랑방 손님과 어머니', 'flowerhell58': '지옥화', 'mandala81': '만다라', 'bodhidharma': '달마가 동쪽으로 간 까닭은?', 'nowherehide': '인정사정 볼 것 없다', 'mementomori': '여고괴담 두번째 이야기', 'greenfish97': '초록물고기', 'onbeachnight': '밤의 해변에서 혼자', 'satantango': '사탄탱고', 'werckmeister': '베크마이스터 하모니즈', 'turinhorse': '토리노의 말', 'landscapemist': '안개 속의 풍경', 'eternityday': '영원과 하루', 'travplayers': '유랑극단', 'jeannedielman': '잔느 딜망', 'newsfromhome': '뉴스 프롬 홈', 'ordet55': '오데트', 'joanofarc28': '잔 다르크의 수난', 'motherson97': '어머니와 아들', 'russianark': '러시아 방주', 'boonmee': '엉클 분미', 'tropicalmal': '열대병', 'syndromes': '징후와 세기', 'taipeistory': '타이페이 스토리', 'terrorizers': '공포분자', 'dustinwind': '연연풍진', 'puppetmaster': '희몽인생', 'dragoninn03': '안녕, 용문객잔', 'thehole98': '구멍', 'stilllife06': '스틸 라이프', 'platform00': '플랫폼', 'longdays': '지구 최후의 밤', 'sunrise27': '선라이즈', 'manmoviecam': '카메라를 든 사나이', 'sherlockjr': '셜록 주니어', 'thegeneral': '제너럴', 'potemkin': '전함 포템킨', 'greed24': '탐욕', 'andalou': '안달루시아의 개', 'citylights': '시티 라이트', 'moderntimes': '모던 타임즈', 'iwasborn': '태어나기는 했지만', 'latalante': '라탈랑트', 'zeroconduct': '품행제로', 'searchers56': '수색자', 'riobravo': '리오 브라보', 'notorious46': '오명', 'shadowdoubt': '의혹의 그림자', 'touchevil': '악의 손길', 'ambersons': '위대한 앰버슨가', 'catpeople42': '캣 피플', 'outofpast': '과거로부터', 'laura44': '로라', 'lonelyplace': '고독한 영혼', 'allheaven': '순정에 맺은 사랑', 'unknownwoman': '미지의 여인에게서 온 편지', 'vitalina': '비탈리나 바렐라', 'vandaroom': '반다의 방', 'colossal': '콜로설 유스', 'tabu12': '타부 (2012)', 'zama17': '자마', 'lacienaga': '늪', 'silentlight': '고요한 빛', 'memoria21': '메모리아', 'firstcow': '퍼스트 카우', 'wendylucy': '웬디와 루시', '4months3w': '4개월, 3주... 그리고 2일', 'lazarescu': '라자레스쿠 씨의 죽음', 'rulesgame': '게임의 규칙', 'grandillus': '위대한 환상', 'journeyitaly': '이탈리아 여행', 'opencity': '무방비 도시', 'bicycle48': '자전거 도둑', 'leopard63': '레오파드', 'rocco60': '로코와 그의 형제들', 'motherwhore': '엄마와 창녀', 'aloves': '우리의 사랑', 'secretchild': '비밀의 아이', 'reglovers': '평범한 연인들', 'alieatsoul': '불안은 영혼을 잠식한다', 'pomegranates': '석류의 빛깔', 'marketa67': '마르케타 라자로바', 'saragossa65': '사라고사 매뉴스크립트', 'redpsalm': '붉은 시편', 'comeandsee': '컴 앤 씨', 'rublev66': '안드레이 루블료프', 'barrylyndon': '배리 린든', 'womanunder': '영향 아래 있는 여자', 'floatclouds': '부운', 'flowersshang': '해상화', 'erosmassacre': '에로스+학살', 'windcarryus': '바람이 우리를 데려다 주리라'}
_TMDB_SHOP_SEM = threading.Semaphore(10)
_SHOP_DB_HYDRATED = False
_SHOP_DB_LOCK = threading.Lock()


def _tmdb_shop_get(url, params=None, headers=None, timeout=4.5):
    """전역 세마포어(최대 10 동시 요청) + HTTP 429 Retry-After 자동 백오프 TMDB 요청기."""
    for attempt in range(3):
        r = None
        with _TMDB_SHOP_SEM:
            try:
                r = _YT_SESSION.get(url, params=params, headers=headers, timeout=timeout)
            except Exception:
                r = None
        if r is not None and r.status_code == 429:
            try:
                wait = min(2.0, max(0.35, float(r.headers.get("Retry-After") or (0.5 * (attempt + 1)))))
            except Exception:
                wait = 0.5 * (attempt + 1)
            time.sleep(wait)
            continue
        if r is not None and r.ok:
            return r
        if attempt < 2:
            time.sleep(0.25 * (attempt + 1))
    return None


_SHOP_V2_RECHECK_IDS = {"passion12"}


def _hydrate_shop_ids_from_db():
    """PostgreSQL curated_resolve_cache 에서 3D 샵 ID 매핑 + 500+편 poster_path 를 1회 RAM 일괄 적재!
       /api/watch/poster/<tid> 호출 시 TMDB 메타데이터 API 왕복을 0회로 줄입니다."""
    global _SHOP_DB_HYDRATED
    if _SHOP_DB_HYDRATED:
        return
    with _SHOP_DB_LOCK:
        if _SHOP_DB_HYDRATED:
            return
        _SHOP_DB_HYDRATED = True
        try:
            conn_fn = getattr(db, "pooled_connect", None) or db.connect
            with conn_fn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT cache_key, payload FROM curated_resolve_cache")
                    rows = cur.fetchall()
            now = _now()
            for ck, pl in rows:
                ck_s = str(ck or "")
                if not ck_s or ck_s == "__home_base_v1__":
                    continue
                if isinstance(pl, str):
                    try:
                        pl = json.loads(pl)
                    except Exception:
                        continue
                if not isinstance(pl, dict):
                    continue
                if ck_s.startswith("__shop_id_v2__:"):
                    fid = ck_s[len("__shop_id_v2__:"):]
                    tid = int(pl.get("tmdb_id") or 0)
                    if fid and tid > 0:
                        _SHOP_RESOLVED_ID[fid] = (now + 7 * 86400, tid)
                elif ck_s.startswith("__shop_id__:"):
                    fid = ck_s[len("__shop_id__:"):]
                    if fid in _SHOP_V2_RECHECK_IDS:
                        continue  # 이전 오매칭(예: passion12 -> Paixão) 구캐시 무시 후 정확 재조회
                    tid = int(pl.get("tmdb_id") or 0)
                    if fid and tid > 0 and fid not in _SHOP_RESOLVED_ID:
                        _SHOP_RESOLVED_ID[fid] = (now + 7 * 86400, tid)
                else:
                    tid = int(pl.get("id") or 0)
                    pp = str(pl.get("poster_path") or "").strip()
                    if tid > 0 and pp.startswith("/"):
                        _POSTER_PATH_CACHE[(tid, "ko-KR")] = (now + 7 * 86400, pp)
        except Exception:
            pass


def _persist_shop_id_to_db(film_id, tmdb_id):
    def _save():
        try:
            conn_fn = getattr(db, "pooled_connect", None) or db.connect
            with conn_fn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "INSERT INTO curated_resolve_cache (cache_key, payload, updated_at) "
                        "VALUES (%s, %s::jsonb, now()) "
                        "ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
                        (f"__shop_id_v2__:{film_id}" if film_id in _SHOP_V2_RECHECK_IDS else f"__shop_id__:{film_id}", json.dumps({"tmdb_id": int(tmdb_id)})),
                    )
                conn.commit()
        except Exception:
            pass
    threading.Thread(target=_save, daemon=True).start()


def _simplify_shop_title(title):
    """긴 부제·쉼표·특수기호·악센트를 정리해 TMDB 검색 적중률을 극대화합니다."""
    s = str(title or "").strip()
    if not s:
        return ""
    # 쉼표/콜론 앞 핵심 제목 추출 (예: "Jeanne Dielman, 23, quai du Commerce..." -> "Jeanne Dielman")
    for sep in (",", ":"):
        if sep in s and len(s) > 18:
            head = s.split(sep, 1)[0].strip()
            if len(head) >= 4:
                s = head
    s = s.replace("½", " 1/2").replace("+", " ").replace("...", " ")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _resolve_shop_tmdb_id(film_id, tmdb_id, en_title, year, orig_lang=""):
    """4단계 검색(영문+연도 -> 영문 무연도 -> 단축/정규화 제목 -> 한국어 제목) + 429 백오프 + DB 영구 캐시."""
    if tmdb_id and tmdb_id > 0:
        return tmdb_id
    _hydrate_shop_ids_from_db()
    now = _now()
    hit = _SHOP_RESOLVED_ID.get(film_id)
    if hit and now - hit[0] < _POSTER_TTL:
        return hit[1]
    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    if not key or not (en_title or _SHOP_KO_TITLES.get(film_id)):
        return 0
    headers = {"User-Agent": _YT_UA}
    auth_params = {}
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        auth_params["api_key"] = key

    ko_raw = _SHOP_KO_TITLES.get(film_id, "")
    ko_clean = re.sub(r"\s*\(\d{4}\)\s*", "", ko_raw).strip()
    short_en = _simplify_shop_title(en_title)

    def _norm(s):
        s2 = unicodedata.normalize("NFKD", str(s or ""))
        s2 = "".join(ch for ch in s2 if not unicodedata.combining(ch))
        return re.sub(r"[^a-z0-9가-힣]+", "", s2.lower())

    want_set = {w for w in (_norm(en_title), _norm(short_en), _norm(ko_clean)) if w}

    def _pick(results):
        if not results:
            return 0
        best_id, best_sc = 0, -1
        for r in results[:12]:
            rid = int(r.get("id") or 0)
            if not rid:
                continue
            ry = 0
            rd = str(r.get("release_date") or "")
            if len(rd) >= 4 and rd[:4].isdigit():
                ry = int(rd[:4])
            sc = 0
            if year and ry:
                diff_y = abs(ry - year)
                if diff_y == 0:
                    sc += 65
                elif diff_y == 1:
                    sc += 45
                elif diff_y == 2:
                    sc += 25
                elif diff_y > 6:
                    sc -= 25
            t1 = _norm(r.get("title") or "")
            t2 = _norm(r.get("original_title") or "")
            if any(w == t1 or w == t2 for w in want_set):
                sc += 45
            elif any((len(w) >= 4 and (w in t1 or w in t2 or (t1 and t1 in w))) for w in want_set):
                sc += 22
            rlang = str(r.get("original_language") or "")
            if orig_lang:
                if rlang == orig_lang:
                    sc += 24
                elif rlang:
                    sc -= 22  # 원어 불일치 동명이작(예: Passion en vs Paixão pt) 강력 감점
            if r.get("poster_path"):
                sc += 12
            vc = int(r.get("vote_count") or 0)
            sc += min(38.0, math.log10(max(1, vc)) * 13.5)
            sc += min(10.0, float(r.get("popularity") or 0) * 0.2)
            if sc > best_sc:
                best_sc = sc
                best_id = rid
        return best_id if best_sc >= 35 else 0

    # 4단계 점진적 검색 시퀀스
    # ★ 1단어 영문 동명이작(예: Passion -> 패션, 위험한 열정)은 고유 한국어 제목(연도 제한 없음)을 최우선 검색!
    queries = []
    is_single_word_en = bool(en_title and (" " not in en_title.strip()) and ko_clean and len(ko_clean) >= 3)
    if is_single_word_en:
        queries.append((ko_clean, "ko-KR", ""))
        queries.append((en_title, "en-US", ""))
        if year:
            queries.append((en_title, "en-US", str(year)))
    else:
        if en_title:
            if year:
                queries.append((en_title, "en-US", str(year)))
            queries.append((en_title, "en-US", ""))
        if short_en and short_en.lower() != (en_title or "").lower():
            if year:
                queries.append((short_en, "en-US", str(year)))
            queries.append((short_en, "en-US", ""))
        if ko_clean:
            if year:
                queries.append((ko_clean, "ko-KR", str(year)))
            queries.append((ko_clean, "ko-KR", ""))

    found_id = 0
    for q_txt, q_lang, q_yr in queries:
        params = dict(auth_params)
        params.update({"query": q_txt, "language": q_lang, "include_adult": "false"})
        if q_yr:
            params["primary_release_year"] = q_yr
        r = _tmdb_shop_get("https://api.themoviedb.org/3/search/movie", params=params, headers=headers, timeout=4.2)
        if r is not None:
            try:
                found_id = _pick((r.json() or {}).get("results") or [])
            except Exception:
                found_id = 0
            if found_id:
                break

    if found_id:
        _SHOP_RESOLVED_ID[film_id] = (now + 7 * 86400, found_id)
        _persist_shop_id_to_db(film_id, found_id)
    return found_id


def _fetch_poster_bytes(tmdb_id, lang="ko-KR", want_sz="w780", orig_lang=""):
    """연결 풀 + 세마포어 + 429 백오프 + 다국어/이미지 API 폴백으로 TMDB 포스터 바이트를 안정적으로 반환."""
    if want_sz not in _ALLOWED_POSTER_SZ:
        want_sz = "w780"
    ckey = (tmdb_id, lang, want_sz)
    now = _now()
    hit = _POSTER_CACHE.get(ckey)
    if hit and now - hit[0] < _POSTER_TTL:
        return hit[1], hit[2]

    if not _SHOP_DB_HYDRATED:
        _hydrate_shop_ids_from_db()
    pkey = (tmdb_id, lang)
    phit = _POSTER_PATH_CACHE.get(pkey)
    poster_path = phit[1] if (phit and now < phit[0] + _POSTER_TTL) else ""

    if not poster_path:
        key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
        if key:
            headers = {"User-Agent": _YT_UA}
            auth_p = {}
            if len(key) > 80 or key.startswith("eyJ"):
                headers["Authorization"] = "Bearer " + key
            else:
                auth_p["api_key"] = key

            try_langs = []
            for lg in (lang, "en-US", orig_lang, ""):
                if lg is not None and lg not in try_langs:
                    try_langs.append(lg)

            for lg in try_langs:
                params = dict(auth_p)
                if lg:
                    params["language"] = lg
                r = _tmdb_shop_get(f"https://api.themoviedb.org/3/movie/{tmdb_id}", params=params, headers=headers, timeout=4.0)
                if r is not None:
                    try:
                        poster_path = str((r.json() or {}).get("poster_path") or "").strip()
                    except Exception:
                        poster_path = ""
                    if poster_path.startswith("/"):
                        break

            # /movie/{id} 에 기본 poster_path 가 비어 있는 고전/예술영화는 /images 에서 직접 추출!
            if not poster_path:
                ri = _tmdb_shop_get(f"https://api.themoviedb.org/3/movie/{tmdb_id}/images", params=dict(auth_p), headers=headers, timeout=4.2)
                if ri is not None:
                    try:
                        plist = (ri.json() or {}).get("posters") or []
                        plist_valid = [p for p in plist if isinstance(p, dict) and str(p.get("file_path") or "").startswith("/")]
                        if plist_valid:
                            plist_valid.sort(key=lambda p: (
                                2 if p.get("iso_639_1") == "ko" else (1 if p.get("iso_639_1") in ("en", orig_lang, None) else 0),
                                float(p.get("vote_count") or 0),
                            ), reverse=True)
                            poster_path = str(plist_valid[0]["file_path"]).strip()
                    except Exception:
                        poster_path = ""

        if not poster_path:
            poster_path = _POSTER_FALLBACK_PATHS.get(tmdb_id, "")
        if poster_path and poster_path.startswith("/"):
            with _MEDIA_CACHE_LOCK:
                if len(_POSTER_PATH_CACHE) >= 1200:
                    oldest_p = min(_POSTER_PATH_CACHE.items(), key=lambda kv: kv[1][0])[0]
                    _POSTER_PATH_CACHE.pop(oldest_p, None)
                _POSTER_PATH_CACHE[pkey] = (now, poster_path)

    if not poster_path or not poster_path.startswith("/"):
        return None, ""

    try_sizes = [want_sz] + [s for s in ("w342", "w500") if s != want_sz]
    img_bytes = None
    mime = "image/jpeg"
    for sz in try_sizes:
        ir = _tmdb_shop_get(f"https://image.tmdb.org/t/p/{sz}{poster_path}", headers={"User-Agent": _YT_UA}, timeout=4.8)
        if ir is not None and ir.content:
            ct = (ir.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if ct.startswith("image/"):
                img_bytes = ir.content
                mime = ct
                break

    if not img_bytes:
        return None, ""

    with _MEDIA_CACHE_LOCK:
        if len(_POSTER_CACHE) >= 900:
            oldest = min(_POSTER_CACHE.items(), key=lambda kv: kv[1][0])[0]
            _POSTER_CACHE.pop(oldest, None)
        _POSTER_CACHE[ckey] = (now, img_bytes, mime)
    return img_bytes, mime


def _build_shop_poster_bundle(diff="s1", want_sz="w185", aisle="all"):
    """3D 블루레이 가게 구역별(12편) 포스터 병렬 번들.
       12/12 완전체만 24시간 장기 캐시하고, 1편이라도 누락되면 30초 단기 캐시로 자동 자가복구합니다."""
    diff = _SHOP_LEGACY_DIFF.get(diff, diff)
    if diff not in _SHOP_CATALOG_META:
        diff = "s1"
    if want_sz not in ("w185", "w342"):
        want_sz = "w185"
    dmap = _SHOP_CATALOG_META[diff]
    if aisle not in dmap:
        aisle = "all"
    bkey = (diff, aisle, want_sz)
    now = _now()
    hit = _SHOP_BUNDLE_CACHE.get(bkey)
    if hit:
        exp_ts, cached_payload, is_complete = hit
        if now < exp_ts:
            return cached_payload, is_complete

    with _SHOP_BUNDLE_META_LOCK:
        lk = _SHOP_BUNDLE_LOCKS.setdefault(bkey, threading.Lock())

    with lk:
        now = _now()
        hit = _SHOP_BUNDLE_CACHE.get(bkey)
        if hit and now < hit[0]:
            return hit[1], hit[2]

        import base64
        items = dmap[aisle] if aisle in dmap else [it for lst in dmap.values() for it in lst]
        posters = {}

        def _one(it):
            fid, tid, en_t, yr, lg = it
            rtid = _resolve_shop_tmdb_id(fid, tid, en_t, yr, lg)
            if not rtid:
                return fid, ""
            data, mime = _fetch_poster_bytes(rtid, "ko-KR", want_sz, orig_lang=lg)
            if data:
                b64 = base64.b64encode(data).decode("ascii")
                return fid, f"data:{mime};base64,{b64}"
            return fid, ""

        workers = 6 if aisle in dmap else 8
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for fid, uri in pool.map(_one, items):
                if uri:
                    posters[fid] = uri

        is_complete = (len(posters) >= len(items))
        payload = json.dumps(
            {"diff": diff, "aisle": aisle, "sz": want_sz, "complete": is_complete, "posters": posters},
            ensure_ascii=False, separators=(",", ":"),
        ).encode("utf-8")
        ttl = _POSTER_TTL if is_complete else 30.0
        if len(_SHOP_BUNDLE_CACHE) >= 48 and bkey not in _SHOP_BUNDLE_CACHE:
            now_sb = _now()
            for _ek in [k for k, v in list(_SHOP_BUNDLE_CACHE.items()) if v[0] <= now_sb]:
                _SHOP_BUNDLE_CACHE.pop(_ek, None)
            for _ek in list(_SHOP_BUNDLE_CACHE.keys())[:max(0, len(_SHOP_BUNDLE_CACHE) - 36)]:
                _SHOP_BUNDLE_CACHE.pop(_ek, None)
        _SHOP_BUNDLE_CACHE[bkey] = (_now() + ttl, payload, is_complete)
        return payload, is_complete


_SHOP_PREWARM_RUNNING = set()


def _prewarm_shop_bundle_async(diff="s1", want_sz="w185"):
    """단일 백그라운드 스레드에서 지정 단계 5개 구역을 순차 예열합니다."""
    diff = _SHOP_LEGACY_DIFF.get(diff, diff)
    if diff not in _SHOP_CATALOG_META:
        diff = "s1"
    if want_sz not in ("w185", "w342"):
        want_sz = "w185"
    pkey = (diff, want_sz)
    dmap = _SHOP_CATALOG_META[diff]
    with _SHOP_BUNDLE_META_LOCK:
        if pkey in _SHOP_PREWARM_RUNNING:
            return
        need_any = any(
            not (_SHOP_BUNDLE_CACHE.get((diff, a, want_sz)) and _now() < _SHOP_BUNDLE_CACHE[(diff, a, want_sz)][0] and _SHOP_BUNDLE_CACHE[(diff, a, want_sz)][2])
            for a in dmap
        )
        if not need_any:
            return
        _SHOP_PREWARM_RUNNING.add(pkey)

    def _job():
        try:
            for aisle in dmap:
                _build_shop_poster_bundle(diff, want_sz, aisle)
        finally:
            with _SHOP_BUNDLE_META_LOCK:
                _SHOP_PREWARM_RUNNING.discard(pkey)

    threading.Thread(target=_job, daemon=True).start()


def _boot_prewarm_shop():
    time.sleep(35.0)
    try:
        _hydrate_shop_ids_from_db()
    except Exception:
        pass


threading.Thread(target=_boot_prewarm_shop, daemon=True).start()


@bp.route("/api/watch/shop-prewarm", methods=["GET"])
def watch_shop_prewarm():
    """영화 게임 탭 진입/난이도 선택 시 해당 난이도의 60편 포스터를 미리 예열합니다."""
    diff = request.args.get("diff", "s1").strip()
    diff = _SHOP_LEGACY_DIFF.get(diff, diff)
    if diff not in _SHOP_CATALOG_META:
        diff = "s1"
    _prewarm_shop_bundle_async(diff, "w185")
    dmap = _SHOP_CATALOG_META[diff]
    ready = sum(
        1 for a in dmap
        if _SHOP_BUNDLE_CACHE.get((diff, a, "w185")) and _now() < _SHOP_BUNDLE_CACHE[(diff, a, "w185")][0] and _SHOP_BUNDLE_CACHE[(diff, a, "w185")][2]
    )
    return jsonify({"ok": True, "diff": diff, "ready": ready, "total": len(dmap)})


@bp.route("/api/watch/shop-posters", methods=["GET"])
def watch_shop_posters():
    """3D 블루레이 가게 난이도별·구역별(12편) 포스터 고속 번들 (완전체만 24시간 브라우저 캐시 허용)."""
    diff = request.args.get("diff", "s1").strip()
    diff = _SHOP_LEGACY_DIFF.get(diff, diff)
    if diff not in _SHOP_CATALOG_META:
        diff = "s1"
    sz = request.args.get("sz", "w185").strip()
    if sz not in ("w185", "w342"):
        sz = "w185"
    aisle = request.args.get("aisle", "all").strip()
    if aisle not in _SHOP_CATALOG_META[diff]:
        aisle = "all"
    payload, is_complete = _build_shop_poster_bundle(diff, sz, aisle)
    cc = "public, max-age=86400" if is_complete else "no-store"
    return Response(payload, mimetype="application/json", headers={"Cache-Control": cc})


@bp.route("/api/watch/shop-poster/<film_id>", methods=["GET"])
def watch_shop_poster_one(film_id):
    """3D 블루레이 가게 개별 포스터 폴백 프록시 (film_id 기반 · 4단계 검색 & 이미지 폴백)."""
    it = _SHOP_FILM_LOOKUP.get(film_id)
    if not it:
        return "not found", 404
    fid, tid, en_t, yr, lg = it
    sz = request.args.get("sz", "w185").strip()
    if sz not in _ALLOWED_POSTER_SZ:
        sz = "w185"
    rtid = _resolve_shop_tmdb_id(fid, tid, en_t, yr, lg)
    if not rtid:
        return "not found", 404
    img_bytes, mime = _fetch_poster_bytes(rtid, "ko-KR", sz, orig_lang=lg)
    if not img_bytes:
        return "not found", 404
    return Response(img_bytes, mimetype=mime, headers={"Cache-Control": "public, max-age=86400"})


@bp.route("/api/watch/tmdb-search", methods=["GET"])
def watch_tmdb_search():
    """상영관·라운지 3D 포스터 액자 교체용 TMDB 영화 검색 프록시."""
    q = (request.args.get("q") or "").strip()[:80]
    if not q:
        return jsonify({"ok": True, "items": []})
    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    if not key:
        return jsonify({"ok": False, "error": "TMDB 키가 없습니다", "items": []}), 500
    headers = {"User-Agent": _YT_UA}
    params = {"query": q, "language": "ko-KR", "include_adult": "false", "page": 1}
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        params["api_key"] = key
    items = []
    seen = set()
    queries = [q]
    compact = re.sub(r"\s+", "", q)
    if compact and compact != q:
        queries.append(compact)
    try:
        for q_try in queries:
            for lang_try in ("ko-KR", "en-US"):
                p = dict(params)
                p["query"] = q_try
                p["language"] = lang_try
                r = _YT_SESSION.get("https://api.themoviedb.org/3/search/movie", params=p, headers=headers, timeout=4.5)
                if not r.ok:
                    continue
                for d in ((r.json() or {}).get("results") or [])[:14]:
                    tid = int(d.get("id") or 0)
                    pp = str(d.get("poster_path") or "").strip()
                    if not tid or not pp or tid in seen:
                        continue
                    seen.add(tid)
                    rd = str(d.get("release_date") or "")
                    items.append({
                        "id": tid,
                        "title": str(d.get("title") or d.get("original_title") or "")[:80],
                        "en": str(d.get("original_title") or "")[:80],
                        "year": rd[:4] if len(rd) >= 4 else "",
                        "thumb": f"/api/watch/tmdb-img/w185{pp}",
                    })
                    if len(items) >= 12:
                        break
                if items:
                    break
            if items:
                break
    except Exception:
        return jsonify({"ok": False, "error": "영화 검색에 실패했어요", "items": []}), 502
    return jsonify({"ok": True, "items": items})


@bp.route("/api/watch/poster/<int:tmdb_id>", methods=["GET"])
def watch_poster(tmdb_id):
    """라운지·3D 블루레이 가게용 TMDB 공식 포스터 동일 출처 프록시 (연결 풀 + 24시간 메모리 캐시)."""
    if tmdb_id <= 0 or tmdb_id > 10_000_000:
        return "invalid id", 400
    lang = "ko-KR" if request.args.get("lang") == "ko" else "en-US"
    want_sz = request.args.get("sz", "w780").strip()
    if want_sz not in _ALLOWED_POSTER_SZ:
        want_sz = "w780"
    img_bytes, mime = _fetch_poster_bytes(tmdb_id, lang, want_sz)
    if not img_bytes:
        return "not found", 404
    return Response(img_bytes, mimetype=mime, headers={"Cache-Control": "public, max-age=86400"})


_TMDB_IMG_CACHE = {}   # subpath -> (ts, bytes, mimetype)
_TMDB_IMG_RE = re.compile(r"^(?:w92|w154|w185|w300|w342|w500|w780|w1280|h632|original)/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$")


_LOGO_CACHE = {}   # tmdb_id -> (ts, bytes_or_None, mimetype)


def _pick_best_tmdb_logo(logos):
    """책등(Spine) 인쇄용 공식 타이틀 로고 선택: 한국어 우선 → 영어 → 기타, 가로형 PNG 우선."""
    if not isinstance(logos, list) or not logos:
        return ""

    def score(it):
        fp = str(it.get("file_path") or "").strip()
        if not fp or not fp.startswith("/"):
            return (-999, 0, 0, 0, 0)
        lang = it.get("iso_639_1")
        lang_rank = 3 if lang == "ko" else (2 if lang == "en" else (1 if lang is None else 0))
        is_raster = 1 if fp.lower().endswith((".png", ".webp")) else 0
        ar = float(it.get("aspect_ratio") or 1.0)
        # 책등에 세로 90° 회전해 얹을 때 가로로 긴 공식 로고(비율 1.35~8.0)가 가장 실물답게 들어감
        wide_ok = 1 if (1.35 <= ar <= 8.5) else 0
        va = float(it.get("vote_average") or 0.0)
        vc = int(it.get("vote_count") or 0)
        return (lang_rank, is_raster, wide_ok, va, vc)

    best = max(logos, key=score)
    fp = str(best.get("file_path") or "").strip()
    if not fp or not fp.startswith("/"):
        return ""
    if fp.lower().endswith(".svg"):
        # TMDB CDN은 w500/xxx.png 요청 시 SVG 로고를 투명 PNG로 래스터화해 반환함
        fp = fp[:-4] + ".png"
    return fp


@bp.route("/api/watch/logo/<int:tmdb_id>", methods=["GET"])
def watch_movie_logo(tmdb_id):
    """3D 진열장 책등(Spine)용 TMDB 공식 영화 타이틀 로고(투명 PNG) 프록시 + 24시간 캐시."""
    if tmdb_id <= 0 or tmdb_id > 10_000_000:
        return "invalid id", 400
    now = _now()
    hit = _LOGO_CACHE.get(tmdb_id)
    if hit and now - hit[0] < _POSTER_TTL:
        if not hit[1]:
            return "", 204, {"Cache-Control": "public, max-age=86400"}
        return Response(hit[1], mimetype=hit[2], headers={"Cache-Control": "public, max-age=86400"})

    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    if not key:
        return "", 204

    headers = {"User-Agent": _YT_UA}
    params = {"include_image_language": "ko,en,null"}
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        params["api_key"] = key

    logo_path = ""
    try:
        r = _YT_SESSION.get(
            f"https://api.themoviedb.org/3/movie/{tmdb_id}/images",
            params=params,
            headers=headers,
            timeout=4.5,
        )
        if r.ok:
            logo_path = _pick_best_tmdb_logo((r.json() or {}).get("logos") or [])
    except Exception:
        logo_path = ""

    img_bytes = None
    mime = "image/png"
    if logo_path:
        for sz in ("w500", "w300"):
            try:
                ir = _YT_SESSION.get(
                    f"https://image.tmdb.org/t/p/{sz}{logo_path}",
                    headers={"User-Agent": _YT_UA},
                    timeout=5.5,
                )
                ct = (ir.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                if ir.ok and ir.content and ct.startswith("image/"):
                    img_bytes = ir.content
                    mime = ct
                    break
            except Exception:
                continue

    with _MEDIA_CACHE_LOCK:
        if len(_LOGO_CACHE) >= 600:
            oldest = min(_LOGO_CACHE.items(), key=lambda kv: kv[1][0])[0]
            _LOGO_CACHE.pop(oldest, None)
        _LOGO_CACHE[tmdb_id] = (now, img_bytes, mime)

    if not img_bytes:
        return "", 204, {"Cache-Control": "public, max-age=86400"}
    return Response(img_bytes, mimetype=mime, headers={"Cache-Control": "public, max-age=86400"})


_QUIZ_STILLS_CACHE = {}   # tmdb_id -> (ts, dict_payload)
_QUIZ_IMG_CACHE = {}      # url -> (ts, bytes, mimetype)
_QUIZ_DB_READY = False
_QUIZ_DB_LOCK = threading.Lock()
_QUIZ_PROV_FAIL = {}      # tag -> consecutive fail count
_QUIZ_PROV_COOL = {}      # tag -> cooldown_until_ts
_QUIZ_PROV_LOCK = threading.Lock()
_QUIZ_IMG_ALLOWED_HOSTS = (
    "m.media-amazon.com",
    "images-na.ssl-images-amazon.com",
    "film-grab.com",
    "www.film-grab.com",
    "i0.wp.com",
    "i1.wp.com",
    "i2.wp.com",
)
_QUIZ_BAD_CAPTION_RE = re.compile(
    r"\b(poster|key\s*art|banner|promotional|wallpaper|behind\s+the\s+scenes|"
    r"premiere|red\s+carpet|photocall|at\s+an\s+event|on\s+the\s+set|dvd|blu-?ray\s+cover)\b",
    re.I,
)
_QUIZ_CATALOG = [(157336, '인터스텔라', 'Interstellar', 2014), (27205, '인셉션', 'Inception', 2010), (155, '다크 나이트', 'The Dark Knight', 2008), (603, '매트릭스', 'The Matrix', 1999), (19995, '아바타', 'Avatar', 2009), (286217, '마션', 'The Martian', 2015), (438631, '듄', 'Dune', 2021), (280, '터미네이터 2: 심판의 날', 'Terminator 2: Judgment Day', 1991), (299534, '어벤져스: 엔드게임', 'Avengers: Endgame', 2019), (673, '해리 포터와 아즈카반의 죄수', 'Harry Potter and the Prisoner of Azkaban', 2004), (22, '캐리비안의 해적: 블랙펄의 저주', 'Pirates of the Caribbean: The Curse of the Black Pearl', 2003), (98, '글래디에이터', 'Gladiator', 2000), (530915, '1917', '1917', 2019), (361743, '탑건: 매버릭', 'Top Gun: Maverick', 2022), (353081, '미션 임파서블: 폴아웃', 'Mission: Impossible - Fallout', 2018), (37724, '007 스카이폴', 'Skyfall', 2012), (76341, '매드맥스: 분노의 도로', 'Mad Max: Fury Road', 2015), (419430, '겟 아웃', 'Get Out', 2017), (496243, '기생충', 'Parasite', 2019), (11423, '살인의 추억', 'Memories of Murder', 2003), (670, '올드보이', 'Oldboy', 2003), (278, '쇼생크 탈출', 'The Shawshank Redemption', 1994), (597, '타이타닉', 'Titanic', 1997), (37165, '트루먼 쇼', 'The Truman Show', 1998), (872585, '오펜하이머', 'Oppenheimer', 2023), (313369, '라라랜드', 'La La Land', 2016), (129, '센과 치히로의 행방불명', 'Spirited Away', 2001), (372058, '너의 이름은.', 'Your Name.', 2016), (150540, '인사이드 아웃', 'Inside Out', 2015), (354912, '코코', 'Coco', 2017), (508442, '소울', 'Soul', 2020), (335984, '블레이드 러너 2049', 'Blade Runner 2049', 2017), (329865, '컨택트', 'Arrival', 2016), (62, '2001 스페이스 오디세이', '2001: A Space Odyssey', 1968), (348, '에이리언', 'Alien', 1979), (49047, '그래비티', 'Gravity', 2013), (180, '마이너리티 리포트', 'Minority Report', 2002), (374720, '덩케르크', 'Dunkirk', 2017), (539, '싸이코', 'Psycho', 1960), (694, '샤이닝', 'The Shining', 1980), (274, '양들의 침묵', 'The Silence of the Lambs', 1991), (530385, '미드소마', 'Midsommar', 2019), (493922, '유전', 'Hereditary', 2018), (9552, '엑소시스트', 'The Exorcist', 1973), (1091, '괴물 (1982)', 'The Thing', 1982), (705996, '헤어질 결심', 'Decision to Leave', 2022), (290098, '아가씨', 'The Handmaiden', 2016), (293670, '곡성', 'The Wailing', 2016), (238, '대부', 'The Godfather', 1972), (680, '펄프 픽션', 'Pulp Fiction', 1994), (807, '세븐', 'Se7en', 1995), (103, '택시 드라이버', 'Taxi Driver', 1976), (6977, '노인을 위한 나라는 없다', 'No Country for Old Men', 2007), (244786, '위플래쉬', 'Whiplash', 2014), (120467, '그랜드 부다페스트 호텔', 'Grand Budapest Hotel', 2014), (11216, '시네마 천국', 'Cinema Paradiso', 1988), (76, '비포 선라이즈', 'Before Sunrise', 1995), (38, '이터널 선샤인', 'Eternal Sunshine of the Spotless Mind', 2004), (152601, '그녀', 'Her', 2013), (128, '모노노케 히메', 'Princess Mononoke', 1997), (1398, '스토커', 'Stalker', 1979), (593, '솔라리스', 'Solaris', 1972), (426, '현기증', 'Vertigo', 1958), (567, '이창', 'Rear Window', 1954), (805, '로즈메리의 아기', "Rosemary's Baby", 1968), (15, '시민 케인', 'Citizen Kane', 1941), (832, 'M', 'M', 1931), (491584, '버닝', 'Burning', 2018), (1396, '거울', 'Mirror', 1975), (440298, '콜드 워', 'Cold War', 2018), (843, '화양연화', 'In the Mood for Love', 2000), (11104, '중경삼림', 'Chungking Express', 1994), (25538, '하나 그리고 둘', 'Yi Yi', 2000), (18148, '동경 이야기', 'Tokyo Story', 1953), (505192, '어느 가족', 'Shoplifters', 2018), (758866, '드라이브 마이 카', 'Drive My Car', 2021), (531428, '타오르는 여인의 초상', 'Portrait of a Lady on Fire', 2019), (123377, '피에타', 'Pieta', 2012), (586863, '레 미제라블', 'Les Misérables', 2021), (36095, '큐어', 'CURE', 2022), (14633, '텐', 'Ten', 2002), (414, '배트맨 포에버', 'Batman Forever', 1995), (9268, '이레이저', 'Eraser', 1996), (10545, '노틀담의 꼽추', 'The Hunchback of Notre Dame', 1996), (2668, '슬리피 할로우', 'Sleepy Hollow', 1999), (9946, '엔드 오브 데이즈', 'End of Days', 1999), (2277, '바이센테니얼 맨', 'Bicentennial Man', 1999), (2655, '왓 라이즈 비니스', 'What Lies Beneath', 2000), (11688, '쿠스코? 쿠스코!', "The Emperor's New Groove", 2000), (644, '에이 아이', 'A.I. Artificial Intelligence', 2001), (869, '혹성탈출', 'Planet of the Apes', 2001), (8665, 'K-19: 위도우메이커', 'K-19: The Widowmaker', 2002), (11692, '플루토 내쉬', 'The Adventures of Pluto Nash', 2002), (672, '해리 포터와 비밀의 방', 'Harry Potter and the Chamber of Secrets', 2002), (3131, '갱스 오브 뉴욕', 'Gangs of New York', 2002), (10601, '피터 팬', 'Peter Pan', 2003), (2023, '히달고', 'Hidalgo', 2004), (314, '캣우먼', 'Catwoman', 2004), (2059, '내셔널 트레져', 'National Treasure', 2004), (561, '콘스탄틴', 'Constantine', 2005), (9738, '판타스틱 4', 'Fantastic Four', 2005), (7552, '뻔뻔한 딕 & 제인', 'Fun with Dick and Jane', 2005), (9836, '해피 피트', 'Happy Feet', 2006), (1372, '블러드 다이아몬드', 'Blood Diamond', 2006), (2486, '에라곤', 'Eragon', 2006), (4982, '아메리칸 갱스터', 'American Gangster', 2007), (5375, '산타는 괴로워', 'Fred Claus', 2007), (18162, '로스트 랜드: 공룡 왕국', 'Land of the Lost', 2009), (18487, '펠햄 123', 'The Taking of Pelham 1 2 3', 2009), (11322, '퍼블릭 에너미', 'Public Enemies', 2009), (22794, '하늘에서 음식이 내린다면', 'Cloudy with a Chance of Meatballs', 2009), (16523, '괴물들이 사는 나라', 'Where the Wild Things Are', 2009), (22972, '그린존', 'Green Zone', 2010), (37786, '섹스 앤 더 시티 2', 'Sex and the City 2', 2010), (27581, '스탠바이 캅', 'The Other Guys', 2010), (44048, '언스토퍼블', 'Unstoppable', 2010), (37710, '투어리스트', 'The Tourist', 2010), (39451, '미트 페어런츠 3', 'Little Fockers', 2010), (76163, '익스펜더블 2', 'The Expendables 2', 2012), (68718, '장고: 분노의 추적자', 'Django Unchained', 2012), (116711, '에픽: 숲속의 전설', 'Epic', 2013), (106646, '더 울프 오브 월 스트리트', 'The Wolf of Wall Street', 2013), (76649, '폼페이: 최후의 날', 'Pompeii', 2014), (157353, '트랜센던스', 'Transcendence', 2014), (184315, '허큘리스', 'Hercules', 2014), (302429, '스트레인지 매직', 'Strange Magic', 2015), (205775, '하트 오브 더 씨', 'In the Heart of the Sea', 2015), (271969, '벤허', 'Ben-Hur', 2016), (375588, '후드', 'Robin Hood', 2018), (428078, '모털 엔진', 'Mortal Engines', 2018), (400157, '원더랜드', 'Wonder Park', 2019), (458253, '잃어버린 세계를 찾아서', 'Missing Link', 2019), (522162, '미드웨이', 'Midway', 2019), (431693, '스파이 지니어스', 'Spies in Disguise', 2019), (527774, '라야와 마지막 드래곤', 'Raya and the Last Dragon', 2021), (617653, '라스트 듀얼: 최후의 결투', 'The Last Duel', 2021), (511809, '웨스트 사이드 스토리', 'West Side Story', 2021), (476669, '킹스맨: 퍼스트 에이전트', "The King's Man", 2021), (755566, '데이 시프트', 'Day Shift', 2022), (629176, '사마리탄', 'Samaritan', 2022), (744594, '화이트 노이즈', 'White Noise', 2022), (603692, '존 윅 4', 'John Wick: Chapter 4', 2023), (502356, '슈퍼 마리오 브라더스', 'The Super Mario Bros. Movie', 2023), (569094, '스파이더맨: 어크로스 더 유니버스', 'Spider-Man: Across the Spider-Verse', 2023), (299054, '익스펜더블 4', 'Expend4bles', 2023), (695721, '헝거게임: 노래하는 새와 뱀의 발라드', 'The Hunger Games: The Ballad of Songbirds & Snakes', 2023), (1229349, '맵고 뜨겁게', '热辣滚烫', 2024), (967847, '고스트버스터즈: 오싹한 뉴욕', 'Ghostbusters: Frozen Empire', 2024), (614933, '아틀라스', 'Atlas', 2024), (573435, '나쁜 녀석들: 라이드 오어 다이', 'Bad Boys: Ride or Die', 2024), (519182, '슈퍼배드 4', 'Despicable Me 4', 2024), (956842, '플라이 미 투 더 문', 'Fly Me to the Moon', 2024), (831815, '다람이 무비: 비키니 시티를 구하라', 'Saving Bikini Bottom: The Sandy Cheeks Movie', 2024), (1233413, '씨너스: 죄인들', 'Sinners', 2025), (552524, '릴로 & 스티치', 'Lilo & Stitch', 2025), (803796, '케이팝 데몬 헌터스', 'KPop Demon Hunters', 2025), (1408, '컷스로트 아일랜드', 'Cutthroat Island', 1995), (9705, '스워드피쉬', 'Swordfish', 2001), (83542, '클라우드 아틀라스', 'Cloud Atlas', 2012), (109439, '행오버 3', 'The Hangover Part III', 2013), (172385, '리오 2', 'Rio 2', 2014), (407451, '시간의 주름', 'A Wrinkle in Time', 2018), (343668, '킹스맨: 골든 서클', 'Kingsman: The Golden Circle', 2017), (565770, '블루 비틀', 'Blue Beetle', 2023), (563, '스타쉽 트루퍼스', 'Starship Troopers', 1997), (2789, '리딕: 헬리온 최후의 빛', 'The Chronicles of Riddick', 2004), (7840, '10,000 BC', '10,000 BC', 2008), (10198, '공주와 개구리', 'The Princess and the Frog', 2009), (64682, '위대한 개츠비', 'The Great Gatsby', 2013), (77931, '개구쟁이 스머프 2', 'The Smurfs 2', 2013), (257088, '포인트 브레이크', 'Point Break', 2015), (278154, '아이스 에이지: 지구 대충돌', 'Ice Age: Collision Course', 2016), (305470, '파워 레인져스: 더 비기닝', 'Power Rangers', 2017), (1242898, '프레데터: 죽음의 땅', 'Predator: Badlands', 2025), (369885, '얼라이드', 'Allied', 2016), (8489, '알리', 'Ali', 2001), (10733, '알라모', 'The Alamo', 2004), (10588, '더 캣', 'The Cat in the Hat', 2003), (481848, '콜 오브 와일드', 'The Call of the Wild', 2020), (714, '007 네버 다이', 'Tomorrow Never Dies', 1997), (2024, '패트리어트: 늪 속의 여우', 'The Patriot', 2000), (36658, '엑스맨  2', 'X2', 2003), (13700, '카우 삼총사', 'Home on the Range', 2004), (10204, '80일간의 세계일주', 'Around the World in 80 Days', 2004), (163, '오션스 트웰브', "Ocean's Twelve", 2004), (2567, '에비에이터', 'The Aviator', 2004), (787, '미스터 & 미세스 스미스', 'Mr. & Mrs. Smith', 2005), (1593, '박물관이 살아있다!', 'Night at the Museum', 2006), (1250, '고스트 라이더', 'Ghost Rider', 2007), (1571, '다이 하드 4.0', 'Live Free or Die Hard', 2007), (34544, 'A-특공대', 'The A-Team', 2010), (27576, '솔트', 'Salt', 2010), (41513, '개구쟁이 스머프', 'The Smurfs', 2011), (39254, '리얼 스틸', 'Real Steel', 2011), (50619, '브레이킹 던 Part 1', 'The Twilight Saga: Breaking Dawn - Part 1', 2011), (80274, '엔더스 게임', "Ender's Game", 2013), (53182, '300: 제국의 부활', '300: Rise of an Empire', 2014), (262500, '인서전트', 'Insurgent', 2015), (254128, '샌 안드레아스', 'San Andreas', 2015), (262504, '다이버전트 시리즈: 얼리전트', 'Allegiant', 2016), (296524, '딥워터 호라이즌', 'Deepwater Horizon', 2016), (283366, '미스 페레그린과 이상한 아이들의 집', "Miss Peregrine's Home for Peculiar Children", 2016), (274870, '패신저스', 'Passengers', 2016), (315837, '공각기동대: 고스트 인 더 쉘', 'Ghost in the Shell', 2017), (383498, '데드풀 2', 'Deadpool 2', 2018), (479455, '맨 인 블랙: 인터내셔널', 'Men in Black: International', 2019), (550988, '프리 가이', 'Free Guy', 2021), (580489, '베놈 2: 렛 데어 비 카니지', 'Venom: Let There Be Carnage', 2021), (675353, '수퍼 소닉 2', 'Sonic the Hedgehog 2', 2022), (594767, '샤잠! 신들의 분노', 'Shazam! Fury of the Gods', 2023), (639720, '이프: 상상의 친구', 'IF', 2024), (799766, '베러맨', 'Better Man', 2024), (798645, '더 러닝 맨', 'The Running Man', 2025), (364689, '페르디난드', 'Ferdinand', 2017), (38745, '걸리버 여행기', "Gulliver's Travels", 2010), (1895, '스타워즈 에피소드 3: 시스의 복수', 'Star Wars: Episode III - Revenge of the Sith', 2005), (36955, '트루 라이즈', 'True Lies', 1994), (1893, '스타워즈 에피소드 1: 보이지 않는 위험', 'Star Wars: Episode I - The Phantom Menace', 1999), (1995, '툼 레이더', 'Lara Croft: Tomb Raider', 2001), (585, '몬스터 주식회사', 'Monsters, Inc.', 2001), (1535, '스파이 게임', 'Spy Game', 2001), (12100, '윈드토커', 'Windtalkers', 2002), (68724, '엘리시움', 'Elysium', 2013), (290595, '헌츠맨: 윈터스 워', "The Huntsman: Winter's War", 2016), (399361, '트리플 프런티어', 'Triple Frontier', 2019), (365177, '보더랜드', 'Borderlands', 2024), (9619, '단테스 피크', "Dante's Peak", 1997), (335983, '베놈', 'Venom', 2018), (696806, '애덤 프로젝트', 'The Adam Project', 2022), (37834, '나잇 & 데이', 'Knight and Day', 2010), (602666, '당인가탐안 3: 밀실 살인사건', '唐人街探案3', 2021), (696506, '미키 17', 'Mickey 17', 2025), (1911, '13번째 전사', 'The 13th Warrior', 1999), (10865, '아틀란티스: 잃어버린 제국', 'Atlantis: The Lost Empire', 2001), (1894, '스타워즈 에피소드 2: 클론의 습격', 'Star Wars: Episode II - Attack of the Clones', 2002), (10996, '스튜어트 리틀 2', 'Stuart Little 2', 2002), (9471, '미녀 삼총사: 맥시멈 스피드', "Charlie's Angels: Full Throttle", 2003), (9477, '킹 아더', 'King Arthur', 2004), (2048, '아이, 로봇', 'I, Robot', 2004), (920, '카', 'Cars', 2006), (7459, '스피드 레이서', 'Speed Racer', 2008), (42888, '에브리씽 유브 갓', 'How Do You Know', 2010), (40805, '그린 호넷', 'The Green Hornet', 2011), (50620, '브레이킹 던 Part 2', 'The Twilight Saga: Breaking Dawn - Part 2', 2012), (87827, '라이프 오브 파이', 'Life of Pi', 2012), (75612, '오블리비언', 'Oblivion', 2013), (76170, '더 울버린', 'The Wolverine', 2013), (97020, '로보캅', 'RoboCop', 2014), (166424, '판타스틱 4', 'Fantastic Four', 2015), (291805, '나우 유 씨 미 2', 'Now You See Me 2', 2016), (324668, '제이슨 본', 'Jason Bourne', 2016), (274855, '지오스톰', 'Geostorm', 2017), (427641, '램페이지', 'Rampage', 2018), (426543, '호두까기 인형과 4개의 왕국', 'The Nutcracker and the Four Realms', 2018), (335787, '언차티드', 'Uncharted', 2022), (592831, '메갈로폴리스', 'Megalopolis', 2024), (912649, '베놈: 라스트 댄스', 'Venom: The Last Dance', 2024), (1155281, '봉신연의 II: 서기전란', '封神第二部：战火西岐', 2025), (1062722, '프랑켄슈타인', 'Frankenstein', 2025), (939243, '수퍼 소닉 3', 'Sonic the Hedgehog 3', 2024), (8871, '그린치', 'How the Grinch Stole Christmas', 2000), (415, '배트맨 앤 로빈', 'Batman & Robin', 1997), (955, '미션 임파서블 2', 'Mission: Impossible II', 2000), (671, '해리 포터와 마법사의 돌', "Harry Potter and the Philosopher's Stone", 2001), (435, '투모로우', 'The Day After Tomorrow', 2004), (591, '다빈치 코드', 'The Da Vinci Code', 2006), (18823, '타이탄', 'Clash of the Titans', 2010), (51497, '분노의 질주: 언리미티드', 'Fast Five', 2011), (12445, '해리 포터와 죽음의 성물 2', 'Harry Potter and the Deathly Hallows: Part 2', 2011), (58574, '셜록 홈즈: 그림자 게임', 'Sherlock Holmes: A Game of Shadows', 2011), (64635, '토탈 리콜', 'Total Recall', 2012), (86834, '노아', 'Noah', 2014), (98566, '닌자터틀', 'Teenage Mutant Ninja Turtles', 2014), (131631, '헝거게임: 모킹제이', 'The Hunger Games: Mockingjay - Part 1', 2014), (136799, '트롤', 'Trolls', 2016), (262841, '몬스터 트럭', 'Monster Trucks', 2016), (121856, '어쌔신 크리드', "Assassin's Creed", 2016), (295693, '보스 베이비', 'The Boss Baby', 2017), (282035, '미이라', 'The Mummy', 2017), (447200, '스카이스크래퍼', 'Skyscraper', 2018), (512200, '쥬만지: 넥스트 레벨', 'Jumanji: The Next Level', 2019), (475430, '아르테미스 파울', 'Artemis Fowl', 2020), (412656, '카오스 워킹', 'Chaos Walking', 2021), (787699, '웡카', 'Wonka', 2023), (746036, '스턴트맨', 'The Fall Guy', 2024), (1635, '아일랜드', 'The Island', 2005), (181533, '박물관이 살아있다: 비밀의 무덤', 'Night at the Museum: Secret of the Tomb', 2014), (10567, '다이너소어', 'Dinosaur', 2000), (10009, '브라더 베어', 'Brother Bear', 2003), (166428, '드래곤 길들이기 3', 'How to Train Your Dragon: The Hidden World', 2019), (615656, '메가로돈 2', 'Meg 2: The Trench', 2023), (929, '고질라', 'Godzilla', 1998), (37135, '타잔', 'Tarzan', 1999), (2133, '퍼펙트 스톰', 'The Perfect Storm', 2000), (8961, '나쁜 녀석들 II', 'Bad Boys II', 2003), (7364, '사하라', 'Sahara', 2005), (1495, '킹덤 오브 헤븐', 'Kingdom of Heaven', 2005), (1979, '판타스틱 4: 실버 서퍼의 위협', 'Fantastic Four: Rise of the Silver Surfer', 2007), (6637, '내셔널 트레져: 비밀의 책', 'National Treasure: Book of Secrets', 2007), (9502, '쿵푸팬더', 'Kung Fu Panda', 2008), (6972, '오스트레일리아', 'Australia', 2008), (13183, '왓치맨', 'Watchmen', 2009), (38055, '메가마인드', 'Megamind', 2010), (17578, '틴틴: 유니콘호의 비밀', 'The Adventures of Tintin', 2011), (417859, '장화신은 고양이', 'Puss in Boots', 2011), (65759, '해피 피트 2', 'Happy Feet Two', 2011), (70981, '프로메테우스', 'Prometheus', 2012), (49040, '본 레거시', 'The Bourne Legacy', 2012), (72559, '지.아이.조 2', 'G.I. Joe: Retaliation', 2013), (82700, '애프터 어스', 'After Earth', 2013), (49524, 'R.I.P.D.: 알.아이.피.디.', 'R.I.P.D.', 2013), (101299, '헝거게임: 캣칭 파이어', 'The Hunger Games: Catching Fire', 2013), (102899, '앤트맨', 'Ant-Man', 2015), (400650, '메리 포핀스 리턴즈', 'Mary Poppins Returns', 2018), (539972, '크레이븐 더 헌터', 'Kraven the Hunter', 2024), (74, '우주전쟁', 'War of the Worlds', 2005), (270946, '마다가스카의 펭귄', 'Penguins of Madagascar', 2014), (10137, '스튜어트 리틀', 'Stuart Little', 1999), (36643, '007 언리미티드', 'The World Is Not Enough', 1999), (10048, '스텔스', 'Stealth', 2005), (82, '마이애미 바이스', 'Miami Vice', 2006), (44896, '랭고', 'Rango', 2011), (49519, '크루즈 패밀리', 'The Croods', 2013), (77950, '터보', 'Turbo', 2013), (228161, '홈', 'Home', 2015), (281957, '레버넌트: 죽음에서 돌아온 자', 'The Revenant', 2015), (308531, '닌자터틀: 어둠의 히어로', 'Teenage Mutant Ninja Turtles: Out of the Shadows', 2016), (424783, '범블비', 'Bumblebee', 2018), (2114, '파이널 환타지', 'Final Fantasy: The Spirits Within', 2001), (1927, '헐크', 'Hulk', 2003), (557, '스파이더맨', 'Spider-Man', 2002), (95, '아마겟돈', 'Armageddon', 1998), (944, '리썰 웨폰 4', 'Lethal Weapon 4', 1998), (676, '진주만', 'Pearl Harbor', 2001), (608, '맨 인 블랙 2', 'Men in Black II', 2002), (9016, '보물성', 'Treasure Planet', 2002), (616, '라스트 사무라이', 'The Last Samurai', 2003), (11774, '레모니 스니켓의 위험한 대결', "Lemony Snicket's A Series of Unfortunate Events", 2004), (5174, '러시아워 3', 'Rush Hour 3', 2007), (1726, '아이언맨', 'Iron Man', 2008), (1771, '퍼스트 어벤져', 'Captain America: The First Avenger', 2011), (147441, '엑소더스: 신들과 왕들', 'Exodus: Gods and Kings', 2014), (205584, '갓 오브 이집트', 'Gods of Egypt', 2016), (267935, '마이 리틀 자이언트', 'The BFG', 2016), (363088, '앤트맨과 와스프', 'Ant-Man and the Wasp', 2018), (453405, '제미니 맨', 'Gemini Man', 2019), (36669, '007 어나더데이', 'Die Another Day', 2002), (43074, '고스트버스터즈', 'Ghostbusters', 2016), (1735, '미이라 3: 황제의 무덤', 'The Mummy: Tomb of the Dragon Emperor', 2008), (56292, '미션 임파서블: 고스트 프로토콜', 'Mission: Impossible - Ghost Protocol', 2011), (80321, '마다가스카 3: 이번엔 서커스다!', "Madagascar 3: Europe's Most Wanted", 2012), (81188, '가디언즈', 'Rise of the Guardians', 2012), (82703, '천재강아지 미스터 피바디', 'Mr. Peabody & Sherman', 2014), (82702, '드래곤 길들이기 2', 'How to Train Your Dragon 2', 2014), (140300, '쿵푸팬더 3', 'Kung Fu Panda 3', 2016), (346698, '바비', 'Barbie', 2023), (406759, '문폴', 'Moonfall', 2022), (11619, '플러쉬', 'Flushed Away', 2006), (297762, '원더 우먼', 'Wonder Woman', 2017), (604, '매트릭스 2: 리로디드', 'The Matrix Reloaded', 2003), (605, '매트릭스 3: 레볼루션', 'The Matrix Revolutions', 2003), (8619, '마스터 앤드 커맨더: 위대한 정복자', 'Master and Commander: The Far Side of the World', 2003), (809, '슈렉 2', 'Shrek 2', 2004), (272, '배트맨 비긴즈', 'Batman Begins', 2005), (118, '찰리와 초콜릿 공장', 'Charlie and the Chocolate Factory', 2005), (9982, '치킨 리틀', 'Chicken Little', 2005), (674, '해리 포터와 불의 잔', 'Harry Potter and the Goblet of Fire', 2005), (956, '미션 임파서블 3', 'Mission: Impossible III', 2006), (36557, '007 카지노 로얄', 'Casino Royale', 2006), (1267, '로빈슨 가족', 'Meet the Robinsons', 2007), (1858, '트랜스포머', 'Transformers', 2007), (2062, '라따뚜이', 'Ratatouille', 2007), (675, '해리 포터와 불사조 기사단', 'Harry Potter and the Order of the Phoenix', 2007), (5559, '꿀벌 대소동', 'Bee Movie', 2007), (6479, '나는 전설이다', 'I Am Legend', 2007), (1724, '인크레더블 헐크', 'The Incredible Hulk', 2008), (8960, '핸콕', 'Hancock', 2008), (10527, '마다가스카 2', 'Madagascar: Escape 2 Africa', 2008), (13053, '볼트', 'Bolt', 2008), (4922, '벤자민 버튼의 시간은 거꾸로 간다', 'The Curious Case of Benjamin Button', 2008), (13448, '천사와 악마', 'Angels & Demons', 2009), (2080, '엑스맨 탄생: 울버린', 'X-Men Origins: Wolverine', 2009), (13475, '스타 트렉: 더 비기닝', 'Star Trek', 2009), (18360, '박물관이 살아있다 2', 'Night at the Museum: Battle of the Smithsonian', 2009), (19585, 'G-포스: 기니피그 특공대', 'G-Force', 2009), (7978, '울프맨', 'The Wolfman', 2010), (10196, '라스트 에어벤더', 'The Last Airbender', 2010), (27022, '마법사의 제자', "The Sorcerer's Apprentice", 2010), (50321, '화성은 엄마가 필요해', 'Mars Needs Moms', 2011), (10195, '토르: 천둥의 신', 'Thor', 2011), (49444, '쿵푸팬더 2', 'Kung Fu Panda 2', 2011), (57165, '타이탄의 분노', 'Wrath of the Titans', 2012), (62213, '다크 섀도우', 'Dark Shadows', 2012), (117251, '화이트 하우스 다운', 'White House Down', 2013), (109445, '겨울왕국', 'Frozen', 2013), (135397, '쥬라기 월드', 'Jurassic World', 2015), (177677, '미션 임파서블: 로그네이션', 'Mission: Impossible - Rogue Nation', 2015), (266647, '팬', 'Pan', 2015), (269149, '주토피아', 'Zootopia', 2016), (277834, '모아나', 'Moana', 2016), (311324, '그레이트 월', 'The Great Wall', 2016), (281338, '혹성탈출: 종의 전쟁', 'War for the Planet of the Apes', 2017), (268896, '퍼시픽 림: 업라이징', 'Pacific Rim: Uprising', 2018), (345940, '메가로돈', 'The Meg', 2018), (447404, '명탐정 피카츄', 'Pokémon Detective Pikachu', 2019), (330457, '겨울왕국 2', 'Frozen II', 2019), (509967, '6 언더그라운드', '6 Underground', 2019), (379686, '스페이스 잼: 새로운 시대', 'Space Jam: A New Legacy', 2021), (566525, '샹치와 텐 링즈의 전설', 'Shang-Chi and the Legend of the Ten Rings', 2021), (568124, '엔칸토: 마법의 세계', 'Encanto', 2021), (532639, '피노키오', 'Pinocchio', 2022), (823464, '고질라 X 콩: 뉴 엠파이어', 'Godzilla x Kong: The New Empire', 2024), (280180, '비버리 힐스 캅: 액셀 F', 'Beverly Hills Cop: Axel F', 2024), (402431, '위키드', 'Wicked', 2024), (1241982, '모아나 2', 'Moana 2', 2024), (950387, 'A MINECRAFT MOVIE 마인크래프트 무비', 'A Minecraft Movie', 2025), (1087192, '드래곤 길들이기', 'How to Train Your Dragon', 2025), (1022787, '엘리오', 'Elio', 2025), (967941, '위키드: 포 굿', 'Wicked: For Good', 2025), (1084242, '주토피아 2', 'Zootopia 2', 2025), (493529, '던전 앤 드래곤: 도적들의 명예', 'Dungeons & Dragons: Honor Among Thieves', 2023), (299537, '캡틴 마블', 'Captain Marvel', 2019), (1263256, '해피 길모어 2', 'Happy Gilmore 2', 2025), (1966, '알렉산더', 'Alexander', 2004), (10140, '나니아 연대기: 새벽 출정호의 항해', 'The Chronicles of Narnia: The Voyage of the Dawn Treader', 2010), (87101, '터미네이터 제니시스', 'Terminator Genisys', 2015), (718821, '트위스터스', 'Twisters', 2024), (616747, '헌티드 맨션', 'Haunted Mansion', 2023), (749170, '국가 원수', 'Heads of State', 2025), (993710, '백 인 액션', 'Back in Action', 2025), (398978, '아이리시맨', 'The Irishman', 2019), (1639, '스피드 2', 'Speed 2: Cruise Control', 1997), (7131, '반 헬싱', 'Van Helsing', 2004), (503, '포세이돈', 'Poseidon', 2006), (810, '슈렉 3', 'Shrek the Third', 2007), (2310, '베오울프', 'Beowulf', 2007), (49538, '엑스맨: 퍼스트 클래스', 'X-Men: First Class', 2011), (82992, '분노의 질주: 더 맥시멈', 'Fast & Furious 6', 2013), (124905, '고질라', 'Godzilla', 2014), (131634, '헝거게임: 더 파이널', 'The Hunger Games: Mockingjay - Part 2', 2015), (68735, '워크래프트: 전쟁의 서막', 'Warcraft', 2016), (321612, '미녀와 야수', 'Beauty and the Beast', 2017), (297802, '아쿠아맨', 'Aquaman', 2018), (429617, '스파이더맨: 파 프롬 홈', 'Spider-Man: Far From Home', 2019), (512195, '레드 노티스', 'Red Notice', 2021), (653346, '혹성탈출: 새로운 시대', 'Kingdom of the Planet of the Apes', 2024), (49849, '카우보이 & 에이리언', 'Cowboys & Aliens', 2011), (5255, '폴라 익스프레스', 'The Polar Express', 2004), (10191, '드래곤 길들이기', 'How to Train Your Dragon', 2010), (10192, '슈렉 포에버', 'Shrek Forever After', 2010), (82690, '주먹왕 랄프', 'Wreck-It Ralph', 2012), (177572, '빅 히어로', 'Big Hero 6', 2014), (47933, '인디펜던스 데이: 리써전스', 'Independence Day: Resurgence', 2016), (753342, '나폴레옹', 'Napoleon', 2023), (786892, '퓨리오사: 매드맥스 사가', 'Furiosa: A Mad Max Saga', 2024), (8487, '와일드 와일드 웨스트', 'Wild Wild West', 1999), (20526, '트론: 새로운 시작', 'TRON: Legacy', 2010), (44826, '휴고', 'Hugo', 2011), (58595, '스노우 화이트 앤 더 헌츠맨', 'Snow White and the Huntsman', 2012), (76338, '토르: 다크 월드', 'Thor: The Dark World', 2013), (100402, '캡틴 아메리카: 윈터 솔져', 'Captain America: The Winter Soldier', 2014), (119450, '혹성탈출: 반격의 서막', 'Dawn of the Planet of the Apes', 2014), (118340, '가디언즈 오브 갤럭시', 'Guardians of the Galaxy', 2014), (241259, '거울나라의 앨리스', 'Alice Through the Looking Glass', 2016), (351286, '쥬라기 월드: 폴른 킹덤', 'Jurassic World: Fallen Kingdom', 2018), (399579, '알리타: 배틀 엔젤', 'Alita: Battle Angel', 2019), (329996, '덤보', 'Dumbo', 2019), (373571, '고질라: 킹 오브 몬스터', 'Godzilla: King of the Monsters', 2019), (9804, '워터월드', 'Waterworld', 1995), (652, '트로이', 'Troy', 2004), (2698, '에반 올마이티', 'Evan Almighty', 2007), (15512, '몬스터 vs 에이리언', 'Monsters vs Aliens', 2009), (14160, '업', 'Up', 2009), (14869, '지.아이.조: 전쟁의 서막', 'G.I. Joe: The Rise of Cobra', 2009), (64686, '47 로닌', '47 Ronin', 2013), (105864, '굿 다이노', 'The Good Dinosaur', 2015), (278927, '정글북', 'The Jungle Book', 2016), (297761, '수어사이드 스쿼드', 'Suicide Squad', 2016), (274857, '킹 아서: 제왕의 검', 'King Arthur: Legend of the Sword', 2017), (260514, '카 3: 새로운 도전', 'Cars 3', 2017), (315635, '스파이더맨: 홈커밍', 'Spider-Man: Homecoming', 2017), (333339, '레디 플레이어 원', 'Ready Player One', 2018), (404368, '주먹왕 랄프 2: 인터넷 속으로', 'Ralph Breaks the Internet', 2018), (407436, '모글리: 정글의 전설', 'Mowgli: Legend of the Jungle', 2018), (301528, '토이 스토리 4', 'Toy Story 4', 2019), (448119, '닥터 두리틀', 'Dolittle', 2020), (508947, '메이의 새빨간 비밀', 'Turning Red', 2022), (800158, '더 킬러', 'The Killer', 2023), (1022796, '위시', 'Wish', 2023), (1054867, '원 배틀 애프터 어나더', 'One Battle After Another', 2025), (76757, '주피터 어센딩', 'Jupiter Ascending', 2015), (339964, '발레리안: 천 개 행성의 도시', 'Valerian and the City of a Thousand Planets', 2017), (137113, '엣지 오브 투모로우', 'Edge of Tomorrow', 2014), (246655, '엑스맨: 아포칼립스', 'X-Men: Apocalypse', 2016), (411, '나니아 연대기: 사자, 마녀 그리고 옷장', 'The Chronicles of Narnia: The Lion, the Witch and the Wardrobe', 2005), (2268, '황금나침반', 'The Golden Compass', 2007), (10681, '월•E', 'WALL·E', 2008), (68726, '퍼시픽 림', 'Pacific Rim', 2013), (102651, '말레피센트', 'Maleficent', 2014), (258489, '레전드 오브 타잔', 'The Legend of Tarzan', 2016), (284052, '닥터 스트레인지', 'Doctor Strange', 2016), (259316, '신비한 동물사전', 'Fantastic Beasts and Where to Find Them', 2016), (284053, '토르: 라그나로크', 'Thor: Ragnarok', 2017), (877269, '스트레인지 월드', 'Strange World', 2022), (822119, '캡틴 아메리카: 브레이브 뉴 월드', 'Captain America: Brave New World', 2025), (986056, '썬더볼츠*', 'Thunderbolts*', 2025), (1234821, '쥬라기 월드: 새로운 시작', 'Jurassic World Rebirth', 2025), (420817, '알라딘', 'Aladdin', 2019), (217, '인디아나 존스: 크리스탈 해골의 왕국', 'Indiana Jones and the Kingdom of the Crystal Skull', 2008), (62177, '메리다와 마법의 숲', 'Brave', 2012), (188927, '스타 트렉: 비욘드', 'Star Trek Beyond', 2016), (293167, '콩: 스컬 아일랜드', 'Kong: Skull Island', 2017), (420809, '말레피센트 2', 'Maleficent: Mistress of Evil', 2019), (290859, '터미네이터: 다크 페이트', 'Terminator: Dark Fate', 2019), (436969, '더 수어사이드 스쿼드', 'The Suicide Squad', 2021), (414906, '더 배트맨', 'The Batman', 2022), (54138, '스타 트렉: 다크니스', 'Star Trek Into Darkness', 2013), (168259, '분노의 질주: 더 세븐', 'Furious 7', 2015), (158852, '투모로우랜드', 'Tomorrowland', 2015), (624860, '매트릭스: 리저렉션', 'The Matrix Resurrections', 2021), (693134, '듄: 파트 2', 'Dune: Part Two', 2024), (889737, '조커: 폴리 아 되', 'Joker: Folie à Deux', 2024), (38356, '트랜스포머 3 : 달의 어둠', 'Transformers: Dark of the Moon', 2011), (81005, '잭 더 자이언트 킬러', 'Jack the Giant Slayer', 2013), (667538, '트랜스포머: 비스트의 서막', 'Transformers: Rise of the Beasts', 2023), (296, '터미네이터 3: 라이즈 오브 더 머신', 'Terminator 3: Rise of the Machines', 2003), (558, '스파이더맨 2', 'Spider-Man 2', 2004), (58, '캐리비안의 해적: 망자의 함', "Pirates of the Caribbean: Dead Man's Chest", 2006), (10764, '007 퀀텀 오브 솔러스', 'Quantum of Solace', 2008), (534, '터미네이터 4: 미래전쟁의 시작', 'Terminator Salvation', 2009), (8373, '트랜스포머: 패자의 역습', 'Transformers: Revenge of the Fallen', 2009), (14161, '2012', '2012', 2009), (17979, '크리스마스 캐롤', 'A Christmas Carol', 2009), (12155, '이상한 나라의 앨리스', 'Alice in Wonderland', 2010), (10138, '아이언맨 2', 'Iron Man 2', 2010), (20662, '로빈후드', 'Robin Hood', 2010), (9543, '페르시아의 왕자: 시간의 모래', 'Prince of Persia: The Sands of Time', 2010), (10193, '토이 스토리 3', 'Toy Story 3', 2010), (49013, '카 2', 'Cars 2', 2011), (44912, '그린 랜턴: 반지의 선택', 'Green Lantern', 2011), (68728, '오즈: 그레이트 앤드 파워풀', 'Oz the Great and Powerful', 2013), (68721, '아이언맨 3', 'Iron Man 3', 2013), (72190, '월드워 Z', 'World War Z', 2013), (62211, '몬스터 대학교', 'Monsters University', 2013), (102382, '어메이징 스파이더맨 2', 'The Amazing Spider-Man 2', 2014), (127380, '도리를 찾아서', 'Finding Dory', 2016), (330459, '로그 원: 스타워즈 스토리', 'Rogue One: A Star Wars Story', 2016), (283995, '가디언즈 오브 갤럭시 Vol. 2', 'Guardians of the Galaxy Vol. 2', 2017), (284054, '블랙 팬서', 'Black Panther', 2018), (260513, '인크레더블 2', 'Incredibles 2', 2018), (338952, '신비한 동물들과 그린델왈드의 범죄', 'Fantastic Beasts: The Crimes of Grindelwald', 2018), (320288, '엑스맨: 다크 피닉스', 'Dark Phoenix', 2019), (384018, '분노의 질주: 홉스 & 쇼', 'Fast & Furious Presents: Hobbs & Shaw', 2019), (508439, '온워드: 단 하루의 기적', 'Onward', 2020), (337401, '뮬란', 'Mulan', 2020), (464052, '원더 우먼 1984', 'Wonder Woman 1984', 2020), (399566, '고질라 VS. 콩', 'Godzilla vs. Kong', 2021), (385128, '분노의 질주: 더 얼티메이트', 'F9', 2021), (337404, '크루엘라', 'Cruella', 2021), (508943, '루카', 'Luca', 2021), (497698, '블랙 위도우', 'Black Widow', 2021), (451048, '정글 크루즈', 'Jungle Cruise', 2021), (588228, '내일의 전쟁', 'The Tomorrow War', 2021), (779029, '장진호', '长津湖', 2021), (524434, '이터널스', 'Eternals', 2021), (634649, '스파이더맨: 노 웨이 홈', 'Spider-Man: No Way Home', 2021), (928123, '장진호지수문교', '长津湖之水门桥', 2022), (338953, '신비한 동물들과 덤블도어의 비밀', 'Fantastic Beasts: The Secrets of Dumbledore', 2022), (718789, '버즈 라이트이어', 'Lightyear', 2022), (725201, '그레이 맨', 'The Gray Man', 2022), (436270, '블랙 아담', 'Black Adam', 2022), (640146, '앤트맨과 와스프: 퀀텀매니아', 'Ant-Man and the Wasp: Quantumania', 2023), (976573, '엘리멘탈', 'Elemental', 2023), (466420, '플라워 킬링 문', 'Killers of the Flower Moon', 2023), (848538, '아가일', 'Argylle', 2024), (1022789, '인사이드 아웃 2', 'Inside Out 2', 2024), (533535, '데드풀과 울버린', 'Deadpool & Wolverine', 2024), (762509, '무파사: 라이온 킹', 'Mufasa: The Lion King', 2024), (617126, '판타스틱 4: 새로운 출발', 'The Fantastic 4: First Steps', 2025), (577922, '테넷', 'Tenet', 2020), (572802, '아쿠아맨과 로스트 킹덤', 'Aquaman and the Lost Kingdom', 2023), (254, '킹콩', 'King Kong', 2005), (44833, '배틀쉽', 'Battleship', 2012), (36668, '엑스맨: 최후의 전쟁', 'X-Men: The Last Stand', 2006), (91314, '트랜스포머: 사라진 시대', 'Transformers: Age of Extinction', 2014), (812583, '나이브스 아웃: 웨이크 업 데드 맨', 'Wake Up Dead Man: A Knives Out Mystery', 2025), (1930, '어메이징 스파이더맨', 'The Amazing Spider-Man', 2012), (57201, '론 레인저', 'The Lone Ranger', 2013), (335988, '트랜스포머: 최후의 기사', 'Transformers: The Last Knight', 2017), (24428, '어벤져스', 'The Avengers', 2012), (298618, '플래시', 'The Flash', 2023), (575264, '미션 임파서블: 데드 레코닝 PART ONE', 'Mission: Impossible - Dead Reckoning Part One', 2023), (533533, '트론: 아레스', 'TRON: Ares', 2025), (1452, '수퍼맨 리턴즈', 'Superman Returns', 2006), (2454, '나니아 연대기: 캐스피언 왕자', 'The Chronicles of Narnia: Prince Caspian', 2008), (41154, '맨 인 블랙 3', 'Men in Black 3', 2012), (49521, '맨 오브 스틸', 'Man of Steel', 2013), (1061474, '슈퍼맨', 'Superman', 2025), (166426, '캐리비안의 해적: 죽은 자는 말이 없다', 'Pirates of the Caribbean: Dead Men Tell No Tales', 2017), (99861, '어벤져스: 에이지 오브 울트론', 'Avengers: Age of Ultron', 2015), (206647, '007 스펙터', 'Spectre', 2015), (140607, '스타워즈 에피소드 7: 깨어난 포스', 'Star Wars: The Force Awakens', 2015), (767, '해리 포터와 혼혈왕자', 'Harry Potter and the Half-Blood Prince', 2009), (12444, '해리 포터와 죽음의 성물 1', 'Harry Potter and the Deathly Hallows: Part 1', 2010), (49026, '다크 나이트 라이즈', 'The Dark Knight Rises', 2012), (49051, '호빗: 뜻밖의 여정', 'The Hobbit: An Unexpected Journey', 2012), (57158, '호빗: 스마우그의 폐허', 'The Hobbit: The Desolation of Smaug', 2013), (127585, '엑스맨: 데이즈 오브 퓨처 패스트', 'X-Men: Days of Future Past', 2014), (122917, '호빗: 다섯 군대 전투', 'The Hobbit: The Battle of the Five Armies', 2014), (209112, '배트맨 대 슈퍼맨: 저스티스의 시작', 'Batman v Superman: Dawn of Justice', 2016), (271110, '캡틴 아메리카: 시빌 워', 'Captain America: Civil War', 2016), (337339, '분노의 질주: 더 익스트림', 'The Fate of the Furious', 2017), (348350, '한 솔로: 스타워즈 스토리', 'Solo: A Star Wars Story', 2018), (370172, '007 노 타임 투 다이', 'No Time to Die', 2021), (616037, '토르: 러브 앤 썬더', 'Thor: Love and Thunder', 2022), (505642, '블랙 팬서: 와칸다 포에버', 'Black Panther: Wakanda Forever', 2022), (447365, '가디언즈 오브 갤럭시 Vol. 3', 'Guardians of the Galaxy Vol. 3', 2023), (845781, '레드 원', 'Red One', 2024), (559, '스파이더맨 3', 'Spider-Man 3', 2007), (38757, '라푼젤', 'Tangled', 2010), (420818, '라이온 킹', 'The Lion King', 2019), (49529, '존 카터: 바숨 전쟁의 서막', 'John Carter', 2012), (447273, '백설공주', 'Snow White', 2025), (609681, '더 마블스', 'The Marvels', 2023), (335977, '인디아나 존스: 운명의 다이얼', 'Indiana Jones and the Dial of Destiny', 2023), (453395, '닥터 스트레인지: 대혼돈의 멀티버스', 'Doctor Strange in the Multiverse of Madness', 2022), (447277, '인어공주', 'The Little Mermaid', 2023), (285, '캐리비안의 해적: 세상의 끝에서', "Pirates of the Caribbean: At World's End", 2007), (141052, '저스티스 리그', 'Justice League', 2017), (181808, '스타워즈 에피소드 8: 라스트 제다이', 'Star Wars: The Last Jedi', 2017), (299536, '어벤져스: 인피니티 워', 'Avengers: Infinity War', 2018), (911430, 'F1 더 무비', 'F1', 2025), (558449, '글래디에이터 II', 'Gladiator II', 2024), (777443, '일렉트릭 스테이트', 'The Electric State', 2025), (385687, '분노의 질주: 라이드 오어 다이', 'Fast X', 2023), (83533, '아바타: 불과 재', 'Avatar: Fire and Ash', 2025), (1865, '캐리비안의 해적: 낯선 조류', 'Pirates of the Caribbean: On Stranger Tides', 2011), (575265, '미션 임파서블: 파이널 레코닝', 'Mission: Impossible - The Final Reckoning', 2025), (76600, '아바타: 물의 길', 'Avatar: The Way of Water', 2022), (181812, '스타워즈 에피소드 9: 라이즈 오브 스카이워커', 'Star Wars: The Rise of Skywalker', 2019), (507086, '쥬라기 월드: 도미니언', 'Jurassic World Dominion', 2022)]
_QUIZ_CATALOG_MAP = {row[0]: row for row in _QUIZ_CATALOG}


def _quiz_kst_day(offset_days=0):
    dt = datetime.now(timezone.utc) + timedelta(hours=9, days=offset_days)
    return dt.strftime("%Y-%m-%d")


def _quiz_day_seed(day_str):
    n = 0
    for ch in str(day_str or ""):
        n = (n * 31 + ord(ch)) % 100000
    return n


def _quiz_day_film(day_str):
    idx = _quiz_day_seed(day_str) % len(_QUIZ_CATALOG)
    return _QUIZ_CATALOG[idx]


def _prov_is_cooled(tag):
    with _QUIZ_PROV_LOCK:
        return time.time() < _QUIZ_PROV_COOL.get(tag, 0)


def _prov_mark_ok(tag):
    with _QUIZ_PROV_LOCK:
        _QUIZ_PROV_FAIL[tag] = 0
        _QUIZ_PROV_COOL.pop(tag, None)


def _prov_mark_fail(tag):
    with _QUIZ_PROV_LOCK:
        cnt = _QUIZ_PROV_FAIL.get(tag, 0) + 1
        _QUIZ_PROV_FAIL[tag] = cnt
        if cnt >= 2:
            # 2회 연속 실패/차단 시 15분 쿨다운 — 매번 WAF 대기하는 병목 완전 제거!
            _QUIZ_PROV_COOL[tag] = time.time() + 900


def _ensure_quiz_db():
    global _QUIZ_DB_READY
    if _QUIZ_DB_READY:
        return True
    if not os.environ.get("DATABASE_URL"):
        return False
    with _QUIZ_DB_LOCK:
        if _QUIZ_DB_READY:
            return True
        try:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS quiz_stills_cache (
                          tmdb_id    INTEGER PRIMARY KEY,
                          source     TEXT NOT NULL,
                          stills     JSONB NOT NULL,
                          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                        )
                        """
                    )
                conn.commit()
            _QUIZ_DB_READY = True
            return True
        except Exception:
            return False


def _quiz_db_get_many(tids):
    if not tids or not _ensure_quiz_db():
        return {}
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT tmdb_id, source, stills FROM quiz_stills_cache WHERE tmdb_id = ANY(%s)",
                    (list(tids),),
                )
                rows = cur.fetchall()
        out = {}
        for tid, src, st in rows:
            if isinstance(st, str):
                try:
                    st = json.loads(st)
                except Exception:
                    continue
            if isinstance(st, list) and len(st) >= 5:
                meta = _QUIZ_CATALOG_MAP.get(int(tid))
                out[int(tid)] = {
                    "ok": True,
                    "tmdb_id": int(tid),
                    "ko": meta[1] if meta else "",
                    "en": meta[2] if meta else "",
                    "year": meta[3] if meta else 0,
                    "source": str(src or "imdb"),
                    "verified": True,
                    "stills": st,
                }
        return out
    except Exception:
        return {}


def _quiz_db_get_any_ready(exclude_ids=None):
    """DB에 이미 검증 저장된 퀴즈 작품 1편을 0.03초 만에 꺼냅니다 (IMDb/Film-Grab 우선)."""
    if not _ensure_quiz_db():
        return None
    ex_list = [int(x) for x in (exclude_ids or []) if int(x) > 0]
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                if ex_list:
                    cur.execute(
                        "SELECT tmdb_id, source, stills FROM quiz_stills_cache "
                        "WHERE NOT (tmdb_id = ANY(%s)) "
                        "ORDER BY (CASE WHEN source IN ('imdb','filmgrab') THEN 0 ELSE 1 END), random() LIMIT 1",
                        (ex_list,),
                    )
                else:
                    cur.execute(
                        "SELECT tmdb_id, source, stills FROM quiz_stills_cache "
                        "ORDER BY (CASE WHEN source IN ('imdb','filmgrab') THEN 0 ELSE 1 END), random() LIMIT 1"
                    )
                row = cur.fetchone()
        if not row:
            return None
        tid, src, st = row
        if isinstance(st, str):
            st = json.loads(st)
        if not isinstance(st, list) or len(st) < 5:
            return None
        meta = _QUIZ_CATALOG_MAP.get(int(tid))
        return {
            "ok": True,
            "tmdb_id": int(tid),
            "ko": meta[1] if meta else "",
            "en": meta[2] if meta else "",
            "year": meta[3] if meta else 0,
            "source": str(src),
            "verified": True,
            "stills": st,
        }
    except Exception:
        return None


def _quiz_db_set_async(tmdb_id, source, stills):
    if not stills or len(stills) < 5 or not _ensure_quiz_db():
        return

    def _save():
        try:
            raw = json.dumps(stills, ensure_ascii=False)
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO quiz_stills_cache (tmdb_id, source, stills, updated_at)
                        VALUES (%s, %s, %s::jsonb, now())
                        ON CONFLICT (tmdb_id) DO UPDATE
                        SET source = EXCLUDED.source,
                            stills = EXCLUDED.stills,
                            updated_at = now()
                        """,
                        (int(tmdb_id), str(source), raw),
                    )
                conn.commit()
        except Exception:
            pass

    threading.Thread(target=_save, daemon=True).start()


def _prewarm_proxied_urls_bg(proxied_urls):
    """DB 히트 시 프록시 이미지들을 백그라운드 RAM 캐시에 미리 채워 1~5번 전환을 즉시 응답합니다."""
    from urllib.parse import parse_qs as _pqs, urlparse as _up
    quiz_raw = []
    tmdb_subs = []
    for pu in (proxied_urls or [])[:6]:
        if not isinstance(pu, str):
            continue
        if pu.startswith("/api/watch/quiz-img?"):
            qs = _pqs(_up(pu).query)
            u = (qs.get("u") or [""])[0]
            if u:
                quiz_raw.append(u)
        elif pu.startswith("/api/watch/tmdb-img/"):
            tmdb_subs.append(pu[len("/api/watch/tmdb-img/"):])
    if not quiz_raw and not tmdb_subs:
        return

    def _job():
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
            for u in quiz_raw:
                ex.submit(_fetch_and_cache_quiz_img, u, 2.5)
            for s in tmdb_subs:
                ex.submit(_fetch_and_cache_tmdb_still, s)

    threading.Thread(target=_job, daemon=True).start()


def _probe_image_dims(data):
    """순수 파이썬으로 JPEG · PNG · WebP 바이너리 헤더에서 (width, height)를 초고속 판독합니다."""
    if not data or len(data) < 32:
        return 0, 0
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP" and len(data) >= 30:
        chunk = data[12:16]
        if chunk == b"VP8X":
            return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
        if chunk == b"VP8 " and len(data) >= 30:
            return int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF
        if chunk == b"VP8L" and len(data) >= 25:
            bits = int.from_bytes(data[21:25], "little")
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if data[:2] == b"\xff\xd8":
        i, n = 2, len(data)
        while i + 9 < n:
            if data[i] != 0xFF:
                i += 1
                continue
            while i < n and data[i] == 0xFF:
                i += 1
            if i >= n:
                break
            marker = data[i]
            i += 1
            if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                continue
            if i + 2 > n:
                break
            seg_len = int.from_bytes(data[i : i + 2], "big")
            if seg_len < 2 or i + seg_len > n:
                break
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                if i + 7 <= n:
                    return int.from_bytes(data[i + 5 : i + 7], "big"), int.from_bytes(data[i + 3 : i + 5], "big")
                break
            i += seg_len
    return 0, 0


_QUIZ_IMG_INFLIGHT = {}
_QUIZ_IMG_INFLIGHT_LOCK = threading.Lock()


def _still_canonical_key(url):
    """동일 이미지의 해상도/프록시 변형 URL을 하나의 고유 자산 키로 정규화해 중복 차단."""
    from urllib.parse import parse_qs as _pqs, urlparse as _up
    s = str(url or "").strip()
    if not s:
        return ""
    if s.startswith("/api/watch/quiz-img?"):
        qs = _pqs(_up(s).query)
        s = (qs.get("u") or [s])[0]
    elif s.startswith("/api/watch/tmdb-img/"):
        s = "https://image.tmdb.org/t/p/" + s[len("/api/watch/tmdb-img/"):]
    m_tm = re.search(r"image\.tmdb\.org/t/p/[^/]+(/[^?#]+)", s)
    if m_tm:
        return "tmdb:" + m_tm.group(1).lower()
    if "media-amazon.com/images/" in s:
        base = re.sub(r"\._V1_.*$", "", s.split("?", 1)[0], flags=re.I)
        return "imdb:" + base.rsplit("/", 1)[-1].lower()
    return "url:" + s.split("?", 1)[0].lower()


def _fast_still_urls(urls, hd=False):
    """TMDB 엣지 CDN 직통 변환 + 블라인드 테이스팅 고해상도(TMDB w1280 · IMDb UX1400) 승격 + URL 중복 제거."""
    from urllib.parse import parse_qs as _pqs, urlparse as _up, quote as _uq
    out = []
    seen = set()
    for u in (urls or []):
        if not isinstance(u, str) or not u:
            continue
        ck = _still_canonical_key(u)
        if ck and ck in seen:
            continue
        if ck:
            seen.add(ck)
        nu = u
        if nu.startswith("/api/watch/tmdb-img/"):
            sub = nu[len("/api/watch/tmdb-img/"):]
            if hd:
                sub = re.sub(r"^w(?:300|500|780)/", "w1280/", sub)
            nu = "https://image.tmdb.org/t/p/" + sub
        elif hd and "image.tmdb.org/t/p/" in nu:
            nu = re.sub(r"/t/p/w(?:300|500|780)/", "/t/p/w1280/", nu)
        elif hd and nu.startswith("/api/watch/quiz-img?"):
            qs = _pqs(_up(nu).query)
            raw_u = (qs.get("u") or [""])[0]
            if raw_u and "media-amazon.com/images/" in raw_u:
                hi_u = re.sub(r"\._V1_.*?\.(jpg|jpeg|png|webp)$", "._V1_QL85_UX1400_.jpg", raw_u, flags=re.I)
                nu = f"/api/watch/quiz-img?u={_uq(hi_u, safe='')}"
        out.append(nu)
    return out


def _fetch_and_cache_quiz_img(url, timeout=2.2):
    u = str(url or "").strip()
    if not u.startswith("https://") or len(u) > 600:
        return None
    from urllib.parse import urlparse as _uparse
    host = (_uparse(u).hostname or "").lower()
    if host not in _QUIZ_IMG_ALLOWED_HOSTS:
        return None
    now = _now()
    with _MEDIA_CACHE_LOCK:
        hit = _QUIZ_IMG_CACHE.get(u)
    if hit and now - hit[0] < _POSTER_TTL:
        return hit[1], hit[2]
    wait_ev = None
    with _QUIZ_IMG_INFLIGHT_LOCK:
        existing = _QUIZ_IMG_INFLIGHT.get(u)
        if existing is not None:
            wait_ev = existing
        else:
            my_ev = threading.Event()
            _QUIZ_IMG_INFLIGHT[u] = my_ev
    if wait_ev is not None:
        wait_ev.wait(timeout=min(3.5, timeout + 0.5))
        with _MEDIA_CACHE_LOCK:
            hit2 = _QUIZ_IMG_CACHE.get(u)
        return (hit2[1], hit2[2]) if hit2 else None
    try:
        headers = {"User-Agent": _YT_UA, "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"}
        if "film-grab.com" in host:
            headers["Referer"] = "https://film-grab.com/"
        r = _YT_SESSION.get(u, headers=headers, timeout=timeout)
        ct = (r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if not (r.ok and r.content and ct.startswith("image/")):
            return None
        raw = r.content
        if len(raw) < 4096 or len(raw) > 5_000_000:
            return None
        w, h = _probe_image_dims(raw)
        if w > 0 and h > 0:
            if w < 480 or h < 220 or (w / float(h)) < 1.38:
                return None
        with _MEDIA_CACHE_LOCK:
            if len(_QUIZ_IMG_CACHE) >= 180:
                oldest = min(_QUIZ_IMG_CACHE.items(), key=lambda kv: kv[1][0])[0]
                _QUIZ_IMG_CACHE.pop(oldest, None)
            _QUIZ_IMG_CACHE[u] = (now, raw, ct)
        return raw, ct
    except Exception:
        return None
    finally:
        with _QUIZ_IMG_INFLIGHT_LOCK:
            ev = _QUIZ_IMG_INFLIGHT.pop(u, None)
            if ev:
                ev.set()


def _verify_and_prewarm_quiz_urls(raw_urls, need=5, max_keep=6):
    if not raw_urls or len(raw_urls) < need:
        return []
    sample = raw_urls[:8]
    from urllib.parse import quote as _uquote
    verified = []
    seen_sizes = set()
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(8, len(sample)))
    try:
        futs = {ex.submit(_fetch_and_cache_quiz_img, u, 2.0): u for u in sample}
        try:
            for fut in concurrent.futures.as_completed(futs, timeout=2.2):
                u = futs[fut]
                try:
                    res = fut.result()
                except Exception:
                    continue
                if not res:
                    continue
                sz = len(res[0])
                if sz in seen_sizes:
                    continue
                seen_sizes.add(sz)
                verified.append(f"/api/watch/quiz-img?u={_uquote(u, safe='')}")
                if len(verified) >= max_keep:
                    break
        except concurrent.futures.TimeoutError:
            pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)
    return verified if len(verified) >= need else []


def _normalize_imdb_still_url(url, max_w=1400):
    u = str(url or "").strip()
    if not u.startswith("https://"):
        return ""
    if "media-amazon.com/images/" in u:
        u = re.sub(r"\._V1_.*?\.(jpg|jpeg|png|webp)$", f"._V1_QL85_UX{max_w}_.jpg", u, flags=re.I)
        if "._V1_" not in u and u.lower().endswith((".jpg", ".jpeg", ".png")):
            base, ext = u.rsplit(".", 1)
            u = f"{base}._V1_QL85_UX{max_w}_.{ext}"
    return u


def _filter_imdb_still_nodes(nodes, max_out=8):
    out = []
    seen = set()
    for nd in nodes:
        if not isinstance(nd, dict):
            continue
        itype = str(nd.get("type") or nd.get("imageType") or "").strip().lower()
        if itype != "still_frame":
            continue
        url = str(nd.get("url") or "").strip()
        if not url.startswith("https://"):
            continue
        w = int(nd.get("width") or 0)
        h = int(nd.get("height") or 0)
        if w > 0 and h > 0:
            ar = w / float(h)
            if w < 600 or h < 280 or ar < 1.42 or ar > 2.75:
                continue
        cap_obj = nd.get("caption")
        cap = (cap_obj.get("plainText") if isinstance(cap_obj, dict) else str(cap_obj or "")).strip()
        if cap and _QUIZ_BAD_CAPTION_RE.search(cap):
            continue
        norm_u = _normalize_imdb_still_url(url, 1400)
        if not norm_u or norm_u in seen:
            continue
        seen.add(norm_u)
        out.append(norm_u)

    if len(out) <= max_out:
        return out
    start = 1 if len(out) >= max_out + 4 else 0
    sliced = out[start:]
    step = len(sliced) / float(max_out)
    return [sliced[int(i * step)] for i in range(max_out)]


def _fetch_imdb_stills_graphql(imdb_id):
    if not imdb_id or not re.match(r"^tt\d+$", imdb_id) or _prov_is_cooled("imdb_gql"):
        return []
    headers = {
        "User-Agent": _YT_UA,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Origin": "https://www.imdb.com",
        "Referer": f"https://www.imdb.com/title/{imdb_id}/mediaindex/",
    }
    payload = {
        "query": (
            "query($id: ID!) { title(id: $id) { "
            "images(first: 64) { "
            "edges { node { url width height type caption { plainText } } } } } }"
        ),
        "variables": {"id": imdb_id},
    }
    try:
        r = _YT_SESSION.post("https://caching.graphql.imdb.com/", json=payload, headers=headers, timeout=1.6)
        if r.ok:
            body = r.json() or {}
            edges = (((body.get("data") or {}).get("title") or {}).get("images") or {}).get("edges") or []
            nodes = [e.get("node") for e in edges if isinstance(e, dict) and e.get("node")]
            stills = _filter_imdb_still_nodes(nodes, 8)
            if len(stills) >= 5:
                _prov_mark_ok("imdb_gql")
                return stills
        elif r.status_code in (202, 403, 429):
            _prov_mark_fail("imdb_gql")
    except Exception:
        _prov_mark_fail("imdb_gql")
    return []


def _fetch_imdb_stills_html(imdb_id):
    if not imdb_id or not re.match(r"^tt\d+$", imdb_id) or _prov_is_cooled("imdb_htm"):
        return []
    headers = {
        "User-Agent": _YT_UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }
    try:
        r = _YT_SESSION.get(
            f"https://www.imdb.com/title/{imdb_id}/mediaindex/?contentTypes=still_frame",
            headers=headers,
            timeout=1.8,
        )
        if r.status_code in (202, 403, 429) or (r.ok and "__NEXT_DATA__" not in r.text):
            _prov_mark_fail("imdb_htm")
            return []
        if not r.ok:
            return []
        m = re.search(r'<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)</script>', r.text)
        if not m:
            return []
        data = json.loads(m.group(1))
        nodes = []

        def _walk(obj):
            if isinstance(obj, dict):
                if obj.get("type") == "still_frame" and obj.get("url"):
                    nodes.append(obj)
                else:
                    for v in obj.values():
                        _walk(v)
            elif isinstance(obj, list):
                for it in obj:
                    _walk(it)

        _walk(data)
        stills = _filter_imdb_still_nodes(nodes, 8)
        if len(stills) >= 5:
            _prov_mark_ok("imdb_htm")
        return stills
    except Exception:
        _prov_mark_fail("imdb_htm")
        return []


def _fetch_filmgrab_stills(en_title, year=""):
    title_clean = str(en_title or "").strip()
    if not title_clean or len(title_clean) < 2 or _prov_is_cooled("filmgrab"):
        return []
    norm = lambda s: re.sub(r"[^a-z0-9]+", "", str(s or "").lower())
    want = norm(title_clean)
    if not want:
        return []
    try:
        r = _YT_SESSION.get(
            "https://film-grab.com/wp-json/wp/v2/posts",
            params={"search": title_clean, "per_page": 6},
            headers={"User-Agent": _YT_UA, "Accept": "application/json"},
            timeout=1.8,
        )
        if r.status_code in (403, 429, 503):
            _prov_mark_fail("filmgrab")
            return []
        if not r.ok:
            return []
        posts = r.json()
        if not isinstance(posts, list):
            return []
        best_post = None
        for p in posts:
            pt = _html.unescape(str(((p.get("title") or {}).get("rendered")) or ""))
            pn = norm(pt)
            if not pn:
                continue
            if pn == want or (want in pn and abs(len(pn) - len(want)) <= 6):
                content_txt = str(((p.get("content") or {}).get("rendered")) or "")
                if year and str(year) in content_txt:
                    best_post = p
                    break
                if best_post is None:
                    best_post = p
        if not best_post:
            return []
        html_body = str(((best_post.get("content") or {}).get("rendered")) or "")
        href_urls = re.findall(
            r'href=["\'](https://(?:www\.)?film-grab\.com/wp-content/uploads/[^"\'\s<>)]+\.(?:jpg|jpeg|png|webp))["\']',
            html_body,
            flags=re.I,
        )
        raw_urls = href_urls if len(href_urls) >= 5 else re.findall(
            r'https://(?:www\.)?film-grab\.com/wp-content/uploads/[^"\'\s<>)]+\.(?:jpg|jpeg|png|webp)',
            html_body,
            flags=re.I,
        )
        frames = []
        seen = set()
        for u in raw_urls:
            if re.search(r"-\d{2,3}x\d{2,3}\.", u):
                continue
            if u not in seen:
                seen.add(u)
                frames.append(u)
        if len(frames) < 5:
            return []
        _prov_mark_ok("filmgrab")
        trim = 3 if len(frames) >= 18 else (1 if len(frames) >= 9 else 0)
        core = frames[trim : len(frames) - trim] if trim else frames
        if len(core) <= 8:
            return core
        step = len(core) / 8.0
        return [core[int(i * step)] for i in range(8)]
    except Exception:
        _prov_mark_fail("filmgrab")
        return []


def _fetch_and_cache_tmdb_still(sub):
    now = _now()
    with _MEDIA_CACHE_LOCK:
        hit = _TMDB_IMG_CACHE.get(sub)
    if hit and now - hit[0] < _POSTER_TTL:
        return True
    try:
        r = _YT_SESSION.get(
            f"https://image.tmdb.org/t/p/{sub}",
            headers={"User-Agent": _YT_UA},
            timeout=2.2,
        )
        ct = (r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if not (r.ok and r.content and ct.startswith("image/") and len(r.content) >= 4096):
            return False
        w, h = _probe_image_dims(r.content)
        if w > 0 and h > 0 and (w / float(h)) < 1.45:
            return False
        with _MEDIA_CACHE_LOCK:
            if len(_TMDB_IMG_CACHE) >= 260:
                oldest = min(_TMDB_IMG_CACHE.items(), key=lambda kv: kv[1][0])[0]
                _TMDB_IMG_CACHE.pop(oldest, None)
            _TMDB_IMG_CACHE[sub] = (now, r.content, ct)
        return True
    except Exception:
        return False


def _fetch_tmdb_strict_scene_stills(tmdb_id, key, exclude_backdrop="", hd=False, fast_direct=True):
    """TMDB 상단 45%(공식 가로 포스터·키아트 구간)와 유투표 키아트를 제외하고,
    하단 vote_count==0 순수 본편 캡처 프레임만 JSON 해상도·비율 검증으로 ~0.25초 내 고속 반환합니다."""
    if not key:
        return []
    headers = {"User-Agent": _YT_UA}
    params = {"include_image_language": "null"}
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        params["api_key"] = key
    try:
        r = _YT_SESSION.get(
            f"https://api.themoviedb.org/3/movie/{tmdb_id}/images",
            params=params,
            headers=headers,
            timeout=1.9,
        )
        if not r.ok:
            return []
        bds = (r.json() or {}).get("backdrops") or []
    except Exception:
        return []

    clean = []
    seen = set()
    for b in bds:
        fp = str((b or {}).get("file_path") or "").strip()
        if not fp or fp in seen or b.get("iso_639_1"):
            continue
        if exclude_backdrop and fp == exclude_backdrop:
            continue
        w = int(b.get("width") or 0)
        h = int(b.get("height") or 0)
        ar = float(b.get("aspect_ratio") or ((w / float(h)) if (w and h) else 1.778))
        if w < 1000 or ar < 1.50 or ar > 2.65:
            continue
        seen.add(fp)
        clean.append((int(b.get("vote_count") or 0), fp, w))

    min_need = 3 if hd else 5
    # 상단 55% 포스터·키아트·프로모션 배너 구간 + 유투표 키아트 전면 배제 (vote_count == 0 본편 캡처만 허용!)
    if len(clean) < max(9, min_need + 4):
        return []
    skip = max(5, int(len(clean) * 0.55))
    tail = clean[skip:]
    zero_votes = [x for x in tail if x[0] == 0]
    if len(zero_votes) < min_need:
        return []
    pool = list(reversed(zero_votes))
    if len(pool) > 10:
        step = len(pool) / 10.0
        pool = [pool[int(i * step)] for i in range(10)]

    sz = "w1280"
    if fast_direct:
        return [f"https://image.tmdb.org/t/p/{sz}{x[1]}" for x in pool[:10]]

    subs = [f"{sz}{x[1]}" for x in pool]
    ok_subs = []
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, len(subs)))
    try:
        futs = {ex.submit(_fetch_and_cache_tmdb_still, s): s for s in subs}
        try:
            for fut in concurrent.futures.as_completed(futs, timeout=2.0):
                s = futs[fut]
                try:
                    if fut.result():
                        ok_subs.append(f"https://image.tmdb.org/t/p/{s}")
                        if len(ok_subs) >= 6:
                            break
                except Exception:
                    pass
        except concurrent.futures.TimeoutError:
            pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)
    return ok_subs if len(ok_subs) >= min_need else []


def _resolve_quiz_stills_for_movie(tmdb_id, exclude_backdrop=""):
    """L1 RAM → L2 PostgreSQL → 비차단 병렬(IMDb · Film-Grab 우선 + TMDB 순수프레임 동시 대기)로 ~1.5초 내 완료."""
    now = _now()
    with _MEDIA_CACHE_LOCK:
        hit = _QUIZ_STILLS_CACHE.get(tmdb_id)
    if hit and now - hit[0] < _POSTER_TTL:
        return hit[1]

    db_hits = _quiz_db_get_many([tmdb_id])
    if tmdb_id in db_hits:
        res = db_hits[tmdb_id]
        with _MEDIA_CACHE_LOCK:
            _QUIZ_STILLS_CACHE[tmdb_id] = (now, res)
        _prewarm_proxied_urls_bg(res.get("stills"))
        return res

    meta = _QUIZ_CATALOG_MAP.get(int(tmdb_id))
    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    imdb_id = ""
    en_title = meta[2] if meta else ""
    year = str(meta[3]) if meta else ""
    ko_title = meta[1] if meta else ""

    if key:
        headers = {"User-Agent": _YT_UA}
        params = {"language": "en-US"}
        if len(key) > 80 or key.startswith("eyJ"):
            headers["Authorization"] = "Bearer " + key
        else:
            params["api_key"] = key
        try:
            r = _YT_SESSION.get(f"https://api.themoviedb.org/3/movie/{tmdb_id}", params=params, headers=headers, timeout=1.6)
            if r.ok:
                d = r.json() or {}
                imdb_id = str(d.get("imdb_id") or "").strip()
                if not en_title:
                    en_title = str(d.get("title") or d.get("original_title") or "").strip()
                if not year:
                    year = str(d.get("release_date") or "")[:4]
                if not exclude_backdrop:
                    exclude_backdrop = str(d.get("backdrop_path") or "").strip()
        except Exception:
            pass

    def _run_source(tag):
        if tag == "tmdb_strict":
            return tag, _fetch_tmdb_strict_scene_stills(tmdb_id, key, exclude_backdrop)
        raw = []
        if tag == "imdb_gql":
            raw = _fetch_imdb_stills_graphql(imdb_id)
        elif tag == "imdb_htm":
            raw = _fetch_imdb_stills_html(imdb_id)
        elif tag == "filmgrab":
            raw = _fetch_filmgrab_stills(en_title, year)
        if len(raw) < 5:
            return tag, []
        return tag, _verify_and_prewarm_quiz_urls(raw, need=5, max_keep=6)

    # 쿨다운되지 않은 외부 스틸 소스 + TMDB 순수 프레임 스탠바이를 동시에 병렬 실행!
    tasks = []
    if imdb_id and not _prov_is_cooled("imdb_gql"):
        tasks.append("imdb_gql")
    if imdb_id and not _prov_is_cooled("imdb_htm"):
        tasks.append("imdb_htm")
    if en_title and not _prov_is_cooled("filmgrab"):
        tasks.append("filmgrab")
    tasks.append("tmdb_strict")

    source = "none"
    proxied = []
    tmdb_standby = []

    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, max(1, len(tasks))))
    try:
        futs = [ex.submit(_run_source, tg) for tg in tasks]
        try:
            for fut in concurrent.futures.as_completed(futs, timeout=2.8):
                try:
                    tg, ok_urls = fut.result()
                except Exception:
                    continue
                if len(ok_urls) < 5:
                    continue
                if tg in ("imdb_gql", "imdb_htm", "filmgrab"):
                    source = "filmgrab" if tg == "filmgrab" else "imdb"
                    proxied = ok_urls
                    break
                elif tg == "tmdb_strict":
                    tmdb_standby = ok_urls
                    # 외부 소스가 모두 쿨다운 중이면 tmdb_strict가 나오는 즉시 0.6초 만에 반환!
                    if len(tasks) == 1:
                        source = "tmdb_strict"
                        proxied = ok_urls
                        break
        except concurrent.futures.TimeoutError:
            pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    if len(proxied) < 5 and len(tmdb_standby) >= 5:
        source = "tmdb_strict"
        proxied = tmdb_standby

    has_stills = len(proxied) >= 5
    payload = {
        "ok": has_stills,
        "tmdb_id": int(tmdb_id),
        "ko": ko_title,
        "en": en_title,
        "year": int(year) if str(year).isdigit() else 0,
        "source": source,
        "verified": has_stills,
        "stills": proxied,
    }
    ttl_ts = now if has_stills else (now - _POSTER_TTL + 600)
    with _MEDIA_CACHE_LOCK:
        if len(_QUIZ_STILLS_CACHE) >= 500:
            oldest = min(_QUIZ_STILLS_CACHE.items(), key=lambda kv: kv[1][0])[0]
            _QUIZ_STILLS_CACHE.pop(oldest, None)
        _QUIZ_STILLS_CACHE[int(tmdb_id)] = (ttl_ts, payload)
    if has_stills:
        _quiz_db_set_async(int(tmdb_id), source, proxied)
    return payload


_QUIZ_PREWARM_RUNNING = False
_QUIZ_PREWARM_LOCK = threading.Lock()


def _quiz_db_cached_ids():
    """PostgreSQL quiz_stills_cache 에 이미 저장된 tmdb_id 집합을 빠르게 가져옵니다."""
    if not _ensure_quiz_db():
        return set()
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT tmdb_id FROM quiz_stills_cache")
                return {int(r[0]) for r in cur.fetchall() if r and r[0]}
    except Exception:
        return set()


def _quiz_db_hydrate_ram_sample(limit=60):
    """기동 직후 DB에 이미 검증 저장된 스틸컷 최대 60편을 RAM에 한 번에 올려 즉시 응답합니다."""
    if not _ensure_quiz_db():
        return 0
    try:
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT tmdb_id, source, stills FROM quiz_stills_cache ORDER BY random() LIMIT %s",
                    (int(limit),),
                )
                rows = cur.fetchall()
        now = _now()
        loaded = 0
        with _MEDIA_CACHE_LOCK:
            for tid, src, st in rows:
                if isinstance(st, str):
                    try:
                        st = json.loads(st)
                    except Exception:
                        continue
                if isinstance(st, list) and len(st) >= 5:
                    meta = _QUIZ_CATALOG_MAP.get(int(tid))
                    _QUIZ_STILLS_CACHE[int(tid)] = (now, {
                        "ok": True,
                        "tmdb_id": int(tid),
                        "ko": meta[1] if meta else "",
                        "en": meta[2] if meta else "",
                        "year": meta[3] if meta else 0,
                        "source": str(src or "imdb"),
                        "verified": True,
                        "stills": st,
                    })
                    loaded += 1
        return loaded
    except Exception:
        return 0


def _prewarm_more_quiz_bg(exclude_set=None, count=3):
    """백그라운드에서 아직 미캐싱된 641편 문제은행 작품을 무작위로 골라 DB + RAM에 꾸준히 채워둡니다."""
    global _QUIZ_PREWARM_RUNNING
    with _QUIZ_PREWARM_LOCK:
        if _QUIZ_PREWARM_RUNNING:
            return
        _QUIZ_PREWARM_RUNNING = True
    ex_copy = set(exclude_set or ())

    def _job():
        global _QUIZ_PREWARM_RUNNING
        try:
            db_have = _quiz_db_cached_ids()
            with _MEDIA_CACHE_LOCK:
                ram_have = set(_QUIZ_STILLS_CACHE.keys())
            skip = db_have | ram_have | ex_copy
            todo = [r[0] for r in _QUIZ_CATALOG if r[0] not in skip]
            if not todo:
                return
            rng = secrets.SystemRandom()
            rng.shuffle(todo)
            done = 0
            for tid in todo[: count * 3]:
                try:
                    res = _resolve_quiz_stills_for_movie(tid)
                    if res and len(res.get("stills") or []) >= 5:
                        done += 1
                except Exception:
                    pass
                if done >= count:
                    break
                time.sleep(0.3)
        finally:
            with _QUIZ_PREWARM_LOCK:
                _QUIZ_PREWARM_RUNNING = False

    threading.Thread(target=_job, daemon=True).start()



# ── 블라인드 테이스팅 전용 예술 · 작가주의 · 슬로우 시네마 · 모더니즘 카탈로그 (112편 · v344) ──
_TASTING_ARTHOUSE_CATALOG = [
    # 슬로우 시네마 · 모더니즘 · 유럽 거장
    (1398, "스토커", "Stalker", 1979),
    (1396, "거울", "Mirror", 1975),
    (593, "솔라리스", "Solaris", 1972),
    (895, "안드레이 루블료프", "Andrei Rublev", 1966),
    (1394, "노스탤지아", "Nostalghia", 1983),
    (11829, "희생", "The Sacrifice", 1986),
    (21873, "사탄탱고", "Sátántangó", 1994),
    (44106, "토리노의 말", "The Turin Horse", 2011),
    (44943, "베크마이스터 하모니즈", "Werckmeister Harmonies", 2000),
    (43967, "엉클 분미", "Uncle Boonmee Who Can Recall His Past Lives", 2010),
    (44112, "열대병", "Tropical Malady", 2004),
    (542178, "메모리아", "Memoria", 2021),
    (490132, "콜드 워", "Cold War", 2018),
    (223702, "이다", "Ida", 2013),
    (797, "페르소나", "Persona", 1966),
    (490, "제7의 봉인", "The Seventh Seal", 1957),
    (614, "산딸기", "Wild Strawberries", 1957),
    (5961, "화니와 알렉산더", "Fanny and Alexander", 1982),
    (10242, "정사", "L'Avventura", 1960),
    (19426, "밤", "La Notte", 1961),
    (27346, "일식", "L'Eclisse", 1962),
    (1059, "욕망", "Blow-Up", 1966),
    (11312, "붉은 사막", "Red Desert", 1964),
    (422, "8과 1/2", "8½", 1963),
    (439, "달콤한 인생", "La Dolce Vita", 1960),
    (108, "세 가지 색: 블루", "Three Colors: Blue", 1993),
    (110, "세 가지 색: 레드", "Three Colors: Red", 1994),
    (4232, "베로니카의 이중생활", "The Double Life of Véronique", 1991),
    (1288, "소매치기", "Pickpocket", 1959),
    (10234, "당나귀 발타자르", "Au Hasard Balthazar", 1966),
    (269, "네 멋대로 해라", "Breathless", 1960),
    (3604, "경멸", "Contempt", 1963),
    (147, "400번의 구타", "The 400 Blows", 1959),
    (531428, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 2019),
    (721625, "쁘띠 마망", "Petite Maman", 2021),
    (838, "클레오 from 5 to 7", "Cléo from 5 to 7", 1962),
    (43074, "녹색 광선", "The Green Ray", 1986),
    (773, "파리, 텍사스", "Paris, Texas", 1984),
    (144, "베를린 천사의 시", "Wings of Desire", 1987),
    (976893, "퍼펙트 데이즈", "Perfect Days", 2023),
    (864, "아무르", "Amour", 2012),
    (32631, "하얀 리본", "The White Ribbon", 2009),
    (499, "피아니스트", "The Piano Teacher", 2001),
    (284293, "윈터 슬립", "Winter Sleep", 2014),
    (86000, "원스 어폰 어 타임 인 아나톨리아", "Once Upon a Time in Anatolia", 2011),
    (11021, "잔 다르크의 수난", "The Passion of Joan of Arc", 1928),
    (35691, "오데트", "Ordet", 1955),
    (10331, "잔느 딜망", "Jeanne Dielman", 1975),
    (10997, "사랑의 예감", "The Man Without a Past", 2002),
    (986280, "사랑은 낙엽을 타고", "Fallen Leaves", 2023),
    (660120, "사랑할 땐 누구나 최악이 된다", "The Worst Person in the World", 2021),
    (335777, "더 랍스터", "The Lobster", 2015),
    (915935, "추락의 해부", "Anatomy of a Fall", 2023),
    (467244, "존 오브 인터레스트", "The Zone of Interest", 2023),
    # 한국 작가주의 · 모더니즘 · 독립
    (705996, "헤어질 결심", "Decision to Leave", 2022),
    (290098, "아가씨", "The Handmaiden", 2016),
    (670, "올드보이", "Oldboy", 2003),
    (491584, "버닝", "Burning", 2018),
    (39344, "시", "Poetry", 2010),
    (25461, "밀양", "Secret Sunshine", 2007),
    (28874, "오아시스", "Oasis", 2002),
    (26758, "박하사탕", "Peppermint Candy", 1999),
    (11423, "살인의 추억", "Memories of Murder", 2003),
    (30018, "마더", "Mother", 2009),
    (496243, "기생충", "Parasite", 2019),
    (360814, "지금은맞고그때는틀리다", "Right Now, Wrong Then", 2015),
    (441578, "밤의 해변에서 혼자", "On the Beach at Night Alone", 2017),
    (656663, "도망친 여자", "The Woman Who Ran", 2020),
    (13855, "추격자", "The Chaser", 2008),
    (293670, "곡성", "The Wailing", 2016),
    (113, "봄 여름 가을 겨울 그리고 봄", "Spring, Summer, Fall, Winter... and Spring", 2003),
    (615469, "벌새", "House of Hummingbird", 2018),
    (666277, "패스트 라이브즈", "Past Lives", 2023),
    (524047, "윤희에게", "Moonlit Winter", 2019),
    # 동아시아 (홍콩 · 대만 · 일본 · 중국 · 이란)
    (843, "화양연화", "In the Mood for Love", 2000),
    (11104, "중경삼림", "Chungking Express", 1994),
    (11220, "타락천사", "Fallen Angels", 1995),
    (18429, "해피 투게더", "Happy Together", 1997),
    (18339, "아비정전", "Days of Being Wild", 1990),
    (25538, "하나 그리고 둘", "Yi Yi", 2000),
    (15804, "고령가 소년 살인사건", "A Brighter Summer Day", 1991),
    (49206, "공포분자", "Terrorizers", 1986),
    (44110, "밀레니엄 맘보", "Millennium Mambo", 2001),
    (51513, "비정성시", "A City of Sadness", 1989),
    (43919, "안녕, 용문객잔", "Goodbye, Dragon Inn", 2003),
    (517839, "지구 최후의 밤", "Long Day's Journey Into Night", 2018),
    (39345, "스틸 라이프", "Still Life", 2006),
    (758009, "드라이브 마이 카", "Drive My Car", 2021),
    (780609, "우연과 상상", "Wheel of Fortune and Fantasy", 2021),
    (1131438, "악은 존재하지 않는다", "Evil Does Not Exist", 2023),
    (18148, "동경 이야기", "Tokyo Story", 1953),
    (19404, "만춘", "Late Spring", 1949),
    (12493, "천국과 지옥", "High and Low", 1963),
    (346, "7인의 사무라이", "Seven Samurai", 1954),
    (11645, "란", "Ran", 1985),
    (14537, "할복", "Harakiri", 1962),
    (505192, "어느 가족", "Shoplifters", 2018),
    (2670, "아무도 모른다", "Nobody Knows", 2004),
    (1050035, "괴물", "Monster", 2023),
    (31059, "클로즈업", "Close-Up", 1990),
    (44113, "체리 향기", "Taste of Cherry", 1997),
    (47274, "내 친구의 집은 어디인가", "Where Is the Friend's House?", 1987),
    (60243, "씨민과 나데르의 별거", "A Separation", 2011),
    # 미국·영국 작가주의 · 초현실 · 누아르
    (1018, "멀홀랜드 드라이브", "Mulholland Drive", 2001),
    (793, "블루 벨벳", "Blue Velvet", 1986),
    (426, "현기증", "Vertigo", 1958),
    (567, "이창", "Rear Window", 1954),
    (539, "싸이코", "Psycho", 1960),
    (3175, "배리 린든", "Barry Lyndon", 1975),
    (7345, "데어 윌 비 블러드", "There Will Be Blood", 2007),
    (400617, "팬텀 스레드", "Phantom Thread", 2017),
    (8967, "트리 오브 라이프", "The Tree of Life", 2011),
    (76, "비포 선라이즈", "Before Sunrise", 1995),
    (153, "사랑도 통역이 되나요?", "Lost in Translation", 2003),
    (290250, "문라이트", "Moonlight", 2016),
    (965150, "애프터썬", "Aftersun", 2022),
    (424694, "퍼스트 카우", "First Cow", 2019),
]
_TASTING_ARTHOUSE_MAP = {row[0]: row for row in _TASTING_ARTHOUSE_CATALOG}
_TASTING_ARTHOUSE_CACHE = {}  # tid -> (ts, rec)
def _put_tasting_arthouse_cache(tid, ts, rec):
    if len(_TASTING_ARTHOUSE_CACHE) >= 240 and tid not in _TASTING_ARTHOUSE_CACHE:
        oldest = sorted(_TASTING_ARTHOUSE_CACHE.items(), key=lambda kv: kv[1][0])[:60]
        for _k, _ in oldest:
            _TASTING_ARTHOUSE_CACHE.pop(_k, None)
    _TASTING_ARTHOUSE_CACHE[tid] = (ts, rec)
_TASTING_PREWARM_RUNNING = False
_TASTING_PREWARM_LOCK = threading.Lock()


def _resolve_tasting_arthouse_stills(tmdb_id):
    """예술영화 블라인드 테이스팅 초고속 HD 무문자 스틸 추출 (~0.25초, JPEG 프록시 다운로드 0회!)."""
    tid = int(tmdb_id or 0)
    if tid <= 0:
        return None
    now = _now()
    with _MEDIA_CACHE_LOCK:
        hit = _TASTING_ARTHOUSE_CACHE.get(tid)
        if hit and now - hit[0] < _POSTER_TTL:
            return hit[1]
        qhit = _QUIZ_STILLS_CACHE.get(tid)
        if qhit and now - qhit[0] < _POSTER_TTL and len(qhit[1].get("stills") or []) >= 3:
            rec = dict(qhit[1])
            rec["stills"] = _fast_still_urls(rec.get("stills"), hd=True)
            if len(rec["stills"]) >= 3:
                _put_tasting_arthouse_cache(tid, now, rec)
                return rec

    meta = _TASTING_ARTHOUSE_MAP.get(tid) or _QUIZ_CATALOG_MAP.get(tid)
    ko_m = meta[1] if meta else ""
    en_m = meta[2] if meta else ""
    yr_m = meta[3] if meta else 0
    glob_res = _resolve_global_movie_stills(tid, ko=ko_m, en=en_m, year=yr_m, min_stills=3, hd=True)
    if glob_res and len(glob_res.get("stills") or []) >= 3:
        with _MEDIA_CACHE_LOCK:
            _put_tasting_arthouse_cache(tid, now, glob_res)
        return glob_res
    return None
    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    st_urls = _fetch_tmdb_strict_scene_stills(tid, key, "", hd=True, fast_direct=True)
    if len(st_urls) < 3:
        # 무문자 백드롭이 부족하면 최소 1장 이상 구제 (고전 흑백/희귀 예술영화 대응)
        headers = {"User-Agent": _YT_UA}
        params = {"include_image_language": "null,en"}
        if len(key) > 80 or key.startswith("eyJ"):
            headers["Authorization"] = "Bearer " + key
        else:
            params["api_key"] = key
        try:
            r = _YT_SESSION.get(f"https://api.themoviedb.org/3/movie/{tid}/images", params=params, headers=headers, timeout=1.8)
            bds = (r.json() or {}).get("backdrops") or [] if r.ok else []
            seen_fp = set()
            alt = []
            for b in bds:
                fp = str((b or {}).get("file_path") or "").strip()
                if not fp or fp in seen_fp:
                    continue
                if b.get("iso_639_1") not in (None, "", "xx"):
                    continue
                w = int(b.get("width") or 0)
                if w < 800:
                    continue
                seen_fp.add(fp)
                alt.append(f"https://image.tmdb.org/t/p/w1280{fp}")
            if len(alt) >= 3:
                skip = min(len(alt) - 3, max(1, int(len(alt) * 0.35))) if len(alt) >= 6 else 0
                tail = list(reversed(alt[skip:]))
                step = len(tail) / 10.0 if len(tail) > 10 else 1.0
                st_urls = [tail[int(i * step)] for i in range(min(10, len(tail)))]
        except Exception:
            pass

    if len(st_urls) < 3:
        return None

    rec = {
        "ok": True,
        "tmdb_id": tid,
        "ko": meta[1] if meta else "",
        "en": meta[2] if meta else "",
        "year": meta[3] if meta else 0,
        "source": "tmdb_arthouse",
        "verified": True,
        "stills": st_urls[:10],
    }
    with _MEDIA_CACHE_LOCK:
        _put_tasting_arthouse_cache(tid, now, rec)
    return rec


def _prewarm_arthouse_tasting_bg(exclude_set=None, count=18):
    global _TASTING_PREWARM_RUNNING
    with _TASTING_PREWARM_LOCK:
        if _TASTING_PREWARM_RUNNING:
            return
        _TASTING_PREWARM_RUNNING = True
    ex_copy = set(exclude_set or ())

    def _job():
        global _TASTING_PREWARM_RUNNING
        try:
            with _MEDIA_CACHE_LOCK:
                have = set(_TASTING_ARTHOUSE_CACHE.keys())
            todo = [r[0] for r in _TASTING_ARTHOUSE_CATALOG if r[0] not in have and r[0] not in ex_copy]
            if not todo:
                return
            rng = secrets.SystemRandom()
            rng.shuffle(todo)
            batch = todo[: min(count + 4, len(todo))]
            ex = concurrent.futures.ThreadPoolExecutor(max_workers=8)
            try:
                futs = [ex.submit(_resolve_tasting_arthouse_stills, tid) for tid in batch]
                for fut in concurrent.futures.as_completed(futs, timeout=8.0):
                    try:
                        fut.result()
                    except Exception:
                        pass
            except concurrent.futures.TimeoutError:
                pass
            finally:
                ex.shutdown(wait=False, cancel_futures=True)
        finally:
            with _TASTING_PREWARM_LOCK:
                _TASTING_PREWARM_RUNNING = False

    threading.Thread(target=_job, daemon=True).start()



# ── 전 세계 모든 영화 무한 탐색 엔진 (Global Open-Universe TMDB Discover · v345) ──
_GLOBAL_TASTING_CACHE = {}   # tid -> (ts, rec) — 3장+ HD 무문자 스틸 보유 (전 세계 모든 영화)
_GLOBAL_QUIZ_CACHE    = {}   # tid -> (ts, rec) — 5장+ 무문자 스틸 보유 (전 세계 모든 영화 퀴즈)
_GLOBAL_REFILL_LOCK   = threading.Lock()
_GLOBAL_REFILL_BUSY   = {"tasting": False, "quiz": False}
_GLOBAL_TOTAL_PAGES   = {}   # slice_idx -> cached total_pages

# 전 세계 시대·언어·장르·정렬 축을 고루 횡단하는 28개 글로벌 탐색 슬라이스
_GLOBAL_UNIVERSE_SLICES = [
    # 1) 전 세계 무제한 오픈 풀 (최대 500페이지 = 10,000편+ 직접 도달)
    {"sort_by": "vote_count.desc", "max_p": 320, "vc_t": 40, "vc_q": 180},
    {"sort_by": "popularity.desc", "max_p": 320, "vc_t": 35, "vc_q": 160},
    {"sort_by": "vote_average.desc", "max_p": 240, "vc_t": 80, "vc_q": 240},
    {"sort_by": "revenue.desc", "max_p": 200, "vc_t": 50, "vc_q": 200},
    {"sort_by": "primary_release_date.desc", "max_p": 180, "vc_t": 40, "vc_q": 150},
    # 2) 시대별 전편 (1920년대 무성·고전 ~ 2026 최신작)
    {"sort_by": "vote_count.desc", "primary_release_date.gte": "1920-01-01", "primary_release_date.lte": "1959-12-31", "max_p": 60, "vc_t": 25, "vc_q": 100},
    {"sort_by": "vote_count.desc", "primary_release_date.gte": "1960-01-01", "primary_release_date.lte": "1979-12-31", "max_p": 100, "vc_t": 30, "vc_q": 120},
    {"sort_by": "vote_count.desc", "primary_release_date.gte": "1980-01-01", "primary_release_date.lte": "1994-12-31", "max_p": 140, "vc_t": 35, "vc_q": 150},
    {"sort_by": "vote_count.desc", "primary_release_date.gte": "1995-01-01", "primary_release_date.lte": "2009-12-31", "max_p": 200, "vc_t": 40, "vc_q": 180},
    {"sort_by": "vote_count.desc", "primary_release_date.gte": "2010-01-01", "primary_release_date.lte": "2019-12-31", "max_p": 220, "vc_t": 40, "vc_q": 180},
    {"sort_by": "vote_count.desc", "primary_release_date.gte": "2020-01-01", "primary_release_date.lte": "2026-12-31", "max_p": 160, "vc_t": 35, "vc_q": 150},
    # 3) 전 세계 언어·지역별 영화 (한국·일본·프랑스·이탈리아·중화권·스페인·유럽·아시아)
    {"sort_by": "vote_count.desc", "with_original_language": "ko", "max_p": 50, "vc_t": 20, "vc_q": 90},
    {"sort_by": "vote_count.desc", "with_original_language": "ja", "max_p": 80, "vc_t": 25, "vc_q": 110},
    {"sort_by": "vote_count.desc", "with_original_language": "fr", "max_p": 90, "vc_t": 25, "vc_q": 110},
    {"sort_by": "vote_count.desc", "with_original_language": "it", "max_p": 60, "vc_t": 25, "vc_q": 100},
    {"sort_by": "vote_count.desc", "with_original_language": "zh", "max_p": 45, "vc_t": 20, "vc_q": 85},
    {"sort_by": "vote_count.desc", "with_original_language": "cn", "max_p": 35, "vc_t": 20, "vc_q": 85},
    {"sort_by": "vote_count.desc", "with_original_language": "es", "max_p": 70, "vc_t": 25, "vc_q": 100},
    {"sort_by": "vote_count.desc", "with_original_language": "de", "max_p": 50, "vc_t": 25, "vc_q": 100},
    {"sort_by": "vote_count.desc", "with_original_language": "sv", "max_p": 25, "vc_t": 20, "vc_q": 80},
    {"sort_by": "vote_count.desc", "with_original_language": "ru", "max_p": 35, "vc_t": 20, "vc_q": 80},
    # 4) 장르 스펙트럼 (드라마·스릴러·미스터리·범죄·공포·SF·로맨스·애니·코미디·역사)
    {"sort_by": "vote_average.desc", "with_genres": "18", "max_p": 180, "vc_t": 50, "vc_q": 180},
    {"sort_by": "vote_count.desc", "with_genres": "53", "max_p": 150, "vc_t": 45, "vc_q": 180},
    {"sort_by": "vote_count.desc", "with_genres": "9648", "max_p": 110, "vc_t": 40, "vc_q": 160},
    {"sort_by": "vote_count.desc", "with_genres": "80", "max_p": 130, "vc_t": 45, "vc_q": 180},
    {"sort_by": "vote_count.desc", "with_genres": "27", "max_p": 140, "vc_t": 45, "vc_q": 180},
    {"sort_by": "vote_count.desc", "with_genres": "878", "max_p": 120, "vc_t": 45, "vc_q": 180},
    {"sort_by": "vote_count.desc", "with_genres": "10749", "max_p": 130, "vc_t": 40, "vc_q": 160},
    {"sort_by": "vote_count.desc", "with_genres": "16", "max_p": 100, "vc_t": 40, "vc_q": 180},
    # 5) 테이스팅 심층 발굴 슬라이스 (블록버스터 상단 회피: vote_count.lte + 다국가 시네필·고전·숨은 걸작)
    {"sort_by": "vote_average.desc", "vote_count.lte": "3500", "max_p": 260, "vc_t": 45, "vc_q": 180, "only": "tasting"},
    {"sort_by": "vote_average.desc", "vote_count.lte": "1800", "with_genres": "18", "max_p": 240, "vc_t": 35, "vc_q": 150, "only": "tasting"},
    {"sort_by": "vote_average.desc", "vote_count.lte": "2200", "with_genres": "53", "max_p": 180, "vc_t": 35, "vc_q": 150, "only": "tasting"},
    {"sort_by": "vote_average.desc", "vote_count.lte": "2200", "with_genres": "9648", "max_p": 150, "vc_t": 30, "vc_q": 140, "only": "tasting"},
    {"sort_by": "vote_average.desc", "vote_count.lte": "2000", "with_genres": "10749", "max_p": 160, "vc_t": 30, "vc_q": 140, "only": "tasting"},
    {"sort_by": "vote_count.desc", "with_original_language": "pl", "max_p": 30, "vc_t": 20, "vc_q": 80, "only": "tasting"},
    {"sort_by": "vote_count.desc", "with_original_language": "da", "max_p": 30, "vc_t": 20, "vc_q": 80, "only": "tasting"},
    {"sort_by": "vote_count.desc", "with_original_language": "fa", "max_p": 22, "vc_t": 20, "vc_q": 70, "only": "tasting"},
    {"sort_by": "vote_count.desc", "with_original_language": "pt", "max_p": 35, "vc_t": 25, "vc_q": 90, "only": "tasting"},
    {"sort_by": "vote_count.desc", "with_original_language": "th", "max_p": 25, "vc_t": 20, "vc_q": 70, "only": "tasting"},
    {"sort_by": "vote_average.desc", "primary_release_date.gte": "1950-01-01", "primary_release_date.lte": "1989-12-31", "vote_count.lte": "2500", "max_p": 160, "vc_t": 30, "vc_q": 120, "only": "tasting"},
    {"sort_by": "vote_average.desc", "primary_release_date.gte": "1990-01-01", "primary_release_date.lte": "2015-12-31", "vote_count.lte": "2500", "max_p": 220, "vc_t": 35, "vc_q": 140, "only": "tasting"},
]


def _discover_global_movie_candidates(kind="tasting", exclude_set=None, want=18):
    """TMDB /discover/movie 전 세계 28개 시대·언어·장르 슬라이스에서 무작위 페이지를 병렬 샘플링."""
    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    if not key:
        return []
    rng = secrets.SystemRandom()
    ex = exclude_set or set()
    headers = {"User-Agent": _YT_UA, "Accept": "application/json"}
    is_bearer = (len(key) > 80 or key.startswith("eyJ"))
    if is_bearer:
        headers["Authorization"] = "Bearer " + key

    eligible = [
        idx for idx, sp in enumerate(_GLOBAL_UNIVERSE_SLICES)
        if (not sp.get("only")) or (sp.get("only") == kind)
    ]
    # 테이스팅은 최상단 인기순 2개 슬라이스 비중을 낮추고, 다국가·시대·심층 숨은 걸작 슬라이스를 폭넓게 순회!
    if kind == "tasting" and len(eligible) > 10:
        deep_idxs = [i for i in eligible if i >= 5]
        slice_idxs = rng.sample(deep_idxs, 2) if rng.random() < 0.82 else rng.sample(eligible, 2)
    else:
        slice_idxs = rng.sample(eligible, min(2, len(eligible)))

    def _query_slice(s_idx):
        spec = _GLOBAL_UNIVERSE_SLICES[s_idx]
        max_p = min(500, _GLOBAL_TOTAL_PAGES.get((s_idx, kind), spec.get("max_p", 120)))
        if max_p <= 1:
            page = 1
        elif kind == "quiz":
            # 영화 퀴즈: 맞힐 수 있는 인지도 구간(1~65p)과 심층 구간을 균형 있게
            page = rng.randint(1, min(max_p, 35)) if rng.random() < 0.55 else rng.randint(1, min(max_p, 110))
        else:
            # 블라인드 테이스팅: 상단 1~28페이지 고착 방지 -> 전체 페이지 스펙트럼 심층 탐색!
            page = rng.randint(1, min(max_p, 30)) if rng.random() < 0.18 else rng.randint(min(max_p, 8), max_p)
        params = {
            "language": "ko-KR",
            "include_adult": "false",
            "include_video": "false",
            "sort_by": spec.get("sort_by", "vote_count.desc"),
            "vote_count.gte": str(spec["vc_q"] if kind == "quiz" else spec["vc_t"]),
            "vote_average.gte": "6.1" if kind == "tasting" else "6.0",
            "page": str(page),
        }
        if not is_bearer:
            params["api_key"] = key
        for k_opt in ("primary_release_date.gte", "primary_release_date.lte", "with_original_language", "with_genres", "vote_count.lte"):
            if k_opt in spec:
                params[k_opt] = spec[k_opt]
        # 미개봉·신작 홍보 포스터 전용 영화 차단: 최소 개봉 60일 경과 작품만 탐색!
        cutoff_d = datetime.now(timezone.utc) - timedelta(days=60)
        cutoff_s = cutoff_d.strftime("%Y-%m-%d")
        if not params.get("primary_release_date.lte") or params["primary_release_date.lte"] > cutoff_s:
            params["primary_release_date.lte"] = cutoff_s
        try:
            r = _YT_SESSION.get("https://api.themoviedb.org/3/discover/movie", params=params, headers=headers, timeout=2.2)
            if not r.ok:
                return []
            body = r.json() or {}
            tp = int(body.get("total_pages") or 0)
            if tp > 0:
                _GLOBAL_TOTAL_PAGES[(s_idx, kind)] = min(500, tp)
            rows = body.get("results") or []
            if not rows and tp > 0 and page > tp:
                params["page"] = str(rng.randint(1, min(500, tp)))
                r2 = _YT_SESSION.get("https://api.themoviedb.org/3/discover/movie", params=params, headers=headers, timeout=2.0)
                if r2.ok:
                    rows = (r2.json() or {}).get("results") or []
            out = []
            for row in rows:
                tid = int((row or {}).get("id") or 0)
                if tid <= 0 or tid in ex or not row.get("backdrop_path"):
                    continue
                ko = str(row.get("title") or row.get("original_title") or "").strip()
                en = str(row.get("original_title") or ko).strip()
                yr_s = str(row.get("release_date") or "")[:4]
                yr = int(yr_s) if yr_s.isdigit() else 0
                out.append((tid, ko, en, yr, str(row.get("backdrop_path") or "")))
            return out
        except Exception:
            return []

    found = []
    seen_ids = set()
    ex_pool = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, max(1, len(slice_idxs))))
    try:
        futs = [ex_pool.submit(_query_slice, idx) for idx in slice_idxs]
        for fut in concurrent.futures.as_completed(futs, timeout=1.8):
            try:
                for item in (fut.result() or []):
                    if item[0] not in seen_ids:
                        seen_ids.add(item[0])
                        found.append(item)
            except Exception:
                pass
    except concurrent.futures.TimeoutError:
        pass
    finally:
        ex_pool.shutdown(wait=False, cancel_futures=True)

    rng.shuffle(found)
    return found[:want]


def _resolve_global_movie_stills(tmdb_id, ko="", en="", year=0, exclude_backdrop="", min_stills=3, hd=True, fast_live=False, target_cache=None):
    """포스터·프로모션 키아트 원천 차단(v348):
       1) IMDb still_frame(순수 본편 프레임, HD UX1400) & Film-Grab 최우선 추출
       2) 폴백 시 TMDB 상단 55% + 유투표 키아트 전면 배제, vote_count==0 & vote_average==0 본편 캡처만 허용!"""
    tid = int(tmdb_id or 0)
    if tid <= 0:
        return None
    now = _now()
    with _MEDIA_CACHE_LOCK:
        if min_stills >= 5:
            qh = _GLOBAL_QUIZ_CACHE.get(tid) or _QUIZ_STILLS_CACHE.get(tid)
            if qh and now - qh[0] < _POSTER_TTL and len(qh[1].get("stills") or []) >= 5:
                return qh[1]
        else:
            th = _GLOBAL_TASTING_CACHE.get(tid) or _TASTING_ARTHOUSE_CACHE.get(tid)
            if th and now - th[0] < _POSTER_TTL and len(th[1].get("stills") or []) >= 3:
                return th[1]

    key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
    if not key:
        return None
    headers = {"User-Agent": _YT_UA, "Accept": "application/json"}
    params = {"language": "en-US", "append_to_response": "images", "include_image_language": "null"}
    if len(key) > 80 or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + key
    else:
        params["api_key"] = key

    try:
        r = _YT_SESSION.get(f"https://api.themoviedb.org/3/movie/{tid}", params=params, headers=headers, timeout=(1.3 if fast_live else 1.8))
        if not r.ok:
            return None
        d_mv = r.json() or {}
    except Exception:
        return None

    yr_s = str(d_mv.get("release_date") or "")[:4]
    got_yr = int(yr_s) if yr_s.isdigit() else 0
    # 카탈로그 오타 ID 자가 치유: 기대 연도와 3년 이상 차이 나면 영문제목+연도로 정확한 TMDB ID 자동 복구!
    if year and got_yr and abs(got_yr - int(year)) > 2 and en:
        try:
            sp_p = {"language": "en-US", "query": en, "primary_release_year": str(year), "include_adult": "false"}
            if "Authorization" not in headers:
                sp_p["api_key"] = key
            rs = _YT_SESSION.get("https://api.themoviedb.org/3/search/movie", params=sp_p, headers=headers, timeout=1.6)
            cands_s = (rs.json() or {}).get("results") or [] if rs.ok else []
            if cands_s and int(cands_s[0].get("id") or 0) > 0:
                tid = int(cands_s[0]["id"])
                r2 = _YT_SESSION.get(f"https://api.themoviedb.org/3/movie/{tid}", params=params, headers=headers, timeout=1.6)
                if r2.ok:
                    d_mv = r2.json() or {}
                    yr_s = str(d_mv.get("release_date") or "")[:4]
                    got_yr = int(yr_s) if yr_s.isdigit() else year
        except Exception:
            return None
    imdb_id = str(d_mv.get("imdb_id") or "").strip()
    if not en:
        en = str(d_mv.get("title") or d_mv.get("original_title") or "").strip()
    if not year and got_yr:
        year = got_yr
    primary_bp = str(d_mv.get("backdrop_path") or exclude_backdrop or "").strip()
    bds = ((d_mv.get("images") or {}).get("backdrops")) or []

    st_hd = []
    source_tag = "tmdb_scene_only"

    # 1순위: IMDb still_frame GraphQL + HTML 폴백 (포스터·키아트 절대 미포함, 실제 영화 본편 스틸 프레임 HD UX1400!)
    if imdb_id and not _prov_is_cooled("imdb_gql"):
        try:
            from urllib.parse import quote as _uq
            im_raw = _fetch_imdb_stills_graphql(imdb_id)
            if len(im_raw) >= max(4, min_stills):
                st_hd = [f"/api/watch/quiz-img?u={_uq(u, safe='')}" for u in im_raw[:10]]
                source_tag = "imdb_still"
        except Exception:
            pass
    if not fast_live and len(st_hd) < min_stills and imdb_id and not _prov_is_cooled("imdb_htm"):
        try:
            from urllib.parse import quote as _uq
            im_h = _fetch_imdb_stills_html(imdb_id)
            if len(im_h) >= max(4, min_stills):
                st_hd = [f"/api/watch/quiz-img?u={_uq(u, safe='')}" for u in im_h[:10]]
                source_tag = "imdb_still"
        except Exception:
            pass

    # 2순위: Film-Grab 순수 시네마 프레임 캡처
    if not fast_live and len(st_hd) < min_stills and en and not _prov_is_cooled("filmgrab"):
        try:
            from urllib.parse import quote as _uq
            fg_raw = _fetch_filmgrab_stills(en, str(year or ""))
            if len(fg_raw) >= max(5, min_stills):
                st_hd = [f"/api/watch/quiz-img?u={_uq(u, safe='')}" for u in fg_raw[:10]]
                source_tag = "filmgrab"
        except Exception:
            pass

    # 3순위: TMDB 극엄격 본편 캡처 필터 (대표 백드롭 절대 제외 + 총 10장 이상 보유작 + 상위 55% 키아트 구간 스킵 + 무투표 0점 캡처만!)
    if len(st_hd) < min_stills:
        all_clean = []
        seen_fp = set()
        for b in bds:
            fp = str((b or {}).get("file_path") or "").strip()
            if not fp or fp in seen_fp:
                continue
            if b.get("iso_639_1") not in (None, "", "xx"):
                continue
            if primary_bp and fp == primary_bp:
                continue
            w = int(b.get("width") or 0)
            h = int(b.get("height") or 0)
            ar = float(b.get("aspect_ratio") or ((w / float(h)) if (w and h) else 1.778))
            if w < 1200 or ar < 1.55 or ar > 2.65:
                continue
            seen_fp.add(fp)
            all_clean.append((int(b.get("vote_count") or 0), float(b.get("vote_average") or 0.0), fp, w))

        min_total_bds = 14 if min_stills >= 5 else 10
        if len(all_clean) < min_total_bds:
            return None
        skip = max(5 if min_stills < 5 else 7, int(len(all_clean) * (0.55 if min_stills < 5 else 0.60)))
        tail = all_clean[skip:]
        # 오직 vote_count == 0 AND vote_average == 0 인 순수 무투표 본편 캡처만 통과!
        pure_frames = [x for x in tail if x[0] == 0 and x[1] <= 0.0]
        if len(pure_frames) < min_stills:
            return None
        pool = list(reversed(pure_frames))
        if len(pool) > 10:
            step = len(pool) / 10.0
            pool = [pool[int(i * step)] for i in range(10)]
        st_hd = [f"https://image.tmdb.org/t/p/w1280{x[2]}" for x in pool[:10]]
        source_tag = "tmdb_pure_frame"

    if len(st_hd) < 3:
        return None

    rec = {
        "ok": True, "tmdb_id": tid, "ko": ko, "en": en, "year": year,
        "source": source_tag, "verified": True, "stills": list(st_hd),
    }
    dest = target_cache or ("quiz" if min_stills >= 5 else "tasting")
    with _MEDIA_CACHE_LOCK:
        if dest == "quiz":
            if len(st_hd) >= 5:
                if len(_GLOBAL_QUIZ_CACHE) >= 260:
                    old_q = sorted(_GLOBAL_QUIZ_CACHE.keys(), key=lambda k: _GLOBAL_QUIZ_CACHE[k][0])[:100]
                    for ok_q in old_q:
                        _GLOBAL_QUIZ_CACHE.pop(ok_q, None)
                _GLOBAL_QUIZ_CACHE[tid] = (now, rec)
        else:
            if len(_GLOBAL_TASTING_CACHE) >= 260:
                old_keys = sorted(_GLOBAL_TASTING_CACHE.keys(), key=lambda k: _GLOBAL_TASTING_CACHE[k][0])[:100]
                for ok_k in old_keys:
                    _GLOBAL_TASTING_CACHE.pop(ok_k, None)
            _GLOBAL_TASTING_CACHE[tid] = (now, rec)

    if min_stills >= 5:
        return rec if len(st_hd) >= 5 else None
    return rec


def _fetch_global_live_batch(kind="tasting", exclude_set=None, want=8, timeout_s=2.0, fast_live=True):
    """RAM 풀 부족 시 전 세계 TMDB Discover → 병렬 스틸 검증으로 초고속 신선 배치 생성."""
    ex = set(exclude_set or ())
    # 영화 퀴즈 풀과 블라인드 테이스팅 풀이 서로 겹치지 않도록 반대쪽 활성 캐시 ID를 자동 제외!
    with _MEDIA_CACHE_LOCK:
        if kind == "tasting":
            ex |= set(_GLOBAL_QUIZ_CACHE.keys()) | set(_QUIZ_STILLS_CACHE.keys())
        else:
            ex |= set(_GLOBAL_TASTING_CACHE.keys())
    cands = _discover_global_movie_candidates(kind=kind, exclude_set=ex, want=max(14, want * 3))
    if not cands:
        return []
    min_s = 5 if kind == "quiz" else 3
    hd_flag = (kind == "tasting")
    out = []
    seen = set()
    lim = 12 if fast_live else 16
    ex_p = concurrent.futures.ThreadPoolExecutor(max_workers=min(8 if fast_live else 6, len(cands)))
    try:
        futs = [
            ex_p.submit(_resolve_global_movie_stills, c[0], c[1], c[2], c[3], c[4], min_s, hd_flag, fast_live, kind)
            for c in cands[:lim]
        ]
        for fut in concurrent.futures.as_completed(futs, timeout=timeout_s):
            try:
                rec = fut.result()
            except Exception:
                continue
            if rec and rec["tmdb_id"] not in seen:
                seen.add(rec["tmdb_id"])
                out.append(rec)
                if len(out) >= want:
                    break
    except concurrent.futures.TimeoutError:
        pass
    finally:
        ex_p.shutdown(wait=False, cancel_futures=True)
    return out


def _replenish_global_reservoir_bg(kind="tasting", exclude_set=None, target_add=14):
    """백그라운드에서 전 세계 새로운 영화들을 계속 RAM 저수지에 채워 다음 요청을 ~1ms로 유지."""
    with _GLOBAL_REFILL_LOCK:
        if _GLOBAL_REFILL_BUSY.get(kind):
            return
        _GLOBAL_REFILL_BUSY[kind] = True
    ex_copy = set(exclude_set or ())

    def _job():
        try:
            with _MEDIA_CACHE_LOCK:
                have = set(_GLOBAL_QUIZ_CACHE.keys() if kind == "quiz" else _GLOBAL_TASTING_CACHE.keys())
            _fetch_global_live_batch(kind=kind, exclude_set=ex_copy | have, want=target_add, timeout_s=6.5, fast_live=False)
        except Exception:
            pass
        finally:
            with _GLOBAL_REFILL_LOCK:
                _GLOBAL_REFILL_BUSY[kind] = False

    threading.Thread(target=_job, daemon=True).start()


def _boot_prewarm_quiz():
    """경량 부팅 워커(v401): 홈 부팅이 안정된 뒤(15초 후) DB 검증 퀴즈 60편 RAM 적재."""
    time.sleep(15.0)
    try:
        _quiz_db_hydrate_ram_sample(60)
    except Exception:
        pass
    time.sleep(2.0)
    try:
        _replenish_global_reservoir_bg("tasting", set(), target_add=10)
    except Exception:
        pass


threading.Thread(target=_boot_prewarm_quiz, daemon=True).start()


@bp.route("/api/watch/quiz-ready", methods=["GET"])
def watch_quiz_ready():
    """영화 퀴즈 문제은행(641편) 초고속 무작위 출제 엔드포인트 (DB/RAM 히트 시 ~30ms 즉시 반환)."""
    mode = (request.args.get("mode") or "random").strip().lower()
    day_str = (request.args.get("day") or _quiz_kst_day(0)).strip()[:10]
    raw_ex = (request.args.get("exclude") or "").strip()
    ex_set = set()
    for tok in raw_ex.split(","):
        tok = tok.strip()
        if tok.isdigit():
            ex_set.add(int(tok))
    bank_size = len(_QUIZ_CATALOG)

    if mode == "today":
        base_idx = _quiz_day_seed(day_str) % bank_size
        for offset in range(4):
            row = _QUIZ_CATALOG[(base_idx + offset) % bank_size]
            res = _resolve_quiz_stills_for_movie(row[0])
            if res and len(res.get("stills") or []) >= 5:
                r_hd = dict(res); r_hd["stills"] = _fast_still_urls(res.get("stills"), hd=True)
                return jsonify({"ok": True, "bankSize": bank_size, "picked": r_hd})
        db_any = _quiz_db_get_any_ready()
        if db_any:
            _prewarm_proxied_urls_bg(db_any.get("stills"))
            d_hd = dict(db_any); d_hd["stills"] = _fast_still_urls(db_any.get("stills"), hd=True)
            return jsonify({"ok": True, "bankSize": bank_size, "picked": d_hd})
        return jsonify({"ok": False, "bankSize": bank_size, "picked": None}), 503

    # mode == "random" (기본): pool="all"이면 전 세계 모든 영화 무한 무작위 출제, pool="bank"이면 641편 핵심 문제은행!
    pool_mode = (request.args.get("pool") or "all").strip().lower()
    if pool_mode not in ("all", "bank"):
        pool_mode = "all"
    now = _now()
    rng = secrets.SystemRandom()

    try:
        want_cnt = max(1, min(5, int(request.args.get("count") or 1)))
    except Exception:
        want_cnt = 1
    def _fast_pick(rec):
        out = dict(rec)
        out["stills"] = _fast_still_urls(rec.get("stills"), hd=True)
        return out

    # 0) 전 세계 모든 영화 모드 (기본): _GLOBAL_QUIZ_CACHE(~1ms) 우선 추출 + 백그라운드 무한 보충!
    if pool_mode == "all":
        with _MEDIA_CACHE_LOCK:
            glob_cands = [
                v[1] for tid, v in _GLOBAL_QUIZ_CACHE.items()
                if tid not in ex_set and now - v[0] < _POSTER_TTL and len(v[1].get("stills") or []) >= 5
            ]
        if len(glob_cands) >= want_cnt:
            rng.shuffle(glob_cands)
            chosen = glob_cands[:want_cnt]
            for ch in chosen:
                ex_set.add(ch["tmdb_id"])
            if len(glob_cands) < 22:
                _replenish_global_reservoir_bg("quiz", ex_set, target_add=18)
            fast_chosen = [_fast_pick(ch) for ch in chosen]
            return jsonify({"ok": True, "pool": "all", "bankSize": 0, "picked": fast_chosen[0], "batch": fast_chosen})
        # RAM이 비었거나 부족하면 전 세계 TMDB Discover 10-병렬 즉시 추출(~1.5초) + 백그라운드 대량 보충
        live_q = _fetch_global_live_batch("quiz", exclude_set=ex_set, want=max(want_cnt, 3), timeout_s=2.8)
        if live_q:
            for ch in live_q:
                ex_set.add(ch["tmdb_id"])
            _replenish_global_reservoir_bg("quiz", ex_set, target_add=20)
            fast_chosen = [_fast_pick(ch) for ch in live_q[:want_cnt]]
            return jsonify({"ok": True, "pool": "all", "bankSize": 0, "picked": fast_chosen[0], "batch": fast_chosen})

    # 1) RAM 캐시 최우선 조회 (pool="bank" 또는 글로벌 폴백)
    with _MEDIA_CACHE_LOCK:
        ram_cands = [
            v[1] for tid, v in _QUIZ_STILLS_CACHE.items()
            if tid not in ex_set and now - v[0] < _POSTER_TTL and len(v[1].get("stills") or []) >= 5
        ]
    if ram_cands:
        rng.shuffle(ram_cands)
        hot_first = []
        cold_rest = []
        for rec in ram_cands:
            st0 = (rec.get("stills") or [""])[0]
            if isinstance(st0, str) and (st0.startswith("/api/watch/tmdb-img/") or st0.startswith("https://image.tmdb.org/")):
                hot_first.append(rec)
            else:
                cold_rest.append(rec)
        ordered = hot_first + cold_rest
        chosen = ordered[:want_cnt]
        for ch in chosen:
            _prewarm_proxied_urls_bg(ch.get("stills"))
            ex_set.add(ch["tmdb_id"])
        if len(ram_cands) < 18:
            _prewarm_more_quiz_bg(ex_set, count=6)
        fast_chosen = [_fast_pick(ch) for ch in chosen]
        return jsonify({"ok": True, "pool": pool_mode, "bankSize": bank_size, "picked": fast_chosen[0], "batch": fast_chosen})

    # 2) RAM 미적재 시 PostgreSQL 영구 문제은행에서 1편 즉시 추출 + 백그라운드 RAM 보충
    db_any = _quiz_db_get_any_ready(exclude_ids=ex_set)
    if db_any:
        with _MEDIA_CACHE_LOCK:
            _QUIZ_STILLS_CACHE[db_any["tmdb_id"]] = (now, db_any)
        _prewarm_proxied_urls_bg(db_any.get("stills"))
        ex_set.add(db_any["tmdb_id"])
        threading.Thread(target=_quiz_db_hydrate_ram_sample, args=(120,), daemon=True).start()
        return jsonify({"ok": True, "bankSize": bank_size, "picked": _fast_pick(db_any)})

    # 3) 첫 기동 등 미캐시 상태일 때 641편 카탈로그에서 무작위 3편 병렬 First-Win 즉시 조회 (~1.5초)
    unplayed = [r[0] for r in _QUIZ_CATALOG if r[0] not in ex_set] or [r[0] for r in _QUIZ_CATALOG]
    batch = rng.sample(unplayed, min(3, len(unplayed)))
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, max(1, len(batch))))
    try:
        futs = [ex.submit(_resolve_quiz_stills_for_movie, tid) for tid in batch]
        try:
            for fut in concurrent.futures.as_completed(futs, timeout=4.2):
                try:
                    res = fut.result()
                except Exception:
                    continue
                if res and len(res.get("stills") or []) >= 5:
                    ex_set.add(res["tmdb_id"])
                    _prewarm_more_quiz_bg(ex_set, count=3)
                    return jsonify({"ok": True, "bankSize": bank_size, "picked": _fast_pick(res)})
        except concurrent.futures.TimeoutError:
            pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    # 모두 소진 시 exclude 해제하고 DB에서 아무 1편 반환
    db_fb = _quiz_db_get_any_ready()
    if db_fb:
        _prewarm_proxied_urls_bg(db_fb.get("stills"))
        return jsonify({"ok": True, "bankSize": bank_size, "picked": _fast_pick(db_fb)})
    return jsonify({"ok": False, "bankSize": bank_size, "picked": None}), 503


@bp.route("/api/watch/quiz-stills/<int:tmdb_id>", methods=["GET"])
def watch_quiz_stills(tmdb_id):
    if tmdb_id <= 0 or tmdb_id > 10_000_000:
        return jsonify({"ok": False, "source": "none", "verified": False, "stills": []}), 400
    excl = str(request.args.get("exclude") or "").strip()
    return jsonify(_resolve_quiz_stills_for_movie(tmdb_id, excl))


@bp.route("/api/watch/quiz-pick", methods=["POST"])
def watch_quiz_pick():
    body = request.get_json(silent=True) or {}
    raw_cands = body.get("candidates") or []
    played = body.get("played") or []
    cands = []
    for item in raw_cands[:6]:
        tid = int(_num(item.get("id") if isinstance(item, dict) else item, 0, 10_000_000, 0))
        excl = str(item.get("backdrop") or "").strip() if isinstance(item, dict) else ""
        if tid > 0:
            cands.append((tid, excl))
    if not cands:
        return jsonify({"ok": False, "error": "후보 영화가 없습니다"}), 400

    now = _now()
    with _MEDIA_CACHE_LOCK:
        for tid, _ in cands:
            hit = _QUIZ_STILLS_CACHE.get(tid)
            if hit and now - hit[0] < _POSTER_TTL and len(hit[1].get("stills") or []) >= 5:
                return jsonify({"ok": True, "picked": hit[1]})

    db_hits = _quiz_db_get_many([tid for tid, _ in cands])
    for tid, _ in cands:
        hit = db_hits.get(tid)
        if hit and len(hit.get("stills") or []) >= 5:
            with _MEDIA_CACHE_LOCK:
                _QUIZ_STILLS_CACHE[tid] = (now, hit)
            _prewarm_proxied_urls_bg(hit.get("stills"))
            return jsonify({"ok": True, "picked": hit})

    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(3, len(cands)))
    try:
        futs = [ex.submit(_resolve_quiz_stills_for_movie, tid, excl) for tid, excl in cands[:3]]
        try:
            for fut in concurrent.futures.as_completed(futs, timeout=3.5):
                try:
                    res = fut.result()
                except Exception:
                    continue
                if res and len(res.get("stills") or []) >= 5:
                    return jsonify({"ok": True, "picked": res})
        except concurrent.futures.TimeoutError:
            pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    db_any = _quiz_db_get_any_ready(exclude_ids=played)
    if db_any:
        _prewarm_proxied_urls_bg(db_any.get("stills"))
        return jsonify({"ok": True, "picked": db_any})
    return jsonify({"ok": False, "picked": None})




@bp.route("/api/watch/tasting-batch", methods=["POST", "GET"])
def watch_tasting_batch():
    """블라인드 테이스팅 전용 초고속 배치 출제 API (v339):
       유저가 이미 별점을 매긴 영화·본 후보(exclude)를 제외하고, 무문자 검증 스틸컷 3장+를 가진
       미평가 영화 최대 count편을 RAM 캐시(~1ms) → PostgreSQL → 병렬 폴백 순으로 즉시 반환합니다."""
    body = request.get_json(silent=True) if request.method == "POST" else None
    body = body if isinstance(body, dict) else {}
    try:
        count = max(1, min(12, int(body.get("count") or request.args.get("count") or 6)))
    except Exception:
        count = 6

    ex_set = set()
    raw_ex = body.get("exclude")
    if isinstance(raw_ex, list):
        for x in raw_ex[:3000]:
            try:
                n = int(x)
                if n > 0:
                    ex_set.add(n)
            except Exception:
                pass
    else:
        qs_ex = (request.args.get("exclude") or "").strip()
        for tok in qs_ex.split(","):
            tok = tok.strip()
            if tok.isdigit():
                ex_set.add(int(tok))

    pool_mode = str(body.get("pool") or request.args.get("pool") or "all").strip().lower()
    if pool_mode not in ("all", "arthouse"):
        pool_mode = "all"
    bank_size = 0 if pool_mode == "all" else len(_TASTING_ARTHOUSE_CATALOG)
    now = _now()
    rng = secrets.SystemRandom()
    picked_list = []
    picked_ids = set()

    def _pack_item(rec):
        if not rec or not isinstance(rec, dict):
            return None
        tid = int(rec.get("tmdb_id") or 0)
        st = [u for u in (rec.get("stills") or []) if u]
        if tid <= 0 or len(st) < 3:
            return None
        fast_st = _fast_still_urls(st, hd=True)
        if len(fast_st) < 3:
            return None
        return {
            "tmdb_id": tid,
            "ko": str(rec.get("ko") or ""),
            "en": str(rec.get("en") or ""),
            "year": rec.get("year") or "",
            "source": str(rec.get("source") or "imdb"),
            "stills": fast_st[:3],
            "backup": fast_st[3:10],
        }

    # 0-A) 전 세계 모든 영화 풀(기본): RAM(~1ms)에 3편 이상 있으면 외부 대기 0ms 즉시 반환 + 백그라운드 무한 보충!
    ram_cands = []
    if pool_mode == "all":
        with _MEDIA_CACHE_LOCK:
            glob_ram = [
                v[1] for tid, v in _GLOBAL_TASTING_CACHE.items()
                if tid not in ex_set and now - v[0] < _POSTER_TTL and len(v[1].get("stills") or []) >= 3
            ]
            # 영화 퀴즈 캐시(_QUIZ_STILLS_CACHE)는 섞지 않고 테이스팅 전용 풀만 사용!
            quiz_active_ids = set(_GLOBAL_QUIZ_CACHE.keys()) | set(_QUIZ_STILLS_CACHE.keys())
            glob_ram = [r for r in glob_ram if r.get("tmdb_id") not in quiz_active_ids] or glob_ram
            art_aux = [
                v[1] for tid, v in _TASTING_ARTHOUSE_CACHE.items()
                if tid not in ex_set and tid not in quiz_active_ids and now - v[0] < _POSTER_TTL and len(v[1].get("stills") or []) >= 3
            ]
        if glob_ram:
            rng.shuffle(glob_ram)
            for rec in glob_ram:
                item = _pack_item(rec)
                if item and item["tmdb_id"] not in picked_ids:
                    picked_ids.add(item["tmdb_id"])
                    picked_list.append(item)
                    if len(picked_list) >= count:
                        break
        # 글로벌 테이스팅 RAM에 3편 미만일 때만 비퀴즈 심층 글로벌 live fetch (1.8초 조기 반환)
        if len(picked_list) < 3:
            live_t = _fetch_global_live_batch("tasting", exclude_set=ex_set | picked_ids, want=max(4, count - len(picked_list)), timeout_s=1.9, fast_live=True)
            for rec_g in live_t:
                item_g = _pack_item(rec_g)
                if item_g and item_g["tmdb_id"] not in picked_ids:
                    picked_ids.add(item_g["tmdb_id"])
                    picked_list.append(item_g)
                    if len(picked_list) >= count:
                        break
        if len(picked_list) < 2 and art_aux:
            rng.shuffle(art_aux)
            for rec in art_aux:
                item = _pack_item(rec)
                if item and item["tmdb_id"] not in picked_ids:
                    picked_ids.add(item["tmdb_id"])
                    picked_list.append(item)
                    if len(picked_list) >= count:
                        break
        if len(glob_ram) < 28:
            _replenish_global_reservoir_bg("tasting", ex_set | picked_ids, target_add=16)

    # 0-B) 예술·작가주의 큐레이션 풀 선택 시 (RAM 2편 이상이면 즉시 1ms 반환!)
    if pool_mode == "arthouse":
        with _MEDIA_CACHE_LOCK:
            art_ram = [
                v[1] for tid, v in _TASTING_ARTHOUSE_CACHE.items()
                if tid not in ex_set and now - v[0] < _POSTER_TTL and len(v[1].get("stills") or []) >= 3
            ]
        if art_ram:
            rng.shuffle(art_ram)
            for rec in art_ram:
                item = _pack_item(rec)
                if item and item["tmdb_id"] not in picked_ids:
                    picked_ids.add(item["tmdb_id"])
                    picked_list.append(item)
                    if len(picked_list) >= count:
                        break
        if len(picked_list) < 2:
            art_todo = [r[0] for r in _TASTING_ARTHOUSE_CATALOG if r[0] not in ex_set and r[0] not in picked_ids]
            if art_todo:
                sample_art = rng.sample(art_todo, min(6, len(art_todo)))
                ex_a = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, len(sample_art)))
                try:
                    futs_a = [ex_a.submit(_resolve_tasting_arthouse_stills, tid) for tid in sample_art]
                    for fut in concurrent.futures.as_completed(futs_a, timeout=2.0):
                        try:
                            rec_a = fut.result()
                        except Exception:
                            continue
                        item_a = _pack_item(rec_a)
                        if item_a and item_a["tmdb_id"] not in picked_ids:
                            picked_ids.add(item_a["tmdb_id"])
                            picked_list.append(item_a)
                            if len(picked_list) >= 3:
                                break
                except concurrent.futures.TimeoutError:
                    pass
                finally:
                    ex_a.shutdown(wait=False, cancel_futures=True)
        if len(art_ram) < 20:
            _prewarm_arthouse_tasting_bg(ex_set | picked_ids, count=12)

    # 1) RAM 퀴즈 캐시 보조 보충 (예술 풀 소진 시)
    if len(picked_list) < 2:
        with _MEDIA_CACHE_LOCK:
            ram_cands = [
                v[1] for tid, v in _QUIZ_STILLS_CACHE.items()
                if tid not in ex_set and tid not in picked_ids and now - v[0] < _POSTER_TTL and len(v[1].get("stills") or []) >= 3
            ]
        if ram_cands:
            rng.shuffle(ram_cands)
            for rec in ram_cands:
                item = _pack_item(rec)
                if item and item["tmdb_id"] not in picked_ids:
                    picked_ids.add(item["tmdb_id"])
                    picked_list.append(item)
                    if len(picked_list) >= count:
                        break

    # 2) RAM이 정말 비었을 때만(< 2편) PostgreSQL 영구 검증 스틸 은행에서 1회 쿼리로 보충
    if len(picked_list) < 2 and _ensure_quiz_db():
        need = count - len(picked_list)
        all_ex = list(ex_set | picked_ids)
        try:
            with _db_conn() as conn:
                with conn.cursor() as cur:
                    if all_ex:
                        cur.execute(
                            "SELECT tmdb_id, source, stills FROM quiz_stills_cache "
                            "WHERE NOT (tmdb_id = ANY(%s)) "
                            "ORDER BY (CASE WHEN source IN ('imdb','filmgrab') THEN 0 ELSE 1 END), random() LIMIT %s",
                            (all_ex, need + 4),
                        )
                    else:
                        cur.execute(
                            "SELECT tmdb_id, source, stills FROM quiz_stills_cache "
                            "ORDER BY (CASE WHEN source IN ('imdb','filmgrab') THEN 0 ELSE 1 END), random() LIMIT %s",
                            (need + 4,),
                        )
                    rows = cur.fetchall()
            for tid, src, st in rows:
                if isinstance(st, str):
                    try:
                        st = json.loads(st)
                    except Exception:
                        continue
                if not isinstance(st, list) or len(st) < 3:
                    continue
                tid_i = int(tid)
                meta = _QUIZ_CATALOG_MAP.get(tid_i)
                rec = {
                    "ok": True,
                    "tmdb_id": tid_i,
                    "ko": meta[1] if meta else "",
                    "en": meta[2] if meta else "",
                    "year": meta[3] if meta else 0,
                    "source": str(src or "imdb"),
                    "verified": True,
                    "stills": st,
                }
                with _MEDIA_CACHE_LOCK:
                    _QUIZ_STILLS_CACHE[tid_i] = (now, rec)
                item = _pack_item(rec)
                if item and item["tmdb_id"] not in picked_ids:
                    picked_ids.add(item["tmdb_id"])
                    picked_list.append(item)
                    if len(picked_list) >= count:
                        break
        except Exception:
            pass

    # 3) 첫 기동 등 미적재 시 641편 카탈로그에서 3편 병렬 즉시 리졸브
    if not picked_list:
        avail = [r[0] for r in _QUIZ_CATALOG if r[0] not in ex_set] or [r[0] for r in _QUIZ_CATALOG]
        batch = rng.sample(avail, min(3, len(avail)))
        ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, max(1, len(batch))))
        try:
            futs = [ex.submit(_resolve_quiz_stills_for_movie, tid) for tid in batch]
            try:
                for fut in concurrent.futures.as_completed(futs, timeout=4.5):
                    try:
                        res = fut.result()
                    except Exception:
                        continue
                    item = _pack_item(res)
                    if item and item["tmdb_id"] not in picked_ids:
                        picked_ids.add(item["tmdb_id"])
                        picked_list.append(item)
            except concurrent.futures.TimeoutError:
                pass
        finally:
            ex.shutdown(wait=False, cancel_futures=True)

    # 4) RAM/DB/병렬 모두 비어있을 때 TMDB 직통 순수 백드롭으로 즉시 구제
    if not picked_list:
        key = os.environ.get("TMDB_API_KEY", "").strip() or _TMDB_KEY_FALLBACK
        avail2 = [r for r in _QUIZ_CATALOG if r[0] not in ex_set] or list(_QUIZ_CATALOG)
        sample2 = rng.sample(avail2, min(4, len(avail2)))
        def _quick_tmdb_row(row):
            tid0, ko0, en0, yr0 = row[0], row[1], row[2], row[3]
            st_urls = _fetch_tmdb_strict_scene_stills(tid0, key, "")
            if len(st_urls) >= 3:
                return {"tmdb_id": int(tid0), "ko": ko0, "en": en0, "year": yr0, "source": "tmdb_strict", "stills": st_urls}
            return None
        ex2 = concurrent.futures.ThreadPoolExecutor(max_workers=min(6, max(1, len(sample2))))
        try:
            for fut in concurrent.futures.as_completed([ex2.submit(_quick_tmdb_row, r) for r in sample2], timeout=3.8):
                try:
                    rec2 = fut.result()
                    item2 = _pack_item(rec2)
                    if item2 and item2["tmdb_id"] not in picked_ids:
                        picked_ids.add(item2["tmdb_id"])
                        picked_list.append(item2)
                except Exception:
                    pass
        except concurrent.futures.TimeoutError:
            pass
        finally:
            ex2.shutdown(wait=False, cancel_futures=True)

    # 상위 2편 스틸 백그라운드 예열 + RAM 캐시 여유 부족 시 자동 보충
    if picked_list:
        pre_urls = []
        for it in picked_list[:2]:
            pre_urls.extend(it.get("stills") or [])
        _prewarm_proxied_urls_bg(pre_urls)
        if len(ram_cands) < 16:
            _prewarm_more_quiz_bg(ex_set | picked_ids, count=6)

    resp = jsonify({"ok": bool(picked_list), "bankSize": bank_size, "items": picked_list})
    resp.headers["Cache-Control"] = "no-store"
    return resp


@bp.route("/api/watch/quiz-img", methods=["GET"])
def watch_quiz_img():
    u = (request.args.get("u") or "").strip()
    res = _fetch_and_cache_quiz_img(u, timeout=4.0)
    if not res:
        return "not found", 404
    return Response(res[0], mimetype=res[1], headers={"Cache-Control": "public, max-age=2592000, immutable"})


_TMDB_IMG_INFLIGHT = {}
_TMDB_IMG_INFLIGHT_LOCK = threading.Lock()


@bp.route("/api/watch/tmdb-img/<path:subpath>", methods=["GET"])
def watch_tmdb_img(subpath):
    """3D 진열장 & 스틸 중복 검사(w300)용 동일 출처 TMDB 이미지 프록시 (인플라이트 병합 + 1,800장 RAM 캐시)."""
    sub = str(subpath or "").lstrip("/")
    if not _TMDB_IMG_RE.match(sub):
        return "invalid path", 400
    now = _now()
    with _MEDIA_CACHE_LOCK:
        hit = _TMDB_IMG_CACHE.get(sub)
    if hit and now - hit[0] < _POSTER_TTL:
        return Response(hit[1], mimetype=hit[2], headers={"Cache-Control": "public, max-age=2592000, immutable"})
    wait_ev = None
    with _TMDB_IMG_INFLIGHT_LOCK:
        existing = _TMDB_IMG_INFLIGHT.get(sub)
        if existing is not None:
            wait_ev = existing
        else:
            my_ev = threading.Event()
            _TMDB_IMG_INFLIGHT[sub] = my_ev
    if wait_ev is not None:
        wait_ev.wait(timeout=3.5)
        with _MEDIA_CACHE_LOCK:
            hit2 = _TMDB_IMG_CACHE.get(sub)
        if hit2:
            return Response(hit2[1], mimetype=hit2[2], headers={"Cache-Control": "public, max-age=2592000, immutable"})
    try:
        r = _YT_SESSION.get(
            f"https://image.tmdb.org/t/p/{sub}",
            headers={"User-Agent": _YT_UA},
            timeout=5.0,
        )
        ct = (r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if not (r.ok and r.content and ct.startswith("image/")):
            return "not found", 404
        with _MEDIA_CACHE_LOCK:
            if len(_TMDB_IMG_CACHE) >= 260:
                oldest = min(_TMDB_IMG_CACHE.items(), key=lambda kv: kv[1][0])[0]
                _TMDB_IMG_CACHE.pop(oldest, None)
            _TMDB_IMG_CACHE[sub] = (now, r.content, ct)
        return Response(r.content, mimetype=ct, headers={"Cache-Control": "public, max-age=2592000, immutable"})
    except Exception:
        return "upstream error", 502
    finally:
        if wait_ev is None:
            with _TMDB_IMG_INFLIGHT_LOCK:
                ev = _TMDB_IMG_INFLIGHT.pop(sub, None)
                if ev:
                    ev.set()


@bp.route("/api/watch/ice", methods=["GET"])
def ice_servers():
    """WebRTC 연결에 쓸 STUN/TURN 서버 목록.
    TURN 이 있으면 회사·학교망처럼 막힌 곳에서도 연결이 잘 됩니다. 환경 변수로 넣습니다:
      WATCH_TURN_URLS="turn:turn.example.com:3478,turns:turn.example.com:5349"
      WATCH_TURN_USER="..."   WATCH_TURN_PASS="..."
    """
    servers = [{"urls": ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"]}]
    urls = [u.strip() for u in os.environ.get("WATCH_TURN_URLS", "").split(",") if u.strip()]
    if urls:
        servers.append({"urls": urls, "username": os.environ.get("WATCH_TURN_USER", ""),
                        "credential": os.environ.get("WATCH_TURN_PASS", "")})
    resp = jsonify({"iceServers": servers})
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ──────────────────────────── 입장 · 퇴장 ────────────────────────────

@bp.route("/api/watch/<code>/join", methods=["POST"])
def join(code):
    _ensure_gc()
    body = request.get_json(silent=True) or {}
    with LOCK:
        room = _find(code)
        if not room:
            return _err("방을 찾을 수 없어요. 이미 닫혔을 수 있어요", 404)

        cid = _clean(body.get("cid"), 40)
        if cid and cid in room.banned:
            return _err("이 방에서 내보내진 사람은 다시 들어올 수 없어요", 403)
        if len(room.members) >= room.max:
            return _err("방이 가득 찼어요 (%d/%d)" % (len(room.members), room.max), 403)

        name = _clean(body.get("name"), 16) or "손님%03d" % secrets.randbelow(1000)
        color = int(_num(body.get("color"), 0, AVATAR_COLORS - 1, secrets.randbelow(AVATAR_COLORS)))
        m = Member(name, color, cid, _ip())
        # 예약 상영회 시작 전이면 재즈 라운지에서 LP 음악과 함께 대기합니다
        if room.schedule and not room.schedule.get('started') and _now() < room.schedule.get('start_at', 0):
            m.x = round((secrets.randbelow(800) - 400) / 100.0, 2)
            m.z = round(33.5 + secrets.randbelow(400) / 100.0, 2)
            m.ry = 3.14159
            m.zone = "lounge"
        else:
            # 입구(뒤쪽 문) 근처에서 흩어져 시작합니다
            m.x = round((secrets.randbelow(1600) - 800) / 100.0, 2)
            m.z = 26.6
        room.members[m.mid] = m

        if body.get("host_key") and secrets.compare_digest(str(body["host_key"]), room.host_key):
            room.host_mid = m.mid
        elif room.host_mid not in room.members:
            room.host_mid = m.mid
        room.empty_since = None

        _broadcast(room, "join", m.public(room), skip_mid=m.mid)
        return jsonify({"ok": True, "mid": m.mid, "uid": m.uid, "snapshot": _snapshot(room), "t": _now()})


@bp.route("/api/watch/<code>/leave", methods=["POST"])
def leave(code):
    # 탭을 닫을 때 sendBeacon 으로 옵니다. 본문이 text/plain 일 수도 있어 직접 읽습니다.
    try:
        body = json.loads(request.get_data(as_text=True) or "{}")
    except ValueError:
        body = {}
    with LOCK:
        room = _find(code)
        if room:
            m = room.members.get(str(body.get("mid", "")))
            if m:
                _remove_member(room, m, "leave")
    return jsonify({"ok": True})


# ──────────────────────────── 실시간 스트림 (SSE) ────────────────────────────

@bp.route("/api/watch/<code>/events")
def events(code):
    mid = request.args.get("mid", "")
    with LOCK:
        room = _find(code)
        if not room:
            return _err("방을 찾을 수 없어요", 404)
        m = _member(room, mid)
        if not m:
            return _err("입장 정보가 만료됐어요", 401)
        q = queue.Queue(maxsize=400)
        m.queues.append(q)
        first = _sse("snapshot", _snapshot(room))

    def stream():
        try:
            yield "retry: 1500\n\n"
            yield first
            while True:
                try:
                    item = q.get(timeout=12)
                except queue.Empty:
                    with LOCK:
                        m.last_seen = _now()
                    yield ": ping\n\n"          # 프록시가 놀고 있는 연결을 끊지 않게
                    continue
                if item is None:
                    yield _sse("bye", {})
                    return
                yield item
        finally:
            with LOCK:
                if q in m.queues:
                    m.queues.remove(q)
                m.last_seen = _now()

    return Response(
        stream_with_context(stream()),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no",
                 "Connection": "keep-alive"},
    )


@bp.route("/api/watch/<code>/sub", methods=["GET"])
def get_sub(code):
    with LOCK:
        room = _find(code)
        if not room or not room.sub:
            return _err("공유된 자막이 없어요", 404)
        sub = room.sub
        resp = jsonify({"ok": True, "name": sub["name"], "v": sub["v"],
                        "offset": sub["offset"], "cues": sub["cues"]})
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ──────────────────────────── 행동 (재생 · 자리 · 채팅 …) ────────────────────────────

@bp.route("/api/watch/<code>/act", methods=["POST"])
def act(code):
    if request.content_length and request.content_length > SUB_MAX_BYTES + 4096:
        return _err("보내는 내용이 너무 커요", 413)
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return _err("요청 형식이 올바르지 않아요")
    kind = str(body.get("type", ""))

    with LOCK:
        room = _find(code)
        if not room:
            return _err("방이 닫혔어요", 404)
        m = _member(room, body.get("mid"))
        if not m:
            return _err("입장 정보가 만료됐어요", 401)

        handler = ACTIONS.get(kind)
        if not handler:
            return _err("알 수 없는 동작이에요")
        return handler(room, m, body)


def _a_ping(room, m, b):
    return jsonify({"ok": True, "t": _now()})


def _a_move(room, m, b):
    if not _allow(m, "move", 8, 12):
        return jsonify({"ok": True, "skipped": True})
    if m.seat < 0:
        if room.theme == "dreamcore":
            m.x = _num(b.get("x"), -120, 120, m.x)
            m.z = _num(b.get("z"), -120, 120, m.z)
            m.zone = "lounge" if (m.z > 28.8 and abs(m.x) <= 22) else "theater"
        elif room.theme == "allianz":
            m.x = _num(b.get("x"), -150, 150, m.x)
            m.z = _num(b.get("z"), -105, 385, m.z)
            m.zone = "lounge" if m.z >= 100.0 else "theater"
        else:
            m.x = _num(b.get("x"), -22, 22, m.x)
            m.z = _num(b.get("z"), -24, 54, m.z)
            m.zone = "lounge" if (m.z > 28.8 and abs(m.x) <= 22) else "theater"
    m.ry = _num(b.get("ry"), -7, 7, m.ry)
    m.hp = _num(b.get("hp"), -1.5, 1.5, m.hp)
    _broadcast(room, "move", {"uid": m.uid, "x": round(m.x, 2), "z": round(m.z, 2),
                              "ry": round(m.ry, 2), "hp": round(m.hp, 2),
                              "mv": bool(b.get("mv"))}, skip_mid=m.mid)
    return jsonify({"ok": True})


def _a_jump(room, m, b):
    if not _allow(m, "jump", 3, 6):
        return jsonify({"ok": True, "skipped": True})
    if m.seat >= 0:
        return jsonify({"ok": True, "skipped": True})
    _broadcast(room, "jump", {"uid": m.uid}, skip_mid=m.mid)
    return jsonify({"ok": True})


def _a_voice(room, m, b):
    if not _allow(m, "voice", 4, 12):
        return jsonify({"ok": True, "skipped": True})
    if "zone" in b and b.get("zone") in ("theater", "lounge"):
        m.zone = b["zone"]
    if "mic" in b:
        m.mic = bool(b.get("mic"))
    _broadcast(room, "voice", {"uid": m.uid, "zone": m.zone, "mic": m.mic})
    return jsonify({"ok": True})


def _a_sit(room, m, b):
    try:
        seat = int(b.get("seat"))
    except (TypeError, ValueError):
        return _err("좌석 번호가 올바르지 않아요")
    if not (0 <= seat < SEAT_COUNT):
        return _err("없는 좌석이에요")
    holder = room.seat_map().get(seat)
    if holder and holder != m.uid:
        return _err("이미 다른 사람이 앉아 있어요", 409)
    m.seat = seat
    m.zone = "lounge" if seat >= THEATER_SEAT_COUNT else "theater"
    m.ry = _num(b.get("ry"), -7, 7, m.ry)
    _broadcast(room, "seat", {"uid": m.uid, "seat": seat, "ry": round(m.ry, 2)})
    return jsonify({"ok": True})


def _a_stand(room, m, b):
    if m.seat >= 0:
        m.seat = -1
        m.x = _num(b.get("x"), -22, 22, m.x)
        m.z = _num(b.get("z"), -24, 54, m.z)
        m.zone = "lounge" if m.z > 28.8 else "theater"
        _broadcast(room, "seat", {"uid": m.uid, "seat": -1, "x": round(m.x, 2), "z": round(m.z, 2)})
    return jsonify({"ok": True})


def _a_chat(room, m, b):
    if not _allow(m, "chat", 0.8, 4):
        return _err("조금만 천천히 보내 주세요", 429)
    text = _clean(b.get("text"), 200)
    if not text:
        return jsonify({"ok": True})
    msg = {"uid": m.uid, "name": m.name, "text": text, "at": _now()}
    room.chat.append(msg)
    del room.chat[:-CHAT_KEEP]
    _broadcast(room, "chat", msg)
    return jsonify({"ok": True})


def _a_react(room, m, b):
    if not _allow(m, "react", 2, 6):
        return jsonify({"ok": True, "skipped": True})
    e = b.get("emoji")
    if e not in EMOJIS:
        return _err("쓸 수 없는 반응이에요")
    _broadcast(room, "react", {"uid": m.uid, "emoji": e})
    return jsonify({"ok": True})


def _need_control(room, m):
    if not _can_control(room, m):
        return _err("이 방은 방장만 조작할 수 있어요", 403)
    return None


def _a_load(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    media, err = _clean_media(b)
    if err:
        return _err(err)
    room.media_v += 1
    media["v"] = room.media_v
    media["by"] = m.uid
    room.deck = None
    room.swarm.clear()
    room.media = media
    room.play = {"playing": False, "pos": media.get("start", 0.0), "ref": _now(), "rate": 1.0}
    room.sub = None                                # 새 영상에 옛 자막은 맞지 않습니다
    _broadcast(room, "media", {"media": media, "play": room.play, "sub": None, "t": _now()})
    return jsonify({"ok": True})


def _a_unload(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    room.media = None
    room.deck = None
    room.swarm.clear()
    room.sub = None
    room.play = {"playing": False, "pos": 0.0, "ref": _now(), "rate": 1.0}
    _broadcast(room, "media", {"media": None, "play": room.play, "sub": None, "t": _now()})
    return jsonify({"ok": True})


def _playback(room, m, b, mode):
    bad = _need_control(room, m)
    if bad:
        return bad
    if not room.media:
        return _err("먼저 영상을 골라 주세요")
    if not _allow(m, "play", 4, 8):
        return _err("조작이 너무 빨라요", 429)
    pos = _num(b.get("pos"), 0, 86400 * 2, _expected(room))
    p = room.play
    if mode == "play":
        p.update(playing=True, pos=pos, ref=_now())
    elif mode == "pause":
        p.update(playing=False, pos=pos, ref=_now())
    elif mode == "seek":
        p.update(pos=pos, ref=_now())
    elif mode == "rate":
        rate = _num(b.get("rate"), 0.25, 2.0, 1.0)
        # 배속을 바꾸기 직전까지의 위치를 고정해 두어야 위치가 튀지 않습니다
        p.update(pos=_expected(room), ref=_now(), rate=rate)
    _broadcast(room, "play", {"play": dict(p), "by": m.uid, "mode": mode, "t": _now()})
    return jsonify({"ok": True, "t": _now()})


def _a_ended(room, m, b):
    # 누구든 "끝났어요" 를 알려 올 수 있습니다. 실제 위치가 끝에 닿았을 때만 받아줍니다.
    p = room.play
    if not room.media or not p["playing"]:
        return jsonify({"ok": True})
    pos = _num(b.get("pos"), 0, 86400 * 2, 0.0)
    if pos >= _expected(room) - 5:
        p.update(playing=False, pos=pos, ref=_now())
        _broadcast(room, "play", {"play": dict(p), "by": m.uid, "mode": "ended", "t": _now()})
    return jsonify({"ok": True})


def _a_sub(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    cues, err = _clean_cues(b.get("cues"))
    if err:
        return _err(err)
    room.sub_v += 1
    room.sub = {"name": _clean(b.get("name"), 120) or "자막", "v": room.sub_v, "by": m.uid,
                "offset": _num(b.get("offset"), -600, 600, 0.0), "cues": cues}
    _broadcast(room, "sub", {"name": room.sub["name"], "v": room.sub_v, "by": m.uid,
                             "offset": room.sub["offset"], "count": len(cues)})
    return jsonify({"ok": True, "v": room.sub_v})


def _a_subclear(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    room.sub = None
    _broadcast(room, "sub", None)
    return jsonify({"ok": True})


def _a_suboffset(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    if room.sub:
        room.sub["offset"] = _num(b.get("offset"), -600, 600, 0.0)
        _broadcast(room, "suboffset", {"v": room.sub["v"], "offset": room.sub["offset"]})
    return jsonify({"ok": True})


def _host_only(room, m):
    if room.host_mid != m.mid:
        return _err("방장만 할 수 있어요", 403)
    return None


def _a_settings(room, m, b):
    host_fields = any(k in b for k in ("control", "title", "public"))
    if host_fields:
        bad = _host_only(room, m)
        if bad:
            return bad
    elif "theme" in b:
        if room.control == "host":
            bad = _host_only(room, m)
            if bad:
                return bad
    else:
        bad = _host_only(room, m)
        if bad:
            return bad
    if b.get("control") in CONTROLS:
        room.control = b["control"]
    if "title" in b:
        room.title = _clean(b.get("title"), 40) or room.title
    if "public" in b:
        room.public = bool(b["public"])
    raw_th = str(b.get("theme") or "").strip()
    if raw_th.startswith("custom:"):
        try:
            ct_id = int(raw_th.split(":", 1)[1])
            cspec = _load_custom_theater_by_id(ct_id, bump_use=True)
        except Exception:
            cspec = None
        if cspec:
            room.theme = "custom"
            room.custom_theater = cspec
    elif raw_th in THEMES:
        room.theme = raw_th
        if raw_th != "custom":
            room.custom_theater = None
    _broadcast(room, "settings", {
        "control": room.control, "title": room.title,
        "public": room.public, "theme": room.theme,
        "custom_theater": dict(room.custom_theater) if room.custom_theater else None,
    })
    return jsonify({"ok": True})


def _a_kick(room, m, b):
    bad = _host_only(room, m)
    if bad:
        return bad
    target = room.by_uid(str(b.get("uid", "")))
    if not target or target.mid == m.mid:
        return _err("내보낼 수 없는 대상이에요")
    if target.cid:
        room.banned.add(target.cid)
    _remove_member(room, target, "kick")
    return jsonify({"ok": True})


def _a_transfer(room, m, b):
    bad = _host_only(room, m)
    if bad:
        return bad
    target = room.by_uid(str(b.get("uid", "")))
    if not target:
        return _err("넘길 사람을 찾을 수 없어요")
    room.host_mid = target.mid
    _broadcast(room, "host", {"uid": target.uid})
    return jsonify({"ok": True})


def _a_seatall(room, m, b):
    """방장이 '모두 자리에 앉히기' 를 눌렀을 때. 빈 좌석을 앞줄부터 채웁니다."""
    bad = _host_only(room, m)
    if bad:
        return bad
    taken = set(room.seat_map())
    is_vip = (room.theme == "chanel")
    is_ms  = (room.theme == "mallsoft")
    is_tp  = (room.theme in ("twinpeaks", "poolcore", "kdept89", "kmart90"))
    cap = 30 if is_vip else (32 if is_ms else (24 if is_tp else THEATER_SEAT_COUNT))
    cols = 6 if is_vip else (8 if (is_ms or is_tp) else SEAT_COLS)
    mid_r = 2 if is_vip else (1 if (is_ms or is_tp) else 7)
    free = [s for s in range(cap) if s not in taken]
    # 명당 구역(중앙 열·중앙 좌석)부터 먼저 채우도록 정렬
    free.sort(key=lambda s: (abs((s // cols) - mid_r), abs((s % cols) - (cols - 1) / 2.0)))
    for mem in room.members.values():
        if mem.seat < 0 and free:
            mem.seat = free.pop(0)
            mem.ry = 0.0
            _broadcast(room, "seat", {"uid": mem.uid, "seat": mem.seat, "ry": 0, "forced": True})
    return jsonify({"ok": True})


def _a_rtc(room, m, b):
    """파일 영상을 연 사람 ↔ 보는 사람 사이의 WebRTC 연결 신호를 전달만 합니다.
    영상 자체는 서버를 지나가지 않고 두 브라우저가 직접 주고받습니다."""
    if not _allow(m, "rtc", 40, 240):
        return jsonify({"ok": True, "skipped": True})
    kind = b.get("kind")
    if kind not in RTC_KINDS:
        return _err("알 수 없는 연결 신호예요")
    target = room.by_uid(str(b.get("to", "")))
    if not target or target.mid == m.mid:
        return _err("상대가 방에 없어요", 404)
    data = b.get("data")
    if data is not None and len(json.dumps(data, ensure_ascii=False)) > RTC_MAX_BYTES:
        return _err("연결 신호가 너무 커요", 413)
    _send_to(target, "rtc", {"from": m.uid, "kind": kind, "v": int(_num(b.get("v"), 0, 1e9, 0)),
                             "data": data})
    return jsonify({"ok": True})


def _a_source(room, m, b):
    """파일 영상을 다른 사람들에게 보내 줄 사람(보내는 쪽)을 정합니다.
    처음엔 파일을 연 사람이 보내는 쪽입니다. 그 사람이 나가면, 같은 파일을 가진 다른 사람이 이어받습니다."""
    media = room.media
    if not media or media.get("kind") != "file":
        return jsonify({"ok": False})
    if int(_num(b.get("v"), 0, 1e9, -1)) != media.get("v"):
        return jsonify({"ok": False})
    cur = room.by_uid(str(media.get("by") or ""))
    if cur and cur.mid != m.mid:
        return jsonify({"ok": False, "by": cur.uid})            # 이미 보내는 사람이 있어요
    media["by"] = m.uid
    _broadcast(room, "source", {"v": media["v"], "uid": m.uid})
    return jsonify({"ok": True})


def _a_close(room, m, b):
    bad = _host_only(room, m)
    if bad:
        return bad
    _close_room(room, "deleted")
    return jsonify({"ok": True})




# ──────────────────────────── 프레젠테이션 (PPTX · PDF · HWP · HWPX · 이미지) ────────────────────────────

@bp.route("/api/watch/<code>/slides/upload", methods=["POST"])
def upload_slides(code):
    room = _find(code)
    if not room:
        return _err("방을 찾을 수 없어요", 404)
    mid = request.form.get("mid", "")
    m = _member(room, mid)
    if not m:
        return _err("입장 정보가 만료됐어요", 401)
    bad = _need_control(room, m)
    if bad:
        return bad
    if not _allow(m, "slides", 0.5, 3):
        return _err("잠시 뒤 다시 올려 주세요", 429)

    raw_files = request.files.getlist("files") or request.files.getlist("file")
    if not raw_files:
        return _err("업로드할 파일을 골라 주세요")

    file_tuples = []
    for fs in raw_files:
        if not fs or not fs.filename:
            continue
        data = fs.read()
        if data:
            file_tuples.append((fs.filename, data))
    if not file_tuples:
        return _err("파일 내용을 읽지 못했어요")

    try:
        deck = parse_presentation(file_tuples)
    except ValueError as e:
        return _err(str(e), 400)
    except Exception as e:
        return _err("파일을 분석하지 못했어요 (%s)" % (str(e)[:120] or "형식 오류"), 400)

    room.media_v += 1
    room.swarm.clear()
    room.deck = deck
    media = {
        "kind": "slides",
        "v": room.media_v,
        "by": m.uid,
        "deck_id": deck["deck_id"],
        "mode": deck["mode"],
        "format": deck["format"],
        "title": deck["title"],
        "total": deck["total"],
        "page": 1,
        "w": deck.get("w", 1280),
        "h": deck.get("h", 720),
    }
    room.media = media
    room.play = {"playing": False, "pos": 0.0, "ref": _now(), "rate": 1.0}
    room.sub = None
    _broadcast(room, "media", {"media": media, "play": room.play, "sub": None, "t": _now()})
    return jsonify({"ok": True, "media": media})


@bp.route("/api/watch/<code>/slides/<deck_id>/manifest", methods=["GET"])
def slides_manifest(code, deck_id):
    room = _find(code)
    if not room or not room.deck or room.deck.get("deck_id") != deck_id:
        return _err("발표 자료를 찾을 수 없어요", 404)
    d = room.deck
    out = {
        "deck_id": d["deck_id"],
        "mode": d["mode"],
        "format": d["format"],
        "title": d["title"],
        "total": d["total"],
        "w": d.get("w", 1280),
        "h": d.get("h", 720),
        "slides": d.get("slides", []),
        "asset_base": "/api/watch/%s/slides/%s/asset/" % (room.code, d["deck_id"]),
    }
    if d["mode"] == "pdf":
        out["pdf_url"] = out["asset_base"] + "doc.pdf"
    return jsonify(out)


@bp.route("/api/watch/<code>/slides/<deck_id>/asset/<asset_id>", methods=["GET"])
def slides_asset(code, deck_id, asset_id):
    room = _find(code)
    if not room or not room.deck or room.deck.get("deck_id") != deck_id:
        return "not found", 404
    item = (room.deck.get("assets") or {}).get(asset_id)
    if not item:
        return "not found", 404
    data, mime = item
    return Response(data, mimetype=mime, headers={"Cache-Control": "private, max-age=3600"})


def _a_slide(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    media = room.media
    if not media or media.get("kind") != "slides":
        return _err("진행 중인 발표 자료가 없어요")
    if not _allow(m, "slide", 8, 16):
        return _err("조작이 너무 빨라요", 429)
    total = max(1, int(media.get("total") or 1))
    page = int(_num(b.get("page"), 1, total, media.get("page", 1)))
    media["page"] = page
    _broadcast(room, "slide", {"v": media["v"], "page": page, "total": total, "by": m.uid})
    return jsonify({"ok": True, "page": page, "total": total})


def _a_slide_meta(room, m, b):
    media = room.media
    if not media or media.get("kind") != "slides":
        return jsonify({"ok": True})
    if b.get("v") and int(_num(b.get("v"), 0, 1e9, 0)) != media.get("v"):
        return jsonify({"ok": True})
    total = int(_num(b.get("total"), 1, 500, 0))
    if total > 0 and total != media.get("total"):
        media["total"] = total
        if room.deck:
            room.deck["total"] = total
        if media.get("page", 1) > total:
            media["page"] = total
        _broadcast(room, "slide", {"v": media["v"], "page": media["page"], "total": total, "by": m.uid})
    return jsonify({"ok": True, "total": media.get("total", 1)})




# ──────────────────────────── 라운지 LP 바 배경 음악 (상영관과 완전 분리) ────────────────────────────

def _lp_expected(lm, at=None):
    if not lm:
        return 0.0
    at = _now() if at is None else at
    if not lm.get("playing"):
        return float(lm.get("pos", 0.0))
    return max(0.0, float(lm.get("pos", 0.0)) + (at - float(lm.get("ref", at))))


def _a_lp_load(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    if not _allow(m, "lp", 2, 6):
        return _err("잠시 뒤 다시 시도해 주세요", 429)
    vid = str(b.get("id", "")).strip()
    if not YT_ID_RE.match(vid):
        return _err("올바른 유튜브 주소나 영상 ID가 아니에요")
    start = _num(b.get("start"), 0, 86400 * 2, 0.0)
    title = _clean(b.get("title"), 120) or "라운지 LP 음악"
    room.lounge_music_v += 1
    room.lounge_music = {
        "v": room.lounge_music_v,
        "id": vid,
        "title": title,
        "playing": True,
        "pos": start,
        "ref": _now(),
        "by": m.uid,
    }
    _broadcast(room, "lounge_music", {"music": dict(room.lounge_music), "by": m.uid, "t": _now()})
    return jsonify({"ok": True, "music": dict(room.lounge_music)})


def _a_lp_play(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    lm = room.lounge_music
    if not lm:
        return _err("먼저 라운지 LP 바에서 곡을 골라 주세요")
    pos = _num(b.get("pos"), 0, 86400 * 2, _lp_expected(lm))
    lm["playing"] = True
    lm["pos"] = pos
    lm["ref"] = _now()
    _broadcast(room, "lounge_music", {"music": dict(lm), "by": m.uid, "t": _now()})
    return jsonify({"ok": True})


def _a_lp_pause(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    lm = room.lounge_music
    if not lm:
        return jsonify({"ok": True})
    pos = _num(b.get("pos"), 0, 86400 * 2, _lp_expected(lm))
    lm["playing"] = False
    lm["pos"] = pos
    lm["ref"] = _now()
    _broadcast(room, "lounge_music", {"music": dict(lm), "by": m.uid, "t": _now()})
    return jsonify({"ok": True})


def _a_lp_stop(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    room.lounge_music = None
    _broadcast(room, "lounge_music", {"music": None, "by": m.uid, "t": _now()})
    return jsonify({"ok": True})




def _a_start_screening(room, m, b):
    bad = _host_only(room, m)
    if bad:
        return bad
    if not room.schedule:
        return _err("예약된 상영회가 없어요")
    if room.schedule.get('started'):
        return jsonify({"ok": True, "already": True})
    _trigger_screening_start(room, _now())
    return jsonify({"ok": True, "schedule": dict(room.schedule)})


def _a_swarm(room, m, b):
    """P2P 스웜(분산 릴레이) 참여/이탈 등록. 시청자들끼리 블록을 서로 나눠 받아 발신자 업로드를 ~1배로 줄입니다."""
    if not _allow(m, "swarm", 6, 16):
        return jsonify({"ok": True, "peers": sorted(room.swarm)})
    media = room.media
    v = int(_num(b.get("v"), 0, 1e9, 0))
    if not media or media.get("kind") != "file" or v != media.get("v"):
        return jsonify({"ok": True, "peers": []})
    on = bool(b.get("on"))
    changed = False
    if on:
        if m.uid != media.get("by") and m.uid not in room.swarm:
            room.swarm.add(m.uid)
            changed = True
    else:
        if m.uid in room.swarm:
            room.swarm.discard(m.uid)
            changed = True
    peers = sorted(room.swarm)
    if changed:
        _broadcast(room, "swarm", {"v": media["v"], "peers": peers})
    return jsonify({"ok": True, "peers": peers})


_POSTER_SLOTS = ("ch_l1", "ch_l2", "ch_r1", "ch_r2", "op_l1", "op_r1", "lg_l", "lg_r")


def _a_poster(room, m, b):
    bad = _need_control(room, m)
    if bad:
        return bad
    slot = str(b.get("slot") or "").strip()
    if slot not in _POSTER_SLOTS:
        return _err("올바른 포스터 액자가 아니에요")
    tid = int(_num(b.get("tmdb_id"), 0, 10_000_000, 0))
    if tid <= 0:
        room.posters.pop(slot, None)
        _broadcast(room, "poster", {"slot": slot, "poster": None, "by": m.uid})
        return jsonify({"ok": True, "slot": slot, "poster": None})
    title = _clean(b.get("title"), 80) or "MOVIE"
    sub = _clean(b.get("sub"), 80)
    entry = {"tmdb_id": tid, "title": title, "sub": sub}
    room.posters[slot] = entry
    _broadcast(room, "poster", {"slot": slot, "poster": dict(entry), "by": m.uid})
    return jsonify({"ok": True, "slot": slot, "poster": dict(entry)})




# ──────────────────────────── 35mm 영사기사 & 라이브 즉흥 연주 (v301) ────────────────────────────
_PROJ_MODES = ("digital", "35mm", "16mm", "vhs", "noir")
_PROJ_MASKS = ("none", "2.39", "1.85", "1.33")
_SCORE_INSTS = ("piano", "pad", "strings", "bell")


def _a_proj_set(room, m, b):
    if room.control == "host":
        bad = _host_only(room, m)
        if bad:
            return bad
    if not _allow(m, "proj", 8, 12):
        return jsonify({"ok": True, "skipped": True})
    p = room.projection
    mode = str(b.get("mode") or p["mode"])
    if mode in _PROJ_MODES:
        p["mode"] = mode
    if "grain" in b:
        p["grain"] = round(_num(b.get("grain"), 0.0, 1.0, p["grain"]), 3)
    if "jitter" in b:
        p["jitter"] = round(_num(b.get("jitter"), 0.0, 1.0, p["jitter"]), 3)
    if "vignette" in b:
        p["vignette"] = round(_num(b.get("vignette"), 0.0, 1.0, p["vignette"]), 3)
    if "focus" in b:
        p["focus"] = round(_num(b.get("focus"), 0.0, 1.0, p["focus"]), 3)
    mask = str(b.get("mask") or p["mask"])
    if mask in _PROJ_MASKS:
        p["mask"] = mask
    _broadcast(room, "projection", dict(p))
    return jsonify({"ok": True, "projection": dict(p)})


def _a_proj_cue(room, m, b):
    if room.control == "host":
        bad = _host_only(room, m)
        if bad:
            return bad
    if not _allow(m, "proj_cue", 1.5, 3):
        return jsonify({"ok": True, "skipped": True})
    _broadcast(room, "proj_cue", {"by": m.name, "at": _now()})
    return jsonify({"ok": True})


def _a_score_note(room, m, b):
    if not _allow(m, "score", 20, 32):
        return jsonify({"ok": True, "skipped": True})
    note = int(_num(b.get("note"), 36, 96, 60))
    inst = str(b.get("inst") or "piano")
    if inst not in _SCORE_INSTS:
        inst = "piano"
    vel = round(_num(b.get("vel"), 0.05, 1.0, 0.72), 2)
    dur = round(_num(b.get("dur"), 0.1, 4.0, 1.1), 2)
    _broadcast(room, "score_note", {
        "uid": m.uid, "by": m.name, "note": note, "inst": inst, "vel": vel, "dur": dur,
    }, skip_mid=m.mid)
    return jsonify({"ok": True})


# ──────────────────────────── 시네마 아키텍트: 유저 제작 3D 상영관 (v301) ────────────────────────────
_CT_TABLE_READY = False
_CT_LOCK = threading.Lock()
_CT_SHELLS = ("blank", "enclosed", "openair", "dome")
_CT_FLOORS = ("carpet", "walnut", "marble", "grass", "aqua", "chevron")
_CT_WALLS  = ("plaster", "brick", "velvet", "aqua_glass", "metal")
_CT_SKIES  = ("dark", "frutiger", "night", "dreamcore", "space")
_CT_SEATS  = ("classic", "tulip", "command", "bistro")
_CT_MOODS  = ("warm", "aqua", "crimson", "neon", "emerald")
_CT_PROPS  = ("bubbles", "aquarium", "neon_arches", "trees", "candles")


def _ensure_custom_theaters_table():
    global _CT_TABLE_READY
    if _CT_TABLE_READY:
        return
    with _CT_LOCK:
        if _CT_TABLE_READY:
            return
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS custom_theaters (
                      id          SERIAL PRIMARY KEY,
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      author_name TEXT NOT NULL,
                      name        TEXT NOT NULL,
                      description TEXT NOT NULL DEFAULT '',
                      config      JSONB NOT NULL,
                      is_public   BOOLEAN NOT NULL DEFAULT true,
                      use_count   INTEGER NOT NULL DEFAULT 0,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    CREATE TABLE IF NOT EXISTS custom_theater_likes (
                      theater_id  INTEGER NOT NULL REFERENCES custom_theaters(id) ON DELETE CASCADE,
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                      PRIMARY KEY (theater_id, user_id)
                    );
                    CREATE INDEX IF NOT EXISTS idx_custom_theaters_pub ON custom_theaters (updated_at DESC) WHERE is_public = true;
                    CREATE INDEX IF NOT EXISTS idx_custom_theaters_user ON custom_theaters (user_id, updated_at DESC);
                    """
                )
            conn.commit()
        _CT_TABLE_READY = True


def _sanitize_hex(val, fallback):
    s = str(val or "").strip()
    if re.match(r"^#[0-9a-fA-F]{6}$", s):
        return s.lower()
    return fallback


_CT_PARTS = ("block", "wall", "slab", "pillar", "arch", "glass", "stair", "beam", "neon", "seat", "bubble", "aquarium", "tree", "lamp")


def _sanitize_custom_config(raw):
    d = raw if isinstance(raw, dict) else {}
    props = [str(p) for p in (d.get("props") or []) if str(p) in _CT_PROPS][:5]
    clean_blocks = []
    for row in (d.get("blocks") or [])[:1200]:
        if isinstance(row, (list, tuple)) and len(row) >= 6:
            pt = str(row[0])
            if pt not in _CT_PARTS:
                continue
            bx = round(_num(row[1], -40, 40, 0), 2)
            by = round(_num(row[2], 8, 36, 10.7), 2)
            bz = round(_num(row[3], -32, 36, 0), 2)
            rot = int(_num(row[4], 0, 3, 0)) % 4
            mid = re.sub(r"[^a-zA-Z0-9_]", "", str(row[5]))[:24] or "st_mrb_wht"
            clean_blocks.append([pt, bx, by, bz, rot, mid])
    return {
        "shell": d.get("shell") if d.get("shell") in _CT_SHELLS else "enclosed",
        "floor": d.get("floor") if d.get("floor") in _CT_FLOORS else "carpet",
        "wall": d.get("wall") if d.get("wall") in _CT_WALLS else "plaster",
        "sky": d.get("sky") if d.get("sky") in _CT_SKIES else "dark",
        "seat": d.get("seat") if d.get("seat") in _CT_SEATS else "classic",
        "mood": d.get("mood") if d.get("mood") in _CT_MOODS else "warm",
        "accent": _sanitize_hex(d.get("accent"), "#38bdf8"),
        "seatColor": _sanitize_hex(d.get("seatColor"), "#8c2d3b"),
        "brightness": round(_num(d.get("brightness"), 0.4, 1.8, 1.0), 2),
        "props": props,
        "blocks": clean_blocks,
    }


def _a_arch_sync(room, m, b):
    if room.control == "host":
        bad = _host_only(room, m)
        if bad:
            return bad
    if not _allow(m, "arch", 24, 40):
        return jsonify({"ok": True, "skipped": True})
    op = str(b.get("op") or "")
    if op not in ("add", "del", "paint", "clear", "env"):
        return _err("알 수 없는 건축 동작이에요")
    payload = {"op": op, "uid": m.uid}
    if op in ("add", "del") and isinstance(b.get("block"), dict):
        bl = b["block"]
        payload["block"] = {
            "part": str(bl.get("part") or "block")[:16],
            "x": round(_num(bl.get("x"), -40, 40, 0), 2),
            "y": round(_num(bl.get("y"), 8, 36, 10.7), 2),
            "z": round(_num(bl.get("z"), -32, 36, 0), 2),
            "rot": int(_num(bl.get("rot"), 0, 3, 0)) % 4,
            "matId": re.sub(r"[^a-zA-Z0-9_]", "", str(bl.get("matId") or "st_mrb_wht"))[:24],
        }
    elif op == "paint":
        payload["x"] = round(_num(b.get("x"), -40, 40, 0), 2)
        payload["y"] = round(_num(b.get("y"), 8, 36, 10.7), 2)
        payload["z"] = round(_num(b.get("z"), -32, 36, 0), 2)
        payload["matId"] = re.sub(r"[^a-zA-Z0-9_]", "", str(b.get("matId") or "st_mrb_wht"))[:24]
    elif op == "env":
        sky = str(b.get("sky") or "dark")
        payload["sky"] = sky if sky in _CT_SKIES else "dark"
        payload["brightness"] = round(_num(b.get("brightness"), 0.4, 1.8, 1.0), 2)
    _broadcast(room, "arch_sync", payload, skip_mid=m.mid)
    return jsonify({"ok": True})


def _load_custom_theater_by_id(ct_id, bump_use=False):
    _ensure_custom_theaters_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, author_name, name, description, config, is_public, user_id FROM custom_theaters WHERE id = %s",
                (int(ct_id),),
            )
            row = cur.fetchone()
            if not row:
                return None
            if bump_use:
                cur.execute("UPDATE custom_theaters SET use_count = use_count + 1 WHERE id = %s", (int(ct_id),))
                conn.commit()
    cfg = row[4] if isinstance(row[4], dict) else json.loads(row[4] or "{}")
    return {
        "id": int(row[0]),
        "author": str(row[1] or "시네필"),
        "name": str(row[2] or "커스텀 상영관"),
        "description": str(row[3] or ""),
        "config": _sanitize_custom_config(cfg),
    }


@bp.route("/api/watch/custom-theaters", methods=["GET"])
def api_custom_theaters_list():
    _ensure_custom_theaters_table()
    me = session.get("user_id")
    tab = (request.args.get("tab") or "public").strip().lower()
    sort = (request.args.get("sort") or "popular").strip().lower()
    if tab == "mine" and not me:
        return jsonify({"ok": True, "logged_in": False, "items": []})
    with _db_conn() as conn:
        with conn.cursor() as cur:
            order_sql = "like_cnt DESC, c.use_count DESC, c.updated_at DESC" if sort == "popular" else "c.updated_at DESC"
            if tab == "mine":
                cur.execute(
                    f"""
                    SELECT c.id, c.user_id, c.author_name, c.name, c.description, c.config, c.is_public, c.use_count,
                           (SELECT COUNT(*)::int FROM custom_theater_likes l WHERE l.theater_id = c.id) AS like_cnt
                    FROM custom_theaters c
                    WHERE c.user_id = %s
                    ORDER BY {order_sql}
                    LIMIT 40
                    """,
                    (int(me),),
                )
            else:
                cur.execute(
                    f"""
                    SELECT c.id, c.user_id, c.author_name, c.name, c.description, c.config, c.is_public, c.use_count,
                           (SELECT COUNT(*)::int FROM custom_theater_likes l WHERE l.theater_id = c.id) AS like_cnt
                    FROM custom_theaters c
                    WHERE c.is_public = true
                    ORDER BY {order_sql}
                    LIMIT 50
                    """
                )
            rows = cur.fetchall()
            liked_set = set()
            if me and rows:
                tids = [int(r[0]) for r in rows]
                cur.execute(
                    "SELECT theater_id FROM custom_theater_likes WHERE user_id = %s AND theater_id = ANY(%s)",
                    (int(me), tids),
                )
                liked_set = {int(r[0]) for r in cur.fetchall()}
    items = []
    for r in rows:
        cid = int(r[0])
        cfg = r[5] if isinstance(r[5], dict) else json.loads(r[5] or "{}")
        items.append({
            "id": cid,
            "author_id": int(r[1]),
            "author": str(r[2]),
            "name": str(r[3]),
            "description": str(r[4] or ""),
            "config": _sanitize_custom_config(cfg),
            "is_public": bool(r[6]),
            "use_count": int(r[7] or 0),
            "like_count": int(r[8] or 0),
            "liked": cid in liked_set,
            "is_owner": bool(me and int(me) == int(r[1])),
        })
    return jsonify({"ok": True, "logged_in": bool(me), "items": items})


@bp.route("/api/watch/custom-theaters", methods=["POST"])
def api_custom_theaters_create():
    uid = session.get("user_id")
    if not uid:
        return _err("상영관을 저장하려면 로그인이 필요합니다", 401)
    _ensure_custom_theaters_table()
    body = request.get_json(silent=True) or {}
    name = _clean(body.get("name"), 36)
    if len(name) < 2:
        return _err("상영관 이름을 2자 이상 입력해 주세요", 400)
    desc = _clean(body.get("description"), 120)
    is_public = bool(body.get("is_public", True))
    cfg = _sanitize_custom_config(body.get("config"))
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COALESCE(NULLIF(trim(nickname), ''), NULLIF(trim(name), ''), '시네필') FROM users WHERE id = %s", (int(uid),))
            urow = cur.fetchone()
            author = str(urow[0]) if urow else "시네필"
            cur.execute("SELECT COUNT(*)::int FROM custom_theaters WHERE user_id = %s", (int(uid),))
            cnt = int((cur.fetchone() or [0])[0] or 0)
            if cnt >= 20:
                return _err("커스텀 상영관은 계정당 최대 20개까지 만들 수 있습니다", 400)
            cur.execute(
                "INSERT INTO custom_theaters (user_id, author_name, name, description, config, is_public) VALUES (%s, %s, %s, %s, %s::jsonb, %s) RETURNING id",
                (int(uid), author, name, desc, json.dumps(cfg, ensure_ascii=False), is_public),
            )
            cid = int(cur.fetchone()[0])
        conn.commit()
    return jsonify({"ok": True, "id": cid, "name": name, "author": author, "config": cfg}), 201


@bp.route("/api/watch/custom-theaters/<int:ct_id>", methods=["PUT"])
def api_custom_theaters_update(ct_id):
    uid = session.get("user_id")
    if not uid:
        return _err("수정하려면 로그인이 필요합니다", 401)
    _ensure_custom_theaters_table()
    body = request.get_json(silent=True) or {}
    name = _clean(body.get("name"), 36)
    if len(name) < 2:
        return _err("상영관 이름을 2자 이상 입력해 주세요", 400)
    desc = _clean(body.get("description"), 120)
    is_public = bool(body.get("is_public", True))
    cfg = _sanitize_custom_config(body.get("config"))
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE custom_theaters SET name=%s, description=%s, config=%s::jsonb, is_public=%s, updated_at=now() "
                "WHERE id=%s AND user_id=%s RETURNING author_name",
                (name, desc, json.dumps(cfg, ensure_ascii=False), is_public, ct_id, int(uid)),
            )
            row = cur.fetchone()
            if not row:
                return _err("수정할 권한이 없거나 상영관이 존재하지 않습니다", 404)
        conn.commit()
    return jsonify({"ok": True, "id": ct_id, "name": name, "author": str(row[0]), "config": cfg})


@bp.route("/api/watch/custom-theaters/<int:ct_id>", methods=["DELETE"])
def api_custom_theaters_delete(ct_id):
    uid = session.get("user_id")
    if not uid:
        return _err("로그인이 필요합니다", 401)
    _ensure_custom_theaters_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM custom_theaters WHERE id = %s AND user_id = %s", (ct_id, int(uid)))
            if cur.rowcount == 0:
                return _err("삭제할 권한이 없거나 존재하지 않습니다", 404)
        conn.commit()
    return jsonify({"ok": True, "deleted": ct_id})


@bp.route("/api/watch/custom-theaters/<int:ct_id>/like", methods=["POST", "DELETE"])
def api_custom_theaters_like(ct_id):
    uid = session.get("user_id")
    if not uid:
        return _err("로그인이 필요합니다", 401)
    _ensure_custom_theaters_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            if request.method == "POST":
                cur.execute(
                    "INSERT INTO custom_theater_likes (theater_id, user_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (ct_id, int(uid)),
                )
                liked = True
            else:
                cur.execute(
                    "DELETE FROM custom_theater_likes WHERE theater_id = %s AND user_id = %s",
                    (ct_id, int(uid)),
                )
                liked = False
            cur.execute("SELECT COUNT(*)::int FROM custom_theater_likes WHERE theater_id = %s", (ct_id,))
            lc = int((cur.fetchone() or [0])[0] or 0)
        conn.commit()
    return jsonify({"ok": True, "liked": liked, "like_count": lc})


ACTIONS = {
    "ping": _a_ping, "move": _a_move, "jump": _a_jump, "voice": _a_voice, "sit": _a_sit, "stand": _a_stand,
    "chat": _a_chat, "react": _a_react,
    "load": _a_load, "unload": _a_unload,
    "play": lambda r, m, b: _playback(r, m, b, "play"),
    "pause": lambda r, m, b: _playback(r, m, b, "pause"),
    "seek": lambda r, m, b: _playback(r, m, b, "seek"),
    "rate": lambda r, m, b: _playback(r, m, b, "rate"),
    "ended": _a_ended,
    "sub": _a_sub, "subclear": _a_subclear, "suboffset": _a_suboffset,
    "settings": _a_settings, "kick": _a_kick, "transfer": _a_transfer, "seatall": _a_seatall,
    "rtc": _a_rtc, "source": _a_source, "swarm": _a_swarm, "close": _a_close,
    "slide": _a_slide, "slide_meta": _a_slide_meta,
    "lp_load": _a_lp_load, "lp_play": _a_lp_play, "lp_pause": _a_lp_pause, "lp_stop": _a_lp_stop,
    "start_screening": _a_start_screening,
    "poster": _a_poster,
    "proj_set": _a_proj_set, "proj_cue": _a_proj_cue, "score_note": _a_score_note, "arch_sync": _a_arch_sync,
}





# ──────────────────────────── 방 화면 ────────────────────────────

@bp.route("/watch/<code>")
def room_page(code):
    if not CODE_RE.match(code):
        return "방 주소가 올바르지 않아요", 404
    resp = current_app.send_static_file("watchroom/room.html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@bp.route("/shop3d")
def shop3d_page():
    diff = request.args.get("diff", "s1").strip()
    diff = _SHOP_LEGACY_DIFF.get(diff, diff)
    if diff not in _SHOP_CATALOG_META:
        diff = "s1"
    _prewarm_shop_bundle_async(diff, "w185")
    resp = current_app.send_static_file("watchroom/shop3d.html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


# ──────────────────────────── 컷 편집대 (유튜브 비파괴 타임라인 편집 · v429) ────────────────────────────

_CUT_LOCK = threading.Lock()
_CUT_TABLE_READY = False
_CUT_CODE_RE = re.compile(r"^[a-z0-9]{6,12}$")
_CUT_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
_CUT_ASPECTS = ("16:9", "4:3", "1.85:1", "2.39:1", "1:1")
_CUT_TONES = ("none", "bw", "bw_hi", "warm", "cold", "faded")
_CUT_RATES = (0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0)
_CUT_CARD_BGS = ("#000000", "#0d0d10", "#f3f0e8")
_CUT_SUB_POS = ("bottom", "center", "top")
_CUT_SUB_STYLES = ("cinema", "box", "serif")
_CUT_MAX_CLIPS = 60
_CUT_MAX_SUBS = 160
_CUT_MAX_TOTAL_SEC = 600.0
_CUT_MAX_PER_USER = 40


def _ensure_cuts_table():
    global _CUT_TABLE_READY
    if _CUT_TABLE_READY:
        return
    with _CUT_LOCK:
        if _CUT_TABLE_READY:
            return
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS cut_projects (
                      code        TEXT PRIMARY KEY,
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      author_name TEXT NOT NULL,
                      title       TEXT NOT NULL,
                      description TEXT NOT NULL DEFAULT '',
                      parent_code TEXT,
                      total_sec   DOUBLE PRECISION NOT NULL DEFAULT 0,
                      clip_count  INTEGER NOT NULL DEFAULT 0,
                      thumb_vid   TEXT NOT NULL DEFAULT '',
                      config      JSONB NOT NULL,
                      is_public   BOOLEAN NOT NULL DEFAULT true,
                      view_count  INTEGER NOT NULL DEFAULT 0,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    CREATE TABLE IF NOT EXISTS cut_project_likes (
                      cut_code    TEXT NOT NULL REFERENCES cut_projects(code) ON DELETE CASCADE,
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                      PRIMARY KEY (cut_code, user_id)
                    );
                    CREATE INDEX IF NOT EXISTS idx_cut_projects_pub ON cut_projects (updated_at DESC) WHERE is_public = true;
                    CREATE INDEX IF NOT EXISTS idx_cut_projects_user ON cut_projects (user_id, updated_at DESC);
                    """
                )
            conn.commit()
        _CUT_TABLE_READY = True


def _clean_cut_multiline(raw, max_len=160, max_lines=3):
    s = CUE_CTRL.sub("", str(raw or "")).replace("\r\n", "\n").replace("\r", "\n")
    s = s.replace("<", "").replace(">", "")
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in s.split("\n")]
    lines = [ln for ln in lines[:max_lines]]
    return "\n".join(lines).strip()[:max_len]


def _snap_cut_rate(val):
    f = _num(val, 0.25, 2.0, 1.0)
    return min(_CUT_RATES, key=lambda r: abs(r - f))


def _sanitize_cut_config(raw):
    d = raw if isinstance(raw, dict) else {}
    aspect = str(d.get("aspect") or "16:9")
    if aspect not in _CUT_ASPECTS:
        aspect = "16:9"
    tone = str(d.get("tone") or "none")
    if tone not in _CUT_TONES:
        tone = "none"
    grain = round(_num(d.get("grain"), 0.0, 0.35, 0.0), 2)
    fade_edges = bool(d.get("fadeEdges", False))

    clips_out = []
    total = 0.0
    thumb_vid = ""
    raw_clips = d.get("clips") if isinstance(d.get("clips"), list) else []
    for item in raw_clips:
        if len(clips_out) >= _CUT_MAX_CLIPS:
            break
        if not isinstance(item, dict):
            continue
        rem = _CUT_MAX_TOTAL_SEC - total
        if rem < 0.3:
            break
        kind = str(item.get("kind") or "youtube")
        trans = "fade" if str(item.get("trans") or "cut") == "fade" else "cut"
        if kind == "card":
            dur = round(_num(item.get("dur"), 0.4, min(60.0, rem), 2.0), 1)
            if dur < 0.4:
                continue
            bg = str(item.get("bg") or "#000000").lower()
            if bg not in _CUT_CARD_BGS:
                bg = "#000000"
            clips_out.append({
                "kind": "card",
                "dur": dur,
                "bg": bg,
                "sub": _clean(item.get("sub"), 80),
                "text": _clean_cut_multiline(item.get("text"), 140, 3),
                "trans": trans,
            })
            total = round(total + dur, 2)
        else:
            vid = parse_youtube_url(item.get("vid") or item.get("url") or "")
            if not vid or not YT_ID_RE.match(vid):
                continue
            rate = _snap_cut_rate(item.get("rate"))
            start = round(_num(item.get("start"), 0.0, 43200.0, 0.0), 1)
            max_span = min(600.0, rem * rate)
            end = round(_num(item.get("end"), start + 0.3, start + max_span, start + min(5.0, max_span)), 1)
            if end - start < 0.3:
                continue
            dur = (end - start) / rate
            if dur < 0.25:
                continue
            vol = int(round(_num(item.get("vol"), 0, 100, 100)))
            mute = bool(item.get("mute", False))
            zoom = round(_num(item.get("zoom"), 1.0, 1.8, 1.0), 2)
            clips_out.append({
                "kind": "youtube",
                "vid": vid,
                "title": _clean(item.get("title"), 90) or f"YouTube ({vid})",
                "start": start,
                "end": end,
                "rate": rate,
                "vol": vol,
                "mute": mute,
                "zoom": zoom,
                "trans": trans,
                "note": _clean(item.get("note"), 80),
            })
            if not thumb_vid:
                thumb_vid = vid
            total = round(total + dur, 2)

    subs_out = []
    raw_subs = d.get("subs") if isinstance(d.get("subs"), list) else []
    cap_t = max(total, 0.5)
    for sc in raw_subs:
        if len(subs_out) >= _CUT_MAX_SUBS:
            break
        if not isinstance(sc, dict):
            continue
        text = _clean_cut_multiline(sc.get("text"), 160, 3)
        if not text:
            continue
        t0 = round(_num(sc.get("t0"), 0.0, max(0.0, cap_t - 0.2), 0.0), 1)
        t1 = round(_num(sc.get("t1"), t0 + 0.2, cap_t, min(cap_t, t0 + 2.5)), 1)
        if t1 - t0 < 0.2:
            continue
        pos = str(sc.get("pos") or "bottom")
        if pos not in _CUT_SUB_POS:
            pos = "bottom"
        style = str(sc.get("style") or "cinema")
        if style not in _CUT_SUB_STYLES:
            style = "cinema"
        subs_out.append({"t0": t0, "t1": t1, "text": text, "pos": pos, "style": style})
    subs_out.sort(key=lambda x: (x["t0"], x["t1"]))

    raw_bgm = d.get("bgm") if isinstance(d.get("bgm"), dict) else {}
    bgm_kind = str(raw_bgm.get("kind") or "none")
    bgm_vid = parse_youtube_url(raw_bgm.get("vid") or raw_bgm.get("url") or "") if bgm_kind == "youtube" else None
    if bgm_kind == "youtube" and bgm_vid and YT_ID_RE.match(bgm_vid):
        bgm_offset = round(_num(raw_bgm.get("offset"), 0.0, _CUT_MAX_TOTAL_SEC, 0.0), 1)
        bgm_end = round(_num(raw_bgm.get("endAt"), 0.0, _CUT_MAX_TOTAL_SEC, 0.0), 1)
        if bgm_end > 0 and bgm_end <= bgm_offset:
            bgm_end = 0.0
        bgm_out = {
            "kind": "youtube",
            "vid": bgm_vid,
            "title": _clean(raw_bgm.get("title"), 90) or f"BGM ({bgm_vid})",
            "start": round(_num(raw_bgm.get("start"), 0.0, 43200.0, 0.0), 1),
            "offset": bgm_offset,
            "endAt": bgm_end,
            "vol": int(round(_num(raw_bgm.get("vol"), 0, 100, 55))),
            "loop": bool(raw_bgm.get("loop", True)),
        }
    else:
        bgm_out = {"kind": "none", "vid": "", "title": "", "start": 0.0, "offset": 0.0, "endAt": 0.0, "vol": 55, "loop": True}

    cfg = {
        "v": 1,
        "aspect": aspect,
        "tone": tone,
        "grain": grain,
        "fadeEdges": fade_edges,
        "clips": clips_out,
        "subs": subs_out,
        "bgm": bgm_out,
    }
    return cfg, round(total, 2), thumb_vid


def _new_cut_code():
    return "".join(secrets.choice(_CUT_ALPHABET) for _ in range(8))


def _cut_author_for_uid(cur, uid):
    cur.execute(
        "SELECT COALESCE(NULLIF(trim(nickname), ''), NULLIF(trim(name), ''), '시네필') FROM users WHERE id = %s",
        (int(uid),),
    )
    row = cur.fetchone()
    return str(row[0]) if row else "시네필"


@bp.route("/api/watch/cuts", methods=["GET"])
def api_cuts_list():
    _ensure_cuts_table()
    me = session.get("user_id")
    tab = (request.args.get("tab") or "public").strip().lower()
    sort = (request.args.get("sort") or "recent").strip().lower()
    me_name = ""
    if tab == "mine" and not me:
        return jsonify({"ok": True, "logged_in": False, "user_name": "", "items": []})
    with _db_conn() as conn:
        with conn.cursor() as cur:
            if me:
                me_name = _cut_author_for_uid(cur, me)
            order_sql = "like_cnt DESC, c.view_count DESC, c.updated_at DESC" if sort == "popular" else "c.updated_at DESC"
            if tab == "mine":
                cur.execute(
                    f"""
                    SELECT c.code, c.user_id, c.author_name, c.title, c.description, c.parent_code,
                           c.total_sec, c.clip_count, c.thumb_vid, c.is_public, c.view_count,
                           c.created_at, c.updated_at,
                           (SELECT COUNT(*)::int FROM cut_project_likes l WHERE l.cut_code = c.code) AS like_cnt
                    FROM cut_projects c
                    WHERE c.user_id = %s
                    ORDER BY {order_sql}
                    LIMIT 60
                    """,
                    (int(me),),
                )
            else:
                cur.execute(
                    f"""
                    SELECT c.code, c.user_id, c.author_name, c.title, c.description, c.parent_code,
                           c.total_sec, c.clip_count, c.thumb_vid, c.is_public, c.view_count,
                           c.created_at, c.updated_at,
                           (SELECT COUNT(*)::int FROM cut_project_likes l WHERE l.cut_code = c.code) AS like_cnt
                    FROM cut_projects c
                    WHERE c.is_public = true
                    ORDER BY {order_sql}
                    LIMIT 60
                    """
                )
            rows = cur.fetchall()
            liked_set = set()
            if me and rows:
                codes = [str(r[0]) for r in rows]
                cur.execute(
                    "SELECT cut_code FROM cut_project_likes WHERE user_id = %s AND cut_code = ANY(%s)",
                    (int(me), codes),
                )
                liked_set = {str(r[0]) for r in cur.fetchall()}
    items = []
    for r in rows:
        code = str(r[0])
        items.append({
            "code": code,
            "author": str(r[2] or "시네필"),
            "title": str(r[3] or "무제"),
            "description": str(r[4] or ""),
            "parent_code": str(r[5]) if r[5] else None,
            "total_sec": float(r[6] or 0.0),
            "clip_count": int(r[7] or 0),
            "thumb_vid": str(r[8] or ""),
            "is_public": bool(r[9]),
            "view_count": int(r[10] or 0),
            "created_at": r[11].isoformat() if r[11] else "",
            "updated_at": r[12].isoformat() if r[12] else "",
            "like_count": int(r[13] or 0),
            "liked": code in liked_set,
            "is_owner": bool(me and int(me) == int(r[1])),
        })
    return jsonify({"ok": True, "logged_in": bool(me), "user_name": me_name, "items": items})


@bp.route("/api/watch/cuts/<code>", methods=["GET"])
def api_cuts_get(code):
    code = str(code or "").strip().lower()
    if not _CUT_CODE_RE.match(code):
        return _err("편집 코드가 올바르지 않아요", 400)
    _ensure_cuts_table()
    me = session.get("user_id")
    bump = request.args.get("noview") != "1"
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT c.code, c.user_id, c.author_name, c.title, c.description, c.parent_code,
                       c.total_sec, c.clip_count, c.thumb_vid, c.config, c.is_public, c.view_count,
                       c.created_at, c.updated_at,
                       (SELECT COUNT(*)::int FROM cut_project_likes l WHERE l.cut_code = c.code) AS like_cnt
                FROM cut_projects c
                WHERE c.code = %s
                """,
                (code,),
            )
            r = cur.fetchone()
            if not r:
                return _err("존재하지 않거나 삭제된 편집본이에요", 404)
            is_owner = bool(me and int(me) == int(r[1]))
            view_cnt = int(r[11] or 0)
            if bump and not is_owner:
                cur.execute("UPDATE cut_projects SET view_count = view_count + 1 WHERE code = %s", (code,))
                view_cnt += 1
                conn.commit()
            liked = False
            if me:
                cur.execute("SELECT 1 FROM cut_project_likes WHERE cut_code = %s AND user_id = %s", (code, int(me)))
                liked = bool(cur.fetchone())
    raw_cfg = r[9] if isinstance(r[9], dict) else json.loads(r[9] or "{}")
    cfg, total_sec, thumb_vid = _sanitize_cut_config(raw_cfg)
    return jsonify({
        "ok": True,
        "logged_in": bool(me),
        "item": {
            "code": str(r[0]),
            "author": str(r[2] or "시네필"),
            "title": str(r[3] or "무제"),
            "description": str(r[4] or ""),
            "parent_code": str(r[5]) if r[5] else None,
            "total_sec": total_sec,
            "clip_count": len(cfg["clips"]),
            "thumb_vid": thumb_vid,
            "config": cfg,
            "is_public": bool(r[10]),
            "view_count": view_cnt,
            "created_at": r[12].isoformat() if r[12] else "",
            "updated_at": r[13].isoformat() if r[13] else "",
            "like_count": int(r[14] or 0),
            "liked": liked,
            "is_owner": is_owner,
        },
    })


@bp.route("/api/watch/cuts", methods=["POST"])
def api_cuts_create():
    uid = session.get("user_id")
    if not uid:
        return _err("서버에 저장하려면 로그인이 필요합니다", 401)
    _ensure_cuts_table()
    body = request.get_json(silent=True) or {}
    title = _clean(body.get("title"), 60)
    if len(title) < 2:
        return _err("제목을 2자 이상 입력해 주세요", 400)
    desc = _clean_cut_multiline(body.get("description"), 200, 3)
    is_public = bool(body.get("is_public", True))
    pcode = str(body.get("parent_code") or "").strip().lower()
    if not _CUT_CODE_RE.match(pcode):
        pcode = None
    cfg, total_sec, thumb_vid = _sanitize_cut_config(body.get("config"))
    if not cfg["clips"]:
        return _err("최소 1개 이상의 클립이나 카드를 추가해 주세요", 400)
    cfg_json = json.dumps(cfg, ensure_ascii=False)
    if len(cfg_json.encode("utf-8")) > 96_000:
        return _err("편집 데이터가 너무 큽니다", 400)
    with _db_conn() as conn:
        with conn.cursor() as cur:
            author = _cut_author_for_uid(cur, uid)
            cur.execute("SELECT COUNT(*)::int FROM cut_projects WHERE user_id = %s", (int(uid),))
            cnt = int((cur.fetchone() or [0])[0] or 0)
            if cnt >= _CUT_MAX_PER_USER:
                return _err(f"편집본은 계정당 최대 {_CUT_MAX_PER_USER}개까지 저장할 수 있습니다", 400)
            if pcode:
                cur.execute("SELECT 1 FROM cut_projects WHERE code = %s", (pcode,))
                if not cur.fetchone():
                    pcode = None
            code = ""
            for _ in range(6):
                cand = _new_cut_code()
                cur.execute("SELECT 1 FROM cut_projects WHERE code = %s", (cand,))
                if not cur.fetchone():
                    code = cand
                    break
            if not code:
                return _err("공유 코드 생성에 실패했어요. 다시 시도해 주세요", 500)
            cur.execute(
                """
                INSERT INTO cut_projects
                  (code, user_id, author_name, title, description, parent_code, total_sec, clip_count, thumb_vid, config, is_public)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s)
                """,
                (code, int(uid), author, title, desc, pcode, total_sec, len(cfg["clips"]), thumb_vid, cfg_json, is_public),
            )
        conn.commit()
    return jsonify({
        "ok": True,
        "code": code,
        "author": author,
        "title": title,
        "total_sec": total_sec,
        "clip_count": len(cfg["clips"]),
        "thumb_vid": thumb_vid,
        "config": cfg,
    }), 201


@bp.route("/api/watch/cuts/<code>", methods=["PUT"])
def api_cuts_update(code):
    uid = session.get("user_id")
    if not uid:
        return _err("수정하려면 로그인이 필요합니다", 401)
    code = str(code or "").strip().lower()
    if not _CUT_CODE_RE.match(code):
        return _err("편집 코드가 올바르지 않아요", 400)
    _ensure_cuts_table()
    body = request.get_json(silent=True) or {}
    title = _clean(body.get("title"), 60)
    if len(title) < 2:
        return _err("제목을 2자 이상 입력해 주세요", 400)
    desc = _clean_cut_multiline(body.get("description"), 200, 3)
    is_public = bool(body.get("is_public", True))
    cfg, total_sec, thumb_vid = _sanitize_cut_config(body.get("config"))
    if not cfg["clips"]:
        return _err("최소 1개 이상의 클립이나 카드를 추가해 주세요", 400)
    cfg_json = json.dumps(cfg, ensure_ascii=False)
    if len(cfg_json.encode("utf-8")) > 96_000:
        return _err("편집 데이터가 너무 큽니다", 400)
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE cut_projects
                SET title=%s, description=%s, total_sec=%s, clip_count=%s, thumb_vid=%s,
                    config=%s::jsonb, is_public=%s, updated_at=now()
                WHERE code=%s AND user_id=%s
                RETURNING author_name
                """,
                (title, desc, total_sec, len(cfg["clips"]), thumb_vid, cfg_json, is_public, code, int(uid)),
            )
            row = cur.fetchone()
            if not row:
                return _err("수정할 권한이 없거나 편집본이 존재하지 않습니다", 404)
        conn.commit()
    return jsonify({
        "ok": True,
        "code": code,
        "author": str(row[0]),
        "title": title,
        "total_sec": total_sec,
        "clip_count": len(cfg["clips"]),
        "thumb_vid": thumb_vid,
        "config": cfg,
    })


@bp.route("/api/watch/cuts/<code>", methods=["DELETE"])
def api_cuts_delete(code):
    uid = session.get("user_id")
    if not uid:
        return _err("로그인이 필요합니다", 401)
    code = str(code or "").strip().lower()
    if not _CUT_CODE_RE.match(code):
        return _err("편집 코드가 올바르지 않아요", 400)
    _ensure_cuts_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM cut_projects WHERE code = %s AND user_id = %s", (code, int(uid)))
            if cur.rowcount == 0:
                return _err("삭제할 권한이 없거나 존재하지 않습니다", 404)
        conn.commit()
    return jsonify({"ok": True, "deleted": code})


@bp.route("/api/watch/cuts/<code>/like", methods=["POST", "DELETE"])
def api_cuts_like(code):
    uid = session.get("user_id")
    if not uid:
        return _err("좋아요를 누르려면 로그인이 필요합니다", 401)
    code = str(code or "").strip().lower()
    if not _CUT_CODE_RE.match(code):
        return _err("편집 코드가 올바르지 않아요", 400)
    _ensure_cuts_table()
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM cut_projects WHERE code = %s", (code,))
            if not cur.fetchone():
                return _err("편집본을 찾을 수 없습니다", 404)
            if request.method == "POST":
                cur.execute(
                    "INSERT INTO cut_project_likes (cut_code, user_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (code, int(uid)),
                )
                liked = True
            else:
                cur.execute(
                    "DELETE FROM cut_project_likes WHERE cut_code = %s AND user_id = %s",
                    (code, int(uid)),
                )
                liked = False
            cur.execute("SELECT COUNT(*)::int FROM cut_project_likes WHERE cut_code = %s", (code,))
            lc = int((cur.fetchone() or [0])[0] or 0)
        conn.commit()
    return jsonify({"ok": True, "liked": liked, "like_count": lc})


@bp.route("/cut")
@bp.route("/cut/<code>")
def cut_page(code=None):
    if code is not None and not _CUT_CODE_RE.match(str(code).strip().lower()):
        return "편집 주소가 올바르지 않아요", 404
    resp = current_app.send_static_file("watchroom/cut.html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp
