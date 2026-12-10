<div align="center">

# FILM ARCHIVE

**영화를 기록하고, 탐색하고, 3D 온라인 상영관에서 함께 보는 시네필 웹 플랫폼**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-filmicarchive--server.onrender.com-111114?style=for-the-badge)](https://filmicarchive-server.onrender.com)
[![Python](https://img.shields.io/badge/Python-Flask-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://flask.palletsprojects.com/)
[![Three.js](https://img.shields.io/badge/3D-Three.js%20%7C%20WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-336791?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![MapLibre](https://img.shields.io/badge/3D%20Map-MapLibre%20GL-396CB2?style=for-the-badge)](https://maplibre.org/)
[![WebRTC](https://img.shields.io/badge/Streaming-WebRTC%20%2B%20SSE-333333?style=for-the-badge&logo=webrtc&logoColor=white)](https://webrtc.org/)

[주요 기능](#-주요-기능) · [시스템 아키텍처](#-시스템-아키텍처) · [3D 온라인 상영관](#-3d-온라인-상영관-watchroom) · [성능 최적화](#-성능-및-안정성-최적화) · [설치 및 실행](#-설치-및-실행)

</div>

---

## 프로젝트 소개

**FILM ARCHIVE**는 개인 영화 기록·별점 아카이브를 넘어, **24종 테마의 3D 온라인 시네마 상영관**, **3D 블루레이 진열장**, **스틸컷만으로 작품을 고르는 블라인드 테이스팅**, **영화 촬영지 로케이션 지도**, **미장센 X-Ray 분석**, **실시간 다이나믹 커스텀 테마 스튜디오**를 단일 웹 앱에 통합한 풀스택 시네마 플랫폼입니다.

별도의 번들러나 무거운 프레임워크 없이 **Flask + Vanilla JS + 네이티브 ES 모듈 코드 스플리팅 + Three.js**로 구성되어 있으며, PC와 모바일 브라우저 모두에서 바로 실행됩니다.

---

## 주요 기능

### 1. 홈 & 기록 · 큐레이션
| 메뉴 | 섹션 | 핵심 기능 |
| :--- | :--- | :--- |
| **홈** | 홈 피드 (`mhome`) | 4대 로테이션 큐레이션 덱, 국내 10개 권역 실시간 날씨 맞춤 추천, 기분 문장 추천 모달 |
| **기록** | 평가 · 기록 (`rate`, `record`) | 별점·코멘트·스포일러 가림·감상일 관리, 왓챠피디아 기록 가져오기, 취향 기반 예상 별점 |
| **기록** | 3D 블루레이 진열장 (`shelf`) | Three.js 기반 3D 블루레이 케이스 선반, 공개 프로필 공유 링크 및 유저 커스텀 리스트 |
| **기록** | 콜라주 · 매거진 진 (`collage`, `zine`) | 포토월 콜라주 생성, 모더니스트 아트북·웜 페이퍼 스타일 매거진 진 제작 |
| **기록** | 취향 분석 (`taste`) | 감독·장르·연대별 감상 통계, 영화제·평론 싱크로율 & 소신 픽, 시네필 팔로우 및 취향 궁합 |
| **기록** | 감상 지도 (`coverage`) | 연대 × 국가 감상 공백 히트맵, 공백 채우기 명작 추천, 감독별 필모그래피 완주율 추적 |
| **기록** | 서열 랭킹 (`ranker`) | Elo 1:1 대결 기반 인생 영화 정밀 서열 엔진, 별점 역전 감지, 계정 동기화 및 TOP 10 플레이트 저장 |

### 2. 상영 & 커뮤니티
| 메뉴 | 섹션 | 핵심 기능 |
| :--- | :--- | :--- |
| **상영** | 온라인 시네마 (`together` / `/watch/<code>`) | 24종 3D 상영관, 유튜브·로컬 영상(WebRTC P2P/LiveShare)·발표 슬라이드 동시 감상, SSE 실시간 동기화 |
| **상영** | 극장 시간표 · 좌석 시야 (`cinema`, `seatview`) | 국내 주요 극장 상영 시간표 통합 조회 및 관별 좌석 시야 확인 |
| **상영** | 개봉 달력 · BIFF (`calendar`, `biff`) | 월별 개봉 예정작 캘린더, 부산국제영화제(BIFF) 역대 작품 탐색 |
| **게시판** | 자유게시판 (`board`) | 글·이미지·댓글·좋아요, 온라인 상영회 연동, 비로그인 열람 지원 및 RAM 캐시 가속 |

### 3. 컬렉션 & 인터랙티브 탐색
| 메뉴 | 섹션 | 핵심 기능 |
| :--- | :--- | :--- |
| **컬렉션** | 블라인드 테이스팅 (`tasting`) | 제목·포스터를 가린 무문자 스틸컷만으로 작품을 고르는 직감 탐색기(키보드·스와이프 지원) |
| **컬렉션** | 로케이션 (`atlas`) | MapLibre GL 위성 지도 기반 영화 촬영지 탐색 및 지역별 1일 동선 자동 생성 |
| **컬렉션** | 연도별 영화사 (`yearindex`) | 1920~2026 연도별 4대 영화제·아카데미 수상작, 동시대 한국·세계 영화 단면과 내 별점 대조 |
| **컬렉션** | 극장가 타임머신 (`marquee`) | 특정 날짜(1950~2026) 극장 간판 상영작 복원, 연도별 평균 관람권 참고치 및 내 감상 기록 대조 |
| **컬렉션** | 취침 전 영화 (`bedtime`) | 희망 취침 시각과 남은 러닝타임에 맞춘 영화 추천 |
| **컬렉션** | 크로스오버 (`alchemy`) | 서로 다른 두 영화 또는 자유 키워드를 조합해 새 영화 콘셉트 구상 |
| **컬렉션** | 영화 퀴즈 · 게임 (`quiz`, `shop`) | 스틸컷 맞히기 퀴즈, 3D 시네마 아키텍트 커스텀 상영관 빌더(`/shop3d`) |

### 4. 작품 상세 · 테마 스튜디오
* **통합 평론 연동:** TMDB 기본 정보 + IMDb · 로튼토마토 · 메타크리틱 2단계 고속 조회 및 서버 스냅샷 캐싱
* **시네마 스틸컷 뷰어 & 미장센 X-Ray:** dHash 기반 시각 중복 스틸컷 자동 필터링, 2.5D 깊이 디오라마 및 구도·조명 분석
* **다이나믹 커스텀 테마 스튜디오:** 다크/라이트 베이스, 매트·오로라·리퀴드 글래스 표면, 포인트·배경 색상, 블러 강도, 35mm 미세 필름 그레인, 사진 색상 추출, 작품 상세 포스터 자동 연동, 공유 코드(`FA-...`) 지원

---

## 3D 온라인 상영관 (Watchroom)

`static/watchroom/`에 구축된 Three.js 기반 실시간 멀티플레이어 3D 극장입니다.

* **24종 테마 상영관 (4개 카테고리)**
  * **시네마 · 아레나:** 클래식, IMAX GT, 스피어 돔, 샤넬 VIP, 알리안츠 아레나(주간/야간·파사드 전환), 아이보리
  * **영화 오마주:** 홍콩 94, 스타워즈, 호그와트, 스타크 랩, 잭 래빗, 용문객잔, 트윈픽스
  * **미학 · 시대:** 프루티거 에어로, Y2K, Y2K 퓨처, AGAIN 2016, 월걸, 몰소프트, 1989 한국 백화점, 1990s 한국 마트
  * **리미널:** 노스탤지어, 드림코어, 풀코어
  * **유저 커스텀 상영관:** 시네마 아키텍트 빌더로 바닥·벽·조명·소품을 직접 설계 및 공유
* **영상 · 영사 · 오디오 파이프라인**
  * **다중 소스:** YouTube(CSS3D + 음향 DSP), 직접 영상 URL, 로컬 파일(`MP4/MKV/WebM/MOV` — WebRTC `LiveShare` 실시간 송출 및 `FileStream` 원본 P2P 선택), 발표 슬라이드(PDF/이미지)
  * **영사 효과:** 35mm 코닥 / 16mm / VHS / 흑백 누아르 GLSL 셰이더, 화면비 마스킹, 3D 스크린 자막(SRT/SMI/ASS/MKV 내장 자막)
  * **상호작용:** 1인칭 이동(WASD/터치 조이스틱), 좌석 착석, 파리지앵 와인·LP 라운지 이동, WebRTC 보이스 채팅, 이모지 리액션, AI 관객 밀도 조절

---

## 시스템 아키텍처

```mermaid
flowchart LR
    subgraph Client["Browser (PC / Mobile PWA)"]
        Shell["SPA Shell\nindex.html + app.js"]
        Chunks["Parallel & Lazy Chunks\nhome_decks / dynamic_theme / tab_injects"]
        Tabs["Isolated Tab Views\nstatic/tabs/*.html"]
        WR["3D Watchroom\nroom.js + theater.js + 4 ES Arch Chunks"]
        SW["Service Worker (watch-sw.js)\nCache-First Static + API SWR + P2P Bridge"]
    end

    subgraph Server["Flask Server (Render / Gunicorn)"]
        App["app.py\nOAuth Single-Flight · RAM Brotli/Gzip · Board"]
        BPs["Blueprints\nwatch · critics · cinema · mood · talk · social · lists · biff"]
        PG[("PostgreSQL\nUsers · Records · Posts · Cache")]
    end

    subgraph External["External Services & P2P"]
        OAuth["Google OAuth 2.0"]
        Media["TMDB · Critics · Esri Satellite"]
        RTC["WebRTC P2P / LiveShare\nSTUN / TURN"]
    end

    Shell --> Chunks
    Shell --> Tabs
    Shell <--> SW
    WR <--> SW
    SW <--> App
    App --> BPs
    App <--> PG
    BPs <--> PG
    App <--> OAuth
    BPs <--> Media
    WR <--> RTC
```

---

## 성능 및 안정성 최적화

* **네이티브 ES 모듈 코드 스플리팅**
  * `theater.js`의 20여 개 테마 건축물과 라운지를 4개 지연 로드 청크(`arch_worlds`, `arch_liminal`, `arch_retro`, `arch_lounge`)로 분리해 기본 관 초기 JS 용량을 절반 이하(`~947KB → ~411KB`)로 감축했습니다.
  * `app.js`의 홈 로테이션 덱(`home_decks.js`), 다이나믹 테마(`dynamic_theme.js`), 조건부 탭 인젝터(`tab_injects.js`)를 병렬·지연 분리했습니다.
* **3D 런타임 GPU 최적화**
  * 정적 오브젝트 자동 배칭(`batchStaticGroup`), 정적 섀도우 1회 베이크, 테마 그룹 LRU VRAM 해제, 모바일 재질 경량화(`_optimizeMobileMaterials`)를 적용했습니다.
  * 실시간 적응형 해상도 거버너(Adaptive DPR)와 정지 대기 시 20fps 절전 / 입력 즉시 60~120fps 복귀 루프로 발열과 프레임 드롭을 완화했습니다.
* **네트워크 · 캐싱 · 인증 안정화**
  * 서버 RAM 사전 압축(Gzip-6 + 핵심 부트 스크립트 Brotli-5), 강한 ETag(`304`), 정적 텍스처·청크 `immutable` 장기 캐시, 서비스 워커 `Cache-First` + `Stale-While-Revalidate`를 조합했습니다.
  * 홈 화면 밖 섹션에 CSS `content-visibility: auto`와 카드 `contain: layout style paint`를 적용해 스크롤 레이아웃 비용을 줄였습니다.
  * Google OAuth `/callback` 단일 실행(Single-Flight) 중복 코드 보호와 `no-store` 헤더, 서비스 워커 `navigationPreload` 비활성화로 `invalid_grant` 오류를 차단했습니다.

---

## 디렉터리 구조

```text
filmicarchive-server-main/
├── app.py                        # 메인 Flask 앱, OAuth, 게시판, RAM 정적 캐시, SPA 라우팅
├── watch.py                      # 3D 온라인 상영관 API, SSE 동기화, WebRTC 시그널링, 테이스팅/퀴즈
├── critics.py                    # IMDb · 로튼토마토 · 메타크리틱 2단계 조회 및 스냅샷 캐시
├── mood.py                       # 기분 문장 기반 영화 추천 엔진
├── cinema.py / nationwide.py     # 극장 상영 시간표 및 좌석 시야 API
├── biff.py / talk.py             # BIFF 아카이브 및 이슈 영화 실시간 톡
├── social.py / lists.py          # 팔로우 · 취향 궁합 · 공개 프로필 · 커스텀 리스트
├── db.py / keepalive.py          # PostgreSQL 커넥션 풀 및 서버 유지 헬퍼
└── static/
    ├── index.html                # 메인 SPA 쉘 (초기 부트 프리패치 · 테마 무깜빡임 적용)
    ├── app.js / app.css          # SPA 컨트롤러, 모달, 검색, 홈 피드
    ├── watch-sw.js               # PWA 서비스 워커 (정적 캐시 · API SWR · P2P 스트림)
    ├── shelf3d.js / diorama25d.js / xray.js
    ├── chunks/                   # 병렬·지연 로드 청크 (home_decks, dynamic_theme, tab_injects)
    ├── tabs/                     # 독립 섹션 뷰 (atlas, tasting, bedtime, quiz, together 등)
    └── watchroom/                # 3D 온라인 상영관
        ├── room.html / room.js / room.css
        ├── theater.js / theater_themes.js / architect.js
        ├── live.js / stream.js / mkvsubs.js
        ├── chunks/               # 3D 테마 지연 청크 (arch_worlds, arch_liminal, arch_retro, arch_lounge)
        └── textures/             # PBR WebP 텍스처 및 실사 아카이브 에셋
```

---

## 설치 및 실행

### 1. 요구 사항
* Python 3.10+
* PostgreSQL 데이터베이스
* Google OAuth 2.0 클라이언트 (리디렉션 URI: `http://localhost:5000/callback` 및 배포 도메인 `/callback`)
* TMDB API 키

### 2. 환경 변수 설정 (`.env`)

| 변수명 | 필수 여부 | 설명 |
| :--- | :---: | :--- |
| `FLASK_SECRET` | 필수 | Flask 세션 쿠키 서명 키 (임의의 긴 랜덤 문자열) |
| `DATABASE_URL` | 필수 | PostgreSQL 접속 URI (`postgresql://...`) |
| `GOOGLE_CLIENT_ID` | 필수 | Google Cloud OAuth 2.0 클라이언트 ID |
| `GOOGLE_CLIENT_SECRET` | 필수 | Google Cloud OAuth 2.0 클라이언트 보안 비밀번호 |
| `TMDB_API_KEY` | 필수 | TMDB v3 API 키 |
| `GEMINI_API_KEY` | 선택 | AI 기반 기분 추천·크로스오버 기능 확장 시 사용 |
| `WATCH_TURN_URLS` | 선택 | 방화벽 환경 WebRTC 중계용 TURN 서버 주소(쉼표 구분) |
| `WATCH_TURN_USER` / `WATCH_TURN_PASS` | 선택 | TURN 서버 인증 계정 |
| `RENDER_EXTERNAL_URL` | 배포 시 | Render 배포 URL (HTTPS 쿠키 및 keepalive 활성화) |

### 3. 로컬 실행

```bash
# 1. 저장소 클론 및 이동
git clone <repository-url>
cd filmicarchive-server-main

# 2. 가상환경 생성 및 패키지 설치
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 3. 환경 변수(.env) 작성 후 서버 실행
python app.py
```

### 4. Render 배포 (프로덕션)

```bash
gunicorn app:app --worker-class gthread --workers 1 --threads 16 --timeout 120 --bind 0.0.0.0:$PORT
```

> **참고:** 3D 상영관 SSE 룸 상태와 OAuth 단일 실행 캐시가 프로세스 메모리를 공유하므로 단일 워커 멀티스레드(`--workers 1 --threads 16`) 구성을 권장합니다.

---

## 라이선스 및 데이터 출처

* 영화 메타데이터 및 이미지는 [TMDB API](https://www.themoviedb.org/)를 사용하며, 본 프로젝트는 TMDB의 공식 인증을 받지 않았습니다.
* 로케이션 지도 위성 타일은 Esri ArcGIS World Imagery를 사용합니다.
