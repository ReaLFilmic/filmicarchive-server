# -*- coding: utf-8 -*-
"""nationwide.py — 전국 극장 목록과, 고른 극장들의 상영시간표.

   cinema.py 는 부산 극장 몇 곳을 극장 사이트에서 직접 받아옵니다. 전국으로
   넓히려면 극장마다 받는 방법을 새로 짜야 해서(577곳), 이미 모아 둔
   무비바라(moviebara.com)의 공개 데이터를 읽습니다.

   데이터는 이런 모양입니다.

     {BASE}/manifest.json            artifacts: { "cinemas/index.json": {key: "objects/<sha>.json"}, ... }
     {BASE}/objects/<sha>.json       내용이 바뀌면 sha 가 바뀌는 불변 파일
     cinemas/index.json              극장 목록 (코드·이름·체인·좌표·artifact_name)
     cinemas/profiles.json           극장 소개 (지역·구·주소·종류)
     cinemas/<artifact_name>.json    그 극장의 상영 회차 { cinema, screenings: [...] }

   그래서 하는 일은 세 가지입니다.

     GET /api/theaters                  전국 극장 목록 (지역·체인으로 고를 수 있게)
     GET /api/cinema/nation?codes=…     고른 극장들의 시간표 (cinema.py 와 같은 CSV 모양)
     GET /api/theaters/diag             데이터가 어떻게 오는지 점검

   objects 는 sha 가 곧 내용이라 한 번 받으면 다시 받을 필요가 없습니다.
   manifest 만 2분마다 새로 봅니다.

   주의: 남의 서비스가 공개해 둔 데이터를 읽는 방식이라, 저쪽 구조가 바뀌면
   여기도 고쳐야 합니다. 주소는 환경변수 MOVIEBARA_DATA_BASE 로 바꿀 수 있습니다.
"""

import csv
import io
import os
import re
import threading
import time as _time
from collections import OrderedDict
from datetime import datetime, timedelta, timezone

import requests
from flask import Blueprint, Response, jsonify, request

bp = Blueprint("nationwide", __name__)

VERSION = "2026-12-01a"

BASE = os.environ.get("MOVIEBARA_DATA_BASE", "https://data.moviebara.com").rstrip("/")
UA = "Mozilla/5.0 (compatible; filmicarchive/1.0; personal-archive)"
KST = timezone(timedelta(hours=9))
TIMEOUT = 12
MAX_CODES = 40          # 한 번에 받을 극장 수 상한
MAX_DAYS = 14

# ── 캐시 ────────────────────────────────────────────
_lock = threading.Lock()
_MANIFEST_TTL = 120                      # 초
_manifest = {"at": 0.0, "value": None}
_OBJ_MAX = 48                            # 받아둔 파일을 이만큼만 기억합니다
_objects = OrderedDict()                 # "objects/<sha>.json" → 내용
_theaters = {"rev": None, "value": None}

_KEY_RE = re.compile(r"^objects/[0-9a-f]{64}\.json$")
_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_/-]*\.json$")
_REV_RE = re.compile(r"^[0-9a-f]{64}$")
_ART_RE = re.compile(r"^cinemas/[a-z0-9_-]+\.json$")
_CLOCK = re.compile(r"^(\d{1,2}):(\d{2})$")

REGION_ORDER = ["서울", "경기", "인천", "부산", "대구", "대전", "광주", "울산", "세종",
                "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"]
BRANDS = {"CGV": "CGV", "Lotte": "롯데시네마", "Megabox": "메가박스"}
LANG = {"subtitle": "자막", "dubbed": "더빙"}


class DataError(RuntimeError):
    pass


def _http_json(url):
    try:
        r = requests.get(url, headers={"User-Agent": UA, "Accept": "application/json"},
                         timeout=TIMEOUT)
    except requests.exceptions.Timeout:
        raise DataError("시간 초과: " + url)
    except Exception as e:
        raise DataError("연결 실패 %s: %s" % (type(e).__name__, url))
    if r.status_code == 404:
        raise DataError("404: " + url)
    if r.status_code != 200:
        raise DataError("HTTP %d: %s" % (r.status_code, url))
    try:
        return r.json()
    except Exception:
        raise DataError("JSON 이 아닙니다: " + url)


