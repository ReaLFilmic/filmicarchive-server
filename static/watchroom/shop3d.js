import * as THREE from "three";

// ═══════════════════════════════════════════════════════════════════════════
// 1. 24편 블루레이 카탈로그 (3개 구역 × 8편, 실제 TMDB 포스터 프록시 연동)
// ═══════════════════════════════════════════════════════════════════════════
const CATALOG = [
  // ── 구역 A: SF · 액션 · 스릴러 (서쪽 벽 진열대) ──
  { id: "interstellar", tmdbId: 157336, ko: "인터스텔라", en: "Interstellar", year: 2014, decade: 2010,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "sf", genres: ["SF", "드라마", "우주"],
    mood: "#1d3247", tags: ["우주", "웜홀", "시간", "가족", "한스 짐머"] },
  { id: "inception", tmdbId: 27205, ko: "인셉션", en: "Inception", year: 2010, decade: 2010,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "sf", genres: ["SF", "액션", "스릴러"],
    mood: "#1c2838", tags: ["꿈", "무의식", "팽이", "하이스트"] },
  { id: "darkknight", tmdbId: 155, ko: "다크 나이트", en: "The Dark Knight", year: 2008, decade: 2000,
    dir: "크리스토퍼 놀란", country: "미국", aisle: "sf", genres: ["액션", "범죄", "스릴러"],
    mood: "#141d29", tags: ["히어로", "조커", "고담", "배트맨"] },
  { id: "matrix", tmdbId: 603, ko: "매트릭스", en: "The Matrix", year: 1999, decade: 1990,
    dir: "워쇼스키 자매", country: "미국", aisle: "sf", genres: ["SF", "액션"],
    mood: "#102418", tags: ["가상현실", "사이버펑크", "빨간약", "총격전"] },
  { id: "br2049", tmdbId: 335984, ko: "블레이드 러너 2049", en: "Blade Runner 2049", year: 2017, decade: 2010,
    dir: "드니 빌뇌브", country: "미국", aisle: "sf", genres: ["SF", "누아르", "미스터리"],
    mood: "#3b2316", tags: ["사이버펑크", "디스토피아", "안드로이드", "영상미"] },
  { id: "dune", tmdbId: 438631, ko: "듄", en: "Dune", year: 2021, decade: 2020,
    dir: "드니 빌뇌브", country: "미국", aisle: "sf", genres: ["SF", "모험", "액션"],
    mood: "#443220", tags: ["사막", "우주", "대서사", "한스 짐머"] },
  { id: "madmax", tmdbId: 76341, ko: "매드맥스: 분노의 도로", en: "Mad Max: Fury Road", year: 2015, decade: 2010,
    dir: "조지 밀러", country: "호주", aisle: "sf", genres: ["액션", "SF", "모험"],
    mood: "#4d2713", tags: ["사막", "카체이싱", "아드레날린", "종말"] },
  { id: "2001", tmdbId: 62, ko: "2001 스페이스 오디세이", en: "2001: A Space Odyssey", year: 1968, decade: 1960,
    dir: "스탠리 큐브릭", country: "영국", aisle: "sf", genres: ["SF", "고전", "우주"],
    mood: "#121521", tags: ["우주", "인공지능", "고전", "철학"] },

  // ── 구역 B: 한국영화 · 범죄 · 누아르 (북쪽 중앙 벽 진열대) ──
  { id: "parasite", tmdbId: 496243, ko: "기생충", en: "Parasite", year: 2019, decade: 2010,
    dir: "봉준호", country: "한국", aisle: "kr", genres: ["스릴러", "드라마", "블랙코미디"],
    mood: "#1d261d", tags: ["계급", "아카데미", "칸", "반전", "한국"] },
  { id: "oldboy", tmdbId: 670, ko: "올드보이", en: "Oldboy", year: 2003, decade: 2000,
    dir: "박찬욱", country: "한국", aisle: "kr", genres: ["스릴러", "미스터리", "범죄"],
    mood: "#2b161b", tags: ["복수", "장도리", "반전", "한국", "칸"] },
  { id: "memories", tmdbId: 11423, ko: "살인의 추억", en: "Memories of Murder", year: 2003, decade: 2000,
    dir: "봉준호", country: "한국", aisle: "kr", genres: ["범죄", "스릴러", "미스터리"],
    mood: "#29241b", tags: ["형사", "실화", "비", "한국", "수사"] },
  { id: "decision", tmdbId: 705996, ko: "헤어질 결심", en: "Decision to Leave", year: 2022, decade: 2020,
    dir: "박찬욱", country: "한국", aisle: "kr", genres: ["미스터리", "로맨스", "스릴러"],
    mood: "#152a30", tags: ["형사", "안개", "바다", "한국", "칸"] },
  { id: "handmaiden", tmdbId: 290098, ko: "아가씨", en: "The Handmaiden", year: 2016, decade: 2010,
    dir: "박찬욱", country: "한국", aisle: "kr", genres: ["스릴러", "로맨스", "드라마"],
    mood: "#2b1e28", tags: ["반전", "미장센", "시대극", "한국"] },
  { id: "godfather", tmdbId: 238, ko: "대부", en: "The Godfather", year: 1972, decade: 1970,
    dir: "프랜시스 포드 코폴라", country: "미국", aisle: "kr", genres: ["범죄", "드라마", "고전"],
    mood: "#1f1812", tags: ["마피아", "가족", "고전", "느와르"] },
  { id: "pulpfiction", tmdbId: 680, ko: "펄프 픽션", en: "Pulp Fiction", year: 1994, decade: 1990,
    dir: "쿠엔틴 타란티노", country: "미국", aisle: "kr", genres: ["범죄", "블랙코미디"],
    mood: "#301d15", tags: ["옴니버스", "대사", "레트로", "갱스터"] },
  { id: "se7en", tmdbId: 807, ko: "세븐", en: "Se7en", year: 1995, decade: 1990,
    dir: "데이빗 핀처", country: "미국", aisle: "kr", genres: ["범죄", "스릴러", "미스터리"],
    mood: "#1f2018", tags: ["연쇄살인", "비", "형사", "충격결말"] },

  // ── 구역 C: 드라마 · 로맨스 · 아트하우스 (동쪽 벽 진열대) ──
  { id: "itmfl", tmdbId: 843, ko: "화양연화", en: "In the Mood for Love", year: 2000, decade: 2000,
    dir: "왕가위", country: "홍콩", aisle: "art", genres: ["로맨스", "드라마", "아트하우스"],
    mood: "#3d1619", tags: ["홍콩", "치파오", "여운", "영상미", "사랑"] },
  { id: "lalaland", tmdbId: 313369, ko: "라라랜드", en: "La La Land", year: 2016, decade: 2010,
    dir: "데이미언 셔젤", country: "미국", aisle: "art", genres: ["로맨스", "음악", "드라마"],
    mood: "#261d40", tags: ["재즈", "뮤지컬", "꿈", "LA", "사랑"] },
  { id: "beforesunrise", tmdbId: 76, ko: "비포 선라이즈", en: "Before Sunrise", year: 1995, decade: 1990,
    dir: "리처드 링클레이터", country: "미국", aisle: "art", genres: ["로맨스", "드라마"],
    mood: "#2d241c", tags: ["여행", "비엔나", "대화", "하루", "유럽"] },
  { id: "eternal", tmdbId: 38, ko: "이터널 선샤인", en: "Eternal Sunshine", year: 2004, decade: 2000,
    dir: "미셸 공드리", country: "미국", aisle: "art", genres: ["로맨스", "SF", "드라마"],
    mood: "#1b2c3b", tags: ["기억", "이별", "겨울", "감성"] },
  { id: "shawshank", tmdbId: 278, ko: "쇼생크 탈출", en: "The Shawshank Redemption", year: 1994, decade: 1990,
    dir: "프랭크 다라본트", country: "미국", aisle: "art", genres: ["드라마", "고전"],
    mood: "#202b36", tags: ["희망", "감옥", "우정", "명작"] },
  { id: "paradiso", tmdbId: 11216, ko: "시네마 천국", en: "Cinema Paradiso", year: 1988, decade: 1980,
    dir: "주세페 토르나토레", country: "이탈리아", aisle: "art", genres: ["드라마", "로맨스", "고전"],
    mood: "#332517", tags: ["영화사랑", "추억", "이탈리아", "감동"] },
  { id: "spirited", tmdbId: 129, ko: "센과 치히로의 행방불명", en: "Spirited Away", year: 2001, decade: 2000,
    dir: "미야자키 하야오", country: "일본", aisle: "art", genres: ["애니메이션", "판타지", "모험"],
    mood: "#2e1b29", tags: ["지브리", "판타지", "일본", "온천"] },
  { id: "gbh", tmdbId: 120467, ko: "그랜드 부다페스트 호텔", en: "Grand Budapest Hotel", year: 2014, decade: 2010,
    dir: "웨스 앤더슨", country: "미국", aisle: "art", genres: ["코미디", "드라마", "아트하우스"],
    mood: "#402230", tags: ["색감", "대칭", "동화", "유럽"] },
];

