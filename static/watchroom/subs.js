// subs.js — 자막 파일 읽기 (SRT · VTT · SMI · ASS/SSA) 와 재생 시각에 맞는 줄 찾기
//
// 결과는 항상 [[시작초, 끝초, 글], …] 입니다. 서버에 올려 방 사람들과 나눌 때도 이 모양 그대로 씁니다.
// 글 안의 줄바꿈은 \n, 기울임/굵게/밑줄은 {i}…{/i} {b}…{/b} {u}…{/u} 로만 남깁니다.
// (화면에 그릴 때 cueHtml() 이 모든 글자를 이스케이프한 뒤 이 표시만 되살립니다 → 자막으로 코드가 실행될 수 없습니다.)

/* ── 글자 깨짐 방지: 인코딩 알아맞히기 ──
   한국 자막은 UTF-8 이 아니라 CP949(EUC-KR) 인 경우가 아주 많습니다. */
export function decodeBytes(buf, forced) {
  const u8 = new Uint8Array(buf);
  const dec = (enc, fatal) => new TextDecoder(enc, { fatal: !!fatal }).decode(u8);

  if (forced && forced !== "auto") {
    try { return { text: dec(forced), enc: forced }; } catch (e) { /* 아래 자동으로 */ }
  }
  if (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return { text: dec("utf-8").replace(/^\uFEFF/, ""), enc: "utf-8" };
  if (u8[0] === 0xFF && u8[1] === 0xFE) return { text: dec("utf-16le"), enc: "utf-16le" };
  if (u8[0] === 0xFE && u8[1] === 0xFF) return { text: dec("utf-16be"), enc: "utf-16be" };
  try { return { text: dec("utf-8", true), enc: "utf-8" }; } catch (e) { /* UTF-8 이 아님 */ }
  for (const enc of ["euc-kr", "shift_jis", "gb18030", "big5"]) {
    try {
      const t = dec(enc);
      if (!t.includes("\uFFFD")) return { text: t, enc };
    } catch (e) { /* 이 브라우저가 모르는 이름 */ }
  }
  return { text: dec("utf-8"), enc: "utf-8" };
}

const ENT = { nbsp: " ", lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
function unent(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g) => {
    if (g[0] === "#") {
      const n = g[1].toLowerCase() === "x" ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    const v = ENT[g.toLowerCase()];
    return v === undefined ? m : v;
  });
}

/* HTML 비슷한 태그를 걷어내고 허용하는 표시({i} {b} {u})만 남깁니다. */
function cleanMarkup(s) {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<(\/?)(i|b|u)\b[^>]*>/gi, (m, c, t) => "{" + c + t.toLowerCase() + "}")
    .replace(/<[^>]*>/g, "")
    .replace(/\{\\[^}]*\}/g, "")           // {\an8} 같은 위치 지정
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function finishCues(cues) { return finish(cues); }