# ── manifest / objects ──────────────────────────────
def _check_manifest(m):
    """무비바라 화면이 하는 검사와 같습니다. 이상하면 쓰지 않습니다."""
    if (not isinstance(m, dict) or m.get("schema_version") != 1
            or not _REV_RE.match(str(m.get("revision") or ""))
            or not isinstance(m.get("artifacts"), dict)):
        raise DataError("manifest 형식이 다릅니다")
    for name, a in m["artifacts"].items():
        if (not _NAME_RE.match(name) or ".." in name or "//" in name
                or not isinstance(a, dict) or not _KEY_RE.match(str(a.get("key") or ""))):
            raise DataError("manifest 에 이상한 항목이 있습니다: %s" % name[:60])
    return m


def manifest(force=False):
    now = _time.time()
    with _lock:
        hit = _manifest["value"]
        if hit and not force and now - _manifest["at"] < _MANIFEST_TTL:
            return hit
    try:
        m = _check_manifest(_http_json(BASE + "/manifest.json"))
    except DataError:
        # 잠깐 못 받는 때는 마지막으로 받은 것을 씁니다
        if hit:
            return hit
        raise
    with _lock:
        _manifest["value"], _manifest["at"] = m, now
    return m


def artifact(name):
    """manifest 에 적힌 파일을 받아 돌려줍니다. 같은 파일은 다시 받지 않습니다."""
    for attempt in (0, 1):
        m = manifest(force=bool(attempt))
        a = m["artifacts"].get(name)
        if not a:
            raise DataError("manifest 에 없습니다: " + name)
        key = a["key"]
        with _lock:
            if key in _objects:
                _objects.move_to_end(key)
                return _objects[key]
        try:
            data = _http_json(BASE + "/" + key)
        except DataError as e:
            # 그 사이 새 판이 나와 옛 파일이 지워졌을 수 있습니다. manifest 를 새로 읽고 한 번 더.
            if attempt == 0 and str(e).startswith("404"):
                continue
            raise
        if not isinstance(data, dict) or data.get("schema_version") != 1:
            raise DataError("지원하지 않는 파일 형식: " + name)
        with _lock:
            _objects[key] = data
            while len(_objects) > _OBJ_MAX:
                _objects.popitem(last=False)
        return data
    raise DataError("받지 못했습니다: " + name)


# ── 극장 목록 ───────────────────────────────────────
def _brand(provider):
    return BRANDS.get(provider, "기타")


def theater_table():
    """코드 → 극장 정보. manifest 의 revision 이 같으면 다시 만들지 않습니다."""
    m = manifest()
    rev = m["revision"]
    with _lock:
        if _theaters["rev"] == rev and _theaters["value"]:
            return _theaters["value"]

    idx = artifact("cinemas/index.json").get("cinemas")
    prof = artifact("cinemas/profiles.json").get("cinemas")
    if not isinstance(idx, list):
        raise DataError("극장 목록이 없습니다")
    pc = {str(p.get("code")): p for p in (prof or []) if isinstance(p, dict)}

    table = OrderedDict()
    for c in idx:
        code = str(c.get("cinema_code") or "")
        art = c.get("artifact_name")
        if not code or not isinstance(art, str) or not _ART_RE.match(art):
            continue
        p = pc.get(code, {})
        def _coord(*vals):
            for v in vals:
                if v is None or v == "":
                    continue
                try:
                    fv = float(v)
                    if fv != 0.0:
                        return fv
                except (TypeError, ValueError):
                    pass
            return None
        lat = _coord(c.get("latitude"), c.get("lat"), p.get("lat"), p.get("latitude"))
        lng = _coord(c.get("longitude"), c.get("lng"), c.get("lon"), p.get("lng"), p.get("longitude"), p.get("lon"))
        table[code] = {
            "code": code,
            "name": c.get("cinema_name") or p.get("name") or code,
            "name_en": c.get("name_en") or p.get("name_en") or "",
            "region": p.get("region") or "",
            "district": p.get("district") or "",
            "address": p.get("address") or c.get("address") or "",
            "provider": c.get("provider") or "",
            "brand": _brand(c.get("provider")),
            "kind": p.get("kind") or "",
            "arthouse": bool(c.get("is_arthouse_venue") or p.get("arthouse")),
            "lat": lat, "lng": lng,
            "_art": art,
        }
    with _lock:
        _theaters["rev"], _theaters["value"] = rev, table
    return table


def _public(t):
    return {k: v for k, v in t.items() if not k.startswith("_")}


# ── 회차 → CSV 줄 ───────────────────────────────────
def _clock(v):
    """\"07:30\" · \"24:30\" 을 \"07:30\" 꼴로. 심야 회차는 24시를 넘겨 적습니다."""
    m = _CLOCK.match(str(v or "").strip())
    if not m:
        return None
    return "%02d:%s" % (int(m.group(1)), m.group(2))


def _to_min(hhmm):
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


DEFAULT_RUN = 120


