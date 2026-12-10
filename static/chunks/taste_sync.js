// taste_sync.js — 영화제 · 평론 싱크로율 & 소신 픽 모듈 (취향 분석 탭 내부 자동 마운트 · v387)
(function () {
  "use strict";
  if (window.__FA_TASTE_SYNC_INIT__) return;
  window.__FA_TASTE_SYNC_INIT__ = true;

  function getAPP() {
    try { if (window.parent && window.parent !== window && window.parent.APP) return window.parent.APP; } catch (e) {}
    return window.APP || null;
  }
  function getParentDecks() {
    try { if (window.parent && window.parent !== window && window.parent.__FA_HOME_DECKS__) return window.parent.__FA_HOME_DECKS__; } catch (e) {}
    return {};
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function normTitle(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9가-힣]/g, "");
  }
  function postTasteHeight() {
    try {
      var el = document.querySelector(".wrap, .room") || document.body;
      var h = Math.ceil(Math.max(el.scrollHeight, document.documentElement.scrollHeight) + 32);
      if (h > 120) window.parent.postMessage({ tag: "proto-height", k: "taste", h: h }, "*");
    } catch (e) {}
  }

  var css = [
    ".ts-sec{margin:24px 0 12px;display:flex;flex-direction:column;gap:14px}",
    ".ts-card{background:var(--panel,#141418);border:1px solid var(--edge,rgba(255,255,255,.10));border-radius:16px;padding:18px;color:var(--paper,var(--ink,#F3F3F6))}",
    ".ts-hd{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 12px}",
    ".ts-hd h3{margin:0;font-size:16px;font-weight:800;letter-spacing:-.02em}",
    ".ts-hd span{font-size:12px;color:var(--mut,#9A9AA6)}",
    ".ts-insight{padding:11px 14px;border-radius:12px;background:var(--panel2,rgba(255,255,255,.05));border:1px solid var(--edge,rgba(255,255,255,.08));font-size:13px;line-height:1.55;margin:0 0 14px}",
    ".ts-insight strong{color:var(--accent,var(--lamp,#38BDF8))}",
    ".ts-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}",
    ".ts-bars{display:flex;flex-direction:column;gap:10px}",
    ".ts-row{display:flex;flex-direction:column;gap:5px}",
    ".ts-row-top{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;gap:8px}",
    ".ts-row-top b{font-weight:800}",
    ".ts-row-top small{color:var(--mut,#9A9AA6);font-size:11.5px}",
    ".ts-track{height:8px;border-radius:999px;background:var(--panel2,rgba(255,255,255,.08));overflow:hidden}",
    ".ts-track i{display:block;height:100%;border-radius:999px;transition:width .35s ease}",
    ".ts-picks{display:flex;flex-direction:column;gap:8px}",
    ".ts-pick{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid var(--edge,rgba(255,255,255,.09));background:var(--panel2,rgba(255,255,255,.04));color:inherit;text-align:left;cursor:pointer;font:inherit;transition:border-color .14s,transform .14s;width:100%}",
    ".ts-pick:hover{border-color:var(--edge-hi,rgba(255,255,255,.24));transform:translateY(-1px)}",
    ".ts-pick img,.ts-pick .ts-ph{width:38px;height:56px;border-radius:7px;object-fit:cover;flex:none;background:rgba(128,128,140,.18)}",
    ".ts-pick .ts-ph{display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--mut,#9A9AA6)}",
    ".ts-pinfo{min-width:0;flex:1}",
    ".ts-pinfo b{display:block;font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".ts-pinfo span{display:block;font-size:11.5px;color:var(--mut,#9A9AA6);margin-top:2px}",
    ".ts-delta{flex:none;padding:4px 9px;border-radius:999px;font-size:11.5px;font-weight:800;letter-spacing:-.01em}",
    ".ts-delta.up{background:rgba(16,185,129,.16);color:#34D399;border:1px solid rgba(16,185,129,.32)}",
    ".ts-delta.dn{background:rgba(244,63,94,.16);color:#FB7185;border:1px solid rgba(244,63,94,.32)}",
    "html[data-mode='light'] .ts-delta.up{color:#059669}",
    "html[data-mode='light'] .ts-delta.dn{color:#E11D48}",
    "@media (max-width:760px){.ts-grid2{grid-template-columns:1fr}.ts-card{padding:14px}}"
  ].join("");

  var st = document.createElement("style");
  st.id = "faTasteSyncCss";
  st.textContent = css;
  document.head.appendChild(st);

  var _festDb = null;
  var _festFetching = false;

  function fetchFestDb(cb) {
    if (_festDb) { cb(_festDb); return; }
    if (_festFetching) return;
    _festFetching = true;
    fetch("/api/taste/festival-db", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        _festFetching = false;
        _festDb = (d && d.ok && d.pools) ? d.pools : {};
        cb(_festDb);
      })
      .catch(function () {
        _festFetching = false;
        _festDb = {};
        cb(_festDb);
      });
  }

  function buildFestivalSets(pools) {
    var defs = [
      { id: "cannes",  label: "칸 영화제",   color: "#F59E0B", keys: {} },
      { id: "venice",  label: "베니스 영화제", color: "#38BDF8", keys: {} },
      { id: "berlin",  label: "베를린 영화제", color: "#A855F7", keys: {} },
      { id: "oscar",   label: "아카데미",    color: "#FACC15", keys: {} },
      { id: "critics", label: "비평가 · 시네필선", color: "#10B981", keys: {} }
    ];
    var map = {};
    defs.forEach(function (d) { map[d.id] = d; });

    function addItem(bucketId, ko, en, yr) {
      var b = map[bucketId];
      if (!b) return;
      var y = parseInt(yr, 10) || 0;
      if (ko) {
        var nk = normTitle(ko);
        if (nk) { b.keys["k:" + nk + "|" + y] = 1; b.keys["k:" + nk] = 1; }
      }
      if (en) {
        var ne = normTitle(en);
        if (ne) { b.keys["e:" + ne + "|" + y] = 1; b.keys["e:" + ne] = 1; }
      }
    }

    // 1) Server festival awards database (1950..2025)
    ["cannes", "venice", "berlin", "oscar"].forEach(function (fid) {
      var arr = pools && pools[fid];
      if (!Array.isArray(arr)) return;
      arr.forEach(function (it) { addItem(fid, it[1], it[2], it[0]); });
    });

    // 2) Augment from parent curated decks (HOME_FESTIVAL_DECKS & HOME_CINEPHILE_DECKS)
    var decks = getParentDecks();
    (decks.festival || []).forEach(function (dk) {
      var idLow = String(dk.id || "") + " " + String(dk.title || "");
      var target = /칸|cannes|황금종려/i.test(idLow) ? "cannes"
        : (/베니스|venice|황금사자/i.test(idLow) ? "venice"
        : (/베를린|berlin|황금곰/i.test(idLow) ? "berlin"
        : (/아카데미|오스카|oscar/i.test(idLow) ? "oscar" : "critics")));
      (dk.items || []).forEach(function (it) { addItem(target, it.ko, it.en, it.year); });
    });
    (decks.cinephile || []).forEach(function (dk) {
      (dk.items || []).forEach(function (it) { addItem("critics", it.ko, it.en, it.year); });
    });

    return defs;
  }

  function matchFilmInSet(f, keys) {
    var y = parseInt(f.year, 10) || 0;
    var nk = normTitle(f.ko);
    var ne = normTitle(f.en);
    if (nk && (keys["k:" + nk + "|" + y] || keys["k:" + nk + "|" + (y - 1)] || keys["k:" + nk + "|" + (y + 1)])) return true;
    if (ne && (keys["e:" + ne + "|" + y] || keys["e:" + ne + "|" + (y - 1)] || keys["e:" + ne + "|" + (y + 1)])) return true;
    if (nk && nk.length >= 4 && keys["k:" + nk]) return true;
    if (ne && ne.length >= 6 && keys["e:" + ne]) return true;
    return false;
  }

  function computeAndRender() {
    var APP = getAPP();
    if (!APP || !Array.isArray(APP.library)) return;
    var mountParent = document.querySelector(".wrap, .room, main") || document.body;
    if (!mountParent) return;

    var host = document.getElementById("faTasteSyncSec");
    if (!host) {
      host = document.createElement("section");
      host.id = "faTasteSyncSec";
      host.className = "ts-sec";
      mountParent.appendChild(host);
    }

    var rated = [];
    APP.library.forEach(function (f) {
      if (!f || !f.id) return;
      var sc = typeof APP.score === "function" ? (Number(APP.score(f.id)) || 0) : 0;
      if (sc > 0) rated.push({ film: f, score: sc });
    });

    if (rated.length < 3) {
      host.innerHTML = "";
      return;
    }

    // Ensure critics snapshot is loaded once
    if (typeof APP.syncCritSnapshot === "function" && !window.__faSyncCritDone) {
      window.__faSyncCritDone = true;
      try { APP.syncCritSnapshot().then(function () { computeAndRender(); }).catch(function () {}); } catch (e) {}
    }

    if (!_festDb) {
      fetchFestDb(function () { computeAndRender(); });
    }

    // 1. Festival Synchro
    var festSets = buildFestivalSets(_festDb || {});
    var festStats = festSets.map(function (fs) {
      var n = 0, sum = 0, hi = 0;
      rated.forEach(function (r) {
        if (matchFilmInSet(r.film, fs.keys)) {
          n++; sum += r.score;
          if (r.score >= 4.0) hi++;
        }
      });
      var avg = n ? (sum / n) : 0;
      // Sync % combines high-rating ratio and average score (normalized to 100%)
      var sync = n ? Math.max(15, Math.min(99, Math.round((avg / 5.0) * 78 + (hi / n) * 22))) : 0;
      return { id: fs.id, label: fs.label, color: fs.color, n: n, avg: avg, sync: sync };
    });
    var festActive = festStats.filter(function (x) { return x.n > 0; }).sort(function (a, b) { return (b.sync - a.sync) || (b.n - a.n); });

    // 2. Critic Media Synchro (IMDb, Metacritic, Rotten Tomatoes, TMDB) & Contrarian Picks
    var mediaDefs = [
      { id: "imdb", label: "IMDb",       color: "#F59E0B", diffs: [], absDiffs: [] },
      { id: "meta", label: "메타크리틱",  color: "#10B981", diffs: [], absDiffs: [] },
      { id: "rt",   label: "로튼토마토",  color: "#EF4444", diffs: [], absDiffs: [] },
      { id: "tmdb", label: "TMDB 관객",  color: "#38BDF8", diffs: [], absDiffs: [] }
    ];
    var mMap = {};
    mediaDefs.forEach(function (m) { mMap[m.id] = m; });

    var deltas = [];
    var critStore = APP.crit || {};

    rated.forEach(function (r) {
      var f = r.film;
      var tid = f.tmdbId || (String(f.id).match(/^t(\d+)$/) ? parseInt(String(f.id).slice(1), 10) : 0);
      var c = (tid && critStore["t" + tid]) || (typeof APP.critOf === "function" ? APP.critOf(f.id) : null) || {};
      var imdb5 = (c.imdb && Number(c.imdb) > 0) ? (Number(c.imdb) / 2.0) : 0;
      var meta5 = (c.meta && Number(c.meta) > 0) ? (Number(c.meta) / 20.0) : 0;
      var rt5   = (c.rt   && Number(c.rt)   > 0) ? (Number(c.rt)   / 20.0) : 0;
      var tmdb5 = (f.pub && Number(f.pub) > 0) ? Number(f.pub) : ((f.imdb && Number(f.imdb) > 0) ? Number(f.imdb) / 2.0 : 0);

      if (imdb5 > 0) { mMap.imdb.diffs.push(r.score - imdb5); mMap.imdb.absDiffs.push(Math.abs(r.score - imdb5)); }
      if (meta5 > 0) { mMap.meta.diffs.push(r.score - meta5); mMap.meta.absDiffs.push(Math.abs(r.score - meta5)); }
      if (rt5   > 0) { mMap.rt.diffs.push(r.score - rt5);     mMap.rt.absDiffs.push(Math.abs(r.score - rt5)); }
      if (tmdb5 > 0) { mMap.tmdb.diffs.push(r.score - tmdb5); mMap.tmdb.absDiffs.push(Math.abs(r.score - tmdb5)); }

      // Composite public/critic baseline (prefer IMDb + Meta when available, fallback to TMDB)
      var baseArr = [];
      if (imdb5 > 0) baseArr.push(imdb5);
      if (meta5 > 0) baseArr.push(meta5);
      if (tmdb5 > 0 && baseArr.length < 2) baseArr.push(tmdb5);
      if (baseArr.length) {
        var base = baseArr.reduce(function (a, b) { return a + b; }, 0) / baseArr.length;
        deltas.push({
          film: f,
          my: r.score,
          base: base,
          delta: r.score - base
        });
      }
    });

    var mediaStats = mediaDefs.map(function (m) {
      var n = m.diffs.length;
      if (!n) return { id: m.id, label: m.label, color: m.color, n: 0, sync: 0, bias: 0 };
      var mae = m.absDiffs.reduce(function (a, b) { return a + b; }, 0) / n;
      var bias = m.diffs.reduce(function (a, b) { return a + b; }, 0) / n;
      var sync = Math.max(10, Math.min(99, Math.round((1 - mae / 2.5) * 100)));
      return { id: m.id, label: m.label, color: m.color, n: n, sync: sync, bias: bias };
    });
    var mediaActive = mediaStats.filter(function (x) { return x.n >= 2; }).sort(function (a, b) { return b.sync - a.sync; });

    var gemPicks = deltas.filter(function (x) { return x.delta >= 0.45; })
      .sort(function (a, b) { return (b.delta - a.delta) || (b.my - a.my); }).slice(0, 6);
    var boldPicks = deltas.filter(function (x) { return x.delta <= -0.45; })
      .sort(function (a, b) { return (a.delta - b.delta) || (a.my - b.my); }).slice(0, 6);

    // Insight sentence
    var insightParts = [];
    if (festActive.length >= 2) {
      insightParts.push("내 취향은 <strong>" + esc(festActive[festActive.length - 1].label) + "</strong>보다 <strong>" + esc(festActive[0].label) + "</strong>(일치도 " + festActive[0].sync + "%)에 더 가깝습니다.");
    } else if (festActive.length === 1) {
      insightParts.push("<strong>" + esc(festActive[0].label) + "</strong> 선정작 " + festActive[0].n + "편에 평균 ★" + festActive[0].avg.toFixed(1) + "을 주었습니다.");
    }
    if (mediaActive.length) {
      var topM = mediaActive[0];
      var biasTxt = topM.bias >= 0.15 ? "대중보다 후한 편" : (topM.bias <= -0.15 ? "대중보다 깐깐한 편" : "대중과 거의 비슷한 눈높이");
      insightParts.push("평론 매체 중 <strong>" + esc(topM.label) + "</strong>와 가장 잘 맞으며(" + topM.sync + "%), 전반적으로 " + biasTxt + "입니다.");
    }

    var festBarsHtml = festStats.map(function (f) {
      return '<div class="ts-row">' +
        '<div class="ts-row-top"><b>' + esc(f.label) + '</b><small>' + (f.n ? (f.n + '편 · 평균 ★' + f.avg.toFixed(1) + ' · ' + f.sync + '%') : '감상 기록 없음') + '</small></div>' +
        '<div class="ts-track"><i style="width:' + f.sync + '%;background:' + f.color + '"></i></div>' +
      '</div>';
    }).join("");

    var mediaBarsHtml = mediaStats.map(function (m) {
      var bStr = m.bias >= 0 ? ("+" + m.bias.toFixed(2)) : m.bias.toFixed(2);
      return '<div class="ts-row">' +
        '<div class="ts-row-top"><b>' + esc(m.label) + '</b><small>' + (m.n ? (m.n + '편 비교 · 편차 ' + bStr + ' · ' + m.sync + '%') : '평론 데이터 적재 대기') + '</small></div>' +
        '<div class="ts-track"><i style="width:' + m.sync + '%;background:' + m.color + '"></i></div>' +
      '</div>';
    }).join("");

    function pickListHtml(arr, isUp) {
      if (!arr.length) return '<p style="margin:4px 0;font-size:12.5px;color:var(--mut,#9A9AA6)">아직 편차가 큰 작품이 충분하지 않습니다.</p>';
      return '<div class="ts-picks">' + arr.map(function (x) {
        var pu = x.film.poster || (typeof APP.posterUrlOf === "function" ? APP.posterUrlOf(x.film) : "");
        var dTxt = (x.delta >= 0 ? "+" : "") + x.delta.toFixed(1);
        return '<button type="button" class="ts-pick" data-ts-lib="' + esc(x.film.id) + '">' +
          (pu ? '<img src="' + esc(pu) + '" alt="" loading="lazy">' : '<span class="ts-ph">NO IMG</span>') +
          '<div class="ts-pinfo"><b>' + esc(x.film.ko || x.film.en) + '</b><span>내 ★' + x.my.toFixed(1) + ' vs 대중 ★' + x.base.toFixed(1) + (x.film.year ? ' · ' + x.film.year : '') + '</span></div>' +
          '<span class="ts-delta ' + (isUp ? 'up' : 'dn') + '">' + dTxt + '</span>' +
        '</button>';
      }).join("") + '</div>';
    }

    host.innerHTML =
      '<div class="ts-card">' +
        '<div class="ts-hd"><h3>영화제 · 평론 싱크로율</h3><span>내 별점과 국제 영화제 · 해외 평론 기준점 교차 분석</span></div>' +
        (insightParts.length ? '<div class="ts-insight">' + insightParts.join(" ") + '</div>' : '') +
        '<div class="ts-grid2">' +
          '<div><div style="font-size:12px;font-weight:800;color:var(--mut,#9A9AA6);margin:0 0 10px">국제 영화제 · 비평가선</div><div class="ts-bars">' + festBarsHtml + '</div></div>' +
          '<div><div style="font-size:12px;font-weight:800;color:var(--mut,#9A9AA6);margin:0 0 10px">해외 평론 · 관객 매체</div><div class="ts-bars">' + mediaBarsHtml + '</div></div>' +
        '</div>' +
      '</div>' +
      '<div class="ts-grid2">' +
        '<div class="ts-card"><div class="ts-hd"><h3>나만의 저평가 명작</h3><span>대중보다 내가 유독 높게 준 작품</span></div>' + pickListHtml(gemPicks, true) + '</div>' +
        '<div class="ts-card"><div class="ts-hd"><h3>소신 비평작</h3><span>호평이 많지만 나는 냉정했던 작품</span></div>' + pickListHtml(boldPicks, false) + '</div>' +
      '</div>';

    Array.prototype.forEach.call(host.querySelectorAll("[data-ts-lib]"), function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-ts-lib");
        var f = APP.library.filter(function (x) { return x.id === id; })[0];
        if (f && typeof APP.openDetail === "function") {
          APP.openDetail({ kind: "lib", id: f.id, tmdbId: f.tmdbId || null, title: f.ko || f.en, en: f.en || "", year: f.year || "", poster: f.poster || "" });
        }
      };
    });

    postTasteHeight();
    setTimeout(postTasteHeight, 160);
  }

  function boot() {
    computeAndRender();
    var APP = getAPP();
    if (APP && typeof APP.on === "function") {
      APP.on(function () { setTimeout(computeAndRender, 60); });
    }
    window.addEventListener("message", function (ev) {
      if (ev.data && ev.data.tag === "proto-shown" && ev.data.k === "taste") {
        setTimeout(computeAndRender, 80);
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(boot, 120); });
  else setTimeout(boot, 120);
})();
