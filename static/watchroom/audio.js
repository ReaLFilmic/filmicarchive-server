// audio.js — 온라인 시네마 멀티채널 음향 DSP 엔진 (HRTF 가상 서라운드 · 6밴드 EQ · 컨볼루션 리버브 · 43스피커 테스트)

export const AUDIO_PRESETS = {
  theater: {
    id: "theater",
    name: "THEATER",
    label: "Theater",
    tagline: "Main recommended profile — balanced, immersive cinema sound with clear dialogue and controlled sub-bass",
    enabled: true,
    mode: "virtual",
    virtualSurround: true,
    surroundIntensity: 0.85,
    earlyReflections: 0.65,
    dialogue: 0.65,
    bass: 0.6,
    treble: 0.5,
    ambience: true,
    ambient: 0.22,
    reverb: 0.16,
    dryMix: 0.84,
    subShelf80Hz: 2.0,
    highCut10k8: 15000,
    dialogueMatrix: { presence: 3.0, boxiness: -1.5, air: 1.5, highPass: 140, sideNotch: -1.5 },
    eq: { subBass: 2.0, bass: 1.0, lowMid: -0.8, presence: 2.6, highMid: 1.2, treble: -1.2 },
  },
  atmos: {
    id: "atmos",
    name: "DOLBY ATMOS 7.1",
    label: "Dolby Atmos 7.1",
    tagline: "Expansive physical room acoustics — 7.1 surround bed, ceiling height planes, wall reflection network & deep LFE shelf",
    enabled: true,
    mode: "virtual",
    virtualSurround: true,
    surroundIntensity: 1.15,
    earlyReflections: 0.75,
    dialogue: 0.75,
    bass: 0.85,
    treble: 0.6,
    ambience: true,
    ambient: 0.26,
    reverb: 0.18,
    dryMix: 0.82,
    subShelf80Hz: 3.5,
    highCut10k8: 16500,
    dialogueMatrix: { presence: 3.8, boxiness: -1.8, air: 2.2, highPass: 140, sideNotch: -1.8 },
    eq: { subBass: 3.2, bass: 1.8, lowMid: -1.0, presence: 3.0, highMid: 2.0, treble: -0.5 },
  },
  grand_cinema: {
    id: "grand_cinema",
    name: "GRAND CINEMA 900",
    label: "900-Seat Hall",
    tagline: "Massive 900-seat commercial cinema hall — 40m deep, 2.8s convolution reverb, 35ms slapback, +6 dB 80 Hz horn subs & 10.8 kHz air dispersion",
    enabled: true,
    mode: "virtual",
    virtualSurround: true,
    surroundIntensity: 1.15,
    earlyReflections: 0.85,
    dialogue: 0.85,
    bass: 1.0,
    treble: 0.45,
    ambience: false,
    ambient: 0.0,
    reverb: 0.35,
    dryMix: 0.65,
    subShelf80Hz: 6.0,
    highCut10k8: 10800,
    dialogueMatrix: { presence: 4.2, boxiness: -2.0, air: 2.0, highPass: 140, sideNotch: -2.0 },
    eq: { subBass: 6.0, bass: 2.0, lowMid: -1.2, presence: 3.2, highMid: 1.0, treble: -2.5 },
  },
  big_room: {
    id: "big_room",
    name: "BIG ROOM",
    label: "Big Room",
    tagline: "Wider soundstage, expanded spatial depth and controlled early reflections without muddy echo",
    enabled: true,
    mode: "virtual",
    virtualSurround: true,
    surroundIntensity: 1.2,
    earlyReflections: 0.8,
    dialogue: 0.6,
    bass: 0.7,
    treble: 0.55,
    ambience: true,
    ambient: 0.35,
    reverb: 0.25,
    dryMix: 0.75,
    subShelf80Hz: 2.5,
    highCut10k8: 15500,
    dialogueMatrix: { presence: 2.5, boxiness: -1.5, air: 1.4, highPass: 140, sideNotch: -1.2 },
    eq: { subBass: 2.5, bass: 1.5, lowMid: -1.2, presence: 2.2, highMid: 1.8, treble: 0.0 },
  },
  action: {
    id: "action",
    name: "CINEMA ACTION",
    label: "Cinema Action",
    tagline: "Maximum dynamic impact, deep controlled low-frequency energy and crisp foley effects",
    enabled: true,
    mode: "virtual",
    virtualSurround: true,
    surroundIntensity: 0.95,
    earlyReflections: 0.7,
    dialogue: 0.7,
    bass: 1.0,
    treble: 0.65,
    ambience: true,
    ambient: 0.2,
    reverb: 0.15,
    dryMix: 0.85,
    subShelf80Hz: 4.5,
    highCut10k8: 16000,
    dialogueMatrix: { presence: 4.5, boxiness: -2.0, air: 2.0, highPass: 140, sideNotch: -2.0 },
    eq: { subBass: 4.2, bass: 2.4, lowMid: -1.5, presence: 2.8, highMid: 2.2, treble: -0.6 },
  },
  dialogue: {
    id: "dialogue",
    name: "DIALOGUE",
    label: "Dialogue",
    tagline: "Speech-focused profile — clear dialogue articulation, low-mid resonance cut, minimal ambience",
    enabled: true,
    mode: "virtual",
    virtualSurround: true,
    surroundIntensity: 0.45,
    earlyReflections: 0.3,
    dialogue: 1.2,
    bass: 0.2,
    treble: 0.55,
    ambience: false,
    ambient: 0.08,
    reverb: 0.04,
    dryMix: 0.96,
    subShelf80Hz: -1.5,
    highCut10k8: 16000,
    dialogueMatrix: { presence: 5.5, boxiness: -2.5, air: 2.2, highPass: 160, sideNotch: -2.5 },
    eq: { subBass: -1.5, bass: -1.0, lowMid: -2.5, presence: 4.8, highMid: 1.5, treble: -0.8 },
  },
  original: {
    id: "original",
    name: "ORIGINAL",
    label: "Original",
    tagline: "Pure stereo bypass — plays the original soundtrack without spatialization, EQ, or room processing",
    enabled: false,
    mode: "stereo",
    virtualSurround: false,
    surroundIntensity: 0.0,
    earlyReflections: 0.0,
    dialogue: 0.0,
    bass: 0.0,
    treble: 0.5,
    ambience: false,
    ambient: 0.0,
    reverb: 0.0,
    dryMix: 1.0,
    subShelf80Hz: 0.0,
    highCut10k8: 20000,
    dialogueMatrix: { presence: 0.0, boxiness: 0.0, air: 0.0, highPass: 20, sideNotch: 0.0 },
    eq: { subBass: 0.0, bass: 0.0, lowMid: 0.0, presence: 0.0, highMid: 0.0, treble: 0.0 },
  },
};

