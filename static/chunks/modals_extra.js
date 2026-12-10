// modals_extra.js — Lazy-loaded Modals Chunk (#cinemaModal, #stillViewer, #moodModal, #talkModal, #socialModal, #listModal · v384)
(function () {
  "use strict";
  window.__FA_INSTALL_MODALS_EXTRA__ = function (ctx) {
    if (window.__FA_MODALS_EXTRA_READY__) return;
    window.__FA_MODALS_EXTRA_READY__ = true;
    var APP = window.APP;
    var $ = ctx.$;
    var CRIT_VER = ctx.CRIT_VER;
    var IMG = ctx.IMG;
    var MY_TMDB_KEY = ctx.MY_TMDB_KEY;
    var askNick = ctx.askNick;
    var auth = ctx.auth;
    var bringModalToFront = ctx.bringModalToFront;
    var ensureShell = ctx.ensureShell;
    var loadColPostersOnce = ctx.loadColPostersOnce;
    var mEsc = ctx.mEsc;
    var mHomeCurStore = ctx.mHomeCurStore;
    var mPosterOf = ctx.mPosterOf;
    var openMobileDetail = ctx.openMobileDetail;
    var retry = ctx.retry;
    var saveHomeCurStore = ctx.saveHomeCurStore;
    var seededHash = ctx.seededHash;
    var show = ctx.show;
    var tmdb = ctx.tmdb;
    var triggerOverlayAnim = ctx.triggerOverlayAnim;

    /* ══ 상영 전용 통합 모달 (#cinemaModal: 시간표 · 좌석 · 시야 · 평가 한번에) ══ */
    var CM_IMAX_HALLS = [
      ["용산아이파크몰", "imax-yongsan", 31, 22.4, 624], ["천호", "imax-1", 24.7, 18.7, 323],
      ["왕십리", "imax-2", 22, 13.3, 268], ["압구정", "imax-3", 15.5, 8.5, 170],
      ["광교", "imax-4", 20, 12, 282], ["일산", "imax-5", 21, 11.5, 250], ["동탄", "imax-6", 19, 11, 246],
      ["소풍", "imax-7", 16.1, 9, 346], ["스타필드시티위례", "imax-8", 14.8, 8, 207],
      ["의정부", "imax-9", 16.09, 8.86, 266], ["평택", "imax-10", 14.2, 7.8, 228],
      ["인천", "imax-11", 17.2, 9.2, 321], ["춘천", "imax-12", 16.8, 9.4, 321],
      ["대전", "imax-13", 16, 8.5, 364], ["대전터미널", "imax-14", 13.5, 7.5, 225],
      ["천안터미널", "imax-15", 15.7, 8.2, 210], ["천안펜타포트", "imax-16", 13.5, 7.5, 167],
      ["청주(서문)", "imax-17", 18.4, 9.9, 258], ["대구", "imax-18", 17.5, 8.9, 241],
      ["서면", "imax-19", 19, 11.2, 358], ["센텀시티", "imax-20", 30.2, 15.7, 422],
      ["울산삼산", "imax-21", 24.4, 14.1, 441], ["창원더시티", "imax-22", 15.6, 8.8, 304],
      ["순천신대", "imax-23", 18.5, 9.5, 213], ["전주효자", "imax-24", 24.4, 14.1, 373]
    ];
    function cmMatchImax(houseName, hallName, fmtName) {
      var joined = String(houseName || "") + " " + String(hallName || "") + " " + String(fmtName || "");
      if (!/imax/i.test(joined)) return null;
      var normH = String(houseName || "").replace(/\s+/g, "");
      for (var i = 0; i < CM_IMAX_HALLS.length; i++) {
        var h = CM_IMAX_HALLS[i];
        var key = h[0].replace(/\(.*\)/, "");
        if (normH.indexOf(h[0]) >= 0 || (key.length >= 2 && normH.indexOf(key) >= 0)) {
          var sw = h[2], sh = h[3], n = h[4];
          var cols = Math.max(12, Math.round(0.55 * sw + 8.5));
          var rows = Math.max(6, Math.round(n / cols));
          var rBest1 = Math.max(2, Math.round(rows * 0.56));
          var rBest2 = Math.min(rows - 1, rBest1 + 2);
          var rowCh = function (ix) { return String.fromCharCode(65 + Math.min(25, ix)); };
          return {
            name: "CGV " + h[0] + " IMAX", id: h[1], sw: sw, sh: sh, seats: n,
            rows: rows, cols: cols,
            bestRows: rowCh(rBest1) + "~" + rowCh(rBest2) + "열 중앙",
            rBest1: rBest1, rBest2: rBest2
          };
        }
      }
      return null;
    }

    function cmHhmm(m) {
      var n = ((Number(m) || 0) % 1440 + 1440) % 1440;
      return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
    }

    function cmMiniSeatSvg(rows, cols, r1, r2) {
      var R = Math.max(6, Math.min(12, rows || 9));
      var C = Math.max(10, Math.min(18, cols || 14));
      var bestA = Math.max(1, Math.round((r1 != null ? r1 : R * 0.55) / (rows || R) * R));
      var bestB = Math.min(R - 1, Math.max(bestA + 1, Math.round((r2 != null ? r2 : R * 0.72) / (rows || R) * R)));
      var cA = Math.floor(C * 0.28), cB = Math.ceil(C * 0.72) - 1;
      var padX = 16, padY = 26, cw = (268 - padX * 2) / C, ch = 10;
      var h = padY + R * (ch + 3) + 12;
      var rects = '';
      for (var r = 0; r < R; r++) {
        for (var c = 0; c < C; c++) {
          var isBest = (r >= bestA && r <= bestB && c >= cA && c <= cB);
          var x = (padX + c * cw + 1.5).toFixed(1);
          var y = (padY + r * (ch + 3)).toFixed(1);
          var w = Math.max(4, cw - 3).toFixed(1);
          var col = isBest ? "#f5c518" : "rgba(155,155,172,0.34)";
          rects += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + (ch - 1) + '" rx="2" fill="' + col + '"/>';
        }
      }
      return '<svg viewBox="0 0 268 ' + h + '" aria-hidden="true">' +
        '<path d="M24 14 Q134 6 244 14" stroke="#60a5fa" stroke-width="3" stroke-linecap="round" fill="none"/>' +
        '<text x="134" y="10" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700" letter-spacing="1.4">SCREEN</text>' +
        rects + '</svg>';
    }

    var cmModalSeq = 0;
    function openCinemaModal(payload) {
      var cmEl = document.getElementById("cinemaModal");
      if (!cmEl || !payload || !payload.title) return;
      var wasOpen = !cmEl.hidden;
      var seq = ++cmModalSeq;
      cmEl.hidden = false;
      bringModalToFront(cmEl);
      cmEl.scrollTop = 0;

      var title = payload.title;
      var allShows = Array.isArray(payload.shows) ? payload.shows.slice() : [];
      var selOrder = Array.isArray(payload.selOrder) ? payload.selOrder : [];
      var days = [];
      allShows.forEach(function (s) { if (s && s.date && days.indexOf(s.date) < 0) days.push(s.date); });
      var activeDay = (payload.day && days.indexOf(payload.day) >= 0) ? payload.day : (days[0] || "");
      var filterHouse = "";
      var filterFmt = "";
      var activeShowIdx = 0;
      var ovExpanded = false;

      var tid = Number(payload.tmdbId) || 0;
      var libFilm = tid ? APP.findByTmdb(tid) : null;
      var curInfo = payload.detail || null;
      var _cachedCrit = (libFilm && APP.crit[libFilm.id]) || (tid && APP.crit["t" + tid]) || null;
      var curCrit = (_cachedCrit && _cachedCrit._v === CRIT_VER) ? _cachedCrit : null;
      var critDone = !!(curCrit && curCrit._checked);
      var critRtOnlyPending = false;
      var critRequested = false;
      var cmtDraft = null;

      function ensureLibFilm() {
        if (libFilm) return Promise.resolve(libFilm);
        if (!tid) return Promise.reject(new Error("TMDB ID 없음"));
        return APP.addByTmdbId(tid).then(function (f) { libFilm = f; return f; });
      }

      function loadCritOnce(iid, hintObj, forceRetry) {
        if (!forceRetry && (critDone || critRequested)) return;
        if (!tid && !iid) return;
        if (typeof APP.critByTmdb !== "function") { critDone = true; return; }
        if (forceRetry) {
          if (tid) delete APP.crit["t" + tid];
          if (libFilm && libFilm.id) delete APP.crit[libFilm.id];
          critDone = false;
          critRtOnlyPending = false;
          paint();
        }
        critRequested = true;
        APP.critByTmdb(tid, iid || null, libFilm ? libFilm.id : null, hintObj || null, function (partial, rtPending) {
          if (seq !== cmModalSeq) return;
          if (partial) curCrit = partial;
          critRtOnlyPending = !!rtPending;
          critDone = !rtPending;
          paint();
        }, !!forceRetry).then(function (c) {
          if (seq !== cmModalSeq) return;
          if (c) curCrit = c;
          critRtOnlyPending = false;
          critDone = true;
          paint();
        }).catch(function () {
          if (seq !== cmModalSeq) return;
          critRtOnlyPending = false;
          critDone = true;
          paint();
        });
      }

      function fmtCat(s) {
        var f = String((s && (s.fmt || s.hall)) || "");
        if (/imax/i.test(f)) return "IMAX";
        if (/dolby|돌비/i.test(f)) return "Dolby";
        if (/4dx|screenx|슈퍼플렉스/i.test(f)) return "특별관";
        return "일반";
      }

      function paint() {
        if (seq !== cmModalSeq) return;
        var info = curInfo;
        if (tid && !libFilm) libFilm = APP.findByTmdb(tid);
        var rec = libFilm ? APP.rec(libFilm.id) : { score: 0, status: "", comment: "", spoiler: false };
        var sc = Number(rec.score) || 0;
        var poster = (info && info.poster) || (libFilm && mPosterOf(libFilm)) || payload.poster || "";
        var dispTitle = (info && info.ko) || title;
        var en = (info && info.en) || (libFilm && libFilm.en) || "";
        var year = (info && info.year) || (libFilm && libFilm.year) || payload.year || "";
        var runtime = (info && info.runtime) || (allShows[0] && allShows[0].runtime) || 0;
        var genres = (info && info.genres) || (libFilm && libFilm.genre) || "";
        var ov = (info && info.overview) || "";
        var tmdbVote = (info && (info.tmdbVote || info.imdb)) || payload.vote || 0;
        var imdbIdNow = (curCrit && curCrit.imdbId) || (info && info.imdbId) || (libFilm && libFilm.imdbId) || null;

        var ratingsParts = [];
        var predObj = !sc ? APP.predictScore({
          id: libFilm ? libFilm.id : null, tmdbId: tid, tmdbVote: tmdbVote,
          year: year, genres: genres,
          dir: (info && info.crew && info.crew[0] && info.crew[0][0] === "감독") ? info.crew[0][1] : (libFilm && libFilm.dir),
          crew: info && info.crew
        }) : null;
        if (predObj && predObj.score > 0) {
          ratingsParts.push(predObj.personalized
            ? '<span class="md-rbadge pred"><b>★ ' + predObj.score.toFixed(1) + '</b>예상 별점</span>'
            : '<span class="md-rbadge avg"><b>★ ' + predObj.score.toFixed(1) + '</b>평균 별점</span>');
        }
        if (curCrit && curCrit.imdb != null) {
          var imIn = '<b>' + curCrit.imdb.toFixed(1) + '</b>IMDb';
          ratingsParts.push(imdbIdNow
            ? '<a class="md-rbadge imdb" href="https://www.imdb.com/title/' + encodeURIComponent(imdbIdNow) + '/" target="_blank" rel="noopener">' + imIn + '</a>'
            : '<span class="md-rbadge imdb">' + imIn + '</span>');
        }
        if (curCrit && curCrit.meta != null) {
          var mcls = curCrit.meta >= 61 ? "meta-g" : (curCrit.meta >= 40 ? "meta-y" : "meta-r");
          ratingsParts.push('<span class="md-rbadge ' + mcls + '"><b>' + curCrit.meta + '</b>메타크리틱</span>');
        }
        if (curCrit && curCrit.rt != null) {
          var rcls = curCrit.rt >= 60 ? "rt-f" : "rt-r";
          var rtIn = '<b>' + curCrit.rt + '%</b>' + (curCrit.rtCertified ? '로튼 신선인증' : '로튼토마토');
          var rtTip = curCrit.rtAudience != null ? (' title="평론가 ' + curCrit.rt + '% · 관객 ' + curCrit.rtAudience + '%"') : '';
          ratingsParts.push(curCrit.rtUrl
            ? '<a class="md-rbadge ' + rcls + '" href="' + mEsc(curCrit.rtUrl) + '" target="_blank" rel="noopener"' + rtTip + '>' + rtIn + '</a>'
            : '<span class="md-rbadge ' + rcls + '"' + rtTip + '>' + rtIn + '</span>');
        } else if (curCrit && curCrit.rtAudience != null) {
          var acls = curCrit.rtAudience >= 60 ? "rt-f" : "rt-r";
          ratingsParts.push('<span class="md-rbadge ' + acls + '"><b>' + curCrit.rtAudience + '%</b>로튼 관객</span>');
        }

        var hasAnyCmCrit = !!(curCrit && (curCrit.imdb != null || curCrit.meta != null || curCrit.rt != null || curCrit.rtAudience != null));
        if (!critDone && (tid || !info)) {
          ratingsParts.push('<span class="md-rload">' + (critRtOnlyPending && hasAnyCmCrit ? '추가 평론 확인 중…' : '평론 점수 불러오는 중…') + '</span>');
        } else if (critDone && tid && !hasAnyCmCrit) {
          ratingsParts.push('<button type="button" class="md-rretry" id="cmCritRetry">평론 점수 다시 불러오기</button>');
        }

        var crewBits = [];
        if (info && info.crew && info.crew.length) {
          info.crew.slice(0, 2).forEach(function (c) { crewBits.push('<span><b>' + mEsc(c[0]) + '</b>' + mEsc(c[1]) + '</span>'); });
        }
        if (info && info.cast && info.cast.length) {
          crewBits.push('<span><b>출연</b>' + mEsc(info.cast.slice(0, 4).map(function (c) { return c[0]; }).join(", ")) + '</span>');
        }

        var starsHtml = [1, 2, 3, 4, 5].map(function (n) {
          var fill = sc >= n ? 100 : (sc >= n - 0.5 ? 50 : 0);
          var gid = "cmsg" + seq + "_" + n;
          return '<button type="button" class="md-st" data-v="' + n + '" aria-label="' + n + '점">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
              '<defs><linearGradient id="' + gid + '">' +
                '<stop offset="' + fill + '%" stop-color="var(--md-st-fill)"/>' +
                '<stop offset="' + fill + '%" stop-color="var(--md-st-empty)"/>' +
              '</linearGradient></defs>' +
              '<path fill="url(#' + gid + ')" d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4 6.2 20.4l1.1-6.4L2.6 9.4l6.5-.9z"/>' +
            '</svg>' +
            '<span class="half" data-v="' + (n - 0.5) + '"></span>' +
          '</button>';
        }).join("");

        var statusPairs = [["wish", "보고싶어요"], ["watching", "보는 중"], ["done", "봤어요"]];
        var statusBtns = statusPairs.map(function (pair) {
          return '<button type="button" class="cm-stbtn" data-cmst="' + pair[0] + '" aria-pressed="' + (rec.status === pair[0]) + '">' + pair[1] + '</button>';
        }).join("");

        var dayShows = allShows.filter(function (s) { return !activeDay || s.date === activeDay; });
        var housesMap = {}, fmtsMap = {};
        dayShows.forEach(function (s) {
          housesMap[s.house] = (housesMap[s.house] || 0) + 1;
          var fc = fmtCat(s);
          fmtsMap[fc] = (fmtsMap[fc] || 0) + 1;
        });
        if (filterHouse && !housesMap[filterHouse]) filterHouse = "";
        if (filterFmt && !fmtsMap[filterFmt]) filterFmt = "";

        var visibleShows = dayShows.filter(function (s) {
          if (filterHouse && s.house !== filterHouse) return false;
          if (filterFmt && fmtCat(s) !== filterFmt) return false;
          return true;
        }).sort(function (a, b) { return a.start - b.start; });

        if (activeShowIdx >= visibleShows.length) activeShowIdx = 0;

        var totLeft = 0, soldCnt = 0;
        visibleShows.forEach(function (s) {
          if (s.left != null && !isNaN(s.left)) {
            if (s.left <= 0) soldCnt++;
            else totLeft += s.left;
          }
        });

        var byHouse = {};
        visibleShows.forEach(function (s, vidx) {
          s._vidx = vidx;
          (byHouse[s.house] = byHouse[s.house] || []).push(s);
        });
        var hOrder = [];
        selOrder.forEach(function (nm) { if (byHouse[nm]) hOrder.push(nm); });
        Object.keys(byHouse).sort().forEach(function (nm) { if (hOrder.indexOf(nm) < 0) hOrder.push(nm); });

        var tgroupsHtml = visibleShows.length ? hOrder.map(function (h) {
          var list = byHouse[h];
          var cards = list.map(function (s) {
            var isSold = (s.left != null && !isNaN(s.left) && s.left <= 0);
            var ratio = (s.left != null && s.total > 0) ? Math.max(0, Math.min(1, s.left / s.total)) : (isSold ? 0 : 0.7);
            var lvl = isSold ? "sold" : (s.left != null && (s.left <= 12 || ratio <= 0.18) ? "few" : (ratio <= 0.45 ? "mid" : ""));
            var seatLbl = (s.left == null || isNaN(s.left))
              ? "좌석 확인"
              : (isSold ? "매진" : (s.total ? (s.left + "/" + s.total + "석") : (s.left + "석")));
            var fmtTxt = s.fmt || (s.runtime ? s.runtime + "분" : "");
            var isImax = /imax/i.test(String(s.fmt || "") + " " + String(s.hall || ""));
            return '<button type="button" class="cm-scard' + (s._vidx === activeShowIdx ? " on" : "") + (isSold ? " sold" : "") + '" data-cmshow="' + s._vidx + '">' +
              '<div class="cm-sc-top"><span class="cm-sc-tm">' + cmHhmm(s.start) + '</span><span class="cm-sc-end">~' + cmHhmm(s.start + (s.runtime || runtime || 110)) + '</span></div>' +
              '<div class="cm-sc-hall" title="' + mEsc(s.hall || "") + '">' + mEsc(s.hall || "상영관") + '</div>' +
              '<div class="cm-sc-foot">' +
                '<span class="cm-sc-fmt' + (isImax ? " imax" : "") + '">' + mEsc(fmtTxt) + '</span>' +
                '<span class="cm-seat-txt ' + lvl + '">' + seatLbl + '</span>' +
              '</div>' +
              '<div class="cm-sbar"><i class="' + lvl + '" style="width:' + Math.round((isSold ? 100 : ratio * 100)) + '%"></i></div>' +
            '</button>';
          }).join("");
          return '<div class="cm-tbox"><div class="cm-tbox-hd"><b>' + mEsc(h) + '</b><span>' + list.length + '회</span></div><div class="cm-sgrid">' + cards + '</div></div>';
        }).join("") : '<p class="cm-sub" style="padding:14px 0;text-align:center">선택한 조건에 맞는 상영 회차가 없습니다.</p>';

        var curShow = visibleShows[activeShowIdx] || null;
        var imaxInfo = curShow ? cmMatchImax(curShow.house, curShow.hall, curShow.fmt) : null;
        if (!imaxInfo) {
          for (var ii = 0; ii < visibleShows.length; ii++) {
            var mIm = cmMatchImax(visibleShows[ii].house, visibleShows[ii].hall, visibleShows[ii].fmt);
            if (mIm && (!curShow || curShow.house === visibleShows[ii].house)) { imaxInfo = mIm; break; }
          }
        }
        var seatGuideHtml = "";
        if (curShow) {
          var occPct = (curShow.left != null && curShow.total > 0)
            ? Math.max(0, Math.min(100, Math.round(((curShow.total - curShow.left) / curShow.total) * 100)))
            : null;
          var availTxt = (curShow.left == null || isNaN(curShow.left)) ? "확인 필요"
            : (curShow.left <= 0 ? "매진" : (curShow.left + (curShow.total ? " / " + curShow.total + "석" : "석")));
          var svgMap = imaxInfo
            ? cmMiniSeatSvg(imaxInfo.rows, imaxInfo.cols, imaxInfo.rBest1, imaxInfo.rBest2)
            : cmMiniSeatSvg(9, 14, 5, 7);
          seatGuideHtml =
            '<div class="cm-sec">' +
              '<div class="cm-sec-hd"><h3>좌석 현황 · 명당 시야</h3>' +
                '<span class="cm-sum">' + mEsc(curShow.house + " · " + (curShow.hall || "상영관") + " · " + cmHhmm(curShow.start)) + '</span>' +
              '</div>' +
              '<div class="cm-sg-grid">' +
                '<div class="cm-sg-meta">' +
                  '<div class="cm-sg-title">' + mEsc(imaxInfo ? imaxInfo.name : (curShow.house + " " + (curShow.hall || ""))) + '</div>' +
                  '<div class="cm-sg-kpis">' +
                    '<div class="cm-sg-kpi"><b>' + mEsc(availTxt) + '</b><span>잔여 좌석</span></div>' +
                    '<div class="cm-sg-kpi"><b>' + (occPct != null ? (occPct + "%") : (imaxInfo ? (imaxInfo.sw + "×" + imaxInfo.sh + "m") : "—")) + '</b><span>' + (occPct != null ? "예매율" : "스크린 크기") + '</span></div>' +
                    '<div class="cm-sg-kpi"><b>' + mEsc(imaxInfo ? imaxInfo.bestRows : "F~H열 중앙") + '</b><span>추천 명당</span></div>' +
                  '</div>' +
                  '<p class="cm-sg-tip">' + (imaxInfo
                    ? ('스크린 ' + imaxInfo.sw + '×' + imaxInfo.sh + 'm (' + imaxInfo.seats + '석) 기준, <b>' + imaxInfo.bestRows + '</b>에서 시야각과 목 각도가 가장 편안합니다.')
                    : '회차 카드를 누르면 해당 상영관의 실시간 잔여 좌석과 예매율이 바로 표시됩니다. 중앙 뒤쪽 1/3 지점(F~H열)이 시야 균형이 좋습니다.') +
                  '</p>' +
                  (imaxInfo
                    ? '<button type="button" class="cm-sg-btn" id="cmOpenSeatView" data-hallid="' + mEsc(imaxInfo.id) + '">좌석 시야 시뮬레이터에서 자세히 보기 →</button>'
                    : '') +
                '</div>' +
                '<div class="cm-svg-box">' + svgMap +
                  '<div class="cm-svg-leg"><span><i style="background:#f5c518"></i>추천 명당 구역</span><span><i style="background:rgba(155,155,172,0.45)"></i>일반 객석</span></div>' +
                '</div>' +
              '</div>' +
            '</div>';
        }

        var dayTabsHtml = days.map(function (d) {
          var cnt = allShows.filter(function (s) { return s.date === d; }).length;
          return '<button type="button" class="cm-tab" data-cmday="' + mEsc(d) + '" aria-pressed="' + (d === activeDay) + '">' +
            mEsc(d.replace("-", "월 ") + "일") + ' (' + cnt + ')</button>';
        }).join("");

        var houseKeys = [];
        selOrder.forEach(function (nm) { if (housesMap[nm]) houseKeys.push(nm); });
        Object.keys(housesMap).sort().forEach(function (nm) { if (houseKeys.indexOf(nm) < 0) houseKeys.push(nm); });
        var filterChipsHtml = "";
        if (houseKeys.length > 1) {
          filterChipsHtml += '<button type="button" class="cm-fchip" data-cmhouse="" aria-pressed="' + (!filterHouse) + '">전체 극장</button>' +
            houseKeys.map(function (nm) {
              return '<button type="button" class="cm-fchip" data-cmhouse="' + mEsc(nm) + '" aria-pressed="' + (filterHouse === nm) + '">' + mEsc(nm) + '</button>';
            }).join("");
        }
        var fmtKeys = Object.keys(fmtsMap);
        if (fmtKeys.length > 1) {
          filterChipsHtml += '<button type="button" class="cm-fchip" data-cmfmt="" aria-pressed="' + (!filterFmt) + '">전체 포맷</button>' +
            fmtKeys.map(function (fk) {
              return '<button type="button" class="cm-fchip" data-cmfmt="' + mEsc(fk) + '" aria-pressed="' + (filterFmt === fk) + '">' + mEsc(fk) + '</button>';
            }).join("");
        }

        var cmtVal = cmtDraft !== null ? cmtDraft : (rec.comment || "");
        var subMeta = [en && en !== dispTitle ? en : "", year ? year + "년" : "", runtime ? runtime + "분" : "", genres].filter(Boolean);

        cmEl.innerHTML =
          '<div class="cm-shell">' +
            '<div class="mover-hd">' +
              '<button type="button" class="mover-back" id="cmCloseBtn" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
              '<span class="cm-hd-title">' + mEsc(dispTitle) + '</span>' +
              (tid ? '<button type="button" class="cm-hd-full" id="cmOpenFullDetail">전체 상세</button>' : '<span style="width:64px"></span>') +
            '</div>' +
            '<div class="cm-body">' +
              '<div class="cm-hero">' +
                '<div class="cm-post">' + (poster ? '<img src="' + mEsc(poster) + '" alt="' + mEsc(dispTitle) + '">' : '<div class="cm-post-ph">' + mEsc(dispTitle) + '</div>') + '</div>' +
                '<div>' +
                  '<h2 class="cm-title">' + mEsc(dispTitle) + '</h2>' +
                  (subMeta.length ? '<p class="cm-sub">' + mEsc(subMeta.join(" · ")) + '</p>' : '') +
                  (ratingsParts.length ? '<div class="md-ratings" style="margin-top:10px">' + ratingsParts.join("") + '</div>' : '') +
                  (ov ? '<p class="cm-ov' + (ovExpanded ? ' open' : '') + '" id="cmOv" title="클릭해서 펼치기/접기" style="cursor:pointer">' + mEsc(ov) + '</p>' : '') +
                  (crewBits.length ? '<div class="cm-crew">' + crewBits.join("") + '</div>' : '') +
                '</div>' +
              '</div>' +

              '<div class="cm-sec">' +
                '<div class="cm-sec-hd"><h3>내 평가 · 기록</h3><span class="cm-sum">' + (sc ? ("★ " + sc.toFixed(1) + " 기록됨") : "별점을 눌러 바로 기록하세요") + '</span></div>' +
                '<div class="cm-rate-row">' +
                  '<div class="cm-rate-left">' +
                    '<div class="md-stars" id="cmStars" role="group" aria-label="별점 선택">' + starsHtml + '</div>' +
                    '<span class="cm-sc-num" id="cmScNum">' + (sc ? ("★ " + sc.toFixed(1)) : "미평가") + '</span>' +
                    (sc ? '<button type="button" class="cm-clr" id="cmClearSc">지우기</button>' : '') +
                  '</div>' +
                  '<div class="cm-st-pills">' + statusBtns + '</div>' +
                '</div>' +
                '<div class="cm-cmt-row">' +
                  '<input type="text" id="cmCmtIn" value="' + mEsc(cmtVal) + '" placeholder="이 작품에 대한 한줄 코멘트 남기기…" autocomplete="off">' +
                  '<button type="button" class="cm-cmt-save" id="cmCmtSave">저장</button>' +
                '</div>' +
              '</div>' +

              '<div class="cm-sec">' +
                '<div class="cm-sec-hd"><h3>상영 시간표 · 실시간 좌석</h3>' +
                  '<span class="cm-sum">' + visibleShows.length + '회 상영' + (totLeft ? (' · 잔여 ' + totLeft.toLocaleString() + '석') : '') + (soldCnt ? (' · 매진 ' + soldCnt) : '') + '</span>' +
                '</div>' +
                (days.length ? '<div class="cm-tabs" role="tablist">' + dayTabsHtml + '</div>' : '') +
                (filterChipsHtml ? '<div class="cm-filters">' + filterChipsHtml + '</div>' : '') +
                '<div class="cm-tgroups">' + tgroupsHtml + '</div>' +
              '</div>' +

              seatGuideHtml +
            '</div>' +
          '</div>';

        var cmRetry = document.getElementById("cmCritRetry");
        if (cmRetry) cmRetry.onclick = function () {
          var rIid = (info && info.imdbId) || (libFilm && libFilm.imdbId) || null;
          var rHint = { en: (info && info.en) || (libFilm && libFilm.en) || "", year: (info && info.year) || (libFilm && libFilm.year) || "" };
          loadCritOnce(rIid, rHint, true);
        };
        var closeBtn = document.getElementById("cmCloseBtn");
        if (closeBtn) closeBtn.onclick = function () { cmEl.hidden = true; };

        var fullBtn = document.getElementById("cmOpenFullDetail");
        if (fullBtn && tid) fullBtn.onclick = function () {
          openMobileDetail({ kind: libFilm ? "lib" : "tmdb", id: libFilm ? libFilm.id : null, tmdbId: tid, title: dispTitle, year: year, poster: poster });
        };

        var ovEl = document.getElementById("cmOv");
        if (ovEl) ovEl.onclick = function () { ovExpanded = !ovExpanded; ovEl.classList.toggle("open", ovExpanded); };

        Array.prototype.forEach.call(cmEl.querySelectorAll("[data-cmday]"), function (b) {
          b.onclick = function () { activeDay = b.getAttribute("data-cmday"); activeShowIdx = 0; paint(); };
        });
        Array.prototype.forEach.call(cmEl.querySelectorAll("[data-cmhouse]"), function (b) {
          b.onclick = function () { filterHouse = b.getAttribute("data-cmhouse") || ""; activeShowIdx = 0; paint(); };
        });
        Array.prototype.forEach.call(cmEl.querySelectorAll("[data-cmfmt]"), function (b) {
          b.onclick = function () { filterFmt = b.getAttribute("data-cmfmt") || ""; activeShowIdx = 0; paint(); };
        });
        Array.prototype.forEach.call(cmEl.querySelectorAll("[data-cmshow]"), function (b) {
          b.onclick = function () {
            activeShowIdx = parseInt(b.getAttribute("data-cmshow"), 10) || 0;
            paint();
          };
        });

        var svBtn = document.getElementById("cmOpenSeatView");
        if (svBtn) svBtn.onclick = function () {
          APP.pendingSeatHall = svBtn.getAttribute("data-hallid") || "imax-yongsan";
          cmEl.hidden = true;
          show("seatview");
        };

        var cmStars = document.getElementById("cmStars");
        if (cmStars) (function bindCmStars(box, savedScore) {
          var scoreTxt = document.getElementById("cmScNum");
          var touchVal = null, touchBlockUntil = 0;

          function paintVal(val, hoverMode) {
            var sts = box.querySelectorAll(".md-st");
            var activeIdx = hoverMode && val > 0 ? Math.min(4, Math.max(0, Math.ceil(val) - 1)) : -1;
            for (var i = 0; i < sts.length; i++) {
              var fill = val >= i + 1 ? 100 : (val >= i + 0.5 ? 50 : 0);
              var stops = sts[i].querySelectorAll("stop");
              if (stops.length >= 2) {
                stops[0].setAttribute("offset", fill + "%");
                stops[1].setAttribute("offset", fill + "%");
              }
              if (i === activeIdx) sts[i].setAttribute("data-cur", "1");
              else sts[i].removeAttribute("data-cur");
            }
            if (scoreTxt) {
              scoreTxt.textContent = val > 0 ? ("★ " + val.toFixed(1)) : "미평가";
            }
          }

          function valFromClientX(clientX) {
            var r = box.getBoundingClientRect();
            if (!r.width) return savedScore;
            var rel = (clientX - r.left) / r.width;
            if (rel <= 0.02) return 0;
            var raw = Math.ceil(Math.min(1, Math.max(0.05, rel)) * 10) / 2;
            return Math.max(0.5, Math.min(5, raw));
          }

          function commitScore(picked) {
            if (!APP.requireLogin("별점 평가")) {
              delete box.dataset.hover;
              paintVal(savedScore, false);
              return;
            }
            var nextSc = (savedScore === picked) ? 0 : picked;
            delete box.dataset.hover;
            paintVal(nextSc, false);
            ensureLibFilm().then(function (f) {
              APP.setScore(f.id, nextSc);
              paint();
            }).catch(function () {
              paintVal(savedScore, false);
            });
          }

          box.addEventListener("mousemove", function (e) {
            if (Date.now() < touchBlockUntil) return;
            var hit = e.target.closest && e.target.closest("[data-v]");
            if (!hit) return;
            box.dataset.hover = "1";
            paintVal(parseFloat(hit.getAttribute("data-v")), true);
          });

          box.addEventListener("mouseout", function (e) {
            if (e.relatedTarget && box.contains(e.relatedTarget)) return;
            delete box.dataset.hover;
            paintVal(savedScore, false);
          });

          box.addEventListener("touchstart", function (e) {
            if (!e.touches || !e.touches.length) return;
            touchBlockUntil = Date.now() + 700;
            box.dataset.hover = "1";
            touchVal = valFromClientX(e.touches[0].clientX);
            paintVal(touchVal, true);
          }, { passive: true });

          box.addEventListener("touchmove", function (e) {
            if (!e.touches || !e.touches.length) return;
            e.preventDefault();
            touchBlockUntil = Date.now() + 700;
            box.dataset.hover = "1";
            touchVal = valFromClientX(e.touches[0].clientX);
            paintVal(touchVal, true);
          }, { passive: false });

          box.addEventListener("touchend", function () {
            touchBlockUntil = Date.now() + 700;
            if (touchVal === null) return;
            var v = touchVal;
            touchVal = null;
            commitScore(v);
          });

          box.addEventListener("touchcancel", function () {
            touchVal = null;
            delete box.dataset.hover;
            paintVal(savedScore, false);
          });

          box.addEventListener("click", function (e) {
            if (Date.now() < touchBlockUntil) return;
            var hit = e.target.closest && e.target.closest("[data-v]");
            if (!hit) return;
            e.preventDefault();
            commitScore(parseFloat(hit.getAttribute("data-v")));
          });
        })(cmStars, sc);

        var clrSc = document.getElementById("cmClearSc");
        if (clrSc) clrSc.onclick = function () {
          if (!libFilm) return;
          APP.setScore(libFilm.id, 0);
          paint();
        };

        Array.prototype.forEach.call(cmEl.querySelectorAll("[data-cmst]"), function (b) {
          b.onclick = function () {
            if (!APP.requireLogin("관람 상태 저장")) return;
            var st = b.getAttribute("data-cmst");
            ensureLibFilm().then(function (f) {
              var r = APP.rec(f.id);
              r.status = (r.status === st) ? "" : st;
              if (typeof APP.persist === "function") APP.persist(f.id);
              APP.notify();
              paint();
            }).catch(function () {});
          };
        });

        var cmCmtIn = document.getElementById("cmCmtIn");
        if (cmCmtIn) cmCmtIn.addEventListener("input", function () { cmtDraft = cmCmtIn.value; });
        var cmCmtSave = document.getElementById("cmCmtSave");
        if (cmCmtSave) cmCmtSave.onclick = function () {
          if (!APP.requireLogin("코멘트 저장")) return;
          var txt = (cmCmtIn && cmCmtIn.value || "").trim();
          cmCmtSave.disabled = true; cmCmtSave.textContent = "저장 중…";
          ensureLibFilm().then(function (f) {
            var r = APP.rec(f.id);
            r.comment = txt;
            r.at = new Date().toISOString().slice(0, 10);
            cmtDraft = null;
            if (typeof APP.persist === "function") APP.persist(f.id);
            APP.notify();
            var fp = (typeof APP.flush === "function") ? APP.flush() : Promise.resolve();
            return fp.then(function () {
              if (seq !== cmModalSeq) return;
              cmCmtSave.disabled = false; cmCmtSave.textContent = "저장됨";
              setTimeout(function () { var b2 = document.getElementById("cmCmtSave"); if (b2) b2.textContent = "저장"; }, 1100);
            });
          }).catch(function () {
            cmCmtSave.disabled = false; cmCmtSave.textContent = "저장";
          });
        };
      }

      paint();
      if (!wasOpen) triggerOverlayAnim(cmEl);

      var idReady = tid
        ? Promise.resolve(tid)
        : (typeof APP.searchMovies === "function"
            ? APP.searchMovies(title.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim()).then(function (list) {
                return (list && list[0] && list[0].id) || 0;
              }).catch(function () { return 0; })
            : Promise.resolve(0));

      idReady.then(function (foundTid) {
        if (seq !== cmModalSeq) return;
        if (foundTid && !tid) {
          tid = foundTid;
          libFilm = APP.findByTmdb(tid);
        }
        if (!tid) { critDone = true; paint(); return; }
        var initIid = (curInfo && curInfo.imdbId) || (libFilm && libFilm.imdbId) || null;
        var initHint = { en: (curInfo && curInfo.en) || (libFilm && libFilm.en) || "", year: (curInfo && curInfo.year) || payload.year || "" };
        if (curInfo) {
          paint();
          loadCritOnce(initIid, initHint);
        } else if (typeof APP.preview === "function") {
          loadCritOnce(initIid, initHint);
          APP.preview(tid).then(function (detail) {
            if (seq !== cmModalSeq) return;
            if (detail) {
              curInfo = detail;
              paint();
              loadCritOnce(detail.imdbId || null, { en: detail.en || initHint.en, year: detail.year || initHint.year });
            }
          }).catch(function () {});
        } else {
          loadCritOnce(initIid, initHint);
        }
      });
    }

    window.__openCinemaModal = openCinemaModal;
    var cmElBg = document.getElementById("cinemaModal");
    if (cmElBg) cmElBg.addEventListener("click", function (e) {
      if (e.target === cmElBg) cmElBg.hidden = true;
    });

    /* ══ 시네마 스틸컷 라이트박스 뷰어 (#stillViewer) ══ */
    var svState = { urls: [], idx: 0, title: "", seq: 0, diorama: false, xray: false, dioramaInst: null };
    function disposeStillDiorama() {
      if (svState.dioramaInst) {
        try { svState.dioramaInst.dispose(); } catch (e) {}
        svState.dioramaInst = null;
      }
    }

    function svUpgradeUrl(u, size) {
      var s = String(u || "");
      if (s.indexOf("https://image.tmdb.org/t/p/") === 0) {
        return s.replace(/\/t\/p\/w\d+\//, "/t/p/" + (size || "w1280") + "/");
      }
      return s;
    }

    function closeStillViewer() {
      var el = document.getElementById("stillViewer");
      if (!el || el.hidden) return;
      disposeStillDiorama();
      svState.diorama = false;
      svState.xray = false;
      el.hidden = true;
      el.classList.remove("anim-in");
      el.innerHTML = "";
      svState.seq++;
    }
    window.__closeStillViewer = closeStillViewer;

    function renderStillViewer() {
      var el = document.getElementById("stillViewer");
      if (!el || !svState.urls.length) return;
      var total = svState.urls.length;
      var i = ((svState.idx % total) + total) % total;
      svState.idx = i;
      var rawUrl = svState.urls[i];
      var hdUrl = svUpgradeUrl(rawUrl, "w1280");
      var origUrl = svUpgradeUrl(rawUrl, "original");
      disposeStillDiorama();
      var seqNow = ++svState.seq;

      var stripHtml = total > 1
        ? '<div class="sv-foot"><div class="sv-strip" id="svStrip">' +
            svState.urls.map(function (u, idx) {
              return '<button type="button" class="sv-thumb" data-svidx="' + idx + '" aria-current="' + (idx === i) + '" aria-label="스틸컷 ' + (idx + 1) + '번">' +
                '<img src="' + mEsc(u) + '" alt="" loading="lazy">' +
              '</button>';
            }).join("") +
          '</div></div>'
        : '';

      el.innerHTML =
        '<div class="sv-hd">' +
          '<div class="sv-meta">' +
            (svState.title ? '<h2 class="sv-title">' + mEsc(svState.title) + '</h2>' : '<h2 class="sv-title">스틸컷</h2>') +
            '<span class="sv-cnt">' + (i + 1) + ' / ' + total + '</span>' +
          '</div>' +
          '<div class="sv-acts">' +
            '<button type="button" class="sv-d25-btn' + (svState.xray ? ' on' : '') + '" id="svXrayBtn" title="카메라 구도·소실점·조명 배치 역설계">' +
              '<span>' + (svState.xray ? 'X-Ray 닫기' : '미장센 X-Ray') + '</span>' +
            '</button>' +
            '<button type="button" class="sv-d25-btn' + (svState.diorama ? ' on' : '') + '" id="svD25Btn" title="브라우저 AI 깊이 추정 2.5D 디오라마">' +
              '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>' +
              '<span>' + (svState.diorama ? '2D 원본 보기' : '2.5D AI 디오라마') + '</span>' +
            '</button>' +
            '<a class="sv-orig" href="' + mEsc(origUrl) + '" target="_blank" rel="noopener" title="원본 고화질로 열기">' +
              '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>' +
              '<span>원본</span>' +
            '</a>' +
            '<button type="button" class="sv-close" id="svCloseBtn" aria-label="닫기">' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="sv-stage" id="svStage">' +
          '<button type="button" class="sv-nav prev" id="svPrev"' + (total <= 1 ? ' hidden' : '') + ' aria-label="이전 스틸컷">' +
            '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.5 18 8.5 12 14.5 6"/></svg>' +
          '</button>' +
          '<div class="sv-frame' + (svState.diorama ? ' is-d25' : (svState.xray ? ' is-xray' : '')) + '" id="svFrame">' +
            '<img id="svImg" src="' + mEsc(rawUrl) + '" alt="' + mEsc((svState.title || "영화") + " 스틸컷 " + (i + 1)) + '"' + ((svState.diorama || svState.xray) ? ' style="display:none"' : '') + '>' +
            (svState.xray ? '<div class="xr-mount" id="svXrayMount"><p style="color:#9ca3af;padding:28px;font-size:13px">미장센 · 조명 배치 분석 중…</p></div>' : '') +
            (svState.diorama
              ? '<div class="d25-mount" id="svD25Mount"></div>' +
                '<div class="d25-status" id="svD25Status">AI 깊이 모델 준비 중…</div>' +
                '<div class="d25-bar" id="svD25Bar" hidden>' +
                  '<label><span>입체 깊이</span><input type="range" id="d25Depth" min="10" max="115" value="48"></label>' +
                  '<label><span>달리 줌</span><input type="range" id="d25Dolly" min="-100" max="100" value="0"></label>' +
                  '<button type="button" class="d25-pill on" id="d25Drift">자동 무빙</button>' +
                  '<button type="button" class="d25-pill" id="d25Map">깊이 맵</button>' +
                '</div>'
              : '') +
          '</div>' +
          '<button type="button" class="sv-nav next" id="svNext"' + (total <= 1 ? ' hidden' : '') + ' aria-label="다음 스틸컷">' +
            '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9.5 18 15.5 12 9.5 6"/></svg>' +
          '</button>' +
        '</div>' +
        stripHtml;

      // 캐시된 썸네일(w780)을 0ms로 먼저 띄우고 뒤에서 고화질(w1280)로 끊김 없이 교체
      if (hdUrl && hdUrl !== rawUrl) {
        var hi = new Image();
        hi.onload = function () {
          if (svState.seq !== seqNow) return;
          var im = document.getElementById("svImg");
          if (im) im.src = hdUrl;
        };
        hi.src = hdUrl;
      }
      // 인접 스틸컷 미리 예열
      if (total > 1) {
        var nxtU = svUpgradeUrl(svState.urls[(i + 1) % total], "w1280");
        var prvU = svUpgradeUrl(svState.urls[(i - 1 + total) % total], "w1280");
        var p1 = new Image(); p1.src = nxtU;
        var p2 = new Image(); p2.src = prvU;
      }

      var cBtn = document.getElementById("svCloseBtn");
      if (cBtn) cBtn.onclick = closeStillViewer;
      var xBtn = document.getElementById("svXrayBtn");
      if (xBtn) xBtn.onclick = function (ev) {
        ev.stopPropagation();
        svState.xray = !svState.xray;
        if (svState.xray) svState.diorama = false;
        renderStillViewer();
      };
      var dBtn = document.getElementById("svD25Btn");
      if (dBtn) dBtn.onclick = function (ev) {
        ev.stopPropagation();
        svState.diorama = !svState.diorama;
        if (svState.diorama) svState.xray = false;
        renderStillViewer();
      };
      if (svState.xray) {
        var xm = document.getElementById("svXrayMount");
        if (xm) {
          import("/xray.js?v=384").then(function (mod) {
            if (svState.seq !== seqNow) return;
            return mod.mountStillXray(xm, hdUrl || rawUrl);
          }).catch(function () {
            if (svState.seq === seqNow && xm) xm.innerHTML = '<p style="color:#f87171;padding:24px;font-size:13px">미장센 X-Ray 분석에 실패했습니다.</p>';
          });
        }
      }
      if (svState.diorama) {
        var mountEl = document.getElementById("svD25Mount");
        var stEl = document.getElementById("svD25Status");
        var barEl = document.getElementById("svD25Bar");
        if (mountEl) {
          import("/diorama25d.js?v=384").then(function (mod) {
            if (svState.seq !== seqNow) return;
            var _aiModelCached = false;
            if (typeof caches !== "undefined" && caches.open) {
              caches.open("transformers-cache").then(function (c) { return c.keys(); }).then(function (ks) {
                _aiModelCached = !!(ks && ks.some(function (r) { return String(r.url || "").indexOf("depth-anything") >= 0; }));
              }).catch(function () {});
            }
            return mod.mountStillDiorama(mountEl, hdUrl || rawUrl, {
              onStatus: function (msg) {
                if (svState.seq !== seqNow || !stEl) return;
                var txt = String(msg || "");
                if (_aiModelCached && txt.indexOf("다운로드") >= 0) {
                  txt = txt.replace("AI 깊이 모델 다운로드 중…", "캐시된 AI 모델 불러오는 중… (재다운로드 없음)");
                }
                stEl.textContent = txt; stEl.hidden = false;
              },
              onDollyChange: function (dv) { var dl = document.getElementById("d25Dolly"); if (dl) dl.value = String(Math.round(dv * 100)); },
              onReady: function (info) {
                if (svState.seq !== seqNow) return;
                var im0 = document.getElementById("svImg");
                if (im0) im0.style.display = "none";
                if (stEl) {
                  stEl.textContent = info.mode === "ai"
                    ? ("AI 깊이 추론 완료 (" + String(info.device || "wasm").toUpperCase() + ") · 마우스/드래그 회전 · 휠 달리 줌")
                    : "경량 깊이 모드 · 마우스/드래그 회전 · 휠 달리 줌";
                  setTimeout(function () { if (svState.seq === seqNow && stEl) stEl.classList.add("fade"); }, 2600);
                }
                if (barEl) barEl.hidden = false;
              }
            });
          }).then(function (inst) {
            if (!inst) return;
            if (svState.seq !== seqNow) { try { inst.dispose(); } catch (e) {} return; }
            svState.dioramaInst = inst;
            var dp = document.getElementById("d25Depth");
            if (dp) dp.oninput = function () { inst.setDepthScale(Number(dp.value) / 100); };
            var dl = document.getElementById("d25Dolly");
            if (dl) dl.oninput = function () { inst.setDolly(Number(dl.value) / 100); };
            var dr = document.getElementById("d25Drift");
            if (dr) dr.onclick = function (ev) { ev.stopPropagation(); var on = !dr.classList.contains("on"); dr.classList.toggle("on", on); inst.setAutoDrift(on); };
            var mp = document.getElementById("d25Map");
            if (mp) mp.onclick = function (ev) { ev.stopPropagation(); var on = !mp.classList.contains("on"); mp.classList.toggle("on", on); inst.setShowDepth(on); };
          }).catch(function (err) {
            if (svState.seq === seqNow && stEl) stEl.textContent = "2.5D 디오라마 초기화 실패: " + ((err && err.message) || "오류");
          });
        }
      }
      var pBtn = document.getElementById("svPrev");
      if (pBtn) pBtn.onclick = function (ev) { ev.stopPropagation(); svState.idx--; renderStillViewer(); };
      var nBtn = document.getElementById("svNext");
      if (nBtn) nBtn.onclick = function (ev) { ev.stopPropagation(); svState.idx++; renderStillViewer(); };

      var strip = document.getElementById("svStrip");
      if (strip) {
        Array.prototype.forEach.call(strip.querySelectorAll("[data-svidx]"), function (b) {
          b.onclick = function (ev) {
            ev.stopPropagation();
            var idxN = parseInt(b.getAttribute("data-svidx"), 10);
            if (!isNaN(idxN) && idxN !== svState.idx) { svState.idx = idxN; renderStillViewer(); }
          };
        });
        var curTh = strip.querySelector('[aria-current="true"]');
        if (curTh && curTh.scrollIntoView) {
          try { curTh.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); } catch (_) {}
        }
      }

      var stg = document.getElementById("svStage");
      if (stg) {
        stg.onclick = function (ev) {
          if (ev.target === stg) closeStillViewer();
        };
        var tsx = 0, tsy = 0, swiping = false;
        stg.addEventListener("touchstart", function (ev) {
          if (!ev.touches || ev.touches.length !== 1) return;
          tsx = ev.touches[0].clientX; tsy = ev.touches[0].clientY; swiping = true;
        }, { passive: true });
        stg.addEventListener("touchend", function (ev) {
          if (!swiping || !ev.changedTouches || !ev.changedTouches.length) return;
          swiping = false;
          var dx = ev.changedTouches[0].clientX - tsx;
          var dy = ev.changedTouches[0].clientY - tsy;
          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.15 && total > 1) {
            svState.idx += (dx < 0 ? 1 : -1);
            renderStillViewer();
          } else if (dy > 78 && Math.abs(dy) > Math.abs(dx) * 1.4) {
            closeStillViewer();
          }
        }, { passive: true });
      }
    }

    window.__openStillViewer = function (urls, startIdx, title) {
      var list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
      if (!list.length) return;
      var el = document.getElementById("stillViewer");
      if (!el) return;
      var wasOpen = !el.hidden;
      svState.urls = list;
      svState.idx = Math.max(0, Math.min(list.length - 1, parseInt(startIdx, 10) || 0));
      svState.title = title || "";
      el.hidden = false;
      renderStillViewer();
      if (!wasOpen) {
        el.classList.remove("anim-in");
        void el.offsetWidth;
        el.classList.add("anim-in");
      }
    };

    /* ══ 기분 문장 → 맞춤 영화 추천 모달 (#moodModal) ══ */
    var moodState = {
      text: "",
      salt: 0,
      seq: 0,
      excludeWatched: true,
      loading: false,
      error: "",
      tags: [],
      summary: "",
      items: []
    };

    function resolveMoodCuratedItem(item, a, colMap) {
      var yr = item.year || 0, ko = item.ko || "", en = item.en || "", tid = item.tmdbId || 0, lang = item.lang || "";
      var ck = ko + "|" + yr + (lang ? ("|" + lang) : "");
      var cached = mHomeCurStore[ck];
      if (cached && cached.id && cached.poster_path && cached.vote_average > 0) {
        return Promise.resolve({
          id: cached.id, title: cached.title || ko, original_title: cached.original_title || en,
          release_date: cached.release_date || (yr + "-01-01"),
          poster_path: cached.poster_path, vote_average: cached.vote_average,
          genre_ids: cached.genre_ids || [], overview: cached.overview || "",
          original_language: lang, _moodFit: item.fit || 1, _moodReason: item.reason || ""
        });
      }
      if (tid && a) {
        return retry(function () { return tmdb("/movie/" + tid, a, ""); }, 1).then(function (d) {
          if (!d || !d.id || !d.poster_path) return null;
          var norm = {
            id: d.id,
            title: (APP.hasHangul && APP.hasHangul(d.title)) ? d.title : (ko || d.title || d.original_title),
            original_title: d.original_title || en || "",
            release_date: d.release_date || (yr + "-01-01"),
            poster_path: d.poster_path,
            vote_average: d.vote_average || 0,
            genre_ids: Array.isArray(d.genres) ? d.genres.map(function (g) { return g.id; }) : [],
            overview: d.overview || "",
            original_language: d.original_language || lang
          };
          mHomeCurStore[ck] = Object.assign({ _ts: Date.now() }, norm);
          return Object.assign({}, norm, { _moodFit: item.fit || 1, _moodReason: item.reason || "" });
        }).catch(function () { return null; });
      }
      var srv = colMap && (colMap[ko + "|" + yr] || colMap[ko + "|" + (yr + 1)] || colMap[ko + "|" + (yr - 1)]);
      if (srv && srv[0] && a) {
        return retry(function () { return tmdb("/movie/" + srv[0], a, ""); }, 1).then(function (d) {
          if (!d || !d.id) return null;
          var pp = d.poster_path || srv[1];
          if (!pp) return null;
          var norm = {
            id: d.id, title: ko || d.title, original_title: d.original_title || en,
            release_date: d.release_date || ((srv[2] || yr) + "-01-01"),
            poster_path: pp, vote_average: d.vote_average || 0,
            genre_ids: Array.isArray(d.genres) ? d.genres.map(function (g) { return g.id; }) : [],
            overview: d.overview || "", original_language: d.original_language || lang
          };
          mHomeCurStore[ck] = Object.assign({ _ts: Date.now() }, norm);
          return Object.assign({}, norm, { _moodFit: item.fit || 1, _moodReason: item.reason || "" });
        }).catch(function () { return null; });
      }
      if (!a) return Promise.resolve(null);
      var qStr = (lang === "ko" || !en) ? ko : en;
      return retry(function () {
        return tmdb("/search/movie", a, "&query=" + encodeURIComponent(qStr) + "&include_adult=false" + (yr ? ("&primary_release_year=" + yr) : ""));
      }, 1).then(function (r) {
        var list = (r && r.results) || [];
        var hit = list.filter(function (m) {
          if (!m || !m.id || !m.poster_path) return false;
          var my = parseInt(String(m.release_date || "").slice(0, 4), 10) || 0;
          return !my || !yr || Math.abs(my - yr) <= 2;
        })[0] || null;
        if (!hit) return null;
        var norm = {
          id: hit.id,
          title: (APP.hasHangul && APP.hasHangul(hit.title)) ? hit.title : (ko || hit.title || hit.original_title),
          original_title: hit.original_title || en || "",
          release_date: hit.release_date || (yr + "-01-01"),
          poster_path: hit.poster_path, vote_average: hit.vote_average || 0,
          genre_ids: hit.genre_ids || [], overview: hit.overview || "",
          original_language: hit.original_language || lang
        };
        mHomeCurStore[ck] = Object.assign({ _ts: Date.now() }, norm);
        return Object.assign({}, norm, { _moodFit: item.fit || 1, _moodReason: item.reason || "" });
      }).catch(function () { return null; });
    }

    function renderMoodModal() {
      var mm = document.getElementById("moodModal");
      if (!mm || mm.hidden) return;
      var sh = ensureShell(mm, "ms-shell");

      var tagsHtml = moodState.tags.length
        ? '<div class="mood-tags">' + moodState.tags.map(function (t) { return '<span class="mood-tag">' + mEsc(t) + '</span>'; }).join("") + '</div>'
        : '';

      var bodyInner = "";
      if (moodState.loading) {
        var sks = "";
        for (var k = 0; k < 10; k++) {
          sks += '<div class="mcard-skel" style="flex:none;width:100%;max-width:none"><div class="sk-post"></div><div class="sk-l1"></div><div class="sk-l2"></div></div>';
        }
        bodyInner =
          (tagsHtml || moodState.summary ? '<div class="mood-meta-bar">' + tagsHtml + (moodState.summary ? '<p class="mood-sum">' + mEsc(moodState.summary) + '</p>' : '') + '</div>' : '') +
          '<div class="mood-grid">' + sks + '</div>';
      } else if (moodState.error) {
        bodyInner = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#9a9aa6">' + mEsc(moodState.error) + '</p>';
      } else if (moodState.items.length) {
        bodyInner =
          '<div class="mood-meta-bar">' +
            tagsHtml +
            (moodState.summary ? '<p class="mood-sum">' + mEsc(moodState.summary) + '</p>' : '') +
            '<div class="mood-ctrls">' +
              '<label class="mood-chk"><input type="checkbox" id="moodExWatched"' + (moodState.excludeWatched ? ' checked' : '') + '> 이미 본 영화 제외</label>' +
              '<button type="button" class="mood-reroll" id="moodRerollBtn">다른 조합 ↻</button>' +
            '</div>' +
          '</div>' +
          '<div class="mood-grid">' +
            moodState.items.map(function (it, idx) {
              return '<button type="button" class="mood-card" data-moodidx="' + idx + '">' +
                '<div class="mood-post">' +
                  (it.poster ? '<img src="' + mEsc(it.poster) + '" alt="' + mEsc(it.title) + '" loading="' + (idx < 6 ? 'eager' : 'lazy') + '" decoding="async" referrerpolicy="no-referrer" onerror="window.__mImgErr(this)">' : '') +
                '</div>' +
                '<span class="mood-t">' + mEsc(it.title) + '</span>' +
                '<span class="mood-r' + (it.dimRate ? ' dim' : '') + '">' + mEsc(it.rateText) + (it.year ? ' · ' + mEsc(it.year) : '') + '</span>' +
                (it.why ? '<span class="mood-why">' + mEsc(it.why) + '</span>' : '') +
              '</button>';
            }).join("") +
          '</div>';
      } else {
        bodyInner = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#9a9aa6">조건에 맞는 작품을 찾지 못했습니다. 문장을 조금 바꿔 다시 시도해 보세요.</p>';
      }

      sh.innerHTML =
        '<div class="mover-hd">' +
          '<button type="button" class="mover-back" id="moodBackBtn" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
          '<h2>기분 맞춤 추천</h2>' +
          (moodState.items.length ? '<span class="mover-cnt">' + moodState.items.length + '편</span>' : '') +
        '</div>' +
        '<div class="mood-body">' +
          '<form class="mood-row" id="moodModalForm">' +
            '<input type="text" class="mood-in" id="moodModalIn" maxlength="160" autocomplete="off" value="' + mEsc(moodState.text) + '" placeholder="지금 기분이나 상황을 한 문장으로 적어 보세요">' +
            '<button type="submit" class="mood-go">찾기</button>' +
          '</form>' +
          '' +
          bodyInner +
        '</div>';

      var bk = document.getElementById("moodBackBtn");
      if (bk) bk.onclick = function () { mm.hidden = true; mm.classList.remove("anim-in"); };

      var mf = document.getElementById("moodModalForm");
      if (mf) mf.onsubmit = function (ev) {
        ev.preventDefault();
        var inp = document.getElementById("moodModalIn");
        var v = inp ? inp.value.trim() : "";
        if (v.length >= 1) runMoodRecommend(v, 0);
      };

      function bindModalMoodChips() {
        Array.prototype.forEach.call(sh.querySelectorAll("[data-mex]"), function (b) {
          b.onclick = function () {
            var v = b.getAttribute("data-mex") || "";
            if (v) runMoodRecommend(v, 0);
          };
        });
        var shufB = sh.querySelector("[data-mood-shuf]");
        if (shufB) shufB.onclick = function () {
          window.__moodChipPage = ((window.__moodChipPage || 0) + 1) % 3;
          var mmc = document.getElementById("modalMoodChips");
          if (mmc && typeof window.__renderMoodChipsHtml === "function") {
            mmc.innerHTML = window.__renderMoodChipsHtml("data-mex");
            bindModalMoodChips();
          }
        };
      }
      bindModalMoodChips();

      var chk = document.getElementById("moodExWatched");
      if (chk) chk.onchange = function () {
        moodState.excludeWatched = !!chk.checked;
        runMoodRecommend(moodState.text, moodState.salt);
      };

      var rr = document.getElementById("moodRerollBtn");
      if (rr) rr.onclick = function () {
        runMoodRecommend(moodState.text, moodState.salt + 1);
      };

      Array.prototype.forEach.call(sh.querySelectorAll("[data-moodidx]"), function (b) {
        b.onclick = function () {
          var i = parseInt(b.getAttribute("data-moodidx"), 10);
          if (!isNaN(i) && moodState.items[i]) openMobileDetail(moodState.items[i]);
        };
      });
    }

    function runMoodRecommend(text, salt) {
      var clean = String(text || "").trim();
      if (clean.length < 1) return;
      window.__moodLastText = clean;
      var hi = document.getElementById("homeMoodIn");
      if (hi) hi.value = clean;

      var seq = ++moodState.seq;
      moodState.text = clean;
      moodState.salt = salt || 0;
      moodState.loading = true;
      moodState.error = "";
      moodState.items = [];
      renderMoodModal();

      var exIds = [];
      if (moodState.excludeWatched) {
        (APP.library || []).forEach(function (f) {
          var tid = APP.tmdbIdOf(f.id);
          if (tid && APP.score(f.id) > 0) exIds.push(tid);
        });
      }

      fetch("/api/mood-recommend", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, salt: moodState.salt, exclude_ids: exIds.slice(0, 500) })
      }).then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, d: d }; });
      }).then(function (res) {
        if (seq !== moodState.seq) return;
        if (!res.ok || !res.d || !res.d.ok) {
          moodState.loading = false;
          moodState.error = (res.d && res.d.error) || "추천을 불러오지 못했습니다.";
          renderMoodModal();
          return;
        }
        var data = res.d;
        moodState.tags = data.tags || [];
        moodState.summary = data.summary || "";
        renderMoodModal();

        var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
        var a = key.length >= 20 ? auth(key) : null;
        var discPage = 1 + ((moodState.salt || 0) % 3);

        var directList = Array.isArray(data.direct_items) ? data.direct_items : [];
        var colProm = directList.length ? Promise.resolve({}) : loadColPostersOnce(450);
        var discProm = (!directList.length && a && data.discover && typeof APP.popular === "function")
          ? APP.popular(discPage, data.discover).catch(function () { return []; })
          : Promise.resolve([]);

        return Promise.all([colProm, discProm]).then(function (pair) {
          if (seq !== moodState.seq) return;
          var colMap = pair[0] || {};
          var discList = pair[1] || [];
          var curList = (data.curated || []).slice(0, 12);

          return Promise.all(curList.map(function (c) {
            return resolveMoodCuratedItem(c, a, colMap);
          })).then(function (resolvedCur) {
            if (seq !== moodState.seq) return;
            saveHomeCurStore();

            var prof = APP.tasteProfile();
            var exSet = {};
            exIds.forEach(function (id) { exSet[id] = 1; });
            var seen = {}, merged = [];

            function pushCand(m, isCurated) {
              if (!m || !m.id || !m.poster_path || seen[m.id]) return;
              if (moodState.excludeWatched && exSet[m.id]) return;
              seen[m.id] = 1;
              var pr = APP.predictScore(m, prof);
              var yr = String(m.release_date || "").slice(0, 4);
              var lbl = yr ? yr + "년" : "상세 보기";
              if (pr.score > 0) {
                if (pr.isMine) lbl = "★ " + pr.score.toFixed(1);
                else if (pr.personalized) lbl = "예상 ★ " + pr.score.toFixed(1);
                else lbl = "평균 ★ " + pr.score.toFixed(1);
              }
              var fitBonus = isCurated ? (3.4 + Math.min(3.5, (m._moodFit || 1) * 0.42)) : 1.2;
              var tasteBonus = (pr.score || 3.4) * 0.65;
              var jitter = (seededHash(m.id, moodState.salt * 97 + 13) - 0.5) * (moodState.salt > 0 ? 1.1 : 0.2);
              var why = m._moodReason || (
                pr.personalized && pr.reasons && pr.reasons.length
                  ? pr.reasons[0]
                  : (moodState.tags.slice(0, 2).join(" · ") + " 분위기와 잘 맞는 작품")
              );
              merged.push({
                _rank: fitBonus + tasteBonus + jitter,
                kind: "tmdb", id: null, tmdbId: m.id, rawTmdb: m,
                title: m.title || m.original_title || "", year: yr, dir: "",
                poster: IMG + "w342" + m.poster_path,
                overview: m.overview || "", score: pr.isMine ? pr.score : 0,
                predScore: pr.score || 0,
                rateText: lbl,
                dimRate: !(pr.score > 0 && (pr.isMine || pr.personalized)),
                why: why
              });
            }

            (directList || []).forEach(function (m) { pushCand(m, true); });
            (resolvedCur || []).forEach(function (m) { pushCand(m, true); });
            (discList || []).slice(0, 14).forEach(function (m) { pushCand(m, false); });

            merged.sort(function (x, y) { return y._rank - x._rank; });
            moodState.items = merged.slice(0, 15);
            moodState.loading = false;
            renderMoodModal();
          });
        });
      }).catch(function () {
        if (seq !== moodState.seq) return;
        moodState.loading = false;
        moodState.error = "서버와 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
        renderMoodModal();
      });
    }

    window.__openMoodModal = function (initialText) {
      var mm = document.getElementById("moodModal");
      if (!mm) return;
      var wasOpen = !mm.hidden;
      mm.hidden = false;
      bringModalToFront(mm);
      mm.scrollTop = 0;
      if (!wasOpen) triggerOverlayAnim(mm);
      if (initialText && String(initialText).trim().length >= 1) {
        runMoodRecommend(initialText, 0);
      } else {
        renderMoodModal();
        setTimeout(function () { var inp = document.getElementById("moodModalIn"); if (inp) inp.focus(); }, 60);
      }
    };

    /* ══ 최근 이슈 영화 실시간 톡 (#talkModal: 허브 + SSE 실시간 방) ══ */
    var talkState = {
      view: "hub",            // "hub" | "room"
      hubRooms: [],
      onlineTotal: 0,
      hubFilter: "",
      hubSearchHits: null,
      hubSearching: false,
      room: null,             // { tmdbId, title, poster_path, year }
      messages: [],
      online: 0,
      msgCount: 0,
      loading: false,
      sending: false,
      spoiler: false,
      revealed: {},           // msgId -> true
      unreadNew: 0,
      es: null,
      esSeq: 0
    };

    function closeTalkStream() {
      talkState.esSeq++;
      if (talkState.es) {
        try { talkState.es.close(); } catch (e) {}
        talkState.es = null;
      }
    }

    function closeTalkModal() {
      closeTalkStream();
      var tm = document.getElementById("talkModal");
      if (tm) {
        tm.hidden = true;
        tm.classList.remove("anim-in");
      }
    }
    window.__closeTalkModal = closeTalkModal;

    function talkRelTime(iso) {
      if (!iso) return "";
      var t = Date.parse(iso);
      if (isNaN(t)) return "";
      var diff = Math.max(0, Math.floor((Date.now() - t) / 1000));
      if (diff < 45) return "방금";
      if (diff < 3600) return Math.floor(diff / 60) + "분 전";
      if (diff < 86400) return Math.floor(diff / 3600) + "시간 전";
      var d = new Date(t);
      return (d.getMonth() + 1) + "/" + d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    }

    function talkPosterUrl(p) {
      if (!p) return "";
      var s = String(p);
      if (s.indexOf("http") === 0) return s;
      if (s.charAt(0) === "/") return IMG + "w185" + s;
      return "";
    }

    function getIssueMovieList() {
      var seen = {}, out = [];
      function addArr(arr) {
        (arr || []).forEach(function (m) {
          if (!m || !m.id || !m.poster_path || seen[m.id]) return;
          seen[m.id] = 1;
          out.push({
            tmdbId: m.id,
            title: m.title || m.original_title || "",
            poster_path: m.poster_path,
            year: String(m.release_date || "").slice(0, 4)
          });
        });
      }
      addArr(ctx.getNowPlayingCache());
      addArr(ctx.getTrendingCache());
      if (out.length < 12) addArr(ctx.getMostRatedCache());
      return out.slice(0, 24);
    }

    function fetchTalkHubRooms() {
      return fetch("/api/talk/rooms", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.ok) {
            talkState.hubRooms = Array.isArray(d.rooms) ? d.rooms : [];
            talkState.onlineTotal = Number(d.online_total) || 0;
            if (talkState.view === "hub") renderTalkModal();
          }
        })
        .catch(function () {});
    }

    function renderTalkMessagesOnly(forceBottom) {
      var feed = document.getElementById("talkFeed");
      var cntEl = document.getElementById("talkRoomStatus");
      if (cntEl) {
        cntEl.innerHTML = '<span class="live-dot" aria-hidden="true"></span>실시간 · ' + Math.max(1, talkState.online || 1) + '명 참여 중';
      }
      if (!feed) return;
      var wasNearBottom = forceBottom || (feed.scrollHeight - feed.scrollTop - feed.clientHeight < 90);

      if (talkState.loading && !talkState.messages.length) {
        feed.innerHTML = '<div class="talk-empty">실시간 톡을 불러오는 중…</div>';
        return;
      }
      if (!talkState.messages.length) {
        feed.innerHTML =
          '<div class="talk-empty">' +
            '<b>아직 대화가 없습니다</b>' +
            '《' + mEsc((talkState.room && talkState.room.title) || "이 영화") + '》에 대한 첫 감상을 남겨 보세요.' +
          '</div>';
        return;
      }

      feed.innerHTML = talkState.messages.map(function (m) {
        var isMine = !!m.mine || (APP.me && APP.me.id && Number(m.user_id) === Number(APP.me.id));
        var isSpoil = !!m.spoiler && !talkState.revealed[m.id];
        var bodyHtml = isSpoil
          ? '<button type="button" class="talk-spoil-btn" data-reveal="' + m.id + '">스포일러가 포함된 메시지 · 눌러서 보기</button>'
          : '<div class="talk-bubble">' + mEsc(m.body) + '</div>';
        return '<div class="talk-msg' + (isMine ? ' mine' : '') + '">' +
          '<div class="talk-msg-hd">' +
            (m.user_id && !isMine ? '<button type="button" class="talk-who-btn" data-tuid="' + m.user_id + '" title="프로필 및 취향 궁합 보기">' + mEsc(m.nickname || "시네필") + '</button>' : '<b>' + mEsc(m.nickname || "시네필") + '</b>') +
            (m.score > 0 ? '<span class="talk-score-pill">★ ' + Number(m.score).toFixed(1) + '</span>' : '') +
            '<span>' + mEsc(talkRelTime(m.created_at)) + '</span>' +
            (isMine ? '<button type="button" class="talk-del" data-tdel="' + m.id + '" title="삭제">삭제</button>' : '') +
          '</div>' +
          bodyHtml +
        '</div>';
      }).join("");

      Array.prototype.forEach.call(feed.querySelectorAll("[data-tuid]"), function (b) {
        b.onclick = function () {
          var tuid = parseInt(b.getAttribute("data-tuid"), 10);
          if (tuid && typeof window.__openUserProfile === "function") window.__openUserProfile(tuid);
        };
      });
      Array.prototype.forEach.call(feed.querySelectorAll("[data-reveal]"), function (b) {
        b.onclick = function () {
          talkState.revealed[b.getAttribute("data-reveal")] = 1;
          renderTalkMessagesOnly(false);
        };
      });
      Array.prototype.forEach.call(feed.querySelectorAll("[data-tdel]"), function (b) {
        b.onclick = function () {
          var mid = parseInt(b.getAttribute("data-tdel"), 10);
          if (!mid || !talkState.room) return;
          b.disabled = true;
          fetch("/api/talk/" + talkState.room.tmdbId + "/messages/" + mid, {
            method: "DELETE",
            credentials: "same-origin"
          }).then(function (r) {
            if (r.ok) {
              talkState.messages = talkState.messages.filter(function (x) { return x.id !== mid; });
              renderTalkMessagesOnly(false);
            }
          }).catch(function () {});
        };
      });

      var jmp = document.getElementById("talkJumpBtn");
      if (wasNearBottom) {
        feed.scrollTop = feed.scrollHeight;
        talkState.unreadNew = 0;
        if (jmp) jmp.hidden = true;
      } else if (jmp && talkState.unreadNew > 0) {
        jmp.textContent = "새 메시지 " + talkState.unreadNew + " ↓";
        jmp.hidden = false;
      }
    }

    function renderTalkModal() {
      var tm = document.getElementById("talkModal");
      if (!tm || tm.hidden) return;
      var sh = ensureShell(tm, "talk-shell");

      if (talkState.view === "hub") {
        function renderTalkHubResults() {
          var resEl = document.getElementById("talkHubResults");
          var cntEl = document.getElementById("talkHubLiveCnt");
          if (cntEl) cntEl.textContent = talkState.onlineTotal > 0 ? (talkState.onlineTotal + "명 참여 중") : "LIVE";
          if (!resEl) return;

          var q = (talkState.hubFilter || "").trim().toLowerCase();
          var roomByTid = {};
          talkState.hubRooms.forEach(function (r) { roomByTid[r.tmdb_id] = r; });

          var activeFiltered = talkState.hubRooms.filter(function (r) {
            return !q || String(r.title || "").toLowerCase().indexOf(q) >= 0 || String(r.last_body || "").toLowerCase().indexOf(q) >= 0;
          });
          var issueList = getIssueMovieList().filter(function (m) {
            return !q || String(m.title || "").toLowerCase().indexOf(q) >= 0;
          });

          var activeHtml = "";
          if (activeFiltered.length) {
            activeHtml =
              '<div>' +
                '<div class="talk-sec-hd"><h3>지금 대화가 오가는 톡방</h3><span>' + activeFiltered.length + '개 방</span></div>' +
                '<div class="talk-active-list">' +
                  activeFiltered.slice(0, 12).map(function (r, idx) {
                    var pUrl = talkPosterUrl(r.poster_path);
                    return '<button type="button" class="talk-room-row" data-tactive="' + idx + '">' +
                      (pUrl ? '<img class="talk-room-post" src="' + mEsc(pUrl) + '" alt="" loading="lazy">' : '<span class="talk-room-post"></span>') +
                      '<div class="talk-room-info">' +
                        '<div class="talk-room-top">' +
                          '<b>' + mEsc(r.title || ("영화 #" + r.tmdb_id)) + '</b>' +
                          (r.online > 0 ? '<span class="talk-live-pill"><span class="live-dot" style="width:5px;height:5px"></span>' + r.online + '명</span>' : '') +
                        '</div>' +
                        (r.last_body
                          ? '<div class="talk-room-prev">' + mEsc((r.last_nick ? r.last_nick + ": " : "") + r.last_body) + '</div>'
                          : '<div class="talk-room-prev">지금 입장해 첫 대화를 시작해 보세요</div>') +
                        '<div class="talk-room-sub">메시지 ' + (r.msg_count || 0) + '개' + (r.last_at ? ' · ' + talkRelTime(r.last_at) : '') + '</div>' +
                      '</div>' +
                    '</button>';
                  }).join("") +
                '</div>' +
              '</div>';
          }

          var searchHitsHtml = "";
          if (talkState.hubSearching) {
            searchHitsHtml = '<p class="md-ov" style="color:#8e8e9c;font-size:12.5px">TMDB에서 영화를 찾는 중…</p>';
          } else if (Array.isArray(talkState.hubSearchHits) && talkState.hubSearchHits.length) {
            searchHitsHtml =
              '<div>' +
                '<div class="talk-sec-hd"><h3>검색된 영화 톡방 바로 열기</h3><span>' + talkState.hubSearchHits.length + '편</span></div>' +
                '<div class="talk-issue-grid">' +
                  talkState.hubSearchHits.slice(0, 9).map(function (m, idx) {
                    var pUrl = talkPosterUrl(m.poster_path);
                    var meta = roomByTid[m.id];
                    return '<button type="button" class="talk-issue-card" data-tsearch="' + idx + '">' +
                      (pUrl ? '<img src="' + mEsc(pUrl) + '" alt="" loading="lazy">' : '<img src="" alt="" style="visibility:hidden">') +
                      '<div class="talk-issue-meta">' +
                        '<b>' + mEsc(m.title || m.original_title || "") + '</b>' +
                        '<span>' + (meta && meta.msg_count ? ("톡 " + meta.msg_count + "개") : (String(m.release_date || "").slice(0, 4) || "톡방 열기")) + '</span>' +
                      '</div>' +
                    '</button>';
                  }).join("") +
                '</div>' +
              '</div>';
          } else if (Array.isArray(talkState.hubSearchHits) && !talkState.hubSearchHits.length) {
            searchHitsHtml = '<p class="md-ov" style="color:#8e8e9c;font-size:12.5px">일치하는 영화를 찾지 못했습니다. 다른 제목으로 검색해 보세요.</p>';
          }

          var issueHtml =
            '<div>' +
              '<div class="talk-sec-hd"><h3>최근 이슈 · 극장 화제작</h3><span>눌러서 실시간 톡 입장</span></div>' +
              (issueList.length
                ? '<div class="talk-issue-grid">' +
                    issueList.map(function (m, idx) {
                      var pUrl = talkPosterUrl(m.poster_path);
                      var meta = roomByTid[m.tmdbId];
                      var subTxt = meta && meta.online > 0
                        ? ("실시간 " + meta.online + "명 · 톡 " + (meta.msg_count || 0))
                        : (meta && meta.msg_count > 0 ? ("톡 " + meta.msg_count + "개") : (m.year ? m.year + "년 · 톡 열기" : "톡 열기"));
                      return '<button type="button" class="talk-issue-card" data-tissue="' + idx + '">' +
                        (pUrl ? '<img src="' + mEsc(pUrl) + '" alt="" loading="lazy">' : '') +
                        '<div class="talk-issue-meta">' +
                          '<b>' + mEsc(m.title) + '</b>' +
                          '<span>' + mEsc(subTxt) + '</span>' +
                        '</div>' +
                      '</button>';
                    }).join("") +
                  '</div>'
                : '<p class="md-ov" style="color:#8e8e9c;font-size:13px">일치하는 화제작이 없습니다. 위 검색창에서 찾기 버튼을 눌러 원하는 영화 톡방을 바로 열어 보세요.</p>') +
            '</div>';

          resEl.innerHTML = searchHitsHtml + activeHtml + issueHtml;

          Array.prototype.forEach.call(resEl.querySelectorAll("[data-tactive]"), function (b) {
            b.onclick = function () {
              var r = activeFiltered[parseInt(b.getAttribute("data-tactive"), 10)];
              if (r) openTalkRoom({ tmdbId: r.tmdb_id, title: r.title, poster_path: r.poster_path, year: "" });
            };
          });
          Array.prototype.forEach.call(resEl.querySelectorAll("[data-tissue]"), function (b) {
            b.onclick = function () {
              var m = issueList[parseInt(b.getAttribute("data-tissue"), 10)];
              if (m) openTalkRoom(m);
            };
          });
          Array.prototype.forEach.call(resEl.querySelectorAll("[data-tsearch]"), function (b) {
            b.onclick = function () {
              var h = (talkState.hubSearchHits || [])[parseInt(b.getAttribute("data-tsearch"), 10)];
              if (h) openTalkRoom({ tmdbId: h.id, title: h.title || h.original_title || "", poster_path: h.poster_path || "", year: String(h.release_date || "").slice(0, 4) });
            };
          });
        }

        if (document.getElementById("talkHubIn") && document.getElementById("talkHubResults")) {
          renderTalkHubResults();
          return;
        }

        sh.innerHTML =
          '<div class="mover-hd">' +
            '<button type="button" class="mover-back" id="talkHubBack" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
            '<h2>이슈 영화 실시간 톡</h2>' +
            '<span class="mover-cnt" id="talkHubLiveCnt">' + (talkState.onlineTotal > 0 ? (talkState.onlineTotal + '명 참여 중') : 'LIVE') + '</span>' +
          '</div>' +
          '<div class="talk-hub-body">' +
            '<form class="mood-row" id="talkHubForm">' +
              '<input type="text" class="mood-in" id="talkHubIn" maxlength="80" autocomplete="off" value="' + mEsc(talkState.hubFilter) + '" placeholder="얘기하고 싶은 영화 제목 검색 (화제작 · 원하는 영화 바로 열기)">' +
              '<button type="submit" class="mood-go">찾기</button>' +
            '</form>' +
            '<div id="talkHubResults" style="display:flex;flex-direction:column;gap:18px"></div>' +
          '</div>';

        var bk = document.getElementById("talkHubBack");
        if (bk) bk.onclick = closeTalkModal;

        var tin = document.getElementById("talkHubIn");
        if (tin) tin.addEventListener("input", function () {
          talkState.hubFilter = tin.value;
          if (!tin.value.trim()) talkState.hubSearchHits = null;
          renderTalkHubResults();
        });

        var tf = document.getElementById("talkHubForm");
        if (tf) tf.onsubmit = function (ev) {
          ev.preventDefault();
          var v = (tin ? tin.value : talkState.hubFilter || "").trim();
          talkState.hubFilter = v;
          if (v.length < 1 || typeof APP.searchMovies !== "function") return;
          talkState.hubSearching = true;
          renderTalkHubResults();
          APP.searchMovies(v).then(function (hits) {
            talkState.hubSearching = false;
            talkState.hubSearchHits = (hits || []).filter(function (h) { return h && h.id; });
            renderTalkHubResults();
          }).catch(function () {
            talkState.hubSearching = false;
            talkState.hubSearchHits = [];
            renderTalkHubResults();
          });
        };

        renderTalkHubResults();
        return;
      }

      // ── 뷰 2: 개별 영화 실시간 톡방 ──
      var rm = talkState.room || {};
      var pUrl = talkPosterUrl(rm.poster_path);
      var loggedIn = !!(APP.me && APP.me.logged_in);
      var hasNick = !!(APP.me && APP.me.nickname);

      var compHtml = "";
      if (!loggedIn) {
        compHtml =
          '<div class="talk-comp"><div class="talk-guest-bar">' +
            '<span>로그인하면 실시간 톡에 참여할 수 있어요.</span>' +
            '<button type="button" class="talk-send" id="talkLoginBtn">로그인</button>' +
          '</div></div>';
      } else if (!hasNick) {
        compHtml =
          '<div class="talk-comp"><div class="talk-guest-bar">' +
            '<span>실시간 톡에 참여하려면 먼저 닉네임을 설정해 주세요.</span>' +
            '<button type="button" class="talk-send" id="talkNickBtn">닉네임 설정</button>' +
          '</div></div>';
      } else {
        compHtml =
          '<form class="talk-comp" id="talkSendForm">' +
            '<div class="talk-comp-row">' +
              '<input type="text" class="talk-comp-in" id="talkMsgIn" maxlength="500" autocomplete="off" placeholder="이 영화에 대한 생각을 실시간으로 나눠 보세요…">' +
              '<button type="submit" class="talk-send" id="talkSendBtn">전송</button>' +
            '</div>' +
            '<div class="talk-comp-sub">' +
              '<label class="mood-chk"><input type="checkbox" id="talkSpoilChk"' + (talkState.spoiler ? ' checked' : '') + '> 스포일러 가림</label>' +
              '<span>' + mEsc(APP.me.nickname) + ' 님으로 참여 중</span>' +
            '</div>' +
          '</form>';
      }

      sh.innerHTML =
        '<div class="talk-room-wrap">' +
          '<div class="talk-rhd">' +
            '<button type="button" class="mover-back" id="talkRoomBack" aria-label="톡 목록"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
            '<button type="button" class="talk-rhd-movie" id="talkOpenDetail" title="작품 상세 정보 보기">' +
              (pUrl ? '<img src="' + mEsc(pUrl) + '" alt="">' : '') +
              '<div class="talk-rhd-txt">' +
                '<b>' + mEsc(rm.title || ("영화 #" + rm.tmdbId)) + '</b>' +
                '<span id="talkRoomStatus"><span class="live-dot" aria-hidden="true"></span>실시간 · ' + Math.max(1, talkState.online || 1) + '명 참여 중</span>' +
              '</div>' +
            '</button>' +
            '<button type="button" class="mover-back" id="talkRoomClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
          '</div>' +
          '<div class="talk-feed-wrap">' +
            '<div class="talk-feed" id="talkFeed"></div>' +
            '<button type="button" class="talk-jump" id="talkJumpBtn" hidden>새 메시지 ↓</button>' +
          '</div>' +
          compHtml +
        '</div>';

      var rbk = document.getElementById("talkRoomBack");
      if (rbk) rbk.onclick = function () {
        closeTalkStream();
        talkState.view = "hub";
        talkState.room = null;
        renderTalkModal();
        fetchTalkHubRooms();
      };
      var rcl = document.getElementById("talkRoomClose");
      if (rcl) rcl.onclick = closeTalkModal;

      var rdt = document.getElementById("talkOpenDetail");
      if (rdt && rm.tmdbId) rdt.onclick = function () {
        openMobileDetail({
          kind: "tmdb", id: null, tmdbId: rm.tmdbId,
          title: rm.title || "", year: rm.year || "",
          poster: rm.poster_path ? (rm.poster_path.indexOf("http") === 0 ? rm.poster_path : IMG + "w342" + rm.poster_path) : ""
        });
      };

      var jmp = document.getElementById("talkJumpBtn");
      if (jmp) jmp.onclick = function () {
        var f = document.getElementById("talkFeed");
        if (f) f.scrollTop = f.scrollHeight;
        talkState.unreadNew = 0;
        jmp.hidden = true;
      };

      var lb = document.getElementById("talkLoginBtn");
      if (lb) lb.onclick = function () { location.href = "/login"; };
      var nb = document.getElementById("talkNickBtn");
      if (nb) nb.onclick = function () { if (typeof askNick === "function") askNick(""); };

      var sp = document.getElementById("talkSpoilChk");
      if (sp) sp.onchange = function () { talkState.spoiler = !!sp.checked; };

      var sf = document.getElementById("talkSendForm");
      if (sf) sf.onsubmit = function (ev) {
        ev.preventDefault();
        if (talkState.sending || !talkState.room) return;
        var inp = document.getElementById("talkMsgIn");
        var btn = document.getElementById("talkSendBtn");
        var text = inp ? inp.value.trim() : "";
        if (!text) return;
        talkState.sending = true;
        if (btn) btn.disabled = true;
        fetch("/api/talk/" + talkState.room.tmdbId + "/messages", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            body: text,
            spoiler: !!talkState.spoiler,
            title: talkState.room.title || "",
            poster_path: talkState.room.poster_path || ""
          })
        }).then(function (r) {
          return r.json().then(function (d) { return { ok: r.ok, d: d }; });
        }).then(function (res) {
          if (res.ok && res.d && res.d.message) {
            if (inp) inp.value = "";
            if (talkState.spoiler) {
              talkState.spoiler = false;
              var sc = document.getElementById("talkSpoilChk");
              if (sc) sc.checked = false;
            }
            var m = res.d.message;
            if (!talkState.messages.some(function (x) { return x.id === m.id; })) {
              talkState.messages.push(m);
            }
            renderTalkMessagesOnly(true);
          } else if (res.d && res.d.need_nick && typeof askNick === "function") {
            askNick("");
          } else if (res.d && res.d.error) {
            alert(res.d.error);
          }
        }).catch(function () {}).then(function () {
          talkState.sending = false;
          if (btn) btn.disabled = false;
          if (inp) inp.focus();
        });
      };

      renderTalkMessagesOnly(true);
    }

    function openTalkRoom(movie) {
      if (!movie || !movie.tmdbId) return;
      closeTalkStream();
      var tm = document.getElementById("talkModal");
      if (!tm) return;
      var wasOpen = !tm.hidden;
      tm.hidden = false;
      bringModalToFront(tm);
      tm.scrollTop = 0;
      if (!wasOpen) triggerOverlayAnim(tm);

      talkState.view = "room";
      talkState.room = {
        tmdbId: Number(movie.tmdbId),
        title: movie.title || "",
        poster_path: movie.poster_path || "",
        year: movie.year || ""
      };
      talkState.messages = [];
      talkState.online = 1;
      talkState.loading = true;
      talkState.unreadNew = 0;
      talkState.spoiler = false;
      renderTalkModal();

      var seq = ++talkState.esSeq;
      var qs = "?title=" + encodeURIComponent(talkState.room.title) + "&poster=" + encodeURIComponent(talkState.room.poster_path);

      fetch("/api/talk/" + talkState.room.tmdbId + "/messages" + qs, { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (seq !== talkState.esSeq) return;
          talkState.loading = false;
          if (d && d.ok) {
            talkState.messages = Array.isArray(d.messages) ? d.messages : [];
            talkState.online = Math.max(talkState.online, Number(d.online) || 1);
            talkState.msgCount = Number(d.msg_count) || talkState.messages.length;
          }
          renderTalkMessagesOnly(true);
        })
        .catch(function () {
          if (seq !== talkState.esSeq) return;
          talkState.loading = false;
          renderTalkMessagesOnly(true);
        });

      if (typeof EventSource === "function") {
        try {
          var es = new EventSource("/api/talk/" + talkState.room.tmdbId + "/stream" + qs);
          talkState.es = es;
          es.addEventListener("presence", function (ev) {
            if (seq !== talkState.esSeq) return;
            try {
              var p = JSON.parse(ev.data || "{}");
              talkState.online = Math.max(1, Number(p.online) || 1);
              var cntEl = document.getElementById("talkRoomStatus");
              if (cntEl) cntEl.innerHTML = '<span class="live-dot" aria-hidden="true"></span>실시간 · ' + talkState.online + '명 참여 중';
            } catch (e) {}
          });
          es.addEventListener("msg", function (ev) {
            if (seq !== talkState.esSeq) return;
            try {
              var m = JSON.parse(ev.data || "{}");
              if (!m || !m.id) return;
              if (talkState.messages.some(function (x) { return x.id === m.id; })) return;
              talkState.messages.push(m);
              if (talkState.messages.length > 140) talkState.messages.shift();
              var f = document.getElementById("talkFeed");
              var nearBtm = !f || (f.scrollHeight - f.scrollTop - f.clientHeight < 90);
              if (!nearBtm) talkState.unreadNew++;
              renderTalkMessagesOnly(false);
            } catch (e) {}
          });
          es.addEventListener("delete", function (ev) {
            if (seq !== talkState.esSeq) return;
            try {
              var d = JSON.parse(ev.data || "{}");
              if (!d || !d.id) return;
              talkState.messages = talkState.messages.filter(function (x) { return x.id !== d.id; });
              renderTalkMessagesOnly(false);
            } catch (e) {}
          });
        } catch (e) {}
      }
    }

    window.__openTalkHub = function () {
      closeTalkStream();
      var tm = document.getElementById("talkModal");
      if (!tm) return;
      var wasOpen = !tm.hidden;
      tm.hidden = false;
      bringModalToFront(tm);
      tm.scrollTop = 0;
      if (!wasOpen) triggerOverlayAnim(tm);
      talkState.view = "hub";
      talkState.room = null;
      talkState.hubFilter = "";
      talkState.hubSearchHits = null;
      renderTalkModal();
      fetchTalkHubRooms();
      // 현재 상영작 캐시가 아직 비었으면 병렬로 채워 이슈 영화 목록 표시
      var _npNow = ctx.getNowPlayingCache(); if ((!_npNow || !_npNow.length) && typeof APP.nowPlaying === "function") {
        APP.nowPlaying().then(function (arr) {
          if (arr && arr.length) {
            ctx.setNowPlayingCache(arr.filter(function (m) { return m && m.id && m.poster_path; }));
            if (talkState.view === "hub") renderTalkModal();
          }
        }).catch(function () {});
      }
    };
    window.__openTalkRoom = openTalkRoom;

    var talkModalEl = document.getElementById("talkModal");
    if (talkModalEl) talkModalEl.addEventListener("click", function (e) {
      if (e.target === talkModalEl) closeTalkModal();
    });

    /* ══ 시네필 팔로우 & 취향 궁합 분석 모달 (#socialModal) ══ */
    var socMovieMeta = {};  // tmdbId -> { id, title, original_title, year, poster_path, vote_average }
    var socState = {
      view: "hub",          // "hub" | "profile"
      tab: "all",           // "all" | "following" | "followers"
      q: "",
      hubLoading: false,
      users: [],
      feedItems: [],
      feedLoading: false,
      meFollowingCnt: 0,
      meFollowerCnt: 0,
      profileUid: 0,
      profileLoading: false,
      profileError: "",
      profileData: null,
      seq: 0
    };

    function socAvatarColor(name) {
      var cols = ["#2c3e50", "#3b3054", "#1f4e5f", "#5b3256", "#3d4c3e", "#4e342e", "#2d3a5e", "#4a3b5c"];
      var s = String(name || "A"), h = 0;
      for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffffff;
      return cols[h % cols.length];
    }

    function socGetMovieMeta(tid) {
      var n = Number(tid) || 0;
      if (!n) return null;
      if (socMovieMeta[n]) return socMovieMeta[n];
      var lf = APP.findByTmdb ? APP.findByTmdb(n) : null;
      if (lf) {
        var lp = mPosterOf(lf) || "";
        var pPath = lp.replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "");
        if (pPath && pPath.charAt(0) === "/") {
          socMovieMeta[n] = {
            id: n, title: lf.ko || lf.en || ("영화 #" + n), original_title: lf.en || "",
            year: String(lf.year || ""), poster_path: pPath, vote_average: lf.imdb || 0
          };
          return socMovieMeta[n];
        }
      }
      var keys = Object.keys(mHomeCurStore || {});
      for (var i = 0; i < keys.length; i++) {
        var c = mHomeCurStore[keys[i]];
        if (c && Number(c.id) === n && c.poster_path) {
          socMovieMeta[n] = {
            id: n, title: c.title || c.original_title || ("영화 #" + n),
            original_title: c.original_title || "", year: String(c.release_date || "").slice(0, 4),
            poster_path: c.poster_path, vote_average: c.vote_average || 0
          };
          return socMovieMeta[n];
        }
      }
      return null;
    }

    function socHydrateMovies(tids, seqSnap) {
      var todo = [];
      var seen = {};
      (tids || []).forEach(function (t) {
        var n = Number(t) || 0;
        if (!n || seen[n] || socGetMovieMeta(n)) return;
        seen[n] = 1;
        todo.push(n);
      });
      if (!todo.length) return;
      fetch("/api/tmdb/batch-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ids: todo.slice(0, 36) })
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (res) {
        if (!res || !res.ok || !res.items) return;
        var changed = false;
        Object.keys(res.items).forEach(function (k) {
          var d = res.items[k];
          if (!d || !d.id) return;
          socMovieMeta[Number(d.id)] = {
            id: Number(d.id),
            title: d.title || d.original_title || ("영화 #" + d.id),
            original_title: d.original_title || "",
            year: String(d.year || ""),
            poster_path: d.poster_path || "",
            vote_average: d.vote_average || 0
          };
          changed = true;
        });
        if (changed && seqSnap === socState.seq && socState.view === "profile") {
          renderSocialModal();
        }
      }).catch(function () {});
    }

    function socToggleFollow(targetUid, wantFollow, btnEl) {
      if (!(APP.me && APP.me.logged_in)) {
        if (typeof APP.requireLogin === "function") APP.requireLogin("시네필 팔로우");
        else location.href = "/login";
        return;
      }
      if (btnEl) btnEl.disabled = true;
      fetch("/api/social/follow/" + targetUid, {
        method: wantFollow ? "POST" : "DELETE",
        credentials: "same-origin"
      }).then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, d: d }; });
      }).then(function (res) {
        if (!res.ok || !res.d || !res.d.ok) {
          if (res.d && res.d.error) alert(res.d.error);
          return;
        }
        socState.meFollowingCnt = Number(res.d.me_following_count) || 0;
        socState.users.forEach(function (u) {
          if (Number(u.user_id) === Number(targetUid)) {
            u.is_following = !!res.d.is_following;
            u.follower_count = Number(res.d.target_follower_count) || 0;
          }
        });
        if (socState.profileData && socState.profileData.user && Number(socState.profileData.user.user_id) === Number(targetUid)) {
          socState.profileData.user.is_following = !!res.d.is_following;
          socState.profileData.user.follower_count = Number(res.d.target_follower_count) || 0;
        }
        renderSocialModal();
      }).catch(function () {}).then(function () {
        if (btnEl) btnEl.disabled = false;
      });
    }

    function socMovieCardHtml(tid, rateHtml) {
      var m = socGetMovieMeta(tid);
      var title = m ? m.title : ("영화 #" + tid);
      var pUrl = (m && m.poster_path) ? (IMG + "w185" + m.poster_path) : "";
      return '<button type="button" class="soc-mcard" data-smtid="' + tid + '">' +
        '<div class="soc-mpost">' +
          (pUrl ? '<img src="' + mEsc(pUrl) + '" alt="' + mEsc(title) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') +
        '</div>' +
        '<span class="soc-mt">' + mEsc(title) + '</span>' +
        '<span class="soc-mr">' + rateHtml + '</span>' +
      '</button>';
    }

    function renderSocialModal() {
      var sm = document.getElementById("socialModal");
      if (!sm || sm.hidden) return;
      var sh = ensureShell(sm, "soc-shell");

      if (socState.view === "hub") {
        var loggedIn = !!(APP.me && APP.me.logged_in);
        var listHtml = "";
        if (socState.tab === "feed") {
          if (!loggedIn) {
            listHtml = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#8e8e9c">로그인하고 시네필을 팔로우하면 최근 별점·코멘트·커스텀 리스트·3D 상영관 소식이 여기에 모입니다.</p>';
          } else if (socState.feedLoading && !socState.feedItems.length) {
            listHtml = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#8e8e9c">팔로우 피드를 불러오는 중…</p>';
          } else if (!socState.feedItems.length) {
            listHtml = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#8e8e9c">아직 팔로우한 회원의 최근 활동이 없습니다. 자유게시판 닉네임을 클릭하거나 「취향 궁합 추천」에서 시네필을 팔로우해 보세요!</p>';
          } else {
            listHtml = '<div class="soc-feed">' + socState.feedItems.map(function (it) {
              var whenTxt = it.at ? String(it.at).slice(0, 10) : "";
              var head = '<div class="sf-hd"><button type="button" class="sf-nick" data-suid="' + it.user_id + '">' +
                '<span class="soc-ava" style="width:24px;height:24px;font-size:11px;background:' + socAvatarColor(it.nickname) + '">' + mEsc((it.nickname || "C").slice(0, 1)) + '</span>' +
                '<b>' + mEsc(it.nickname) + '</b></button><span class="sf-at">' + mEsc(whenTxt) + '</span></div>';
              if (it.kind === "rating") {
                var pUrl = it.poster_path ? (IMG + "w185" + it.poster_path) : "";
                var mTitle = it.title || ("영화 #" + it.tmdb_id);
                return '<div class="sf-card">' + head +
                  '<button type="button" class="sf-body" data-smtid="' + it.tmdb_id + '">' +
                    (pUrl ? '<img class="sf-post" src="' + mEsc(pUrl) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') +
                    '<div class="sf-info"><div class="sf-t"><b>' + mEsc(mTitle) + '</b> <span class="sf-star">★ ' + Number(it.score || 0).toFixed(1) + '</span></div>' +
                    (it.comment ? '<p class="sf-cmt">' + mEsc(it.comment) + '</p>' : '<p class="sf-cmt" style="opacity:.6">별점을 남겼습니다.</p>') +
                    '</div></button></div>';
              }
              if (it.kind === "theater") {
                return '<div class="sf-card">' + head +
                  '<div class="sf-body"><div class="sf-info"><div class="sf-t"><span class="sf-tag">3D 상영관</span> <b>' + mEsc(it.title) + '</b></div>' +
                  (it.comment ? '<p class="sf-cmt">' + mEsc(it.comment) + '</p>' : '') +
                  '</div></div></div>';
              }
              return '<div class="sf-card">' + head +
                '<div class="sf-body"><div class="sf-info"><div class="sf-t"><span class="sf-tag">커스텀 리스트</span> <b>' + mEsc(it.title) + '</b></div>' +
                (it.comment ? '<p class="sf-cmt">' + mEsc(it.comment) + '</p>' : '') +
                '</div></div></div>';
            }).join("") + '</div>';
          }
        } else if (socState.hubLoading && !socState.users.length) {
          listHtml = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#8e8e9c">시네필 목록과 취향 궁합을 계산하는 중…</p>';
        } else if (!socState.users.length) {
          var emptyMsg = socState.tab === "following"
            ? "아직 팔로우한 시네필이 없습니다. 「취향 궁합 추천」 탭에서 결이 맞는 회원을 찾아 팔로우해 보세요."
            : socState.tab === "followers"
              ? "아직 팔로워가 없습니다. 작품 코멘트나 실시간 톡에서 감상을 나누면 팔로워가 생깁니다."
              : "조건에 맞는 회원이 없습니다.";
          listHtml = '<p class="md-ov" style="text-align:center;padding:34px 12px;color:#8e8e9c">' + emptyMsg + '</p>';
        } else {
          listHtml = '<div class="soc-list">' + socState.users.map(function (u) {
            var pctPill = "";
            if (u.match_pct !== null && u.match_pct !== undefined) {
              var pCls = u.match_pct >= 78 ? " hi" : (u.match_pct < 55 ? " lo" : "");
              pctPill = '<span class="soc-pct-pill' + pCls + '">궁합 ' + u.match_pct + '%</span>';
            }
            var mutPill = (u.is_following && u.is_followed_by) ? '<span class="soc-mut-pill">맞팔</span>' : '';
            var subBits = [
              "평가 " + (u.rated_count || 0) + "편",
              u.avg_score > 0 ? ("평균 ★" + Number(u.avg_score).toFixed(1)) : "",
              u.common_count > 0 ? ("공통 " + u.common_count + "편") : "",
              "팔로워 " + (u.follower_count || 0)
            ].filter(Boolean).join(" · ");
            return '<div class="soc-urow">' +
              '<button type="button" class="soc-uclick" data-suid="' + u.user_id + '">' +
                '<span class="soc-ava" style="background:' + socAvatarColor(u.nickname) + '">' + mEsc((u.nickname || "C").slice(0, 1)) + '</span>' +
                '<div class="soc-uinfo">' +
                  '<div class="soc-utop"><b>' + mEsc(u.nickname) + '</b>' + pctPill + mutPill + '</div>' +
                  '<div class="soc-usub">' + mEsc(subBits) + '</div>' +
                '</div>' +
              '</button>' +
              '<button type="button" class="soc-fbtn" data-sfuid="' + u.user_id + '" aria-pressed="' + (!!u.is_following) + '">' +
                (u.is_following ? '팔로잉' : '팔로우') +
              '</button>' +
            '</div>';
          }).join("") + '</div>';
        }

        sh.innerHTML =
          '<div class="mover-hd">' +
            '<button type="button" class="mover-back" id="socHubClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
            '<h2>시네필 팔로우 · 취향 궁합</h2>' +
            (loggedIn ? '<span class="mover-cnt">팔로잉 ' + socState.meFollowingCnt + ' · 팔로워 ' + socState.meFollowerCnt + '</span>' : '') +
          '</div>' +
          '<div class="soc-body">' +
            '<form class="mood-row" id="socSearchForm">' +
              '<input type="text" class="mood-in" id="socSearchIn" maxlength="40" autocomplete="off" value="' + mEsc(socState.q) + '" placeholder="닉네임으로 시네필 찾기">' +
              '<button type="submit" class="mood-go">검색</button>' +
            '</form>' +
            '<div class="soc-tabs">' +
              '<button type="button" class="soc-tab" data-stab="feed" aria-pressed="' + (socState.tab === "feed") + '">팔로우 피드</button>' +
              '<button type="button" class="soc-tab" data-stab="all" aria-pressed="' + (socState.tab === "all") + '">취향 궁합 추천</button>' +
              '<button type="button" class="soc-tab" data-stab="following" aria-pressed="' + (socState.tab === "following") + '">팔로잉' + (loggedIn ? ' ' + socState.meFollowingCnt : '') + '</button>' +
              '<button type="button" class="soc-tab" data-stab="followers" aria-pressed="' + (socState.tab === "followers") + '">팔로워' + (loggedIn ? ' ' + socState.meFollowerCnt : '') + '</button>' +
            '</div>' +
            (!loggedIn ? '<p class="md-ov" style="font-size:12.5px;color:#9a9aa6;margin:0">로그인하면 회원별 취향 궁합(%) 계산과 팔로우 기능을 바로 쓸 수 있습니다.</p>' : '') +
            listHtml +
          '</div>';

        var cb = document.getElementById("socHubClose");
        if (cb) cb.onclick = function () { sm.hidden = true; sm.classList.remove("anim-in"); };

        var sf = document.getElementById("socSearchForm");
        if (sf) sf.onsubmit = function (ev) {
          ev.preventDefault();
          var inp = document.getElementById("socSearchIn");
          socState.q = inp ? inp.value.trim() : "";
          loadSocialHub();
        };

        Array.prototype.forEach.call(sh.querySelectorAll("[data-stab]"), function (b) {
          b.onclick = function () {
            var tb = b.getAttribute("data-stab");
            if (tb === socState.tab) return;
            socState.tab = tb;
            loadSocialHub();
          };
        });
        Array.prototype.forEach.call(sh.querySelectorAll("[data-suid]"), function (b) {
          b.onclick = function () {
            var uid = parseInt(b.getAttribute("data-suid"), 10);
            if (uid) openUserProfile(uid);
          };
        });
        Array.prototype.forEach.call(sh.querySelectorAll("[data-sfuid]"), function (b) {
          b.onclick = function (ev) {
            ev.stopPropagation();
            var uid = parseInt(b.getAttribute("data-sfuid"), 10);
            var cur = b.getAttribute("aria-pressed") === "true";
            if (uid) socToggleFollow(uid, !cur, b);
          };
        });
        [].forEach.call(sh.querySelectorAll("[data-smtid]"), function (b) {
          b.onclick = function () {
            var tid = Number(b.getAttribute("data-smtid")) || 0;
            if (tid) openMobileDetail({ tmdbId: tid, title: "" });
          };
        });
        return;
      }

      // ── 뷰 2: 개별 회원 프로필 & 취향 궁합 분석 ──
      var bodyHtml = "";
      var headTitle = "시네필 프로필";
      if (socState.profileLoading && !socState.profileData) {
        bodyHtml = '<p class="md-ov" style="text-align:center;padding:42px 12px;color:#8e8e9c">프로필과 취향 궁합을 분석하는 중…</p>';
      } else if (socState.profileError) {
        bodyHtml = '<p class="md-ov" style="text-align:center;padding:42px 12px;color:#9a9aa6">' + mEsc(socState.profileError) + '</p>';
      } else if (socState.profileData && socState.profileData.user) {
        var u = socState.profileData.user;
        var cp = socState.profileData.compatibility;
        var recents = socState.profileData.recent_ratings || [];
        headTitle = u.nickname;

        var pubHref = "/u/" + encodeURIComponent(u.nickname || String(u.user_id));
        var fBtnHtml =
          '<a class="soc-fbtn" href="' + pubHref + '" target="_blank" rel="noopener" style="text-decoration:none;margin-right:6px">3D 진열장 ↗</a>' +
          (!u.is_me
            ? '<button type="button" class="soc-fbtn" id="socProfFollowBtn" aria-pressed="' + (!!u.is_following) + '">' +
                (u.is_following ? '팔로잉' : '팔로우') +
              '</button>'
            : '<span class="soc-mut-pill">내 프로필</span>');

        var compatHtml = "";
        if (!u.is_me) {
          if (!socState.profileData.logged_in) {
            compatHtml =
              '<div class="soc-compat-card">' +
                '<div class="soc-compat-txt"><h3>나와의 취향 궁합 분석</h3>' +
                '<p>로그인하면 ' + mEsc(u.nickname) + '님과 공통으로 본 영화의 별점을 비교해 취향 일치도(%)와 인생작·추천작을 분석해 드립니다.</p></div>' +
              '</div>';
          } else if (cp) {
            var pctVal = cp.match_pct != null ? cp.match_pct : 0;
            var ringCol = cp.match_pct == null ? "#52525c" : (pctVal >= 78 ? "#4ade80" : (pctVal >= 58 ? "#60a5fa" : "#fbbf24"));
            compatHtml =
              '<div class="soc-compat-card">' +
                '<div class="soc-compat-top">' +
                  '<div class="soc-ring" style="--pct:' + pctVal + ';--ring-col:' + ringCol + '"><b>' + (cp.match_pct != null ? (pctVal + '%') : '—') + '</b></div>' +
                  '<div class="soc-compat-txt">' +
                    '<h3>' + mEsc(cp.tier) + '</h3>' +
                    '<p>' + mEsc(cp.tier_desc) + '</p>' +
                  '</div>' +
                '</div>' +
                (cp.common_count > 0
                  ? '<div class="soc-metrics">' +
                      '<div class="soc-metric"><span>함께 평가한 영화</span><b>' + cp.common_count + '편</b></div>' +
                      '<div class="soc-metric"><span>평균 별점 차이</span><b>' + Number(cp.avg_diff).toFixed(2) + '점</b></div>' +
                      '<div class="soc-metric"><span>공통작 평균</span><b>나 ' + Number(cp.my_avg_common).toFixed(1) + ' · 상대 ' + Number(cp.their_avg_common).toFixed(1) + '</b></div>' +
                    '</div>' +
                    (cp.tendency ? '<p class="soc-tend">' + mEsc(cp.tendency) + '</p>' : '')
                  : '') +
              '</div>';
          }
        }

        var sectionsHtml = "";
        if (cp && cp.shared_favorites && cp.shared_favorites.length) {
          sectionsHtml +=
            '<div class="md-card"><div class="md-card-hd"><h3>함께 사랑한 인생작</h3><span class="md-card-sub">둘 다 ★4.0 이상 · ' + cp.shared_favorites.length + '편</span></div>' +
              '<div class="soc-mgrid">' +
                cp.shared_favorites.map(function (x) {
                  return socMovieCardHtml(x.tmdb_id, '나 <b>★' + Number(x.my_score).toFixed(1) + '</b> · 상대 <em>★' + Number(x.their_score).toFixed(1) + '</em>');
                }).join("") +
              '</div>' +
            '</div>';
        }
        if (cp && cp.clashes && cp.clashes.length) {
          sectionsHtml +=
            '<div class="md-card"><div class="md-card-hd"><h3>의견이 갈린 작품</h3><span class="md-card-sub">별점 차 1.5 이상 · ' + cp.clashes.length + '편</span></div>' +
              '<div class="soc-mgrid">' +
                cp.clashes.map(function (x) {
                  return socMovieCardHtml(x.tmdb_id, '나 <b>★' + Number(x.my_score).toFixed(1) + '</b> vs <em>★' + Number(x.their_score).toFixed(1) + '</em>');
                }).join("") +
              '</div>' +
            '</div>';
        }
        if (cp && cp.their_picks_for_me && cp.their_picks_for_me.length) {
          sectionsHtml +=
            '<div class="md-card"><div class="md-card-hd"><h3>' + mEsc(u.nickname) + '님의 강력 추천 (미관람)</h3><span class="md-card-sub">상대 ★4.0+ · ' + cp.their_picks_for_me.length + '편</span></div>' +
              '<div class="soc-mgrid">' +
                cp.their_picks_for_me.map(function (x) {
                  return socMovieCardHtml(x.tmdb_id, '상대 <em>★' + Number(x.their_score).toFixed(1) + '</em>');
                }).join("") +
              '</div>' +
            '</div>';
        }
        if (recents.length) {
          sectionsHtml +=
            '<div class="md-card"><div class="md-card-hd"><h3>최근 평가한 영화</h3><span class="md-card-sub">최근 ' + recents.length + '편</span></div>' +
              '<div class="soc-mgrid">' +
                recents.slice(0, 12).map(function (x) {
                  var validWat = (x.watched_at && Number(String(x.watched_at).slice(0, 4)) >= 1971) ? String(x.watched_at).slice(2, 10) : '';
                  return socMovieCardHtml(x.tmdb_id, '<em>★' + Number(x.score).toFixed(1) + '</em>' + (validWat ? ' · ' + mEsc(validWat) : ''));
                }).join("") +
              '</div>' +
            '</div>';
        }

        bodyHtml =
          '<div class="soc-phead">' +
            '<div class="soc-phead-l">' +
              '<span class="soc-ava" style="background:' + socAvatarColor(u.nickname) + '">' + mEsc((u.nickname || "C").slice(0, 1)) + '</span>' +
              '<div>' +
                '<h3 class="soc-pname">' + mEsc(u.nickname) + ((u.is_following && u.is_followed_by) ? '<span class="soc-mut-pill">맞팔로우</span>' : '') + '</h3>' +
                '<div class="soc-pstats">평가 <b>' + u.rated_count + '편</b>' +
                  (u.avg_score > 0 ? ' · 평균 <b>★' + Number(u.avg_score).toFixed(1) + '</b>' : '') +
                  ' · 팔로워 <b>' + u.follower_count + '</b> · 팔로잉 <b>' + u.following_count + '</b></div>' +
              '</div>' +
            '</div>' +
            fBtnHtml +
          '</div>' +
          compatHtml +
          sectionsHtml;
      }

      sh.innerHTML =
        '<div class="mover-hd">' +
          '<button type="button" class="mover-back" id="socProfBack" aria-label="목록으로"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
          '<h2>' + mEsc(headTitle) + '</h2>' +
          '<button type="button" class="mover-back" id="socProfClose" aria-label="닫기" style="margin-left:auto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
        '</div>' +
        '<div class="soc-body">' + bodyHtml + '</div>';

      var pb = document.getElementById("socProfBack");
      if (pb) pb.onclick = function () {
        socState.view = "hub";
        socState.profileData = null;
        renderSocialModal();
        loadSocialHub();
      };
      var pc = document.getElementById("socProfClose");
      if (pc) pc.onclick = function () { sm.hidden = true; sm.classList.remove("anim-in"); };

      var fbtn = document.getElementById("socProfFollowBtn");
      if (fbtn && socState.profileData && socState.profileData.user) {
        fbtn.onclick = function () {
          var uObj = socState.profileData.user;
          socToggleFollow(uObj.user_id, !uObj.is_following, fbtn);
        };
      }

      Array.prototype.forEach.call(sh.querySelectorAll("[data-smtid]"), function (b) {
        b.onclick = function () {
          var tid = parseInt(b.getAttribute("data-smtid"), 10);
          if (!tid) return;
          var m = socGetMovieMeta(tid);
          openMobileDetail({
            kind: "tmdb", id: null, tmdbId: tid,
            title: m ? m.title : "", year: m ? m.year : "",
            poster: (m && m.poster_path) ? (IMG + "w342" + m.poster_path) : ""
          });
        };
      });
    }

    function loadSocialHub() {
      var seq = ++socState.seq;
      if (socState.tab === "feed") {
        socState.feedLoading = true;
        renderSocialModal();
        fetch("/api/social/feed", { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (seq !== socState.seq) return;
            socState.feedLoading = false;
            socState.feedItems = (d && Array.isArray(d.items)) ? d.items : [];
            if (d && typeof d.following_count === "number") socState.meFollowingCnt = d.following_count;
            renderSocialModal();
          }).catch(function () {
            if (seq !== socState.seq) return;
            socState.feedLoading = false;
            renderSocialModal();
          });
        return;
      }
      socState.hubLoading = true;
      renderSocialModal();
      var qs = "?tab=" + encodeURIComponent(socState.tab) + (socState.q ? ("&q=" + encodeURIComponent(socState.q)) : "");
      fetch("/api/social/discover" + qs, { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (seq !== socState.seq) return;
          socState.hubLoading = false;
          if (d && d.ok) {
            socState.users = Array.isArray(d.users) ? d.users : [];
            socState.meFollowingCnt = Number(d.me_following_count) || 0;
            socState.meFollowerCnt = Number(d.me_follower_count) || 0;
          }
          renderSocialModal();
        })
        .catch(function () {
          if (seq !== socState.seq) return;
          socState.hubLoading = false;
          renderSocialModal();
        });
    }

    function openUserProfile(targetUid) {
      var sm = document.getElementById("socialModal");
      if (!sm || !targetUid) return;
      var wasOpen = !sm.hidden;
      sm.hidden = false;
      bringModalToFront(sm);
      sm.scrollTop = 0;
      if (!wasOpen) triggerOverlayAnim(sm);

      var seq = ++socState.seq;
      socState.view = "profile";
      socState.profileUid = Number(targetUid);
      socState.profileLoading = true;
      socState.profileError = "";
      socState.profileData = null;
      renderSocialModal();

      fetch("/api/social/user/" + targetUid, { credentials: "same-origin" })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (seq !== socState.seq) return;
          socState.profileLoading = false;
          if (!res.ok || !res.d || !res.d.ok) {
            socState.profileError = (res.d && res.d.error) || "프로필을 불러오지 못했습니다.";
            renderSocialModal();
            return;
          }
          socState.profileData = res.d;
          renderSocialModal();

          var allTids = [];
          var cp = res.d.compatibility;
          if (cp) {
            (cp.shared_favorites || []).forEach(function (x) { allTids.push(x.tmdb_id); });
            (cp.clashes || []).forEach(function (x) { allTids.push(x.tmdb_id); });
            (cp.their_picks_for_me || []).forEach(function (x) { allTids.push(x.tmdb_id); });
          }
          (res.d.recent_ratings || []).slice(0, 12).forEach(function (x) { allTids.push(x.tmdb_id); });
          socHydrateMovies(allTids, seq);
        })
        .catch(function () {
          if (seq !== socState.seq) return;
          socState.profileLoading = false;
          socState.profileError = "서버와 연결하지 못했습니다.";
          renderSocialModal();
        });
    }

    window.__openSocialHub = function (initialTab) {
      var sm = document.getElementById("socialModal");
      if (!sm) return;
      var wasOpen = !sm.hidden;
      sm.hidden = false;
      bringModalToFront(sm);
      sm.scrollTop = 0;
      if (!wasOpen) triggerOverlayAnim(sm);
      socState.view = "hub";
      if (initialTab) socState.tab = initialTab;
      socState.profileData = null;
      loadSocialHub();
    };
    window.__openUserProfile = openUserProfile;

    var socialModalEl = document.getElementById("socialModal");
    if (socialModalEl) socialModalEl.addEventListener("click", function (e) {
      if (e.target === socialModalEl) { socialModalEl.hidden = true; socialModalEl.classList.remove("anim-in"); }
    });
    /* ══ 공개 프로필 · 3D 진열장 공유 링크 & 유저 커스텀 리스트 컨트롤러 (#listModal · v290) ══ */
    var _faToastEl = null, _faToastT = null;
    function faToast(msg) {
      if (!_faToastEl) {
        _faToastEl = document.createElement("div");
        _faToastEl.className = "fa-gtoast";
        document.body.appendChild(_faToastEl);
      }
      _faToastEl.textContent = msg;
      _faToastEl.hidden = false;
      clearTimeout(_faToastT);
      _faToastT = setTimeout(function () { if (_faToastEl) _faToastEl.hidden = true; }, 2600);
    }
    function faCopyUrl(url, okMsg) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { faToast(okMsg || "링크를 복사했어요!"); }).catch(function () {
          try {
            var ta = document.createElement("textarea"); ta.value = url; ta.style.position = "fixed"; ta.style.opacity = "0";
            document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
            faToast(okMsg || "링크를 복사했어요!");
          } catch (e) { faToast(url); }
        });
      } else {
        try {
          var ta2 = document.createElement("textarea"); ta2.value = url; ta2.style.position = "fixed"; ta2.style.opacity = "0";
          document.body.appendChild(ta2); ta2.select(); document.execCommand("copy"); ta2.remove();
          faToast(okMsg || "링크를 복사했어요!");
        } catch (e) { faToast(url); }
      }
    }

    window.__shareMyProfile = function (openPreview) {
      if (!APP.me || !APP.me.logged_in) {
        if (typeof APP.requireLogin === "function") APP.requireLogin("공개 프로필 · 3D 진열장 공유");
        else location.href = "/login";
        return;
      }
      var handle = (APP.me.nickname || "").trim();
      if (!handle) {
        faToast("먼저 닉네임을 설정해 주세요!");
        if (typeof askNick === "function") askNick("");
        return;
      }
      var path = "/u/" + encodeURIComponent(handle);
      var fullUrl = location.origin + path;
      faCopyUrl(fullUrl, "내 공개 프로필 · 3D 진열장 링크를 복사했어요! (" + path + ")");
      if (openPreview) {
        window.open(path, "_blank", "noopener");
      }
    };

    var ulState = {
      view: "hub",
      tab: "public",
      q: "",
      sort: "recent",
      loading: false,
      lists: [],
      detail: null,
      detailItems: [],
      pickFilm: null,
      addHits: [],
      seq: 0
    };

    function ulPoster(it, sz) {
      var pp = it && it.poster_path ? String(it.poster_path) : "";
      if (pp && pp.charAt(0) === "/") return IMG + (sz || "w342") + pp;
      if (it && it.tmdb_id) return "/api/watch/poster/" + it.tmdb_id + "?lang=ko&sz=" + (sz || "w342");
      return "";
    }

    function openListModalShell() {
      var lm = document.getElementById("listModal");
      if (!lm) return null;
      var wasOpen = !lm.hidden;
      lm.hidden = false;
      bringModalToFront(lm);
      lm.scrollTop = 0;
      if (!wasOpen) triggerOverlayAnim(lm);
      return lm;
    }

    function loadListHub() {
      var seq = ++ulState.seq;
      ulState.loading = true;
      renderListModal();
      var qs = "tab=" + encodeURIComponent(ulState.tab) + "&sort=" + encodeURIComponent(ulState.sort);
      if (ulState.q) qs += "&q=" + encodeURIComponent(ulState.q);
      if (ulState.view === "picker" && ulState.pickFilm && ulState.pickFilm.tmdb_id) {
        qs = "tab=mine&tmdb_id=" + encodeURIComponent(ulState.pickFilm.tmdb_id);
      }
      fetch("/api/lists?" + qs, { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : { ok: false, items: [] }; })
        .then(function (d) {
          if (seq !== ulState.seq) return;
          ulState.loading = false;
          ulState.lists = (d && Array.isArray(d.items)) ? d.items : [];
          renderListModal();
        }).catch(function () {
          if (seq !== ulState.seq) return;
          ulState.loading = false;
          ulState.lists = [];
          renderListModal();
        });
    }

    function loadListDetail(listId) {
      var seq = ++ulState.seq;
      ulState.view = "detail";
      ulState.loading = true;
      ulState.detail = null;
      ulState.detailItems = [];
      ulState.addHits = [];
      renderListModal();
      fetch("/api/lists/" + listId, { credentials: "same-origin" })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (seq !== ulState.seq) return;
          ulState.loading = false;
          if (res.ok && res.d && res.d.ok) {
            ulState.detail = res.d.list;
            ulState.detailItems = res.d.items || [];
          }
          renderListModal();
        }).catch(function () {
          if (seq !== ulState.seq) return;
          ulState.loading = false;
          renderListModal();
        });
    }

    function renderListModal() {
      var lm = document.getElementById("listModal");
      if (!lm || lm.hidden) return;
      var sh = ensureShell(lm, "ms-shell");
      var backSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';
      var loggedIn = !!(APP.me && APP.me.logged_in);

      if (ulState.view === "picker" && ulState.pickFilm) {
        var pf = ulState.pickFilm;
        var rowsHtml = ulState.loading
          ? '<p style="opacity:.65;padding:18px 0;text-align:center">내 리스트 불러오는 중…</p>'
          : (ulState.lists.length
              ? '<div class="ul-pick-list">' + ulState.lists.map(function (ls) {
                  return '<div class="ul-pick-row">' +
                    '<div><b>' + mEsc(ls.title) + '</b><div style="font-size:11.5px;opacity:.68">' +
                      (ls.is_public ? '공개' : '비공개') + ' · 영화 ' + ls.item_count + '편</div></div>' +
                    '<button type="button" class="ul-btn ' + (ls.contains_tmdb ? 'rose' : 'pri') + '" data-ulpick="' + ls.id + '" data-ulhas="' + (ls.contains_tmdb ? '1' : '0') + '">' +
                      (ls.contains_tmdb ? '✓ 담김 (빼기)' : '+ 담기') +
                    '</button>' +
                  '</div>';
                }).join("") + '</div>'
              : '<p style="opacity:.7;text-align:center;padding:14px 0">아직 만든 리스트가 없습니다. 아래에서 바로 만들어 담아 보세요!</p>');

        sh.innerHTML =
          '<div class="mover-hd"><button type="button" class="mover-back" id="ulClose" aria-label="닫기">' + backSvg + '</button><h2>리스트에 담기 · ' + mEsc(pf.title) + '</h2></div>' +
          '<div class="ul-body">' +
            rowsHtml +
            '<form class="ul-form" id="ulQuickCreateForm">' +
              '<b style="font-size:13.5px">새 리스트 만들어 바로 담기</b>' +
              '<input type="text" class="ul-in" id="ulQuickTitle" maxlength="60" placeholder="리스트 제목 (예: 비 오는 밤 볼 홍콩 영화)" required>' +
              '<input type="text" class="ul-in" id="ulQuickNote" maxlength="200" placeholder="이 작품에 대한 한 줄 메모 (선택)">' +
              '<div class="ul-acts">' +
                '<label class="ul-chk"><input type="checkbox" id="ulQuickPub" checked> 공개 리스트</label>' +
                '<button type="submit" class="ul-btn rose" style="margin-left:auto">만들고 담기</button>' +
              '</div>' +
            '</form>' +
          '</div>';

        document.getElementById("ulClose").onclick = function () { lm.hidden = true; lm.classList.remove("anim-in"); };
        Array.prototype.forEach.call(sh.querySelectorAll("[data-ulpick]"), function (b) {
          b.onclick = function () {
            var lid = parseInt(b.getAttribute("data-ulpick"), 10);
            var has = b.getAttribute("data-ulhas") === "1";
            b.disabled = true;
            var prom = has
              ? fetch("/api/lists/" + lid + "/items/" + pf.tmdb_id, { method: "DELETE", credentials: "same-origin" })
              : fetch("/api/lists/" + lid + "/items", {
                  method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(pf)
                });
            prom.then(function (r) { return r.json(); }).then(function (res) {
              if (res && res.ok) {
                faToast(has ? "리스트에서 뺐어요" : "리스트에 담았어요!");
                loadListHub();
              }
            }).catch(function () { b.disabled = false; });
          };
        });
        var qf = document.getElementById("ulQuickCreateForm");
        if (qf) qf.onsubmit = function (ev) {
          ev.preventDefault();
          var t = (document.getElementById("ulQuickTitle").value || "").trim();
          var n = (document.getElementById("ulQuickNote").value || "").trim();
          var pub = !!document.getElementById("ulQuickPub").checked;
          if (t.length < 2) { faToast("제목은 2자 이상 입력해 주세요"); return; }
          fetch("/api/lists", {
            method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: t, is_public: pub, initial_film: { tmdb_id: pf.tmdb_id, title: pf.title, year: pf.year, poster_path: pf.poster_path, note: n } })
          }).then(function (r) { return r.json(); }).then(function (res) {
            if (res && res.ok) { faToast("새 리스트를 만들고 영화를 담았어요!"); loadListHub(); }
            else faToast((res && res.error) || "생성에 실패했어요");
          });
        };
        return;
      }

      if (ulState.view === "create" || ulState.view === "edit") {
        var ed = (ulState.view === "edit" && ulState.detail) ? ulState.detail : null;
        sh.innerHTML =
          '<div class="mover-hd"><button type="button" class="mover-back" id="ulBackHub" aria-label="뒤로">' + backSvg + '</button><h2>' + (ed ? '리스트 수정' : '새 커스텀 리스트 만들기') + '</h2></div>' +
          '<div class="ul-body">' +
            '<form class="ul-form" id="ulEditForm">' +
              '<label style="font-size:12.5px;font-weight:700">리스트 제목</label>' +
              '<input type="text" class="ul-in" id="ulFTitle" maxlength="60" value="' + mEsc(ed ? ed.title : "") + '" placeholder="예: 새벽에 혼자 보기 좋은 슬로우 시네마 10선" required>' +
              '<label style="font-size:12.5px;font-weight:700">소개글 (선택)</label>' +
              '<textarea class="ul-ta" id="ulFDesc" maxlength="400" placeholder="이 리스트의 테마나 선정 기준을 적어 보세요.">' + mEsc(ed ? ed.description : "") + '</textarea>' +
              '<label class="ul-chk"><input type="checkbox" id="ulFPub"' + (!ed || ed.is_public ? ' checked' : '') + '> 모두에게 공개 (내 공개 프로필 · 공유 링크 노출)</label>' +
              '<div class="ul-acts" style="margin-top:6px">' +
                '<button type="submit" class="ul-btn rose">' + (ed ? '수정 저장' : '리스트 만들기') + '</button>' +
                '<button type="button" class="ul-btn" id="ulFCancel">취소</button>' +
              '</div>' +
            '</form>' +
          '</div>';
        document.getElementById("ulBackHub").onclick = function () { if (ed) loadListDetail(ed.id); else { ulState.view = "hub"; loadListHub(); } };
        document.getElementById("ulFCancel").onclick = document.getElementById("ulBackHub").onclick;
        document.getElementById("ulEditForm").onsubmit = function (ev) {
          ev.preventDefault();
          var titleV = (document.getElementById("ulFTitle").value || "").trim();
          var descV = (document.getElementById("ulFDesc").value || "").trim();
          var pubV = !!document.getElementById("ulFPub").checked;
          if (titleV.length < 2) { faToast("제목은 2자 이상 입력해 주세요"); return; }
          var url = ed ? ("/api/lists/" + ed.id) : "/api/lists";
          var method = ed ? "PATCH" : "POST";
          fetch(url, {
            method: method, credentials: "same-origin", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: titleV, description: descV, is_public: pubV })
          }).then(function (r) { return r.json(); }).then(function (res) {
            if (res && res.ok) {
              faToast(ed ? "리스트를 수정했어요!" : "새 리스트를 만들었어요!");
              loadListDetail(res.id || (ed && ed.id));
            } else faToast((res && res.error) || "저장에 실패했어요");
          });
        };
        return;
      }

      if (ulState.view === "detail") {
        var dl = ulState.detail;
        var bodyD = ulState.loading
          ? '<p style="text-align:center;opacity:.65;padding:36px 0">리스트를 불러오는 중…</p>'
          : (!dl
              ? '<p style="text-align:center;opacity:.65;padding:36px 0">리스트를 찾을 수 없습니다.</p>'
              : (
                  '<div class="ul-form">' +
                    '<div class="ul-top">' +
                      '<div><h3 style="margin:0;font-size:19px;font-weight:800">' + mEsc(dl.title) + '</h3>' +
                      '<div style="font-size:12px;opacity:.72;margin-top:4px">by <a href="' + mEsc(dl.author_profile_path) + '" target="_blank" rel="noopener" style="text-decoration:underline;font-weight:700">' + mEsc(dl.author) + '</a> · ' + (dl.is_public ? '공개' : '비공개') + ' · ' + ulState.detailItems.length + '편</div></div>' +
                      '<div class="ul-acts">' +
                        '<button type="button" class="ul-btn ' + (dl.liked ? 'rose' : '') + '" id="ulLikeBtn">♥ ' + dl.like_count + '</button>' +
                        (dl.is_public ? '<button type="button" class="ul-btn pri" id="ulShareBtn">공유 링크 복사</button>' : '') +
                        (dl.is_owner ? '<button type="button" class="ul-btn" id="ulEditBtn">편집</button><button type="button" class="ul-btn danger" id="ulDelBtn">삭제</button>' : '') +
                      '</div>' +
                    '</div>' +
                    (dl.description ? '<p style="margin:4px 0 0;font-size:13.5px;opacity:.85;line-height:1.55">' + mEsc(dl.description) + '</p>' : '') +
                  '</div>' +
                  (dl.is_owner
                    ? '<div class="ul-form">' +
                        '<b style="font-size:13px">이 리스트에 영화 추가</b>' +
                        '<div class="ul-search-row">' +
                          '<input type="text" class="ul-in" id="ulAddQ" placeholder="추가할 영화 제목 검색…">' +
                          '<button type="button" class="ul-btn pri" id="ulAddSearchBtn">검색</button>' +
                        '</div>' +
                        '<input type="text" class="ul-in" id="ulAddNote" maxlength="200" placeholder="큐레이터 한 줄 메모 (선택 · 검색 결과 클릭 시 함께 저장)">' +
                        (ulState.addHits.length
                          ? '<div class="ul-search-hits">' + ulState.addHits.slice(0, 6).map(function (h, idx) {
                              var pu = h.poster_path ? (IMG + "w92" + h.poster_path) : "";
                              return '<button type="button" class="ul-hit" data-uladd="' + idx + '">' +
                                (pu ? '<img src="' + pu + '" alt="">' : '') +
                                '<div><b>' + mEsc(h.title || h.original_title) + '</b><div style="font-size:11.5px;opacity:.68">' + mEsc(String(h.release_date || "").slice(0, 4)) + '</div></div>' +
                              '</button>';
                            }).join("") + '</div>'
                          : '') +
                      '</div>'
                    : '') +
                  (ulState.detailItems.length
                    ? '<div class="ul-items">' + ulState.detailItems.map(function (it) {
                        return '<div class="ul-mcard">' +
                          '<button type="button" class="ul-mpost" data-ulopen="' + it.tmdb_id + '" data-ultitle="' + mEsc(it.title) + '" data-ulyr="' + mEsc(it.year) + '" data-ulpost="' + mEsc(ulPoster(it, "w342")) + '">' +
                            '<img src="' + mEsc(ulPoster(it, "w342")) + '" alt="" loading="lazy">' +
                          '</button>' +
                          (dl.is_owner ? '<button type="button" class="ul-mrm" data-ulrm="' + it.tmdb_id + '" aria-label="리스트에서 빼기">×</button>' : '') +
                          '<span class="ul-mti">' + mEsc(it.title || ("영화 #" + it.tmdb_id)) + '</span>' +
                          (it.note ? '<span class="ul-mnote">' + mEsc(it.note) + '</span>' : '') +
                        '</div>';
                      }).join("") + '</div>'
                    : '<p style="text-align:center;opacity:.65;padding:24px 0">아직 담긴 영화가 없습니다.</p>')
                ));

        sh.innerHTML =
          '<div class="mover-hd"><button type="button" class="mover-back" id="ulBackHub" aria-label="목록으로">' + backSvg + '</button><h2>' + mEsc(dl ? dl.title : "커스텀 리스트") + '</h2></div>' +
          '<div class="ul-body">' + bodyD + '</div>';

        document.getElementById("ulBackHub").onclick = function () { ulState.view = "hub"; loadListHub(); };
        if (dl) {
          var lb = document.getElementById("ulLikeBtn");
          if (lb) lb.onclick = function () {
            if (!loggedIn) { APP.requireLogin("리스트 좋아요"); return; }
            fetch("/api/lists/" + dl.id + "/like", { method: dl.liked ? "DELETE" : "POST", credentials: "same-origin" })
              .then(function (r) { return r.json(); }).then(function (res) {
                if (res && res.ok) { dl.liked = !!res.liked; dl.like_count = res.like_count; renderListModal(); }
              });
          };
          var sb = document.getElementById("ulShareBtn");
          if (sb) sb.onclick = function () { faCopyUrl(location.origin + "/list/" + dl.id, "리스트 공유 링크를 복사했어요!"); };
          var eb = document.getElementById("ulEditBtn");
          if (eb) eb.onclick = function () { ulState.view = "edit"; renderListModal(); };
          var db = document.getElementById("ulDelBtn");
          if (db) db.onclick = function () {
            if (!confirm("이 리스트를 삭제할까요?")) return;
            fetch("/api/lists/" + dl.id, { method: "DELETE", credentials: "same-origin" })
              .then(function (r) { return r.json(); }).then(function (res) {
                if (res && res.ok) { faToast("리스트를 삭제했어요"); ulState.view = "hub"; loadListHub(); }
              });
          };
          var doAddSearch = function () {
            var qv = (document.getElementById("ulAddQ").value || "").trim();
            if (qv.length < 2) return;
            APP.searchMovies(qv).then(function (hits) {
              ulState.addHits = hits || [];
              renderListModal();
              var inp = document.getElementById("ulAddQ"); if (inp) inp.value = qv;
            }).catch(function () {});
          };
          var asb = document.getElementById("ulAddSearchBtn");
          if (asb) asb.onclick = doAddSearch;
          var aqi = document.getElementById("ulAddQ");
          if (aqi) aqi.onkeydown = function (ev) { if (ev.key === "Enter") { ev.preventDefault(); doAddSearch(); } };
          Array.prototype.forEach.call(sh.querySelectorAll("[data-uladd]"), function (b) {
            b.onclick = function () {
              var h = ulState.addHits[parseInt(b.getAttribute("data-uladd"), 10)];
              if (!h) return;
              var noteV = (document.getElementById("ulAddNote") && document.getElementById("ulAddNote").value || "").trim();
              fetch("/api/lists/" + dl.id + "/items", {
                method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tmdb_id: h.id, title: h.title || h.original_title || "", year: String(h.release_date || "").slice(0, 4), poster_path: h.poster_path || "", note: noteV })
              }).then(function (r) { return r.json(); }).then(function (res) {
                if (res && res.ok) { faToast((h.title || "영화") + "을(를) 리스트에 담았어요!"); loadListDetail(dl.id); }
              });
            };
          });
          Array.prototype.forEach.call(sh.querySelectorAll("[data-ulrm]"), function (b) {
            b.onclick = function (ev) {
              ev.stopPropagation();
              var tidRm = parseInt(b.getAttribute("data-ulrm"), 10);
              fetch("/api/lists/" + dl.id + "/items/" + tidRm, { method: "DELETE", credentials: "same-origin" })
                .then(function (r) { return r.json(); }).then(function (res) {
                  if (res && res.ok) loadListDetail(dl.id);
                });
            };
          });
          Array.prototype.forEach.call(sh.querySelectorAll("[data-ulopen]"), function (b) {
            b.onclick = function () {
              openMobileDetail({
                kind: "tmdb", id: null,
                tmdbId: parseInt(b.getAttribute("data-ulopen"), 10),
                title: b.getAttribute("data-ultitle") || "",
                year: b.getAttribute("data-ulyr") || "",
                poster: b.getAttribute("data-ulpost") || ""
              });
            };
          });
        }
        return;
      }

      // ── 뷰 1: 커스텀 리스트 허브 (공개 · 내 리스트 · 좋아요) ──
      var cardsHtml = ulState.loading
        ? '<p style="text-align:center;opacity:.65;padding:36px 0">리스트를 불러오는 중…</p>'
        : (ulState.lists.length
            ? '<div class="ul-grid">' + ulState.lists.map(function (ls) {
                var pv = ls.previews || [];
                var fan = [0, 1, 2, 3].map(function (idx) {
                  var p = pv[idx];
                  return p ? '<img src="' + mEsc(ulPoster(p, "w185")) + '" alt="" loading="lazy">' : '<span></span>';
                }).join("");
                return '<button type="button" class="ul-card" data-ullid="' + ls.id + '">' +
                  '<div class="ul-fan">' + fan + '</div>' +
                  '<b>' + mEsc(ls.title) + (ls.is_public ? '' : ' (비공개)') + '</b>' +
                  (ls.description ? '<p>' + mEsc(ls.description) + '</p>' : '') +
                  '<div class="ul-card-meta"><span>' + mEsc(ls.author) + ' · ' + ls.item_count + '편</span><span>♥ ' + ls.like_count + '</span></div>' +
                '</button>';
              }).join("") + '</div>'
            : '<p style="text-align:center;opacity:.68;padding:38px 10px">' +
                (ulState.tab === "mine" ? '아직 만든 리스트가 없습니다. 위의 [+ 새 리스트] 버튼으로 나만의 영화 리스트를 만들어 보세요!' : '아직 등록된 리스트가 없습니다.') +
              '</p>');

      sh.innerHTML =
        '<div class="mover-hd">' +
          '<button type="button" class="mover-back" id="ulClose" aria-label="닫기">' + backSvg + '</button>' +
          '<h2>유저 커스텀 리스트</h2>' +
          (loggedIn ? '<button type="button" class="ul-btn" id="ulShareProfBtn" style="margin-left:auto">내 3D 진열장 공유</button>' : '') +
        '</div>' +
        '<div class="ul-body">' +
          '<div class="ul-top">' +
            '<div class="ul-tabs">' +
              '<button type="button" data-ultab="public" aria-pressed="' + (ulState.tab === "public") + '">공개 리스트</button>' +
              '<button type="button" data-ultab="mine" aria-pressed="' + (ulState.tab === "mine") + '">내 리스트</button>' +
              '<button type="button" data-ultab="liked" aria-pressed="' + (ulState.tab === "liked") + '">좋아요</button>' +
            '</div>' +
            '<button type="button" class="ul-create-btn" id="ulNewBtn">+ 새 리스트</button>' +
          '</div>' +
          '<div class="ul-search-row">' +
            '<input type="text" class="ul-in" id="ulSearchIn" value="' + mEsc(ulState.q) + '" placeholder="리스트 제목 · 키워드 · 작성자 검색">' +
            '<button type="button" class="ul-btn" id="ulSortBtn">' + (ulState.sort === "popular" ? '인기순' : '최신순') + '</button>' +
          '</div>' +
          cardsHtml +
        '</div>';

      document.getElementById("ulClose").onclick = function () { lm.hidden = true; lm.classList.remove("anim-in"); };
      var spb = document.getElementById("ulShareProfBtn");
      if (spb) spb.onclick = function () { window.__shareMyProfile(true); };
      document.getElementById("ulNewBtn").onclick = function () {
        if (!loggedIn) { APP.requireLogin("커스텀 리스트 만들기"); return; }
        ulState.view = "create";
        renderListModal();
      };
      Array.prototype.forEach.call(sh.querySelectorAll("[data-ultab]"), function (b) {
        b.onclick = function () {
          var t = b.getAttribute("data-ultab");
          if ((t === "mine" || t === "liked") && !loggedIn) { APP.requireLogin("내 리스트"); return; }
          ulState.tab = t;
          loadListHub();
        };
      });
      var sortB = document.getElementById("ulSortBtn");
      if (sortB) sortB.onclick = function () { ulState.sort = (ulState.sort === "popular") ? "recent" : "popular"; loadListHub(); };
      var sIn = document.getElementById("ulSearchIn");
      if (sIn) sIn.onkeydown = function (ev) { if (ev.key === "Enter") { ulState.q = (sIn.value || "").trim(); loadListHub(); } };
      Array.prototype.forEach.call(sh.querySelectorAll("[data-ullid]"), function (b) {
        b.onclick = function () { loadListDetail(parseInt(b.getAttribute("data-ullid"), 10)); };
      });
    }

    window.__openListHub = function (initialTab) {
      if (!openListModalShell()) return;
      ulState.view = "hub";
      if (initialTab) ulState.tab = initialTab;
      ulState.pickFilm = null;
      loadListHub();
    };
    window.__openAddToList = function (filmObj) {
      if (!APP.me || !APP.me.logged_in) {
        if (typeof APP.requireLogin === "function") APP.requireLogin("커스텀 리스트에 담기");
        return;
      }
      if (!openListModalShell()) return;
      ulState.view = "picker";
      ulState.pickFilm = filmObj;
      loadListHub();
    };
    var listModalEl = document.getElementById("listModal");
    if (listModalEl) listModalEl.addEventListener("click", function (e) {
      if (e.target === listModalEl) { listModalEl.hidden = true; listModalEl.classList.remove("anim-in"); }
    });



    window.__handleStillViewerKey = function (e) {
      if (e.key === "Escape") { e.preventDefault(); closeStillViewer(); return true; }
      if (e.key === "ArrowLeft" && svState.urls.length > 1) { e.preventDefault(); svState.idx--; renderStillViewer(); return true; }
      if (e.key === "ArrowRight" && svState.urls.length > 1) { e.preventDefault(); svState.idx++; renderStillViewer(); return true; }
      return false;
    };
  };
})();
