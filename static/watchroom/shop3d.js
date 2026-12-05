import * as THREE from "three";

// ═══════════════════════════════════════════════════════════════════════════
// 1. 60편 블루레이 카탈로그 (5개 구역 × 12편, 실제 TMDB 공식 포스터 연동)
// ═══════════════════════════════════════════════════════════════════════════
const CATALOG = [
  // ── 구역 1: SF · 액션 · 스릴러 (sf) — 12편 ──
  { id: "interstellar", tmdbId: 157336, ko: "인터스텔라", en: "Interstellar", year: 2014, decade: 2010,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "sf", genres: ["SF", "드라마", "우주"],
    mood: "#1d3247", tags: ["우주", "웜홀", "시간", "가족", "한스 짐머", "블랙홀"] },
  { id: "inception", tmdbId: 27205, ko: "인셉션", en: "Inception", year: 2010, decade: 2010,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "sf", genres: ["SF", "액션", "스릴러"],
    mood: "#1c2838", tags: ["꿈", "무의식", "팽이", "하이스트", "한스 짐머"] },
  { id: "darkknight", tmdbId: 155, ko: "다크 나이트", en: "The Dark Knight", year: 2008, decade: 2000,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "sf", genres: ["액션", "범죄", "스릴러"],
    mood: "#141d29", tags: ["히어로", "조커", "고담", "배트맨", "아카데미"] },
  { id: "matrix", tmdbId: 603, ko: "매트릭스", en: "The Matrix", year: 1999, decade: 1990,
    dir: "워쇼스키 자매", country: "미국", aisle: "sf", genres: ["SF", "액션"],
    mood: "#102418", tags: ["가상현실", "사이버펑크", "빨간약", "총격전"] },
  { id: "br2049", tmdbId: 335984, ko: "블레이드 러너 2049", en: "Blade Runner 2049", year: 2017, decade: 2010,
    dir: "드니 빌뇌브", country: "미국", aisle: "sf", genres: ["SF", "누아르", "미스터리"],
    mood: "#3b2316", tags: ["사이버펑크", "디스토피아", "안드로이드", "영상미", "로저 디킨스"] },
  { id: "dune", tmdbId: 438631, ko: "듄", en: "Dune", year: 2021, decade: 2020,
    dir: "드니 빌뇌브", country: "미국", aisle: "sf", genres: ["SF", "모험", "액션"],
    mood: "#443220", tags: ["사막", "우주", "대서사", "한스 짐머"] },
  { id: "arrival", tmdbId: 329865, ko: "컨택트", en: "Arrival", year: 2016, decade: 2010,
    dir: "드니 빌뇌브", country: "미국", aisle: "sf", genres: ["SF", "드라마", "미스터리"],
    mood: "#212b33", tags: ["외계인", "언어학", "시간", "우주", "철학"] },
  { id: "madmax", tmdbId: 76341, ko: "매드맥스: 분노의 도로", en: "Mad Max: Fury Road", year: 2015, decade: 2010,
    dir: "조지 밀러", country: "호주", aisle: "sf", genres: ["액션", "SF", "모험"],
    mood: "#4d2713", tags: ["사막", "카체이싱", "아드레날린", "종말"] },
  { id: "2001", tmdbId: 62, ko: "2001 스페이스 오디세이", en: "2001: A Space Odyssey", year: 1968, decade: 1960,
    dir: "스탠리 큐브릭", country: "영국", aisle: "sf", genres: ["SF", "고전", "우주"],
    mood: "#121521", tags: ["우주", "인공지능", "고전", "철학", "모노리스"] },
  { id: "t2", tmdbId: 280, ko: "터미네이터 2: 심판의 날", en: "Terminator 2: Judgment Day", year: 1991, decade: 1990,
    dir: "제임스 카메론", country: "미국", aisle: "sf", genres: ["SF", "액션"],
    mood: "#172536", tags: ["인공지능", "시간여행", "사이보그", "총격전"] },
  { id: "alien", tmdbId: 348, ko: "에이리언", en: "Alien", year: 1979, decade: 1970,
    dir: "리들리 스콧", country: "미국", aisle: "sf", genres: ["SF", "호러", "우주"],
    mood: "#101b16", tags: ["우주선", "괴물", "고전", "생존", "우주"] },
  { id: "gravity", tmdbId: 49047, ko: "그래비티", en: "Gravity", year: 2013, decade: 2010,
    dir: "알폰소 쿠아론", country: "미국", aisle: "sf", genres: ["SF", "스릴러", "우주"],
    mood: "#122136", tags: ["우주", "롱테이크", "생존", "아카데미"] },

  // ── 구역 2: 클래식 · 서스펜스 · 호러 (horror) — 12편 ──
  { id: "psycho", tmdbId: 539, ko: "싸이코", en: "Psycho", year: 1960, decade: 1960,
    dir: "알프레드 히치콕", country: "미국", aisle: "horror", genres: ["스릴러", "호러", "고전"],
    mood: "#1c1c21", tags: ["흑백", "서스펜스", "모텔", "반전", "고전", "샤워신"] },
  { id: "vertigo", tmdbId: 426, ko: "현기증", en: "Vertigo", year: 1958, decade: 1950,
    dir: "알프레드 히치콕", country: "미국", aisle: "horror", genres: ["미스터리", "스릴러", "고전"],
    mood: "#361c18", tags: ["서스펜스", "집착", "고전", "샌프란시스코", "고소공포증"] },
  { id: "rearwindow", tmdbId: 567, ko: "이창", en: "Rear Window", year: 1954, decade: 1950,
    dir: "알프레드 히치콕", country: "미국", aisle: "horror", genres: ["미스터리", "스릴러", "고전"],
    mood: "#2d251b", tags: ["서스펜스", "관음", "사진작가", "고전", "아파트"] },
  { id: "shining", tmdbId: 694, ko: "샤이닝", en: "The Shining", year: 1980, decade: 1980,
    dir: "스탠리 큐브릭", country: "미국", aisle: "horror", genres: ["호러", "스릴러", "고전"],
    mood: "#332216", tags: ["호텔", "겨울", "광기", "고립", "미로"] },
  { id: "lambs", tmdbId: 274, ko: "양들의 침묵", en: "The Silence of the Lambs", year: 1991, decade: 1990,
    dir: "조나단 드미", country: "미국", aisle: "horror", genres: ["스릴러", "범죄", "호러"],
    mood: "#26231e", tags: ["심리전", "연쇄살인", "아카데미", "FBI", "한니발"] },
  { id: "getout", tmdbId: 419430, ko: "겟 아웃", en: "Get Out", year: 2017, decade: 2010,
    dir: "조던 필", country: "미국", aisle: "horror", genres: ["호러", "스릴러", "미스터리"],
    mood: "#1a2029", tags: ["풍자", "반전", "최면", "아카데미"] },
  { id: "midsommar", tmdbId: 530385, ko: "미드소마", en: "Midsommar", year: 2019, decade: 2010,
    dir: "아리 에스터", country: "미국", aisle: "horror", genres: ["호러", "미스터리", "드라마"],
    mood: "#38351c", tags: ["백야", "스웨덴", "컬트", "A24", "민속공포"] },
  { id: "hereditary", tmdbId: 493922, ko: "유전", en: "Hereditary", year: 2018, decade: 2010,
    dir: "아리 에스터", country: "미국", aisle: "horror", genres: ["호러", "미스터리", "스릴러"],
    mood: "#261c18", tags: ["가족", "오컬트", "A24", "미니어처"] },
  { id: "exorcist", tmdbId: 9552, ko: "엑소시스트", en: "The Exorcist", year: 1973, decade: 1970,
    dir: "윌리엄 프리드킨", country: "미국", aisle: "horror", genres: ["호러", "고전"],
    mood: "#171c26", tags: ["오컬트", "악령", "구마", "고전"] },
  { id: "thing", tmdbId: 1091, ko: "괴물 (1982)", en: "The Thing", year: 1982, decade: 1980,
    dir: "존 카펜터", country: "미국", aisle: "horror", genres: ["호러", "SF", "미스터리"],
    mood: "#162938", tags: ["남극", "고립", "괴물", "의심", "겨울"] },
  { id: "rosemary", tmdbId: 805, ko: "로즈메리의 아기", en: "Rosemary's Baby", year: 1968, decade: 1960,
    dir: "로만 폴란스키", country: "미국", aisle: "horror", genres: ["호러", "스릴러", "고전"],
    mood: "#2e1f1c", tags: ["오컬트", "아파트", "불안", "고전"] },
  { id: "kane", tmdbId: 15, ko: "시민 케인", en: "Citizen Kane", year: 1941, decade: 1940,
    dir: "오슨 웰스", country: "미국", aisle: "horror", genres: ["드라마", "미스터리", "고전"],
    mood: "#1e1d1c", tags: ["흑백", "고전", "언론", "로즈버드", "딥포커스"] },

  // ── 구역 3: 한국영화 · 범죄 · 누아르 (kr) — 12편 ──
  { id: "parasite", tmdbId: 496243, ko: "기생충", en: "Parasite", year: 2019, decade: 2010,
    dir: "봉준호", country: "한국", aisle: "kr", genres: ["스릴러", "드라마", "블랙코미디"],
    mood: "#1d261d", tags: ["계급", "아카데미", "칸", "반전", "한국", "황금종려상"] },
  { id: "memories", tmdbId: 11423, ko: "살인의 추억", en: "Memories of Murder", year: 2003, decade: 2000,
    dir: "봉준호", country: "한국", aisle: "kr", genres: ["범죄", "스릴러", "미스터리"],
    mood: "#29241b", tags: ["형사", "실화", "비", "한국", "수사"] },
  { id: "oldboy", tmdbId: 670, ko: "올드보이", en: "Oldboy", year: 2003, decade: 2000,
    dir: "박찬욱", country: "한국", aisle: "kr", genres: ["스릴러", "미스터리", "범죄"],
    mood: "#2b161b", tags: ["복수", "장도리", "반전", "한국", "칸"] },
  { id: "decision", tmdbId: 705996, ko: "헤어질 결심", en: "Decision to Leave", year: 2022, decade: 2020,
    dir: "박찬욱", country: "한국", aisle: "kr", genres: ["미스터리", "로맨스", "스릴러"],
    mood: "#152a30", tags: ["형사", "안개", "바다", "한국", "칸"] },
  { id: "handmaiden", tmdbId: 290098, ko: "아가씨", en: "The Handmaiden", year: 2016, decade: 2010,
    dir: "박찬욱", country: "한국", aisle: "kr", genres: ["스릴러", "로맨스", "드라마"],
    mood: "#2b1e28", tags: ["반전", "미장센", "시대극", "한국", "칸"] },
  { id: "burning", tmdbId: 491584, ko: "버닝", en: "Burning", year: 2018, decade: 2010,
    dir: "이창동", country: "한국", aisle: "kr", genres: ["미스터리", "드라마", "스릴러"],
    mood: "#301d19", tags: ["비닐하우스", "무라카미 하루키", "한국", "칸", "여운"] },
  { id: "wailing", tmdbId: 293670, ko: "곡성", en: "The Wailing", year: 2016, decade: 2010,
    dir: "나홍진", country: "한국", aisle: "kr", genres: ["호러", "미스터리", "스릴러"],
    mood: "#1e211b", tags: ["오컬트", "시골", "형사", "한국", "칸", "비"] },
  { id: "godfather", tmdbId: 238, ko: "대부", en: "The Godfather", year: 1972, decade: 1970,
    dir: "프랜시스 포드 코폴라", country: "미국", aisle: "kr", genres: ["범죄", "드라마", "고전"],
    mood: "#1f1812", tags: ["마피아", "가족", "고전", "느와르", "아카데미"] },
  { id: "pulpfiction", tmdbId: 680, ko: "펄프 픽션", en: "Pulp Fiction", year: 1994, decade: 1990,
    dir: "쿠엔틴 타란티노", country: "미국", aisle: "kr", genres: ["범죄", "블랙코미디"],
    mood: "#301d15", tags: ["옴니버스", "대사", "레트로", "갱스터", "칸", "황금종려상"] },
  { id: "se7en", tmdbId: 807, ko: "세븐", en: "Se7en", year: 1995, decade: 1990,
    dir: "데이빗 핀처", country: "미국", aisle: "kr", genres: ["범죄", "스릴러", "미스터리"],
    mood: "#1f2018", tags: ["연쇄살인", "비", "형사", "충격결말"] },
  { id: "taxidriver", tmdbId: 103, ko: "택시 드라이버", en: "Taxi Driver", year: 1976, decade: 1970,
    dir: "마틴 스코세이지", country: "미국", aisle: "kr", genres: ["범죄", "드라마", "누아르"],
    mood: "#2b2114", tags: ["뉴욕", "밤거리", "고독", "칸", "황금종려상", "고전"] },
  { id: "nocountry", tmdbId: 6977, ko: "노인을 위한 나라는 없다", en: "No Country for Old Men", year: 2007, decade: 2000,
    dir: "코엔 형제", country: "미국", aisle: "kr", genres: ["범죄", "스릴러", "느와르"],
    mood: "#33261b", tags: ["사막", "동전", "추격", "아카데미", "무음악"] },

  // ── 구역 4: 거장 · 아트하우스 (auteur) — 12편 ──
  { id: "itmfl", tmdbId: 843, ko: "화양연화", en: "In the Mood for Love", year: 2000, decade: 2000,
    dir: "왕가위", country: "홍콩", aisle: "auteur", genres: ["로맨스", "드라마", "아트하우스"],
    mood: "#3d1619", tags: ["홍콩", "치파오", "여운", "영상미", "사랑", "칸"] },
  { id: "chungking", tmdbId: 11104, ko: "중경삼림", en: "Chungking Express", year: 1994, decade: 1990,
    dir: "왕가위", country: "홍콩", aisle: "auteur", genres: ["로맨스", "드라마", "아트하우스"],
    mood: "#1b2e2a", tags: ["홍콩", "파인애플", "유통기한", "네온", "사랑"] },
  { id: "stalker", tmdbId: 1398, ko: "스토커", en: "Stalker", year: 1979, decade: 1970,
    dir: "안드레이 타르코프스키", country: "소련", aisle: "auteur", genres: ["SF", "아트하우스", "고전"],
    mood: "#24241c", tags: ["슬로우시네마", "존", "철학", "롱테이크", "시적영화"] },
  { id: "solaris", tmdbId: 593, ko: "솔라리스", en: "Solaris", year: 1972, decade: 1970,
    dir: "안드레이 타르코프스키", country: "소련", aisle: "auteur", genres: ["SF", "아트하우스", "우주"],
    mood: "#1b262e", tags: ["슬로우시네마", "우주", "기억", "바다", "칸"] },
  { id: "mirror", tmdbId: 1396, ko: "거울", en: "Mirror", year: 1975, decade: 1970,
    dir: "안드레이 타르코프스키", country: "소련", aisle: "auteur", genres: ["드라마", "아트하우스", "고전"],
    mood: "#242622", tags: ["슬로우시네마", "기억", "시적영화", "롱테이크"] },
  { id: "coldwar", tmdbId: 440298, ko: "콜드 워", en: "Cold War", year: 2018, decade: 2010,
    dir: "파벨 파블리코프스키", country: "폴란드", aisle: "auteur", genres: ["로맨스", "음악", "아트하우스"],
    mood: "#1d1d21", tags: ["흑백", "재즈", "폴란드", "칸", "사랑", "4:3"] },
  { id: "yiyi", tmdbId: 25538, ko: "하나 그리고 둘", en: "Yi Yi", year: 2000, decade: 2000,
    dir: "에드워드 양", country: "대만", aisle: "auteur", genres: ["드라마", "아트하우스"],
    mood: "#1b2633", tags: ["대만", "가족", "타이베이", "칸", "사진"] },
  { id: "tokyostory", tmdbId: 18148, ko: "동경 이야기", en: "Tokyo Story", year: 1953, decade: 1950,
    dir: "오즈 야스지로", country: "일본", aisle: "auteur", genres: ["드라마", "고전", "아트하우스"],
    mood: "#242320", tags: ["흑백", "일본", "가족", "다다미쇼트", "고전"] },
  { id: "shoplifters", tmdbId: 505192, ko: "어느 가족", en: "Shoplifters", year: 2018, decade: 2010,
    dir: "고레에다 히로카즈", country: "일본", aisle: "auteur", genres: ["드라마", "아트하우스"],
    mood: "#29231d", tags: ["일본", "가족", "칸", "황금종려상", "여운"] },
  { id: "drivemycar", tmdbId: 758866, ko: "드라이브 마이 카", en: "Drive My Car", year: 2021, decade: 2020,
    dir: "하마구치 류스케", country: "일본", aisle: "auteur", genres: ["드라마", "아트하우스"],
    mood: "#301c1c", tags: ["일본", "무라카미 하루키", "연극", "칸", "아카데미", "사브"] },
  { id: "portrait", tmdbId: 531428, ko: "타오르는 여인의 초상", en: "Portrait of a Lady on Fire", year: 2019, decade: 2010,
    dir: "셀린 시아마", country: "프랑스", aisle: "auteur", genres: ["로맨스", "드라마", "아트하우스"],
    mood: "#33221d", tags: ["프랑스", "화가", "바다", "칸", "시대극", "사랑"] },
  { id: "gbh", tmdbId: 120467, ko: "그랜드 부다페스트 호텔", en: "Grand Budapest Hotel", year: 2014, decade: 2010,
    dir: "웨스 앤더슨", country: "미국", aisle: "auteur", genres: ["코미디", "드라마", "아트하우스"],
    mood: "#402230", tags: ["색감", "대칭", "동화", "유럽", "호텔"] },

  // ── 구역 5: 드라마 · 로맨스 · 애니 (drama) — 12편 ──
  { id: "lalaland", tmdbId: 313369, ko: "라라랜드", en: "La La Land", year: 2016, decade: 2010,
    dir: "데이미언 셔젤", country: "미국", aisle: "drama", genres: ["로맨스", "음악", "드라마"],
    mood: "#261d40", tags: ["재즈", "뮤지컬", "꿈", "LA", "사랑", "아카데미"] },
  { id: "whiplash", tmdbId: 244786, ko: "위플래쉬", en: "Whiplash", year: 2014, decade: 2010,
    dir: "데이미언 셔젤", country: "미국", aisle: "drama", genres: ["드라마", "음악"],
    mood: "#302312", tags: ["재즈", "드럼", "광기", "집념", "아카데미"] },
  { id: "beforesunrise", tmdbId: 76, ko: "비포 선라이즈", en: "Before Sunrise", year: 1995, decade: 1990,
    dir: "리처드 링클레이터", country: "미국", aisle: "drama", genres: ["로맨스", "드라마"],
    mood: "#2d241c", tags: ["여행", "비엔나", "대화", "하루", "유럽"] },
  { id: "eternal", tmdbId: 38, ko: "이터널 선샤인", en: "Eternal Sunshine", year: 2004, decade: 2000,
    dir: "미셸 공드리", country: "미국", aisle: "drama", genres: ["로맨스", "SF", "드라마"],
    mood: "#1b2c3b", tags: ["기억", "이별", "겨울", "감성"] },
  { id: "her", tmdbId: 152601, ko: "그녀", en: "Her", year: 2013, decade: 2010,
    dir: "스파이크 존즈", country: "미국", aisle: "drama", genres: ["로맨스", "SF", "드라마"],
    mood: "#422120", tags: ["인공지능", "고독", "사랑", "색감", "아카데미"] },
  { id: "shawshank", tmdbId: 278, ko: "쇼생크 탈출", en: "The Shawshank Redemption", year: 1994, decade: 1990,
    dir: "프랭크 다라본트", country: "미국", aisle: "drama", genres: ["드라마", "고전"],
    mood: "#202b36", tags: ["희망", "감옥", "우정", "명작"] },
  { id: "paradiso", tmdbId: 11216, ko: "시네마 천국", en: "Cinema Paradiso", year: 1988, decade: 1980,
    dir: "주세페 토르나토레", country: "이탈리아", aisle: "drama", genres: ["드라마", "로맨스", "고전"],
    mood: "#332517", tags: ["영화사랑", "추억", "이탈리아", "감동", "아카데미"] },
  { id: "truman", tmdbId: 37165, ko: "트루먼 쇼", en: "The Truman Show", year: 1998, decade: 1990,
    dir: "피터 위어", country: "미국", aisle: "drama", genres: ["드라마", "코미디", "SF"],
    mood: "#1d3145", tags: ["리얼리티", "자유", "미디어", "감동"] },
  { id: "oppenheimer", tmdbId: 872585, ko: "오펜하이머", en: "Oppenheimer", year: 2023, decade: 2020,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "drama", genres: ["드라마", "역사", "스릴러"],
    mood: "#382112", tags: ["전기", "아카데미", "원자폭탄", "흑백", "IMAX"] },
  { id: "spirited", tmdbId: 129, ko: "센과 치히로의 행방불명", en: "Spirited Away", year: 2001, decade: 2000,
    dir: "미야자키 하야오", country: "일본", aisle: "drama", genres: ["애니메이션", "판타지", "모험"],
    mood: "#2e1b29", tags: ["지브리", "판타지", "일본", "온천", "아카데미"] },
  { id: "mononoke", tmdbId: 128, ko: "모노노케 히메", en: "Princess Mononoke", year: 1997, decade: 1990,
    dir: "미야자키 하야오", country: "일본", aisle: "drama", genres: ["애니메이션", "판타지", "액션"],
    mood: "#192d22", tags: ["지브리", "자연", "일본", "판타지"] },
  { id: "yourname", tmdbId: 372058, ko: "너의 이름은.", en: "Your Name.", year: 2016, decade: 2010,
    dir: "신카이 마코토", country: "일본", aisle: "drama", genres: ["애니메이션", "로맨스", "판타지"],
    mood: "#1b2847", tags: ["혜성", "일본", "시간", "사랑", "영상미"] },
];