export const DEFAULT_AUDIO = {
  enabled: true,
  preset: "theater",
  master: 0.85,
  movie: 1.0,
  muted: false,
  mode: "virtual",
  virtualSurround: true,
  surroundIntensity: 0.85,
  earlyReflections: 0.65,
  dialogue: 0.65,
  bass: 0.6,
  treble: 0.5,
  reverb: 0.16,
  ambience: true,
  ambient: 0.22,
  cheeringVolume: 1.0,
  eq: { subBass: 2.0, bass: 1.0, lowMid: -0.8, presence: 2.6, highMid: 1.2, treble: -1.2 },
};

/* ── 1,200석 상영관 43채널 가상 스피커 배치 ── */
function buildAuditoriumSpeakers() {
  const list = [];
  const W = 39.2;
  const xHalf = W / 2 - 0.35;

  list.push({ id: "FL", ch: "L", label: "Front Left", group: "front", pos: [-11.5, 11.2, -24.4] });
  list.push({ id: "FC", ch: "C", label: "Front Center", group: "front", pos: [0.0, 11.2, -24.4] });
  list.push({ id: "FR", ch: "R", label: "Front Right", group: "front", pos: [11.5, 11.2, -24.4] });

  [-9.6, -3.2, 3.2, 9.6].forEach((sx, i) => {
    list.push({ id: `SUB${i + 1}`, ch: "LFE", label: `Subwoofer ${i + 1}`, group: "sub", pos: [sx, 0.8, -23.0] });
  });

  const sideCount = 8;
  for (let i = 0; i < sideCount; i++) {
    const t = i / (sideCount - 1);
    const z = -11.5 + t * 37.5;
    const y = Math.max(4.8, (t * 29) * 0.36 + 5.0);
    list.push({ id: `SL${i + 1}`, ch: "SL", label: `Left Surround ${i + 1}`, group: "side", pos: [-xHalf, y, z] });
    list.push({ id: `SR${i + 1}`, ch: "SR", label: `Right Surround ${i + 1}`, group: "side", pos: [xHalf, y, z] });
  }

  const rearHalf = 4;
  for (let i = 0; i < rearHalf; i++) {
    const x = 3.2 + (i / (rearHalf - 1)) * (xHalf - 4.4);
    list.push({ id: `RL${i + 1}`, ch: "RL", label: `Rear Left ${i + 1}`, group: "rear", pos: [-x, 15.2, 28.4] });
    list.push({ id: `RR${i + 1}`, ch: "RR", label: `Rear Right ${i + 1}`, group: "rear", pos: [x, 15.2, 28.4] });
  }

  const overCount = 6;
  for (let i = 0; i < overCount; i++) {
    const t = i / (overCount - 1);
    const z = -9.0 + t * 32.0;
    list.push({ id: `TL${i + 1}`, ch: "TL", label: `Overhead Left ${i + 1}`, group: "overhead", pos: [-9.2, 26.1, z] });
    list.push({ id: `TR${i + 1}`, ch: "TR", label: `Overhead Right ${i + 1}`, group: "overhead", pos: [9.2, 26.1, z] });
  }
  return list;
}