// ═══════════════════════════════════════════════════════════════════════════
// 2. 손님 페르소나 & 요청 시나리오 풀
// ═══════════════════════════════════════════════════════════════════════════
const PERSONAS = [
  { name: "지민", role: "영화과 학생", coat: 0x3b4d63, hair: 0x1a1512, skin: 0xe6be9e, badge: "#3b82f6" },
  { name: "현우", role: "퇴근길 직장인", coat: 0x2d3238, hair: 0x181614, skin: 0xdeb391, badge: "#64748b" },
  { name: "서연", role: "시네필 단골", coat: 0x6e2b36, hair: 0x261a14, skin: 0xebd0b8, badge: "#d9466a" },
  { name: "도윤", role: "사운드 엔지니어", coat: 0x27473c, hair: 0x171717, skin: 0xdcb08c, badge: "#10b981" },
  { name: "민서", role: "독립출판 편집자", coat: 0x7c5a3c, hair: 0x2e1f16, skin: 0xe8c7ac, badge: "#d9933b" },
  { name: "준호", role: "블루레이 수집가", coat: 0x453759, hair: 0x1e1916, skin: 0xd8ac88, badge: "#8b5cf6" },
  { name: "하은", role: "재즈 피아니스트", coat: 0x5c2d42, hair: 0x141212, skin: 0xecd2bc, badge: "#ec4899" },
  { name: "태현", role: "사진작가", coat: 0x334756, hair: 0x221b15, skin: 0xdba984, badge: "#0ea5e9" },
];

