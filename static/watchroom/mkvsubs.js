// mkvsubs.js — mkv 안에 들어 있는 글자 자막(SRT · ASS/SSA · WebVTT 트랙)을 꺼냅니다.
//
// 왜 필요한가 — 브라우저는 mkv 영상은 틀어도 mkv 안의 자막 트랙은 보여 주지 않습니다.
// 그래서 파일을 앞에서부터 읽으며 "자막 트랙의 블록" 만 골라 [[시작초, 끝초, 글], …] 로 바꿉니다. (subs.js 와 같은 모양)
//
// 파일은 서버에 올라가지 않습니다. File.slice 로 8MB 씩 읽고 영상 조각은 건너뜁니다.
//   · 몇 GB 짜리 파일도 메모리에는 8MB 창 하나와 자막 글자만 올라갑니다.
//   · 그림 자막(PGS · VobSub · DVB)은 글자가 아니라 사진이라 읽을 수 없어요. 목록에는 보이되 선택할 수 없게 표시합니다.
//
// 사용
//   const r = await scanMkv(file, { onProgress(0~1), signal });
//   r.tracks → [{ number, codec, lang, name, isDefault, forced, supported, cues }]

import { assCleanText, cleanSubText, finishCues } from "/watchroom/subs.js";

const ID = {
  EBML: 0x1A45DFA3, SEGMENT: 0x18538067, INFO: 0x1549A966, TIMECODE_SCALE: 0x2AD7B1,
  TRACKS: 0x1654AE6B, TRACK_ENTRY: 0xAE, TRACK_NUMBER: 0xD7, TRACK_TYPE: 0x83, CODEC_ID: 0x86,
  LANGUAGE: 0x22B59C, LANGUAGE_BCP47: 0x22B59D, NAME: 0x536E, FLAG_DEFAULT: 0x88, FLAG_FORCED: 0x55AA,
  CLUSTER: 0x1F43B675, CLUSTER_TIMECODE: 0xE7, SIMPLE_BLOCK: 0xA3, BLOCK_GROUP: 0xA0, BLOCK: 0xA1, BLOCK_DURATION: 0x9B,
};

// 안으로 들어가서 자식을 계속 읽는 상자들. 나머지는 통째로 건너뜁니다.
const ENTER = new Set([ID.SEGMENT, ID.INFO, ID.TRACKS, ID.TRACK_ENTRY, ID.CLUSTER, ID.BLOCK_GROUP]);

const TEXT_CODECS = {
  "S_TEXT/UTF8": "srt", "S_TEXT/ASCII": "srt",
  "S_TEXT/ASS": "ass", "S_TEXT/SSA": "ass", "S_ASS": "ass", "S_SSA": "ass",
  "S_TEXT/WEBVTT": "vtt",
};

const CHUNK = 8 * 1024 * 1024;
const MAX_CUES_PER_TRACK = 30000;           // 서버(watch.py SUB_MAX_CUES) 와 같은 한도

/* 파일을 큰 창으로 읽어 두고, 창 안에서는 바로, 창 밖으로 나가면 새 창을 읽습니다. */
class Win {
  constructor(file) { this.file = file; this.start = 0; this.buf = new Uint8Array(0); }
  has(pos, n) {
    n = Math.min(n, this.file.size - pos);                 // 파일 끝 너머는 읽을 수 없으니 거기까지만 요구
    return pos >= this.start && pos + n <= this.start + this.buf.length;
  }
  async load(pos, n) {
    const len = Math.min(Math.max(n, CHUNK), this.file.size - pos);
    if (len <= 0) { this.start = pos; this.buf = new Uint8Array(0); return; }
    this.buf = new Uint8Array(await this.file.slice(pos, pos + len).arrayBuffer());
    this.start = pos;
  }
}

/* EBML 번호: 첫 바이트의 앞쪽 0 의 개수가 길이를 알려 줍니다. keepMarker=true 면 ID, false 면 크기(값) */
function vint(buf, i, keepMarker) {
  const b0 = buf[i];
  if (b0 === undefined || b0 === 0) return null;
  let len = 1, mask = 0x80;
  while (!(b0 & mask)) { len++; mask >>= 1; }
  if (len > 8 || i + len > buf.length) return null;
  let val = keepMarker ? b0 : b0 & (mask - 1);
  let allOnes = (b0 & (mask - 1)) === mask - 1;
  for (let k = 1; k < len; k++) {
    const b = buf[i + k];
    val = val * 256 + b;
    if (b !== 0xFF) allOnes = false;
  }
  return { val, len, unknown: !keepMarker && allOnes };
}

function readUInt(buf, i, n) { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + buf[i + k]; return v; }

