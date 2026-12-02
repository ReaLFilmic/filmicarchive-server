# 온라인 시네마 (같이 보기)

방을 만들면 3D 극장이 열리고, 좌석에 앉아 같은 영상을 같은 순간에 봅니다.

## 추가·바뀐 파일
- `watch.py` — 방 서버 (Flask Blueprint, SSE + POST, 메모리 보관). 새 라이브러리 없음.
- `gunicorn.conf.py` — workers=1, gthread, threads=200 (실시간 연결용). 시작 명령은 그대로 두면 자동 적용.
- `app.py` — `watch_bp` 등록 2줄.
- `static/index.html` — 「상영 › 온라인 시네마」 로비(방 목록·만들기) 추가.
- `static/watchroom/` — 방 화면: `room.html/css/js`, `theater.js`(3D), `players.js`(유튜브·video·동기화), `subs.js`(자막), `net.js`, `vendor/three`(three.js r170, MIT).

## 지원
- 유튜브 링크(youtu.be, shorts, 시작시각 t=), mp4/webm/mkv 영상 주소, 내 컴퓨터의 mp4·mkv·webm·mov 파일
- 자막: srt, smi(한국 자막), vtt, ass/ssa — UTF-8/UTF-16/CP949 자동 인식, 싱크 조절, 방 공유

## 꼭 알아둘 점
1. 영상 파일은 서버에 올리지 않습니다. 같이 보는 사람이 같은 파일을 각자 고르고, 재생 위치만 서버가 맞춥니다.
2. 방은 서버 메모리에 있어 서버가 재시작되면 사라집니다. gunicorn worker 를 2개 이상으로 바꾸면 방이 갈라집니다.
3. mkv 는 브라우저가 코덱을 지원해야 합니다 (Chrome/Edge: H.264/AAC OK, HEVC/AC3/DTS 는 안 나올 수 있음). mkv 안에 내장된 자막 트랙은 읽지 않습니다 — 외부 자막 파일을 쓰세요.
4. 유튜브는 올린 사람이 외부 재생을 막은 영상은 재생되지 않습니다.
