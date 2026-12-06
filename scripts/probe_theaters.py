#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""scripts/probe_theaters.py — 1단계 전국 극장 API 생존 진단 스크립트.

GitHub Actions(미국 IP) 또는 국내 서버(오라클 클라우드 서울/춘천 등)에서
CGV · 롯데시네마 · 메가박스 · 영화의전당 · 디트릭스(독립극장) API가
차단 없이 응답하는지 1회 점검하고, 결과를 Markdown 요약($GITHUB_STEP_SUMMARY)과
probe_report.json 으로 저장합니다.
"""

import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

import requests

KST = timezone(timedelta(hours=9))
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
TIMEOUT = 10

CGV_URL = "https://cgv.co.kr/api/v1/booking/searchMovScnInfo"
CGV_REF = "https://cgv.co.kr/cnm/movieBook/cinema"
LT_URL = "https://www.lottecinema.co.kr/LCWS/Ticketing/TicketingData.aspx"
LT_REF = "https://www.lottecinema.co.kr/NLCHS/Ticketing"
MB_URL = "https://www.megabox.co.kr/on/oh/ohc/Brch/schedulePage.do"
MB_REF = "https://www.megabox.co.kr/theater/time"
DR_URL = "https://www.dureraum.org/bcc/mcontents/caleList.do"
DR_REF = "https://www.dureraum.org/bcc/main/main.do?rbsIdx=1"
MT_URL = "https://www.dtryx.com/cinema/main.do"
MT_CGID = "FE8EF4D2-F22D-4802-A39A-D58F23A29C1E"
MT_CODE = "000097"


def get_runner_ip():
    try:
        r = requests.get("https://ipinfo.io/json", timeout=6)
        if r.ok:
            d = r.json()
            return {
                "ip": d.get("ip", "?"),
                "country": d.get("country", "?"),
                "region": d.get("region", ""),
                "org": d.get("org", ""),
            }
    except Exception:
        pass
    try:
        ip = requests.get("https://api.ipify.org?format=json", timeout=6).json().get("ip", "?")
        return {"ip": ip, "country": "?", "region": "", "org": ""}
    except Exception as e:
        return {"ip": "unknown", "country": "?", "region": "", "org": str(e)[:60]}


def _snippet(text, limit=140):
    t = re.search(r"<title[^>]*>(.*?)</title>", text or "", re.S | re.I)
    if t:
        return "HTML title=" + re.sub(r"\s+", " ", t.group(1)).strip()[:80]
    cleaned = re.sub(r"<[^>]+>", " ", text or "")
    return re.sub(r"\s+", " ", cleaned).strip()[:limit]


def probe_cgv_curl(site_no, label, ymd):
    url = f"{CGV_URL}?coCd=A420&siteNo={site_no}&scnYmd={ymd}&rtctlScopCd=08"
    t0 = time.monotonic()
    try:
        out = subprocess.run(
            [
                "curl", "-sS", "--compressed", "-w", "\n__HTTP__:%{http_code}",
                "-m", str(TIMEOUT),
                "-A", UA,
                "-e", CGV_REF,
                "-H", "Accept: application/json",
                "-H", "Accept-Language: ko-KR,ko;q=0.9",
                url,
            ],
            capture_output=True,
            timeout=TIMEOUT + 4,
        )
        ms = int((time.monotonic() - t0) * 1000)
        raw = out.stdout.decode("utf-8", "replace")
        code = 0
        if "\n__HTTP__:" in raw:
            body, code_s = raw.rsplit("\n__HTTP__:", 1)
            code = int(code_s.strip()) if code_s.strip().isdigit() else 0
        else:
            body = raw
        if out.returncode != 0:
            err = out.stderr.decode("utf-8", "replace").strip()[:120]
            return {"name": f"CGV ({label}, curl)", "ok": False, "status": code, "ms": ms, "count": 0, "detail": f"curl rc={out.returncode}: {err}"}
        if code == 200 and body.lstrip().startswith("{"):
            data = (json.loads(body) or {}).get("data") or []
            sample = (data[0].get("movNm") or "").strip() if data and isinstance(data[0], dict) else ""
            return {"name": f"CGV ({label}, curl)", "ok": True, "status": 200, "ms": ms, "count": len(data), "detail": f"샘플: {sample}" if sample else "JSON 정상 (회차 0)"}
        return {"name": f"CGV ({label}, curl)", "ok": False, "status": code, "ms": ms, "count": 0, "detail": _snippet(body)}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": f"CGV ({label}, curl)", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def probe_cgv_requests(site_no, label, ymd):
    url = f"{CGV_URL}?coCd=A420&siteNo={site_no}&scnYmd={ymd}&rtctlScopCd=08"
    t0 = time.monotonic()
    try:
        r = requests.get(
            url,
            headers={
                "User-Agent": UA,
                "Referer": CGV_REF,
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "ko-KR,ko;q=0.9",
            },
            timeout=TIMEOUT,
        )
        ms = int((time.monotonic() - t0) * 1000)
        if r.status_code == 200 and r.text.lstrip().startswith("{"):
            data = (r.json() or {}).get("data") or []
            sample = (data[0].get("movNm") or "").strip() if data and isinstance(data[0], dict) else ""
            return {"name": f"CGV ({label}, requests)", "ok": True, "status": 200, "ms": ms, "count": len(data), "detail": f"샘플: {sample}" if sample else "JSON 정상 (회차 0)"}
        return {"name": f"CGV ({label}, requests)", "ok": False, "status": r.status_code, "ms": ms, "count": 0, "detail": _snippet(r.text)}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": f"CGV ({label}, requests)", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def probe_lotte_seq(cid, label, day):
    p = {
        "MethodName": "GetPlaySequence",
        "channelType": "HO",
        "osType": "W",
        "osVersion": UA,
        "playDate": day,
        "cinemaID": cid,
        "representationMovieCode": "",
    }
    t0 = time.monotonic()
    try:
        r = requests.post(
            LT_URL,
            files={"paramList": (None, json.dumps(p, ensure_ascii=False))},
            headers={"User-Agent": UA, "Referer": LT_REF},
            timeout=TIMEOUT,
        )
        ms = int((time.monotonic() - t0) * 1000)
        if r.status_code == 200 and r.text.lstrip().startswith("{"):
            items = ((r.json() or {}).get("PlaySeqs") or {}).get("Items") or []
            sample = (items[0].get("MovieNameKR") or "").strip() if items and isinstance(items[0], dict) else ""
            return {"name": f"롯데시네마 ({label})", "ok": True, "status": 200, "ms": ms, "count": len(items), "detail": f"샘플: {sample}" if sample else "JSON 정상 (회차 0)"}
        return {"name": f"롯데시네마 ({label})", "ok": False, "status": r.status_code, "ms": ms, "count": 0, "detail": _snippet(r.text)}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": f"롯데시네마 ({label})", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def probe_lotte_theaters():
    p = {
        "MethodName": "GetTicketingPageTOBE",
        "channelType": "HO",
        "osType": "W",
        "osVersion": UA,
        "memberOnNo": "0",
    }
    t0 = time.monotonic()
    try:
        r = requests.post(
            LT_URL,
            files={"paramList": (None, json.dumps(p, ensure_ascii=False))},
            headers={"User-Agent": UA, "Referer": LT_REF},
            timeout=TIMEOUT,
        )
        ms = int((time.monotonic() - t0) * 1000)
        if r.status_code == 200 and r.text.lstrip().startswith("{"):
            cinemas = (((r.json() or {}).get("Cinemas") or {}).get("Cinemas") or {}).get("Items") or []
            return {"name": "롯데시네마 (전국 극장목록)", "ok": len(cinemas) > 0, "status": 200, "ms": ms, "count": len(cinemas), "detail": f"전국 {len(cinemas)}개 극장 수신"}
        return {"name": "롯데시네마 (전국 극장목록)", "ok": False, "status": r.status_code, "ms": ms, "count": 0, "detail": _snippet(r.text)}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": "롯데시네마 (전국 극장목록)", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def probe_megabox(brch, label, ymd):
    payload = {"brchNo": brch, "playDe": ymd, "masterType": "brch"}
    t0 = time.monotonic()
    try:
        r = requests.post(
            MB_URL,
            json=payload,
            headers={
                "User-Agent": UA,
                "Referer": MB_REF,
                "Content-Type": "application/json",
                "X-Requested-With": "XMLHttpRequest",
                "Accept": "application/json, text/javascript, */*; q=0.01",
                "Accept-Language": "ko-KR,ko;q=0.9",
            },
            timeout=TIMEOUT,
        )
        ms = int((time.monotonic() - t0) * 1000)
        if r.status_code == 200 and r.text.lstrip().startswith("{"):
            mm = (r.json() or {}).get("megaMap") or {}
            lst = mm.get("movieFormList") or []
            sample = (lst[0].get("movieNm") or "").strip() if lst and isinstance(lst[0], dict) else ""
            return {"name": f"메가박스 ({label})", "ok": True, "status": 200, "ms": ms, "count": len(lst), "detail": f"샘플: {sample}" if sample else f"megaMap 키 {len(mm)}개"}
        return {"name": f"메가박스 ({label})", "ok": False, "status": r.status_code, "ms": ms, "count": 0, "detail": _snippet(r.text)}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": f"메가박스 ({label})", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def probe_dureraum(day):
    t0 = time.monotonic()
    try:
        r = requests.get(
            DR_URL,
            params={"rbsIdx": 37, "searchDate": day},
            headers={"User-Agent": UA, "Referer": DR_REF},
            timeout=TIMEOUT,
        )
        ms = int((time.monotonic() - t0) * 1000)
        r.encoding = r.apparent_encoding or "utf-8"
        times = re.findall(r"\b(?:[01]?\d|2[0-3]):[0-5]\d\b", r.text)
        ok = r.status_code == 200 and len(r.text) > 500
        return {"name": "영화의전당 (부산)", "ok": ok, "status": r.status_code, "ms": ms, "count": len(times), "detail": f"HTML {len(r.text):,}B · 시각 토큰 {len(times)}건"}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": "영화의전당 (부산)", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def probe_dtryx(day):
    t0 = time.monotonic()
    try:
        r = requests.get(
            MT_URL,
            params={"cgid": MT_CGID, "BrandCd": "etc", "CinemaCd": MT_CODE, "playDate": day},
            headers={"User-Agent": UA, "Referer": "https://www.dtryx.com/"},
            timeout=TIMEOUT,
        )
        ms = int((time.monotonic() - t0) * 1000)
        ok = r.status_code == 200 and len(r.text) > 500
        return {"name": "디트릭스 (독립·예술극장망)", "ok": ok, "status": r.status_code, "ms": ms, "count": 0, "detail": f"HTML {len(r.text):,}B"}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"name": "디트릭스 (독립·예술극장망)", "ok": False, "status": 0, "ms": ms, "count": 0, "detail": f"{type(e).__name__}: {str(e)[:120]}"}


def main():
    raw_day = (os.environ.get("PROBE_DATE") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", raw_day):
        day = raw_day
    else:
        day = datetime.now(KST).strftime("%Y-%m-%d")
    ymd = day.replace("-", "")

    net = get_runner_ip()
    results = [
        probe_cgv_curl("0013", "용산아이파크몰", ymd),
        probe_cgv_curl("0005", "서면", ymd),
        probe_cgv_requests("0013", "용산아이파크몰", ymd),
        probe_lotte_seq("1|0001|1016", "월드타워", day),
        probe_lotte_seq("1|0101|2009", "광복", day),
        probe_lotte_theaters(),
        probe_megabox("1351", "코엑스", ymd),
        probe_megabox("0082", "서면대한", ymd),
        probe_dureraum(day),
        probe_dtryx(day),
    ]

    cgv_ok = any(r["ok"] for r in results if r["name"].startswith("CGV"))
    lotte_ok = any(r["ok"] for r in results if r["name"].startswith("롯데"))
    mb_ok = any(r["ok"] for r in results if r["name"].startswith("메가박스"))

    if cgv_ok and lotte_ok and mb_ok:
        verdict = "3대 체인(CGV · 롯데 · 메가박스) 모두 통과 — GitHub Actions만으로 자체 전국 수집 파이프라인 구축 가능!"
    else:
        blocked = [n for n, ok in [("CGV", cgv_ok), ("롯데시네마", lotte_ok), ("메가박스", mb_ok)] if not ok]
        verdict = f"{', '.join(blocked)} 해외 IP 차단 확인 — 막힌 체인은 국내 서버(오라클 클라우드 서울/춘천 무료 티어 또는 국내 셀프호스티드 러너) 경유 필요"

    lines = [
        f"## 전국 극장 API 생존 진단 리포트 ({day} KST)",
        "",
        f"- **실행 환경 IP:** `{net['ip']}` ({net['country']} {net['region']} · {net['org']})",
        f"- **종합 판정:** **{verdict}**",
        "",
        "| 대상 | 결과 | HTTP | 응답시간 | 건수 | 상세 |",
        "| :--- | :---: | :---: | :---: | :---: | :--- |",
    ]
    for r in results:
        badge = "PASS" if r["ok"] else "BLOCKED"
        lines.append(
            f"| {r['name']} | **{badge}** | {r['status'] or '-'} | {r['ms']}ms | {r['count']} | {r['detail'].replace('|', '/')} |"
        )

    md = "\n".join(lines) + "\n"
    print(md)

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as sf:
            sf.write(md)

    report = {
        "date": day,
        "checked_at_kst": datetime.now(KST).isoformat(),
        "runner": net,
        "summary": {"cgv": cgv_ok, "lotte": lotte_ok, "megabox": mb_ok, "verdict": verdict},
        "results": results,
    }
    with open("probe_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