const REQUESTS = [
  { quote: "크리스토퍼 놀란 감독 작품 중 하나 추천해 주세요! 오늘 밤 크게 틀어놓고 보고 싶어요.",
    hint: "SF · 스릴러 코너에 놀란 감독 블루레이가 3편 있어요.",
    test: f => f.dir === "크리스토퍼 놀란", reward: 22000 },
  { quote: "박찬욱 감독 특유의 미장센이 돋보이는 한국영화 블루레이 있을까요?",
    hint: "한국 · 범죄 코너에서 박찬욱 감독 작품을 찾아보세요.",
    test: f => f.dir === "박찬욱", reward: 22000 },
  { quote: "봉준호 감독 블루레이를 모으고 있는데, 여기 재고 있는 거 아무거나 꺼내주실래요?",
    hint: "한국 · 범죄 코너의 기생충 또는 살인의 추억을 확인해 보세요.",
    test: f => f.dir === "봉준호", reward: 22000 },
  { quote: "드니 빌뇌브 감독의 압도적인 SF 영상미를 블루레이 화질로 소장하고 싶어요.",
    hint: "SF · 스릴러 코너의 블레이드 러너 2049 또는 듄을 찾아보세요.",
    test: f => f.dir === "드니 빌뇌브", reward: 24000 },
  { quote: "우주 배경의 묵직한 SF 블루레이가 필요해요. 4K 화질로 우주를 보고 싶거든요.",
    hint: "SF · 스릴러 코너에서 우주 태그가 붙은 작품을 골라보세요.",
    test: f => f.genres.includes("우주") || f.tags.includes("우주"), reward: 20000 },
  { quote: "비가 추적추적 내리는 날 어울리는 어두운 형사 수사·스릴러 블루레이 추천해 주세요.",
    hint: "한국 · 범죄 코너의 형사/수사 스릴러 작품들이 딱 맞아요.",
    test: f => f.tags.includes("형사") || (f.genres.includes("범죄") && f.genres.includes("스릴러")), reward: 20000 },
  { quote: "연인과 함께 보기 좋은 감성적인 로맨스 영화 블루레이 하나만 골라주세요.",
    hint: "드라마 · 아트 코너에 로맨스 명작들이 모여 있어요.",
    test: f => f.genres.includes("로맨스"), reward: 18000 },
  { quote: "90년대에 개봉한 명작 블루레이를 찾고 있어요. 장르는 상관없어요!",
    hint: "1990~1999년 개봉작(매트릭스, 펄프 픽션, 세븐, 쇼생크 탈출, 비포 선라이즈 등)을 찾아보세요.",
    test: f => f.decade === 1990, reward: 20000 },
  { quote: "2000년대 한국영화 전성기 시절 작품으로 한 편 꺼내주시겠어요?",
    hint: "한국 · 범죄 코너에서 2000~2009년 한국영화를 찾아보세요.",
    test: f => f.country === "한국" && f.decade === 2000, reward: 24000 },
  { quote: "재즈 음악과 사랑 이야기가 어우러진 뮤지컬·로맨스 영화 여기 있나요?",
    hint: "드라마 · 아트 코너의 데이미언 셔젤 감독 작품을 찾아보세요.",
    test: f => f.id === "lalaland", reward: 25000 },
  { quote: "홍콩 특유의 네온 감성과 아련한 여운이 남는 왕가위 감독 블루레이 찾고 있어요.",
    hint: "드라마 · 아트 코너에 화양연화가 꽂혀 있어요.",
    test: f => f.dir === "왕가위", reward: 25000 },
  { quote: "완벽한 대칭 구도와 파스텔 색감이 예쁜 웨스 앤더슨 감독 작품 있나요?",
    hint: "드라마 · 아트 코너의 그랜드 부다페스트 호텔을 꺼내주세요.",
    test: f => f.dir === "웨스 앤더슨", reward: 24000 },
  { quote: "지브리 감성이 담긴 일본 애니메이션 블루레이를 선물하려고 해요!",
    hint: "드라마 · 아트 코너의 미야자키 하야오 감독 작품을 찾아보세요.",
    test: f => f.genres.includes("애니메이션"), reward: 23000 },
  { quote: "1970~80년대 이전에 나온 클래식 고전 영화 블루레이 하나 추천해 주세요.",
    hint: "1960~1980년대 고전(2001 스페이스 오디세이, 대부, 시네마 천국)을 찾아보세요.",
    test: f => f.year <= 1989, reward: 24000 },
  { quote: "사막을 배경으로 펼쳐지는 스케일 큰 SF·액션 블루레이가 있을까요?",
    hint: "SF · 스릴러 코너의 듄 또는 매드맥스: 분노의 도로가 사막 배경이에요.",
    test: f => f.tags.includes("사막"), reward: 22000 },
  { quote: "가상현실이나 사이버펑크 세계관을 다룬 SF 명작 블루레이 추천 부탁해요.",
    hint: "SF · 스릴러 코너의 매트릭스 또는 블레이드 러너 2049를 찾아보세요.",
    test: f => f.tags.includes("사이버펑크"), reward: 22000 },
  { quote: "칸 영화제에서 주목받은 한국영화 블루레이로 한 편 골라주실 수 있나요?",
    hint: "한국 · 범죄 코너의 기생충, 올드보이, 헤어질 결심이 칸 수상작이에요.",
    test: f => f.tags.includes("칸"), reward: 23000 },
  { quote: "영화 자체에 대한 사랑과 추억이 담긴 이탈리아 감동 명작 블루레이 찾고 있어요.",
    hint: "드라마 · 아트 코너의 시네마 천국을 꺼내주세요.",
    test: f => f.id === "paradiso", reward: 25000 },
];

