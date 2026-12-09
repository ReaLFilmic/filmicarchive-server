# 🎬 Filmic Archive

```text
시네필을 위한 개인 영화 아카이브 · 3D 블루레이 진열장 · 온라인 3D 시네마 플랫폼
```

배포 서버 ❗ https://filmicarchive-server.onrender.com/ ❗

---

## 💡 기획배경

기존 영화 기록 서비스는 단순 별점과 텍스트 리스트 위주라 영화를 수집하고 감상하는 물리적·시각적 즐거움이 아쉬웠습니다. 또한 혼자 영화를 기록·분석하는 경험과, 다른 시네필과 함께 상영관에 모여 감상하고 이야기하는 경험이 서로 단절되어 있었습니다.

이에 **3D 블루레이 진열장, 35mm 광학 영사 엔진이 탑재된 24개 테마 3D 온라인 상영관, 미장센 X-Ray 역설계 및 브라우저 AI 2.5D 디오라마, 촬영지 성지순례 3D 맵, 예술영화 블라인드 테이스팅**까지 영화의 기록·탐색·상영·분석을 하나의 공간에 통합한 **Filmic Archive**를 기획·개발하게 되었습니다.

---

## 🛠️ Tools

* **Backend :** ![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white) ![Flask](https://img.shields.io/badge/Flask-000000?style=flat-square&logo=flask&logoColor=white) ![Gunicorn](https://img.shields.io/badge/Gunicorn-499848?style=flat-square&logo=gunicorn&logoColor=white)
* **Frontend :** ![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Three.js](https://img.shields.io/badge/Three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)
* **AI & Graphics :** ![WebGL](https://img.shields.io/badge/WebGL%20%2F%20GLSL-990000?style=flat-square&logo=webgl&logoColor=white) ![WebGPU](https://img.shields.io/badge/Transformers.js%20WebGPU-FFD21E?style=flat-square&logo=huggingface&logoColor=black)
* **Database :** ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
* **External APIs :** ![TMDB](https://img.shields.io/badge/TMDB%20API-01B4E4?style=flat-square&logo=themoviedatabase&logoColor=white) ![Google OAuth](https://img.shields.io/badge/Google%20OAuth%202.0-4285F4?style=flat-square&logo=google&logoColor=white)
* **Deployment :** ![Render](https://img.shields.io/badge/Render-46E3B7?style=flat-square&logo=render&logoColor=black) ![Git](https://img.shields.io/badge/Git-F05032?style=flat-square&logo=git&logoColor=white)

---

## 🗂️ ERD

```mermaid
erDiagram
    users ||--o{ records : "작성"
    users ||--o{ posts : "작성"
    users ||--o{ post_comments : "작성"
    users ||--o{ post_likes : "좋아요"
    users ||--o{ post_images : "업로드"
    users ||--o{ custom_theaters : "설계"
    users ||--o{ custom_theater_likes : "좋아요"
    users ||--o{ screenings : "개설"
    posts ||--o{ post_comments : "댓글"
    posts ||--o{ post_likes : "좋아요"
    posts ||--o{ post_images : "첨부"
    custom_theaters ||--o{ custom_theater_likes : "좋아요"
    records }o--|| tmdb_film_meta : "메타데이터 참조"

    users {
        serial id PK
        text email
        text name
        text nickname
        timestamptz created_at
    }
    records {
        int user_id PK,FK
        int tmdb_id PK
        numeric score
        text comment
        date watched_at
        text status
        boolean spoiler
        timestamptz updated_at
    }
    tmdb_film_meta {
        int tmdb_id PK
        jsonb payload
        timestamptz updated_at
    }
    posts {
        serial id PK
        int user_id FK
        text title
        text body
        timestamptz created_at
        timestamptz deleted_at
    }
    post_comments {
        serial id PK
        int post_id FK
        int user_id FK
        text body
        timestamptz created_at
    }
    post_likes {
        int post_id PK,FK
        int user_id PK,FK
        timestamptz created_at
    }
    post_images {
        serial id PK
        int post_id FK
        int user_id FK
        text mime
        bytea data
    }
    screenings {
        text room_code PK
        int post_id
        int host_user_id FK
        text host_key
        text title
        text theme
        text control
        int max_people
        timestamptz start_at
    }
    custom_theaters {
        serial id PK
        int user_id FK
        text author_name
        text name
        text description
        jsonb config
        boolean is_public
        int use_count
    }
    custom_theater_likes {
        int theater_id PK,FK
        int user_id PK,FK
        timestamptz created_at
    }
    quiz_stills_cache {
        int tmdb_id PK
        text source
        jsonb stills
        timestamptz updated_at
    }
    curated_resolve_cache {
        text cache_key PK
        jsonb payload
        timestamptz updated_at
    }
```

---

## 🔥 사이트 소개

### 1. 메인 홈 · 기분 맞춤 추천 · 시네마 큐레이션
▶ **주 기능:** 24종 기분/상황 프리셋 및 한 줄 입력 맞춤 추천, 260여 개 테마 큐레이션, 날씨 연동 추천, PC/모바일 반응형 탐색
> *(스크린샷 삽입 위치: `![메인 페이지](docs/images/01_home.png)`)*

### 2. 작품 상세 · 미장센 X-Ray · AI 2.5D 디오라마
▶ **주 기능:** TMDB·IMDb·로튼토마토·메타크리틱 통합 평점, 국내 OTT 바로가기, 스틸컷 구도·소실점·조명·색온도 역설계(X-Ray), 브라우저 내 `Depth Anything V2` 2.5D 입체 디오라마
> *(스크린샷 삽입 위치: `![미장센 X-Ray](docs/images/02_xray_d25.png)`)*

### 3. 3D 블루레이 진열장 · 콜라주 · 매거진 진(Zine)
▶ **주 기능:** 내 서재 기반 3D 인터랙티브 블루레이 진열장 및 공개 프로필(`/u/닉네임`), 비로그인 지원 포스터 콜라주 PNG 생성, 모더니스트 아트북/웜 페이퍼 매거진 진 제작
> *(스크린샷 삽입 위치: `![3D 진열장](docs/images/03_shelf3d.png)`)*

### 4. 온라인 3D 시네마 · 35mm 광학 영사 · 시네마 아키텍트
▶ **주 기능:** 알리안츠 아레나·스피어 돔·프루티거 에어로 등 24종 3D 상영관, 유튜브/로컬 P2P 동시 관람, GLSL 35mm 코닥·흑백 누아르 필름 그레인 셰이더, PC 전용 실시간 2.5D 영상 디오라마, 유저 3D 상영관 빌더(시네마 아키텍트)
> *(스크린샷 삽입 위치: `![온라인 3D 시네마](docs/images/04_watchroom.png)`)*

### 5. 컬렉션 탐색 도구 (블라인드 테이스팅 · 취침 전 영화 · 성지순례 3D · DNA 연금술 · 영화 퀴즈)
▶ **주 기능:**
* **블라인드 테이스팅:** 112편 예술·작가주의 중심 미평가 영화의 고화질 무문자 스틸컷만 보고 직감으로 선택하면 전체 정보 공개
* **취침 전 딱 끝나는 영화:** 현재 시각과 희망 종료 시각을 다이얼로 맞춰 엔딩 크레딧 제외 기준 딱 맞는 작품 & OTT 추천
* **성지순례 3D:** 전 세계 영화 촬영지 3D 지구본 및 스트리트뷰 탐색
* **DNA 연금술:** 6개 카테고리 32종 시네필 추천 조합과 두 영화의 서사 문법·미장센 융합 시놉시스 생성
* **영화 퀴즈:** 검증된 무문자 스틸컷 은행 기반 데일리·무작위 스틸 퀴즈
> *(스크린샷 삽입 위치: `![컬렉션 도구](docs/images/05_collection.png)`)*

---

## ⚡ 성능 최적화 아키텍처

* **Service Worker (`watch-sw.js`):** 버전 고정 JS/CSS/탭 HTML·3D PBR 텍스처·AI 런타임 Cache-First, TMDB 포스터 LRU 캐싱, 홈 부트 번들 Stale-While-Revalidate + 로컬 파일 P2P Range 스트리밍 통합
* **PostgreSQL 영구 메타데이터 캐시 (`tmdb_film_meta`):** 재로그인 시 수백 편의 서재 메타데이터를 `/me?with_records=1` 단일 응답으로 즉시 복원
* **서버 RAM 사전 압축 & 부팅 선예열:** 핵심 정적 자산 RAM Gzip(level 9) 적재, 예술영화 테이스팅·퀴즈·취침 전 영화 부팅 병렬 예열
* **3D 렌더링 최적화:** 모바일 `MeshPhysicalMaterial` 분기 경량화, 스크린 반사광 샘플링 스로틀링, AABB 고속 좌석 레이캐스팅

---

## 🚀 로컬 실행 방법

```bash
git clone https://github.com/<your-username>/filmicarchive-server.git
cd filmicarchive-server
pip install -r requirements.txt
```

`.env` 파일에 아래 환경변수를 설정한 뒤 실행합니다.

```env
DATABASE_URL=postgresql://user:password@host:5432/dbname
SECRET_KEY=your-secret-key
TMDB_API_KEY=your-tmdb-api-key
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
```

```bash
gunicorn app:app --bind 0.0.0.0:5000 --workers 1 --threads 8
```