function readStr(buf, i, n) {
  let end = i + n;
  while (end > i && buf[end - 1] === 0) end--;      // 끝의 0 은 문자열 끝 표시
  return new TextDecoder("utf-8").decode(buf.subarray(i, end));
}

/* mkv 자막 블록의 글 → 줄로 */
function blockText(kind, bytes) {
  const raw = new TextDecoder("utf-8").decode(bytes).replace(/\r\n?/g, "\n");     // 일부 muxer 는 CRLF 로 넣습니다
  if (kind === "ass") {
    // "ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text" — 글은 여덟 번째 쉼표 뒤 전부
    let p = -1;
    for (let k = 0; k < 8; k++) { p = raw.indexOf(",", p + 1); if (p < 0) return ""; }
    return assCleanText(raw.slice(p + 1));
  }
  return cleanSubText(raw);                          // srt · vtt: 블록 하나가 자막 한 줄
}

export async function scanMkv(file, opts = {}) {
  const { onProgress, signal, listOnly } = opts;      // listOnly: 트랙 목록만 (첫 8MB 안쪽만 읽음, 큐는 비어 있음)
  const size = file.size;
  const win = new Win(file);
  const tracks = new Map();           // number → track
  let cur = null;                     // 지금 읽는 TrackEntry
  let scale = 1000000;                // 타임코드 한 칸이 몇 나노초인지 (기본 1ms)
  let clusterTc = 0;
  let lastCue = null;                 // 방금 읽은 Block 의 큐 — 뒤따르는 BlockDuration 을 받습니다
  let pendingDur = null;              // Block 보다 BlockDuration 이 먼저 오는 파일을 위해
  let pos = 0, lastReport = -1;
  let sawEbml = false, sawCluster = false;

  const finishTrack = () => { if (cur && cur.number > 0) tracks.set(cur.number, cur); cur = null; };

  while (pos < size) {
    if (signal && signal.aborted) throw new DOMException("취소됨", "AbortError");
    if (cur && pos >= cur.end) finishTrack();
    if (!win.has(pos, 16)) {
      await win.load(pos, 16);
      if (onProgress && pos - lastReport >= CHUNK / 2) { lastReport = pos; onProgress(Math.min(1, pos / size)); }
    }
    const rel = pos - win.start;
    const idv = vint(win.buf, rel, true);
    if (!idv) { if (!sawEbml) throw new Error("mkv 파일이 아니에요"); break; }
    const szv = vint(win.buf, rel + idv.len, false);
    if (!szv) break;
    const id = idv.val;
    const head = idv.len + szv.len;
    const dataPos = pos + head;
    if (!sawEbml) { if (id !== ID.EBML) throw new Error("mkv · webm 파일이 아니에요"); sawEbml = true; }

    if (id !== ID.BLOCK_DURATION && id !== ID.BLOCK) lastCue = null;

    if (id === ID.CLUSTER) {
      sawCluster = true;
      if (listOnly) break;
      // 글자 자막 트랙이 하나도 없으면 클러스터(영상 본문)를 읽을 이유가 없습니다. 트랙 목록만 알려 주고 끝냅니다.
      if (![...tracks.values()].some((t) => t.type === 17 && t.supported)) break;
    }

    if (ENTER.has(id)) {
      if (id === ID.TRACK_ENTRY) {
        finishTrack();
        cur = { number: 0, type: 0, codec: "", lang: "", name: "", isDefault: false, forced: false, supported: false, kind: "", cues: [],
                end: szv.unknown ? Infinity : dataPos + szv.val };
      }
      if (id === ID.CLUSTER || id === ID.BLOCK_GROUP) { lastCue = null; pendingDur = null; }
      pos = dataPos;                  // 안으로 들어갑니다(건너뛰지 않음). 크기를 모르는 상자도 이렇게 풀립니다.
      continue;
    }

    if (szv.unknown) break;           // 모르는 상자가 크기까지 모르면 더 못 읽습니다
    const n = szv.val;

    // ── 숫자·글자 값들 ──
    const small = n <= 4096;
    if (small && (id === ID.TIMECODE_SCALE || id === ID.CLUSTER_TIMECODE || id === ID.TRACK_NUMBER || id === ID.TRACK_TYPE ||
        id === ID.FLAG_DEFAULT || id === ID.FLAG_FORCED || id === ID.CODEC_ID || id === ID.LANGUAGE || id === ID.LANGUAGE_BCP47 || id === ID.NAME ||
        id === ID.BLOCK_DURATION)) {
      if (!win.has(dataPos, n)) await win.load(dataPos, n);
      const r = dataPos - win.start;
      if (id === ID.TIMECODE_SCALE) scale = readUInt(win.buf, r, n) || 1000000;
      else if (id === ID.CLUSTER_TIMECODE) clusterTc = readUInt(win.buf, r, n);
      else if (id === ID.BLOCK_DURATION) {
        const ticks = readUInt(win.buf, r, n);
        if (lastCue) { lastCue[1] = lastCue[0] + ticks * scale / 1e9; lastCue = null; }
        else pendingDur = ticks;
      } else if (cur) {
        if (id === ID.TRACK_NUMBER) cur.number = readUInt(win.buf, r, n);
        else if (id === ID.TRACK_TYPE) cur.type = readUInt(win.buf, r, n);
        else if (id === ID.FLAG_DEFAULT) cur.isDefault = readUInt(win.buf, r, n) === 1;
        else if (id === ID.FLAG_FORCED) cur.forced = readUInt(win.buf, r, n) === 1;
        else if (id === ID.CODEC_ID) {
          cur.codec = readStr(win.buf, r, n);
          cur.kind = TEXT_CODECS[cur.codec] || "";
          cur.supported = !!cur.kind;
        } else if (id === ID.LANGUAGE) { if (!cur.lang) cur.lang = readStr(win.buf, r, n); }
        else if (id === ID.LANGUAGE_BCP47) cur.lang = readStr(win.buf, r, n);
        else if (id === ID.NAME) cur.name = readStr(win.buf, r, n);
      }
      pos = dataPos + n;
      continue;
    }

    // ── 블록: 자막 트랙 것만 읽습니다 ──
    if (id === ID.SIMPLE_BLOCK || id === ID.BLOCK) {
      const need = Math.min(n, 12);
      if (!win.has(dataPos, need)) await win.load(dataPos, need);
      const r = dataPos - win.start;
      const tn = vint(win.buf, r, false);
      const t = tn && tracks.get(tn.val);
      if (t && t.supported && t.type === 17 && n > tn.len + 3) {
        if (!win.has(dataPos, n)) await win.load(dataPos, n);
        const r2 = dataPos - win.start;
        const hi = win.buf[r2 + tn.len], lo = win.buf[r2 + tn.len + 1];
        let rel16 = (hi << 8) | lo; if (rel16 & 0x8000) rel16 -= 0x10000;     // 부호 있는 16비트
        const flags = win.buf[r2 + tn.len + 2];
        if (!(flags & 0x06) && t.cues.length < MAX_CUES_PER_TRACK) {         // 묶음(lacing) 은 자막에서 쓰지 않음
          const text = blockText(t.kind, win.buf.subarray(r2 + tn.len + 3, r2 + n));
          const start = (clusterTc + rel16) * scale / 1e9;
          if (text) {
            const cue = [start, start + 5, text];                              // 길이를 모르면 5초 (BlockDuration 이 오면 덮어씀)
            t.cues.push(cue);
            if (id === ID.BLOCK && pendingDur !== null) { cue[1] = start + pendingDur * scale / 1e9; pendingDur = null; lastCue = null; }
            else lastCue = id === ID.BLOCK ? cue : null;
          }
        }
      }
      pos = dataPos + n;
      continue;
    }

    pos = dataPos + n;                // 그 밖의 상자(SeekHead, Cues, Attachments, Void …) 는 건너뜁니다
  }
  finishTrack();
  if (!sawEbml) throw new Error("mkv · webm 파일이 아니에요");
  if (onProgress) onProgress(1);

  const out = [];
  for (const t of tracks.values()) {
    if (t.type !== 17) continue;                       // 자막 트랙만
    out.push({
      number: t.number, codec: t.codec, lang: t.lang, name: t.name, isDefault: t.isDefault, forced: t.forced,
      supported: t.supported, kind: t.kind, cues: t.supported ? finishCues(t.cues) : [],
    });
  }
  return { tracks: out, sawCluster };
}

/* 트랙을 사람이 읽을 이름으로 */
const LANG_KO = { kor: "한국어", ko: "한국어", eng: "영어", en: "영어", jpn: "일본어", ja: "일본어", chi: "중국어", zho: "중국어", zh: "중국어",
  fre: "프랑스어", fra: "프랑스어", ger: "독일어", deu: "독일어", spa: "스페인어", ita: "이탈리아어", rus: "러시아어", und: "" };
export function trackName(t) {
  const lang = LANG_KO[String(t.lang || "").toLowerCase().split("-")[0]];
  const parts = [lang !== undefined ? lang : t.lang, t.name].filter(Boolean);
  return parts.length ? parts.join(" · ") : "자막 " + t.number;
}
export function trackLabel(t) {
  const fmt = t.supported ? t.kind.toUpperCase() : t.codec.replace(/^S_/, "") + " (그림 자막)";
  return trackName(t) + " — " + fmt + (t.supported && t.cues.length ? " · " + t.cues.length + "줄" : "") + (t.forced ? " · 강제" : "");
}