export const AUDITORIUM_SPEAKERS = buildAuditoriumSpeakers();

export function getOrderedSpeakers(speakers = AUDITORIUM_SPEAKERS) {
  const fl = speakers.find((s) => s.id === "FL");
  const fc = speakers.find((s) => s.id === "FC");
  const fr = speakers.find((s) => s.id === "FR");
  const sl = speakers.filter((s) => s.ch === "SL").sort((a, b) => a.pos[2] - b.pos[2]);
  const rl = speakers.filter((s) => s.ch === "RL").sort((a, b) => a.pos[0] - b.pos[0]);
  const rr = speakers.filter((s) => s.ch === "RR").sort((a, b) => a.pos[0] - b.pos[0]);
  const sr = speakers.filter((s) => s.ch === "SR").sort((a, b) => b.pos[2] - a.pos[2]);
  const tl = speakers.filter((s) => s.ch === "TL").sort((a, b) => a.pos[2] - b.pos[2]);
  const tr = speakers.filter((s) => s.ch === "TR").sort((a, b) => a.pos[2] - b.pos[2]);
  const subs = speakers.filter((s) => s.ch === "LFE").sort((a, b) => a.pos[0] - b.pos[0]);
  return [fl, fc, fr, ...sl, ...rl, ...rr, ...sr, ...tl, ...tr, ...subs].filter(Boolean);
}

function createNoiseBuffer(ctx, seconds = 2.0, mode = "pink") {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (mode === "brown") {
        last = (last + 0.025 * w) / 1.025;
        out[i] = last * 3.2;
      } else if (mode === "pink") {
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        out[i] = w;
      }
    }
  }
  return buf;
}

function generateGrandCinemaImpulse(ctx, seconds = 2.8, preDelayMs = 35) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  const preDelaySamples = Math.floor((preDelayMs / 1000) * sr);
  const earlyTaps = [
    { ms: 11, l: 0.42, r: 0.18 },
    { ms: 17, l: 0.19, r: 0.44 },
    { ms: 24, l: 0.30, r: 0.26 },
    { ms: 35, l: 0.34, r: 0.31 },
    { ms: 47, l: 0.22, r: 0.25 },
    { ms: 63, l: 0.17, r: 0.16 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (const tap of earlyTaps) {
      const idx = Math.floor((tap.ms / 1000) * sr);
      if (idx < len) data[idx] += (ch === 0 ? tap.l : tap.r) * (Math.random() > 0.5 ? 1 : -1);
    }
    for (let i = preDelaySamples; i < len; i++) {
      const t = (i - preDelaySamples) / sr;
      const env = Math.exp(-6.9 * (t / seconds)) * (1 - Math.exp(-t * 42));
      const white = Math.random() * 2 - 1;
      const damp = Math.min(0.92, 0.25 + (t / seconds) * 0.62);
      lp = lp * damp + white * (1 - damp);
      data[i] += lp * env * 0.26;
    }
  }
  return buf;
}

const CHANNEL_ANCHORS = {
  L:   [-11.5, 11.2, -24.0],
  C:   [0.0,   11.2, -24.0],
  R:   [11.5,  11.2, -24.0],
  SL:  [-19.0, 9.5,   4.0],
  SR:  [19.0,  9.5,   4.0],
  RL:  [-11.0, 15.0,  28.0],
  RR:  [11.0,  15.0,  28.0],
  TL:  [-9.0,  26.0,  4.0],
  TR:  [9.0,   26.0,  4.0],
  LFE: [0.0,   0.8,  -22.5],
};

