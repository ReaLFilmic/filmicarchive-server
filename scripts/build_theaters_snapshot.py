#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""scripts/build_theaters_snapshot.py — 전국 극장 시간표 자체 수집기 + Cloudflare R2 퍼블리셔.

오라클 클라우드 서울/춘천(국내 IP)에서 주기 실행(systemd timer / cron)하여:
  1. 전국 CGV · 롯데시네마 · 메가박스 · 영화의전당 · 디트릭스(독립·예술극장) 목록과
     향후 N일치 상영시간표·잔여좌석을 수집합니다.
  2. nationwide.py 가 기대하는 100% 동일한 Content-Addressable JSON 스냅샷 구조
     (manifest.json + objects/<sha256>.json)로 패키징하고 무결성을 자체 검증합니다.
  3. Cloudflare R2 (S3 호환 API)에 변경된 objects/<sha256>.json 만 델타 업로드한 뒤
     마지막에 manifest.json 을 원자적으로 교체합니다.

사용 예:
  # 로컬 드라이런 (5개 극장만 빠르게 테스트, R2 업로드 안 함)
  python scripts/build_theaters_snapshot.py --out-dir ./tmp_snap --days 3 --max-theaters 5

  # 전체 수집 + Cloudflare R2 퍼블리시 (환경변수 R2_* 설정 후)
  python scripts/build_theaters_snapshot.py --days 4 --upload-r2 --prune-hours 24