// ═══════════════════════════════════════════════════════════════════════════
// 3. Web Audio 사운드 (매장 종소리 · 케이스 클릭 · 계산 성공 · 은은한 재즈 코드)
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
      [174.61, 220.00, 261.63, 329.63], // Fmaj7
      [146.83, 220.00, 261.63, 349.23], // Dm7
      [196.00, 246.94, 293.66, 349.23], // G7
      [130.81, 196.00, 246.94, 329.63], // Cmaj7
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
// 4. 캔버스 간판 · 폴백 포스터 텍스처 헬퍼
// ═══════════════════════════════════════════════════════════════════════════
function makeSignTex(title, sub, opts = {}) {
  const c = document.createElement("canvas");
  c.width = opts.w || 1024;
  c.height = opts.h || 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = opts.bg || "#121318";
  ctx.fillRect(0, 0, c.width, c.height);

  // 브라스 테두리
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

  // 상단 블루레이 바
  ctx.fillStyle = "#1650b5";
  ctx.fillRect(0, 0, 256, 38);
  ctx.fillStyle = "#dbeafe";
  ctx.font = '800 16px "Archivo",sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("Blu-ray Disc", 128, 25);

  // 프레임 라인
  ctx.strokeStyle = "rgba(255,255,255,.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 52, 224, 316);

  // 제목 줄바꿈
  ctx.fillStyle = "#f5f5f7";
  ctx.font = '800 24px "Noto Sans KR",sans-serif';
  const words = film.ko.split(" ");
  let lines = [], cur = "";
  for (const w of words) {
    const nxt = cur ? cur + " " + w : w;
    if (ctx.measureText(nxt).width > 196 && cur) { lines.push(cur); cur = w; }
    else cur = nxt;
  }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((ln, i) => {
    ctx.fillText(ln, 128, 175 + i * 32);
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
// 5. 3D 블루레이 가게 메인 앱
// ═══════════════════════════════════════════════════════════════════════════
class BlurayShop3D {
  constructor() {
    this.canvas = document.getElementById("gl");
    this.isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 760;
    this.audio = new ShopAudio();

    // 게임 상태
    this.mode = "daily"; // "daily" | "endless"
    this.dailyTarget = 6;
    this.running = false;
    this.money = 0;
    this.served = 0;
    this.correct = 0;
    this.attempts = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.rating = 5.0;
    this.usedReqIdx = new Set();

    // 3D 오브젝트 & 상태
    this.caseRecords = [];
    this.interactables = [];
    this.hoveredCase = null;
    this.heldCase = null;
    this.customer = null; // { grp, head, armL, armR, legL, legR, carriedMesh, state, pos, req, persona, patience, maxPatience, animT }
    this.doorPivot = null;
    this.doorAngle = 0;
    this.doorTarget = 0;

    // 1인칭 카메라 / 이동 상태 (theater.js 와 동일한 YXZ 오일러 규약: yaw=PI => +Z 정면)
    this.camPos = new THREE.Vector3(0, 1.65, -2.55);
    this.camTargetPos = null;
    this.yaw = Math.PI;
    this.pitch = -0.06;
    this.targetYaw = null;
    this.targetPitch = null;
    this.fpsLook = false;
    this.keys = {};
    this.dragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.ptrNdc = new THREE.Vector2();
    this.posterSz = this.isMobile ? "w185" : "w342";
    this._posterBundlePromise = fetch(`/api/watch/shop-posters?sz=${this.posterSz}`)
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);

    this._initScene();
    this._buildBoutique();
    this._buildShelvesAndCases();
    this._loadAllShopPostersFast();
    this._bindUI();
    this._bindControls();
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
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0b10);
    this.scene.fog = new THREE.FogExp2(0x0d0d13, 0.032);

    this.camera = new THREE.PerspectiveCamera(this.isMobile ? 64 : 56, window.innerWidth / window.innerHeight, 0.1, 60);
    this.camera.rotation.order = "YXZ";
    this.camera.position.copy(this.camPos);

    this.texLoader = new THREE.TextureLoader();

    // ── 따뜻한 재즈 바 + 블루레이 부티크 조명 ──
    const hemi = new THREE.HemisphereLight(0xffe7c2, 0x1a1e2e, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.PointLight(0xffd699, 24, 18, 1.5);
    keyLight.position.set(0, 3.65, -2.0);
    if (!this.isMobile) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.001;
    }
    this.scene.add(keyLight);

    const midLight = new THREE.PointLight(0xffdfad, 20, 18, 1.5);
    midLight.position.set(0, 3.65, 2.2);
    this.scene.add(midLight);

    // 3개 진열대 전용 스포트 액센트 (따뜻한 갤러리 라이트 + 은은한 블루레이 코발트)
    const shelfLightL = new THREE.PointLight(0xffe4bc, 12, 10, 1.6);
    shelfLightL.position.set(-3.3, 3.0, 0.8);
    this.scene.add(shelfLightL);

    const shelfLightR = new THREE.PointLight(0xffe4bc, 12, 10, 1.6);
    shelfLightR.position.set(3.3, 3.0, 0.8);
    this.scene.add(shelfLightR);

    const shelfLightB = new THREE.PointLight(0x9bc4ff, 11, 10, 1.6);
    shelfLightB.position.set(0, 3.0, -4.2);
    this.scene.add(shelfLightB);

    // 창밖 밤거리 블루 글로우
    const streetGlow = new THREE.PointLight(0x4b7be5, 16, 16, 1.5);
    streetGlow.position.set(0, 2.6, 8.2);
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
    const W = 10.6, H = 4.2, D = 11.4; // X: -5.3..+5.3, Z: -5.7..+5.7 (문은 Z=+5.7, 카운터는 Z=-1.6)
    const L = "/watchroom/textures/lounge/";
    const C = "/watchroom/textures/cinema/";

    // PBR 재질들
    const matWoodFloor = new THREE.MeshStandardMaterial({
      map: this._loadPbr(L + "walnut_albedo.jpg", [4, 4], true),
      normalMap: this._loadPbr(L + "walnut_normal.jpg", [4, 4], false),
      roughnessMap: this._loadPbr(L + "walnut_rough.jpg", [4, 4], false),
      roughness: 0.62, metalness: 0.05,
    });
    const matBrick = new THREE.MeshStandardMaterial({
      map: this._loadPbr(L + "brick_albedo.jpg", [4, 2], true),
      normalMap: this._loadPbr(L + "brick_normal.jpg", [4, 2], false),
      roughnessMap: this._loadPbr(L + "brick_rough.jpg", [4, 2], false),
      color: 0xb8a397, roughness: 0.85,
    });
    const matDarkWood = new THREE.MeshStandardMaterial({
      map: this._loadPbr(C + "dark_wood_albedo.jpg", [2, 2], true),
      normalMap: this._loadPbr(C + "dark_wood_normal.jpg", [2, 2], false),
      roughnessMap: this._loadPbr(C + "dark_wood_rough.jpg", [2, 2], false),
      color: 0x9c7b60, roughness: 0.55,
    });
    const matMarble = new THREE.MeshStandardMaterial({
      map: this._loadPbr(L + "marble_albedo.jpg", [2, 1], true),
      normalMap: this._loadPbr(L + "marble_normal.jpg", [2, 1], false),
      roughnessMap: this._loadPbr(L + "marble_rough.jpg", [2, 1], false),
      roughness: 0.28, metalness: 0.08,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4a957, roughness: 0.28, metalness: 0.85,
    });
    const matCeil = new THREE.MeshStandardMaterial({ color: 0x131317, roughness: 0.92 });
    const matCarpet = new THREE.MeshStandardMaterial({
      map: this._loadPbr(C + "cinema_carpet_albedo.jpg", [3, 3], true),
      color: 0x2a3346, roughness: 0.9,
    });

    this.matDarkWood = matDarkWood;
    this.matBrass = matBrass;

    // 1. 바닥 & 중앙 러그 & 천장
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matWoodFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 5.2), matCarpet);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.006, 1.5);
    rug.receiveShadow = true;
    this.scene.add(rug);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), matCeil);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H;
    this.scene.add(ceil);

    // 2. 좌/우/뒤 벽 (벽돌 + 하단 월넛 웨인스코팅)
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

    // 3. 전면 유리 쇼윈도 + 여닫이 출입문 (Z = +D/2)
    const fz = D / 2;
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x16171d, roughness: 0.4, metalness: 0.65 });
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xaad0ff, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.16,
    });
    // 좌/우 유리창 벽
    [-3.15, 3.15].forEach(x => {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 3.1), matGlass);
      pane.rotation.y = Math.PI;
      pane.position.set(x, 2.05, fz - 0.02);
      this.scene.add(pane);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.52, 0.24), matDarkWood);
      sill.position.set(x, 0.26, fz);
      this.scene.add(sill);
    });
    // 상단 인방 & 문틀
    const transom = new THREE.Mesh(new THREE.BoxGeometry(W, 0.62, 0.26), matFrame);
    transom.position.set(0, H - 0.31, fz);
    this.scene.add(transom);
    [-1.08, 1.08].forEach(x => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, H, 0.26), matFrame);
      post.position.set(x, H / 2, fz);
      this.scene.add(post);
    });

    // 여닫이 유리 출입문 (손님 입장 시 자동 개폐!)
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-1.0, 0, fz);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.96, 3.05, 0.05), matGlass);
    doorGlass.position.set(0.98, 1.54, 0);
    const doorFrameT = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.08), matFrame);
    doorFrameT.position.set(0.98, 3.08, 0);
    const doorFrameB = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.08), matFrame);
    doorFrameB.position.set(0.98, 0.11, 0);
    const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.12, 0.08), matFrame);
    doorFrameL.position.set(0.05, 1.56, 0);
    const doorFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.12, 0.08), matFrame);
    doorFrameR.position.set(1.93, 1.56, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 10), matBrass);
    handle.position.set(1.78, 1.28, -0.08);
    // "OPEN" 네온 작은 팻말
    const openSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.20),
      new THREE.MeshBasicMaterial({ map: makeSignTex("OPEN", "", { w: 256, h: 96, bg: "#0d1b33", border: "#4e95ff", fg: "#93c5fd", titleSize: 44 }) })
    );
    openSign.rotation.y = Math.PI;
    openSign.position.set(0.98, 2.05, -0.04);
    this.doorPivot.add(doorGlass, doorFrameT, doorFrameB, doorFrameL, doorFrameR, handle, openSign);
    this.scene.add(this.doorPivot);

    // 유리창 너머 밤거리 바닥 & 야경 실루엣
    const street = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 14),
      new THREE.MeshStandardMaterial({ color: 0x101218, roughness: 0.78 })
    );
    street.rotation.x = -Math.PI / 2;
    street.position.set(0, -0.02, fz + 7);
    this.scene.add(street);

    // 4. 대리석 체크아웃 카운터 (Z = -1.3, 플레이어는 Z = -2.55 뒤쪽에 위치)
    const counterGrp = new THREE.Group();
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.02, 0.86), matDarkWood);
    cBody.position.set(0, 0.51, -1.35);
    cBody.castShadow = true; cBody.receiveShadow = true;
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(3.96, 0.08, 1.02), matMarble);
    cTop.position.set(0, 1.05, -1.35);
    cTop.receiveShadow = true;
    const cTrim = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.04, 0.90), matBrass);
    cTrim.position.set(0, 0.08, -1.35);
    // 레트로 POS 모니터 & 작은 스탠드 램프
    const posBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.24), matFrame);
    posBase.position.set(1.32, 1.12, -1.32);
    const posScr = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x141926, emissive: 0x1c3a6e, emissiveIntensity: 0.65, roughness: 0.2 })
    );
    posScr.position.set(1.32, 1.32, -1.30);
    posScr.rotation.y = -0.35;
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.42, 10), matBrass);
    lampStem.position.set(-1.45, 1.30, -1.35);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.14, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1d5b42, emissive: 0x3b2a10, emissiveIntensity: 0.4, side: THREE.DoubleSide })
    );
    lampShade.position.set(-1.45, 1.52, -1.35);
    counterGrp.add(cBody, cTop, cTrim, posBase, posScr, lampStem, lampShade);
    this.scene.add(counterGrp);

    // 5. 매장 메인 브라스 간판 (뒤쪽 벽 상단)
    const mainSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 1.05),
      new THREE.MeshBasicMaterial({
        map: makeSignTex("FILM ARCHIVE · BLU-RAY", "CURATED PHYSICAL MEDIA BOUTIQUE", {
          w: 1024, h: 224, bg: "#10131c", border: "#d4a957", fg: "#f7e8c6", subFg: "#7eb4ff", titleSize: 58, subSize: 24,
        }),
      })
    );
    mainSign.position.set(0, 3.32, -D / 2 + 0.04);
    this.scene.add(mainSign);

    // 6. 천장 펜던트 조명 3구
    [[-2.2, 0.6], [0, -1.3], [2.2, 0.6]].forEach(([px, pz]) => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 6), matFrame);
      cord.position.set(px, H - 0.45, pz);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 18, 1, true), matBrass);
      shade.position.set(px, H - 0.92, pz);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffe4b3 })
      );
      bulb.position.set(px, H - 0.98, pz);
      this.scene.add(cord, shade, bulb);
    });
  }

  _buildShelvesAndCases() {
    // 3개 대형 월넛 진열대:
    //   1) 서쪽 벽 (x = -4.92, z = 0.7, rotY = +PI/2): SF · 스릴러 (8편)
    //   2) 뒤쪽 벽 (x = 0, z = -5.32, rotY = 0):       한국 · 범죄 (8편)
    //   3) 동쪽 벽 (x = +4.92, z = 0.7, rotY = -PI/2): 드라마 · 아트 (8편)
    const shelfDefs = [
      { key: "sf",  title: "SF · ACTION · THRILLER", sub: "SF · 액션 · 스릴러", pos: [-4.90, 0, 1.05], rotY: Math.PI / 2 },
      { key: "kr",  title: "KOREAN · CRIME · NOIR",  sub: "한국영화 · 범죄 · 누아르", pos: [0, 0, -5.28], rotY: 0 },
      { key: "art", title: "DRAMA · ROMANCE · ART",  sub: "드라마 · 로맨스 · 아트하우스", pos: [4.90, 0, 1.05], rotY: -Math.PI / 2 },
    ];

    const bdFrameTex = this.texLoader.load(this.isMobile ? "/shelf-bd-frame-m.webp" : "/shelf-bd-frame.webp");
    bdFrameTex.colorSpace = THREE.SRGBColorSpace;
    const matBdFrame = new THREE.MeshStandardMaterial({
      map: bdFrameTex, transparent: true, alphaTest: 0.04, roughness: 0.25, metalness: 0.08,
    });
    const matBdPlastic = new THREE.MeshStandardMaterial({
      color: 0x0d47a1, roughness: 0.26, metalness: 0.08,
    });

    const caseW = 0.62, caseH = 0.84, caseD = 0.075;
    const geoBody = new THREE.BoxGeometry(caseW, caseH, caseD);
    const geoArt  = new THREE.PlaneGeometry(caseW * 0.90, caseH * 0.83);
    const geoFrm  = new THREE.PlaneGeometry(caseW, caseH);

    shelfDefs.forEach(def => {
      const rack = new THREE.Group();
      rack.position.set(def.pos[0], def.pos[1], def.pos[2]);
      rack.rotation.y = def.rotY;

      const rackW = 4.2, rackH = 2.72, rackD = 0.42;
      // 뒤판 & 측판 & 선반 2단
      const back = new THREE.Mesh(new THREE.BoxGeometry(rackW, rackH, 0.06), this.matDarkWood);
      back.position.set(0, rackH / 2, -rackD / 2 + 0.03);
      rack.add(back);

      [-rackW / 2 + 0.05, rackW / 2 - 0.05].forEach(sx => {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.10, rackH, rackD), this.matDarkWood);
        side.position.set(sx, rackH / 2, 0);
        rack.add(side);
      });

      const shelfYs = [0.46, 1.50, rackH - 0.05];
      shelfYs.forEach(sy => {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.07, rackD), this.matDarkWood);
        plank.position.set(0, sy, 0);
        plank.receiveShadow = true;
        rack.add(plank);
        // 브라스 엣지 바
        const bar = new THREE.Mesh(new THREE.BoxGeometry(rackW - 0.16, 0.018, 0.018), this.matBrass);
        bar.position.set(0, sy + 0.01, rackD / 2 + 0.005);
        rack.add(bar);
      });

      // 구역 명패
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 0.46),
        new THREE.MeshBasicMaterial({
          map: makeSignTex(def.sub, def.title, {
            w: 768, h: 128, bg: "#14161e", border: "#c89b52", fg: "#f7e6c4", subFg: "#80b3ff", titleSize: 44, subSize: 20,
          }),
        })
      );
      plaque.position.set(0, rackH + 0.30, -0.05);
      rack.add(plaque);

      // 8편 블루레이 배치 (2단 × 4열, 앞표지 정면 전시!)
      const films = CATALOG.filter(f => f.aisle === def.key);
      films.forEach((film, idx) => {
        const row = Math.floor(idx / 4); // 0=윗단, 1=아랫단
        const col = idx % 4;
        const localX = -1.41 + col * 0.94;
        const localY = (row === 0 ? 1.54 : 0.50) + caseH / 2 + 0.01;
        const localZ = 0.05;

        const grp = new THREE.Group();
        grp.position.set(localX, localY, localZ);
        grp.rotation.x = -0.09; // 선반에 살짝 기댄 실물 디스플레이 각도!

        const body = new THREE.Mesh(geoBody, matBdPlastic);
        body.castShadow = !this.isMobile;
        grp.add(body);

        const fallbackTex = makeFallbackPosterTex(film);
        const artMat = new THREE.MeshStandardMaterial({
          map: fallbackTex, emissive: 0xffffff, emissiveMap: fallbackTex, emissiveIntensity: 0.14,
          roughness: 0.48, metalness: 0.02,
        });
        const art = new THREE.Mesh(geoArt, artMat);
        art.position.set(0, -caseH * 0.045, caseD / 2 + 0.002);
        grp.add(art);

        const frm = new THREE.Mesh(geoFrm, matBdFrame);
        frm.position.set(0, 0, caseD / 2 + 0.005);
        grp.add(frm);

        // 호버 하이라이트 테두리
        const hlMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
        const hl = new THREE.Mesh(new THREE.PlaneGeometry(caseW + 0.07, caseH + 0.07), hlMat);
        hl.position.set(0, 0, -caseD / 2 - 0.004);
        grp.add(hl);

        rack.add(grp);

        const rec = {
          film, rack, grp, artMat, hlMat,
          basePos: new THREE.Vector3(localX, localY, localZ),
          baseRotX: -0.09,
          pulled: 0,
          posterUrl: `/api/watch/poster/${film.tmdbId}?lang=ko&sz=${this.posterSz}`,
          posterDataUrl: "",
        };
        body.userData.caseRec = rec;
        art.userData.caseRec = rec;
        frm.userData.caseRec = rec;
        this.caseRecords.push(rec);
        this.interactables.push(body, art, frm);
      });

      this.scene.add(rack);
    });
  }

  _applyPosterUri(rec, uri) {
    if (!uri) return;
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
    const bundle = await this._posterBundlePromise;
    const map = (bundle && bundle.posters) || {};
    const missing = [];
    for (const rec of this.caseRecords) {
      const uri = map[String(rec.film.tmdbId)];
      if (uri) this._applyPosterUri(rec, uri);
      else missing.push(rec);
    }
    // 번들에서 누락된 항목만 개별 경량 프록시 폴백 (동시성 4 제한)
    if (missing.length) {
      let idx = 0;
      const worker = async () => {
        while (idx < missing.length) {
          const rec = missing[idx++];
          await new Promise((resolve) => {
            this.texLoader.load(
              rec.posterUrl,
              (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.anisotropy = this.maxAniso;
                rec.artMat.map = tex;
                rec.artMat.emissiveMap = tex;
                rec.artMat.needsUpdate = true;
                resolve();
              },
              undefined,
              () => resolve()
            );
          });
        }
      };
      Promise.all([worker(), worker(), worker(), worker()]);
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 6. 3D 애니메이션 손님 생성 & 행동 머신
  // ═════════════════════════════════════════════════════════════════════════
  _buildCustomerMesh(persona) {
    const grp = new THREE.Group();
    const matCoat  = new THREE.MeshStandardMaterial({ color: persona.coat, roughness: 0.72 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x1c1e26, roughness: 0.85 });
    const matSkin  = new THREE.MeshStandardMaterial({ color: persona.skin, roughness: 0.55 });
    const matHair  = new THREE.MeshStandardMaterial({ color: persona.hair, roughness: 0.78 });
    const matShoe  = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5 });

    // 다리 (보행 스윙)
    const legGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.76, 10);
    const legL = new THREE.Group(); legL.position.set(-0.13, 0.76, 0);
    const legLM = new THREE.Mesh(legGeo, matPants); legLM.position.y = -0.38;
    const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), matShoe); shoeL.position.set(0, -0.74, 0.04);
    legL.add(legLM, shoeL);

    const legR = new THREE.Group(); legR.position.set(0.13, 0.76, 0);
    const legRM = new THREE.Mesh(legGeo, matPants); legRM.position.y = -0.38;
    const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), matShoe); shoeR.position.set(0, -0.74, 0.04);
    legR.add(legRM, shoeR);

    // 상체 코트
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.78, 12), matCoat);
    torso.position.y = 1.13;
    torso.castShadow = !this.isMobile;

    // 팔
    const armGeo = new THREE.CylinderGeometry(0.065, 0.058, 0.62, 10);
    const armL = new THREE.Group(); armL.position.set(-0.29, 1.44, 0);
    const armLM = new THREE.Mesh(armGeo, matCoat); armLM.position.y = -0.28;
    armL.add(armLM);

    const armR = new THREE.Group(); armR.position.set(0.29, 1.44, 0);
    const armRM = new THREE.Mesh(armGeo, matCoat); armRM.position.y = -0.28;
    armR.add(armRM);

    // 머리 & 헤어
    const head = new THREE.Group();
    head.position.set(0, 1.68, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), matSkin);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.196, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), matHair);
    hair.position.y = 0.02;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x16161a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat); eyeL.position.set(-0.065, 0.02, 0.165);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat); eyeR.position.set(0.065, 0.02, 0.165);
    head.add(skull, hair, eyeL, eyeR);

    // 손님이 블루레이를 받아들 때 손에 쥐어줄 작은 블루레이 소품
    const carried = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.32, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x1e64d6, roughness: 0.25 })
    );
    carried.position.set(0.12, -0.46, 0.18);
    carried.rotation.x = -0.4;
    carried.visible = false;
    armR.add(carried);

    grp.add(legL, legR, torso, armL, armR, head);

    // 클릭 히트박스 (손님 클릭으로 바로 건네기!)
    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.95, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = 0.98;
    hit.userData.isCustomer = true;
    grp.add(hit);

    return { grp, head, armL, armR, legL, legR, carried, hit };
  }

  _spawnNextCustomer() {
    if (!this.running) return;
    if (this.mode === "daily" && this.served >= this.dailyTarget) {
      this._finishDaily();
      return;
    }
    // 기존 손님 정리
    if (this.customer) {
      this.scene.remove(this.customer.grp);
      this.customer = null;
    }

    // 중복 적은 요청 선택
    let pool = REQUESTS.map((r, i) => ({ r, i })).filter(x => !this.usedReqIdx.has(x.i));
    if (!pool.length) { this.usedReqIdx.clear(); pool = REQUESTS.map((r, i) => ({ r, i })); }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.usedReqIdx.add(pick.i);

    const persona = PERSONAS[Math.floor(Math.random() * PERSONAS.length)];
    const rig = this._buildCustomerMesh(persona);
    rig.grp.position.set(0, 0, 7.6); // 가게 밖 거리에서 시작
    rig.grp.rotation.y = Math.PI;    // -Z 방향(카운터)으로 걸어옴
    this.scene.add(rig.grp);

    this.customer = {
      ...rig,
      persona,
      req: pick.r,
      state: "entering", // entering -> waiting -> leaving
      animT: 0,
      reactT: 0,
      reactType: "",
      patience: 75,
      maxPatience: 75,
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

    // 문 근처(z=4.2..7.0)에 있으면 출입문 자동 열림
    const nearDoor = c.grp.position.z > 4.0 && c.grp.position.z < 7.2;
    this.doorTarget = nearDoor ? 1.25 : 0;

    if (c.state === "entering") {
      if (!c.chimePlayed && c.grp.position.z < 6.0) {
        c.chimePlayed = true;
        this.audio.doorChime();
      }
      const targetZ = -0.35; // 대리석 카운터 바로 앞
      const speed = 2.65;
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
      // 자연스러운 대기 숨쉬기 & 고개 움직임
      c.head.rotation.y = Math.sin(c.animT * 1.1) * 0.16;
      c.head.rotation.x = Math.sin(c.animT * 0.8) * 0.05;

      // 오답 시 고개 젓기 리액션
      if (c.reactT > 0) {
        c.reactT = Math.max(0, c.reactT - dt);
        if (c.reactType === "no") {
          c.head.rotation.y = Math.sin(c.reactT * 26) * 0.45;
        }
      }

      // 인내심 게이지 (일일 영업 모드에서는 서서히 감소, 0이면 아쉬워하며 퇴장)
      if (this.mode === "daily") {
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
          this.rating = Math.max(1.0, +(this.rating - 0.4).toFixed(1));
          this.served++;
          this._updateStatsHUD();
          this._showToast("시간 초과! 손님이 그냥 돌아갔습니다.", "다음 손님이 곧 입장합니다.", "bad");
          this._sendCustomerOut(false);
        }
      }
    } else if (c.state === "leaving") {
      // 기뻐하며 점프 후 퇴장
      if (c.reactT > 0) {
        c.reactT = Math.max(0, c.reactT - dt);
        if (c.reactType === "yes") {
          c.grp.position.y = Math.abs(Math.sin(c.reactT * 12)) * 0.22;
          c.armL.rotation.x = -0.9;
          c.armR.rotation.x = -1.1;
        }
        return;
      }
      c.grp.rotation.y = 0; // +Z(문 쪽)로 돌아서서 퇴장
      c.grp.position.z += 2.85 * dt;
      const sw = Math.sin(c.animT * 10) * 0.45;
      c.legL.rotation.x = sw; c.legR.rotation.x = -sw;
      c.armL.rotation.x = -sw * 0.5;
      c.armR.rotation.x = c.carried.visible ? -0.55 : sw * 0.5;
      c.grp.position.y = Math.abs(Math.sin(c.animT * 10)) * 0.04;

      if (c.grp.position.z > 7.8) {
        this.scene.remove(c.grp);
        this.customer = null;
        setTimeout(() => this._spawnNextCustomer(), 650);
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
  // 7. 블루레이 선택 & 손님에게 건네기 로직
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
    document.getElementById("heldSub").textContent = `${f.dir} · ${f.year} · ${f.country}`;
    document.getElementById("heldChips").innerHTML = f.genres.map(g => `<span class="held-chip">${g}</span>`).join("");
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
      const bonus = this.streak >= 2 ? (this.streak - 1) * 3000 : 0;
      const earned = req.reward + bonus;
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
      this.rating = Math.max(1.0, +(this.rating - 0.25).toFixed(1));
      this.customer.reactType = "no";
      this.customer.reactT = 0.7;
      this.audio.wrong();
      this._updateStatsHUD();
      this._showToast(`《${film.ko}》는 요청과 조금 달라요!`, `${film.dir} · ${film.year} (${film.genres.join(", ")}) — 힌트를 확인해 보세요.`, "bad");
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 8. 시점 워프 · UI 바인딩 · 입력 제어
  // ═════════════════════════════════════════════════════════════════════════
  _warpTo(zone) {
    // YXZ 규약: yaw=PI(+Z 출입문/손님), yaw=+PI/2(-X SF), yaw=0(-Z 한국/범죄), yaw=-PI/2(+X 아트)
    const presets = {
      counter: { pos: [0, 1.65, -2.55], yaw: Math.PI, pitch: -0.06 },
      sf:      { pos: [-2.45, 1.56, 1.05], yaw: Math.PI / 2, pitch: -0.04 },
      kr:      { pos: [0, 1.56, -2.85], yaw: 0, pitch: -0.04 },
      art:     { pos: [2.45, 1.56, 1.05], yaw: -Math.PI / 2, pitch: -0.04 },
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
    const pf = document.getElementById("patFill");
    pf.style.width = "100%";
    pf.classList.remove("low");
    pf.parentElement.style.display = this.mode === "daily" ? "block" : "none";
    this._setOrderVisible(true);
  }

  _updateStatsHUD() {
    document.getElementById("stMoney").textContent = "₩" + this.money.toLocaleString();
    document.getElementById("stServed").textContent = this.mode === "daily" ? `${this.served}/${this.dailyTarget}` : `${this.served}명`;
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
    this.audio.ensure();
    this.audio.startBgm();
    this._updateStatsHUD();
    this._warpTo("counter");
    this._spawnNextCustomer();
  }

  _finishDaily() {
    this.running = false;
    this._exitFpsLook();
    this._setOrderVisible(false);
    const acc = this.attempts ? Math.round((this.correct / this.attempts) * 100) : 100;
    document.getElementById("modalTitle").textContent = "오늘 영업 마감!";
    document.getElementById("modalDesc").textContent = `손님 ${this.served}명의 블루레이 추천을 마쳤습니다. 가게 평점 ★ ${this.rating.toFixed(1)}을 기록했어요.`;
    document.getElementById("msMoney").textContent = "₩" + this.money.toLocaleString();
    document.getElementById("msAcc").textContent = acc + "%";
    document.getElementById("msStreak").textContent = this.bestStreak + "연속";
    document.getElementById("modalStats").style.display = "grid";
    document.getElementById("btnStartDaily").textContent = "새 하루 영업 시작";
    document.getElementById("btnStartEndless").textContent = "무한 영업 모드로 계속";
    document.getElementById("modalBg").classList.remove("hidden");
  }

  _bindUI() {
    document.getElementById("btnBack").addEventListener("click", () => {
      window.location.href = "/#together";
    });
    document.getElementById("btnAudio").addEventListener("click", (e) => {
      const m = this.audio.toggleMute();
      e.currentTarget.textContent = m ? "🔇 음소거" : "🔊 사운드";
    });
    document.getElementById("btnHint").addEventListener("click", () => {
      document.getElementById("orderHint").classList.toggle("show");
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
      if (e.code === "KeyE") {
        if (this.heldCase) this._giveHeldToCustomer();
        else if (this.hoveredCase) this._pickCase(this.hoveredCase);
      }
      if ((e.code === "KeyR" || (e.code === "Escape" && !this.fpsLook)) && this.heldCase) {
        this._putBackCase();
      }
      if (e.code === "Digit1") this._warpTo("counter");
      if (e.code === "Digit2") this._warpTo("sf");
      if (e.code === "Digit3") this._warpTo("kr");
      if (e.code === "Digit4") this._warpTo("art");
    });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
    window.addEventListener("blur", () => { this.keys = {}; });

    // ── 온라인 상영관(theater.js)과 동일한 더블클릭 FPS 마우스 시점 조작 ──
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

    // FPS 시점 조작 중 좌클릭 = 조준한 블루레이 꺼내기/건네기, 우클릭 = 내려놓기
    cv.addEventListener("mousedown", (e) => {
      if (!this.fpsLook) return;
      if (e.button === 0) {
        this._handleClick(window.innerWidth / 2, window.innerHeight / 2);
      } else if (e.button === 2 && this.heldCase) {
        this._putBackCase();
      }
    });
    cv.addEventListener("contextmenu", (e) => { if (this.fpsLook) e.preventDefault(); });

    // 일반 모드 드래그 시점 회전 & 클릭 (PC / 모바일 공통)
    cv.addEventListener("pointerdown", (e) => {
      if (this.fpsLook) return;
      this.dragging = true;
      this.dragMoved = false;
      this.lastPtr.x = e.clientX;
      this.lastPtr.y = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      if (this.fpsLook) return;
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
      if (!this.isMobile) this._updateHover(e.clientX, e.clientY);
    });

    window.addEventListener("pointerup", (e) => {
      if (this.fpsLook || !this.dragging) return;
      this.dragging = false;
      if (!this.dragMoved && e.target === cv) {
        this._handleClick(e.clientX, e.clientY);
      }
    });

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
      tip.innerHTML = `${foundCase.film.ko}<span>${foundCase.film.dir} · ${foundCase.film.year}</span>`;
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
    // 키보드 WASD / 방향키 이동 (YXZ 오일러: Forward = (-sin(yaw), -cos(yaw)), Right = (cos(yaw), -sin(yaw)))
    let fwd = 0, str = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) fwd += 1;
    if (this.keys.KeyS || this.keys.ArrowDown) fwd -= 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) str -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) str += 1;

    if (fwd !== 0 || str !== 0) {
      this.camTargetPos = null;
      const spd = (this.keys.ShiftLeft || this.keys.ShiftRight ? 5.2 : 3.8) * dt;
      const len = Math.hypot(fwd, str) || 1;
      const nf = fwd / len, ns = str / len;
      const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
      this.camPos.x += (-sinY * nf + cosY * ns) * spd;
      this.camPos.z += (-cosY * nf - sinY * ns) * spd;
      // 매장 벽 충돌 제한
      this.camPos.x = Math.max(-3.8, Math.min(3.8, this.camPos.x));
      this.camPos.z = Math.max(-4.1, Math.min(4.4, this.camPos.z));
    }

    // 워프 스무스 보간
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

    // FPS 시점 조작 모드에서는 매 프레임 화면 중앙 크로스헤어 조준 대상을 갱신
    if (this.fpsLook) {
      this._updateHover(window.innerWidth / 2, window.innerHeight / 2);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this._clock.getDelta());

    this._updateMovement(dt);
    this._updateCustomer(dt);

    // 출입문 부드러운 여닫힘
    this.doorAngle += (this.doorTarget - this.doorAngle) * Math.min(1, dt * 6.0);
    if (this.doorPivot) this.doorPivot.rotation.y = this.doorAngle;

    // 진열대 블루레이 호버 & 꺼냄 애니메이션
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

new BlurayShop3D();