def _runtime(start, end):
    """시작·종료로 상영시간(분)을 냅니다. 종료가 없거나 말이 안 되면 120분으로 둡니다.
       (종료를 시작과 같다고 보면 \"하루 + 0분\" 이 되어 1440분짜리 회차가 생깁니다.)"""
    if not end:
        return DEFAULT_RUN
    d = _to_min(end) - _to_min(start)
    if d <= 0:
        d += 1440                      # 자정을 넘기는 회차 (23:50 → 02:10)
    return d if 20 <= d <= 600 else DEFAULT_RUN


def _fmt(s):
    parts = []
    for k in ("premium_format", "print_format", "screen_label"):
        v = s.get(k)
        if v:
            parts.append(str(v))
    lv = s.get("language_variant")
    if lv:
        parts.append(LANG.get(lv, str(lv)))
    return "·".join(parts)


def _num(v):
    return "" if v is None or v == "" else v


def _now_kst():
    return datetime.now(KST)


def rows_for(theater, first_day, last_day, now=None):
    """한 극장의 회차를 CSV 줄로 만듭니다. first_day..last_day 는 \"YYYY-MM-DD\" (양끝 포함)."""
    data = artifact(theater["_art"])
    cin = data.get("cinema") or {}
    if str(cin.get("cinema_code")) != theater["code"]:
        raise DataError("극장 파일이 다른 극장 것입니다 (%s)" % theater["code"])
    shows = data.get("screenings")
    if not isinstance(shows, list):
        raise DataError("회차 목록이 없습니다")

    today = now.strftime("%Y-%m-%d") if now else None
    now_min = now.hour * 60 + now.minute if now else 0

    out, seen = [], set()
    for s in shows:
        if not isinstance(s, dict):
            continue
        day = str(s.get("play_date") or "")
        if day < first_day or day > last_day:
            continue
        start = _clock(s.get("start_dt"))
        if not start:
            continue
        # 오늘은 이미 시작한 회차를 뺍니다. 24시 넘는 심야 회차도 분으로 비교합니다.
        if today and day == today and _to_min(start) < now_min:
            continue
        title = str(s.get("movie_display_title") or s.get("movie_title") or "").strip()
        if not title:
            continue
        end = _clock(s.get("end_dt"))
        hall = str(s.get("screen_name") or "").strip()
        venue = (theater["name"] + " " + hall) if hall else theater["name"]
        key = (title, venue, day, start)
        if key in seen:
            continue
        seen.add(key)
        out.append({
            "day": day, "start": start, "venue": venue,
            "row": [title, venue, day[5:], start, _runtime(start, end), 3,
                    _num(s.get("remain_seat_cnt")), _num(s.get("total_seat_cnt")),
                    theater["name"], theater["code"], _fmt(s)],
        })
    return out


CSV_HEAD = ["title", "venue", "date", "start", "runtime", "priority",
            "seatsLeft", "seatsTotal", "theater", "code", "fmt"]


# ── 길 ──────────────────────────────────────────────
@bp.route("/api/theaters")
def theaters():
    """전국 극장 목록. 화면의 극장 고르기 창이 이것을 읽습니다."""
    try:
        table = theater_table()
        m = manifest()
    except DataError as e:
        return jsonify({"ok": False, "error": "극장 목록을 받지 못했습니다: %s" % e}), 502

    items = [_public(t) for t in table.values()]
    regions = {}
    for t in items:
        r = t["region"] or "기타"
        regions[r] = regions.get(r, 0) + 1
    order = [r for r in REGION_ORDER if r in regions] + \
            sorted(r for r in regions if r not in REGION_ORDER)

    resp = jsonify({
        "ok": True, "count": len(items), "revision": m["revision"],
        "regions": [{"name": r, "count": regions[r]} for r in order],
        "theaters": items,
    })
    resp.headers["Cache-Control"] = "public, max-age=1800"
    return resp