"""

import argparse
import concurrent.futures
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

KST = timezone(timedelta(hours=9))
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
TIMEOUT = 10

# ── 공식 엔드포인트 ───────────────────────────────────────
CGV_SITE_URL = "https://cgv.co.kr/api/v1/booking/searchSiteList"
CGV_SCN_URL = "https://cgv.co.kr/api/v1/booking/searchMovScnInfo"
CGV_REF = "https://cgv.co.kr/cnm/movieBook/cinema"

LT_URL = "https://www.lottecinema.co.kr/LCWS/Ticketing/TicketingData.aspx"
LT_REF = "https://www.lottecinema.co.kr/NLCHS/Ticketing"

MB_LIST_URL = "https://www.megabox.co.kr/theater/list"
MB_URL = "https://www.megabox.co.kr/on/oh/ohc/Brch/schedulePage.do"
MB_REF = "https://www.megabox.co.kr/theater/time"

DR_URL = "https://www.dureraum.org/bcc/mcontents/caleList.do"
DR_REF = "https://www.dureraum.org/bcc/main/main.do?rbsIdx=1"

MT_URL = "https://www.dtryx.com/cinema/main.do"
MT_REF = "https://www.dtryx.com/"

# ── nationwide.py 규격 검증용 정규식 ──────────────────────
_KEY_RE = re.compile(r"^objects/[0-9a-f]{64}\.json$")
_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_/-]*\.json$")
_REV_RE = re.compile(r"^[0-9a-f]{64}$")
_ART_RE = re.compile(r"^cinemas/[a-z0-9_-]+\.json$")
_CLOCK_RE = re.compile(r"^(\d{1,2}):(\d{2})$")

DR_ROW = re.compile(
    r"([^\r\n<>|]{1,80}?)\s*\|\s*(\d*)\s*min"
    r"[\s\S]*?<li class=\"place\">\s*([^<]+?)\s*</li>"
    r"[\s\S]*?<li class=\"time\">([\s\S]*?)</li>"
)
DR_GRADE = re.compile(r"^(?:전체|G|청불|\d{1,2}세)\s*")
DR_CLOCK = re.compile(r"(\d{1,2}):(\d{2})")

MB_TIME = re.compile(r"^\d{1,2}:\d{2}$")
MT_ROW = re.compile(
    r'(\d{1,2}:\d{2})[\s\S]{0,300}?'
    r'(?:<[^>]*>\s*)*([^<>\n]{2,60}?)\s*(?:<|$)'
)
MT_TIME_ONLY = re.compile(r"^[\d:\s.·-]+$")

# 지역명 정규화 매핑
_REGION_MAP = [
    ("서울", "서울"), ("경기", "경기"), ("인천", "인천"), ("부산", "부산"),
    ("대구", "대구"), ("대전", "대전"), ("광주", "광주"), ("울산", "울산"),
    ("세종", "세종"), ("강원", "강원"), ("충청북", "충북"), ("충북", "충북"),
    ("충청남", "충남"), ("충남", "충남"), ("전라북", "전북"), ("전북", "전북"),
    ("전북특별", "전북"), ("전라남", "전남"), ("전남", "전남"),
    ("경상북", "경북"), ("경북", "경북"), ("경상남", "경남"), ("경남", "경남"),
    ("제주", "제주"),
]

# 롯데시네마 DetailDivisionCode -> 광역시/도
_LOTTE_DIV_REGION = {
    "0001": "서울", "0002": "경기", "0003": "대전", "0004": "광주",
    "0005": "부산", "0101": "부산", "0006": "강원", "0007": "제주",
    "0008": "인천", "0009": "대구", "0010": "울산", "0011": "충북",
    "0012": "충남", "0013": "전북", "0014": "전남", "0015": "경북",
    "0016": "경남", "0017": "세종",
}

# 메가박스 areaCd -> 광역시/도
_MB_AREA_REGION = {
    "10": "서울", "30": "경기", "35": "인천", "45": "대전",
    "55": "부산", "65": "광주", "70": "강원", "80": "제주",
}

# 고정 독립·예술극장 (영화의전당 + 디트릭스 주요 예술극장)
INDIE_THEATERS = [
    {
        "code": "dureraum",
        "artifact_name": "cinemas/dureraum.json",
        "name": "영화의전당",
        "name_en": "Busan Cinema Center",
        "provider": "Dureraum",
        "region": "부산",
        "district": "해운대구",
        "address": "부산광역시 해운대구 수영강변대로 120",
        "kind": "독립·예술극장",
        "arthouse": True,
        "lat": 35.1711,
        "lng": 129.1271,
    },
    {
        "code": "dtryx_000097",
        "artifact_name": "cinemas/dtryx_000097.json",
        "name": "모퉁이극장",
        "name_en": "Corner Theater",
        "provider": "Dtryx",
        "dtryx_cgid": "FE8EF4D2-F22D-4802-A39A-D58F23A29C1E",
        "dtryx_code": "000097",
        "region": "부산",
        "district": "중구",
        "address": "부산광역시 중구 광복중앙로 13",
        "kind": "독립·예술극장",
        "arthouse": True,
        "lat": 35.0997,
        "lng": 129.0315,
    },
]

_SESSION = requests.Session()
_SESSION.headers.update({"User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9"})


# ── 공통 유틸 ─────────────────────────────────────────────
def _norm_region(text, fallback=""):
    s = str(text or "").strip()
    for prefix, reg in _REGION_MAP:
        if prefix in s:
            return reg
    return fallback


def _extract_district(address):
    m = re.search(r"([가-힣]{1,5}(?:구|군|시))(?:\s|$)", str(address or ""))
    if m:
        val = m.group(1)
        if not any(val.startswith(p) for p in ("서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종")):
            return val
    return ""


def _hhmm(v):
    s = re.sub(r"\D", "", str(v or ""))
    if len(s) < 3:
        return None
    s = s.zfill(4)
    hh, mm = int(s[:2]), int(s[2:4])
    if mm >= 60 or hh >= 36:
        return None
    return f"{hh:02d}:{mm:02d}"


def _int_or_none(v):
    if v is None or v == "":
        return None
    try:
        return int(str(v).strip())
    except Exception:
        return None


def _detect_format(hall, title="", extra=""):
    blob = f"{hall} {title} {extra}".upper()
    premium = ""
    if "ULTRA 4DX" in blob or "4DX SCREEN" in blob:
        premium = "ULTRA 4DX"
    elif "IMAX" in blob:
        premium = "IMAX"
    elif "DOLBY" in blob or "돌비" in blob:
        premium = "Dolby"
    elif "4DX" in blob or "SUPER 4D" in blob or "MX4D" in blob:
        premium = "4DX"
    elif "SCREENX" in blob or "스크린X" in blob:
        premium = "ScreenX"
    elif "SUPER PLEX" in blob or "수퍼플렉스" in blob:
        premium = "SUPER PLEX"

    pfmt = "3D" if "3D" in blob else ""
    lang = ""
    if "더빙" in blob or "DUB" in blob:
        lang = "dubbed"
    elif "자막" in blob or "SUB" in blob:
        lang = "subtitle"
    is_art = any(k in blob for k in ("아트하우스", "ARTHOUSE", "ART HOUSE", "아르떼", "필름소사이어티"))
    return premium, pfmt, lang, is_art


def _artifact_slug(code):
    slug = re.sub(r"[^a-z0-9_-]+", "_", str(code or "").lower()).strip("_")
    if not slug or not re.match(r"^[a-z0-9]", slug):
        slug = "t_" + slug
    return f"cinemas/{slug}.json"


def _canonical_bytes(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")


def _sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


# ── 카탈로그 시드 (선택: 좌표/주소/CGV 코드 보강) ──────────
def load_catalog_cache(path):
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {}


def save_catalog_cache(path, catalog_map):
    if not path:
        return
    try:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(catalog_map, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"[warn] catalog cache save failed: {e}", file=sys.stderr)


def fetch_remote_seed_catalog(base_url):
    """최초 1회 부트스트랩용: 기존 정적 스냅샷에서 극장 코드·좌표·주소를 가져와 시드로 활용합니다."""
    if not base_url:
        return []
    base = base_url.rstrip("/")
    try:
        m = _SESSION.get(f"{base}/manifest.json", timeout=12).json()
        arts = m.get("artifacts") or {}
        idx_k = (arts.get("cinemas/index.json") or {}).get("key")
        prof_k = (arts.get("cinemas/profiles.json") or {}).get("key")
        if not idx_k:
            return []
        idx = _SESSION.get(f"{base}/{idx_k}", timeout=15).json().get("cinemas") or []
        prof = (_SESSION.get(f"{base}/{prof_k}", timeout=15).json().get("cinemas") or []) if prof_k else []
        pc = {str(p.get("code")): p for p in prof if isinstance(p, dict)}
        out = []
        for c in idx:
            code = str(c.get("cinema_code") or "").strip()
            if not code:
                continue
            p = pc.get(code, {})
            prov = str(c.get("provider") or "").strip()
            entry = {
                "code": code,
                "artifact_name": c.get("artifact_name") or _artifact_slug(code),
                "name": c.get("cinema_name") or p.get("name") or code,
                "name_en": c.get("name_en") or p.get("name_en") or "",
                "provider": prov,
                "region": p.get("region") or "",
                "district": p.get("district") or "",
                "address": p.get("address") or c.get("address") or "",
                "kind": p.get("kind") or ("독립·예술극장" if c.get("is_arthouse_venue") else "멀티플렉스"),
                "arthouse": bool(c.get("is_arthouse_venue") or p.get("arthouse")),
                "lat": c.get("latitude") or c.get("lat") or p.get("lat"),
                "lng": c.get("longitude") or c.get("lng") or p.get("lng"),
            }
            # 원시 극장 코드 유추 (CGV 4자리, 메가박스 4자리)
            m4 = re.search(r"(\d{4})$", code)
            if prov == "CGV" and m4:
                entry["cgv_site"] = m4.group(1)
            elif prov == "Megabox" and m4:
                entry["mb_brch"] = m4.group(1)
            out.append(entry)
        return out
    except Exception as e:
        print(f"[warn] seed bootstrap from {base_url} failed: {e}", file=sys.stderr)
        return []


# ── 체인별 극장 목록 수집 ─────────────────────────────────
def _curl_get(url, referer, accept="application/json"):
    out = subprocess.run(
        [
            "curl", "-sS", "--compressed", "-w", "\n__HTTP__:%{http_code}",
            "-m", str(TIMEOUT),
            "-A", UA,
            "-e", referer,
            "-H", f"Accept: {accept}",
            "-H", "Accept-Language: ko-KR,ko;q=0.9",
            url,
        ],
        capture_output=True,
        timeout=TIMEOUT + 4,
    )
    raw = out.stdout.decode("utf-8", "replace")
    code = 0
    if "\n__HTTP__:" in raw:
        body, cs = raw.rsplit("\n__HTTP__:", 1)
        code = int(cs.strip()) if cs.strip().isdigit() else 0
    else:
        body = raw
    if out.returncode != 0 or code != 200:
        raise RuntimeError(f"curl HTTP {code} rc={out.returncode}")
    return body


def discover_cgv_theaters():
    """CGV 공식 지점 목록 조회 (국내 IP에서 동작)."""
    theaters = []
    # 1순위: CGV 신규 booking API
    try:
        body = _curl_get(f"{CGV_SITE_URL}?coCd=A420", CGV_REF)
        data = (json.loads(body) or {}).get("data") or []
        if isinstance(data, list):
            for it in data:
                if not isinstance(it, dict):
                    continue
                site = str(it.get("siteNo") or it.get("theaterCode") or "").strip()
                name = str(it.get("siteNm") or it.get("theaterName") or "").strip()
                if not site or not name:
                    continue
                if not name.upper().startswith("CGV"):
                    name = "CGV " + name
                addr = str(it.get("addr") or it.get("siteAddr") or "").strip()
                reg = _norm_region(it.get("regnGrpNm") or it.get("areaNm") or addr)
                theaters.append({
                    "code": f"cgv_{site}",
                    "artifact_name": _artifact_slug(f"cgv_{site}"),
                    "name": name,
                    "name_en": "",
                    "provider": "CGV",
                    "cgv_site": site,
                    "region": reg,
                    "district": _extract_district(addr),
                    "address": addr,
                    "kind": "멀티플렉스",
                    "arthouse": "아트하우스" in name,
                    "lat": it.get("lat") or it.get("latitude"),
                    "lng": it.get("lng") or it.get("longitude"),
                })
    except Exception as e:
        print(f"[info] CGV searchSiteList skipped: {e}", file=sys.stderr)

    # 2순위: 기존 CGV theaters HTML 내 theaterJsonData 파싱
    if not theaters:
        try:
            body = _curl_get("https://www.cgv.co.kr/theaters/", "https://www.cgv.co.kr/", "text/html")
            m = re.search(r"var\s+theaterJsonData\s*=\s*(\[[\s\S]*?\]);", body)
            if m:
                groups = json.loads(m.group(1))
                for grp in groups:
                    reg = _norm_region(grp.get("RegionName") or "")
                    for t in (grp.get("AreaTheaterDetailList") or []):
                        site = str(t.get("TheaterCode") or "").strip()
                        name = str(t.get("TheaterName") or "").strip()
                        if not site or not name:
                            continue
                        if not name.upper().startswith("CGV"):
                            name = "CGV " + name
                        theaters.append({
                            "code": f"cgv_{site}",
                            "artifact_name": _artifact_slug(f"cgv_{site}"),
                            "name": name,
                            "name_en": "",
                            "provider": "CGV",
                            "cgv_site": site,
                            "region": reg,
                            "district": "",
                            "address": "",
                            "kind": "멀티플렉스",
                            "arthouse": False,
                            "lat": None,
                            "lng": None,
                        })
        except Exception as e:
            print(f"[warn] CGV theaters HTML discovery failed: {e}", file=sys.stderr)
    return theaters


def discover_lotte_theaters():
    """롯데시네마 전국 극장 목록 (GetTicketingPageTOBE)."""
    p = {
        "MethodName": "GetTicketingPageTOBE",
        "channelType": "HO",
        "osType": "W",
        "osVersion": UA,
        "memberOnNo": "0",
    }
    try:
        r = _SESSION.post(
            LT_URL,
            files={"paramList": (None, json.dumps(p, ensure_ascii=False))},
            headers={"Referer": LT_REF},
            timeout=TIMEOUT,
        )
        r.raise_for_status()
        items = (((r.json() or {}).get("Cinemas") or {}).get("Cinemas") or {}).get("Items") or []
    except Exception as e:
        print(f"[warn] Lotte discovery failed: {e}", file=sys.stderr)
        return []

    out = []
    seen = set()
    for it in items:
        if not isinstance(it, dict):
            continue
        div = str(it.get("DivisionCode") or "1").strip()
        det = str(it.get("DetailDivisionCode") or "").strip().zfill(4)
        cid_num = str(it.get("CinemaID") or "").strip()
        if not cid_num or div != "1":
            continue
        full_cid = f"{div}|{det}|{cid_num}"
        code = f"lotte_{cid_num}"
        if code in seen:
            continue
        seen.add(code)
        raw_name = str(it.get("CinemaNameKR") or "").strip()
        if not raw_name:
            continue
        name = raw_name if raw_name.startswith("롯데시네마") else f"롯데시네마 {raw_name}"
        addr = str(it.get("CinemaAddrSummary") or "").strip()
        reg = _norm_region(addr) or _LOTTE_DIV_REGION.get(det, "")
        out.append({
            "code": code,
            "artifact_name": _artifact_slug(code),
            "name": name,
            "name_en": str(it.get("CinemaNameUS") or "").strip(),
            "provider": "Lotte",
            "lotte_cid": full_cid,
            "region": reg,
            "district": _extract_district(addr),
            "address": addr,
            "kind": "멀티플렉스",
            "arthouse": "아르떼" in raw_name,
            "lat": it.get("Latitude"),
            "lng": it.get("Longitude"),
        })
    return out


def discover_megabox_theaters():
    """메가박스 전국 극장 목록 (/theater/list 파싱)."""
    out = []
    seen = set()
    try:
        r = _SESSION.get(MB_LIST_URL, headers={"Referer": MB_REF}, timeout=TIMEOUT)
        r.raise_for_status()
        html = r.text
        # 지역 탭 + 지점 링크 파싱: data-brch-no="1351" ... >코엑스</a>
        cur_region = ""
        for m in re.finditer(
            r'data-area-cd="(\d+)"[^>]*>([^<]{1,20})<|data-brch-no="(\d{3,5})"[^>]*>([^<]{1,40})<',
            html,
        ):
            if m.group(1):
                cur_region = _MB_AREA_REGION.get(m.group(1), _norm_region(m.group(2)))
                continue
            brch = (m.group(3) or "").strip()
            raw_name = re.sub(r"\s+", " ", (m.group(4) or "")).strip()
            if not brch or not raw_name or brch in seen:
                continue
            seen.add(brch)
            name = raw_name if raw_name.startswith("메가박스") else f"메가박스 {raw_name}"
            code = f"mb_{brch}"
            out.append({
                "code": code,
                "artifact_name": _artifact_slug(code),
                "name": name,
                "name_en": "",
                "provider": "Megabox",
                "mb_brch": brch,
                "region": cur_region,
                "district": "",
                "address": "",
                "kind": "멀티플렉스",
                "arthouse": False,
                "lat": None,
                "lng": None,
            })
    except Exception as e:
        print(f"[warn] Megabox discovery failed: {e}", file=sys.stderr)
    return out


# ── 체인별 상영시간표 수집 ────────────────────────────────
def fetch_cgv_screenings(t, days):
    site = t.get("cgv_site")
    if not site:
        return []
    shows, seen = [], set()
    for day in days:
        ymd = day.replace("-", "")
        url = f"{CGV_SCN_URL}?coCd=A420&siteNo={site}&scnYmd={ymd}&rtctlScopCd=08"
        body = None
        try:
            body = _curl_get(url, CGV_REF)
        except Exception:
            try:
                r = _SESSION.get(url, headers={"Referer": CGV_REF, "Accept": "application/json"}, timeout=TIMEOUT)
                if r.status_code == 200:
                    body = r.text
            except Exception:
                body = None
        if not body or not body.lstrip().startswith("{"):
            continue
        try:
            data = (json.loads(body) or {}).get("data") or []
        except Exception:
            continue
        for it in data:
            if not isinstance(it, dict):
                continue
            title = str(it.get("movNm") or "").strip()
            start = _hhmm(it.get("scnsrtTm"))
            if not title or not start:
                continue
            end = _hhmm(it.get("scnendTm")) or ""
            hall = str(it.get("scnsNm") or "").strip()
            key = (day, start, hall, title)
            if key in seen:
                continue
            seen.add(key)
            prem, pfmt, lang, is_art = _detect_format(hall, title, str(it.get("scnDivNm") or ""))
            shows.append({
                "play_date": day,
                "start_dt": start,
                "end_dt": end,
                "movie_display_title": title,
                "movie_title": title,
                "screen_name": hall,
                "remain_seat_cnt": _int_or_none(it.get("frSeatCnt")),
                "total_seat_cnt": _int_or_none(it.get("stcnt")),
                "premium_format": prem,
                "print_format": pfmt,
                "screen_label": "",
                "language_variant": lang,
                "is_art": bool(is_art),
            })
        time.sleep(random.uniform(0.05, 0.14))
    return shows


def fetch_lotte_screenings(t, days):
    cid = t.get("lotte_cid")
    if not cid:
        return []
    shows, seen = [], set()
    for day in days:
        p = {
            "MethodName": "GetPlaySequence",
            "channelType": "HO",
            "osType": "W",
            "osVersion": UA,
            "playDate": day,
            "cinemaID": cid,
            "representationMovieCode": "",
        }
        try:
            r = _SESSION.post(
                LT_URL,
                files={"paramList": (None, json.dumps(p, ensure_ascii=False))},
                headers={"Referer": LT_REF},
                timeout=TIMEOUT,
            )
            if r.status_code != 200:
                continue
            items = ((r.json() or {}).get("PlaySeqs") or {}).get("Items") or []
        except Exception:
            continue
        for it in items:
            if not isinstance(it, dict):
                continue
            title = str(it.get("MovieNameKR") or "").strip()
            start = _hhmm(it.get("StartTime"))
            if not title or not start:
                continue
            end = _hhmm(it.get("EndTime")) or ""
            hall = str(it.get("ScreenNameKR") or "").strip()
            key = (day, start, hall, title)
            if key in seen:
                continue
            seen.add(key)
            extra = f"{it.get('FilmNameKR') or ''} {it.get('TranslationDivisionNameKR') or ''} {it.get('ScreenDivisionNameKR') or ''}"
            prem, pfmt, lang, is_art = _detect_format(hall, title, extra)
            shows.append({
                "play_date": day,
                "start_dt": start,
                "end_dt": end,
                "movie_display_title": title,
                "movie_title": title,
                "screen_name": hall,
                "remain_seat_cnt": _int_or_none(it.get("BookingSeatCount")),
                "total_seat_cnt": _int_or_none(it.get("TotalSeatCount")),
                "premium_format": prem,
                "print_format": pfmt,
                "screen_label": "",
                "language_variant": lang,
                "is_art": bool(is_art),
            })
        time.sleep(random.uniform(0.04, 0.12))
    return shows


def _mb_key(d, *pats):
    low = {k.lower(): k for k in d}
    for need in pats:
        want = "".join(need)
        if want in low:
            return d[low[want]]
    for need in pats:
        for k in sorted(d, key=len):
            if all(w in k.lower() for w in need):
                return d[k]
    return None


def _mb_pick(node, out):
    if isinstance(node, list):
        for v in node:
            _mb_pick(v, out)
        return
    if not isinstance(node, dict):
        return
    st = _mb_key(node, ("play", "start"), ("play", "strt"), ("start", "tm"), ("strt", "tm"), ("starttime",))
    ti = _mb_key(node, ("movie", "nm"), ("movie", "name"), ("rpst", "nm"))
    hall = _mb_key(node, ("theab",), ("screen", "nm"), ("theat", "nm"))
    seq = _mb_key(node, ("play", "schdl"), ("play", "seq"), ("play", "no"))
    if st and ti and MB_TIME.match(str(st).strip()) and (hall or seq):
        out.append(node)
        return
    for v in node.values():
        _mb_pick(v, out)


def fetch_megabox_screenings(t, days):
    brch = t.get("mb_brch")
    if not brch:
        return []
    shows, seen = [], set()
    for day in days:
        ymd = day.replace("-", "")
        payload = {"brchNo": brch, "playDe": ymd, "masterType": "brch"}
        try:
            r = _SESSION.post(
                MB_URL,
                json=payload,
                headers={
                    "Referer": MB_REF,
                    "Content-Type": "application/json",
                    "X-Requested-With": "XMLHttpRequest",
                    "Accept": "application/json, text/javascript, */*; q=0.01",
                },
                timeout=TIMEOUT,
            )
            if r.status_code != 200 or not r.text.lstrip().startswith("{"):
                continue
            data = r.json()
        except Exception:
            continue
        found = []
        _mb_pick(data, found)
        for it in found:
            de = str(_mb_key(it, ("play", "de"), ("play", "date"), ("play", "ymd")) or "").replace("-", "")
            if de and de != ymd:
                continue
            start = _hhmm(_mb_key(it, ("play", "start"), ("play", "strt"), ("start", "tm"), ("starttime",)))
            title = str(_mb_key(it, ("movie", "nm"), ("movie", "name"), ("rpst", "nm")) or "").strip()
            if not start or not title:
                continue
            end = _hhmm(_mb_key(it, ("play", "end"), ("end", "tm"), ("endtime",))) or ""
            hall = str(_mb_key(it, ("theab", "expo"), ("theab", "exponm"), ("screen", "nm"), ("theab", "nm")) or "").strip()
            key = (day, start, hall, title)
            if key in seen:
                continue
            seen.add(key)
            extra = str(_mb_key(it, ("play", "kind"), ("film", "nm")) or "")
            prem, pfmt, lang, is_art = _detect_format(hall, title, extra)
            shows.append({
                "play_date": day,
                "start_dt": start,
                "end_dt": end,
                "movie_display_title": title,
                "movie_title": title,
                "screen_name": hall,
                "remain_seat_cnt": _int_or_none(_mb_key(it, ("rest", "seat"), ("able", "seat"), ("fr", "seat"))),
                "total_seat_cnt": _int_or_none(_mb_key(it, ("tot", "seat"), ("total", "seat"))),
                "premium_format": prem,
                "print_format": pfmt,
                "screen_label": "",
                "language_variant": lang,
                "is_art": bool(is_art),
            })
        time.sleep(random.uniform(0.05, 0.14))
    return shows


def fetch_dureraum_screenings(t, days):
    shows, seen = [], set()
    for day in days:
        try:
            r = _SESSION.get(DR_URL, params={"rbsIdx": 37, "searchDate": day}, headers={"Referer": DR_REF}, timeout=TIMEOUT)
            if r.status_code != 200:
                continue
            r.encoding = r.apparent_encoding or "utf-8"
            body = r.text
        except Exception:
            continue
        for m in DR_ROW.finditer(body):
            title = DR_GRADE.sub("", m.group(1).strip()).strip()
            if not title:
                continue
            run = int(m.group(2)) if m.group(2) else 120
            hall = m.group(3).strip()
            for hh, mm in DR_CLOCK.findall(m.group(4)):
                start = f"{int(hh):02d}:{mm}"
                end_min = int(hh) * 60 + int(mm) + run
                end = f"{(end_min // 60) % 24:02d}:{end_min % 60:02d}"
                key = (day, start, hall, title)
                if key in seen:
                    continue
                seen.add(key)
                shows.append({
                    "play_date": day,
                    "start_dt": start,
                    "end_dt": end,
                    "movie_display_title": title,
                    "movie_title": title,
                    "screen_name": hall,
                    "remain_seat_cnt": None,
                    "total_seat_cnt": None,
                    "premium_format": "",
                    "print_format": "",
                    "screen_label": "",
                    "language_variant": "",
                    "is_art": True,
                })
    return shows


def fetch_dtryx_screenings(t, days):
    cgid = t.get("dtryx_cgid")
    ccode = t.get("dtryx_code")
    if not cgid or not ccode:
        return []
    shows, seen = [], set()
    for day in days:
        try:
            r = _SESSION.get(
                MT_URL,
                params={"cgid": cgid, "BrandCd": "etc", "CinemaCd": ccode, "playDe": day.replace("-", "")},
                headers={"Referer": MT_REF},
                timeout=TIMEOUT,
            )
            if r.status_code != 200:
                continue
            r.encoding = r.apparent_encoding or "utf-8"
            body = r.text
        except Exception:
            continue
        for st_raw, title_raw in MT_ROW.findall(body):
            title = title_raw.strip()
            start = _hhmm(st_raw)
            if not title or not start or MT_TIME_ONLY.match(title):
                continue
            key = (day, start, title)
            if key in seen:
                continue
            seen.add(key)
            shows.append({
                "play_date": day,
                "start_dt": start,
                "end_dt": "",
                "movie_display_title": title,
                "movie_title": title,
                "screen_name": "",
                "remain_seat_cnt": None,
                "total_seat_cnt": None,
                "premium_format": "",
                "print_format": "",
                "screen_label": "",
                "language_variant": "",
                "is_art": True,
            })
    return shows


def fetch_screenings_for(t, days):
    prov = t.get("provider")
    if prov == "CGV":
        return fetch_cgv_screenings(t, days)
    if prov == "Lotte":
        return fetch_lotte_screenings(t, days)
    if prov == "Megabox":
        return fetch_megabox_screenings(t, days)
    if prov == "Dureraum":
        return fetch_dureraum_screenings(t, days)
    if prov == "Dtryx":
        return fetch_dtryx_screenings(t, days)
    return []


# ── 스냅샷 생성 · 자체 검증 ───────────────────────────────
def build_snapshot_objects(theaters, screenings_by_code, generated_at, prev_artifacts=None):
    """nationwide.py 100% 호환 manifest + objects/{sha256}.json 딕셔너리 생성."""
    prev_artifacts = prev_artifacts or {}
    objects = {}      # "objects/<sha>.json" -> bytes
    artifacts = {}    # "cinemas/..." -> {"key": ..., "sha256": ..., "size": ...}

    def put_artifact(name, payload):
        raw = _canonical_bytes(payload)
        sha = _sha256_bytes(raw)
        key = f"objects/{sha}.json"
        objects[key] = raw
        artifacts[name] = {"key": key, "sha256": sha, "size": len(raw)}

    index_rows = []
    profile_rows = []

    for t in theaters:
        code = str(t["code"])
        art_name = t.get("artifact_name") or _artifact_slug(code)
        shows = screenings_by_code.get(code)
        if shows is None and art_name in prev_artifacts:
            # 일시 장애 극장은 직전 성공 스냅샷의 오브젝트를 그대로 유지(무중단)
            artifacts[art_name] = prev_artifacts[art_name]
        else:
            put_artifact(art_name, {
                "schema_version": 1,
                "generated_at": generated_at,
                "cinema": {
                    "cinema_code": code,
                    "cinema_name": t["name"],
                    "provider": t.get("provider") or "",
                },
                "screenings": shows or [],
            })

        index_rows.append({
            "cinema_code": code,
            "cinema_name": t["name"],
            "name_en": t.get("name_en") or "",
            "provider": t.get("provider") or "",
            "artifact_name": art_name,
            "is_arthouse_venue": bool(t.get("arthouse")),
            "latitude": t.get("lat"),
            "longitude": t.get("lng"),
            "address": t.get("address") or "",
        })
        profile_rows.append({
            "code": code,
            "name": t["name"],
            "name_en": t.get("name_en") or "",
            "region": t.get("region") or "",
            "district": t.get("district") or "",
            "address": t.get("address") or "",
            "kind": t.get("kind") or ("독립·예술극장" if t.get("arthouse") else "멀티플렉스"),
            "arthouse": bool(t.get("arthouse")),
            "lat": t.get("lat"),
            "lng": t.get("lng"),
        })

    put_artifact("cinemas/index.json", {
        "schema_version": 1,
        "generated_at": generated_at,
        "cinemas": index_rows,
    })
    put_artifact("cinemas/profiles.json", {
        "schema_version": 1,
        "generated_at": generated_at,
        "cinemas": profile_rows,
    })

    rev_basis = _canonical_bytes({k: v["sha256"] for k, v in artifacts.items()})
    revision = _sha256_bytes(rev_basis)
    manifest = {
        "schema_version": 1,
        "revision": revision,
        "generated_at": generated_at,
        "source_updated_at": {"screenings": generated_at},
        "artifacts": artifacts,
    }
    validate_snapshot(manifest, objects)
    return manifest, objects


def validate_snapshot(manifest, objects):
    """nationwide.py 의 _check_manifest 및 artifact 스키마와 동일한 자가 검증."""
    assert manifest.get("schema_version") == 1, "manifest schema_version != 1"
    assert _REV_RE.match(str(manifest.get("revision") or "")), "invalid revision"
    arts = manifest.get("artifacts")
    assert isinstance(arts, dict) and "cinemas/index.json" in arts and "cinemas/profiles.json" in arts
    for name, a in arts.items():
        assert _NAME_RE.match(name) and ".." not in name and "//" not in name, f"bad artifact name: {name}"
        key = str((a or {}).get("key") or "")
        assert _KEY_RE.match(key), f"bad object key: {key}"
        if key in objects:
            parsed = json.loads(objects[key].decode("utf-8"))
            assert isinstance(parsed, dict) and parsed.get("schema_version") == 1, f"bad object schema: {name}"
            if name not in ("cinemas/index.json", "cinemas/profiles.json"):
                assert _ART_RE.match(name), f"bad cinema artifact path: {name}"
                assert isinstance(parsed.get("screenings"), list)


def write_local_snapshot(out_dir, manifest, objects):
    out = Path(out_dir)
    (out / "objects").mkdir(parents=True, exist_ok=True)
    for key, raw in objects.items():
        p = out / key
        if not p.exists():
            p.write_bytes(raw)
    (out / "manifest.json").write_bytes(_canonical_bytes(manifest))


# ── Cloudflare R2 (S3 호환) 델타 업로드 & 원자적 교체 ──────
def get_r2_client():
    import boto3
    from botocore.config import Config

    account_id = os.environ["R2_ACCOUNT_ID"].strip()
    access_key = os.environ["R2_ACCESS_KEY_ID"].strip()
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"].strip()
    endpoint = os.environ.get("R2_ENDPOINT") or f"https://{account_id}.r2.cloudflarestorage.com"
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(retries={"max_attempts": 3, "mode": "standard"}),
    )


def fetch_prev_r2_manifest(s3, bucket):
    try:
        obj = s3.get_object(Bucket=bucket, Key="manifest.json")
        return json.loads(obj["Body"].read().decode("utf-8"))
    except Exception:
        return None


def upload_to_r2(s3, bucket, manifest, objects, prev_manifest=None, prune_hours=24):
    prev_keys = set()
    if isinstance(prev_manifest, dict):
        for a in (prev_manifest.get("artifacts") or {}).values():
            if isinstance(a, dict) and a.get("key"):
                prev_keys.add(a["key"])

    to_upload = [(k, raw) for k, raw in objects.items() if k not in prev_keys]
    uploaded = 0

    def _put_obj(pair):
        key, raw = pair
        s3.put_object(
            Bucket=bucket,
            Key=key,
            Body=raw,
            ContentType="application/json; charset=utf-8",
            CacheControl="public, max-age=31536000, immutable",
        )
        return key

    if to_upload:
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            for _ in pool.map(_put_obj, to_upload):
                uploaded += 1

    # manifest.json 은 모든 새 오브젝트가 올라간 뒤 맨 마지막에 원자적으로 교체!
    s3.put_object(
        Bucket=bucket,
        Key="manifest.json",
        Body=_canonical_bytes(manifest),
        ContentType="application/json; charset=utf-8",
        CacheControl="public, max-age=60",
    )

    pruned = 0
    if prune_hours and prune_hours > 0:
        active_keys = {a["key"] for a in (manifest.get("artifacts") or {}).values() if isinstance(a, dict) and a.get("key")}
        cutoff = datetime.now(timezone.utc) - timedelta(hours=prune_hours)
        paginator = s3.get_paginator("list_objects_v2")
        stale = []
        for page in paginator.paginate(Bucket=bucket, Prefix="objects/"):
            for it in (page.get("Contents") or []):
                k = it.get("Key")
                lm = it.get("LastModified")
                if k and k not in active_keys and lm and lm < cutoff:
                    stale.append({"Key": k})
        for i in range(0, len(stale), 500):
            chunk = stale[i:i + 500]
            s3.delete_objects(Bucket=bucket, Delete={"Objects": chunk, "Quiet": True})
            pruned += len(chunk)

    return {"uploaded": uploaded, "skipped_unchanged": len(objects) - uploaded, "pruned": pruned}


# ── 메인 실행기 ───────────────────────────────────────────
def merge_catalog(discovered, cached_map, seed_list):
    """발견된 극장 목록 + 캐시/시드의 좌표·주소를 병합합니다."""
    by_name = {}
    for s in (seed_list or []):
        nm = re.sub(r"\s+", "", str(s.get("name") or "")).lower()
        if nm:
            by_name[nm] = s

    merged = {}
    for t in discovered:
        code = str(t["code"])
        prev = cached_map.get(code) or {}
        nm_key = re.sub(r"\s+", "", str(t.get("name") or "")).lower()
        seed = by_name.get(nm_key) or {}
        row = dict(t)
        for field in ("region", "district", "address", "lat", "lng", "name_en"):
            if not row.get(field):
                row[field] = prev.get(field) or seed.get(field) or ("" if field not in ("lat", "lng") else None)
        merged[code] = row

    # CGV 목록 API 가 일시 실패했을 때 시드/캐시에 저장된 CGV 극장 유지
    for code, prev in cached_map.items():
        if code not in merged and prev.get("provider") == "CGV" and prev.get("cgv_site"):
            merged[code] = prev
    for s in (seed_list or []):
        if s.get("provider") == "CGV" and s.get("cgv_site"):
            code = f"cgv_{s['cgv_site']}"
            if code not in merged:
                row = dict(s)
                row["code"] = code
                row["artifact_name"] = _artifact_slug(code)
                merged[code] = row

    return list(merged.values()), merged


def main():
    ap = argparse.ArgumentParser(description="전국 극장 시간표 스냅샷 수집기 (nationwide.py 호환)")
    ap.add_argument("--chains", default="cgv,lotte,megabox,dureraum,dtryx", help="수집할 체인 (쉼표 구분)")
    ap.add_argument("--days", type=int, default=4, help="오늘부터 수집할 일수 (기본 4일)")
    ap.add_argument("--workers", type=int, default=8, help="병렬 수집 워커 수 (기본 8)")
    ap.add_argument("--max-theaters", type=int, default=0, help="테스트용 극장 수 제한 (0=제한 없음)")
    ap.add_argument("--catalog-cache", default="./data/theaters_catalog.json", help="극장 좌표·주소 로컬 캐시 경로")
    ap.add_argument("--seed-base", default="", help="최초 1회 좌표/CGV 코드 보강용 기존 스냅샷 URL (선택)")
    ap.add_argument("--out-dir", default="", help="로컬 디스크에 스냅샷 저장할 디렉터리 (테스트·백업용)")
    ap.add_argument("--upload-r2", action="store_true", help="Cloudflare R2 버킷에 델타 업로드")
    ap.add_argument("--prune-hours", type=int, default=24, help="R2 미사용 오브젝트 정리 기준(시간, 0=안 함)")
    args = ap.parse_args()

    t0 = time.monotonic()
    want = {c.strip().lower() for c in args.chains.split(",") if c.strip()}
    now_kst = datetime.now(KST)
    days = [(now_kst + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(max(1, min(14, args.days)))]
    generated_at = now_kst.isoformat(timespec="seconds")

    print(f"[start] chains={sorted(want)} days={days[0]}..{days[-1]} ({len(days)}d)")

    cached_map = load_catalog_cache(args.catalog_cache)
    seed_list = fetch_remote_seed_catalog(args.seed_base) if args.seed_base else []

    discovered = []
    if "cgv" in want:
        c = discover_cgv_theaters()
        print(f"  - CGV discovered: {len(c)}")
        discovered.extend(c)
    if "lotte" in want:
        lt = discover_lotte_theaters()
        print(f"  - Lotte discovered: {len(lt)}")
        discovered.extend(lt)
    if "megabox" in want:
        mb = discover_megabox_theaters()
        print(f"  - Megabox discovered: {len(mb)}")
        discovered.extend(mb)
    if "dureraum" in want:
        discovered.append(INDIE_THEATERS[0])
    if "dtryx" in want:
        discovered.append(INDIE_THEATERS[1])

    theaters, updated_cache = merge_catalog(discovered, cached_map, seed_list)
    if updated_cache:
        save_catalog_cache(args.catalog_cache, updated_cache)

    # 선택한 체인만 필터링
    prov_map = {"cgv": "CGV", "lotte": "Lotte", "megabox": "Megabox", "dureraum": "Dureraum", "dtryx": "Dtryx"}
    allowed_provs = {prov_map[c] for c in want if c in prov_map}
    theaters = [t for t in theaters if t.get("provider") in allowed_provs]

    if args.max_theaters and args.max_theaters > 0:
        theaters = theaters[:args.max_theaters]

    print(f"[collect] scraping {len(theaters)} theaters with {args.workers} workers...")

    screenings_by_code = {}
    ok_cnt, empty_cnt, err_cnt, total_shows = 0, 0, 0, 0

    def _job(t):
        try:
            shows = fetch_screenings_for(t, days)
            return t["code"], shows, None
        except Exception as e:
            return t["code"], None, str(e)

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(16, args.workers))) as pool:
        for code, shows, err in pool.map(_job, theaters):
            if err is not None:
                err_cnt += 1
                screenings_by_code[code] = None
            else:
                screenings_by_code[code] = shows
                if shows:
                    ok_cnt += 1
                    total_shows += len(shows)
                else:
                    empty_cnt += 1

    print(f"[collect] done: ok={ok_cnt}, empty={empty_cnt}, err={err_cnt}, total_screenings={total_shows:,}")
    if total_shows == 0 and not args.out_dir:
        print("[abort] 수집된 회차가 0건이라 업로드를 중단합니다.", file=sys.stderr)
        sys.exit(2)

    s3 = None
    bucket = None
    prev_manifest = None
    if args.upload_r2:
        bucket = os.environ["R2_BUCKET"].strip()
        s3 = get_r2_client()
        prev_manifest = fetch_prev_r2_manifest(s3, bucket)

    manifest, objects = build_snapshot_objects(
        theaters,
        screenings_by_code,
        generated_at,
        prev_artifacts=(prev_manifest or {}).get("artifacts") if prev_manifest else None,
    )

    if args.out_dir:
        write_local_snapshot(args.out_dir, manifest, objects)
        print(f"[local] wrote {len(objects)} objects + manifest.json -> {args.out_dir}")

    if args.upload_r2 and s3 and bucket:
        stat = upload_to_r2(s3, bucket, manifest, objects, prev_manifest=prev_manifest, prune_hours=args.prune_hours)
        print(
            f"[r2] published rev={manifest['revision'][:12]} "
            f"uploaded={stat['uploaded']} skipped={stat['skipped_unchanged']} pruned={stat['pruned']}"
        )

    elapsed = time.monotonic() - t0
    print(f"[done] elapsed={elapsed:.1f}s theaters={len(theaters)} revision={manifest['revision'][:12]}")


if __name__ == "__main__":
    main()
