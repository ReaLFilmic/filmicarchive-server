// net.js — 서버와 말을 주고받는 부분
//   · 받기: EventSource(SSE) — 끊기면 브라우저가 알아서 다시 붙습니다
//   · 보내기: fetch POST
//   · 시계 맞추기: 사람마다 컴퓨터 시계가 다르므로 서버 시각과의 차이를 재 둡니다.
//     "서버 기준 지금" 을 모두가 같은 값으로 알아야 재생 위치를 맞출 수 있습니다.

const EVENTS = ["snapshot", "join", "leave", "move", "seat", "chat", "react", "media", "play", "slide", "lounge_music",
                "schedule", "screening_start", "sub", "suboffset", "settings", "host", "rtc", "source", "swarm", "projection", "proj_cue", "score_note", "arch_sync", "closed", "bye"];

export class Net {
  constructor(code) {
    this.code = code;
    this.mid = null;
    this.uid = null;
    this.offset = 0;              // 서버시각 - 내 시계
    this.bestRtt = Infinity;
    this.handlers = {};
    this.es = null;
    this.joinArgs = null;
    this.closed = false;
    this._rejoining = null;
  }

  on(name, fn) { (this.handlers[name] = this.handlers[name] || []).push(fn); return this; }
  emit(name, data) { (this.handlers[name] || []).forEach((f) => { try { f(data); } catch (e) { console.error(name, e); } }); }

  serverNow() { return Date.now() / 1000 + this.offset; }

  async _post(path, body) {
    const r = await fetch(`/api/watch/${this.code}/${path}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    let j = {};
    try { j = await r.json(); } catch (e) { /* 본문이 JSON 이 아님 */ }
    j.status = r.status;
    return j;
  }

  async join(args) {
    this.joinArgs = args;
    const t0 = Date.now() / 1000;
    const j = await this._post("join", args);
    const t1 = Date.now() / 1000;
    if (!j.ok) { const e = new Error(j.error || "입장하지 못했어요"); e.status = j.status; throw e; }
    this.mid = j.mid;
    this.uid = j.uid;
    this._useSample(j.t, t0, t1);
    return j.snapshot;
  }

  _useSample(serverT, t0, t1) {
    const rtt = t1 - t0;
    // 왕복이 가장 짧았던 표본이 가장 정확합니다. 단, 너무 오래된 표본에 매이지 않도록 조금씩 풀어 줍니다.
    if (rtt <= this.bestRtt * 1.3 + 0.01) {
      this.offset = serverT + rtt / 2 - t1;
      this.bestRtt = Math.min(rtt, this.bestRtt * 1.05);
    }
  }

  async syncClock(n = 4) {
    for (let i = 0; i < n; i++) {
      const t0 = Date.now() / 1000;
      const j = await this.act("ping", {}, true);
      const t1 = Date.now() / 1000;
      if (j && j.t) this._useSample(j.t, t0, t1);
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  connect() {
    if (this.es) this.es.close();
    const es = new EventSource(`/api/watch/${this.code}/events?mid=${encodeURIComponent(this.mid)}`);
    this.es = es;
    EVENTS.forEach((name) => {
      es.addEventListener(name, (ev) => {
        let data = null;
        try { data = JSON.parse(ev.data); } catch (e) { /* 빈 데이터 */ }
        if (name === "bye") { this.emit("bye", data); return; }
        this.emit(name, data);
      });
    });
    es.onopen = () => this.emit("online", true);
    es.onerror = () => {
      this.emit("online", false);
      // 서버가 401/404 로 거절하면 EventSource 는 스스로 닫힙니다. 그때는 새로 입장해서 다시 붙입니다.
      if (es.readyState === EventSource.CLOSED && !this.closed) this._rejoin();
    };
  }

  async _rejoin() {
    if (this._rejoining) return this._rejoining;
    this._rejoining = (async () => {
      for (let i = 0; i < 6 && !this.closed; i++) {
        try {
          const snap = await this.join(this.joinArgs);
          this.connect();
          this.emit("rejoined", snap);
          return;
        } catch (e) {
          if (e.status === 404 || e.status === 403) { this.emit("gone", e.message); return; }
          await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
        }
      }
      this.emit("gone", "서버와 연결이 끊겼어요");
    })().finally(() => { this._rejoining = null; });
    return this._rejoining;
  }

  async act(type, data = {}, quiet = false) {
    if (!this.mid) return { ok: false, error: "입장 전이에요" };
    let j = await this._post("act", { ...data, type, mid: this.mid });
    if (j.status === 401 && !this.closed) {                 // 입장 정보가 만료 → 다시 들어가서 한 번 더
      await this._rejoin();
      if (this.mid) j = await this._post("act", { ...data, type, mid: this.mid });
    }
    if (!j.ok && !quiet && j.error) this.emit("error", j.error);
    return j;
  }

  async iceServers() {
    if (this._ice) return this._ice;
    try {
      const r = await fetch("/api/watch/ice", { cache: "no-store" });
      const j = await r.json();
      if (Array.isArray(j.iceServers) && j.iceServers.length) this._ice = j.iceServers;
    } catch (e) { /* 아래 기본값 */ }
    return this._ice || [{ urls: ["stun:stun.l.google.com:19302"] }];
  }

  async getSub() {
    const r = await fetch(`/api/watch/${this.code}/sub`, { cache: "no-store" });
    if (!r.ok) return null;
    return r.json();
  }

  uploadSlides(files, onProgress) {
    if (!this.mid) return Promise.resolve({ ok: false, error: "입장 전이에요" });
    return new Promise((resolve) => {
      const fd = new FormData();
      fd.append("mid", this.mid);
      Array.from(files).forEach((f) => fd.append("files", f, f.name));
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/watch/${this.code}/slides/upload`);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) onProgress(Math.round((ev.loaded / ev.total) * 100));
      };
      xhr.onload = () => {
        let j = {};
        try { j = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
        j.status = xhr.status;
        if (xhr.status >= 400 && !j.error) j.error = "업로드에 실패했어요";
        resolve(j);
      };
      xhr.onerror = () => resolve({ ok: false, error: "네트워크 오류로 올리지 못했어요" });
      xhr.send(fd);
    });
  }

  leaveBeacon() {
    this.closed = true;
    if (!this.mid) return;
    try { navigator.sendBeacon(`/api/watch/${this.code}/leave`, JSON.stringify({ mid: this.mid })); } catch (e) { /* 무시 */ }
    if (this.es) this.es.close();
  }
}