@bp.route("/api/cinema/nation")
def nation():
    """고른 극장들의 시간표.  ?codes=0005,0082&days=7&start=2026-12-01&format=json"""
    codes = []
    for c in (request.args.get("codes") or "").split(","):
        c = c.strip()
        if c and c not in codes:
            codes.append(c)
    if not codes:
        return jsonify({"ok": False, "error": "codes 에 극장 코드를 넣어 주세요."}), 400
    if len(codes) > MAX_CODES:
        return jsonify({"ok": False,
                        "error": "한 번에 %d곳까지 받을 수 있습니다." % MAX_CODES}), 400

    try:
        days = max(1, min(MAX_DAYS, int(request.args.get("days", 7))))
    except ValueError:
        days = 7

    now = _now_kst()
    start_q = request.args.get("start", "")
    if re.match(r"^\d{4}-\d{2}-\d{2}$", start_q):
        base = datetime.strptime(start_q, "%Y-%m-%d").replace(tzinfo=KST)
    else:
        base = now
    first = base.strftime("%Y-%m-%d")
    last = (base + timedelta(days=days - 1)).strftime("%Y-%m-%d")
    # 지난 날짜는 받지 않습니다. 오늘이면 이미 시작한 회차도 뺍니다.
    keep_past = request.args.get("past") == "1"
    if not keep_past and first < now.strftime("%Y-%m-%d"):
        first = now.strftime("%Y-%m-%d")

    try:
        table = theater_table()
    except DataError as e:
        return jsonify({"ok": False, "error": "극장 목록을 받지 못했습니다: %s" % e}), 502

    picked, failed = [], []
    for c in codes:
        if c in table:
            picked.append(table[c])
        else:
            failed.append("%s — 모르는 극장 코드" % c)

    found, qlock = [], threading.Lock()
    jobs = list(picked)

    def worker():
        while True:
            with qlock:
                if not jobs:
                    return
                t = jobs.pop(0)
            try:
                got = rows_for(t, first, last, None if keep_past else now)
                with qlock:
                    found.extend(got)
                    if not got:
                        failed.append("%s — 이 기간에 회차가 없습니다" % t["name"])
            except Exception as e:
                with qlock:
                    failed.append("%s — %s: %s" % (t["name"], type(e).__name__, str(e)[:160]))

    ths = [threading.Thread(target=worker) for _ in range(min(6, max(1, len(jobs))))]
    for th in ths:
        th.start()
    for th in ths:
        th.join()

    if not picked:
        return jsonify({"ok": False, "failed": failed,
                        "error": "모르는 극장 코드입니다."}), 400
    if not found:
        return jsonify({"ok": False, "failed": failed,
                        "error": "회차를 하나도 받지 못했습니다."}), 502

    # 해를 넘기는 때(12월 → 1월)도 순서가 맞도록 전체 날짜로 정렬합니다.
    found.sort(key=lambda r: (r["day"], _to_min(r["start"]), r["venue"]))
    rows = [r["row"] for r in found]

    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(CSV_HEAD)
    w.writerows(rows)
    text = buf.getvalue().rstrip("\n")

    if request.args.get("format") == "json":
        by = {}
        for r in rows:
            by[r[8]] = by.get(r[8], 0) + 1
        try:
            m = manifest()
            src = {"generated_at": m.get("generated_at"),
                   "screenings": (m.get("source_updated_at") or {}).get("screenings")}
        except DataError:
            src = {}
        return jsonify({"ok": True, "count": len(rows), "byTheater": by,
                        "failed": failed, "source": src,
                        "dates": sorted({r["day"] for r in found}), "csv": text})

    resp = Response(text, mimetype="text/csv; charset=utf-8")
    resp.headers["Cache-Control"] = "public, max-age=300"
    return resp


@bp.route("/api/theaters/diag")
def diag():
    """받아오기가 안 될 때 원인을 가리는 용도.
       /api/theaters/diag              manifest 와 극장 수
       /api/theaters/diag?code=0005    그 극장 파일에 무엇이 들어 있는지"""
    out = {"version": VERSION, "base": BASE}
    try:
        m = manifest(force=True)
        out["manifest"] = {"revision": m["revision"][:12], "artifacts": len(m["artifacts"]),
                           "generated_at": m.get("generated_at"),
                           "source_updated_at": m.get("source_updated_at")}
        table = theater_table()
        out["theaters"] = len(table)
    except Exception as e:
        out["error"] = "%s: %s" % (type(e).__name__, str(e)[:200])
        return jsonify(out), 502

    code = (request.args.get("code") or "").strip()
    if code:
        t = table.get(code)
        if not t:
            out["theater"] = "모르는 코드"
            return jsonify(out)
        try:
            data = artifact(t["_art"])
            shows = data.get("screenings") or []
            days = {}
            for s in shows:
                d = str(s.get("play_date"))
                days[d] = days.get(d, 0) + 1
            out["theater"] = {
                "name": t["name"], "artifact": t["_art"],
                "keys": sorted(data.keys()),
                "screenings": len(shows),
                "byDate": dict(sorted(days.items())),
                "isArt": sum(1 for s in shows if s.get("is_art")),
                "sample": shows[0] if shows else None,
            }
        except Exception as e:
            out["theater"] = {"error": "%s: %s" % (type(e).__name__, str(e)[:200])}
    return jsonify(out)