// ═══════════════════════════════════════════════════════════════════════════
// 2. 난이도 설정 (보통 / 어려움 / 시네필)
// ═══════════════════════════════════════════════════════════════════════════
const DIFFICULTIES = {
  normal: {
    key: "normal",
    label: "보통",
    mult: 1.0,
    dailyTarget: 6,
    patience: 75,
    hintAllowed: true,
    hintCost: 0,
    maxMistakes: 99,
    wrongTimePenalty: 0,
    hideHoverMeta: false,
    hideHeldGenres: false,
    minTier: 0,
    maxTier: 1,
    note: "75초 여유 시간 · 무료 힌트 · 호버 시 감독/연도 표시 · 오답 시 재도전 가능",
  },
  hard: {
    key: "hard",
    label: "어려움",
    mult: 1.4,
    dailyTarget: 8,
    patience: 48,
    hintAllowed: true,
    hintCost: 3000,
    maxMistakes: 2,
    wrongTimePenalty: 12,
    hideHoverMeta: true,
    hideHeldGenres: false,
    minTier: 1,
    maxTier: 2,
    note: "48초 제한 · 힌트 ₩3,000 차감 · 호버 시 제목만 표시 · 2회 오답 시 손님 퇴장 · 보상 1.4배",
  },
  cinephile: {
    key: "cinephile",
    label: "시네필",
    mult: 2.0,
    dailyTarget: 10,
    patience: 34,
    hintAllowed: false,
    hintCost: 0,
    maxMistakes: 1,
    wrongTimePenalty: 0,
    hideHoverMeta: true,
    hideHeldGenres: true,
    minTier: 2,
    maxTier: 3,
    note: "34초 제한 · 힌트 금지 · 감독/장르 단서 숨김 · 1회 오답 즉시 퇴장 · 고난도 시네필 질문 · 보상 2.0배",
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// 3. 손님 페르소나 & 난이도별 요청 시나리오 (tier 0=보통, 1=중급, 2=어려움, 3=시네필)
// ═══════════════════════════════════════════════════════════════════════════
const PERSONAS = [
  { name: "지민", role: "영화과 학생", coat: 0x3b4d63, hair: 0x1a1512, skin: 0xe6be9e, badge: "#3b82f6" },
  { name: "현우", role: "퇴근길 직장인", coat: 0x2d3238, hair: 0x181614, skin: 0xdeb391, badge: "#64748b" },
  { name: "서연", role: "시네필 단골", coat: 0x6e2b36, hair: 0x261a14, skin: 0xebd0b8, badge: "#d9466a" },
  { name: "도윤", role: "사운드 엔지니어", coat: 0x27473c, hair: 0x171717, skin: 0xdcb08c, badge: "#10b981" },
  { name: "민서", role: "독립출판 편집자", coat: 0x7c5a3c, hair: 0x2e1f16, skin: 0xe8c7ac, badge: "#d9933b" },
  { name: "준호", role: "블루레이 수집가", coat: 0x453759, hair: 0x1e1916, skin: 0xd8ac88, badge: "#8b5cf6" },
  { name: "하은", role: "재즈 피아니스트", coat: 0x5c2d42, hair: 0x141212, skin: 0xecd2bc, badge: "#ec4899" },
  { name: "태현", role: "영화 평론가", coat: 0x334756, hair: 0x221b15, skin: 0xdba984, badge: "#0ea5e9" },
];

const REQUESTS = [
  // ── Tier 0 (보통: 명확한 감독·장르) ──
  { tier: 0, quote: "크리스토퍼 놀란 감독 작품 중 하나 추천해 주세요! 오늘 밤 크게 틀어놓고 보고 싶어요.",
    hint: "SF · 스릴러 또는 드라마 코너에 놀란 감독 작품이 4편 있어요.",
    test: f => f.dir === "크리스토퍼 놀란", reward: 20000 },
  { tier: 0, quote: "박찬욱 감독 특유의 미장센이 돋보이는 한국영화 블루레이 있을까요?",
    hint: "한국 · 범죄 코너에서 박찬욱 감독 작품(올드보이·아가씨·헤어질 결심)을 찾아보세요.",
    test: f => f.dir === "박찬욱", reward: 20000 },
  { tier: 0, quote: "봉준호 감독 블루레이를 모으고 있는데, 재고 있는 걸로 아무거나 한 편 꺼내주세요.",
    hint: "한국 · 범죄 코너의 기생충 또는 살인의 추억을 확인해 보세요.",
    test: f => f.dir === "봉준호", reward: 20000 },
  { tier: 0, quote: "우주 배경의 묵직한 SF 블루레이가 필요해요. 4K 화질로 우주를 보고 싶거든요.",
    hint: "SF · 스릴러 코너(또는 거장 코너 솔라리스)에서 우주 작품을 골라보세요.",
    test: f => f.genres.includes("우주") || f.tags.includes("우주"), reward: 19000 },
  { tier: 0, quote: "연인과 함께 보기 좋은 감성적인 로맨스 영화 블루레이 하나만 골라주세요.",
    hint: "드라마 · 로맨스 또는 거장 · 아트 코너에 로맨스 명작들이 모여 있어요.",
    test: f => f.genres.includes("로맨스"), reward: 18000 },
  { tier: 0, quote: "지브리 감성이 담긴 미야자키 하야오 감독 애니메이션 블루레이를 선물하려고 해요!",
    hint: "드라마 · 로맨스 코너에서 센과 치히로 또는 모노노케 히메를 찾아보세요.",
    test: f => f.dir === "미야자키 하야오", reward: 21000 },
  { tier: 0, quote: "알프레드 히치콕 감독의 클래식 서스펜스 블루레이 한 편 추천해 주실래요?",
    hint: "클래식 · 호러 코너(3번)에 싸이코·현기증·이창이 꽂혀 있어요.",
    test: f => f.dir === "알프레드 히치콕", reward: 21000 },
  { tier: 0, quote: "오늘 밤 오싹하게 볼 수 있는 호러·공포 영화 블루레이 추천 부탁드려요!",
    hint: "클래식 · 호러 코너(3번)나 한국 · 범죄 코너(곡성)를 살펴보세요.",
    test: f => f.genres.includes("호러"), reward: 19000 },
  { tier: 0, quote: "재즈 음악이 핵심인 영화 블루레이가 있을까요? 사운드 빵빵하게 듣고 싶어요.",
    hint: "드라마 코너의 라라랜드·위플래쉬 또는 거장 코너의 콜드 워가 재즈 영화예요.",
    test: f => f.tags.includes("재즈"), reward: 21000 },
  { tier: 0, quote: "드니 빌뇌브 감독의 압도적인 SF 영상미를 블루레이로 소장하고 싶어요.",
    hint: "SF · 스릴러 코너의 블레이드 러너 2049, 듄, 컨택트 중 하나를 꺼내주세요.",
    test: f => f.dir === "드니 빌뇌브", reward: 21000 },

  // ── Tier 1 (중급: 시대/국가/분위기 조합) ──
  { tier: 1, quote: "90년대에 개봉한 명작 블루레이를 찾고 있어요. 장르는 상관없어요!",
    hint: "1990~1999년 개봉작(매트릭스, 터미네이터 2, 세븐, 펄프 픽션, 중경삼림, 쇼생크 탈출 등)을 찾아보세요.",
    test: f => f.decade === 1990, reward: 22000 },
  { tier: 1, quote: "2000년대 한국영화 전성기 시절 작품으로 한 편 꺼내주시겠어요?",
    hint: "한국 · 범죄 코너에서 2000~2009년 한국영화(살인의 추억, 올드보이)를 찾아보세요.",
    test: f => f.country === "한국" && f.decade === 2000, reward: 24000 },
  { tier: 1, quote: "비가 내리는 어두운 밤에 어울리는 형사 수사 스릴러 블루레이 추천해 주세요.",
    hint: "한국 · 범죄 코너의 살인의 추억, 헤어질 결심, 세븐, 곡성 등을 살펴보세요.",
    test: f => f.tags.includes("형사"), reward: 23000 },
  { tier: 1, quote: "사막을 배경으로 펼쳐지는 압도적 스케일의 영화 블루레이 있을까요?",
    hint: "SF 코너(듄, 매드맥스)나 한국·범죄 코너(노인을 위한 나라는 없다)에 사막 작품이 있어요.",
    test: f => f.tags.includes("사막"), reward: 23000 },
  { tier: 1, quote: "홍콩 특유의 네온 감성과 아련한 여운이 남는 왕가위 감독 블루레이 찾고 있어요.",
    hint: "거장 · 아트 코너(5번)에 화양연화와 중경삼림이 꽂혀 있어요.",
    test: f => f.dir === "왕가위", reward: 23000 },
  { tier: 1, quote: "A24 스타일의 현대 오컬트·민속 공포 영화 블루레이 혹시 있나요?",
    hint: "클래식 · 호러 코너(3번)의 아리 에스터 감독 작품(미드소마, 유전)을 찾아보세요.",
    test: f => f.dir === "아리 에스터", reward: 24000 },
  { tier: 1, quote: "스탠리 큐브릭 감독 특유의 차가운 미학이 담긴 고전 블루레이 추천해 주세요.",
    hint: "SF 코너(2001 스페이스 오디세이) 또는 클래식·호러 코너(샤이닝)를 확인하세요.",
    test: f => f.dir === "스탠리 큐브릭", reward: 24000 },
  { tier: 1, quote: "가상현실이나 사이버펑크 세계관을 다룬 SF 블루레이로 한 편 골라주세요.",
    hint: "SF · 스릴러 코너의 매트릭스 또는 블레이드 러너 2049가 사이버펑크예요.",
    test: f => f.tags.includes("사이버펑크"), reward: 23000 },
  { tier: 1, quote: "완벽한 대칭 구도와 파스텔 색감이 예쁜 웨스 앤더슨 감독 작품 있나요?",
    hint: "거장 · 아트 코너(5번)의 그랜드 부다페스트 호텔을 꺼내주세요.",
    test: f => f.dir === "웨스 앤더슨", reward: 24000 },
  { tier: 1, quote: "1970년대 이전에 제작된 흑백 고전 걸작 블루레이 하나만 추천해 주세요.",
    hint: "클래식·호러 코너(싸이코, 시민 케인) 또는 거장·아트 코너(동경 이야기)를 보세요.",
    test: f => f.tags.includes("흑백") && f.year <= 1970, reward: 25000 },

  // ── Tier 2 (어려움: 복합 조건 · 영화제 · 모티프) ──
  { tier: 2, quote: "칸 영화제 황금종려상을 수상한 작품으로 블루레이 한 편만 골라주세요.",
    hint: "기생충, 펄프 픽션, 택시 드라이버, 어느 가족이 칸 황금종려상 수상작이에요.",
    test: f => f.tags.includes("황금종려상"), reward: 26000 },
  { tier: 2, quote: "안드레이 타르코프스키 감독의 시적인 슬로우 시네마 블루레이를 소장하고 싶어요.",
    hint: "거장 · 아트 코너(5번)의 스토커, 솔라리스, 거울 중 하나를 꺼내주세요.",
    test: f => f.dir === "안드레이 타르코프스키", reward: 26000 },
  { tier: 2, quote: "무라카미 하루키 원작 소설을 바탕으로 만들어진 아시아 영화 블루레이 있을까요?",
    hint: "한국 코너의 버닝(이창동) 또는 거장 코너의 드라이브 마이 카(하마구치 류스케)예요.",
    test: f => f.tags.includes("무라카미 하루키"), reward: 28000 },
  { tier: 2, quote: "1950년대 히치콕 서스펜스 중에서도 특히 색채와 시선이 돋보이는 작품을 찾고 있어요.",
    hint: "클래식 · 호러 코너에서 1950년대 히치콕 작품(현기증 1958, 이창 1954)을 고르세요.",
    test: f => f.dir === "알프레드 히치콕" && f.decade === 1950, reward: 27000 },
  { tier: 2, quote: "고립된 겨울 공간에서 인간 사이의 의심과 광기가 폭발하는 1980년대 호러 블루레이 있나요?",
    hint: "클래식 · 호러 코너의 샤이닝(1980) 또는 괴물(1982)을 찾아보세요.",
    test: f => f.decade === 1980 && f.genres.includes("호러"), reward: 27000 },
  { tier: 2, quote: "2010년대 이후 개봉한 흑백(또는 흑백 교차) 촬영의 음악·역사 명작 블루레이가 있나요?",
    hint: "거장 코너의 콜드 워(2018) 또는 드라마 코너의 오펜하이머(2023)예요.",
    test: f => f.year >= 2010 && f.tags.includes("흑백"), reward: 28000 },
  { tier: 2, quote: "일본 감독이 연출한 실사 드라마 영화 블루레이로 한 편 꺼내주세요. 애니 말고요!",
    hint: "거장 · 아트 코너의 동경 이야기, 어느 가족, 드라이브 마이 카 중 하나예요.",
    test: f => f.country === "일본" && !f.genres.includes("애니메이션"), reward: 26000 },
  { tier: 2, quote: "인공지능(AI)과의 관계나 대립을 깊이 다룬 SF 블루레이를 찾고 있어요.",
    hint: "2001 스페이스 오디세이, 터미네이터 2, 그녀(Her) 중 하나를 꺼내보세요.",
    test: f => f.tags.includes("인공지능"), reward: 26000 },
  { tier: 2, quote: "오컬트와 악령, 혹은 사교 집단을 다룬 공포·미스터리 영화 블루레이를 원해요.",
    hint: "유전, 엑소시스트, 로즈메리의 아기, 곡성, 미드소마 등이 오컬트·컬트 계열이에요.",
    test: f => f.tags.includes("오컬트") || f.tags.includes("컬트"), reward: 25000 },
  { tier: 2, quote: "호텔이 핵심 무대로 등장하는 영화 블루레이 있을까요? 분위기는 상관없어요.",
    hint: "클래식·호러 코너의 샤이닝 또는 거장·아트 코너의 그랜드 부다페스트 호텔이에요.",
    test: f => f.tags.includes("호텔"), reward: 27000 },

  // ── Tier 3 (시네필 전용: 정교한 단서 · 1~2편 핀포인트!) ──
  { tier: 3, quote: "1940년대 딥 포커스 촬영과 '로즈버드'라는 단어로 시작하는 불멸의 흑백 걸작 있나요?",
    hint: "오슨 웰스 감독의 시민 케인(1941)이에요.",
    test: f => f.id === "kane", reward: 32000 },
  { tier: 3, quote: "폴란드 전후 시대를 4:3 흑백 화면과 재즈 선율로 담아낸 파벨 파블리코프스키 작품 찾고 있어요.",
    hint: "거장 · 아트 코너의 콜드 워(2018)예요.",
    test: f => f.id === "coldwar", reward: 32000 },
  { tier: 3, quote: "에드워드 양 감독이 타이베이의 한 가족을 통해 '우리가 보지 못하는 뒷면'을 찍은 걸작 있나요?",
    hint: "거장 · 아트 코너의 하나 그리고 둘(2000)이에요.",
    test: f => f.id === "yiyi", reward: 32000 },
  { tier: 3, quote: "다다미 높이의 낮은 카메라 시선으로 전후 일본의 노부부와 가족을 그린 1953년 걸작 주세요.",
    hint: "오즈 야스지로 감독의 동경 이야기예요.",
    test: f => f.id === "tokyostory", reward: 32000 },
  { tier: 3, quote: "18세기 프랑스 외딴섬에서 결혼식 초상화를 몰래 그리며 피어나는 사랑 이야기 블루레이 있나요?",
    hint: "셀린 시아마 감독의 타오르는 여인의 초상이에요.",
    test: f => f.id === "portrait", reward: 32000 },
  { tier: 3, quote: "배경음악을 거의 쓰지 않고 동전 던지기와 텍사스 사막의 추격으로 공포를 만든 2007년작 있나요?",
    hint: "코엔 형제의 노인을 위한 나라는 없다예요.",
    test: f => f.id === "nocountry", reward: 32000 },
  { tier: 3, quote: "외계인의 문자 언어를 해독하면서 시간의 비선형성을 깨닫게 되는 2016년 SF 걸작 꺼내주세요.",
    hint: "드니 빌뇌브 감독의 컨택트(Arrival)예요.",
    test: f => f.id === "arrival", reward: 32000 },
  { tier: 3, quote: "1979년 소련에서 제작된, '존(Zone)' 안의 소원을 들어주는 방을 찾아 떠나는 슬로우 시네마 있나요?",
    hint: "안드레이 타르코프스키의 스토커예요.",
    test: f => f.id === "stalker", reward: 34000 },
  { tier: 3, quote: "다리를 다친 사진작가가 휠체어에 앉아 맞은편 아파트 창문을 망원렌즈로 지켜보는 1954년작 주세요.",
    hint: "알프레드 히치콕의 이창(Rear Window)이에요.",
    test: f => f.id === "rearwindow", reward: 32000 },
  { tier: 3, quote: "비엔나로 향하는 기차에서 우연히 만난 두 사람이 해가 뜰 때까지 대화를 나누는 1995년 영화 있나요?",
    hint: "리처드 링클레이터의 비포 선라이즈예요.",
    test: f => f.id === "beforesunrise", reward: 30000 },
  { tier: 3, quote: "유통기한이 5월 1일인 파인애플 통조림과 캘리포니아 드리밍이 떠오르는 1994년 홍콩 영화 주세요.",
    hint: "왕가위 감독의 중경삼림이에요.",
    test: f => f.id === "chungking", reward: 30000 },
  { tier: 3, quote: "영화 자체에 대한 사랑과 소년 토토, 영사기사 알프레도의 우정이 담긴 이탈리아 고전 명작 주세요.",
    hint: "주세페 토르나토레의 시네마 천국이에요.",
    test: f => f.id === "paradiso", reward: 30000 },
];

// ═══════════════════════════════════════════════════════════════════════════
// 4. Web Audio 사운드 (매장 종소리 · 케이스 클릭 · 계산 성공 · 은은한 재즈 코드)
// ═══════════════════════════════════════════════════════════════════════════
class ShopAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.chordIdx = 0;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }
  tone(freq, dur, type = "sine", vol = 0.08, delay = 0) {
    if (this.muted) return;
    this.ensure();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  doorChime() {
    this.tone(1046.5, 0.38, "triangle", 0.065, 0);
    this.tone(1318.5, 0.55, "triangle", 0.055, 0.14);
  }
  pickCase() {
    this.tone(420, 0.07, "triangle", 0.05, 0);
    this.tone(640, 0.08, "sine", 0.04, 0.04);
  }
  putCase() {
    this.tone(360, 0.07, "triangle", 0.04, 0);
  }
  success() {
    this.tone(523.25, 0.18, "triangle", 0.08, 0);
    this.tone(659.25, 0.22, "triangle", 0.08, 0.09);
    this.tone(783.99, 0.24, "triangle", 0.08, 0.18);
    this.tone(1046.5, 0.48, "sine", 0.07, 0.27);
  }
  wrong() {
    this.tone(240, 0.18, "sawtooth", 0.045, 0);
    this.tone(190, 0.28, "sawtooth", 0.045, 0.13);
  }
  startBgm() {
    if (this.bgmTimer) return;
    const chords = [
      [174.61, 220.00, 261.63, 329.63],
      [146.83, 220.00, 261.63, 349.23],
      [196.00, 246.94, 293.66, 349.23],
      [130.81, 196.00, 246.94, 329.63],
    ];
    const playChord = () => {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const c = chords[this.chordIdx++ % chords.length];
      c.forEach((f, i) => this.tone(f, 2.7, "sine", 0.013, i * 0.06));
    };
    this.bgmTimer = setInterval(playChord, 3000);
  }
  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. 캔버스 간판 · 폴백 포스터 텍스처 헬퍼
// ═══════════════════════════════════════════════════════════════════════════
function makeSignTex(title, sub, opts = {}) {
  const c = document.createElement("canvas");
  c.width = opts.w || 1024;
  c.height = opts.h || 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = opts.bg || "#121318";
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = opts.border || "#c89b52";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = opts.fg || "#f6e6c2";
  ctx.font = `800 ${opts.titleSize || 66}px "Archivo","Noto Sans KR",sans-serif`;
  ctx.fillText(title, c.width / 2, sub ? c.height * 0.42 : c.height * 0.52);

  if (sub) {
    ctx.fillStyle = opts.subFg || "#9eb8e0";
    ctx.font = `600 ${opts.subSize || 30}px "Noto Sans KR",sans-serif`;
    ctx.fillText(sub, c.width / 2, c.height * 0.75);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackPosterTex(film) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, film.mood || "#1d2738");
  grad.addColorStop(1, "#0b0c10");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = "#1650b5";
  ctx.fillRect(0, 0, 256, 38);
  ctx.fillStyle = "#dbeafe";
  ctx.font = '800 16px "Archivo",sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("Blu-ray Disc", 128, 25);

  ctx.strokeStyle = "rgba(255,255,255,.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 52, 224, 316);

  ctx.fillStyle = "#f5f5f7";
  ctx.font = '800 22px "Noto Sans KR",sans-serif';
  const words = film.ko.split(" ");
  let lines = [], cur = "";
  for (const w of words) {
    const nxt = cur ? cur + " " + w : w;
    if (ctx.measureText(nxt).width > 196 && cur) { lines.push(cur); cur = w; }
    else cur = nxt;
  }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((ln, i) => {
    ctx.fillText(ln, 128, 175 + i * 30);
  });

  ctx.fillStyle = "#a5b4cc";
  ctx.font = '600 14px "Noto Sans KR",sans-serif';
  ctx.fillText(film.dir, 128, 300);
  ctx.fillStyle = "#f0be62";
  ctx.font = '700 13px "Archivo",sans-serif';
  ctx.fillText(String(film.year) + " · " + film.genres[0], 128, 326);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. 3D 블루레이 가게 메인 앱 (60편 5구역 + 3단계 난이도 + 전체화면 + FPS 시점)
// ═══════════════════════════════════════════════════════════════════════════
class BlurayShop3D {
  constructor() {
    this.canvas = document.getElementById("gl");
    this.isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 760;
    this.audio = new ShopAudio();

    // 난이도 & 게임 상태
    this.diffKey = "normal";
    this.diff = DIFFICULTIES.normal;
    this.mode = "daily";
    this.running = false;
    this.money = 0;
    this.served = 0;
    this.correct = 0;
    this.attempts = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.rating = 5.0;
    this.usedReqIdx = new Set();
    this.pseudoFullscreen = false;

    // 3D 오브젝트 & 상태
    this.caseRecords = [];
    this.caseByTmdb = new Map();
    this.interactables = [];
    this.hoveredCase = null;
    this.heldCase = null;
    this.customer = null;
    this.doorPivot = null;
    this.doorAngle = 0;
    this.doorTarget = 0;

    // 1인칭 카메라 / 이동 상태 (theater.js 동일 YXZ 규약: yaw=PI => +Z 출입문 정면)
    this.camPos = new THREE.Vector3(0, 1.65, -1.85);
    this.camTargetPos = null;
    this.yaw = Math.PI;
    this.pitch = -0.06;
    this.targetYaw = null;
    this.targetPitch = null;
    this.fpsLook = false;
    this.keys = {};
    this.joy = { x: 0, y: 0, id: null };
    this.dragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.ptrNdc = new THREE.Vector2();
    this.posterSz = "w185";

    this._initScene();
    this._buildBoutique();
    this._buildShelvesAndCases();
    this._loadAllShopPostersFast();
    this._bindUI();
    this._bindControls();
    const detectTouch = () => {
      const isT = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0) ||
        (window.matchMedia && window.matchMedia("(any-pointer:coarse)").matches) || window.innerWidth <= 900;
      document.body.classList.toggle("is-touch", !!isT);
    };
    detectTouch();
    window.addEventListener("resize", detectTouch);
    window.addEventListener("touchstart", () => document.body.classList.add("is-touch"), { once: true, passive: true });

    const qs = new URLSearchParams(window.location.search);
    const qDiff = qs.get("diff");
    const qMode = qs.get("mode") === "endless" ? "endless" : "daily";
    this._selectDifficulty(DIFFICULTIES[qDiff] ? qDiff : "normal");
    if (qs.get("autostart") === "1") {
      this._startGame(qMode);
    } else {
      document.body.classList.add("modal-open");
    }
    this._clock = new THREE.Clock();
    this._animate();
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.isMobile, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0b10);
    this.scene.fog = new THREE.FogExp2(0x0d0d13, 0.024);

    this.camera = new THREE.PerspectiveCamera(this.isMobile ? 64 : 56, window.innerWidth / window.innerHeight, 0.1, 65);
    this.camera.rotation.order = "YXZ";
    this.camera.position.copy(this.camPos);

    this.texLoader = new THREE.TextureLoader();

    // ── 따뜻한 재즈 바 + 5구역 블루레이 갤러리 조명 ──
    const hemi = new THREE.HemisphereLight(0xffe7c2, 0x1a1e2e, 0.78);
    this.scene.add(hemi);

    const keyLight = new THREE.PointLight(0xffd699, 24, 22, 1.5);
    keyLight.position.set(0, 3.9, -0.8);
    if (!this.isMobile) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.001;
    }
    this.scene.add(keyLight);

    const frontLight = new THREE.PointLight(0xffdfad, 20, 20, 1.5);
    frontLight.position.set(0, 3.9, 3.2);
    this.scene.add(frontLight);

    // 5개 진열대 전용 스포트 액센트
    [
      [-3.8, 3.3,  2.3, 0xffe4bc, 12],
      [-3.8, 3.3, -2.9, 0xffe4bc, 12],
      [ 0.0, 3.3, -4.6, 0x9bc4ff, 12],
      [ 3.8, 3.3, -2.9, 0xffe4bc, 12],
      [ 3.8, 3.3,  2.3, 0xffe4bc, 12],
    ].forEach(([lx, ly, lz, col, inten]) => {
      const pl = new THREE.PointLight(col, inten, 11, 1.6);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
    });

    const streetGlow = new THREE.PointLight(0x4b7be5, 18, 18, 1.5);
    streetGlow.position.set(0, 2.8, 9.4);
    this.scene.add(streetGlow);
  }

  _loadPbr(path, repeat, isColor = true) {
    const t = this.texLoader.load(path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = this.maxAniso;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _buildBoutique() {
    const W = 12.8, H = 4.6, D = 14.0; // X: -6.4..+6.4, Z: -7.0..+7.0
    const S = "/watchroom/textures/shop/";

    // 1단계(즉시): 초경량 512px WebP 알베도 5장만 먼저 로드 (총 ~75KB, 첫 프레임 즉각 렌더)
    const matWoodFloor = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "walnut_albedo.webp", [5, 5], true),
      color: 0xd8c6b4, roughness: 0.62, metalness: 0.05,
    });
    const matBrick = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "brick_albedo.webp", [5, 2], true),
      color: 0xb8a397, roughness: 0.85,
    });
    const matDarkWood = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "dark_wood_albedo.webp", [2, 2], true),
      color: 0x9c7b60, roughness: 0.55,
    });
    const matMarble = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "marble_albedo.webp", [2, 1], true),
      roughness: 0.28, metalness: 0.08,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4a957, roughness: 0.28, metalness: 0.85,
    });
    const matCeil = new THREE.MeshStandardMaterial({ color: 0x131317, roughness: 0.92 });
    const matCarpet = new THREE.MeshStandardMaterial({
      map: this._loadPbr(S + "carpet_albedo.webp", [4, 4], true),
      color: 0x263044, roughness: 0.9,
    });

    // 2단계(지연): 첫 화면이 뜬 뒤 256px WebP 노멀·러프니스 맵을 비동기로 덧붙여 질감 완성
    setTimeout(() => {
      const attachNR = (mat, base, rep) => {
        mat.normalMap = this._loadPbr(S + base + "_normal.webp", rep, false);
        mat.roughnessMap = this._loadPbr(S + base + "_rough.webp", rep, false);
        mat.needsUpdate = true;
      };
      attachNR(matWoodFloor, "walnut", [5, 5]);
      attachNR(matBrick, "brick", [5, 2]);
      attachNR(matDarkWood, "dark_wood", [2, 2]);
      attachNR(matMarble, "marble", [2, 1]);
    }, 350);

    this.matDarkWood = matDarkWood;
    this.matBrass = matBrass;

    // 1. 바닥 & 중앙 러그 & 천장
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matWoodFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const rug = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 6.2), matCarpet);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.006, 2.4);
    rug.receiveShadow = true;
    this.scene.add(rug);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matCeil);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H;
    this.scene.add(ceil);

    // 2. 좌/우/뒤 벽
    const wallL = new THREE.Mesh(new THREE.PlaneGeometry(D, H), matBrick);
    wallL.rotation.y = Math.PI / 2;
    wallL.position.set(-W / 2, H / 2, 0);
    this.scene.add(wallL);

    const wallR = new THREE.Mesh(new THREE.PlaneGeometry(D, H), matBrick);
    wallR.rotation.y = -Math.PI / 2;
    wallR.position.set(W / 2, H / 2, 0);
    this.scene.add(wallR);

    const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(W, H), matBrick);
    wallBack.position.set(0, H / 2, -D / 2);
    this.scene.add(wallBack);

    // 좌/우 중앙 브라스 벽등 기둥 (전면/후면 진열대 구분)
    [-W / 2 + 0.14, W / 2 - 0.14].forEach(px => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.28, H, 0.34), matDarkWood);
      pil.position.set(px, H / 2, -0.30);
      this.scene.add(pil);
      const sconce = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.10, 0.34, 12),
        new THREE.MeshBasicMaterial({ color: 0xffe4b3 })
      );
      sconce.position.set(px + (px < 0 ? 0.18 : -0.18), 2.55, -0.30);
      this.scene.add(sconce);
    });

    // 3. 전면 유리 쇼윈도 + 여닫이 출입문 (Z = +7.0)
    const fz = D / 2;
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x16171d, roughness: 0.4, metalness: 0.65 });
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xaad0ff, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.16,
    });
    [-3.7, 3.7].forEach(x => {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.4), matGlass);
      pane.rotation.y = Math.PI;
      pane.position.set(x, 2.2, fz - 0.02);
      this.scene.add(pane);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.52, 0.24), matDarkWood);
      sill.position.set(x, 0.26, fz);
      this.scene.add(sill);
    });
    const transom = new THREE.Mesh(new THREE.BoxGeometry(W, 0.72, 0.26), matFrame);
    transom.position.set(0, H - 0.36, fz);
    this.scene.add(transom);
    [-1.08, 1.08].forEach(x => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, H, 0.26), matFrame);
      post.position.set(x, H / 2, fz);
      this.scene.add(post);
    });

    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-1.0, 0, fz);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.96, 3.15, 0.05), matGlass);
    doorGlass.position.set(0.98, 1.58, 0);
    const doorFrameT = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.08), matFrame);
    doorFrameT.position.set(0.98, 3.18, 0);
    const doorFrameB = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.08), matFrame);
    doorFrameB.position.set(0.98, 0.11, 0);
    const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.22, 0.08), matFrame);
    doorFrameL.position.set(0.05, 1.61, 0);
    const doorFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.22, 0.08), matFrame);
    doorFrameR.position.set(1.93, 1.61, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 10), matBrass);
    handle.position.set(1.78, 1.28, -0.08);
    const openSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.20),
      new THREE.MeshBasicMaterial({ map: makeSignTex("OPEN", "", { w: 256, h: 96, bg: "#0d1b33", border: "#4e95ff", fg: "#93c5fd", titleSize: 44 }) })
    );
    openSign.rotation.y = Math.PI;
    openSign.position.set(0.98, 2.08, -0.04);
    this.doorPivot.add(doorGlass, doorFrameT, doorFrameB, doorFrameL, doorFrameR, handle, openSign);
    this.scene.add(this.doorPivot);

    const street = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 16),
      new THREE.MeshStandardMaterial({ color: 0x101218, roughness: 0.78 })
    );
    street.rotation.x = -Math.PI / 2;
    street.position.set(0, -0.02, fz + 8);
    this.scene.add(street);

    // 4. 대리석 체크아웃 카운터 (Z = -0.60, 플레이어는 Z = -1.85, 손님은 Z = +0.40)
    const counterGrp = new THREE.Group();
    const cz = -0.60;
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.02, 0.84), matDarkWood);
    cBody.position.set(0, 0.51, cz);
    cBody.castShadow = true; cBody.receiveShadow = true;
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.08, 1.00), matMarble);
    cTop.position.set(0, 1.05, cz);
    cTop.receiveShadow = true;
    const cTrim = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.04, 0.88), matBrass);
    cTrim.position.set(0, 0.08, cz);
    const posBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.24), matFrame);
    posBase.position.set(1.20, 1.12, cz + 0.03);
    const posScr = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x141926, emissive: 0x1c3a6e, emissiveIntensity: 0.65, roughness: 0.2 })
    );
    posScr.position.set(1.20, 1.32, cz + 0.05);
    posScr.rotation.y = -0.35;
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.42, 10), matBrass);
    lampStem.position.set(-1.30, 1.30, cz);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.14, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1d5b42, emissive: 0x3b2a10, emissiveIntensity: 0.4, side: THREE.DoubleSide })
    );
    lampShade.position.set(-1.30, 1.52, cz);
    counterGrp.add(cBody, cTop, cTrim, posBase, posScr, lampStem, lampShade);
    this.scene.add(counterGrp);

    // 5. 매장 메인 브라스 간판 (뒤쪽 벽 최상단)
    const mainSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 0.86),
      new THREE.MeshBasicMaterial({
        map: makeSignTex("FILM ARCHIVE · BLU-RAY", "60 CURATED PHYSICAL MEDIA EDITIONS", {
          w: 1024, h: 192, bg: "#10131c", border: "#d4a957", fg: "#f7e8c6", subFg: "#7eb4ff", titleSize: 54, subSize: 22,
        }),
      })
    );
    mainSign.position.set(0, 4.02, -D / 2 + 0.04);
    this.scene.add(mainSign);

    // 6. 천장 펜던트 조명 5구
    [[-3.0, 2.3], [3.0, 2.3], [0, -0.6], [-3.0, -2.9], [3.0, -2.9]].forEach(([px, pz]) => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6), matFrame);
      cord.position.set(px, H - 0.50, pz);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 18, 1, true), matBrass);
      shade.position.set(px, H - 1.02, pz);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffe4b3 })
      );
      bulb.position.set(px, H - 1.08, pz);
      this.scene.add(cord, shade, bulb);
    });
  }

  _buildShelvesAndCases() {
    // 5개 대형 월넛 진열대 (각 3단 × 4열 = 12편, 총 60편!)
    const shelfDefs = [
      { key: "sf",     title: "SF · ACTION · THRILLER",   sub: "SF · 액션 · 스릴러",       pos: [-5.98, 0,  2.30], rotY:  Math.PI / 2 },
      { key: "horror", title: "CLASSIC · SUSPENSE · HORROR", sub: "클래식 · 서스펜스 · 호러", pos: [-5.98, 0, -2.90], rotY:  Math.PI / 2 },
      { key: "kr",     title: "KOREAN · CRIME · NOIR",    sub: "한국영화 · 범죄 · 누아르",   pos: [ 0.00, 0, -6.58], rotY:  0 },
      { key: "auteur", title: "AUTEUR · ARTHOUSE",        sub: "거장 · 아트하우스",         pos: [ 5.98, 0, -2.90], rotY: -Math.PI / 2 },
      { key: "drama",  title: "DRAMA · ROMANCE · ANIME",  sub: "드라마 · 로맨스 · 애니",     pos: [ 5.98, 0,  2.30], rotY: -Math.PI / 2 },
    ];

    const bdFrameTex = this.texLoader.load("/shelf-bd-frame-m.webp");
    // 60개 개별 캔버스 생성 대신 단일 경량 플레이스홀더 공유 (초기 부팅 프리징 0ms!)
    const phCv = document.createElement("canvas");
    phCv.width = 64; phCv.height = 96;
    const phCtx = phCv.getContext("2d");
    const phG = phCtx.createLinearGradient(0, 0, 0, 96);
    phG.addColorStop(0, "#1c2638"); phG.addColorStop(1, "#0d0f15");
    phCtx.fillStyle = phG; phCtx.fillRect(0, 0, 64, 96);
    phCtx.fillStyle = "#1650b5"; phCtx.fillRect(0, 0, 64, 11);
    const sharedPlaceholderTex = new THREE.CanvasTexture(phCv);
    sharedPlaceholderTex.colorSpace = THREE.SRGBColorSpace;
    bdFrameTex.colorSpace = THREE.SRGBColorSpace;
    const matBdFrame = new THREE.MeshStandardMaterial({
      map: bdFrameTex, transparent: true, alphaTest: 0.04, roughness: 0.25, metalness: 0.08,
    });
    const matBdPlastic = new THREE.MeshStandardMaterial({
      color: 0x0d47a1, roughness: 0.26, metalness: 0.08,
    });

    const caseW = 0.56, caseH = 0.76, caseD = 0.072;
    const geoBody = new THREE.BoxGeometry(caseW, caseH, caseD);
    const geoArt  = new THREE.PlaneGeometry(caseW * 0.90, caseH * 0.83);
    const geoFrm  = new THREE.PlaneGeometry(caseW, caseH);

    shelfDefs.forEach(def => {
      const rack = new THREE.Group();
      rack.position.set(def.pos[0], def.pos[1], def.pos[2]);
      rack.rotation.y = def.rotY;

      const rackW = 4.2, rackH = 3.06, rackD = 0.42;
      const back = new THREE.Mesh(new THREE.BoxGeometry(rackW, rackH, 0.06), this.matDarkWood);
      back.position.set(0, rackH / 2, -rackD / 2 + 0.03);
      rack.add(back);

      [-rackW / 2 + 0.05, rackW / 2 - 0.05].forEach(sx => {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.10, rackH, rackD), this.matDarkWood);
        side.position.set(sx, rackH / 2, 0);
        rack.add(side);
      });

      const shelfYs = [0.34, 1.22, 2.10, rackH - 0.04];
      shelfYs.forEach(sy => {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.065, rackD), this.matDarkWood);
        plank.position.set(0, sy, 0);
        plank.receiveShadow = true;
        rack.add(plank);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(rackW - 0.16, 0.016, 0.016), this.matBrass);
        bar.position.set(0, sy + 0.01, rackD / 2 + 0.005);
        rack.add(bar);
      });

      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 0.44),
        new THREE.MeshBasicMaterial({
          map: makeSignTex(def.sub, def.title, {
            w: 768, h: 120, bg: "#14161e", border: "#c89b52", fg: "#f7e6c4", subFg: "#80b3ff", titleSize: 42, subSize: 19,
          }),
        })
      );
      plaque.position.set(0, rackH + 0.28, -0.04);
      rack.add(plaque);

      // 12편 블루레이 배치 (3단 × 4열)
      const films = CATALOG.filter(f => f.aisle === def.key);
      const rowBaseYs = [2.14, 1.26, 0.38]; // 0=최상단, 1=중단, 2=하단
      films.forEach((film, idx) => {
        const row = Math.floor(idx / 4);
        const col = idx % 4;
        const localX = -1.41 + col * 0.94;
        const localY = rowBaseYs[row] + caseH / 2 + 0.006;
        const localZ = 0.05;

        const grp = new THREE.Group();
        grp.position.set(localX, localY, localZ);
        grp.rotation.x = -0.08;

        const body = new THREE.Mesh(geoBody, matBdPlastic);
        body.castShadow = !this.isMobile;
        grp.add(body);

        const artMat = new THREE.MeshStandardMaterial({
          map: sharedPlaceholderTex, emissive: 0xffffff, emissiveMap: sharedPlaceholderTex, emissiveIntensity: 0.12,
          roughness: 0.48, metalness: 0.02,
        });
        const art = new THREE.Mesh(geoArt, artMat);
        art.position.set(0, -caseH * 0.045, caseD / 2 + 0.002);
        grp.add(art);

        const frm = new THREE.Mesh(geoFrm, matBdFrame);
        frm.position.set(0, 0, caseD / 2 + 0.005);
        grp.add(frm);

        const hlMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
        const hl = new THREE.Mesh(new THREE.PlaneGeometry(caseW + 0.07, caseH + 0.07), hlMat);
        hl.position.set(0, 0, -caseD / 2 - 0.004);
        grp.add(hl);

        rack.add(grp);

        const rec = {
          film, rack, grp, artMat, hlMat,
          basePos: new THREE.Vector3(localX, localY, localZ),
          baseRotX: -0.08,
          pulled: 0,
          posterUrl: `/api/watch/poster/${film.tmdbId}?lang=ko&sz=${this.posterSz}`,
          posterDataUrl: "",
        };
        body.userData.caseRec = rec;
        art.userData.caseRec = rec;
        frm.userData.caseRec = rec;
        this.caseRecords.push(rec);
        this.caseByTmdb.set(String(film.tmdbId), rec);
        this.interactables.push(body, art, frm);
      });

      this.scene.add(rack);
    });
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  _applyPosterUri(rec, uri) {
    if (!rec || !uri) return;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      tex.needsUpdate = true;
      rec.artMat.map = tex;
      rec.artMat.emissiveMap = tex;
      rec.artMat.needsUpdate = true;
      rec.posterDataUrl = uri;
      if (this.heldCase === rec) {
        const hp = document.getElementById("heldPoster");
        if (hp) hp.src = uri;
      }
    };
    img.src = uri;
  }

  async _loadAllShopPostersFast() {
    const aisles = ["sf", "horror", "kr", "auteur", "drama"];
    const progEl = document.getElementById("posterProg");
    let loaded = 0;
    const bump = () => {
      loaded++;
      if (!progEl) return;
      if (loaded >= CATALOG.length) {
        progEl.style.display = "none";
      } else {
        progEl.style.display = "inline-flex";
        progEl.textContent = `포스터 ${loaded}/${CATALOG.length}`;
      }
    };
    if (progEl) {
      progEl.style.display = "inline-flex";
      progEl.textContent = `포스터 0/${CATALOG.length}`;
    }

    let cache = null;
    try { if ("caches" in window) cache = await caches.open("fa-shop3d-posters-v2"); } catch (_) {}

    const applyBundle = (aisle, bundle) => {
      const map = (bundle && bundle.posters) || {};
      const films = CATALOG.filter(f => f.aisle === aisle);
      const missing = [];
      for (const f of films) {
        const rec = this.caseByTmdb.get(String(f.tmdbId));
        const uri = map[String(f.tmdbId)];
        if (rec && uri) {
          this._applyPosterUri(rec, uri);
          bump();
        } else if (rec) {
          missing.push(rec);
        }
      }
      if (missing.length) {
        missing.forEach((rec) => {
          this.texLoader.load(
            rec.posterUrl,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = this.maxAniso;
              rec.artMat.map = tex;
              rec.artMat.emissiveMap = tex;
              rec.artMat.needsUpdate = true;
              bump();
            },
            undefined,
            () => {
              const fb = makeFallbackPosterTex(rec.film);
              rec.artMat.map = fb;
              rec.artMat.emissiveMap = fb;
              rec.artMat.needsUpdate = true;
              bump();
            }
          );
        });
      }
    };

    aisles.forEach(async (aisle) => {
      const url = `/api/watch/shop-posters?sz=${this.posterSz}&aisle=${aisle}`;
      try {
        if (cache) {
          const hit = await cache.match(url);
          if (hit) {
            const cachedBundle = await hit.json();
            if (cachedBundle && cachedBundle.posters && Object.keys(cachedBundle.posters).length >= 8) {
              applyBundle(aisle, cachedBundle);
              return;
            }
          }
        }
        const res = await fetch(url);
        if (!res.ok) { applyBundle(aisle, null); return; }
        const clone = res.clone();
        const bundle = await res.json();
        if (cache && bundle && bundle.posters && Object.keys(bundle.posters).length >= 8) {
          cache.put(url, clone).catch(() => {});
        }
        applyBundle(aisle, bundle);
      } catch (_) {
        applyBundle(aisle, null);
      }
    });
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 7. 3D 애니메이션 손님 생성 & 행동 머신
  // ═════════════════════════════════════════════════════════════════════════
  _buildCustomerMesh(persona) {
    const grp = new THREE.Group();
    const matCoat  = new THREE.MeshStandardMaterial({ color: persona.coat, roughness: 0.72 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x1c1e26, roughness: 0.85 });
    const matSkin  = new THREE.MeshStandardMaterial({ color: persona.skin, roughness: 0.55 });
    const matHair  = new THREE.MeshStandardMaterial({ color: persona.hair, roughness: 0.78 });
    const matShoe  = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5 });

    const legGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.76, 10);
    const legL = new THREE.Group(); legL.position.set(-0.13, 0.76, 0);
    const legLM = new THREE.Mesh(legGeo, matPants); legLM.position.y = -0.38;
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), matShoe); shoeL.position.set(0, -0.74, 0.04);
    legL.add(legLM, shoeL);

    const legR = new THREE.Group(); legR.position.set(0.13, 0.76, 0);
    const legRM = new THREE.Mesh(legGeo, matPants); legRM.position.y = -0.38;
    const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), matShoe); shoeR.position.set(0, -0.74, 0.04);
    legR.add(legRM, shoeR);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.78, 12), matCoat);
    torso.position.y = 1.13;
    torso.castShadow = !this.isMobile;

    const armGeo = new THREE.CylinderGeometry(0.065, 0.058, 0.62, 10);
    const armL = new THREE.Group(); armL.position.set(-0.29, 1.44, 0);
    const armLM = new THREE.Mesh(armGeo, matCoat); armLM.position.y = -0.28;
    armL.add(armLM);

    const armR = new THREE.Group(); armR.position.set(0.29, 1.44, 0);
    const armRM = new THREE.Mesh(armGeo, matCoat); armRM.position.y = -0.28;
    armR.add(armRM);

    const head = new THREE.Group();
    head.position.set(0, 1.68, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), matSkin);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.196, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), matHair);
    hair.position.y = 0.02;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x16161a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat); eyeL.position.set(-0.065, 0.02, 0.165);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat); eyeR.position.set(0.065, 0.02, 0.165);
    head.add(skull, hair, eyeL, eyeR);

    const carried = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.32, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x1e64d6, roughness: 0.25 })
    );
    carried.position.set(0.12, -0.46, 0.18);
    carried.rotation.x = -0.4;
    carried.visible = false;
    armR.add(carried);

    grp.add(legL, legR, torso, armL, armR, head);

    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 1.95, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = 0.98;
    hit.userData.isCustomer = true;
    grp.add(hit);

    return { grp, head, armL, armR, legL, legR, carried, hit };
  }

  _spawnNextCustomer() {
    if (!this.running) return;
    if (this.mode === "daily" && this.served >= this.diff.dailyTarget) {
      this._finishDaily();
      return;
    }
    if (this.customer) {
      this.scene.remove(this.customer.grp);
      this.customer = null;
    }

    // 난이도에 맞는 tier 풀에서 출제
    const eligible = REQUESTS.map((r, i) => ({ r, i }))
      .filter(x => x.r.tier >= this.diff.minTier && x.r.tier <= this.diff.maxTier);
    let pool = eligible.filter(x => !this.usedReqIdx.has(x.i));
    if (!pool.length) { this.usedReqIdx.clear(); pool = eligible; }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.usedReqIdx.add(pick.i);

    const persona = PERSONAS[Math.floor(Math.random() * PERSONAS.length)];
    const rig = this._buildCustomerMesh(persona);
    rig.grp.position.set(0, 0, 8.9);
    rig.grp.rotation.y = Math.PI;
    this.scene.add(rig.grp);

    this.customer = {
      ...rig,
      persona,
      req: pick.r,
      state: "entering",
      animT: 0,
      reactT: 0,
      reactType: "",
      patience: this.diff.patience,
      maxPatience: this.diff.patience,
      mistakes: 0,
      hintUsed: false,
      chimePlayed: false,
    };

    this._setOrderVisible(false);
  }

  _updateCustomer(dt) {
    const c = this.customer;
    if (!c) {
      this.doorTarget = 0;
      return;
    }
    c.animT += dt;

    const nearDoor = c.grp.position.z > 5.3 && c.grp.position.z < 8.5;
    this.doorTarget = nearDoor ? 1.25 : 0;

    if (c.state === "entering") {
      if (!c.chimePlayed && c.grp.position.z < 7.3) {
        c.chimePlayed = true;
        this.audio.doorChime();
      }
      const targetZ = 0.40;
      const speed = 3.1;
      c.grp.position.z = Math.max(targetZ, c.grp.position.z - speed * dt);
      const sw = Math.sin(c.animT * 9.5) * 0.45;
      c.legL.rotation.x = sw;  c.legR.rotation.x = -sw;
      c.armL.rotation.x = -sw * 0.6; c.armR.rotation.x = sw * 0.6;
      c.grp.position.y = Math.abs(Math.sin(c.animT * 9.5)) * 0.04;

      if (c.grp.position.z <= targetZ + 0.01) {
        c.state = "waiting";
        c.legL.rotation.x = c.legR.rotation.x = 0;
        c.armL.rotation.x = c.armR.rotation.x = 0;
        c.grp.position.y = 0;
        this._showCustomerOrder(c);
      }
    } else if (c.state === "waiting") {
      c.head.rotation.y = Math.sin(c.animT * 1.1) * 0.16;
      c.head.rotation.x = Math.sin(c.animT * 0.8) * 0.05;

      if (c.reactT > 0) {
        c.reactT = Math.max(0, c.reactT - dt);
        if (c.reactType === "no") c.head.rotation.y = Math.sin(c.reactT * 26) * 0.45;
      }

      // 일일 모드 또는 어려움/시네필 난이도에서는 인내심 타이머 작동
      const timed = (this.mode === "daily") || (this.diffKey !== "normal");
      if (timed) {
        c.patience = Math.max(0, c.patience - dt);
        const pct = (c.patience / c.maxPatience) * 100;
        const pf = document.getElementById("patFill");
        if (pf) {
          pf.style.width = pct + "%";
          pf.classList.toggle("low", pct < 25);
        }
        if (c.patience <= 0) {
          this.audio.wrong();
          this.streak = 0;
          this.rating = Math.max(1.0, +(this.rating - 0.45).toFixed(1));
          this.served++;
          this._updateStatsHUD();
          this._showToast("시간 초과! 손님이 그냥 돌아갔습니다.", "다음 손님이 곧 입장합니다.", "bad");
          this._sendCustomerOut(false);
        }
      }
    } else if (c.state === "leaving") {
      if (c.reactT > 0) {
        c.reactT = Math.max(0, c.reactT - dt);
        if (c.reactType === "yes") {
          c.grp.position.y = Math.abs(Math.sin(c.reactT * 12)) * 0.22;
          c.armL.rotation.x = -0.9;
          c.armR.rotation.x = -1.1;
        }
        return;
      }
      c.grp.rotation.y = 0;
      c.grp.position.z += 3.2 * dt;
      const sw = Math.sin(c.animT * 10) * 0.45;
      c.legL.rotation.x = sw; c.legR.rotation.x = -sw;
      c.armL.rotation.x = -sw * 0.5;
      c.armR.rotation.x = c.carried.visible ? -0.55 : sw * 0.5;
      c.grp.position.y = Math.abs(Math.sin(c.animT * 10)) * 0.04;

      if (c.grp.position.z > 9.1) {
        this.scene.remove(c.grp);
        this.customer = null;
        setTimeout(() => this._spawnNextCustomer(), 600);
      }
    }
  }

  _sendCustomerOut(happy) {
    if (!this.customer) return;
    this.customer.state = "leaving";
    this.customer.reactType = happy ? "yes" : "no";
    this.customer.reactT = happy ? 0.65 : 0.25;
    this.customer.carried.visible = !!happy;
    this._setOrderVisible(false);
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 8. 블루레이 선택 & 손님에게 건네기 로직
  // ═════════════════════════════════════════════════════════════════════════
  _pickCase(rec) {
    if (!rec) return;
    if (this.heldCase === rec) {
      this._putBackCase();
      return;
    }
    this.heldCase = rec;
    this.audio.pickCase();

    const f = rec.film;
    document.getElementById("heldPoster").src = rec.posterDataUrl || rec.posterUrl;
    document.getElementById("heldTitle").textContent = f.ko;
    if (this.diff.hideHeldGenres) {
      document.getElementById("heldSub").textContent = `${f.en} · ${f.year}`;
      document.getElementById("heldChips").innerHTML = `<span class="held-chip">시네필 모드 · 단서 숨김</span>`;
    } else {
      document.getElementById("heldSub").textContent = `${f.dir} · ${f.year} · ${f.country}`;
      document.getElementById("heldChips").innerHTML = f.genres.map(g => `<span class="held-chip">${g}</span>`).join("");
    }
    document.getElementById("heldPanel").classList.add("show");
  }

  _putBackCase() {
    if (!this.heldCase) return;
    this.heldCase = null;
    this.audio.putCase();
    document.getElementById("heldPanel").classList.remove("show");
  }

  _giveHeldToCustomer() {
    if (!this.heldCase) {
      this._showToast("먼저 진열대에서 블루레이를 꺼내주세요!", "원하는 블루레이 케이스를 클릭하면 손에 들 수 있어요.", "bad");
      return;
    }
    if (!this.customer || this.customer.state !== "waiting") {
      this._showToast("아직 손님이 카운터에 도착하지 않았어요.", "잠시만 기다려 주세요.", "bad");
      return;
    }

    const film = this.heldCase.film;
    const req = this.customer.req;
    this.attempts++;

    if (req.test(film)) {
      this.correct++;
      this.served++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      const base = Math.round(req.reward * this.diff.mult);
      const bonus = this.streak >= 2 ? Math.round((this.streak - 1) * 3000 * this.diff.mult) : 0;
      const earned = base + bonus;
      this.money += earned;
      this.rating = Math.min(5.0, +(this.rating + 0.1).toFixed(1));
      this.audio.success();
      this._updateStatsHUD();

      const bonusTxt = bonus > 0 ? ` (연속 콤보 +₩${bonus.toLocaleString()})` : "";
      this._showToast(`완벽한 추천! 《${film.ko}》 판매 +₩${earned.toLocaleString()}`, `${this.customer.persona.name} 손님이 매우 만족하며 돌아갑니다${bonusTxt}`, "ok");

      this.heldCase = null;
      document.getElementById("heldPanel").classList.remove("show");
      this._sendCustomerOut(true);
      this._warpTo("counter");
    } else {
      this.streak = 0;
      this.customer.mistakes++;
      this.rating = Math.max(1.0, +(this.rating - (this.diffKey === "cinephile" ? 0.5 : 0.3)).toFixed(1));
      if (this.diff.wrongTimePenalty > 0) {
        this.customer.patience = Math.max(1, this.customer.patience - this.diff.wrongTimePenalty);
      }
      this.customer.reactType = "no";
      this.customer.reactT = 0.7;
      this.audio.wrong();
      this._updateStatsHUD();
      this._updateTriesPill();

      if (this.customer.mistakes >= this.diff.maxMistakes) {
        this.served++;
        this._updateStatsHUD();
        this.heldCase = null;
        document.getElementById("heldPanel").classList.remove("show");
        this._showToast(`《${film.ko}》는 요청과 달랐어요!`, `${this.customer.persona.name} 손님이 실망하며 가게를 나갑니다.`, "bad");
        this._sendCustomerOut(false);
        this._warpTo("counter");
      } else {
        const rem = this.diff.maxMistakes - this.customer.mistakes;
        const extra = this.diff.maxMistakes < 50 ? ` · 남은 기회 ${rem}회` : "";
        this._showToast(`《${film.ko}》는 요청과 조금 달라요!`, `${film.dir} · ${film.year} (${film.genres.join(", ")})${extra}`, "bad");
      }
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 9. 난이도 · 전체화면 · 시점 워프 · UI 바인딩
  // ═════════════════════════════════════════════════════════════════════════
  _selectDifficulty(key) {
    if (!DIFFICULTIES[key]) return;
    this.diffKey = key;
    this.diff = DIFFICULTIES[key];
    document.querySelectorAll(".diff-card").forEach(b => {
      b.setAttribute("aria-pressed", String(b.dataset.diff === key));
    });
    const noteEl = document.getElementById("diffNote");
    if (noteEl) noteEl.textContent = this.diff.note;
    const startBtn = document.getElementById("btnStartDaily");
    if (startBtn) startBtn.textContent = `일일 영업 시작 (${this.diff.label} · 손님 ${this.diff.dailyTarget}명)`;

    const chip = document.getElementById("diffChip");
    if (chip) {
      chip.className = "diff-chip " + key;
      chip.textContent = `${this.diff.label} · ${this.diff.mult.toFixed(1)}×`;
    }
  }

  _isFullscreenNow() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || this.pseudoFullscreen);
  }

  _syncFullscreenUi() {
    const on = this._isFullscreenNow();
    document.body.classList.toggle("is-fullscreen", on);
    const btn = document.getElementById("btnFull");
    if (btn) {
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? "전체 화면 나가기 (F)" : "전체 화면 (F)";
    }
    setTimeout(() => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }, 60);
  }

  async _toggleFullscreen() {
    const on = this._isFullscreenNow();
    if (on) {
      this.pseudoFullscreen = false;
      try {
        if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch (_) {}
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
      this._syncFullscreenUi();
      return;
    }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    let enteredNative = false;
    if (req) {
      try {
        const p = req.call(el);
        if (p && typeof p.then === "function") await p;
        enteredNative = !!(document.fullscreenElement || document.webkitFullscreenElement);
      } catch (_) {}
    }
    if (!enteredNative) {
      this.pseudoFullscreen = true;
      this._showToast("전체 화면 모드로 전환했어요", "다시 F 키나 전체화면 버튼을 누르면 돌아갑니다.", "");
    }
    try {
      if (this.isMobile && screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock("landscape");
      }
    } catch (_) {}
    this._syncFullscreenUi();
  }

  _warpTo(zone) {
    // YXZ 규약: yaw=PI(+Z 출입문), yaw=+PI/2(-X 서쪽), yaw=0(-Z 북쪽), yaw=-PI/2(+X 동쪽)
    const presets = {
      counter: { pos: [ 0.00, 1.65, -1.85], yaw:  Math.PI,     pitch: -0.06 },
      sf:      { pos: [-3.35, 1.62,  2.30], yaw:  Math.PI / 2, pitch: -0.03 },
      horror:  { pos: [-3.35, 1.62, -2.90], yaw:  Math.PI / 2, pitch: -0.03 },
      kr:      { pos: [ 0.00, 1.62, -3.95], yaw:  0,           pitch: -0.03 },
      auteur:  { pos: [ 3.35, 1.62, -2.90], yaw: -Math.PI / 2, pitch: -0.03 },
      drama:   { pos: [ 3.35, 1.62,  2.30], yaw: -Math.PI / 2, pitch: -0.03 },
    };
    const p = presets[zone];
    if (!p) return;
    this.camTargetPos = new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]);
    this.targetYaw = p.yaw;
    this.targetPitch = p.pitch;
    document.querySelectorAll(".warp-btn").forEach(b => b.classList.toggle("active", b.dataset.warp === zone));
  }

  _setOrderVisible(show) {
    document.getElementById("orderWrap").classList.toggle("hidden", !show);
  }

  _updateTriesPill() {
    const el = document.getElementById("triesPill");
    if (!el || !this.customer) return;
    if (this.diff.maxMistakes >= 50) {
      el.hidden = true;
      return;
    }
    const rem = Math.max(0, this.diff.maxMistakes - this.customer.mistakes);
    el.hidden = false;
    el.textContent = rem === 1 ? "마지막 기회!" : `기회 ${rem}회`;
    el.classList.toggle("warn", rem <= 1);
  }

  _showCustomerOrder(c) {
    const ava = document.getElementById("custAva");
    ava.textContent = c.persona.name.slice(0, 1);
    ava.style.background = c.persona.badge;
    document.getElementById("custName").textContent = c.persona.name + " 손님";
    document.getElementById("custRole").textContent = c.persona.role;
    document.getElementById("orderQuote").textContent = `“${c.req.quote}”`;
    const hintEl = document.getElementById("orderHint");
    hintEl.textContent = "💡 " + c.req.hint;
    hintEl.classList.remove("show");

    const hbtn = document.getElementById("btnHint");
    if (hbtn) {
      hbtn.hidden = !this.diff.hintAllowed;
      hbtn.textContent = this.diff.hintCost > 0 ? `힌트 (-₩${this.diff.hintCost.toLocaleString()})` : "힌트 보기";
    }
    this._updateTriesPill();

    const pf = document.getElementById("patFill");
    pf.style.width = "100%";
    pf.classList.remove("low");
    const timed = (this.mode === "daily") || (this.diffKey !== "normal");
    pf.parentElement.style.display = timed ? "block" : "none";
    this._setOrderVisible(true);
  }

  _updateStatsHUD() {
    document.getElementById("stMoney").textContent = "₩" + this.money.toLocaleString();
    document.getElementById("stServed").textContent = this.mode === "daily" ? `${this.served}/${this.diff.dailyTarget}` : `${this.served}명`;
    document.getElementById("stStreak").textContent = String(this.streak);
    document.getElementById("stRating").textContent = this.rating.toFixed(1);
  }

  _showToast(title, sub, kind) {
    const el = document.getElementById("toast");
    el.className = "toast show " + (kind || "");
    el.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ""}`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  _startGame(mode) {
    this.mode = mode;
    this.running = true;
    this.money = 0;
    this.served = 0;
    this.correct = 0;
    this.attempts = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.rating = 5.0;
    this.usedReqIdx.clear();
    this.heldCase = null;
    document.getElementById("heldPanel").classList.remove("show");
    document.getElementById("modalBg").classList.add("hidden");
    document.body.classList.remove("modal-open");
    this.audio.ensure();
    this.audio.startBgm();
    this._updateStatsHUD();
    this._warpTo("counter");
    this._spawnNextCustomer();
  }

  _openDifficultyModal() {
    this._exitFpsLook();
    this.running = false;
    this._setOrderVisible(false);
    document.getElementById("modalTitle").textContent = "난이도 · 영업 설정";
    document.getElementById("modalDesc").textContent = "난이도를 바꾼 뒤 영업을 다시 시작할 수 있습니다.";
    document.getElementById("modalStats").style.display = "none";
    document.getElementById("modalBg").classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  _finishDaily() {
    this.running = false;
    this._exitFpsLook();
    this._setOrderVisible(false);
    const acc = this.attempts ? Math.round((this.correct / this.attempts) * 100) : 100;
    document.getElementById("modalTitle").textContent = `오늘 영업 마감! (${this.diff.label})`;
    document.getElementById("modalDesc").textContent = `손님 ${this.served}명의 블루레이 추천을 마쳤습니다. 가게 평점 ★ ${this.rating.toFixed(1)}을 기록했어요.`;
    document.getElementById("msMoney").textContent = "₩" + this.money.toLocaleString();
    document.getElementById("msAcc").textContent = acc + "%";
    document.getElementById("msStreak").textContent = this.bestStreak + "연속";
    document.getElementById("modalStats").style.display = "grid";
    document.getElementById("btnStartDaily").textContent = `새 영업 시작 (${this.diff.label} · ${this.diff.dailyTarget}명)`;
    document.getElementById("btnStartEndless").textContent = "무한 영업 모드로 계속";
    document.getElementById("modalBg").classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  _bindUI() {
    document.getElementById("btnBack").addEventListener("click", () => {
      window.location.href = "/#shop";
    });
    document.getElementById("diffChip").addEventListener("click", () => this._openDifficultyModal());
    document.getElementById("btnFull").addEventListener("click", () => this._toggleFullscreen());
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement) {
        this.pseudoFullscreen = false;
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
      }
      this._syncFullscreenUi();
    });
    document.addEventListener("webkitfullscreenchange", () => this._syncFullscreenUi());

    document.getElementById("btnAudio").addEventListener("click", (e) => {
      const m = this.audio.toggleMute();
      e.currentTarget.textContent = m ? "🔇 음소거" : "🔊 사운드";
    });
    document.getElementById("btnHint").addEventListener("click", () => {
      if (!this.diff.hintAllowed || !this.customer) return;
      const hintEl = document.getElementById("orderHint");
      if (hintEl.classList.contains("show")) {
        hintEl.classList.remove("show");
        return;
      }
      if (!this.customer.hintUsed && this.diff.hintCost > 0) {
        this.customer.hintUsed = true;
        this.money = Math.max(0, this.money - this.diff.hintCost);
        this._updateStatsHUD();
        this._showToast(`힌트 비용 ₩${this.diff.hintCost.toLocaleString()} 차감`, "힌트가 요청 카드 아래에 표시됩니다.", "");
      }
      hintEl.classList.add("show");
    });

    document.querySelectorAll(".diff-card").forEach(btn => {
      btn.addEventListener("click", () => this._selectDifficulty(btn.dataset.diff));
    });

    document.getElementById("btnGive").addEventListener("click", () => this._giveHeldToCustomer());
    document.getElementById("btnPut").addEventListener("click", () => this._putBackCase());
    document.getElementById("btnStartDaily").addEventListener("click", () => this._startGame("daily"));
    document.getElementById("btnStartEndless").addEventListener("click", () => this._startGame("endless"));

    document.querySelectorAll(".warp-btn").forEach(btn => {
      btn.addEventListener("click", () => this._warpTo(btn.dataset.warp));
    });
    const fpsBtn = document.getElementById("btnFpsLook");
    if (fpsBtn) fpsBtn.addEventListener("click", () => this._toggleFpsLook());
  }

  _toggleFpsLook() {
    const cv = this.canvas;
    if (document.pointerLockElement === cv) {
      if (document.exitPointerLock) document.exitPointerLock();
    } else if (cv.requestPointerLock) {
      try {
        const p = cv.requestPointerLock();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (_) {}
    }
  }

  _exitFpsLook() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  _look(dyaw, dpitch) {
    this.targetYaw = null;
    this.targetPitch = null;
    this.yaw = ((this.yaw + dyaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    this.pitch = Math.max(-0.78, Math.min(0.68, this.pitch + dpitch));
  }

  _bindControls() {
    const cv = this.canvas;
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
      const modalOpen = !document.getElementById("modalBg").classList.contains("hidden");
      if (e.code === "KeyF" && !modalOpen) {
        e.preventDefault();
        this._toggleFullscreen();
        return;
      }
      if (e.code === "KeyE") {
        if (this.heldCase) this._giveHeldToCustomer();
        else if (this.hoveredCase) this._pickCase(this.hoveredCase);
      }
      if ((e.code === "KeyR" || (e.code === "Escape" && !this.fpsLook)) && this.heldCase) {
        this._putBackCase();
      }
      if (e.code === "Digit1") this._warpTo("counter");
      if (e.code === "Digit2") this._warpTo("sf");
      if (e.code === "Digit3") this._warpTo("horror");
      if (e.code === "Digit4") this._warpTo("kr");
      if (e.code === "Digit5") this._warpTo("auteur");
      if (e.code === "Digit6") this._warpTo("drama");
    });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
    window.addEventListener("blur", () => { this.keys = {}; });

    cv.addEventListener("dblclick", (e) => {
      if (this.isMobile) return;
      e.preventDefault();
      this._toggleFpsLook();
    });

    document.addEventListener("pointerlockchange", () => {
      const on = document.pointerLockElement === cv;
      if (on === this.fpsLook) return;
      this.fpsLook = on;
      this.dragging = false;
      document.body.classList.toggle("fps-look", on);
      const fpsBtn = document.getElementById("btnFpsLook");
      if (fpsBtn) fpsBtn.classList.toggle("on", on);
      if (on) {
        this._showToast("마우스 시점 조작 켜짐", "마우스 이동으로 회전 · 클릭으로 블루레이 꺼내기 · ESC 또는 더블클릭 해제", "");
        this._updateHover(window.innerWidth / 2, window.innerHeight / 2);
      } else {
        this._showToast("마우스 시점 조작 해제", "다시 더블클릭하면 마우스 시점 조작으로 돌아갑니다", "");
        const tip = document.getElementById("hoverTip");
        if (tip) tip.classList.remove("show");
        const ch = document.getElementById("crosshair");
        if (ch) ch.classList.remove("aim");
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (!this.fpsLook) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
      const sens = (this.camera.fov / 72) * 0.0022;
      this._look(-dx * sens, -dy * sens);
    });

    cv.addEventListener("mousedown", (e) => {
      if (!this.fpsLook) return;
      if (e.button === 0) {
        this._handleClick(window.innerWidth / 2, window.innerHeight / 2);
      } else if (e.button === 2 && this.heldCase) {
        this._putBackCase();
      }
    });
    cv.addEventListener("contextmenu", (e) => { if (this.fpsLook) e.preventDefault(); });

    // ── 데스크톱 마우스 드래그 · 클릭 (pointerType === "mouse" 전용) ──
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      this.dragging = true;
      this.dragMoved = false;
      this.lastPtr.x = e.clientX;
      this.lastPtr.y = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      if (this.dragging) {
        const dx = e.clientX - this.lastPtr.x;
        const dy = e.clientY - this.lastPtr.y;
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        this.lastPtr.x = e.clientX;
        this.lastPtr.y = e.clientY;
        const sens = (this.camera.fov / 72) * 0.0042;
        this._look(-dx * sens, -dy * sens);
        return;
      }
      this._updateHover(e.clientX, e.clientY);
    });

    window.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook || !this.dragging) return;
      this.dragging = false;
      if (!this.dragMoved && e.target === cv) {
        this._handleClick(e.clientX, e.clientY);
      }
    });
    window.addEventListener("pointercancel", (e) => {
      if (e.pointerType === "mouse") this.dragging = false;
    });

    // ── 모바일 네이티브 멀티터치 (좌측 조이스틱 + 우측 시점 회전 동시 지원 + 탭으로 블루레이 꺼내기) ──
    let touchLook = null; // { id, x, y, moved }
    cv.addEventListener("touchstart", (e) => {
      if (this.fpsLook) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (this.joy.id === t.identifier) continue;
        if (!touchLook) {
          touchLook = { id: t.identifier, x: t.clientX, y: t.clientY, moved: 0 };
        }
      }
    }, { passive: false });

    window.addEventListener("touchmove", (e) => {
      if (!touchLook) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === touchLook.id) {
          e.preventDefault();
          const dx = t.clientX - touchLook.x;
          const dy = t.clientY - touchLook.y;
          touchLook.x = t.clientX;
          touchLook.y = t.clientY;
          touchLook.moved += Math.abs(dx) + Math.abs(dy);
          const sens = (this.camera.fov / 72) * 0.0056;
          this._look(-dx * sens, -dy * sens);
          break;
        }
      }
    }, { passive: false });

    const endTouchLook = (e) => {
      if (!touchLook) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === touchLook.id) {
          const d = touchLook;
          touchLook = null;
          if (d.moved < 18) this._handleClick(t.clientX, t.clientY);
          break;
        }
      }
    };
    window.addEventListener("touchend", endTouchLook, { passive: true });
    window.addEventListener("touchcancel", endTouchLook, { passive: true });

    // ── 모바일 가상 조이스틱 (#shopJoy, window 전역 추적) ──
    const jEl = document.getElementById("shopJoy");
    if (jEl) {
      const knob = jEl.querySelector(".knob");
      let jc = { x: 0, y: 0, R: 40 };
      const calcC = () => {
        const r = jEl.getBoundingClientRect();
        jc.x = r.left + r.width / 2;
        jc.y = r.top + r.height / 2;
        jc.R = Math.max(30, r.width * 0.42);
      };
      const applyJoy = (cx, cy) => {
        let dx = cx - jc.x, dy = cy - jc.y;
        const len = Math.hypot(dx, dy);
        if (len > jc.R) { dx = (dx / len) * jc.R; dy = (dy / len) * jc.R; }
        const dead = 4;
        this.joy.x = len < dead ? 0 : dx / jc.R;
        this.joy.y = len < dead ? 0 : dy / jc.R;
        if (knob) knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      };
      const resetJoy = () => {
        this.joy.id = null;
        this.joy.x = 0;
        this.joy.y = 0;
        if (knob) knob.style.transform = "";
        document.body.classList.remove("joy-active");
      };

      jEl.addEventListener("touchstart", (e) => {
        if (this.joy.id !== null) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        e.preventDefault(); e.stopPropagation();
        this.joy.id = t.identifier;
        calcC();
        document.body.classList.add("joy-active");
        applyJoy(t.clientX, t.clientY);
      }, { passive: false });

      window.addEventListener("touchmove", (e) => {
        if (this.joy.id === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joy.id) {
            e.preventDefault();
            applyJoy(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      const endJoy = (e) => {
        if (this.joy.id === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.joy.id) { resetJoy(); break; }
        }
      };
      window.addEventListener("touchend", endJoy, { passive: true });
      window.addEventListener("touchcancel", endJoy, { passive: true });

      let jmDown = false;
      jEl.addEventListener("mousedown", (e) => {
        e.preventDefault(); e.stopPropagation();
        jmDown = true; calcC();
        document.body.classList.add("joy-active");
        applyJoy(e.clientX, e.clientY);
      });
      window.addEventListener("mousemove", (e) => { if (jmDown) applyJoy(e.clientX, e.clientY); });
      window.addEventListener("mouseup", () => { if (jmDown) { jmDown = false; resetJoy(); } });
    }

    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.camera.fov = Math.max(30, Math.min(78, this.camera.fov + e.deltaY * 0.025));
      this.camera.updateProjectionMatrix();
    }, { passive: false });
  }

  _raycast(cx, cy) {
    this.ptrNdc.x = (cx / window.innerWidth) * 2 - 1;
    this.ptrNdc.y = -(cy / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.ptrNdc, this.camera);
    const targets = this.customer ? [...this.interactables, this.customer.hit] : this.interactables;
    return this.raycaster.intersectObjects(targets, false);
  }

  _updateHover(cx, cy) {
    const hits = this._raycast(cx, cy);
    const tip = document.getElementById("hoverTip");
    const ch = document.getElementById("crosshair");
    let foundCase = null;
    let foundCust = false;
    if (hits.length) {
      const ud = hits[0].object.userData;
      if (ud.caseRec) foundCase = ud.caseRec;
      else if (ud.isCustomer) foundCust = true;
    }
    this.hoveredCase = foundCase;
    if (ch) ch.classList.toggle("aim", !!(foundCase || (foundCust && this.heldCase)));
    if (foundCase) {
      if (!this.fpsLook) this.canvas.style.cursor = "pointer";
      tip.innerHTML = this.diff.hideHoverMeta
        ? `${foundCase.film.ko}<span>클릭해 꺼내기</span>`
        : `${foundCase.film.ko}<span>${foundCase.film.dir} · ${foundCase.film.year}</span>`;
      tip.style.left = (this.fpsLook ? window.innerWidth / 2 : cx) + "px";
      tip.style.top  = (this.fpsLook ? window.innerHeight / 2 : cy) + "px";
      tip.classList.add("show");
    } else if (foundCust && this.heldCase && this.customer && this.customer.state === "waiting") {
      if (!this.fpsLook) this.canvas.style.cursor = "pointer";
      tip.innerHTML = `${this.customer.persona.name} 손님에게 건네주기<span>클릭 또는 E</span>`;
      tip.style.left = (this.fpsLook ? window.innerWidth / 2 : cx) + "px";
      tip.style.top  = (this.fpsLook ? window.innerHeight / 2 : cy) + "px";
      tip.classList.add("show");
    } else {
      if (!this.fpsLook) this.canvas.style.cursor = this.dragging ? "grabbing" : "grab";
      tip.classList.remove("show");
    }
  }

  _handleClick(cx, cy) {
    const hits = this._raycast(cx, cy);
    if (!hits.length) return;
    const ud = hits[0].object.userData;
    if (ud.caseRec) {
      this._pickCase(ud.caseRec);
    } else if (ud.isCustomer && this.heldCase) {
      this._giveHeldToCustomer();
    }
  }

  _updateMovement(dt) {
    let fwd = 0, str = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) fwd += 1;
    if (this.keys.KeyS || this.keys.ArrowDown) fwd -= 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) str -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) str += 1;
    fwd += -this.joy.y;
    str +=  this.joy.x;

    const mag = Math.hypot(fwd, str);
    if (mag > 0.04) {
      this.camTargetPos = null;
      const spd = (this.keys.ShiftLeft || this.keys.ShiftRight ? 5.8 : 4.2) * dt;
      const scale = mag > 1 ? 1 / mag : 1;
      const nf = fwd * scale, ns = str * scale;
      const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
      let nx = this.camPos.x + (-sinY * nf + cosY * ns) * spd;
      let nz = this.camPos.z + (-cosY * nf - sinY * ns) * spd;
      nx = Math.max(-4.8, Math.min(4.8, nx));
      nz = Math.max(-5.4, Math.min(5.6, nz));
      // 대리석 카운터 충돌 회피 (X: -2.05..+2.05, Z: -1.30..+0.10)
      const inCounterX = nx > -2.05 && nx < 2.05;
      const inCounterZ = nz > -1.30 && nz < 0.10;
      if (inCounterX && inCounterZ) {
        if (!(this.camPos.x > -2.05 && this.camPos.x < 2.05)) nx = this.camPos.x;
        else nz = this.camPos.z;
      }
      this.camPos.x = nx;
      this.camPos.z = nz;
    }

    if (this.camTargetPos) {
      this.camPos.lerp(this.camTargetPos, Math.min(1, dt * 6.5));
      if (this.camPos.distanceTo(this.camTargetPos) < 0.02) {
        this.camPos.copy(this.camTargetPos);
        this.camTargetPos = null;
      }
    }
    if (this.targetYaw !== null) {
      let diff = this.targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 7.5);
      if (Math.abs(diff) < 0.005) { this.yaw = this.targetYaw; this.targetYaw = null; }
    }
    if (this.targetPitch !== null) {
      this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 7.5);
      if (Math.abs(this.targetPitch - this.pitch) < 0.004) { this.pitch = this.targetPitch; this.targetPitch = null; }
    }

    this.camera.position.copy(this.camPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");

    if (this.fpsLook) {
      this._updateHover(window.innerWidth / 2, window.innerHeight / 2);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this._clock.getDelta());

    this._updateMovement(dt);
    this._updateCustomer(dt);

    this.doorAngle += (this.doorTarget - this.doorAngle) * Math.min(1, dt * 6.0);
    if (this.doorPivot) this.doorPivot.rotation.y = this.doorAngle;

    for (const rec of this.caseRecords) {
      const isHeld = rec === this.heldCase;
      const isHov  = rec === this.hoveredCase;
      const tgtPull = isHeld ? 0.34 : (isHov ? 0.14 : 0);
      rec.pulled += (tgtPull - rec.pulled) * Math.min(1, dt * 11);
      rec.grp.position.set(rec.basePos.x, rec.basePos.y + (isHeld ? 0.04 : 0), rec.basePos.z + rec.pulled);
      rec.grp.rotation.x = rec.baseRotX * (1 - Math.min(1, rec.pulled * 3));
      const tgtHl = isHeld ? 0.55 : (isHov ? 0.32 : 0.0);
      rec.hlMat.opacity += (tgtHl - rec.hlMat.opacity) * Math.min(1, dt * 12);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

// ── 3D 블루레이 가게 버튼 클릭 씹힘 방지 (Click Rescue) ──
(function bindShopClickRescue() {
  let el = null, pid = null, sx = 0, sy = 0, st = 0, didClick = false;
  document.addEventListener("click", () => { didClick = true; }, true);
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const b = e.target && e.target.closest && e.target.closest("button");
    if (!b || b.disabled) return;
    el = b; pid = e.pointerId; sx = e.clientX; sy = e.clientY; st = Date.now(); didClick = false;
  }, { passive: true });
  document.addEventListener("pointermove", (e) => {
    if (!el || e.pointerId !== pid) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) { el = null; pid = null; }
  }, { passive: true });
  document.addEventListener("pointerup", (e) => {
    if (!el || e.pointerId !== pid) return;
    const cur = el, moved = Math.hypot(e.clientX - sx, e.clientY - sy), dur = Date.now() - st;
    el = null; pid = null;
    if (moved <= 14 && dur < 600 && cur.isConnected && !cur.disabled) {
      setTimeout(() => { if (!didClick && cur.isConnected && !cur.disabled) { didClick = true; cur.click(); } }, 0);
    }
  }, { passive: true });
  document.addEventListener("pointercancel", () => { el = null; pid = null; }, { passive: true });
})();

new BlurayShop3D();
