// slides.js — 온라인 시네마 프레젠테이션 렌더러
//   지원: 이미지(JPG·PNG·WEBP·GIF) · PDF(PDF.js 캔버스) · PPTX(레이아웃/배경/이미지/도형/표) · HWP/HWPX(문서 슬라이드)

const PDFJS_SOURCES = [
  {
    lib: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
    worker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
  },
  {
    lib: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    worker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  },
  {
    lib: "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js",
    worker: "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
  },
];

let pdfjsPromise = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = (async () => {
    for (const src of PDFJS_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src.lib;
          s.async = true;
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = src.worker;
          return window.pdfjsLib;
        }
      } catch (_) {}
    }
    pdfjsPromise = null;
    throw new Error("PDF 뷰어 라이브러리를 불러오지 못했어요");
  })();
  return pdfjsPromise;
}

function escHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export class SlideViewer {
  constructor(hostEl, { onTotal, onNotes, onReady, onError } = {}) {
    this.host = hostEl;
    this.onTotal = onTotal || (() => {});
    this.onNotes = onNotes || (() => {});
    this.onReady = onReady || (() => {});
    this.onError = onError || (() => {});
    this.manifest = null;
    this.pdfDoc = null;
    this.page = 1;
    this.total = 1;
    this._seq = 0;
    this._pdfCache = new Map();
  }

  unload() {
    this._seq++;
    if (this.pdfDoc) {
      try { this.pdfDoc.destroy(); } catch (_) {}
      this.pdfDoc = null;
    }
    this._pdfCache.clear();
    this.manifest = null;
    this.page = 1;
    this.total = 1;
    this.host.innerHTML = "";
    this.onNotes("");
  }

  async load(code, media) {
    this.unload();
    const seq = this._seq;
    this.page = Math.max(1, Number(media.page) || 1);
    this.total = Math.max(1, Number(media.total) || 1);
    this._showLoading(media.title || "발표 자료", `${media.format || ""} 불러오는 중…`);

    try {
      const r = await fetch(`/api/watch/${encodeURIComponent(code)}/slides/${encodeURIComponent(media.deck_id)}/manifest`, { cache: "no-store" });
      if (!r.ok) throw new Error("발표 자료를 불러오지 못했어요");
      const mf = await r.json();
      if (seq !== this._seq) return;
      this.manifest = mf;
      this.total = Math.max(1, Number(mf.total) || this.total);

      if (mf.mode === "pdf") {
        const pdfjs = await loadPdfJs();
        if (seq !== this._seq) return;
        const task = pdfjs.getDocument({ url: mf.pdf_url, withCredentials: true });
        const doc = await task.promise;
        if (seq !== this._seq) { try { doc.destroy(); } catch (_) {} return; }
        this.pdfDoc = doc;
        if (doc.numPages && doc.numPages !== this.total) {
          this.total = doc.numPages;
          this.onTotal(doc.numPages);
        }
      }

      await this.showPage(this.page);
      if (seq === this._seq) this.onReady();
    } catch (e) {
      if (seq !== this._seq) return;
      this._showLoading("불러오기 실패", (e && e.message) || "파일을 표시하지 못했어요");
      this.onError((e && e.message) || "발표 자료를 표시하지 못했어요");
    }
  }

  _showLoading(title, sub) {
    this.host.innerHTML =
      `<div class="pres-msg"><div class="pres-msg-t">${escHtml(title)}</div><div class="pres-msg-s">${escHtml(sub)}</div></div>`;
  }

  getNotes(p = this.page) {
    if (!this.manifest || !Array.isArray(this.manifest.slides)) return "";
    const s = this.manifest.slides[p - 1];
    return (s && s.notes) || "";
  }

  async showPage(p) {
    const mf = this.manifest;
    if (!mf) return;
    const clamped = Math.max(1, Math.min(this.total, Number(p) || 1));
    this.page = clamped;
    this.onNotes(this.getNotes(clamped));

    if (mf.mode === "images") this._renderImage(clamped);
    else if (mf.mode === "pdf") await this._renderPdf(clamped);
    else if (mf.mode === "pptx") this._renderPptx(clamped);
    else if (mf.mode === "doc") this._renderDoc(clamped);
  }

  _pageBadge() {
    const mf = this.manifest;
    const fmt = mf ? mf.format : "";
    return `<div class="pres-badge">${fmt ? `<span>${escHtml(fmt)}</span>` : ""}<b>${this.page} / ${this.total}</b></div>`;
  }

  _renderImage(p) {
    const mf = this.manifest;
    const s = mf.slides[p - 1];
    if (!s) return;
    const url = mf.asset_base + encodeURIComponent(s.asset);
    this.host.innerHTML =
      `<div class="pres-img-stage"><img src="${url}" alt="${escHtml(s.label || "")}"></div>${this._pageBadge()}`;
    [p, p - 2].forEach((idx) => {
      const nb = mf.slides[idx];
      if (nb && nb.asset) { const im = new Image(); im.src = mf.asset_base + encodeURIComponent(nb.asset); }
    });
  }

  async _renderPdf(p) {
    if (!this.pdfDoc) return;
    const seq = this._seq;

    let dataUrl = this._pdfCache.get(p);
    if (!dataUrl) {
      this._showLoading(this.manifest.title || "PDF", `${p} / ${this.total} 페이지 렌더링 중…`);
      dataUrl = await this._rasterizePdfPage(p);
      if (seq !== this._seq) return;
      if (dataUrl) {
        this._pdfCache.set(p, dataUrl);
        if (this._pdfCache.size > 16) {
          const oldest = this._pdfCache.keys().next().value;
          if (oldest !== p) this._pdfCache.delete(oldest);
        }
      }
    }
    if (!dataUrl || seq !== this._seq) return;

    this.host.innerHTML =
      `<div class="pres-img-stage pres-pdf-stage"><img src="${dataUrl}" alt="PDF ${p}페이지"></div>${this._pageBadge()}`;

    if (p < this.total && !this._pdfCache.has(p + 1)) {
      this._rasterizePdfPage(p + 1).then((u) => {
        if (seq === this._seq && u) this._pdfCache.set(p + 1, u);
      }).catch(() => {});
    }
  }

  async _rasterizePdfPage(p) {
    if (!this.pdfDoc) return null;
    const pg = await this.pdfDoc.getPage(p);
    const vp0 = pg.getViewport({ scale: 1 });
    const scale = Math.min(1920 / vp0.width, 1080 / vp0.height, 2.5);
    const vp = pg.getViewport({ scale });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext("2d", { alpha: false });
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    return c.toDataURL("image/jpeg", 0.92);
  }

  _renderPptx(p) {
    const mf = this.manifest;
    const s = mf.slides[p - 1];
    if (!s) return;

    const sw = mf.w || 1280, sh = mf.h || 720;
    const scale = Math.min(1280 / sw, 720 / sh);
    const stageW = Math.round(sw * scale), stageH = Math.round(sh * scale);

    let bgCss = "background:#FFFFFF;";
    if (s.bg) {
      if (s.bg.kind === "solid" && s.bg.color) bgCss = `background:${s.bg.color};`;
      else if (s.bg.kind === "grad" && s.bg.colors) bgCss = `background:linear-gradient(135deg,${s.bg.colors[0]},${s.bg.colors[1]});`;
      else if (s.bg.kind === "image" && s.bg.asset) bgCss = `background:#111 url('${mf.asset_base + encodeURIComponent(s.bg.asset)}') center/cover no-repeat;`;
    }
    const darkBg = this._isDarkBg(s.bg);
    const defInk = darkBg ? "#F4F4F6" : "#18181C";

    const itemsHtml = (s.items || []).map((it) => {
      const pos = `left:${it.x}%;top:${it.y}%;width:${it.w}%;height:${it.h}%;` +
                  (it.rot ? `transform:rotate(${it.rot}deg);` : "");
      if (it.t === "img" && it.asset) {
        const u = mf.asset_base + encodeURIComponent(it.asset);
        return `<div class="pptx-el pptx-img" style="${pos}"><img src="${u}" alt=""></div>`;
      }
      if (it.t === "tbl" && it.rows) {
        const rowsHtml = it.rows.map((r, ri) =>
          "<tr>" + r.map((c) => {
            const tag = ri === 0 ? "th" : "td";
            const cbg = c.bg ? ` style="background:${c.bg}"` : "";
            return `<${tag}${cbg}>${escHtml(c.t)}</${tag}>`;
          }).join("") + "</tr>"
        ).join("");
        return `<div class="pptx-el pptx-tbl" style="${pos}"><table>${rowsHtml}</table></div>`;
      }
      if (it.t === "sp") {
        let boxCss = "";
        if (it.fill) {
          if (it.fill.kind === "solid" && it.fill.color) boxCss += `background:${it.fill.color};`;
          else if (it.fill.kind === "grad" && it.fill.colors) boxCss += `background:linear-gradient(135deg,${it.fill.colors[0]},${it.fill.colors[1]});`;
          else if (it.fill.kind === "image" && it.fill.asset) boxCss += `background:url('${mf.asset_base + encodeURIComponent(it.fill.asset)}') center/cover no-repeat;`;
        }
        if (it.stroke) boxCss += `border:2px solid ${it.stroke};`;
        if (it.prst === "roundRect") boxCss += "border-radius:12px;";
        else if (it.prst === "ellipse" || it.prst === "oval") boxCss += "border-radius:50%;";
        const va = it.va === "center" ? "justify-content:center;" : (it.va === "bottom" ? "justify-content:flex-end;" : "justify-content:flex-start;");
        const spDark = it.fill ? this._isDarkBg(it.fill) : darkBg;
        const spInk = spDark ? "#F4F4F6" : defInk;

        const parasHtml = (it.p || []).map((pr) => {
          const al = pr.a || "left";
          const padL = pr.lvl ? `padding-left:${pr.lvl * 22}px;` : "";
          const bu = pr.bu ? `<span class="pptx-bu">${escHtml(pr.bu)} </span>` : "";
          const runsHtml = (pr.r || []).map((rn) => {
            if (rn.br) return "<br>";
            let rs = `font-size:${Math.round((rn.px || 20) * scale)}px;`;
            if (rn.b) rs += "font-weight:700;";
            if (rn.i) rs += "font-style:italic;";
            if (rn.u) rs += "text-decoration:underline;";
            rs += `color:${rn.c || spInk};`;
            return `<span style="${rs}">${escHtml(rn.t)}</span>`;
          }).join("");
          return `<div class="pptx-p" style="text-align:${al};${padL}">${bu}${runsHtml}</div>`;
        }).join("");
        return `<div class="pptx-el pptx-sp" style="${pos}${boxCss}${va}">${parasHtml}</div>`;
      }
      return "";
    }).join("");

    this.host.innerHTML =
      `<div class="pres-pptx-wrap"><div class="pres-pptx-stage" style="width:${stageW}px;height:${stageH}px;${bgCss}">${itemsHtml}</div></div>${this._pageBadge()}`;
  }

  _isDarkBg(bg) {
    if (!bg) return false;
    const hex = bg.kind === "solid" ? bg.color : (bg.kind === "grad" && bg.colors ? bg.colors[0] : "");
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return false;
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 < 128;
  }

  _renderDoc(p) {
    const mf = this.manifest;
    const s = mf.slides[p - 1];
    if (!s) return;

    const blocksHtml = (s.blocks || []).map((b) => {
      if (b.t === "h") return `<h2 class="pdoc-h">${escHtml(b.text)}</h2>`;
      if (b.t === "p") return `<p class="pdoc-p">${escHtml(b.text).replace(/\n/g, "<br>")}</p>`;
      if (b.t === "img" && b.asset) {
        return `<div class="pdoc-img"><img src="${mf.asset_base + encodeURIComponent(b.asset)}" alt=""></div>`;
      }
      if (b.t === "tbl" && b.rows) {
        const rows = b.rows.map((r, ri) =>
          "<tr>" + r.map((c) => {
            const tag = ri === 0 ? "th" : "td";
            return `<${tag}>${escHtml(c.t)}</${tag}>`;
          }).join("") + "</tr>"
        ).join("");
        return `<div class="pdoc-tbl"><table>${rows}</table></div>`;
      }
      return "";
    }).join("");

    this.host.innerHTML =
      `<div class="pres-doc">` +
        `<div class="pdoc-hd"><span class="pdoc-fmt">${escHtml(mf.format || "DOC")}</span><span class="pdoc-title">${escHtml(s.docTitle || mf.title)}</span><span class="pdoc-pg">${p} / ${this.total}</span></div>` +
        `<div class="pdoc-body">${blocksHtml}</div>` +
      `</div>`;
  }
}