export class CinemaAudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.outputChannels = 2;
    this.cfg = { ...DEFAULT_AUDIO, eq: { ...DEFAULT_AUDIO.eq } };
    this.playing = false;
    this.inLounge = false;
    this.listenerPos = [0, 10.44 + 1.62, 26.6];

    this.mediaSources = new WeakMap();
    this.streamSource = null;
    this.activeMediaEl = null;
    this.routedElements = new WeakSet();

    this.fxNodes = new Set();
    this.unfoldAbort = false;
    this.roomToneNode = null;
    this.roomToneGain = null;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    this.ctx = ctx;
    this.outputChannels = ctx.destination.maxChannelCount || 2;

    this.inputBus = ctx.createGain();
    this.movieGain = ctx.createGain();
    this.masterGain = ctx.createGain();
    this.fxGain = ctx.createGain();

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.5;
    this.limiter.knee.value = 10;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.16;

    this.bypassGain = ctx.createGain();
    this.bypassGain.gain.value = 0;
    this.dspEnableGain = ctx.createGain();
    this.dspEnableGain.gain.value = 1;

    this.eqSub = ctx.createBiquadFilter();      this.eqSub.type = "lowshelf";   this.eqSub.frequency.value = 50;
    this.eqBass = ctx.createBiquadFilter();     this.eqBass.type = "peaking";   this.eqBass.frequency.value = 130; this.eqBass.Q.value = 0.9;
    this.eqLowMid = ctx.createBiquadFilter();   this.eqLowMid.type = "peaking"; this.eqLowMid.frequency.value = 420; this.eqLowMid.Q.value = 1.1;
    this.eqPresence = ctx.createBiquadFilter(); this.eqPresence.type = "peaking"; this.eqPresence.frequency.value = 2500; this.eqPresence.Q.value = 1.0;
    this.eqHighMid = ctx.createBiquadFilter();  this.eqHighMid.type = "peaking"; this.eqHighMid.frequency.value = 5000; this.eqHighMid.Q.value = 1.1;
    this.eqTreble = ctx.createBiquadFilter();   this.eqTreble.type = "highshelf"; this.eqTreble.frequency.value = 9500;

    this.dlgDeBox = ctx.createBiquadFilter(); this.dlgDeBox.type = "peaking"; this.dlgDeBox.frequency.value = 380; this.dlgDeBox.Q.value = 1.4;
    this.dlgFormant = ctx.createBiquadFilter(); this.dlgFormant.type = "peaking"; this.dlgFormant.frequency.value = 2400; this.dlgFormant.Q.value = 1.2;
    this.dlgAir = ctx.createBiquadFilter(); this.dlgAir.type = "peaking"; this.dlgAir.frequency.value = 4500; this.dlgAir.Q.value = 1.3;
    this.subCrossover = ctx.createBiquadFilter(); this.subCrossover.type = "lowshelf"; this.subCrossover.frequency.value = 80;
    this.airRollOff = ctx.createBiquadFilter(); this.airRollOff.type = "lowpass"; this.airRollOff.frequency.value = 16000; this.airRollOff.Q.value = 0.7;

    this.splitter = ctx.createChannelSplitter(2);
    this.dspOutBus = ctx.createGain();
    this.dryDirectGain = ctx.createGain();
    this.dryDirectGain.gain.value = 0.72;

    this.panners = {};
    this.chGains = {};
    for (const [ch, pos] of Object.entries(CHANNEL_ANCHORS)) {
      const g = ctx.createGain();
      g.gain.value = 0;
      let p;
      try {
        p = new PannerNode(ctx, {
          panningModel: "HRTF",
          distanceModel: "inverse",
          refDistance: 12,
          maxDistance: 85,
          rolloffFactor: 0.45,
          positionX: pos[0],
          positionY: pos[1],
          positionZ: pos[2],
        });
      } catch (e) {
        p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pos[0] / 19));
      }
      g.connect(p).connect(this.dspOutBus);
      this.chGains[ch] = g;
      this.panners[ch] = p;
    }

    const makeSurrBranch = (delaySec, hpHz, lpHz) => {
      const d = ctx.createDelay(0.15);
      d.delayTime.value = delaySec;
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = hpHz;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = lpHz;
      d.connect(hp).connect(lp);
      return { in: d, out: lp };
    };
    const bSL = makeSurrBranch(0.017, 150, 8800);
    const bSR = makeSurrBranch(0.021, 150, 8800);
    const bRL = makeSurrBranch(0.031, 160, 7200);
    const bRR = makeSurrBranch(0.036, 160, 7200);
    const bTL = makeSurrBranch(0.025, 220, 9500);
    const bTR = makeSurrBranch(0.029, 220, 9500);
    const lfeLP = ctx.createBiquadFilter(); lfeLP.type = "lowpass"; lfeLP.frequency.value = 95;

    this.reflGain = ctx.createGain();
    this.reflGain.gain.value = 0.25;
    const reflTaps = [
      { t: 0.014, pan: -0.78, g: 0.48 },
      { t: 0.019, pan: 0.78, g: 0.48 },
      { t: 0.028, pan: -0.45, g: 0.36 },
      { t: 0.033, pan: 0.45, g: 0.36 },
    ];
    this.reflIn = ctx.createGain();
    const reflLP = ctx.createBiquadFilter(); reflLP.type = "lowpass"; reflLP.frequency.value = 5400;
    this.reflIn.connect(reflLP);
    reflTaps.forEach((tp) => {
      const d = ctx.createDelay(0.1); d.delayTime.value = tp.t;
      const g = ctx.createGain(); g.gain.value = tp.g;
      const sp = ctx.createStereoPanner(); sp.pan.value = tp.pan;
      reflLP.connect(d).connect(g).connect(sp).connect(this.reflGain);
    });
    this.reflGain.connect(this.dspOutBus);

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = generateGrandCinemaImpulse(ctx, 2.8, 35);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.16;
    const revHP = ctx.createBiquadFilter(); revHP.type = "highpass"; revHP.frequency.value = 140;
    this.reverbSend.connect(revHP).connect(this.convolver).connect(this.dspOutBus);

    this.inputBus.connect(this.movieGain);
    this.movieGain.connect(this.bypassGain).connect(this.limiter);

    this.movieGain
      .connect(this.dspEnableGain)
      .connect(this.eqSub)
      .connect(this.eqBass)
      .connect(this.eqLowMid)
      .connect(this.eqPresence)
      .connect(this.eqHighMid)
      .connect(this.eqTreble)
      .connect(this.dlgDeBox)
      .connect(this.dlgFormant)
      .connect(this.dlgAir)
      .connect(this.subCrossover)
      .connect(this.airRollOff);

    this.airRollOff.connect(this.dryDirectGain).connect(this.dspOutBus);
    this.airRollOff.connect(this.reflIn);
    this.airRollOff.connect(this.reverbSend);
    this.airRollOff.connect(this.splitter);

    this.splitter.connect(this.chGains.L, 0);
    this.splitter.connect(this.chGains.R, 1);
    this.splitter.connect(this.chGains.C, 0);
    this.splitter.connect(this.chGains.C, 1);

    this.splitter.connect(bSL.in, 0); bSL.out.connect(this.chGains.SL);
    this.splitter.connect(bSR.in, 1); bSR.out.connect(this.chGains.SR);
    this.splitter.connect(bRL.in, 0); bRL.out.connect(this.chGains.RL);
    this.splitter.connect(bRR.in, 1); bRR.out.connect(this.chGains.RR);
    this.splitter.connect(bTL.in, 0); bTL.out.connect(this.chGains.TL);
    this.splitter.connect(bTR.in, 1); bTR.out.connect(this.chGains.TR);
    this.splitter.connect(lfeLP, 0); this.splitter.connect(lfeLP, 1);
    lfeLP.connect(this.chGains.LFE);

    this.dspOutBus.connect(this.limiter);
    this.fxGain.connect(this.limiter);
    this.limiter.connect(this.masterGain).connect(ctx.destination);

    this._setupRoomTone();

    this.ready = true;
    this.setListener(this.listenerPos[0], this.listenerPos[1], this.listenerPos[2], 0, 0);
    this.apply(this.cfg, { playing: this.playing, inLounge: this.inLounge });
    return ctx;
  }

  _setupRoomTone() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 4.0, "brown");
    src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 320;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 38;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(hp).connect(lp).connect(g).connect(this.masterGain);
    src.start();
    this.roomToneNode = src;
    this.roomToneGain = g;
  }

  resume() {
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  attachVideo(videoEl) {
    if (!videoEl) return false;
    this.activeMediaEl = videoEl;
    const ctx = this.ensure();
    if (!ctx) return false;
    if (this.routedElements.has(videoEl)) return true;
    try {
      const node = ctx.createMediaElementSource(videoEl);
      node.connect(this.inputBus);
      this.mediaSources.set(videoEl, node);
      this.routedElements.add(videoEl);
      videoEl.volume = 1.0;
      return true;
    } catch (e) {
      return false;
    }
  }

  isRouted(videoEl) {
    return !!(videoEl && this.routedElements.has(videoEl));
  }

  attachStream(stream, liveVideoEl) {
    if (!stream || !stream.getAudioTracks().length) return false;
    const ctx = this.ensure();
    if (!ctx) return false;
    try {
      if (this.streamSource) { try { this.streamSource.disconnect(); } catch (e) {} }
      const node = ctx.createMediaStreamSource(stream);
      node.connect(this.inputBus);
      this.streamSource = node;
      if (liveVideoEl) liveVideoEl.muted = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  detachStream() {
    if (this.streamSource) {
      try { this.streamSource.disconnect(); } catch (e) {}
      this.streamSource = null;
    }
  }

  setListener(x, y, z, yaw = 0, pitch = 0) {
    this.listenerPos = [x, y, z];
    if (!this.ctx || !this.ctx.listener) return;
    const L = this.ctx.listener;
    const t = this.ctx.currentTime;
    const fx = -Math.sin(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * Math.cos(pitch);
    try {
      if (L.positionX) {
        L.positionX.setTargetAtTime(x, t, 0.05);
        L.positionY.setTargetAtTime(y, t, 0.05);
        L.positionZ.setTargetAtTime(z, t, 0.05);
        L.forwardX.setTargetAtTime(fx, t, 0.05);
        L.forwardY.setTargetAtTime(fy, t, 0.05);
        L.forwardZ.setTargetAtTime(fz, t, 0.05);
        L.upX.setTargetAtTime(0, t, 0.05);
        L.upY.setTargetAtTime(1, t, 0.05);
        L.upZ.setTargetAtTime(0, t, 0.05);
      } else {
        L.setPosition(x, y, z);
        L.setOrientation(fx, fy, fz, 0, 1, 0);
      }
    } catch (e) {}
  }

  apply(nextCfg, opts = {}) {
    if (nextCfg) {
      this.cfg = {
        ...this.cfg,
        ...nextCfg,
        eq: { ...(this.cfg.eq || DEFAULT_AUDIO.eq), ...(nextCfg.eq || {}) },
      };
    }
    if (opts.playing !== undefined) this.playing = !!opts.playing;
    if (opts.inLounge !== undefined) this.inLounge = !!opts.inLounge;

    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const a = this.cfg;
    const preset = AUDIO_PRESETS[a.preset] || AUDIO_PRESETS.theater;

    try {
      const wantCh = a.mode === "discrete" && ctx.destination.maxChannelCount > 2
        ? Math.min(8, ctx.destination.maxChannelCount)
        : 2;
      if (ctx.destination.channelCount !== wantCh) ctx.destination.channelCount = wantCh;
    } catch (e) {}

    const masterVal = a.muted ? 0 : Math.max(0, Math.min(1, a.master ?? 0.85));
    const movieVal = this.inLounge ? 0 : Math.max(0, Math.min(1.5, a.movie ?? 1.0));
    this.masterGain.gain.setTargetAtTime(masterVal, t, 0.03);
    this.movieGain.gain.setTargetAtTime(movieVal, t, 0.04);

    const active = a.enabled !== false && a.preset !== "original";
    const spatialOn = active && a.virtualSurround !== false && a.mode !== "stereo";

    this.bypassGain.gain.setTargetAtTime(active ? 0 : 1, t, 0.04);
    this.dspEnableGain.gain.setTargetAtTime(active ? 1 : 0, t, 0.04);

    const eq = a.eq || DEFAULT_AUDIO.eq;
    this.eqSub.gain.setTargetAtTime(eq.subBass ?? 0, t, 0.04);
    this.eqBass.gain.setTargetAtTime(eq.bass ?? 0, t, 0.04);
    this.eqLowMid.gain.setTargetAtTime(eq.lowMid ?? 0, t, 0.04);
    this.eqPresence.gain.setTargetAtTime(eq.presence ?? 0, t, 0.04);
    this.eqHighMid.gain.setTargetAtTime(eq.highMid ?? 0, t, 0.04);
    this.eqTreble.gain.setTargetAtTime(eq.treble ?? 0, t, 0.04);

    const dlgAmt = a.dialogue ?? 0.65;
    this.dlgDeBox.gain.setTargetAtTime(-2.2 * dlgAmt, t, 0.05);
    this.dlgFormant.gain.setTargetAtTime(4.2 * dlgAmt, t, 0.05);
    this.dlgAir.gain.setTargetAtTime(2.0 * dlgAmt, t, 0.05);

    const bassAmt = a.bass ?? 0.6;
    const subBoost = (bassAmt - 0.35) * 6.5 + (a.preset === "grand_cinema" ? 2.0 : 0);
    this.subCrossover.gain.setTargetAtTime(Math.max(-4, Math.min(8, subBoost)), t, 0.05);

    const trebleAmt = a.treble ?? 0.5;
    const baseCut = a.preset === "grand_cinema" ? 10800 : 15500;
    const cutHz = Math.max(7000, Math.min(20000, baseCut + (trebleAmt - 0.5) * 7500));
    this.airRollOff.frequency.setTargetAtTime(cutHz, t, 0.05);

    const si = spatialOn ? Math.max(0, Math.min(1.5, a.surroundIntensity ?? 0.85)) : 0;
    this.dryDirectGain.gain.setTargetAtTime(spatialOn ? Math.max(0.32, 0.72 - si * 0.22) : 1.0, t, 0.05);

    const setCh = (ch, v) => this.chGains[ch].gain.setTargetAtTime(v, t, 0.05);
    setCh("L", spatialOn ? 0.42 : 0);
    setCh("R", spatialOn ? 0.42 : 0);
    setCh("C", spatialOn ? (0.28 + dlgAmt * 0.14) : 0);
    setCh("SL", si * 0.34);
    setCh("SR", si * 0.34);
    setCh("RL", si * 0.28);
    setCh("RR", si * 0.28);
    setCh("TL", si * (a.preset === "atmos" ? 0.26 : 0.17));
    setCh("TR", si * (a.preset === "atmos" ? 0.26 : 0.17));
    setCh("LFE", spatialOn ? Math.max(0, bassAmt * 0.38) : 0);

    const reflAmt = active ? Math.max(0, Math.min(1.5, a.earlyReflections ?? 0.65)) : 0;
    this.reflGain.gain.setTargetAtTime(reflAmt * 0.22, t, 0.05);

    const revAmt = active ? Math.max(0, Math.min(0.5, a.reverb ?? preset.reverb ?? 0.16)) : 0;
    this.reverbSend.gain.setTargetAtTime(revAmt * 0.75, t, 0.05);

    if (this.roomToneGain) {
      const toneOn = active && !!a.ambience && !this.inLounge;
      const baseAmb = Math.max(0, Math.min(0.5, a.ambient ?? 0.22));
      const targetTone = toneOn ? baseAmb * (this.playing ? 0.018 : 0.055) : 0;
      this.roomToneGain.gain.setTargetAtTime(targetTone, t, 0.25);
    }
  }

  _makeSpatialNode(pos) {
    const ctx = this.ensure();
    try {
      return new PannerNode(ctx, {
        panningModel: "HRTF",
        distanceModel: "inverse",
        refDistance: 10,
        maxDistance: 90,
        rolloffFactor: 0.5,
        positionX: pos[0],
        positionY: pos[1],
        positionZ: pos[2],
      });
    } catch (e) {
      const sp = ctx.createStereoPanner();
      sp.pan.value = Math.max(-1, Math.min(1, pos[0] / 19));
      return sp;
    }
  }

  _trackFx(node) {
    this.fxNodes.add(node);
    if (typeof node.onended !== "undefined") {
      const prev = node.onended;
      node.onended = () => {
        this.fxNodes.delete(node);
        try { node.disconnect(); } catch (e) {}
        if (prev) prev();
      };
    }
  }

  stopEffects() {
    this.unfoldAbort = true;
    for (const n of [...this.fxNodes]) {
      try { if (typeof n.stop === "function") n.stop(); } catch (e) {}
      try { n.disconnect(); } catch (e) {}
    }
    this.fxNodes.clear();
  }

  testSpeaker(sp) {
    const ctx = this.ensure();
    if (!ctx || !sp) return;
    this.resume();
    const t = ctx.currentTime;
    const pan = this._makeSpatialNode(sp.pos);
    const outG = ctx.createGain();
    pan.connect(outG).connect(this.fxGain);

    if (sp.group === "sub" || sp.ch === "LFE") {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(84, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.65);
      outG.gain.setValueAtTime(0.001, t);
      outG.gain.linearRampToValueAtTime(0.75, t + 0.04);
      outG.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      osc.connect(pan);
      osc.start(t);
      osc.stop(t + 0.75);
      this._trackFx(osc);
      return;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.7, "pink");
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = sp.group === "overhead" ? 2600 : (sp.group === "front" ? 1200 : 1650);
    bp.Q.value = 1.1;

    const chime = ctx.createOscillator();
    chime.type = "triangle";
    const baseHz = sp.group === "front" ? 523.25 : (sp.group === "overhead" ? 783.99 : (sp.group === "rear" ? 440 : 659.25));
    chime.frequency.setValueAtTime(baseHz, t);
    const chG = ctx.createGain();
    chG.gain.setValueAtTime(0.001, t);
    chG.gain.linearRampToValueAtTime(0.18, t + 0.02);
    chG.gain.exponentialRampToValueAtTime(0.001, t + 0.42);

    outG.gain.setValueAtTime(0.001, t);
    outG.gain.linearRampToValueAtTime(0.45, t + 0.03);
    outG.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

    noise.connect(bp).connect(pan);
    chime.connect(chG).connect(pan);
    outG.connect(this.reverbSend);

    noise.start(t); noise.stop(t + 0.68);
    chime.start(t); chime.stop(t + 0.46);
    this._trackFx(noise);
    this._trackFx(chime);
  }

  testEnsemble(speakers = AUDITORIUM_SPEAKERS) {
    const ctx = this.ensure();
    if (!ctx) return;
    this.resume();
    const t = ctx.currentTime;
    const chord = [
      { pos: [-11.5, 11.2, -24.0], hz: 130.81, type: "sawtooth", g: 0.16 },
      { pos: [0.0, 11.2, -24.0],   hz: 196.00, type: "triangle", g: 0.18 },
      { pos: [11.5, 11.2, -24.0],  hz: 261.63, type: "sawtooth", g: 0.16 },
      { pos: [-19.0, 9.5, 4.0],    hz: 329.63, type: "sine",     g: 0.14 },
      { pos: [19.0, 9.5, 4.0],     hz: 392.00, type: "sine",     g: 0.14 },
      { pos: [-9.0, 26.0, 6.0],    hz: 523.25, type: "sine",     g: 0.12 },
      { pos: [9.0, 26.0, 6.0],     hz: 659.25, type: "sine",     g: 0.12 },
      { pos: [0.0, 0.8, -22.5],    hz: 55.00,  type: "sine",     g: 0.36 },
    ];
    for (const v of chord) {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.hz * 0.96, t);
      osc.frequency.exponentialRampToValueAtTime(v.hz, t + 0.5);
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(v.g, t + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.05);
      const pan = this._makeSpatialNode(v.pos);
      osc.connect(lp).connect(g).connect(pan).connect(this.fxGain);
      g.connect(this.reverbSend);
      osc.start(t); osc.stop(t + 2.1);
      this._trackFx(osc);
    }
  }

  async playUnfoldSequence(onProgress) {
    const ctx = this.ensure();
    if (!ctx) return;
    this.resume();
    this.stopEffects();
    this.unfoldAbort = false;

    const phases = [
      { phase: 1, label: "1. Concentrated Front Node", dur: 1100, pos: [0, 11.2, -24], hz: 220 },
      { phase: 2, label: "2. Wide Screen LCR Stage", dur: 1200, pos: [-12, 11.2, -24], hz: 277.18 },
      { phase: 3, label: "3. Auditorium Wall Reflections", dur: 1300, pos: [19, 9.5, 6], hz: 329.63 },
      { phase: 4, label: "4. Overhead Atmos Height Planes", dur: 1300, pos: [-9, 26, 4], hz: 440 },
      { phase: 5, label: "5. 7.1 Full Room Sub-Bass Bloom", dur: 1800, pos: [0, 0.8, -22.5], hz: 55 },
    ];
    for (let i = 0; i < phases.length; i++) {
      if (this.unfoldAbort) return;
      const ph = phases[i];
      if (onProgress) onProgress({ phase: ph.phase, label: ph.label, progress: (i + 1) / phases.length });
      if (ph.phase === 5) {
        this.testEnsemble();
      } else {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = ph.phase === 1 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(ph.hz, t);
        osc.frequency.exponentialRampToValueAtTime(ph.hz * 1.12, t + ph.dur / 1000);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.28, t + 0.18);
        g.gain.exponentialRampToValueAtTime(0.001, t + ph.dur / 1000);
        const pan = this._makeSpatialNode(ph.pos);
        osc.connect(g).connect(pan).connect(this.fxGain);
        g.connect(this.reverbSend);
        osc.start(t); osc.stop(t + ph.dur / 1000 + 0.05);
        this._trackFx(osc);
      }
      await new Promise((r) => setTimeout(r, ph.dur));
    }
  }

  cancelUnfold() {
    this.stopEffects();
  }

  playCrowdCheer(duration = 4.5, customVolume = null) {
    const ctx = this.ensure();
    if (!ctx) return;
    this.resume();
    const vol = Math.max(0.1, Math.min(2.0, customVolume ?? this.cfg.cheeringVolume ?? 1.0));
    const t = ctx.currentTime;

    const zones = [
      { pos: [-12, 5, 4],  bp: 1100, q: 0.7, g: 0.28 * vol },
      { pos: [12, 5, 4],   bp: 1450, q: 0.8, g: 0.28 * vol },
      { pos: [-8, 8, 18],  bp: 880,  q: 0.9, g: 0.24 * vol },
      { pos: [8, 8, 18],   bp: 1900, q: 0.7, g: 0.22 * vol },
    ];
    for (const z of zones) {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, duration, "pink");
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = z.bp; bp.Q.value = z.q;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 6.5 + Math.random() * 4.5;
      const lfoG = ctx.createGain(); lfoG.gain.value = z.g * 0.22;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(z.g, t + 0.35);
      g.gain.setValueAtTime(z.g * 0.88, t + duration * 0.55);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
      lfo.connect(lfoG).connect(g.gain);
      const pan = this._makeSpatialNode(z.pos);
      src.connect(bp).connect(g).connect(pan).connect(this.fxGain);
      g.connect(this.reverbSend);
      src.start(t); src.stop(t + duration + 0.05);
      lfo.start(t); lfo.stop(t + duration + 0.05);
      this._trackFx(src);
      this._trackFx(lfo);
    }
    for (const hz of [320, 480, 610]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(hz * 0.92, t);
      osc.frequency.linearRampToValueAtTime(hz * 1.08, t + 0.7);
      osc.frequency.linearRampToValueAtTime(hz * 0.95, t + duration);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = hz * 1.4; bp.Q.value = 2.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.045 * vol, t + 0.45);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration * 0.88);
      osc.connect(bp).connect(g).connect(this.reverbSend);
      osc.start(t); osc.stop(t + duration);
      this._trackFx(osc);
    }
  }
}