function finish(cues) {
  const out = [];
  for (const c of cues) {
    if (!(c[0] >= 0) || !(c[1] > c[0] - 1e-6)) continue;
    const text = String(c[2]).trim();
    if (!text) continue;
    out.push([Math.round(c[0] * 1000) / 1000, Math.round(Math.max(c[1], c[0] + 0.3) * 1000) / 1000, text]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out;
}

/* ── SRT · VTT ── */
const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const sec = (h, m, s, ms) => (+h || 0) * 3600 + (+m) * 60 + (+s) + (+String(ms).padEnd(3, "0")) / 1000;

function parseSrtVtt(text) {
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  const cues = [];
  for (const blk of blocks) {
    if (/^\s*(NOTE|STYLE|REGION)\b/.test(blk)) continue;
    const lines = blk.split("\n");
    let i = lines.findIndex((l) => TIME.test(l));
    if (i < 0) continue;
    const m = lines[i].match(TIME);
    const body = lines.slice(i + 1).join("\n");
    cues.push([sec(m[1], m[2], m[3], m[4]), sec(m[5], m[6], m[7], m[8]), cleanMarkup(unent(body.replace(/<\d+:\d+(?::\d+)?[.,]\d+>/g, "")))]);
  }
  return finish(cues);
}

/* ── SMI (SAMI) — 한국에서 가장 흔한 자막 ── */
function parseSmi(text) {
  const src = text.replace(/\r\n?/g, "\n");
  // <SYNC Start=1234> 마다 잘라 냅니다. 대소문자·따옴표 유무가 제각각입니다.
  const re = /<sync\s+start\s*=\s*["']?(\d+)["']?[^>]*>/gi;
  const marks = [];
  let m;
  while ((m = re.exec(src))) marks.push({ at: +m[1], from: re.lastIndex, tag: m.index });
  if (!marks.length) return [];

  const rows = marks.map((mk, i) => {
    const raw = src.slice(mk.from, i + 1 < marks.length ? marks[i + 1].tag : src.length)
      .replace(/<\/(body|sami)>[\s\S]*$/i, "");
    const cls = (raw.match(/<p\b[^>]*\bclass\s*=\s*["']?([\w-]+)/i) || [])[1] || "";
    return { at: +mk.at, cls, raw };
  });

  // 언어가 여럿이면(KRCC, ENCC …) 한국어 쪽을 먼저 고릅니다.
  const classes = [...new Set(rows.map((r) => r.cls).filter(Boolean))];
  let want = classes[0] || "";
  const kr = classes.find((c) => /^(kr|ko|kor)/i.test(c));
  if (kr) want = kr;

  const cues = [];
  let open = null;
  for (const r of rows) {
    if (want && r.cls && r.cls !== want) continue;
    const t = cleanMarkup(unent(r.raw.replace(/<p\b[^>]*>/gi, "").replace(/\n/g, " ").replace(/<br\s*\/?>/gi, "\n")));
    if (open) { open[1] = r.at / 1000; cues.push(open); open = null; }
    if (t && !/^[\s ]*$/.test(t)) open = [r.at / 1000, r.at / 1000 + 5, t];
  }
  if (open) cues.push(open);
  return finish(cues);
}

/* ── ASS / SSA ── */
function assTime(s) {
  const m = s.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})[.:](\d{1,3})$/);
  if (!m) return NaN;
  return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / (m[4].length === 3 ? 1000 : 100);
}

/* ASS 대사 한 줄의 글(Text 칸)을 화면에 낼 글로. mkv 안 ASS 자막도 같은 함수를 씁니다. */
export function assCleanText(t) {
  if (/\{[^}]*\\p[1-9]/.test(t)) return "";                // 그림 그리기 명령은 건너뜁니다
  t = t.replace(/\{[^}]*\}/g, (blk) => {
    let o = "";
    if (/\\i1/.test(blk)) o += "{i}";
    if (/\\i0/.test(blk)) o += "{/i}";
    return o;
  }).replace(/\\N/g, "\n").replace(/\\n/g, "\n").replace(/\\h/g, " ");
  return cleanMarkup(t);
}

/* SRT · VTT 한 칸의 글을 화면에 낼 글로 (mkv 안 SRT/WebVTT 도 같은 함수를 씁니다) */
export function cleanSubText(raw) {
  return cleanMarkup(unent(String(raw).replace(/<\d+:\d+(?::\d+)?[.,]\d+>/g, "")));
}

function parseAss(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let inEvents = false, fmt = null;
  const cues = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (/^\[.*\]$/.test(line)) { inEvents = /^\[events\]$/i.test(line); continue; }
    if (!inEvents) continue;
    if (/^format\s*:/i.test(line)) {
      fmt = line.slice(line.indexOf(":") + 1).split(",").map((s) => s.trim().toLowerCase());
      continue;
    }
    if (!/^dialogue\s*:/i.test(line)) continue;
    const f = fmt || ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
    const parts = line.slice(line.indexOf(":") + 1).trim();
    const n = f.length;
    const vals = [];
    let rest = parts;
    for (let i = 0; i < n - 1; i++) {
      const k = rest.indexOf(",");
      if (k < 0) break;
      vals.push(rest.slice(0, k));
      rest = rest.slice(k + 1);
    }
    vals.push(rest);
    const get = (name) => vals[f.indexOf(name)];
    const s = assTime(get("start") || ""), e = assTime(get("end") || "");
    if (!(s >= 0) || !(e >= 0)) continue;
    const t = assCleanText(get("text") || "");
    if (t) cues.push([s, e, t]);
  }
  return finish(cues);
}

/* 파일 이름과 내용을 보고 알맞은 읽기 방식을 고릅니다. */
export function parseSubtitle(text, filename) {
  const ext = String(filename || "").toLowerCase().split(".").pop();
  const head = text.slice(0, 2000);
  let cues = [];
  if (ext === "smi" || ext === "sami" || /<sami/i.test(head)) cues = parseSmi(text);
  else if (ext === "ass" || ext === "ssa" || /\[script info\]/i.test(head) || /\[events\]/i.test(text.slice(0, 20000))) cues = parseAss(text);
  else cues = parseSrtVtt(text);
  if (!cues.length) {                         // 확장자가 거짓말일 때를 위한 마지막 시도
    cues = parseSrtVtt(text);
    if (!cues.length) cues = parseSmi(text);
    if (!cues.length) cues = parseAss(text);
  }
  return cues;
}

export const SUB_EXTS = ["srt", "vtt", "smi", "sami", "ass", "ssa"];

/* 재생 시각 t 에 보여 줄 줄들을 빨리 찾습니다 (이분 탐색). */
export class SubTrack {
  constructor(cues) {
    this.cues = cues;
    this.maxDur = cues.reduce((a, c) => Math.max(a, c[1] - c[0]), 0);
  }
  at(t) {
    const c = this.cues;
    let lo = 0, hi = c.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid][0] <= t) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let i = lo - 1; i >= 0 && c[i][0] > t - this.maxDur - 0.01; i--) {
      if (c[i][1] > t) out.unshift(c[i][2]);
      if (out.length >= 4) break;
    }
    return out;
  }
}

/* 자막 한 줄을 안전한 HTML 로. 모든 글자를 이스케이프한 뒤 허용한 표시만 되살립니다. */
export function cueHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\{(\/?)(i|b|u)\}/g, "<$1$2>")
    .replace(/\n/g, "<br>");
}
