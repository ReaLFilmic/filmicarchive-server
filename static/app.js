(function () {
  "use strict";

  /* 지연 직렬화: 초기 부팅 시 46KB DOM 직렬화 비용을 없애고 #bake 클릭 시에만 생성 */
  var SELF = null;

  /* ── 모듈이 공유하는 별점 · 이미지 저장소 ── */
  var records = {}, subs = [];
  var dirty = {}, saveTimer = null, retryN = 0, syncWarned = false;
  /* 내부 id → TMDB 번호. 서버는 TMDB 번호만 알아듣습니다. */
  var TMDBOF = {};
  window.APP = {
    keysBaked: false,
    records: records,
    media: {},
    library: [],
    rec: function (id) {
      return records[id] || (records[id] = { score: 0, status: "", comment: "", spoiler: false, at: "" });
    },
    score: function (id) { return records[id] ? (records[id].score || 0) : 0; },
    setScore: function (id, v) {
      if (!isGuestCollageMode() && !this.requireLogin("별점 평가")) return false;
      this.rec(id).score = v || 0;
      if (isGuestCollageMode()) saveGuestCollage();
      else this.persist(id);
      this.notify();
      return true;
    },

    /* ── 기록 저장 ──
       서재와 기록은 로그인한 계정의 서버에만 저장합니다. (비로그인 브라우저 누적·자동 합산 차단)
       me 가 null 이면 아직 확인 전, false 면 로그인 안 한 상태입니다. */
    me: null,

    requireLogin: function (actionLabel) {
      if (this.me && this.me.logged_in) return true;
      var wrap = document.getElementById("authwrap");
      var title = document.getElementById("authTitle");
      var msg = document.getElementById("authMsg");
      if (wrap) {
        if (title) title.textContent = actionLabel ? (actionLabel + " — 로그인 필요") : "로그인이 필요합니다";
        if (msg) msg.textContent = "서재 담기 · 별점 평가 · 코멘트 저장은 로그인 후 이용할 수 있습니다. 계정에 안전하게 저장되어 브라우저에 섞이지 않습니다.";
        wrap.hidden = false;
      } else {
        location.href = "/login";
      }
      return false;
    },

    /* 별점을 연달아 누르면 요청이 쏟아지므로 조금 모아서 보냅니다. */
    persist: function (id) {
      if (!this.me || !this.me.logged_in) return;
      var self = this;
      if (id) dirty[id] = 1;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () { self.flush(); }, 400);
    },

    /* 서재에서 내부 id 로 작품을 찾습니다. */
    findById: function (id) {
      return APP.library.filter(function (x) { return x.id === id; })[0] || null;
    },

    /* 내부 id → TMDB 번호. 서버는 TMDB 번호만 알아듣습니다.
       부팅 때 만든 표(TMDBOF)에만 기대면, 그 뒤에 담은 작품(가져오기·직접 담기)은
       번호를 못 찾아 서버로 가지 못했습니다. 그래서 서재·불러온 정보·id 모양(t123)에서도 찾습니다. */
    tmdbIdOf: function (id) {
      var f = APP.findById(id);
      var t = (f && f.tmdbId) || TMDBOF[id] || (APP.media[id] && APP.media[id].tmdbId);
      if (!t) { var m = /^(?:t|demo_)(\d+)$/.exec(String(id)); if (m) t = +m[1]; }
      if (t) TMDBOF[id] = t;
      return t || null;
    },

    /* 저장이 실패했을 때 조용히 넘어가면 사용자는 모릅니다. 화면에 알립니다. */
    syncFail: function (why, ids) {
      ids.forEach(function (id) { dirty[id] = 1; });          // 다음 시도에 다시 보냅니다
      syncWarned = true;
      if (why === "auth") {
        toast("로그인이 풀렸습니다", "서버에 저장되지 않았습니다. 다시 로그인해 주세요.", 0);
        return;                                               // 로그인 전에는 재시도가 소용없습니다
      }
      toast("서버에 저장하지 못했습니다", "잠시 뒤 다시 시도합니다", 0);
      if (retryN++ < 3) setTimeout(function () { APP.flush(); }, 4000 * retryN);
    },

    flush: function () {
      if (!this.me || !this.me.logged_in) {
        /* 비로그인 시 브라우저에 기록을 쌓지 않습니다. */
        dirty = {};
        return Promise.resolve({ sent: 0, skipped: 0, failed: 0 });
      }
      /* 로그인 후 — 바뀐 것만 서버로 보냅니다 */
      var ids = Object.keys(dirty);
      dirty = {};
      var rows = [], rowIds = [], skipped = 0, skippedIds = [];
      ids.forEach(function (id) {
        var t = APP.tmdbIdOf(id);
        if (!t) { skipped++; skippedIds.push(id); return; }     // TMDB 번호가 없으면 보낼 수 없습니다
        var r = records[id] || {};
        rows.push({
          tmdb_id: t,
          score: r.score || null,
          comment: r.comment || null,
          watched_at: r.at || null,
          status: r.status || null,
          spoiler: !!r.spoiler
        });
        rowIds.push(id);
      });
      if (!rows.length) return Promise.resolve({ sent: 0, skipped: skipped, failed: 0 });

      var post = function (url, body) {
        return fetch(url, {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
      };

      /* 서버가 아직 /bulk 를 모르면(옛 서버) 한 편씩 보냅니다. */
      function sendEach(from, to) {
        var bad = 0, i = from;
        function next() {
          if (i >= to) return Promise.resolve(bad ? "fail" : "ok");
          var k = i++;
          return post("/api/records", rows[k]).then(function (r) {
            if (r.status === 401) { bad++; return "auth"; }
            if (!r.ok) bad++;
          }).catch(function () { bad++; }).then(function (x) {
            return x === "auth" ? "auth" : next();
          });
        }
        return next();
      }

      /* 100편씩 끊어 보냅니다. 요청 하나에 DB 연결 하나만 씁니다. */
      var STEP = 100, jobs = [];
      for (var i = 0; i < rows.length; i += STEP) (function (from) {
        var to = Math.min(from + STEP, rows.length);
        jobs.push(function () {
          return post("/api/records/bulk", { records: rows.slice(from, to) }).then(function (r) {
            if (r.status === 401) return "auth";
            if (r.status === 404 || r.status === 405) return sendEach(from, to);
            return r.ok ? "ok" : "fail";
          }).catch(function () { return "fail"; }).then(function (res) {
            return { res: res, from: from, to: to };
          });
        });
      })(i);

      var outcome = [];
      return jobs.reduce(function (p, job) {
        return p.then(function () { return job().then(function (o) { outcome.push(o); }); });
      }, Promise.resolve()).then(function () {
        var failed = 0, auth = false, sent = 0;
        outcome.forEach(function (o) {
          if (o.res === "ok") { sent += o.to - o.from; return; }
          failed += o.to - o.from;
          if (o.res === "auth") auth = true;
          APP.syncFail(o.res === "auth" ? "auth" : "fail", rowIds.slice(o.from, o.to));
        });
        if (!failed) {
          retryN = 0;
          if (syncWarned) { syncWarned = false; toast(null); }
        }
        return { sent: sent, skipped: skipped, failed: failed };
      });
    },

    /* 로그인 상태를 확인하고, 로그인한 계정의 서재와 서버 기록만 불러옵니다.
       예전에 비로그인 상태로 브라우저에 쌓였던 공용 데이터(records/library/removed)는
       자동 합산되지 않도록 즉시 비웁니다. */
    boot: function () {
      var self = this;
      try {
        Store.del("records");
        Store.del("library");
        Store.del("removed");
      } catch (e) {}

      // <head> 최상단 0ms 단일 요청(/me?with_records=1)을 재사용해 왕복 1회 + 401 오류 0건 부팅!
      var _early = window.__FA_EARLY__ || null;
      var meProm = (_early && _early.me) ? _early.me : fetch("/me?with_records=1", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : { logged_in: false }; })
        .catch(function () { return { logged_in: false }; });
      if (_early) { _early.me = null; }

      return meProm
        .then(function (d) {
          self.me = (d && d.logged_in) ? d : false;
          if (!self.me) {
            /* 비로그인 상태: 서재와 기록을 완전히 비워 둡니다. */
            APP.library = [];
            REMOVED = {};
            Object.keys(records).forEach(function (k) { delete records[k]; });
            libRefresh();
            return null;
          }
          /* 로그인 상태: /me?with_records=1 에 동봉된 records 를 그대로 활용 (미포함 시에만 폴백 요청) */
          var uid = self.me.id;
          var recProm = Array.isArray(d.records)
            ? Promise.resolve(d.records)
            : fetch("/api/records", { credentials: "same-origin" })
                .then(function (r) { return r.ok ? r.json() : null; })
                .catch(function () { return null; });
          return Promise.all([
            Store.get("removed:u" + uid),
            Store.get("library:u" + uid),
            recProm
          ]).then(function (res) {
            try { REMOVED = JSON.parse(res[0]) || {}; } catch (e) { REMOVED = {}; }
            var saved = [];
            try { saved = JSON.parse(res[1]) || []; } catch (e) {}
            APP.library = [];
            saved.forEach(function (f) {
              if (f && f.id && !REMOVED[f.id] && !APP.library.some(function (g) { return g.id === f.id; })) {
                APP.library.push(f);
              }
            });
            APP.library.forEach(function (f) { if (f.tmdbId) TMDBOF[f.id] = f.tmdbId; });
            var preList = res[2];
            var srvMeta = (d && d.meta_map && typeof d.meta_map === "object") ? d.meta_map : null;
            var libByTid = {};
            APP.library.forEach(function (x) { if (x && x.tmdbId) libByTid[x.tmdbId] = x; });
            if (Array.isArray(preList)) {
              APP.serverOnly = [];
              var addedFromSrv = 0;
              preList.forEach(function (row) {
                var tid = row.tmdb_id;
                var f = libByTid[tid];
                if (!f && srvMeta && srvMeta[String(tid)] && !REMOVED["t" + tid]) {
                  f = makeFilmFromServerMeta(srvMeta[String(tid)]);
                  if (f) {
                    APP.library.push(f);
                    libByTid[tid] = f;
                    addedFromSrv++;
                  }
                }
                var id = f ? f.id : ("t" + tid);
                if (!f) APP.serverOnly.push(tid);
                TMDBOF[id] = tid;
                records[id] = {
                  score: row.score || 0, status: row.status || "",
                  comment: row.comment || "", spoiler: !!row.spoiler, at: row.watched_at || ""
                };
              });
              if (addedFromSrv > 0) {
                try { libSave(); saveMediaDebounced(); } catch (e) {}
              }
              /* 현재 브라우저에 이미 285편 등이 있으면 서버 영구 DB에도 1회 조용히 동기화 -> 다음 재로그인 0.05초 복원! */
              if (d && Number(d.meta_missing || 0) > 0 && APP.library.length > 0) {
                setTimeout(function () { seedServerFilmMeta(APP.library, srvMeta); }, 1800);
              }
              return true;
            }
            return self.pullServer();
          }).then(function () {
            libRefresh();
          });
        })
        .then(function () {
          self.notify();
          if (self.me) {
            var hasMissing = !!(APP.serverOnly && APP.serverOnly.length);
            var bgDelay = hasMissing ? 120 : ((window.innerWidth <= 760) ? 1200 : 250);
            setTimeout(function () {
              try { hydrateLibraryPosters(); } catch (e) {}
              try {
                self.restoreMissing()
                  .then(function () { try { hydrateLibraryPosters(); } catch (e) {} })
                  .catch(function () {});
              } catch (e) {}
            }, bgDelay);
            setTimeout(function () {
              try { if (typeof APP.loadCfPredictions === "function") APP.loadCfPredictions(false); } catch (e) {}
            }, bgDelay + 500);
          }
        });
    },

    pullLocal: function () { return Promise.resolve(); },

    /* 서버에 있는 기록을 받습니다. 성공하면 true. */
    serverOnly: [],
    pullServer: function () {
      return fetch("/api/records", { credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (list) {
          APP.serverOnly = [];
          /* 서버는 TMDB 번호로 돌려주므로, 서재의 내부 id 로 되돌립니다.
             서재에 없는 작품의 id 는 "t" + 번호 — 나중에 담길 때의 id 와 같아서
             담기는 순간 이 기록이 그대로 붙습니다. */
          (list || []).forEach(function (row) {
            var f = APP.library.filter(function (x) {
              return x.tmdbId === row.tmdb_id;
            })[0];
            var id = f ? f.id : ("t" + row.tmdb_id);
            if (!f) APP.serverOnly.push(row.tmdb_id);
            TMDBOF[id] = row.tmdb_id;
            records[id] = {
              score: row.score || 0,
              status: row.status || "",
              comment: row.comment || "",
              spoiler: !!row.spoiler,
              at: row.watched_at || ""
            };
          });
          return true;
        })
        .catch(function () { return false; });
    },

    /* 서버에는 기록(별점·코멘트)만 있고 작품 목록은 이 브라우저에만 있습니다.
       다른 주소·기기·브라우저에서 열면 기록은 받았는데 보여 줄 작품이 없어 비어 보입니다.
       그래서 서버에 기록이 있는데 서재에 없는 작품을 TMDB 에서 다시 담습니다. */
    restoreMissing: function () {
      var want = (APP.serverOnly || []).filter(function (t) {
        return !APP.findByTmdb(t) && !REMOVED["t" + t];
      });
      if (!want.length) return Promise.resolve(0);

      // 1순위: 서버 영구 PostgreSQL 캐시 + 16-스레드 병렬 배치 복원 (/api/tmdb/hydrate-library)
      //        285편 기준 기존 570회 순차 요청(40초+) -> 5회 배치(~2~3초), 다음 재로그인부터 0.05초!
      if (location.protocol === "http:" || location.protocol === "https:") {
        var CHUNK = 60, got = 0, done = 0;
        var chunks = [];
        for (var ci = 0; ci < want.length; ci += CHUNK) chunks.push(want.slice(ci, ci + CHUNK));
        toast("서버에 저장된 작품을 고속 복원 중", "0 / " + want.length + "편", 0);
        var pChain = Promise.resolve();
        chunks.forEach(function (idsChunk) {
          pChain = pChain.then(function () {
            return fetch("/api/tmdb/hydrate-library", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({ ids: idsChunk })
            }).then(function (r) { return r.ok ? r.json() : null; }).then(function (res) {
              var map = (res && res.ok && res.items) ? res.items : {};
              var batchAdded = 0;
              idsChunk.forEach(function (tid) {
                if (APP.findByTmdb(tid)) return;
                var meta = map[String(tid)];
                if (meta) {
                  var f = makeFilmFromServerMeta(meta);
                  if (f) {
                    APP.library.push(f);
                    batchAdded++;
                    got++;
                  }
                }
              });
              done += idsChunk.length;
              toast("서버에 저장된 작품을 고속 복원 중", Math.min(done, want.length) + " / " + want.length + "편",
                    Math.round(Math.min(done, want.length) / want.length * 100));
              if (batchAdded > 0) {
                try { libSave(); libRefresh(); APP.notify(); } catch (e) {}
              }
            }).catch(function () { done += idsChunk.length; });
          });
        });
        return pChain.then(function () {
          toast(null);
          APP.serverOnly = want.filter(function (t) { return !APP.findByTmdb(t); });
          saveMediaDebounced(true);
          libSave(); libRefresh();
          if (got > 0) APP.notify();
          return got;
        });
      }
      return Promise.resolve(0);
    },

    /* 로그인 전에 이 브라우저에 담아 둔 기록 중 서버에 없는 것을 서버로 한 번 올립니다.
       전부 올라간 경우에만 브라우저 사본을 지웁니다. */
    liftLocal: function () {
      try { Store.del("records"); } catch (e) {}
      return Promise.resolve();
    },
    /* 화면(iframe)은 서재가 바뀌면 통째로 새로 만들어집니다(rebuild).
       그런데 지워진 화면이 걸어 둔 구독은 그대로 남아, 알림이 올 때마다 죽은 화면이 먼저 실행됩니다.
       특히 기록 화면의 죽은 구독이 APP.pendingRecord 를 먼저 가져가 버려서,
       새 기록 화면은 열 작품을 모른 채 맨 앞 작품(예: 인터스텔라)만 계속 보여 줬습니다.
       그래서 구독할 때 "누구의 함수인지" 를 적어 두고, 지워진 화면의 구독은 버립니다. */
    subscribe: function (name, fn) {
      var owner = null;
      try { owner = fn.constructor("return this")(); } catch (e) {}   // 함수가 만들어진 창
      subs.push({ name: name, fn: fn, owner: owner });
    },
    notify: function (from) {
      subs = subs.filter(function (s) {
        if (!s.owner || s.owner === window) return true;               // 부모 자신의 구독
        try { return !!(s.owner.frameElement && s.owner.frameElement.isConnected); }
        catch (e) { return false; }
      });
      subs.slice().forEach(function (s) {
        if (s.name === from) return;
        try { s.fn(); } catch (e) {}
      });
    }
  };

  /* ══════════════════════════════════════════════════════════════
     방법 1 — 아래 따옴표 안에 키를 붙여넣으면 열 때마다 자동으로 씁니다.

       MY_TMDB_KEY 에 32자 키를 넣습니다

     가장 확실하지만, 이 파일을 GitHub 같은 공개 저장소에 올리면
     키가 그대로 노출됩니다. 공개하기 전에 반드시 지우고 TMDB 에서
     키를 재발급하세요. (.gitignore 에 이 파일을 넣는 것도 방법입니다)

     방법 2 — 패널의 "이 키를 심은 파일 내려받기" 버튼이 방법 1 을 대신 해줍니다.
     지금 넣은 키를 이 자리에 채워 넣은 새 HTML 파일을 만들어 줍니다.

     방법 3 — "저장" 체크박스를 켜두면 브라우저에 보관됩니다.
     파일에는 남지 않으니 공유하기 안전하지만, 브라우저를 바꾸면 다시 넣어야 합니다.
     ══════════════════════════════════════════════════════════════ */
  var TMDB_PROXY_SENTINEL = "__SERVER_TMDB_PROXY_MODE__";
  var MY_TMDB_KEY = (location.protocol === "http:" || location.protocol === "https:") ? TMDB_PROXY_SENTINEL : "";
  var MY_OMDB_KEY = "";
  var MY_KOBIS_KEY = "";
  var MY_CINEMA_CSV = "";
  var MY_SCHEDULE_CSV = "";

  /* ══════════ TMDB 불러오기 ══════════ */
  var IMG = "https://image.tmdb.org/t/p/";
  var CACHE_VER = 1;

  /* 쓸 수 있는 저장소를 찾습니다. 환경에 따라 없을 수도 있습니다. */
  var Store = (function () {
    var ls = null, ws = null;
    try { localStorage.setItem("__probe", "1"); localStorage.removeItem("__probe"); ls = localStorage; }
    catch (e) {}
    try { if (window.storage && window.storage.set) ws = window.storage; } catch (e) {}
    function ok(v) { return Promise.resolve(v); }
    return {
      where: ws ? "앱 저장소" : (ls ? "이 브라우저" : null),
      get: function (n) {
        if (ws) { try { return ws.get(n).then(function (r) { return (r && r.value) || ""; })
                              .catch(function () { return ""; }); } catch (e) {} }
        if (ls) { try { return ok(ls.getItem(n) || ""); } catch (e) {} }
        return ok("");
      },
      set: function (n, v) {
        if (ws) { try { return ws.set(n, v).catch(function () {}); } catch (e) {} }
        if (ls) { try { ls.setItem(n, v); } catch (e) {} }
        return ok();
      },
      del: function (n) {
        if (ws) { try { return ws.delete(n).catch(function () {}); } catch (e) {} }
        if (ls) { try { ls.removeItem(n); } catch (e) {} }
        return ok();
      }
    };
  })();
  var $ = function (id) { return document.getElementById(id); };

  function toast(title, sub, pct) {
    var t = $("toast");
    if (!t) return;
    if (title === null) { t.hidden = true; return; }
    t.hidden = false;
    $("toastT").textContent = title;
    $("toastS").textContent = sub || "";
    $("toastB").style.width = (pct == null ? 0 : pct) + "%";
  }

  function log(m) { $("log").innerHTML = m; }

  /* TMDB 는 두 가지 인증을 씁니다.
       v3 API Key      — 32자 16진수. 주소에 api_key= 로 붙입니다.
       v4 Read Token   — eyJ... 로 시작하는 아주 긴 문자열. Authorization 헤더로 보냅니다.
     설정 화면에 둘 다 보이기 때문에 어느 쪽을 붙여넣어도 되게 자동으로 가릅니다. */
  function auth(key) {
    if (key === TMDB_PROXY_SENTINEL) {
      return { proxy: true, bearer: false, key: "", label: "서버 보안 프록시" };
    }
    var isToken = key.length > 80 || key.slice(0, 3) === "eyJ";
    return { proxy: false, bearer: isToken, key: key,
             label: isToken ? "v4 읽기 토큰" : "v3 API 키" };
  }

  var _tmdbMemCache = {};    // url -> { exp, data }
  var _tmdbInflight = {};    // url -> Promise
  var _tmdbMemKeys  = [];

  function tmdb(path, a, extra) {
    var u, opt;
    if (a && a.proxy) {
      u = "/api/tmdb" + path +
          (path.indexOf("?") < 0 ? "?" : "&") +
          "language=ko-KR" + (extra || "");
      opt = { credentials: "same-origin" };
    } else {
      u = "https://api.themoviedb.org/3" + path +
          (path.indexOf("?") < 0 ? "?" : "&") +
          (a.bearer ? "" : "api_key=" + encodeURIComponent(a.key) + "&") +
          "language=ko-KR" + (extra || "");
      opt = a.bearer ? { headers: { Authorization: "Bearer " + a.key } } : {};
    }
    var nowMs = Date.now();
    var hit = _tmdbMemCache[u];
    if (hit && hit.exp > nowMs) return Promise.resolve(hit.data);
    if (_tmdbInflight[u]) return _tmdbInflight[u];

    var p = fetch(u, opt).then(function (r) {
      if (r.status === 401) { var e = new Error("키가 거부되었습니다 (401)"); e.code = 401; throw e; }
      if (r.status === 404) { var e4 = new Error("경로를 찾을 수 없습니다 (404)"); e4.code = 404; throw e4; }
      if (r.status === 429) { var e9 = new Error("요청이 너무 잦습니다 (429)"); e9.code = 429; throw e9; }
      if (!r.ok) { var ex = new Error("요청 실패 (" + r.status + ")"); ex.code = r.status; throw ex; }
      return r.json();
    }, function (netErr) {
      var e = new Error("네트워크 요청 자체가 막혔습니다 (" + (netErr && netErr.message || "fetch 실패") + ")");
      e.code = "net";
      throw e;
    }).then(function (data) {
      delete _tmdbInflight[u];
      if (data && typeof data === "object") {
        if (!_tmdbMemCache[u]) _tmdbMemKeys.push(u);
        _tmdbMemCache[u] = { exp: Date.now() + 900000, data: data };
        if (_tmdbMemKeys.length > 360) {
          var drop = _tmdbMemKeys.splice(0, 80);
          drop.forEach(function (dk) { delete _tmdbMemCache[dk]; });
        }
      }
      return data;
    }, function (err) {
      delete _tmdbInflight[u];
      throw err;
    });
    _tmdbInflight[u] = p;
    return p;
  }

  /* 원인별 안내 — 이 부분이 없으면 "0편 받았습니다" 만 보이고 이유를 알 수 없습니다. */
  function explain(e, a) {
    if (e.code === "net") {
      var embedded = true;
      try { embedded = (window.top !== window.self); } catch (x) {}
      return "<b>요청이 아예 나가지 못했습니다. 키 문제가 아닙니다.</b>" +
        "<br>주소창에 직접 넣으면 JSON 이 보이는데 여기서는 막힌다면, 페이지가 요청을 보낼 권한이 없는 것입니다." +
        (embedded
          ? "<br><b>지금 이 페이지는 다른 창 안에 끼워져 실행되고 있습니다.</b> 이게 원인일 가능성이 큽니다. " +
            "파일을 내려받아 Chrome 에서 직접 열어보세요."
          : "<br>광고 차단·보안 확장 프로그램이 themoviedb.org 요청을 막는 경우가 있습니다. 시크릿 창에서 시도해보세요.") +
        "<br>그래도 안 되면 아래 <b>받아온 정보를 붙여넣기</b>를 쓰시면 됩니다. " +
        "fetch_media.py 로 한 번 받아두면 이 화면에서는 요청을 보내지 않아도 됩니다.";
    }
    if (e.code === 401) {
      return "<b>키가 거부되었습니다.</b> 지금 넣은 값을 <b>" + a.label + "</b>로 판단해 보냈습니다." +
        "<br>· TMDB 설정 → API 화면에는 <b>API Key (v3 auth)</b> 32자와 " +
        "<b>API Read Access Token</b> (eyJ… 로 시작하는 긴 문자열) 두 개가 있습니다. 둘 중 아무거나 넣어도 됩니다." +
        "<br>· 앞뒤 공백이나 줄바꿈이 섞이지 않았는지 확인해보세요." +
        "<br>· 키 요청이 <b>승인 대기</b> 상태면 아직 동작하지 않습니다. 설정 화면에서 상태를 확인하세요.";
    }
    if (e.code === 429) {
      return "<b>요청이 너무 잦습니다.</b> 1~2분 뒤에 다시 눌러보세요.";
    }
    return "<b>" + (e.message || "알 수 없는 오류") + "</b>";
  }

  /* 429 나 일시적 네트워크 오류는 잠깐 쉬고 다시 시도합니다.
     한 편만 실패하는 증상은 대개 이것입니다. */
  function retry(fn, left) {
    return fn().catch(function (e) {
      if (left > 0 && (e.code === 429 || e.code === "net")) {
        return new Promise(function (go) { setTimeout(go, left === 2 ? 800 : 1800); })
          .then(function () { return retry(fn, left - 1); });
      }
      throw e;
    });
  }

  function detail(id, a) {
    return retry(function () {
      return tmdb("/movie/" + id, a,
        "&append_to_response=images,videos,credits,watch/providers&include_image_language=ko,en,null&include_video_language=ko,en,null");
    }, 2);
  }

  /* ── 스틸컷 중복 제거 1단계: 무문자(textless) 순수 장면 우선 선별 + file_path·해상도 중복 즉시 차단 ── */
  function pickCleanBackdrops(rawList, limit) {
    var list = Array.isArray(rawList) ? rawList : [];
    var seenPath = {};
    var clean = [], localized = [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b || !b.file_path) continue;
      var fp = String(b.file_path).trim();
      if (!fp || seenPath[fp]) continue;
      seenPath[fp] = 1;
      var w = Number(b.width) || 0, h = Number(b.height) || 0;
      var ar = Number(b.aspect_ratio) || ((w && h) ? (w / h) : 1.778);
      if (ar < 1.35 || ar > 2.65) continue;
      if (!b.iso_639_1) clean.push(fp);
      else localized.push(fp);
    }
    // TMDB는 같은 홍보 키아트를 ko / en / null 3개 언어로 중복 등록함 → 무문자(null) 스틸 우선 채택!
    var chosen = clean.length >= 3 ? clean : clean.concat(localized);
    return chosen.slice(0, limit || 12).map(function (fp) { return IMG + "w780" + fp; });
  }

  var WATCH_PROV_CACHE = {};
  var KR_OTT_NAMES = {
    "netflix": "넷플릭스",
    "netflix standard with ads": "넷플릭스",
    "netflix basic with ads": "넷플릭스",
    "watcha": "왓챠",
    "wavve": "웨이브",
    "disney plus": "디즈니+",
    "tving": "티빙",
    "coupang play": "쿠팡플레이",
    "apple tv plus": "Apple TV+",
    "apple tv+": "Apple TV+",
    "apple tv": "Apple TV",
    "google play movies": "Google Play",
    "naver store": "시리즈온",
    "amazon prime video": "프라임 비디오",
    "amazon video": "프라임 비디오",
    "mubi": "MUBI",
    "u+ mobile tv": "U+모바일tv",
    "youtube": "YouTube"
  };

  function ottDisplayName(raw) {
    var k = String(raw || "").trim().toLowerCase();
    return KR_OTT_NAMES[k] || String(raw || "").trim();
  }

  function ottDirectUrl(name, title, fallbackLink) {
    var q = encodeURIComponent(String(title || "").trim());
    if (!q) return fallbackLink || "";
    if (name === "넷플릭스") return "https://www.netflix.com/search?q=" + q;
    if (name === "왓챠") return "https://watcha.com/search?query=" + q;
    if (name === "웨이브") return "https://www.wavve.com/search?searchWord=" + q;
    if (name === "티빙") return "https://www.tving.com/search/main?keyword=" + q;
    if (name === "쿠팡플레이") return "https://www.coupangplay.com/search?query=" + q;
    if (name === "Google Play") return "https://play.google.com/store/search?q=" + q + "&c=movies";
    if (name === "시리즈온") return "https://serieson.naver.com/v3/search?query=" + q;
    if (name === "프라임 비디오") return "https://www.primevideo.com/search/ref=atv_nb_sr?phrase=" + q;
    return fallbackLink || "";
  }

  function extractKrOtt(wpObj, title) {
    var kr = wpObj && wpObj.results && wpObj.results.KR;
    if (!kr) return { link: "", flatrate: [], free: [], rent: [], buy: [] };
    var link = kr.link || "";
    function mapList(arr) {
      var seen = {}, out = [];
      (arr || []).forEach(function (p) {
        if (!p || !p.provider_name) return;
        var name = ottDisplayName(p.provider_name);
        if (!name || seen[name]) return;
        seen[name] = 1;
        out.push({
          id: p.provider_id || 0,
          name: name,
          logo: p.logo_path ? (IMG + "w92" + p.logo_path) : "",
          url: ottDirectUrl(name, title, link)
        });
      });
      return out;
    }
    var freeMerged = [].concat(kr.free || [], kr.ads || []);
    return {
      link: link,
      flatrate: mapList(kr.flatrate),
      free: mapList(freeMerged),
      rent: mapList(kr.rent),
      buy: mapList(kr.buy)
    };
  }

  /* 검색 결과의 첫 번째를 그냥 쓰면 엉뚱한 영화가 들어옵니다.
     제목이 얼마나 맞는지, 연도가 가까운지, 얼마나 알려진 작품인지로 골라냅니다. */
  function normT(x) { return String(x || "").replace(/[\s:·.,'"!?-]/g, "").toLowerCase(); }

  /* 한 검색 결과가 찾는 영화일 가능성을 점수로 냅니다. */
  function scoreHit(h, q, year) {
    var want = normT(q);
    var t1 = normT(h.title), t2 = normT(h.original_title);
    var y = parseInt(String(h.release_date || "").slice(0, 4), 10) || 0;
    var sc = 0;
    if (t1 === want || t2 === want) sc += 24;
    else if (t1.indexOf(want) >= 0 || t2.indexOf(want) >= 0) sc += 9;
    else if (want.indexOf(t1) >= 0 || want.indexOf(t2) >= 0) sc += 6;
    if (year && y) {
      var gap = Math.abs(y - year);
      sc += gap === 0 ? 8 : (gap === 1 ? 4 : (gap <= 3 ? 1 : -8));
    }
    sc += Math.min((h.vote_count || 0) / 700, 6);
    if ((h.vote_count || 0) < 15) sc -= 5;
    return sc;
  }

  function pickBest(list, q, year) {
    var best = null, bs = -1e9;
    (list || []).forEach(function (h) {
      var sc = scoreHit(h, q, year);
      if (sc > bs) { bs = sc; best = h; }
    });
    return (bs > 0) ? best : null;
  }

  function search(q, year, a) {
    return retry(function () {
      return tmdb("/search/movie", a,
        "&query=" + encodeURIComponent(q) + (year ? "&year=" + year : ""));
    }, 2).then(function (r) { return pickBest(r.results, q, year); });
  }

  /* 찾는 순서
       0. films.js 에 tmdbId 가 적혀 있으면 검색 없이 바로 그 작품
       1. 영문 제목 + 연도
       2. 영문 제목만 — 동명 영화가 많거나 TMDB 연도가 다른 경우
       3. 원제(한글) — 한국 영화는 원제가 더 잘 잡힙니다
     실제 서비스에서는 tmdbId 를 DB 에 저장해 두므로 이 과정이 한 번만 필요합니다. */
  function fetchOne(f, a) {
    var how = "";
    var find = f.tmdbId
      ? Promise.resolve({ id: f.tmdbId, _how: "고정 ID" })
      : search(f.en, f.year, a).then(function (h) {
          if (h) { h._how = "영문+연도"; return h; }
          return search(f.en, null, a).then(function (h2) {
            if (h2) { h2._how = "영문만"; return h2; }
            return search(f.ko, null, a).then(function (h3) {
              if (h3) h3._how = "원제";
              return h3;
            });
          });
        });

    return find.then(function (hit) {
        if (!hit && f.tmdbId) hit = { id: f.tmdbId, _how: "번호 직접" };
        if (!hit) return { id: f.id, miss: "세 방법 모두 검색 결과 없음" };
        how = hit._how;
        return detail(hit.id, a).then(function (d) {
          var backs = pickCleanBackdrops(d.images && d.images.backdrops, 6);
          var ytVids = (d.videos && d.videos.results || []).filter(function (v) {
            return v && v.site === "YouTube" && v.key;
          });
          var vid = ytVids.filter(function (v) { return v.type === "Trailer" && v.iso_639_1 === "ko"; })[0]
                 || ytVids.filter(function (v) { return v.type === "Trailer"; })[0]
                 || ytVids.filter(function (v) { return v.type === "Teaser"; })[0]
                 || ytVids[0];
          var dirC = ((d.credits && d.credits.crew) || []).filter(function (c) {
            return c.job === "Director";
          })[0];
          return {
            id: f.id,
            tmdbId: hit.id,
            how: how,
            dirId: dirC ? dirC.id : null,
      imdbId: d.imdb_id || null,
            imdbId: d.imdb_id || null,
            matched: (d.title || d.original_title || "") +
                     " (" + String(d.release_date || "").slice(0, 4) + ")",
            poster: d.poster_path ? IMG + "w500" + d.poster_path : null,
            stills: backs,
            trailer: vid ? vid.key : null,
            trailerName: vid ? vid.name : null
          };
        });
      })
      .catch(function (e) { return { id: f.id, miss: e.message }; });
  }

  /* 동시 3건, 요청 간 120ms. 몰아치면 TMDB 가 429 를 돌려줍니다. */
  function fetchAll(a, silent) {
    var queue = APP.library.slice(), done = 0, out = [], total = queue.length;
    function worker() {
      var f = queue.shift();
      if (!f) return Promise.resolve();
      return fetchOne(f, a).then(function (r) {
        out.push(r); done++;
        $("fill").style.width = (done / total * 100) + "%";
        log("불러오는 중… " + done + " / " + total + "편");
        if (!silent) {
          toast("포스터를 불러오는 중", done + " / " + total + "편",
                Math.round(done / total * 100));
        }
        return new Promise(function (go) { setTimeout(go, 120); }).then(worker);
      });
    }
    return Promise.all([worker(), worker(), worker()]).then(function () { return out; });
  }

  function apply(list, fromCache, silent) {
    var ok = 0, miss = [];
    list.forEach(function (r) {
      if (r.miss || !r.poster) { miss.push({ id: r.id, why: r.miss || "포스터 없음" }); return; }
      APP.media[r.id] = r;
      /* 감독의 TMDB 인물 번호를 작품에 붙여 둡니다.
         이게 있어야 "이 감독의 다른 작품" 을 찾을 수 있습니다. */
      var f = film(r.id) || APP.library.filter(function (x) { return x.id === r.id; })[0];
      if (f) {
        if (r.poster && !f.poster) f.poster = r.poster;
        if (r.imdbId) f.imdbId = r.imdbId;
        /* 번호가 있어야 같은 영화인지 알아볼 수 있습니다.
           처음 담긴 36편은 번호가 없어서 기록 화면에서 다시 담으면 중복됐습니다. */
        if (r.tmdbId) f.tmdbId = r.tmdbId;
        if (r.dirId) f.dirId = r.dirId;
      }
      ok++;
    });
    list.forEach(function (r) {
      if (r && r.poster && r.tmdbId) saveLibPoster(r.tmdbId, r.poster);
    });
    var merged = APP.dedupe();
    if (merged) { libSave(); libRefresh(); }
    APP.notify();
    KEYS.forEach(function (k) { if (made[k]) rebuild(k); });
    try { renderMobileHome(); } catch (e) {}

    if (!ok) {
      var why = (miss[0] && miss[0].why) || "알 수 없음";
      $("hookState").textContent = "한 편도 못 받았습니다";
      $("misses").innerHTML = '<div class="bad"><b>불러오기에 실패했습니다.</b> 첫 번째 사유: ' +
        why + '<br>아래 <b>진단</b> 버튼을 눌러 원인을 확인해보세요.</div>';
      log("실패했습니다.");
      return;
    }
    if (!fromCache && !silent) toast(null);
    $("hookState").textContent = ok + "편 불러왔습니다" +
      (merged ? " · 겹친 " + merged + "편 정리" : "");
    $("hookLabel").textContent = "포스터 · 예고편 · 스틸컷 연결됨";
    var withTrailer = list.filter(function (r) { return r.trailer; }).length;
    log("<b>" + ok + "편</b> 포스터" + (fromCache ? "를 저장된 정보에서 불러왔습니다" : "를 받았습니다") +
        ". 예고편 " + withTrailer + "편, 스틸컷은 작품당 최대 6장. 탭을 눌러 확인해보세요." +
        (fromCache ? ' <button class="mini" id="refetch">TMDB에서 다시 받기</button>' : ""));
    var rf = $("refetch");
    if (rf) rf.addEventListener("click", function () { run($("key").value.trim(), false); });

    if (!fromCache && $("remember").checked) {
      Store.set("tmdb-media", JSON.stringify({ v: CACHE_VER, list: list }));
      Store.set("tmdb-key", $("key").value.trim());
      Store.set("omdb-key", ($("omdb").value || "").trim());
    }

    var odd = list.filter(function (r) { return r.how && r.how !== "영문+연도"; });

    if (miss.length) {
      $("misses").innerHTML = '<div class="bad"><b>못 찾은 작품 ' + miss.length + "편</b><br>" +
        miss.map(function (m) {
          var f = film(m.id);
          return "· " + (f ? f.ko : m.id) + " — " + m.why +
                 ' <button class="mini" data-retry="' + m.id + '">이 작품만 다시</button>';
        }).join("<br>") +
        "<br><br>계속 안 되면 TMDB 에서 그 작품 페이지를 열어 주소의 숫자를 확인하고, " +
        "films.js 해당 항목에 <code>tmdbId:496243</code> 처럼 적어주세요. 그러면 검색을 건너뛰고 바로 가져옵니다.</div>";

      Array.prototype.forEach.call($("misses").querySelectorAll("[data-retry]"), function (b) {
        b.addEventListener("click", function () {
          var f = film(b.dataset.retry);
          if (!f) return;
          var a = auth(($("key").value || "").replace(/\s+/g, ""));
          b.disabled = true; b.textContent = "…";
          fetchOne(f, a).then(function (r) {
            if (r.poster) {
              APP.media[r.id] = r;
              APP.notify();
              KEYS.forEach(function (k) { if (made[k]) rebuild(k); });
              b.textContent = "성공 — " + (r.matched || "") + " [" + r.how + "]";
            } else {
              b.disabled = false;
              b.textContent = "또 실패 (" + (r.miss || "?") + ")";
            }
          });
        });
      });
    } else {
      $("misses").innerHTML = odd.length
        ? '<div class="good"><b>모든 작품을 찾았습니다.</b> 다만 다음은 기본 방법으로 안 잡혀 다른 방법으로 찾았습니다 — ' +
          odd.map(function (r) {
            var f = film(r.id);
            return (f ? f.ko : r.id) + " [" + r.how + " → " + r.matched + "]";
          }).join(", ") +
          "<br>엉뚱한 작품이 붙었으면 films.js 에 <code>tmdbId</code> 를 적어 고정하세요.</div>"
        : "";
    }
  }

  function fail(e, a) {
    /* 심어둔 키가 <거부된> 경우에만 꺼냅니다.
       네트워크가 잠깐 끊긴 것뿐인데 입력칸이 튀어나오면 곤란합니다. */
    if (APP.keysBaked && e && e.code === 401) {
      var hk = $("hook"), ob = document.getElementById("openHook");
      if (hk) { hk.style.display = ""; hk.open = true; }
      if (ob) ob.style.display = "";
    }
    $("hookState").textContent = "연결 실패";
    $("fill").style.width = "0%";
    $("misses").innerHTML = '<div class="bad">' + explain(e, a) + "</div>";
    log("실패했습니다 — " + e.message);
  }

  function run(key, silent) {
    key = (key || "").replace(/\s+/g, "");
    if (key.length < 20) {
      log("키가 너무 짧습니다. TMDB 설정 → API 화면의 키를 붙여넣어 주세요.");
      return;
    }
    var a = auth(key);
    $("fetch").disabled = true;
    $("misses").innerHTML = "";
    log("연결을 확인하는 중… (" + a.label + "로 보냅니다)");

    /* 36편을 다 돌리기 전에 가벼운 요청 하나로 먼저 확인합니다. */
    tmdb("/configuration", a)
      .then(function () {
        log("연결 확인됨. 목록을 불러오는 중…");
        return fetchAll(a, silent).then(function (l) {
          apply(l, false, silent);
          try { schedulePrefetch(); } catch (e) {}   // 서재를 받은 뒤 컬렉션 표지
        });
      })
      .catch(function (e) { fail(e, a); })
      .then(function () { $("fetch").disabled = false; });
  }

  $("fetch").addEventListener("click", function () { run($("key").value.trim(), false); });

  $("diag").addEventListener("click", function () {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    $("misses").innerHTML = "";
    if (key.length < 20) {
      $("misses").innerHTML = '<div class="bad"><b>키를 먼저 넣어주세요.</b> ' +
        '키 없이도 요청이 나가는지만 보려면 새 탭에서 ' +
        '<code>https://api.themoviedb.org/3/configuration</code> 를 열어보세요. ' +
        '401 이 뜨면 네트워크는 열려 있고 키만 필요한 상태입니다.</div>';
      return;
    }
    var a = auth(key);
    log("진단 중… " + a.label + "로 /configuration 을 한 번 호출합니다.");
    tmdb("/configuration", a).then(function (d) {
      $("misses").innerHTML = '<div class="good"><b>정상입니다.</b> ' + a.label +
        "로 연결됐고, 이미지 서버는 " + ((d.images && d.images.secure_base_url) || "확인됨") +
        " 입니다. 이제 <b>불러오기</b>를 누르세요.</div>";
      log("진단 통과.");
    }).catch(function (e) { fail(e, a); });
  });

  /* 파일 자체에 키를 넣어 새로 저장합니다.
     브라우저 저장소에 기대지 않으므로 다른 기기·다른 브라우저에서도 그대로 됩니다. */
  $("bake").addEventListener("click", function () {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20 || key === TMDB_PROXY_SENTINEL) { log("개인 TMDB 키를 먼저 넣어주세요."); return; }

    /* 찾을 문구를 쪼개서 만듭니다. 그대로 적어두면 이 코드 줄까지 바뀌어 파일이 망가집니다. */
    var head = "var MY_TMDB" + "_KEY";
    if (!SELF) SELF = "<!DOCTYPE html>" + document.documentElement.outerHTML;
    var slotRe = new RegExp(head + ' = "[^"]*";');
    if (!slotRe.test(SELF)) {
      log("이 파일에서 키 자리를 찾지 못했습니다.");
      return;
    }
    var out = SELF.replace(slotRe, head + ' = "' + key + '";');
    /* 시간표 CSV 도 함께 심습니다. */
    [["cinema", "MY_CINEMA" + "_CSV"], ["schedule", "MY_SCHEDULE" + "_CSV"]].forEach(function (x) {
      var v = APP.savedCSV[x[0]] || "";
      if (!v) return;
      out = out.replace(new RegExp("var " + x[1] + ' = "[^"]*";'),
                        "var " + x[1] + " = " + JSON.stringify(v) + ";");
    });

    if (APP.kobisKey) {
      var h3 = "var MY_KOBIS" + "_KEY";
      out = out.replace(new RegExp(h3 + ' = "[^"]*";'), h3 + ' = "' + APP.kobisKey + '";');
    }

    var ok2 = ($("omdb").value || "").replace(/\s+/g, "");
    if (ok2.length >= 6) {
      var h2 = "var MY_OMDB" + "_KEY";
      out = out.replace(new RegExp(h2 + ' = "[^"]*";'), h2 + ' = "' + ok2 + '";');
    }

    try {
      var blob = new Blob([out], { type: "text/html;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "movie-archive-with-key.html";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      var csvN = (APP.savedCSV.cinema ? 1 : 0) + (APP.savedCSV.schedule ? 1 : 0);
      log("키" + (csvN ? "와 시간표 CSV " + csvN + "개" : "") +
          "를 심은 파일을 내려받았습니다. 앞으로는 <b>그 파일</b>을 여세요.<br>" +
          "<b style='color:#DFA9A2'>이 파일은 GitHub 같은 공개 저장소에 올리면 안 됩니다.</b> " +
          "키가 그대로 보입니다.");
    } catch (e) {
      log("내려받기가 막혔습니다 — " + e.message);
    }
  });

  $("drop").addEventListener("click", function () {
    APP.media = {};
    $("key").value = ""; $("fill").style.width = "0%"; $("misses").innerHTML = "";
    $("hookState").textContent = "TMDB API 키를 넣으면 36편의 실제 이미지가 채워집니다";
    $("hookLabel").textContent = "포스터 · 예고편 · 스틸컷 불러오기";
    Store.del("tmdb-key"); Store.del("tmdb-media");
    log("키와 저장된 이미지 정보를 모두 지웠습니다. 표지가 타이포그래피로 돌아갔습니다.");
    APP.notify();
    KEYS.forEach(function (k) { if (made[k]) rebuild(k); });
  });

  /* ══════════ 서재 — TMDB 전체에서 골라 담습니다 ══════════ */

  /* 새로 담은 작품은 포스터 색을 알 수 없으므로 tmdbId 로 색을 정합니다.
     TMDB 를 연결하면 어차피 실제 포스터가 덮어씁니다. */
  var PAL = [["#1E2A33","#C9A94E"],["#121110","#B99A55"],["#14181C","#5E8CA8"],
             ["#2A2418","#D7B364"],["#1A1A1A","#C0433A"],["#8A2B24","#E8C86A"],
             ["#1F2A20","#C8B26A"],["#3A3542","#9A8FC0"],["#204A2E","#B5D98A"],
             ["#4A2E44","#E39BB6"],["#293034","#8FA3AC"],["#7E4A22","#EBD08A"]];

  function toFilm(d, credits) {
    var pal = PAL[(d.id || 0) % PAL.length];
    var crew = (credits && credits.crew) || [];
    var dirC = crew.filter(function (c) { return c.job === "Director"; })[0];
    var dir = (dirC && dirC.name) || "미상";
    /* [직무, 이름, 사람 번호] — 번호는 이름을 눌러 필모그래피로 넘어갈 때 씁니다.
       세 번째 값이 없는 예전 기록도 그대로 읽힙니다. */
    var cr = [["감독", dir, dirC ? dirC.id : null]];
    [["각본", "Screenplay"], ["각본", "Writer"], ["촬영", "Director of Photography"],
     ["음악", "Original Music Composer"], ["편집", "Editor"]].forEach(function (x) {
      var p = crew.filter(function (c) { return c.job === x[1]; })[0];
      if (p && !cr.some(function (c) { return c[1] === p.name; })) cr.push([x[0], p.name, p.id]);
    });
    return {
      id: "t" + d.id,
      tmdbId: d.id,
      poster: d.poster_path ? (IMG + "w342" + d.poster_path) : null,
      dirId: dirC ? dirC.id : null,
      rank: 900 + APP.library.length,
      ko: d.title || d.original_title,
      en: d.original_title || d.title,
      year: parseInt(String(d.release_date || "0").slice(0, 4), 10) || 0,
      runtime: d.runtime || 0,
      dir: dir,
      genres: (d.genres || []).map(function (g) { return g.name; }).slice(0, 3),
      imdb: Math.round((d.vote_average || 0) * 10) / 10,
      pub: Math.round((d.vote_average || 0) / 2 * 10) / 10,
      bg: pal[0], fg: pal[1],
      crew: cr,
      cast: ((credits && credits.cast) || []).slice(0, 6)
              .map(function (c) { return [c.name, c.character || "", c.id]; }),
      stills: [pal[0], pal[1], "#15130F"]
    };
  }

  /* 초경량 서재 포스터 전용 캐시 (작품당 ~25바이트 -> 삼성 브라우저 5MB 용량 초과에도 절대 유실되지 않음) */
  var LIB_POSTER_KEY = "wr_lib_posters_v1";
  var mLibPosterMap = (function () {
    try {
      var o = JSON.parse(localStorage.getItem(LIB_POSTER_KEY) || "{}");
      if (o && typeof o === "object") return o;
    } catch (e) {}
    return {};
  })();
  var _libPosterSaveT = null;
  function flushLibPosterMap(immediate) {
    clearTimeout(_libPosterSaveT);
    var run = function () {
      try { localStorage.setItem(LIB_POSTER_KEY, JSON.stringify(mLibPosterMap)); } catch (e) {}
    };
    if (immediate) run();
    else _libPosterSaveT = setTimeout(run, 350);
  }
  function saveLibPoster(tid, url) {
    if (!tid || !url) return;
    var p = String(url).replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "");
    if (!p) return;
    var k = String(tid);
    if (mLibPosterMap[k] !== p) {
      mLibPosterMap[k] = p;
      flushLibPosterMap(false);
    }
  }
  function getLibPoster(tid) {
    if (!tid) return "";
    var p = mLibPosterMap[String(tid)];
    if (!p) return "";
    return p.charAt(0) === "/" ? (IMG + "w342" + p) : p;
  }

  var _mediaSaveTimer = null;
  function saveMediaDebounced(immediate) {
    if (!$("remember") || !$("remember").checked) return;
    clearTimeout(_mediaSaveTimer);
    var runSave = function () {
      try {
        var list = mediaList();
        if (!list.length) return;
        list.forEach(function (r) { if (r && r.poster && r.tmdbId) saveLibPoster(r.tmdbId, r.poster); });
        flushLibPosterMap(true);
        try {
          localStorage.setItem("tmdb-media", JSON.stringify({ v: CACHE_VER, list: list }));
        } catch (quotaErr) {
          /* 삼성 브라우저 등에서 용량 초과 시 무거운 스틸컷을 제외한 경량 포스터 목록으로 폴백 저장 */
          var slim = list.map(function (r) {
            return { id: r.id, tmdbId: r.tmdbId, poster: r.poster, imdbId: r.imdbId || null, dirId: r.dirId || null };
          });
          try { localStorage.setItem("tmdb-media", JSON.stringify({ v: CACHE_VER, list: slim })); } catch (e2) {}
        }
      } catch (e) {}
    };
    if (immediate) runSave();
    else _mediaSaveTimer = setTimeout(runSave, 600);
  }

  /* 로그인 후 복원된 서재 작품 중 포스터가 빠진 항목을 우선순위(화면 노출작 -> 고평점순)로 즉시 복구합니다. */
  var _hydratingIds = {};
  var _hydrateQ = [];
  var _hydrateActive = 0;
  var _hydrateRepaintT = null;
  var _hydrateDirty = false;
  function scheduleHydrateRepaint(done) {
    if (done) {
      clearTimeout(_hydrateRepaintT);
      _hydrateRepaintT = null;
      if (_hydrateDirty) {
        _hydrateDirty = false;
        flushLibPosterMap(true);
        saveMediaDebounced(true);
        libSave();
        APP.notify();
        try { renderMobileHome(); } catch (e) {}
        try { if (typeof window.__refreshMobileSection === "function") window.__refreshMobileSection(); } catch (e) {}
      }
      return;
    }
    if (_hydrateRepaintT) return;
    _hydrateRepaintT = setTimeout(function () {
      _hydrateRepaintT = null;
      if (!_hydrateDirty) return;
      flushLibPosterMap(false);
      try { renderMobileHome(); } catch (e) {}
      try { if (typeof window.__refreshMobileSection === "function") window.__refreshMobileSection(); } catch (e) {}
    }, 180);
  }

  function hydrateLibraryPosters(priorityFilms) {
    if (typeof APP.posterOf !== "function") return;
    var hasPrio = Array.isArray(priorityFilms) && priorityFilms.length > 0;
    var src = hasPrio ? priorityFilms : (APP.library || []).slice().sort(function (a, b) {
      return (APP.score(b.id) || 0) - (APP.score(a.id) || 0);
    });

    var addedNow = [];
    src.forEach(function (f) {
      if (!f || !f.id) return;
      var tid = APP.tmdbIdOf(f.id) || f.tmdbId || 0;
      var md = APP.media[f.id] || (tid ? APP.media["t" + tid] : null);
      if (md && md.poster) {
        if (!f.poster) f.poster = md.poster;
        if (!APP.media[f.id]) APP.media[f.id] = md;
        if (tid) saveLibPoster(tid, md.poster);
        return;
      }
      if (f.poster) {
        APP.media[f.id] = { id: f.id, tmdbId: tid, poster: f.poster, stills: [], trailer: null };
        if (tid) saveLibPoster(tid, f.poster);
        return;
      }
      var fastUrl = getLibPoster(tid);
      if (fastUrl) {
        f.poster = fastUrl;
        APP.media[f.id] = { id: f.id, tmdbId: tid, poster: fastUrl, stills: [], trailer: null };
        _hydrateDirty = true;
        return;
      }
      if (!tid && !(f.ko || f.en)) return;
      if (_hydratingIds[f.id]) return;
      _hydratingIds[f.id] = 1;
      addedNow.push(f);
    });

    if (_hydrateDirty && !addedNow.length && _hydrateActive === 0) {
      scheduleHydrateRepaint(true);
      return;
    }
    if (!addedNow.length) return;

    if (hasPrio) _hydrateQ = addedNow.concat(_hydrateQ);
    else _hydrateQ = _hydrateQ.concat(addedNow);

    function resolveOne(f) {
      var tid = APP.tmdbIdOf(f.id) || f.tmdbId || 0;
      if (tid) {
        return APP.posterOf(tid).then(function (d) {
          return (d && d.poster) ? { tid: tid, poster: d.poster } : null;
        }).catch(function () { return null; });
      }
      if (typeof APP.searchMovies !== "function") return Promise.resolve(null);
      return APP.searchMovies(f.ko || f.en, f.year || undefined).then(function (list) {
        var hit = (list || []).filter(function (m) { return m && m.id && m.poster_path; })[0];
        return hit ? { tid: hit.id, poster: IMG + "w342" + hit.poster_path } : null;
      }).catch(function () { return null; });
    }

    function pump() {
      while (_hydrateActive < 6 && _hydrateQ.length) {
        var f = _hydrateQ.shift();
        _hydrateActive++;
        (function (filmObj) {
          resolveOne(filmObj).then(function (res) {
            if (res && res.poster) {
              filmObj.poster = res.poster;
              if (res.tid && !filmObj.tmdbId) { filmObj.tmdbId = res.tid; TMDBOF[filmObj.id] = res.tid; }
              APP.media[filmObj.id] = { id: filmObj.id, tmdbId: res.tid || APP.tmdbIdOf(filmObj.id), poster: res.poster, stills: [], trailer: null };
              if (res.tid) saveLibPoster(res.tid, res.poster);
              _hydrateDirty = true;
              scheduleHydrateRepaint(false);
            }
          }).catch(function () {}).then(function () {
            _hydrateActive--;
            if (_hydrateQ.length) {
              setTimeout(pump, 30);
            } else if (_hydrateActive === 0) {
              scheduleHydrateRepaint(true);
            }
          });
        })(f);
      }
    }
    pump();
  }

  function makeFilmFromServerMeta(m) {
    if (!m || !m.tmdbId || !m.ko) return null;
    var tid = Number(m.tmdbId);
    var pal = PAL[tid % PAL.length];
    var pp = m.poster_path || "";
    var posterUrl = pp ? (pp.charAt(0) === "/" ? (IMG + "w342" + pp) : pp) : null;
    var f = {
      id: "t" + tid,
      tmdbId: tid,
      poster: posterUrl,
      dirId: m.dirId || null,
      rank: 900 + APP.library.length,
      ko: m.ko,
      en: m.en || m.ko,
      year: Number(m.year) || 0,
      runtime: Number(m.runtime) || 0,
      dir: m.dir || "미상",
      genres: Array.isArray(m.genres) ? m.genres.slice(0, 3) : [],
      imdb: Number(m.imdb) || 0,
      pub: Math.round((Number(m.imdb) || 0) / 2 * 10) / 10,
      imdbId: m.imdbId || null,
      bg: pal[0], fg: pal[1],
      crew: Array.isArray(m.crew) ? m.crew : [["감독", m.dir || "미상", m.dirId || null]],
      cast: Array.isArray(m.cast) ? m.cast : [],
      stills: [pal[0], pal[1], "#15130F"]
    };
    TMDBOF[f.id] = tid;
    if (posterUrl) {
      if (!APP.media[f.id]) {
        APP.media[f.id] = { id: f.id, tmdbId: tid, poster: posterUrl, imdbId: m.imdbId || null, stills: [], trailer: null };
      } else if (!APP.media[f.id].poster) {
        APP.media[f.id].poster = posterUrl;
      }
      saveLibPoster(tid, pp || posterUrl);
    }
    return f;
  }

  function seedServerFilmMeta(lib, existingMap) {
    if (!(APP.me && APP.me.logged_in) || !Array.isArray(lib) || !lib.length) return;
    var toSend = [];
    for (var i = 0; i < lib.length && toSend.length < 360; i++) {
      var f = lib[i];
      if (!f || !f.tmdbId || !f.ko) continue;
      if (existingMap && existingMap[String(f.tmdbId)]) continue;
      toSend.push({
        tmdbId: f.tmdbId, ko: f.ko, en: f.en || f.ko, year: f.year || 0,
        runtime: f.runtime || 0, poster: f.poster || (APP.media[f.id] && APP.media[f.id].poster) || "",
        dir: f.dir || "미상", dirId: f.dirId || null, genres: f.genres || [],
        imdb: f.imdb || 0, imdbId: f.imdbId || (APP.media[f.id] && APP.media[f.id].imdbId) || null,
        crew: (f.crew || []).slice(0, 6), cast: (f.cast || []).slice(0, 6)
      });
    }
    if (!toSend.length) return;
    fetch("/api/tmdb/seed-meta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ items: toSend })
    }).catch(function () {});
  }

  function libSave() {
    if (!APP.me || !APP.me.id) return;
    if (!$("remember") || !$("remember").checked) return;
    var keyLib = "library:u" + APP.me.id;
    var keyRm  = "removed:u" + APP.me.id;
    try {
      localStorage.setItem(keyLib, JSON.stringify(APP.library));
      localStorage.setItem(keyRm, JSON.stringify(REMOVED));
    } catch (quotaErr) {
      // 모바일/삼성 브라우저 5MB 용량 초과 시 핵심 필드만 압축 저장해 재로그인 시 서재 유실 방지!
      try {
        var slim = (APP.library || []).map(function (f) {
          return {
            id: f.id, tmdbId: f.tmdbId, ko: f.ko, en: f.en, year: f.year,
            runtime: f.runtime, dir: f.dir, dirId: f.dirId, genres: f.genres,
            imdb: f.imdb, pub: f.pub, poster: f.poster, bg: f.bg, fg: f.fg,
            crew: (f.crew || []).slice(0, 3), cast: (f.cast || []).slice(0, 3)
          };
        });
        localStorage.setItem(keyLib, JSON.stringify(slim));
        localStorage.setItem(keyRm, JSON.stringify(REMOVED));
      } catch (e2) {}
    }
  }

  var REMOVED = {};

  function libRefresh() {
    var sc = $("shellCount");
    if (sc) sc.textContent = "서재 " + APP.library.length + "편";
    /* 설명을 빼고 편수만 남깁니다. */
    var ls = $("libState");
    if (ls) ls.textContent = APP.library.length ? APP.library.length + "편" : "";
  }

  if ($("seed")) $("seed").addEventListener("click", function () {
    var added = 0;
    FILMS.forEach(function (f) {
      if (REMOVED[f.id]) delete REMOVED[f.id];
      if (!APP.library.some(function (g) { return g.id === f.id; })) { APP.library.push(f); added++; }
    });
    libSave(); libRefresh(); reloadAll();
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length >= 20) {
      qlog("<b>" + added + "편</b>을 담았습니다. 포스터·예고편·스틸컷을 이어서 불러옵니다…");
      run(key, true);
    } else {
      qlog("<b>" + added + "편</b>을 담았습니다. 포스터를 붙이려면 아래 " +
           "<b>TMDB 연결</b>에서 키를 넣어주세요. 키가 있으면 담을 때 자동으로 이어집니다.");
    }
  });

  /* 자식 화면(기록 등)이 TMDB 전체를 검색하고 바로 담을 수 있게 열어 둡니다. */
  APP.canSearch = function () {
    return (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "").length >= 20;
  };
  /* ── 사람 이름으로 찾기 ──
     /search/movie 는 제목만 찾습니다. "크리스토퍼 놀란" 으로는 한 편도
     안 나오는 게 당연합니다. 사람을 먼저 찾고, 그 사람의 작품을 가져옵니다.

     감독을 먼저 봅니다. 배우로도 이름이 걸리는 사람이 많은데,
     영화를 찾을 때는 대개 감독 쪽을 기대하기 때문입니다. */
  APP.findByPerson = function (q) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!q || key.length < 20) return Promise.resolve(null);
    var a = auth(key);
    return retry(function () {
      return tmdb("/search/person", a, "&query=" + encodeURIComponent(q));
    }, 2).then(function (d) {
      var list = (d && d.results || []).filter(function (p) {
        return (p.known_for_department === "Directing" ||
                p.known_for_department === "Acting");
      });
      if (!list.length) return null;

      /* 감독을 우선하고, 그다음 인기순 */
      list.sort(function (x, y) {
        var dx = x.known_for_department === "Directing" ? 1 : 0;
        var dy = y.known_for_department === "Directing" ? 1 : 0;
        if (dx !== dy) return dy - dx;
        return (y.popularity || 0) - (x.popularity || 0);
      });
      var p = list[0];

      return retry(function () {
        return tmdb("/person/" + p.id + "/movie_credits", a, "");
      }, 2).then(function (c) {
        var asDir = (c.crew || []).filter(function (x) { return x.job === "Director"; });
        /* 감독 작품이 있으면 그것만, 없으면 출연작을 씁니다 */
        var films = asDir.length ? asDir : (c.cast || []);

        /* 같은 영화가 여러 번 들어오는 경우가 있어 번호로 한 번 걸러냅니다 */
        var seen = {}, out = [];
        films.forEach(function (m) {
          if (!m.id || seen[m.id]) return;
          seen[m.id] = 1;
          out.push(m);
        });
        out.sort(function (x, y) {
          return String(y.release_date || "").localeCompare(String(x.release_date || ""));
        });
        return {
          id: p.id,
          name: p.name,
          job: asDir.length ? "감독" : "출연",
          photo: p.profile_path ? IMG + "w185" + p.profile_path : null,
          films: out.map(function (m) {
            return {
              id: m.id,
              title: m.title || m.original_title || "",
              en: m.original_title || "",
              year: String(m.release_date || "").slice(0, 4),
              poster: m.poster_path ? IMG + "w185" + m.poster_path : null,
              job: m.job || m.character || "",
              vote: m.vote_average || 0
            };
          })
        };
      });
    }).catch(function () { return null; });
  };

  APP.searchMovies = function (q, year) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var a = auth(key);
    /* 같은 제목이 많은 작품은 연도를 함께 주면 훨씬 정확해집니다. */
    var extra = "&query=" + encodeURIComponent(q) + "&include_adult=false";
    if (year) extra += "&primary_release_year=" + year;
    return retry(function () {
      return tmdb("/search/movie", a, extra);
    }, 2).then(function (r) {
      var list = (r.results || []).slice(0, 10);
      if (list.length || !year) return list;
      /* 연도를 붙여 못 찾으면 연도 없이 한 번 더 */
      return retry(function () {
        return tmdb("/search/movie", a,
          "&query=" + encodeURIComponent(q) + "&include_adult=false");
      }, 2).then(function (r2) { return (r2.results || []).slice(0, 10); });
    });
  };

  /* ── 부산국제영화제(BIFF) 정밀 TMDB 매칭기 ──
     제목 일치 + 2025~2026 영화제 연도 범위 + 제작 국가/언어 일치 + 감독 크레딧/필모 교차 검증으로
     전혀 다른 외화·옛날 영화·애니메이션 오매칭을 원천 차단합니다. */
  var BIFF_COUNTRY_ISO = {
    "korea": ["KR"], "south korea": ["KR"], "japan": ["JP"], "china": ["CN"], "taiwan": ["TW"],
    "hong kong": ["HK"], "indonesia": ["ID"], "iran": ["IR"], "france": ["FR"], "belgium": ["BE"],
    "luxembourg": ["LU"], "germany": ["DE"], "austria": ["AT"], "switzerland": ["CH"], "italy": ["IT"],
    "spain": ["ES"], "portugal": ["PT"], "netherlands": ["NL"], "denmark": ["DK"], "sweden": ["SE"],
    "norway": ["NO"], "finland": ["FI"], "latvia": ["LV"], "poland": ["PL"], "romania": ["RO"],
    "serbia": ["RS"], "greece": ["GR"], "ukraine": ["UA"], "turkiye": ["TR"], "turkey": ["TR"],
    "united kingdom": ["GB"], "uk": ["GB"], "ireland": ["IE"], "united states": ["US"], "usa": ["US"],
    "canada": ["CA"], "australia": ["AU"], "mexico": ["MX"], "brazil": ["BR"], "chile": ["CL"],
    "india": ["IN"], "thailand": ["TH"], "vietnam": ["VN"], "philippines": ["PH"], "singapore": ["SG"],
    "cambodia": ["KH"], "bangladesh": ["BD"], "nepal": ["NP"], "sri lanka": ["LK"], "mongolia": ["MN"],
    "kazakhstan": ["KZ"], "uzbekistan": ["UZ"], "afghanistan": ["AF"], "saudi arabia": ["SA"],
    "qatar": ["QA"], "nigeria": ["NG"], "rwanda": ["RW"], "gabon": ["GA"], "ivory coast": ["CI"]
  };
  var BIFF_ISO_LANG = {
    KR: ["ko"], JP: ["ja"], CN: ["zh", "cn"], TW: ["zh", "cn"], HK: ["cn", "zh", "yue"],
    ID: ["id"], IR: ["fa"], FR: ["fr"], BE: ["fr", "nl"], LU: ["fr", "de", "lb"],
    DE: ["de"], AT: ["de"], CH: ["de", "fr", "it"], IT: ["it"], ES: ["es", "ca", "eu", "gl"],
    PT: ["pt"], NL: ["nl"], DK: ["da"], SE: ["sv"], NO: ["no", "nb", "nn"], FI: ["fi"],
    LV: ["lv"], PL: ["pl"], RO: ["ro"], RS: ["sr"], GR: ["el"], UA: ["uk", "ru"], TR: ["tr"],
    GB: ["en"], IE: ["en", "ga"], US: ["en"], CA: ["en", "fr"], AU: ["en"],
    MX: ["es"], BR: ["pt"], CL: ["es"], TH: ["th"], VN: ["vi"], PH: ["tl", "en"],
    SG: ["zh", "en", "ms"], KH: ["km"], BD: ["bn"], NP: ["ne"], LK: ["si", "ta"],
    MN: ["mn"], KZ: ["kk", "ru"], UZ: ["uz", "ru"], AF: ["fa", "ps"], SA: ["ar"], QA: ["ar"],
    IN: ["hi", "ta", "te", "ml", "bn", "mr", "kn", "pa", "gu", "en"],
    NG: ["en", "yo", "ig", "ha"], RW: ["rw", "fr", "en"], GA: ["fr"], CI: ["fr"]
  };
  var _biffDirCache = {};   // directorKo -> Promise<{ ids: {id:1}, credits: [...] }>
  var _biffMovieCache = {}; // tmdbId -> Promise<detail+credits>

  APP.matchBiffFilm = function (f) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!f || key.length < 20) return Promise.resolve(null);
    var a = auth(key);

    function normB(s) {
      return String(s || "")
        .replace(/[′’‘`]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[\s·.,'":!?\-–—()\[\]/]/g, "")
        .toLowerCase();
    }
    function cleanQ(s) {
      return String(s || "").replace(/[′’‘`]/g, "'").replace(/[“”]/g, '"').trim();
    }
    var koQ = cleanQ(f.ko), enQ = cleanQ(f.en);
    var wantKo = normB(koQ), wantEn = normB(enQ);
    var dirNames = String(f.d || "").split(/\s*[,\/]\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    var wantDirNorms = dirNames.map(normB).filter(Boolean);

    // 국가 코드 & 허용 언어 집합 계산
    var wantCountries = [], wantLangs = {};
    String(f.c || "").split(/\s*[/,]\s*/).forEach(function (tok) {
      var isos = BIFF_COUNTRY_ISO[tok.trim().toLowerCase()];
      if (!isos) return;
      isos.forEach(function (iso) {
        if (wantCountries.indexOf(iso) < 0) wantCountries.push(iso);
        (BIFF_ISO_LANG[iso] || []).forEach(function (lg) { wantLangs[lg] = 1; });
      });
    });
    var hasWantLangs = Object.keys(wantLangs).length > 0;
    var isKoreaOnly = wantCountries.length === 1 && wantCountries[0] === "KR";

    function titleMatchKind(h) {
      var nt = normB(h.title), no = normB(h.original_title);
      if ((wantKo && (nt === wantKo || no === wantKo)) || (wantEn && (nt === wantEn || no === wantEn))) return "exact";
      var koAlt = wantKo.replace(/^the/, ""), enAlt = wantEn.replace(/^the/, "");
      var ntAlt = nt.replace(/^the/, ""), noAlt = no.replace(/^the/, "");
      if ((enAlt.length >= 4 && (ntAlt === enAlt || noAlt === enAlt)) ||
          (koAlt.length >= 2 && (ntAlt === koAlt || noAlt === koAlt))) return "exact";
      return "none";
    }

    function lookupDirector(dName) {
      if (!dName) return Promise.resolve({ ids: {}, credits: [] });
      var dk = normB(dName);
      if (_biffDirCache[dk]) return _biffDirCache[dk];
      _biffDirCache[dk] = retry(function () {
        return tmdb("/search/person", a, "&query=" + encodeURIComponent(dName) + "&include_adult=false");
      }, 1).then(function (r) {
        var people = (r && r.results) || [];
        var dirHits = people.filter(function (p) { return p && p.known_for_department === "Directing"; });
        var picked = (dirHits.length ? dirHits : people).slice(0, 2);
        var ids = {};
        picked.forEach(function (p) { if (p && p.id) ids[p.id] = 1; });
        if (!picked.length) return { ids: ids, credits: [] };
        return Promise.all(picked.map(function (p) {
          return retry(function () { return tmdb("/person/" + p.id + "/movie_credits", a, ""); }, 1)
            .then(function (cr) {
              return ((cr && cr.crew) || []).filter(function (m) { return m && m.job === "Director"; });
            }).catch(function () { return []; });
        })).then(function (arrs) {
          var seen = {}, credits = [];
          arrs.forEach(function (list) {
            list.forEach(function (m) {
              if (m && m.id && !seen[m.id]) { seen[m.id] = 1; credits.push(m); }
            });
          });
          return { ids: ids, credits: credits };
        });
      }).catch(function () { return { ids: {}, credits: [] }; });
      return _biffDirCache[dk];
    }

    function fetchDetail(id) {
      if (_biffMovieCache[id]) return _biffMovieCache[id];
      _biffMovieCache[id] = retry(function () {
        return tmdb("/movie/" + id, a, "&append_to_response=credits");
      }, 1).catch(function () { return null; });
      return _biffMovieCache[id];
    }

    function searchRaw(q) {
      if (!q) return Promise.resolve([]);
      return retry(function () {
        return tmdb("/search/movie", a, "&query=" + encodeURIComponent(q) + "&include_adult=false");
      }, 1).then(function (r) { return (r && r.results) || []; }).catch(function () { return []; });
    }

    // 1단계: 감독 필모 + 제목(영문/한글) 병렬 조회
    var dirProm = dirNames.length ? lookupDirector(dirNames[0]) : Promise.resolve({ ids: {}, credits: [] });
    return Promise.all([
      dirProm,
      enQ ? searchRaw(enQ) : Promise.resolve([]),
      koQ && koQ !== enQ ? searchRaw(koQ) : Promise.resolve([])
    ]).then(function (res) {
      var dirInfo = res[0] || { ids: {}, credits: [] };
      var hasDirIds = Object.keys(dirInfo.ids).length > 0;

      // 1-A. 감독 필모그래피에서 제목이 정확히 일치하는 최신작(2024~2027 또는 미정) 즉시 확정!
      var dirMatched = (dirInfo.credits || []).filter(function (m) {
        if (!m || !m.id) return false;
        var yr = parseInt(String(m.release_date || "").slice(0, 4), 10) || 0;
        if (yr && yr < 2024) return false;
        return titleMatchKind(m) === "exact";
      });
      if (dirMatched.length) {
        dirMatched.sort(function (x, y) {
          var yx = parseInt(String(x.release_date || "").slice(0, 4), 10) || 2026;
          var yy = parseInt(String(y.release_date || "").slice(0, 4), 10) || 2026;
          return (Math.abs(2026 - yx) - Math.abs(2026 - yy)) || ((y.poster_path ? 1 : 0) - (x.poster_path ? 1 : 0));
        });
        var bestD = dirMatched[0];
        return {
          id: bestD.id,
          poster: bestD.poster_path ? (IMG + "w342" + bestD.poster_path) : "",
          year: parseInt(String(bestD.release_date || "").slice(0, 4), 10) || 0
        };
      }

      // 1-B. 제목 검색 결과에서 엄격한 1차 필터링 (연도 >= 2024 또는 미정 + 정확한 제목 일치)
      var seen = {}, cands = [];
      res[1].concat(res[2]).forEach(function (h) {
        if (!h || !h.id || seen[h.id]) return;
        seen[h.id] = 1;
        var yr = parseInt(String(h.release_date || "").slice(0, 4), 10) || 0;
        if (yr && yr < 2024) return;
        var tk = titleMatchKind(h);
        if (tk !== "exact") return;
        var sc = 0;
        if (yr === 2026) sc += 90;
        else if (yr === 2025) sc += 75;
        else if (!yr) sc += 65;
        else if (yr === 2027) sc += 60;
        else if (yr === 2024) sc += 15;
        if (hasWantLangs) {
          if (wantLangs[h.original_language]) sc += 80;
          else if (isKoreaOnly) sc -= 180;
          else sc -= 40;
        }
        if (h.poster_path) sc += 20;
        if (sc > -40) cands.push({ h: h, s: sc, yr: yr });
      });

      if (!cands.length) return null;
      cands.sort(function (x, y) { return y.s - x.s; });

      // 2단계: 상위 최대 3개 후보에 대해 /movie/{id}?append_to_response=credits 로 제작국가·감독 교차 검증
      var topCands = cands.slice(0, 3);
      return Promise.all(topCands.map(function (c) { return fetchDetail(c.h.id); })).then(function (details) {
        var best = null, bestScore = -1;
        for (var i = 0; i < topCands.length; i++) {
          var cand = topCands[i];
          var det = details[i];
          if (!det || !det.id) continue;
          var yr = parseInt(String(det.release_date || cand.h.release_date || "").slice(0, 4), 10) || 0;
          if (yr && yr < 2024) continue;

          // 제작 국가 일치 검사
          var prodIsos = (det.production_countries || []).map(function (pc) { return pc && pc.iso_3166_1; }).filter(Boolean);
          var countryOverlap = false;
          if (wantCountries.length && prodIsos.length) {
            countryOverlap = wantCountries.some(function (w) { return prodIsos.indexOf(w) >= 0; });
            if (!countryOverlap) continue;   // 국가가 완전히 다르면 즉시 제외!
          }
          if (isKoreaOnly && !countryOverlap && det.original_language !== "ko") continue;

          // 감독 일치 검사
          var crewDirs = ((det.credits && det.credits.crew) || []).filter(function (c) { return c && c.job === "Director"; });
          var dirMatchedId = false, dirMatchedName = false;
          crewDirs.forEach(function (cd) {
            if (cd.id && dirInfo.ids[cd.id]) dirMatchedId = true;
            var cn = normB(cd.name);
            if (cn && wantDirNorms.indexOf(cn) >= 0) dirMatchedName = true;
          });
          var dirConfirmed = dirMatchedId || dirMatchedName;

          // TMDB 에 등록된 유명 감독인데 후보 영화의 감독이 전혀 다른 사람이라면 즉시 제외 (예: 고레에다 룩백 vs 2024 애니 룩백)
          if (hasDirIds && crewDirs.length > 0 && !dirConfirmed) continue;

          // 감독이 미확인인 경우: 2024년작 제외(2025~2027/미정만 허용) + 국가 또는 언어 일치 필수
          if (!dirConfirmed) {
            if (yr && yr < 2025) continue;
            if (wantCountries.length && !countryOverlap && !(hasWantLangs && wantLangs[det.original_language])) continue;
            if (hasWantLangs && !wantLangs[det.original_language] && !countryOverlap) continue;
          }

          var finalSc = cand.s + (dirConfirmed ? 500 : 0) + (countryOverlap ? 120 : 0) + (det.poster_path ? 25 : 0);
          if (finalSc > bestScore) {
            bestScore = finalSc;
            best = det;
          }
        }
        if (!best) return null;
        return {
          id: best.id,
          poster: best.poster_path ? (IMG + "w342" + best.poster_path) : "",
          year: parseInt(String(best.release_date || "").slice(0, 4), 10) || 0
        };
      });
    }).catch(function () { return null; });
  };

  APP.addByTmdbId = function (tmdbId) {
    if (!isGuestCollageMode() && !APP.requireLogin("서재에 담기")) return Promise.reject(new Error("로그인이 필요합니다"));
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    var a = auth(key);
    var exist = APP.findByTmdb(tmdbId);
    if (exist) return Promise.resolve(exist);
    // detail()이 이미 credits를 포함하므로 중복 /credits 요청 제거 (속도 2배!)
    return detail(tmdbId, a).then(function (d) {
      var c = (d && d.credits) ? d.credits : { crew: [], cast: [] };
      return (function () {
          var f = toFilm(d, c);
          /* 요청한 id 를 그대로 씁니다. 응답이 다른 id 를 주더라도
             서재 안에서 같은 작품이 두 번 담기지 않게 합니다. */
          f.tmdbId = tmdbId;
          f.id = "t" + tmdbId;
          APP.library.push(f);
          var backs = pickCleanBackdrops(d.images && d.images.backdrops, 6);
          var ytVids = (d.videos && d.videos.results || []).filter(function (v) {
            return v && v.site === "YouTube" && v.key;
          });
          var vid = ytVids.filter(function (v) { return v.type === "Trailer" && v.iso_639_1 === "ko"; })[0]
                 || ytVids.filter(function (v) { return v.type === "Trailer"; })[0]
                 || ytVids.filter(function (v) { return v.type === "Teaser"; })[0]
                 || ytVids[0];
          if (d.poster_path) {
            f.poster = IMG + "w500" + d.poster_path;
            APP.media[f.id] = { id: f.id, tmdbId: tmdbId, how: "기록에서 담기",
              matched: f.ko + " (" + f.year + ")",
              poster: IMG + "w500" + d.poster_path, stills: backs,
              trailer: vid ? vid.key : null };
            saveLibPoster(tmdbId, d.poster_path);
            saveMediaDebounced();
          }
          if (isGuestCollageMode()) saveGuestCollage();
          else {
            libSave();
            if (APP.me && APP.me.logged_in) seedServerFilmMeta([f], null);
          }
          libRefresh();
          APP.notify();
          return f;
      })();
    });
  };

  /* 내가 높게 준 작품 몇 편을 씨앗으로, TMDB 가 비슷하다고 보는 영화를 모읍니다.
     여러 씨앗이 함께 가리키는 영화일수록 위로 올립니다.
     감독 한 명에 기대던 방식보다 폭이 넓고, 감독 번호가 없어도 됩니다. */
  APP.similarTo = function (seeds) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var a = auth(key);
    var bag = {};

    function pull(seed) {
      return retry(function () {
        return tmdb("/movie/" + seed.tmdbId + "/recommendations", a, "");
      }, 2).then(function (r) {
        (r.results || []).slice(0, 20).forEach(function (c) {
          if (!c.poster_path) return;
          if (APP.findByTmdb(c.id)) return;                 // 이미 서재에 있으면 제외
          var e = bag[c.id] || (bag[c.id] = {
            tmdbId: c.id,
            ko: c.title || c.original_title,
            year: parseInt(String(c.release_date || "0").slice(0, 4), 10) || 0,
            pub: Math.round((c.vote_average || 0) / 2 * 10) / 10,
            genres: c.genre_ids || [],          // 취향 점수를 매길 때 씁니다
            poster: IMG + "w185" + c.poster_path,
            from: []
          });
          if (e.from.length < 3) e.from.push(seed.ko);
        });
      }).catch(function () {});
    }

    return Promise.all(seeds.slice(0, 6).map(pull)).then(function () {
      return Object.keys(bag).map(function (k) { return bag[k]; });
    });
  };

  /* 어떤 감독의 연출작 중 서재에 없는 것을 골라 옵니다.
     취향 분석의 "서재 밖에서 찾기" 가 이걸 씁니다. */
  APP.directorFilms = function (personId) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var a = auth(key);
    return retry(function () {
      return tmdb("/person/" + personId + "/movie_credits", a, "");
    }, 2).then(function (r) {
      var have = {}, seen = {};
      APP.library.forEach(function (f) { if (f.tmdbId) have[f.tmdbId] = 1; });
      return (r.crew || []).filter(function (c) {
        if (c.job !== "Director" || seen[c.id] || have[c.id]) return false;
        if (!c.poster_path) return false;
        seen[c.id] = 1;
        return true;
      }).sort(function (x, y) {
        return (y.vote_average || 0) - (x.vote_average || 0);
      }).slice(0, 8).map(function (c) {
        return { tmdbId: c.id, ko: c.title || c.original_title,
                 year: parseInt(String(c.release_date || "0").slice(0, 4), 10) || 0,
                 pub: Math.round((c.vote_average || 0) / 2 * 10) / 10,
                 poster: c.poster_path ? IMG + "w185" + c.poster_path : null };
      });
    });
  };

  /* ── 관련 작품 ──
     TMDB 가 추천하는 영화 몇 편에 연도 · 러닝타임 · 감독을 붙여 돌려줍니다.
     러닝타임과 감독은 추천 목록에 없어 작품마다 한 번씩 더 물어야 하므로,
     받은 것은 번호별로 담아 둡니다. 화면을 다시 그릴 때마다 요청이 나가면 안 됩니다. */
  var RELINFO = {}, RELLIST = {};
  APP.related = function (tmdbId, n) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!tmdbId || key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    n = n || 6;
    var ck = tmdbId + ":" + n;
    if (RELLIST[ck]) return RELLIST[ck];
    var a = auth(key);

    /* soft 이면 실패해도 빈 목록으로 넘어갑니다. 추천이 모자랄 때 채우는 용도입니다. */
    function pull(kind, soft) {
      var p = retry(function () { return tmdb("/movie/" + tmdbId + "/" + kind, a, ""); }, 2)
        .then(function (r) { return r.results || []; });
      return soft ? p.catch(function () { return []; }) : p;
    }

    function yearOf(x) { return parseInt(String(x || "").slice(0, 4), 10) || 0; }

    function info(m) {
      if (RELINFO[m.id]) return Promise.resolve(RELINFO[m.id]);
      return retry(function () {
        return tmdb("/movie/" + m.id, a, "&append_to_response=credits");
      }, 2).then(function (d) {
        var dirs = ((d.credits && d.credits.crew) || []).filter(function (x) {
          return x.job === "Director";
        });
        return (RELINFO[m.id] = {
          tmdbId: m.id,
          title: d.title || d.original_title || m.title || m.original_title || "",
          year: yearOf(d.release_date),
          runtime: d.runtime || 0,
          dir: dirs.slice(0, 2).map(function (x) { return x.name; }).join(", "),
          dirId: dirs[0] ? dirs[0].id : null,
          poster: (d.poster_path || m.poster_path) ? IMG + "w500" + (d.poster_path || m.poster_path) : null
        });
      }).catch(function () {
        /* 한 편이 실패해도 나머지는 보여야 합니다. 목록에 있던 값만으로 채웁니다.
           (담아 두지 않으므로 다음에 다시 시도합니다.) */
        return { tmdbId: m.id, title: m.title || m.original_title || "",
                 year: yearOf(m.release_date), runtime: 0, dir: "", dirId: null,
                 poster: m.poster_path ? IMG + "w500" + m.poster_path : null };
      });
    }

    var p = pull("recommendations").then(function (list) {
      if (list.length >= n) return list;
      return pull("similar", true).then(function (more) { return list.concat(more); });
    }).then(function (list) {
      var seen = {}, out = [];
      seen[tmdbId] = 1;                                   // 자기 자신은 뺍니다
      list.forEach(function (m) {
        if (!m || !m.id || seen[m.id]) return;
        seen[m.id] = 1; out.push(m);
      });
      return Promise.all(out.slice(0, n).map(info));
    });
    RELLIST[ck] = p;
    p.catch(function () { delete RELLIST[ck]; });          // 실패는 담아 두지 않습니다
    return p;
  };

  /* ── 한 사람의 작품 목록 ──
     크레딧에 적힌 사람 번호로 곧바로 가져옵니다. 이름으로 찾으면 동명이인이나
     한글·영문 표기 차이로 엉뚱한 사람이 나올 수 있기 때문입니다.
       role "dir"  → 연출작 (없으면 출연작)
       role "cast" → 출연작
     pid 가 없으면(번호를 담기 전에 서재에 넣은 작품) 같은 작품의 크레딧에서
     이름으로 번호를 찾고, 그래도 없으면 이름으로 검색합니다.
     결과 모양은 findByPerson 과 같아서 기록 화면의 필모그래피를 그대로 씁니다. */
  /* ── 필모그래피 언어 통일 엔진 (한글 통일 자동 번역 + 원제 전환) ── */
  var _filmoTrCache = {};
  APP.filmoLang = (function () {
    try { return localStorage.getItem("wr_filmo_lang") === "orig" ? "orig" : "ko"; }
    catch (e) { return "ko"; }
  })();
  APP.setFilmoLang = function (lang) {
    APP.filmoLang = (lang === "orig") ? "orig" : "ko";
    try { localStorage.setItem("wr_filmo_lang", APP.filmoLang); } catch (e) {}
    return APP.filmoLang;
  };
  APP.hasHangul = function (s) {
    return /[가-힣]/.test(String(s || ""));
  };
  APP.filmoTitle = function (m, lang) {
    if (!m) return "";
    var mode = lang || APP.filmoLang || "ko";
    var orig = m.titleOrig || m.en || m.original_title || m.title || "";
    if (mode === "orig") return orig;
    return m.titleKo || m.title || orig;
  };
  APP.formatFilmoRole = function (roleStr, lang) {
    var s = String(roleStr || "").trim();
    if (!s) return "";
    var mode = lang || APP.filmoLang || "ko";
    if (mode === "orig") return s;
    var JOB_KO = {
      "director": "감독",
      "co-director": "공동 감독",
      "writer": "각본",
      "screenplay": "각본",
      "story": "원안",
      "novel": "원작",
      "producer": "제작",
      "executive producer": "총괄 제작",
      "co-producer": "공동 제작",
      "associate producer": "협력 제작",
      "director of photography": "촬영",
      "cinematography": "촬영",
      "editor": "편집",
      "original music composer": "음악",
      "music": "음악",
      "composer": "음악",
      "production design": "미술",
      "art direction": "미술",
      "costume design": "의상",
      "actor": "배우",
      "actress": "배우",
      "narrator": "내레이션",
      "thanks": "특별 감사",
      "special thanks": "특별 감사"
    };
    var low = s.toLowerCase();
    if (JOB_KO[low]) return JOB_KO[low];
    var out = s
      .replace(/\(\s*archive footage\s*\)/gi, "(아카이브 영상)")
      .replace(/\(\s*uncredited\s*\)/gi, "(크레딧 미등재)")
      .replace(/\(\s*voice\s*\)/gi, "(목소리)")
      .replace(/\(\s*self\s*\)/gi, "(본인)")
      .replace(/\bSelf\s*[-–—]\s*Actor\b/gi, "본인 · 배우")
      .replace(/\bSelf\s*[-–—]\s*Actress\b/gi, "본인 · 배우")
      .replace(/\bSelf\s*[-–—]\s*Director\b/gi, "본인 · 감독")
      .replace(/\bSelf\s*[-–—]\s*Host\b/gi, "본인 · 진행")
      .replace(/\bSelf\s*[-–—]\s*Guest\b/gi, "본인 · 게스트")
      .replace(/\bSelf\s*[-–—]\s*Interviewee\b/gi, "본인 · 인터뷰")
      .replace(/\bSelf\s*[-–—]\s*Presenter\b/gi, "본인 · 진행")
      .replace(/\bSelf\s*[-–—]\s*Narrator\b/gi, "본인 · 내레이션")
      .replace(/\bSelf\s*[-–—]\s*/gi, "본인 · ")
      .replace(/^\s*(Self|Himself|Herself)\s*$/i, "본인")
      .replace(/^\s*(Self|Himself|Herself)\b/i, "본인")
      .replace(/\s*·\s*$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    return out;
  };
  APP.localizeFilmoTitles = function (films, onUpdate) {
    if (!Array.isArray(films) || !films.length) return Promise.resolve(false);
    var todo = [], seen = {};
    films.forEach(function (m) {
      if (!m) return;
      var raw = String(m.title || m.original_title || "").trim();
      var orig = String(m.en || m.original_title || m.title || "").trim();
      if (!m.titleOrig) m.titleOrig = orig;
      if (m.titleKo && APP.hasHangul(m.titleKo)) return;
      var lib = m.id ? APP.findByTmdb(m.id) : null;
      if (lib && lib.ko && APP.hasHangul(lib.ko)) {
        m.titleKo = lib.ko;
        return;
      }
      if (APP.hasHangul(raw)) {
        m.titleKo = raw;
        return;
      }
      if (raw && _filmoTrCache[raw]) {
        m.titleKo = _filmoTrCache[raw];
        return;
      }
      if (raw && !seen[raw]) {
        seen[raw] = 1;
        todo.push(raw);
      }
    });
    if (!todo.length) return Promise.resolve(false);

    var chunks = [];
    for (var i = 0; i < todo.length; i += 45) chunks.push(todo.slice(i, i + 45));
    var changed = false;

    return chunks.reduce(function (p, chunk) {
      return p.then(function () {
        return fetch("/api/translate/titles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texts: chunk, to: "ko" })
        }).then(function (r) {
          return r.ok ? r.json() : null;
        }).then(function (j) {
          var mp = j && j.map;
          if (!mp) return;
          var batchChanged = false;
          films.forEach(function (m) {
            if (!m || (m.titleKo && APP.hasHangul(m.titleKo))) return;
            var raw = String(m.title || m.original_title || "").trim();
            if (raw && mp[raw]) {
              _filmoTrCache[raw] = mp[raw];
              m.titleKo = mp[raw];
              batchChanged = true;
              changed = true;
            }
          });
          if (batchChanged && typeof onUpdate === "function") onUpdate();
        }).catch(function () {});
      });
    }, Promise.resolve()).then(function () { return changed; });
  };

  APP.personCredits = function (pid, role, name, tmdbId) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.resolve(null);
    var a = auth(key);
    var asDirector = role === "dir";

    function findId() {
      if (pid) return Promise.resolve(pid);
      var viaFilm = tmdbId
        ? retry(function () { return tmdb("/movie/" + tmdbId + "/credits", a, ""); }, 2)
            .then(function (c) {
              var list = asDirector
                ? (c.crew || []).filter(function (x) { return x.job === "Director"; })
                : (c.cast || []);
              var hit = list.filter(function (x) { return x.name === name; })[0]
                     || (asDirector ? list[0] : null);
              return hit ? hit.id : null;
            }).catch(function () { return null; })
        : Promise.resolve(null);

      return viaFilm.then(function (id) {
        if (id || !name) return id;
        var qNames = [name];
        try {
          if (typeof PEOPLE_HINT !== "undefined" && Array.isArray(PEOPLE_HINT)) {
            var nKey = normT(name);
            for (var hi = 0; hi < PEOPLE_HINT.length; hi++) {
              var row = PEOPLE_HINT[hi];
              if (normT(row[0]) === nKey || (row[4] && normT(row[4]) === nKey)) {
                if (row[1] && qNames.indexOf(row[1]) < 0) qNames.unshift(row[1]);
                break;
              }
            }
          }
        } catch (e) {}
        if (typeof findPersonAny === "function") {
          return findPersonAny(qNames, role, a).then(function (p) {
            return p ? p.id : null;
          }).catch(function () { return null; });
        }
        return retry(function () {
          return tmdb("/search/person", a,
            "&query=" + encodeURIComponent(qNames[0]) + "&include_adult=false");
        }, 2).then(function (r) {
          var list = r.results || [];
          var want = asDirector ? "Directing" : "Acting";
          var hit = list.filter(function (x) { return x.known_for_department === want; })[0] || list[0];
          return hit ? hit.id : null;
        }).catch(function () { return null; });
      });
    }

    return findId().then(function (id) {
      if (!id) return null;
      /* 인물 정보와 출연·연출 목록을 한 번에 받습니다. */
      return retry(function () {
        return tmdb("/person/" + id, a, "&append_to_response=movie_credits");
      }, 2).then(function (d) {
        var c = d.movie_credits || {};
        var asDir = (c.crew || []).filter(function (x) { return x.job === "Director"; });
        var useDir = asDirector && asDir.length > 0;
        var films = useDir ? asDir : (c.cast || []);

        var seen = {}, out = [];
        films.forEach(function (m) {
          if (!m.id || seen[m.id]) return;
          seen[m.id] = 1; out.push(m);
        });
        out.sort(function (x, y) {
          return String(y.release_date || "").localeCompare(String(x.release_date || ""));
        });
        return {
          id: d.id,
          name: name || d.name || "",          // 눌렀던 이름 그대로 보여 줍니다
          job: useDir ? "감독" : "출연",
          photo: d.profile_path ? IMG + "w185" + d.profile_path : null,
          films: out.map(function (m) {
            return {
              id: m.id,
              title: m.title || m.original_title || "",
              en: m.original_title || "",
              year: String(m.release_date || "").slice(0, 4),
              poster: m.poster_path ? IMG + "w185" + m.poster_path : null,
              job: m.job || m.character || "",
              vote: m.vote_average || 0
            };
          })
        };
      });
    }).catch(function () { return null; });
  };

  /* 서재에 이미 있는 영화인지 봅니다.
     작품에 번호가 없으면 불러온 정보(media)의 번호로도 확인합니다. */
  APP.findByTmdb = function (tmdbId) {
    return APP.library.filter(function (f) {
      if (f.tmdbId === tmdbId) return true;
      var m = APP.media[f.id];
      return !!(m && m.tmdbId === tmdbId);
    })[0] || null;
  };

  /* 같은 영화가 두 번 담긴 것을 정리합니다. 별점·코멘트는 남아 있는 쪽으로 옮깁니다. */
  APP.dedupe = function () {
    var seen = {}, drop = [];
    APP.library.forEach(function (f) {
      var key = f.tmdbId || (APP.media[f.id] && APP.media[f.id].tmdbId);
      if (!key) return;
      if (seen[key]) {
        var keep = seen[key], a = APP.records[f.id], b = APP.rec(keep.id);
        if (a) {
          if (a.score && !b.score) b.score = a.score;
          if (a.comment && !b.comment) { b.comment = a.comment; b.spoiler = a.spoiler; b.at = a.at; }
          if (a.status && !b.status) b.status = a.status;
        }
        drop.push(f.id);
      } else seen[key] = f;
    });
    if (!drop.length) return 0;
    APP.library = APP.library.filter(function (f) { return drop.indexOf(f.id) < 0; });
    drop.forEach(function (id) { delete APP.media[id]; delete APP.records[id]; });
    return drop.length;
  };

  /* 메타스코어 · 로튼토마토는 TMDB 에 없습니다. OMDb 에 IMDb 번호로 물어봅니다.
     한 번 받은 값은 저장해 두고 다시 요청하지 않습니다. */
  APP.crit = {};
  var CRIT_VER = 8;
  APP.critOf = function (filmId) {
    var c = APP.crit[filmId];
    if (c && c._v === CRIT_VER) return c;
    var tid = (typeof APP.tmdbIdOf === "function") ? APP.tmdbIdOf(filmId) : null;
    if (tid) {
      var ct = APP.crit["t" + tid];
      if (ct && ct._v === CRIT_VER) {
        APP.crit[filmId] = ct;
        return ct;
      }
    }
    return null;
  };

  var _critSaveT = 0;
  function _saveCritCache() {
    if (_critSaveT) return;
    var flush = function () {
      _critSaveT = 0;
      try {
        if ($("remember") && $("remember").checked) {
          Store.set("crit", JSON.stringify(APP.crit));
        }
      } catch (e) {}
    };
    if (typeof requestIdleCallback === "function") _critSaveT = requestIdleCallback(flush, { timeout: 1200 });
    else _critSaveT = setTimeout(flush, 180);
  }

  /* 2단계 초고속 평론 점수 조회 (L1/L2 DB 캐시 → fast=1 IMDb·메타크리틱 즉시 표시 → 필요 시 RT 백그라운드 보강) */
  var _critInFlight = {};
  var _critPrefetched = {};

  APP.critByTmdb = function (tmdbId, imdbId, filmId, hint, onUpdate, forceRetry) {
    var tkeyCache = tmdbId ? ("t" + tmdbId) : "";
    var hit = forceRetry ? null : ((filmId && APP.crit[filmId]) || (tkeyCache && APP.crit[tkeyCache]) || null);
    if (hit && hit._v === CRIT_VER && hit._checked) {
      if (filmId && !APP.crit[filmId]) APP.crit[filmId] = hit;
      if (typeof onUpdate === "function") try { onUpdate(hit, false); } catch (e) {}
      return Promise.resolve(hit);
    }

    var omdbKey = (($("omdb") && $("omdb").value) || MY_OMDB_KEY || "").replace(/\s+/g, "");
    var tkey = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    var f = filmId ? APP.library.filter(function (x) { return x.id === filmId; })[0] : (tmdbId ? APP.findByTmdb(tmdbId) : null);
    var resolvedIid = imdbId || (f && f.imdbId) || (filmId && APP.media[filmId] && APP.media[filmId].imdbId) || "";
    var hintEn = (hint && hint.en) || (f && f.en) || "";
    var hintYear = (hint && hint.year) || (f && f.year) || "";

    function storeOut(out, isComplete) {
      if (!out) return null;
      out._v = CRIT_VER;
      if (isComplete) out._checked = 1;
      if (out.imdbId) {
        if (f && !f.imdbId) f.imdbId = out.imdbId;
        if (filmId && APP.media[filmId] && !APP.media[filmId].imdbId) APP.media[filmId].imdbId = out.imdbId;
      }
      if (out.meta != null || out.rt != null || out.rtAudience != null || out.imdb != null) {
        if (tkeyCache) APP.crit[tkeyCache] = out;
        if (filmId) APP.crit[filmId] = out;
        _saveCritCache();
      }
      return out;
    }

    function fallbackOmdbClient() {
      if (!omdbKey) return Promise.resolve(null);
      function getImdbId() {
        if (resolvedIid) return Promise.resolve(resolvedIid);
        if (!tmdbId || tkey.length < 20) return Promise.resolve(null);
        return retry(function () {
          return tmdb("/movie/" + tmdbId + "/external_ids", auth(tkey), "");
        }, 2).then(function (x) {
          return (x && x.imdb_id) || null;
        }).catch(function () { return null; });
      }
      return getImdbId().then(function (iid) {
        if (!iid) return null;
        return fetch("https://www.omdbapi.com/?i=" + encodeURIComponent(iid) +
                     "&tomatoes=true&apikey=" + encodeURIComponent(omdbKey))
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (!d || d.Response === "False") return null;
            var ratings = d.Ratings || [];
            var rtRow = ratings.filter(function (x) { return x && x.Source === "Rotten Tomatoes"; })[0];
            var mcRow = ratings.filter(function (x) { return x && x.Source === "Metacritic"; })[0];
            var imRow = ratings.filter(function (x) { return x && x.Source === "Internet Movie Database"; })[0];
            var metaVal = (d.Metascore && d.Metascore !== "N/A") ? parseInt(d.Metascore, 10) : null;
            if (metaVal == null && mcRow && mcRow.Value) { var mp = parseInt(mcRow.Value, 10); if (!isNaN(mp)) metaVal = mp; }
            var rtVal = (rtRow && rtRow.Value) ? parseInt(rtRow.Value, 10) : null;
            if ((rtVal == null || isNaN(rtVal)) && d.tomatoMeter && d.tomatoMeter !== "N/A") { var tp = parseInt(d.tomatoMeter, 10); if (!isNaN(tp)) rtVal = tp; }
            if (isNaN(rtVal)) rtVal = null;
            var rtAud = (d.tomatoUserMeter && d.tomatoUserMeter !== "N/A") ? parseInt(d.tomatoUserMeter, 10) : null;
            if (isNaN(rtAud)) rtAud = null;
            var imdbVal = (d.imdbRating && d.imdbRating !== "N/A") ? parseFloat(d.imdbRating) : null;
            if ((imdbVal == null || isNaN(imdbVal)) && imRow && imRow.Value) { var ip = parseFloat(imRow.Value); if (!isNaN(ip)) imdbVal = ip; }
            if (isNaN(imdbVal)) imdbVal = null;
            var res = storeOut({
              imdbId: iid,
              meta: metaVal,
              rt: rtVal,
              rtAudience: rtAud,
              rtCertified: false,
              rtUrl: (d.tomatoURL && String(d.tomatoURL).indexOf("http") === 0) ? d.tomatoURL : null,
              imdb: imdbVal
            }, true);
            if (typeof onUpdate === "function") try { onUpdate(res, false); } catch (e) {}
            return res;
          });
      }).catch(function () { return null; });
    }

    var canUseServer = (location.protocol === "http:" || location.protocol === "https:");
    if (canUseServer && (tmdbId || resolvedIid || hintEn)) {
      var dedupeKey = tkeyCache || resolvedIid || (hintEn + ":" + hintYear);
      var baseQs = [];
      if (tmdbId) baseQs.push("tmdb_id=" + encodeURIComponent(tmdbId));
      if (resolvedIid) baseQs.push("imdb_id=" + encodeURIComponent(resolvedIid));
      if (hintEn) baseQs.push("en=" + encodeURIComponent(hintEn));
      if (hintYear) baseQs.push("year=" + encodeURIComponent(String(hintYear).slice(0, 4)));
      if (omdbKey) baseQs.push("omdb_key=" + encodeURIComponent(omdbKey));
      if (tkey.length >= 20 && tkey !== TMDB_PROXY_SENTINEL) baseQs.push("tmdb_key=" + encodeURIComponent(tkey));

      function normServerResp(d) {
        return {
          imdbId: d.imdbId || resolvedIid || null,
          meta: d.meta != null ? d.meta : null,
          rt: d.rt != null ? d.rt : null,
          rtAudience: d.rtAudience != null ? d.rtAudience : null,
          rtCertified: !!d.rtCertified,
          rtUrl: d.rtUrl || null,
          imdb: d.imdb != null ? d.imdb : null
        };
      }

      if (!forceRetry && _critInFlight[dedupeKey]) {
        return _critInFlight[dedupeKey].then(function (res) {
          if (typeof onUpdate === "function" && res) try { onUpdate(res, false); } catch (e) {}
          return res;
        });
      }
      if (forceRetry) delete _critInFlight[dedupeKey];

      function fetchWithTo(url, ms) {
        var ac = (typeof AbortController === "function") ? new AbortController() : null;
        var to = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, ms) : null;
        return fetch(url, { credentials: "same-origin", signal: ac ? ac.signal : undefined })
          .then(function (r) { if (to) clearTimeout(to); return r; })
          .catch(function (err) { if (to) clearTimeout(to); throw err; });
      }
      var firstUrl = "/api/critics?" + baseQs.join("&") + (forceRetry ? "&force=1" : "&fast=1");
      var job = fetchWithTo(firstUrl, forceRetry ? 11000 : 8500)
        .then(function (r) { if (!r.ok) throw new Error("server " + r.status); return r.json(); })
        .then(function (d) {
          if (!d || d.error) return fallbackOmdbClient();
          var fastDone = !d.rtPending;
          var fastComplete = fastDone && (d.complete !== false);
          var fastObj = storeOut(normServerResp(d), fastComplete);
          if (fastDone) {
            if (typeof onUpdate === "function") try { onUpdate(fastObj, false); } catch (e) {}
            return fastObj;
          }
          // 1단계: 확보된 IMDb · 메타크리틱을 화면에 즉시 표시!
          if (typeof onUpdate === "function") try { onUpdate(fastObj, true); } catch (e) {}
          // 2단계: 서버 백그라운드 보강(RT · Meta · IMDb) 결과 수령 (최대 4.5초)
          var rtQs = baseQs.slice();
          if (fastObj.imdbId && !resolvedIid) rtQs.push("imdb_id=" + encodeURIComponent(fastObj.imdbId));
          return fetchWithTo("/api/critics?" + rtQs.join("&") + "&rt_only=1", 9000)
            .then(function (r2) { return r2.ok ? r2.json() : null; })
            .then(function (d2) {
              var isFull = !!(d2 && !d2.error && d2.complete !== false);
              var finalObj = (d2 && !d2.error) ? storeOut(normServerResp(d2), isFull) : storeOut(fastObj, false);
              if (typeof onUpdate === "function") try { onUpdate(finalObj, false); } catch (e) {}
              return finalObj;
            })
            .catch(function () {
              var finalObj = storeOut(fastObj, false);
              if (typeof onUpdate === "function") try { onUpdate(finalObj, false); } catch (e) {}
              return finalObj;
            });
        })
        .catch(function () { return fallbackOmdbClient(); })
        .then(function (res) { delete _critInFlight[dedupeKey]; return res; });

      _critInFlight[dedupeKey] = job;
      return job;
    }

    return fallbackOmdbClient();
  };

  /* 호버 시 무분별한 외부 스크래핑·OMDb 쿼터 소진을 막기 위해 실제 클릭/터치 시에만 조회합니다. */
  APP.prefetchCrit = function () {};

  /* ── 획기적 0.000초 평론 로딩: 서버 기조회 전체 스냅샷 1회 경량 동기화 (/api/critics/snapshot) ── */
  APP.syncCritSnapshot = function () {
    if (!(location.protocol === "http:" || location.protocol === "https:")) return;
    var _ec = (window.__FA_EARLY__ && window.__FA_EARLY__.crit) ? window.__FA_EARLY__.crit : null;
    if (_ec && window.__FA_EARLY__) window.__FA_EARLY__.crit = null;
    (_ec || fetch("/api/critics/snapshot", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }))
      .then(function (d) {
        var mp = d && d.m;
        if (!mp || typeof mp !== "object") return;
        var changed = false;
        Object.keys(mp).forEach(function (tid) {
          var row = mp[tid];
          if (!Array.isArray(row)) return;
          var tk = "t" + tid;
          var prev = APP.crit[tk];
          if (prev && prev._v === CRIT_VER && prev._checked && prev.rt != null && prev.meta != null && prev.imdb != null) return;
          APP.crit[tk] = {
            _v: CRIT_VER,
            _checked: row[5] ? 1 : ((row[0] != null && row[1] != null && row[2] != null) ? 1 : 0),
            imdbId: row[4] || (prev && prev.imdbId) || null,
            imdb: row[0] != null ? row[0] : (prev && prev.imdb != null ? prev.imdb : null),
            meta: row[1] != null ? row[1] : (prev && prev.meta != null ? prev.meta : null),
            rt: row[2] != null ? row[2] : (prev && prev.rt != null ? prev.rt : null),
            rtAudience: row[3] != null ? row[3] : (prev && prev.rtAudience != null ? prev.rtAudience : null),
            rtCertified: !!(prev && prev.rtCertified),
            rtUrl: (prev && prev.rtUrl) || null
          };
          changed = true;
        });
        if (changed) _saveCritCache();
      })
      .catch(function () {});
  };
  // 첫 화면 포스터·부트 번들 완료 후 유휴 시점에 평론 스냅샷 백그라운드 동기화 (초반 대역폭 보호!)
  setTimeout(function () {
    var go = function () { try { APP.syncCritSnapshot(); } catch (e) {} };
    if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 2200 });
    else go();
  }, 1600);

  APP.critLoad = function (filmId) {
    var hit = APP.critOf(filmId);
    if (hit) return Promise.resolve(hit);
    var f = APP.library.filter(function (x) { return x.id === filmId; })[0];
    var tid = (f && f.tmdbId) || (APP.media[filmId] && APP.media[filmId].tmdbId) || APP.tmdbIdOf(filmId);
    var iid = (f && f.imdbId) || (APP.media[filmId] && APP.media[filmId].imdbId) || null;
    if (!tid && !iid) return Promise.reject(new Error("작품 번호를 찾지 못했습니다"));
    return APP.critByTmdb(tid, iid, filmId, f ? { en: f.en || "", year: f.year || "" } : null).then(function (out) {
      if (!out) throw new Error("평론 점수를 불러오지 못했습니다");
      return out;
    });
  };

  /* 각 시간표 화면이 자기 CSV 를 맡겨 두는 곳입니다. */
  APP.savedCSV = { cinema: "", schedule: "" };
  APP.kobisKey = "";
  APP.setKobis = function (k) {
    APP.kobisKey = k || "";
    try { if ($("remember") && $("remember").checked) Store.set("kobis-key", APP.kobisKey); }
    catch (e) {}
  };
  APP.setCSV = function (key, text) {
    if (!(key in APP.savedCSV)) return;
    APP.savedCSV[key] = text || "";
    try {
      if ($("remember") && $("remember").checked) Store.set("csv-" + key, text || "");
    } catch (e) {}
  };

  /* 담지 않고 정보만 미리 봅니다. 제목을 눌렀을 때 씁니다. */
  var _previewCache = {};
  var _previewKeys = [];
  var _previewInFlight = {};
  APP.preview = function (tmdbId) {
    var tid = Number(tmdbId) || 0;
    if (tid && _previewCache[tid]) return Promise.resolve(_previewCache[tid]);
    if (tid && _previewInFlight[tid]) return _previewInFlight[tid];
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var a = auth(key);
    // detail()이 이미 append_to_response=credits 를 포함하므로 중복 /credits HTTP 왕복 50% 절감 + RAM 캐시!
    var pJob = detail(tmdbId, a).then(function (d) {
      var c = (d && d.credits) ? d.credits : { crew: [], cast: [] };
      var res = (function () {
          var crew = (c.crew || []);
          /* [직무, 이름, 사람 번호] — 여러 직무 중 먼저 있는 것을 씁니다. */
          function row(label, jobs) {
            for (var i = 0; i < jobs.length; i++) {
              var p = crew.filter(function (x) { return x.job === jobs[i]; })[0];
              if (p) return [label, p.name, p.id];
            }
            return null;
          }
          var ytVids = (d.videos && d.videos.results || []).filter(function (v) {
            return v && v.site === "YouTube" && v.key;
          });
          var vid = ytVids.filter(function (v) { return v.type === "Trailer" && v.iso_639_1 === "ko"; })[0]
                 || ytVids.filter(function (v) { return v.type === "Trailer"; })[0]
                 || ytVids.filter(function (v) { return v.type === "Teaser"; })[0]
                 || ytVids[0];
          return {
            tmdbId: tmdbId,
            imdbId: d.imdb_id || null,
            ko: d.title || d.original_title,
            en: d.original_title || "",
            year: String(d.release_date || "").slice(0, 4),
            runtime: d.runtime || 0,
            imdb: Math.round((d.vote_average || 0) * 10) / 10,
            tmdbVote: Math.round((d.vote_average || 0) * 10) / 10,
            genres: (d.genres || []).map(function (g) { return g.name; }).join(" · "),
            overview: d.overview || "",
            poster: d.poster_path ? IMG + "w342" + d.poster_path : null,
            backdropPath: d.backdrop_path || "",
            stills: pickCleanBackdrops(d.images && d.images.backdrops, 12),
            stillsRaw: pickCleanBackdrops(d.images && d.images.backdrops, 24),
            trailer: vid ? vid.key : null,
            ott: (function () {
              var o = extractKrOtt(d["watch/providers"], d.title || d.original_title || "");
              WATCH_PROV_CACHE[tmdbId] = o;
              return o;
            })(),
            dirIds: crew.filter(function (x) { return x.job === "Director"; })
                        .map(function (x) { return x.id; }),
            crew: [row("감독", ["Director"]), row("각본", ["Screenplay", "Writer"]),
                   row("촬영", ["Director of Photography"]),
                   row("음악", ["Original Music Composer"]), row("편집", ["Editor"])]
                   .filter(Boolean),
            cast: (c.cast || []).slice(0, 6).map(function (x) { return [x.name, x.character || "", x.id]; })
          };
      })();
      if (tid && res) {
        if (!_previewCache[tid]) {
          _previewKeys.push(tid);
          if (_previewKeys.length > 80) delete _previewCache[_previewKeys.shift()];
        }
        _previewCache[tid] = res;
      }
      return res;
    }).then(function (r) { delete _previewInFlight[tid]; return r; }, function (err) { delete _previewInFlight[tid]; throw err; });
    if (tid) _previewInFlight[tid] = pJob;
    return pJob;
  };

  /* 표지 한 장만 필요할 때 씁니다. preview 는 출연진·예고편·스틸컷까지 붙여
     요청이 두 번 나가지만, 이건 /movie/번호 한 번이면 끝납니다. (컬렉션 표지용) */
  APP.posterOf = function (tmdbId) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var a = auth(key);
    return retry(function () { return tmdb("/movie/" + tmdbId, a, ""); }, 2).then(function (d) {
      return {
        tmdbId: tmdbId,
        year: String(d.release_date || "").slice(0, 4),
        poster: d.poster_path ? IMG + "w342" + d.poster_path : null
      };
    });
  };

  /* 이름으로 인물 번호를 찾습니다. 한글·영문 표기가 달라도 같은 사람을 가리키게 하려는 것입니다. */
  /* 이름이 이미 쓰이고 있어(영화제 모듈이 쓰는 사람 id 검색) 다른 이름을 씁니다.
     같은 이름으로 두면 뒤에 정의된 쪽이 앞의 것을 덮어써 영화제 기능이 망가집니다. */
  APP.searchPeople = function (q) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20 || !q) return Promise.resolve([]);
    return retry(function () {
      return tmdb("/search/person", auth(key),
        "&query=" + encodeURIComponent(q) + "&include_adult=false");
    }, 2).then(function (r) {
      return (r.results || []).slice(0, 4).map(function (p) { return p.id; });
    }).catch(function () { return []; });
  };

  /* 한 편만 서재에서 뺍니다. 별점·코멘트는 남겨둡니다. */
  APP.removeFilm = function (id) {
    if (!isGuestCollageMode() && !APP.requireLogin("서재 수정")) return;
    APP.library = APP.library.filter(function (f) { return f.id !== id; });
    delete APP.media[id];
    if (isGuestCollageMode()) { saveGuestCollage(); libRefresh(); APP.notify(); return; }
    libSave(); libRefresh(); reloadAll();
  };

  /* 한 작품의 포스터 후보를 모두 가져옵니다. TMDB 는 나라별·판본별로 여러 장을 갖고 있습니다. */
  APP.posters = function (filmId, explicitTmdbId) {
    var f = APP.library.filter(function (x) { return x.id === filmId; })[0];
    var tid = Number(explicitTmdbId) || (f && f.tmdbId) || (APP.media[filmId] && APP.media[filmId].tmdbId) ||
      (APP.tmdbIdOf && APP.tmdbIdOf(filmId)) ||
      (typeof filmId === "number" ? filmId : 0) ||
      (typeof filmId === "string" && /^[tc](\d+)$/.test(filmId) ? parseInt(filmId.slice(1), 10) : 0) ||
      (typeof filmId === "string" && /^\d+$/.test(filmId) ? parseInt(filmId, 10) : 0);
    if (!tid) return Promise.reject(new Error("TMDB ID가 없습니다"));
    if (location.protocol === "http:" || location.protocol === "https:") {
      return fetch("/api/tmdb/posters/" + tid, { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.ok && Array.isArray(d.posters) && d.posters.length) return d.posters;
          var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
          if (key.length < 20) return [];
          return retry(function () { return tmdb("/movie/" + tid + "/images", auth(key), "&include_image_language=ko,en,null"); }, 2)
            .then(function (d2) {
              return (d2.posters || []).filter(function (p) { return p && p.file_path; }).slice(0, 24).map(function (p) {
                return { thumb: IMG + "w185" + p.file_path, full: IMG + "w500" + p.file_path, lang: p.iso_639_1 || "무텍스트" };
              });
            });
        });
    }
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 연결이 필요합니다"));
    return retry(function () {
      return tmdb("/movie/" + tid + "/images", auth(key), "&include_image_language=ko,en,null");
    }, 2).then(function (d) {
      return (d.posters || []).filter(function (p) { return p && p.file_path; }).slice(0, 24).map(function (p) {
        return { thumb: IMG + "w185" + p.file_path, full: IMG + "w500" + p.file_path, lang: p.iso_639_1 || "무텍스트" };
      });
    });
  };

  /* 고른 표지를 그 작품에 물려 둡니다. */
  APP.setPoster = function (filmId, url) {
    if (!isGuestCollageMode() && !APP.requireLogin("포스터 변경")) return;
    if (!APP.media[filmId]) APP.media[filmId] = { id: filmId };
    APP.media[filmId].poster = url;
    var fObj = (APP.library || []).filter(function (x) { return x.id === filmId; })[0];
    if (fObj) fObj.poster = url;
    var tid = APP.tmdbIdOf(filmId);
    if (tid && url) saveLibPoster(tid, url);
    if (isGuestCollageMode()) saveGuestCollage();
    else { saveMediaDebounced(true); libSave(); }
    APP.notify();
    try { renderMobileHome(); } catch (e) {}
  };

  /* TMDB 에 올라온 다른 이용자의 리뷰. 영어권 글이 대부분이고 한국 영화는 거의 없습니다.
     짧은 한 줄 평은 빼고 어느 정도 길이가 되는 것만 돌려줍니다. */
  /* 우리 사이트 사용자들이 남긴 코멘트. 로그인 없이도 읽힙니다. */
  APP.comments = function (tmdbId) {
    if (!tmdbId) return Promise.resolve([]);
    return fetch("/api/comments?tmdb_id=" + tmdbId, { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; });
  };

  APP.watchProviders = function (tmdbId, title) {
    if (!tmdbId) return Promise.resolve(null);
    if (WATCH_PROV_CACHE[tmdbId]) return Promise.resolve(WATCH_PROV_CACHE[tmdbId]);
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.resolve(null);
    return retry(function () {
      return tmdb("/movie/" + tmdbId + "/watch/providers", auth(key), "");
    }, 2).then(function (wp) {
      var o = extractKrOtt(wp, title || "");
      WATCH_PROV_CACHE[tmdbId] = o;
      return o;
    }).catch(function () { return null; });
  };

  APP.reviews = function (tmdbId, minLen) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!tmdbId || key.length < 20) return Promise.resolve([]);
    /* 예전에는 30자 미만을 버렸습니다. 짧은 한 줄 평도 보여 달라는 요청에
       따라 기본값을 0 으로 두어 전부 돌려줍니다. */
    var lo = minLen || 0;
    return retry(function () {
      return tmdb("/movie/" + tmdbId + "/reviews", auth(key), "");
    }, 2).then(function (d) {
      return (d.results || []).map(function (r) {
        return {
          who: (r.author_details && r.author_details.username) || r.author || "익명",
          score: (r.author_details && r.author_details.rating) || null,
          at: String(r.created_at || "").slice(0, 10),
          text: String(r.content || "").replace(/\s+/g, " ").trim()
        };
      }).filter(function (r) { return r.text.length >= lo; })
        .sort(function (a, b) { return b.text.length - a.text.length; })
        .slice(0, 5);
    });
  };

  /* 평가 많은 순으로 영화를 가져옵니다. 처음 온 사람이 별점부터 매기게 하려는 것입니다. */
  var NON_FEATURE_TITLE_RE = /(제작\s*이야기|제작기|메이킹|비하인드|코멘터리|스페셜\s*에디션|특집|리캡|팬미팅|월드\s*투어|라이브\s*투어|콘서트|스탠드업|making\s+of|making\s+season|making-of|behind\s+the\s+scenes|featurette|special\s+look|world\s+tour|in\s+concert|live\s+(at|in|from)\s+|eras\s+tour|stand-up|unplugged)/i;

  function isNonFeatureSpecial(m, o) {
    if (!m) return true;
    var gStr = String((o && o.genre) || "");
    var wantsDoc = !!(o && o.allowDocu) || /(^|[,|])99($|[,|])/.test(gStr);
    var wantsMusic = /(^|[,|])10402($|[,|])/.test(gStr);
    var gids = Array.isArray(m.genre_ids) ? m.genre_ids : [];
    if (gids.indexOf(10770) >= 0) return true;
    if (!wantsDoc && gids.indexOf(99) >= 0) return true;
    var tAll = String(m.title || "") + " " + String(m.original_title || "");
    if (!wantsDoc && NON_FEATURE_TITLE_RE.test(tAll)) return true;
    if (wantsDoc && /(제작\s*이야기|제작기|메이킹|비하인드|making\s+of|making\s+season|behind\s+the\s+scenes|featurette|world\s+tour|in\s+concert|콘서트)/i.test(tAll)) {
      return true;
    }
    if (!wantsMusic && /(:|\s)(concert|tour|콘서트|투어)\b/i.test(tAll)) return true;
    return false;
  }

  APP.popular = function (page, opts) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var o = opts || {};
    var pg = Number(page) || 1;
    // 평가 탭 첫 진입 0ms 가속: 부트 번들에서 이미 받은 홈 4대 목록과 조건이 맞으면 즉시 반환!
    if (pg === 1 && !o.genre && !o.from && !o.to && !o.maxRuntime && !o.originCountry && !o.nonEn && !o.maxVotes) {
      var sBy = o.sort || "vote_count.desc";
      if (!o.lang && sBy === "vote_count.desc" && mMostRatedCache && mMostRatedCache.length >= 16) {
        return Promise.resolve(mMostRatedCache.slice());
      }
      if (!o.lang && sBy === "popularity.desc" && mTrendingCache && mTrendingCache.length >= 16) {
        return Promise.resolve(mTrendingCache.slice());
      }
      if (o.lang === "ko" && sBy === "vote_count.desc" && mKoCache && mKoCache.length >= 14) {
        return Promise.resolve(mKoCache.slice());
      }
      if (!o.lang && sBy === "vote_average.desc" && mTopRatedCache && mTopRatedCache.length >= 14) {
        return Promise.resolve(mTopRatedCache.slice());
      }
    }
    var gStr = String(o.genre || "");
    var wantsDoc = !!o.allowDocu || /(^|[,|])99($|[,|])/.test(gStr);
    var wgList = String(o.withoutGenres || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    if (wgList.indexOf("10770") < 0) wgList.push("10770");
    if (!wantsDoc && wgList.indexOf("99") < 0) wgList.push("99");

    var minRt = o.minRuntime || ((!o.allowShort && !o.maxRuntime && (o.sort === "vote_average.desc" || o.minAvg)) ? 70 : 0);

    var q = "&sort_by=" + (o.sort || "vote_count.desc") +
            "&page=" + (page || 1) +
            "&include_adult=false&vote_count.gte=" + (o.minVotes || 300);
    if (o.maxVotes) q += "&vote_count.lte=" + o.maxVotes;
    if (o.lang) q += "&with_original_language=" + o.lang;
    if (o.originCountry) q += "&with_origin_country=" + o.originCountry;
    else if (o.nonEn) q += "&with_origin_country=FR|JP|KR|IT|ES|DE|TW|HK|SE|DK|IR|PL|BE|NO|MX|BR|CN";
    /* 연대별로 골고루 뽑을 때 씁니다. */
    if (o.from) q += "&primary_release_date.gte=" + o.from;
    if (o.to)   q += "&primary_release_date.lte=" + o.to;
    /* 장르 · 상영시간 조건으로 테마별 탐험 섹션을 만듭니다. */
    if (o.genre) q += "&with_genres=" + o.genre;
    if (wgList.length) q += "&without_genres=" + wgList.join(",");
    if (o.maxRuntime) q += "&with_runtime.lte=" + o.maxRuntime;
    if (minRt) q += "&with_runtime.gte=" + minRt;
    if (o.minAvg) q += "&vote_average.gte=" + o.minAvg;
    return retry(function () {
      return tmdb("/discover/movie", auth(key), q);
    }, 2).then(function (r) {
      return (r.results || []).filter(function (m) { if (isNonFeatureSpecial(m, o)) return false; if (o.nonEn && m.original_language === "en") return false; return true; });
    });
  };

  /* 현재 한국 극장 상영작·개봉 예정작(약 80편)을 병렬 4요청으로 한 번에 받아 캐시합니다.
     극장 시간표 포스터를 한 편씩 찾지 않고 0.3초 만에 대부분 채우는 데 씁니다. */
  var NOW_PLAYING_PROM = null;
  APP.nowPlaying = function () {
    if (NOW_PLAYING_PROM) return NOW_PLAYING_PROM;
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.resolve([]);
    var a = auth(key);
    var calls = [
      tmdb("/movie/now_playing", a, "&region=KR&page=1").catch(function () { return {}; }),
      tmdb("/movie/now_playing", a, "&region=KR&page=2").catch(function () { return {}; }),
      tmdb("/movie/now_playing", a, "&region=KR&page=3").catch(function () { return {}; }),
      tmdb("/movie/upcoming",    a, "&region=KR&page=1").catch(function () { return {}; })
    ];
    NOW_PLAYING_PROM = Promise.all(calls).then(function (arr) {
      var out = [], seen = {};
      arr.forEach(function (r) {
        (r && r.results || []).forEach(function (m) {
          if (m && m.id && !seen[m.id]) { seen[m.id] = 1; out.push(m); }
        });
      });
      if (!out.length) NOW_PLAYING_PROM = null;
      return out;
    }).catch(function () {
      NOW_PLAYING_PROM = null;
      return [];
    });
    return NOW_PLAYING_PROM;
  };

  /* iframe(srcdoc) 안에서는 모바일 브라우저가 geolocation 을 막는 경우가 많으므로
     실제 HTTPS 출처를 가진 최상위 부모 창에서 위치를 요청합니다. */
  APP.getLocation = function () {
    return new Promise(function (resolve, reject) {
      if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
        reject(new Error("HTTPS 보안 주소에서만 현재 위치를 읽을 수 있습니다."));
        return;
      }
      if (!navigator.geolocation) {
        reject(new Error("이 브라우저에서는 위치 기능을 지원하지 않습니다."));
        return;
      }
      function ask(highAcc, timeoutMs, retryOnFail) {
        navigator.geolocation.getCurrentPosition(
          function (pos) {
            resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy || 0 });
          },
          function (err) {
            if (err && err.code === 1) {
              reject(new Error("위치 권한이 거부되었습니다. 주소창 자물쇠/설정에서 위치 허용을 켜 주세요."));
              return;
            }
            if (retryOnFail) {
              ask(true, 15000, false);
              return;
            }
            var msg = (err && err.code === 3)
              ? "위치 확인 시간이 초과되었습니다. GPS(위치 서비스)가 켜져 있는지 확인해 주세요."
              : "현재 위치를 가져오지 못했습니다. 기기 위치 서비스(GPS)를 켜고 다시 시도해 주세요.";
            reject(new Error(msg));
          },
          { enableHighAccuracy: highAcc, timeout: timeoutMs, maximumAge: highAcc ? 60000 : 300000 }
        );
      }
      ask(false, 8000, true);
    });
  };

  /* 감독 이름만 가볍게 가져옵니다. 상세 전체를 받으면 목록이 느려집니다. */
  APP.director = function (tmdbId) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!tmdbId || key.length < 20) return Promise.resolve("");
    return retry(function () {
      return tmdb("/movie/" + tmdbId + "/credits", auth(key), "");
    }, 2).then(function (c) {
      var d = (c.crew || []).filter(function (x) { return x.job === "Director"; });
      return d.slice(0, 2).map(function (x) { return x.name; }).join(", ");
    }).catch(function () { return ""; });
  };

  /* 한국 개봉일 기준으로 그 달에 개봉한 작품을 가져옵니다.
     KOBIS 는 연도 단위라 월별 조회가 안 되는데, TMDB 는 지역별 개봉일을 갖고 있어
     region=KR 로 물으면 달 단위로 뽑을 수 있고 포스터도 함께 옵니다. */
  APP.releasedIn = function (from, to, page) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) return Promise.reject(new Error("TMDB 키가 없습니다"));
    var q = "&region=KR&with_release_type=2|3" +
            "&release_date.gte=" + from + "&release_date.lte=" + to +
            "&sort_by=release_date.asc&include_adult=false&page=" + (page || 1);
    /* primary_release_date 는 <원> 개봉일이라 화면에 보이는 한국 개봉일과 다릅니다.
       region=KR 과 짝이 되는 release_date 로 정렬해야 순서가 맞습니다. */
    return retry(function () {
      return tmdb("/discover/movie", auth(key), q);
    }, 2).then(function (r) {
      return { total: r.total_results || 0, pages: r.total_pages || 1, list: r.results || [] };
    });
  };

  /* 퀴즈용 — 서버 병렬 스틸 파이프라인(IMDb still_frame · Film-Grab 우선) + 클라이언트 시각 중복/키아트 차단 */
  function analyzeStillUrl(imgUrl, strictArt) {
    return new Promise(function (resolve) {
      var done = false;
      function finish(res) { if (!done) { done = true; resolve(res); } }
      var timer = setTimeout(function () { finish(null); }, 2800);
      var img = new Image();
      if (/^https?:\/\//i.test(imgUrl) && imgUrl.indexOf(location.origin) !== 0) {
        img.crossOrigin = "anonymous";
      }
      img.decoding = "async";
      img.onload = function () {
        clearTimeout(timer);
        try {
          var nw = img.naturalWidth || 0, nh = img.naturalHeight || 0;
          if (nw > 0 && nh > 0 && (nw / nh) < 1.38) {
            finish({ reject: true });
            return;
          }
          var W = 32, H = 18;
          var cv = document.createElement("canvas");
          cv.width = W; cv.height = H;
          var ctx = cv.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, W, H);
          var px = ctx.getImageData(0, 0, W, H).data;

          var cw = 9, ch = 8;
          var cv2 = document.createElement("canvas");
          cv2.width = cw; cv2.height = ch;
          var ctx2 = cv2.getContext("2d", { willReadFrequently: true });
          ctx2.drawImage(img, 0, 0, cw, ch);
          var gpx = ctx2.getImageData(0, 0, cw, ch).data;
          var lum = [];
          for (var i = 0; i < cw * ch; i++) {
            var o = i * 4;
            lum.push(0.299 * gpx[o] + 0.587 * gpx[o + 1] + 0.114 * gpx[o + 2]);
          }
          var hash = [], hashFlip = [];
          for (var y = 0; y < ch; y++) {
            for (var x = 0; x < cw - 1; x++) {
              hash.push(lum[y * cw + x] > lum[y * cw + x + 1] ? 1 : 0);
              var fx = (cw - 1) - x;
              hashFlip.push(lum[y * cw + fx] > lum[y * cw + fx - 1] ? 1 : 0);
            }
          }

          var rgb = [];
          for (var ry = 0; ry < 5; ry++) {
            for (var rx = 0; rx < 8; rx++) {
              var sx = Math.min(W - 1, Math.floor((rx + 0.5) * W / 8));
              var sy = Math.min(H - 1, Math.floor((ry + 0.5) * H / 5));
              var po = (sy * W + sx) * 4;
              rgb.push(px[po] / 255, px[po + 1] / 255, px[po + 2] / 255);
            }
          }

          var tot = W * H, darkCnt = 0, brightCnt = 0, neonCnt = 0, vividCnt = 0;
          var lArr = [], rArr = [], cArr = [];
          for (var py = 0; py < H; py++) {
            for (var pxI = 0; pxI < W; pxI++) {
              var idxP = (py * W + pxI) * 4;
              var r = px[idxP], g = px[idxP + 1], b = px[idxP + 2];
              var yv = 0.299 * r + 0.587 * g + 0.114 * b;
              if (yv < 12) darkCnt++;
              if (yv > 244) brightCnt++;
              if (strictArt) {
                var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
                var sat = mx > 0 ? (mx - mn) / mx : 0;
                var val = mx / 255;
                if (sat > 0.68 && val > 0.26) neonCnt++;
                if (sat > 0.54 && val > 0.30) vividCnt++;
              }
              if (pxI <= 4) lArr.push(yv);
              else if (pxI >= W - 5) rArr.push(yv);
              else if (pxI >= 9 && pxI <= 22) cArr.push(yv);
            }
          }
          function stdOf(arr) {
            if (!arr.length) return 0;
            var m = 0;
            for (var k = 0; k < arr.length; k++) m += arr[k];
            m /= arr.length;
            var v = 0;
            for (var k2 = 0; k2 < arr.length; k2++) { var df = arr[k2] - m; v += df * df; }
            return Math.sqrt(v / arr.length);
          }
          var lStd = stdOf(lArr), rStd = stdOf(rArr), cStd = stdOf(cArr);
          var isPillarbox = (lStd < 8 && rStd < 8 && cStd > 26);
          var isTitleCard = (darkCnt / tot > 0.84) || (brightCnt / tot > 0.78) || (cStd < 8);
          var artScore = strictArt
            ? ((neonCnt / tot > 0.24 ? 4 : 0) + (vividCnt / tot > 0.44 ? 2 : 0))
            : 0;
          var rejectArt = strictArt && (neonCnt / tot > 0.28 || vividCnt / tot > 0.52);

          finish({
            hash: hash,
            hashFlip: hashFlip,
            rgb: rgb,
            artScore: artScore,
            reject: isPillarbox || isTitleCard || rejectArt
          });
        } catch (e) { finish(null); }
      };
      img.onerror = function () { clearTimeout(timer); finish(null); };
      img.src = imgUrl;
    });
  }

  function hammingBits(a, b) {
    if (!a || !b || a.length !== b.length) return 64;
    var d = 0;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
    return d;
  }

  function meanRgbDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 1;
    var s = 0;
    for (var i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  }

  function filterDistinctStills(rawUrls, source, need) {
    if (!rawUrls || rawUrls.length < need) return Promise.resolve([]);
    var isVerifiedStill = (source === "imdb" || source === "filmgrab");
    var sample = rawUrls.slice(0, isVerifiedStill ? 8 : 10);
    return Promise.all(sample.map(function (u) {
      return analyzeStillUrl(u, !isVerifiedStill).then(function (info) { return { u: u, info: info }; });
    })).then(function (items) {
      var valid = items.filter(function (it) { return it.info && !it.info.reject; });
      if (!isVerifiedStill) {
        valid.sort(function (a, b) { return a.info.artScore - b.info.artScore; });
      }
      function pickDistinct(list, minHam, minFlip, minRgb) {
        var chosen = [];
        for (var j = 0; j < list.length && chosen.length < need; j++) {
          var cur = list[j];
          var dup = false;
          for (var k = 0; k < chosen.length; k++) {
            var prev = chosen[k];
            if (hammingBits(cur.info.hash, prev.info.hash) < minHam ||
                hammingBits(cur.info.hash, prev.info.hashFlip) < minFlip ||
                meanRgbDiff(cur.info.rgb, prev.info.rgb) < minRgb) {
              dup = true;
              break;
            }
          }
          if (!dup) chosen.push(cur);
        }
        return chosen;
      }

      var picked = pickDistinct(valid, 12, 10, 0.08);
      if (picked.length < need) picked = pickDistinct(valid, 8, 7, 0.05);
      // 깨진 URL(info === null)은 절대 재투입하지 않고, 실제 로드 성공한 valid 중에서만 보충합니다!
      if (picked.length < need && valid.length >= need) {
        var out = picked.map(function (it) { return it.u; });
        for (var m = 0; m < valid.length && out.length < need; m++) {
          if (out.indexOf(valid[m].u) === -1) out.push(valid[m].u);
        }
        return out.slice(0, need);
      }
      if (picked.length < need) return [];
      return picked.slice(0, need).map(function (it) { return it.u; });
    });
  }

  /* ── 스틸컷 중복 제거 2단계: dHash(구조) + 좌우반전 해시 + RGB 색감 유사도 기반 시각 중복 실시간 필터링 ── */
  var _dedupedStillsCache = {};
  function dedupeDetailStills(urls, maxOut, cacheKey) {
    if (cacheKey && _dedupedStillsCache[cacheKey]) {
      return Promise.resolve(_dedupedStillsCache[cacheKey]);
    }
    var unique = [], seenU = {};
    (urls || []).forEach(function (u) {
      if (u && !seenU[u]) { seenU[u] = 1; unique.push(u); }
    });
    var cap = maxOut || 12;
    if (unique.length <= 1) return Promise.resolve(unique);
    var sample = unique.slice(0, 20);
    return Promise.all(sample.map(function (u) {
      // w300 초경량 썸네일로 해시 비교 (트래픽 85% 절감 · 표시할 때는 원본 w780 유지!)
      var probe = u.indexOf("/t/p/w780/") >= 0 ? u.replace("/t/p/w780/", "/t/p/w300/") : u;
      return analyzeStillUrl(probe, false).then(function (info) { return { u: u, info: info }; });
    })).then(function (items) {
      var chosen = [];
      for (var i = 0; i < items.length && chosen.length < cap; i++) {
        var cur = items[i];
        // CORS 실패 등으로 info가 null이면 정상 이미지를 실수로 숨기지 않도록 그대로 통과
        if (!cur.info || !cur.info.hash) {
          chosen.push(cur);
          continue;
        }
        var isDup = false;
        for (var j = 0; j < chosen.length; j++) {
          var prev = chosen[j];
          if (!prev.info || !prev.info.hash) continue;
          if (hammingBits(cur.info.hash, prev.info.hash) < 12 ||
              hammingBits(cur.info.hash, prev.info.hashFlip) < 10 ||
              meanRgbDiff(cur.info.rgb, prev.info.rgb) < 0.085) {
            isDup = true;
            break;
          }
        }
        if (!isDup) chosen.push(cur);
      }
      var res = chosen.map(function (x) { return x.u; });
      if (!res.length) res = unique.slice(0, cap);
      if (cacheKey) _dedupedStillsCache[cacheKey] = res;
      return res;
    }).catch(function () { return unique.slice(0, cap); });
  }

  /* 영화 퀴즈 문제은행 원샷 무작위 조회 (/api/watch/quiz-ready) — 컬렉션 진입 시 1회용 선예열 캐시 연동 */
  var _quizRandPre = null;
  var _quizBatchQueue = [];
  var _tastingPre = null;
  APP.fetchQuizBatch = function (count, playedMap, pool) {
    if (!(location.protocol === "http:" || location.protocol === "https:")) return Promise.resolve([]);
    var pMode = (pool === "bank") ? "bank" : "all";
    var qs = ["mode=random", "pool=" + pMode, "count=" + Math.max(1, Math.min(5, Number(count) || 3))];
    if (playedMap) {
      var keys = Array.isArray(playedMap) ? playedMap : Object.keys(playedMap);
      var ex = keys.filter(Boolean).slice(-140).join(",");
      if (ex) qs.push("exclude=" + encodeURIComponent(ex));
    }
    return fetch("/api/watch/quiz-ready?" + qs.join("&"), { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var arr = (d && Array.isArray(d.batch) && d.batch.length) ? d.batch : (d && d.picked ? [d.picked] : []);
        var bsz = (d && d.bankSize) || 641;
        return arr.filter(function (pk) { return pk && pk.tmdb_id && Array.isArray(pk.stills) && pk.stills.length >= 5; }).map(function (pk) {
          return { tmdbId: pk.tmdb_id, ko: pk.ko || "", en: pk.en || "", year: pk.year || "", source: pk.source || "", bankSize: bsz, stills: pk.stills.slice(0, 5), backups: pk.stills.slice(5, 12) };
        });
      }).catch(function () { return []; });
  };
  APP.prewarmQuizRandom = function () {
    if (_quizRandPre || _quizBatchQueue.length >= 2 || !(location.protocol === "http:" || location.protocol === "https:")) return;
    var playedMap = {};
    try {
      var raw = JSON.parse(localStorage.getItem("quiz_played_v3") || "[]");
      if (Array.isArray(raw)) raw.slice(-140).forEach(function (id) { if (id) playedMap[id] = 1; });
      var tRaw = JSON.parse(localStorage.getItem("tasting_seen_v1") || "[]");
      if (Array.isArray(tRaw)) tRaw.slice(-120).forEach(function (id) { if (id) playedMap[id] = 1; });
    } catch (e) {}
    _quizRandPre = APP.fetchQuizBatch(3, playedMap, "all").then(function (list) {
      if (list && list.length) {
        list.forEach(function (item) {
          if (item.stills && item.stills[0]) { var im = new Image(); im.referrerPolicy = "no-referrer"; im.src = item.stills[0]; }
        });
        _quizBatchQueue = _quizBatchQueue.concat(list.slice(1)).slice(0, 5);
        return list[0];
      }
      _quizRandPre = null;
      return null;
    }).catch(function () { _quizRandPre = null; return null; });
  };
  APP.fetchTastingBatch = function (count, excludeIds, pool) {
    if (!(location.protocol === "http:" || location.protocol === "https:")) return Promise.resolve([]);
    var poolMode = (pool === "arthouse") ? "arthouse" : "all";
    if (_tastingPre && poolMode === "all") {
      var hitT = _tastingPre; _tastingPre = null;
      var exMap = {};
      if (Array.isArray(excludeIds)) excludeIds.forEach(function (id) { if (id) exMap[Number(id)] = 1; });
      return hitT.then(function (items) {
        var usable = (items || []).filter(function (it) { return it && it.tmdb_id && !exMap[Number(it.tmdb_id)]; });
        if (usable.length >= 2) return usable;
        return APP.fetchTastingBatch(count, excludeIds, poolMode);
      });
    }
    var exArr = Array.isArray(excludeIds) ? excludeIds.slice(0, 2500) : [];
    return fetch("/api/watch/tasting-batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ count: Math.max(1, Math.min(12, Number(count) || 8)), exclude: exArr, pool: poolMode })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      return (d && d.ok && Array.isArray(d.items)) ? d.items : [];
    }).catch(function () { return []; });
  };
  var _bedtimeCache = {};
  var _bedtimeInflight = {};
  APP.fetchBedtimeRecommend = function (payload) {
    if (!(location.protocol === "http:" || location.protocol === "https:")) return Promise.resolve([]);
    var p = payload || {};
    var bMax = Math.ceil((Number(p.max_runtime) || 120) / 5) * 5;
    var bMin = Math.floor((Number(p.min_runtime) || 80) / 5) * 5;
    var ck = bMin + "|" + bMax + "|" + String(p.genre || "") + "|" + (p.ott_only ? 1 : 0);
    var nowMs = Date.now();
    if (_bedtimeCache[ck] && _bedtimeCache[ck].exp > nowMs) return Promise.resolve(_bedtimeCache[ck].items.slice());
    if (_bedtimeInflight[ck]) return _bedtimeInflight[ck];
    var ac = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var tm = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, 7500) : 0;
    var pr = fetch("/api/bedtime/recommend", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify(p),
      signal: ac ? ac.signal : undefined
    }).then(function (r) { if (tm) clearTimeout(tm); return r.ok ? r.json() : null; }).then(function (d) {
      delete _bedtimeInflight[ck];
      var items = (d && d.ok && Array.isArray(d.items)) ? d.items : [];
      if (items.length) _bedtimeCache[ck] = { exp: Date.now() + 300000, items: items };
      return items;
    }).catch(function () { if (tm) clearTimeout(tm); delete _bedtimeInflight[ck]; return []; });
    _bedtimeInflight[ck] = pr;
    return pr;
  };
  APP.prewarmBedtime = function () {
    if (!(location.protocol === "http:" || location.protocol === "https:")) return;
    APP.fetchBedtimeRecommend({ max_runtime: 127, min_runtime: 84, genre: "", ott_only: false }).catch(function () {});
  };
  APP.enrichBedtimeLibrary = function (ids) {
    if (!(location.protocol === "http:" || location.protocol === "https:") || !ids || !ids.length) return Promise.resolve({});
    return fetch("/api/bedtime/enrich-library", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ ids: ids })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      return (d && d.ok && d.items) ? d.items : {};
    }).catch(function () { return {}; });
  };
  APP.prewarmTastingBatch = function () {
    if (_tastingPre || !(location.protocol === "http:" || location.protocol === "https:")) return;
    var ex = [];
    try {
      (APP.library || []).forEach(function (f) {
        if (!f) return;
        var sc = (typeof APP.score === "function") ? Number(APP.score(f.id) || 0) : 0;
        if (sc > 0) { var t = Number(f.tmdbId || APP.tmdbIdOf(f.id) || 0); if (t > 0) ex.push(t); }
      });
      var seen = JSON.parse(localStorage.getItem("tasting_seen_v1") || "[]");
      if (Array.isArray(seen)) seen.slice(-200).forEach(function (id) { if (Number(id) > 0) ex.push(Number(id)); });
      var qSeen = JSON.parse(localStorage.getItem("quiz_played_v3") || "[]");
      if (Array.isArray(qSeen)) qSeen.slice(-180).forEach(function (id) { if (Number(id) > 0) ex.push(Number(id)); });
    } catch (e) {}
    _tastingPre = fetch("/api/watch/tasting-batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ count: 8, exclude: ex, pool: "all" })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var items = (d && d.ok && Array.isArray(d.items)) ? d.items : [];
      items.slice(0, 2).forEach(function (it) {
        (it.stills || []).slice(0, 2).forEach(function (u) { var im = new Image(); im.referrerPolicy = "no-referrer"; im.src = u; });
      });
      if (!items.length) _tastingPre = null;
      return items;
    }).catch(function () { _tastingPre = null; return []; });
  };
  APP.fetchQuizReady = function (mode, dayStr, playedMap, skipPre, pool) {
    if (!(location.protocol === "http:" || location.protocol === "https:")) {
      return Promise.resolve(null);
    }
    var m = (mode === "today") ? "today" : "random";
    var pMode = (pool === "bank") ? "bank" : "all";
    if (m === "random" && !skipPre && pMode === "all") {
      while (_quizBatchQueue.length) {
        var qHit = _quizBatchQueue.shift();
        var exArr0 = Array.isArray(playedMap) ? playedMap : null;
        var used0 = exArr0 ? (exArr0.indexOf(qHit.tmdbId) >= 0) : !!(playedMap && playedMap[qHit.tmdbId]);
        if (qHit && !used0) return Promise.resolve(qHit);
      }
      if (_quizRandPre) {
        var hitPre = _quizRandPre;
        _quizRandPre = null;
        return hitPre.then(function (res) {
          var exArr1 = Array.isArray(playedMap) ? playedMap : null;
          var used1 = exArr1 ? (res && exArr1.indexOf(res.tmdbId) >= 0) : !!(res && playedMap && playedMap[res.tmdbId]);
          if (res && !used1) return res;
          return APP.fetchQuizReady("random", "", playedMap, true);
        });
      }
    }
    var qs = ["mode=" + m, "pool=" + pMode];
    if (m === "today" && dayStr) qs.push("day=" + encodeURIComponent(dayStr));
    if (m === "random" && playedMap) {
      var keys = Array.isArray(playedMap) ? playedMap : Object.keys(playedMap);
      var ex = keys.filter(Boolean).slice(-120).join(",");
      if (ex) qs.push("exclude=" + encodeURIComponent(ex));
    }
    var ac = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var to = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, 6500) : null;
    return fetch("/api/watch/quiz-ready?" + qs.join("&"), { signal: ac ? ac.signal : undefined })
      .then(function (r) { if (to) clearTimeout(to); return r.ok ? r.json() : null; })
      .then(function (d) {
        var pk = d && d.picked;
        if (!pk || !pk.tmdb_id || !Array.isArray(pk.stills) || pk.stills.length < 5) return null;
        return {
          tmdbId: pk.tmdb_id,
          ko: pk.ko || "",
          en: pk.en || "",
          year: pk.year || "",
          source: pk.source || "",
          bankSize: (d && d.bankSize) || 641,
          stills: pk.stills.slice(0, 5),
          backups: pk.stills.slice(5)
        };
      })
      .catch(function () {
        if (to) clearTimeout(to);
        return null;
      });
  };

  /* 후보 영화 배치를 서버에서 병렬 조회 + 서버 선검증·RAM 캐시 완료 스틸을 즉시 반환 */
  APP.pickQuizStills = function (candidates, n, playedMap) {
    var need = n || 5;
    var list = (candidates || []).slice(0, 6).map(function (c) {
      return { id: c.id, backdrop: c.backdrop_path || "" };
    });
    if (!list.length) return Promise.resolve(null);
    var ac = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var to = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, 8000) : null;
    return fetch("/api/watch/quiz-pick", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ candidates: list, played: playedMap ? Object.keys(playedMap).map(Number).filter(Boolean) : [] }),
      signal: ac ? ac.signal : undefined
    }).then(function (r) {
      if (to) clearTimeout(to);
      return r.ok ? r.json() : null;
    }).then(function (d) {
      var p = d && d.picked;
      if (!p || !p.tmdb_id || !Array.isArray(p.stills) || p.stills.length < need) return null;
      if (p.verified && (p.source === "imdb" || p.source === "filmgrab")) {
        return {
          tmdbId: p.tmdb_id,
          source: p.source,
          stills: p.stills.slice(0, need),
          backups: p.stills.slice(need)
        };
      }
      return filterDistinctStills(p.stills, p.source || "", need).then(function (st) {
        if (!st || st.length < need) return null;
        return { tmdbId: p.tmdb_id, source: p.source || "", stills: st, backups: [] };
      });
    }).catch(function () {
      if (to) clearTimeout(to);
      return null;
    });
  };

  APP.stills = function (tmdbId, n, opts) {
    var need = n || 5;
    var isQuiz = !!(opts && opts.quiz);
    if (isQuiz) {
      if (!tmdbId) return Promise.resolve([]);
      var excl = (opts && opts.excludeBackdrop) || "";
      return fetch("/api/watch/quiz-stills/" + encodeURIComponent(tmdbId) + (excl ? "?exclude=" + encodeURIComponent(excl) : ""))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d || !Array.isArray(d.stills) || d.stills.length < need) return [];
          return filterDistinctStills(d.stills, d.source || "", need);
        })
        .catch(function () { return []; });
    }

    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!tmdbId || key.length < 20) return Promise.resolve([]);
    return retry(function () {
      return tmdb("/movie/" + tmdbId + "/images", auth(key), "&include_image_language=null");
    }, 2).then(function (d) {
      var seen = {};
      var allClean = (d.backdrops || []).filter(function (b) {
        if (!b || !b.file_path || seen[b.file_path]) return false;
        seen[b.file_path] = 1;
        return true;
      });
      return allClean.slice(0, need).map(function (b) { return IMG + "w780" + b.file_path; });
    }).catch(function () { return []; });
  };

  /* 마이페이지에서 작품을 누르면 기록 화면을 그 작품으로 엽니다. */
  (function () {
    var b = document.getElementById("openMy");
    if (b) b.addEventListener("click", function () { show("mypage"); });
  })();

  /* id 는 서재의 내부 id 이거나 TMDB 번호일 수 있습니다.
     평가 화면은 TMDB 번호만 알고 있어서, 양쪽을 다 받습니다. */
  APP.openRecord = function (id) {
    if (typeof window.__openMovieDetail === "function") {
      window.__openMovieDetail(id);
      return;
    }
    APP.pendingRecord = id;
    try { show("record"); } catch (e) {}
    APP.notify();
  };


  /* ══ 개인 별점 기반 취향 프로필 & 예상 별점 계산 엔진 (전 화면 공용) ══ */
  var TMDB_GENRE_MAP = {
    28: "액션", 12: "모험", 16: "애니메이션", 35: "코미디", 80: "범죄",
    99: "다큐멘터리", 18: "드라마", 10751: "가족", 14: "판타지", 36: "역사",
    27: "공포", 10402: "음악", 9648: "미스터리", 10749: "로맨스", 878: "SF",
    10770: "TV영화", 53: "스릴러", 10752: "전쟁", 37: "서부"
  };

  APP.cfPreds = {};
  APP.cfPeers = 0;
  var _cfFetching = false;
  APP.loadCfPredictions = function (force) {
    if (!(APP.me && APP.me.logged_in)) { APP.cfPreds = {}; APP.cfPeers = 0; return Promise.resolve(); }
    if (_cfFetching && !force) return Promise.resolve();
    _cfFetching = true;
    return fetch("/api/cf-predictions" + (force ? "?refresh=1" : ""), { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.ok && d.preds && typeof d.preds === "object") {
          APP.cfPreds = d.preds;
          APP.cfPeers = Number(d.peers) || 0;
          try { if (typeof renderMobileHome === "function") renderMobileHome(); } catch (e) {}
        }
      })
      .catch(function () {})
      .then(function () { _cfFetching = false; });
  };

  APP.tasteProfile = function () {
    if (!(APP.me && APP.me.logged_in)) {
      return { n: 0, overall: 0, std: 0.75, pubMean: 0, pubN: 0, bias: 0, biasN: 0, gen: {}, dec: {}, dir: {}, lang: {} };
    }
    var lib = APP.library || [];
    var recs = APP.records || {};
    var sum = 0, n = 0;
    var pubSum = 0, pubN = 0, biasSum = 0, biasN = 0;
    var genRaw = {}, decRaw = {}, dirRaw = {}, langRaw = {}, scoresArr = [];
    var seenIds = {};

    lib.forEach(function (f) {
      if (!f || !f.id) return;
      var sc = APP.score(f.id);
      if (!(sc > 0)) return;
      seenIds[f.id] = 1;
      sum += sc; n++; scoresArr.push(sc);

      var pub = f.pub || (f.imdb ? f.imdb / 2 : 0);
      if (pub > 0) {
        pubSum += pub; pubN++;
        biasSum += (sc - pub); biasN++;
      }

      var gs = Array.isArray(f.genres)
        ? f.genres
        : (typeof f.genre === "string" && f.genre ? f.genre.split(/[·,\/]+/) : []);
      gs.forEach(function (g) {
        var nm = typeof g === "number" ? TMDB_GENRE_MAP[g] : String(g || "").trim();
        if (!nm) return;
        if (!genRaw[nm]) genRaw[nm] = { sum: 0, n: 0 };
        genRaw[nm].sum += sc; genRaw[nm].n++;
      });

      var yr = parseInt(f.year, 10) || 0;
      if (yr >= 1900) {
        var dk = Math.floor(yr / 10) * 10;
        if (!decRaw[dk]) decRaw[dk] = { sum: 0, n: 0 };
        decRaw[dk].sum += sc; decRaw[dk].n++;
      }

      var dirName = String(f.dir || "").split(",")[0].trim();
      if (dirName && dirName !== "미상") {
        if (!dirRaw[dirName]) dirRaw[dirName] = { sum: 0, n: 0 };
        dirRaw[dirName].sum += sc; dirRaw[dirName].n++;
      }

      var lg = String(f.lang || f.original_language || "").trim().toLowerCase();
      if (lg) {
        if (!langRaw[lg]) langRaw[lg] = { sum: 0, n: 0 };
        langRaw[lg].sum += sc; langRaw[lg].n++;
      }
    });

    /* 서재에 아직 동기화되지 않은 서버 기록의 별점도 전체 평균에 포함합니다. */
    Object.keys(recs).forEach(function (id) {
      if (seenIds[id]) return;
      var sc = recs[id] && recs[id].score;
      if (sc > 0) { sum += sc; n++; scoresArr.push(sc); }
    });

    var overall = n ? (sum / n) : 0;
    var pubMean = pubN ? (pubSum / pubN) : 0;
    var bias = biasN ? (biasSum / biasN) : 0;

    function finish(raw) {
      var out = {};
      Object.keys(raw).forEach(function (k) {
        var m = raw[k].sum / raw[k].n;
        out[k] = { mean: m, gap: m - overall, n: raw[k].n };
      });
      return out;
    }

    var variance = 0;
    if (scoresArr.length >= 2) {
      scoresArr.forEach(function (v) { variance += (v - overall) * (v - overall); });
      variance = variance / scoresArr.length;
    }
    var userStd = variance > 0.04 ? Math.sqrt(variance) : 0.72;

    return {
      n: n,
      overall: overall,
      std: userStd,
      pubMean: pubMean,
      pubN: pubN,
      bias: bias,
      biasN: biasN,
      gen: finish(genRaw),
      dec: finish(decRaw),
      dir: finish(dirRaw),
      lang: finish(langRaw)
    };
  };

  APP.predictScore = function (movie, prof) {
    if (!movie) return { score: 0, isMine: false, personalized: false, reasons: [] };
    var P = prof || APP.tasteProfile();

    /* 이미 내가 별점을 매긴 작품이면 실제 내 별점을 반환합니다. */
    var libHit = null;
    if (movie.id && typeof movie.id === "string" && APP.findById) {
      libHit = APP.findById(movie.id);
    }
    var tid = movie.tmdbId || (typeof movie.id === "number" ? movie.id : 0) || (libHit && APP.tmdbIdOf(libHit.id)) || 0;
    if (!libHit && tid) libHit = APP.findByTmdb(tid);
    if (libHit) {
      var mine = APP.score(libHit.id);
      if (mine > 0) return { score: mine, isMine: true, personalized: true, reasons: ["내가 매긴 별점"] };
    }
    if (tid) {
      var directMine = APP.score("t" + tid);
      if (directMine > 0) return { score: directMine, isMine: true, personalized: true, reasons: ["내가 매긴 별점"] };
    }

    /* 작품의 대중 평균(5점 환산) 추출 */
    var pub = 0;
    if (movie.pub > 0) pub = Number(movie.pub);
    else if (movie.vote_average > 0) pub = Number(movie.vote_average) / 2.0;
    else if (movie.tmdbVote > 0) pub = Number(movie.tmdbVote) / 2.0;
    else if (movie.imdb > 0) pub = Number(movie.imdb) > 5 ? Number(movie.imdb) / 2.0 : Number(movie.imdb);
    if (!pub && tid) {
      var crHit = (APP.crit && (APP.crit["t" + tid] || (libHit && APP.crit[libHit.id]))) || null;
      if (crHit && crHit.imdb > 0) pub = Number(crHit.imdb) / 2.0;
    }

    /* 아직 평가한 작품이 0편이면 개인 예상 별점을 만들 수 없으므로 대중 평균으로 표시합니다. */
    if (!P || !P.n) {
      return {
        score: pub ? Math.round(pub * 10) / 10 : 0,
        isMine: false,
        personalized: false,
        reasons: []
      };
    }

    function shr(c, k) { return c / (c + k); }

    /* 1) 내 전체 평균 · 표준편차(분산) · 대중 대비 성향(bias)으로 왓챠식 기준점 산출 */
    var base;
    if (pub > 0) {
      var pubRef = P.pubN >= 3 ? P.pubMean : 3.55;
      var spreadScale = Math.max(0.65, Math.min(1.45, (P.std || 0.75) / 0.65));
      var calibratedPub = P.overall + (pub - pubRef) * spreadScale * shr(P.biasN, 2)
                        + (pub + P.bias * shr(P.biasN, 3) - P.overall) * (1 - shr(P.biasN, 2));
      var overallW = 0.24 * shr(P.n, 5);
      base = calibratedPub * (1 - overallW) + P.overall * overallW;
    } else {
      base = P.overall;
    }

    var delta = 0;
    var reasons = [];

    /* 2) 감독 편차 반영 */
    var dirName = String(movie.dir || "").split(",")[0].trim();
    if (!dirName && Array.isArray(movie.crew)) {
      var dRow = movie.crew.filter(function (c) { return c && c[0] === "감독"; })[0];
      if (dRow && dRow[1]) dirName = String(dRow[1]).trim();
    }
    if (dirName && P.dir[dirName]) {
      var dObj = P.dir[dirName];
      var dAdj = dObj.gap * shr(dObj.n, 1.5) * 0.85;
      delta += dAdj;
      reasons.push({ w: Math.abs(dAdj) + 0.1, t: dirName + " 감독 평균 ★" + dObj.mean.toFixed(1) });
    }

    /* 3) 장르 편차 반영 (TMDB 숫자 genre_ids 및 문자열 장르 모두 지원) */
    var gList = [];
    if (Array.isArray(movie.genre_ids)) {
      movie.genre_ids.forEach(function (id) { if (TMDB_GENRE_MAP[id]) gList.push(TMDB_GENRE_MAP[id]); });
    }
    if (Array.isArray(movie.genres)) {
      movie.genres.forEach(function (g) {
        var nm = typeof g === "number" ? TMDB_GENRE_MAP[g] : (g && g.name ? g.name : String(g || "").trim());
        if (nm && gList.indexOf(nm) < 0) gList.push(nm);
      });
    } else if (typeof movie.genres === "string" && movie.genres) {
      movie.genres.split(/[·,\/]+/).forEach(function (g) {
        var nm = g.trim();
        if (nm && gList.indexOf(nm) < 0) gList.push(nm);
      });
    }
    var gSum = 0, gCnt = 0, bestG = null;
    gList.forEach(function (nm) {
      var gObj = P.gen[nm];
      if (!gObj) return;
      var adj = gObj.gap * shr(gObj.n, 2);
      gSum += adj; gCnt++;
      if (!bestG || Math.abs(adj) > Math.abs(bestG.adj)) bestG = { nm: nm, mean: gObj.mean, adj: adj };
    });
    if (gCnt > 0) {
      delta += (gSum / gCnt) * 0.78;
      if (bestG) reasons.push({ w: Math.abs(bestG.adj), t: bestG.nm + " 평균 ★" + bestG.mean.toFixed(1) });
    }

    /* 4) 개봉 연대 편차 반영 */
    var yr = parseInt(movie.year || String(movie.release_date || "").slice(0, 4), 10) || 0;
    if (yr >= 1900) {
      var dk = Math.floor(yr / 10) * 10;
      var decObj = P.dec[dk];
      if (decObj) {
        var decAdj = decObj.gap * shr(decObj.n, 2) * 0.45;
        delta += decAdj;
        reasons.push({ w: Math.abs(decAdj), t: dk + "년대 평균 ★" + decObj.mean.toFixed(1) });
      }
    }

    /* 5) 언어/국가 취향 편차 반영 */
    var mLang = String(movie.original_language || movie.lang || "").trim().toLowerCase();
    if (mLang && P.lang && P.lang[mLang] && P.lang[mLang].n >= 2) {
      var lObj = P.lang[mLang];
      var lAdj = lObj.gap * shr(lObj.n, 3) * 0.42;
      delta += lAdj;
      var langLabels = { ko: "한국 영화", en: "영미권 영화", fr: "프랑스 영화", ja: "일본 영화", it: "이탈리아 영화", zh: "중화권 영화", cn: "홍콩 영화", fa: "이란 영화", de: "독일 영화", es: "스페인어권 영화" };
      if (langLabels[mLang] && Math.abs(lAdj) >= 0.08) {
        reasons.push({ w: Math.abs(lAdj), t: langLabels[mLang] + " 평균 ★" + lObj.mean.toFixed(1) });
      }
    }

    /* 6) 높게 평가한 작품과의 유사도 보너스(있을 경우) */
    if (movie._simBoost) {
      delta += Number(movie._simBoost) * shr(P.n, 3);
    }

    /* 7) 왓챠피디아식 User-User 협업 필터링(CF) 블렌딩 — 나와 취향이 비슷한 회원들의 실제 평가 반영 */
    var cfHit = (tid && APP.cfPreds) ? APP.cfPreds[String(tid)] : null;
    if (cfHit && cfHit.score > 0) {
      var contentEst = base + delta;
      var cfW = (cfHit.n / (cfHit.n + 2.0)) * 0.62 * (cfHit.conf || 0.7);
      base = contentEst * (1 - cfW) + Number(cfHit.score) * cfW;
      delta = 0;
      reasons.push({
        w: 0.95 + cfW,
        t: "비슷한 취향 회원 " + cfHit.n + "명 기반 ★" + Number(cfHit.score).toFixed(1)
      });
    }

    var finalVal = Math.max(0.5, Math.min(5.0, base + delta));
    var rounded = Math.round(finalVal * 10) / 10;
    reasons.sort(function (a, b) { return b.w - a.w; });
    return {
      score: rounded,
      isMine: false,
      personalized: true,
      reasons: reasons.slice(0, 2).map(function (r) { return r.t; })
    };
  };

  APP.openDetail = function (item) {
    if (typeof window.__openMovieDetail === "function") {
      window.__openMovieDetail(item);
      return;
    }
    if (item && (item.id || item.tmdbId)) APP.openRecord(item.id || item.tmdbId);
  };

  APP.openCinemaModal = function (payload) {
    if (typeof window.__openCinemaModal === "function") {
      window.__openCinemaModal(payload);
      return true;
    }
    return false;
  };

  APP.openPersonModal = function (name, opt) {
    if (typeof window.__openPersonModal === "function") {
      window.__openPersonModal(name, opt || {});
      return true;
    }
    return false;
  };

  APP.goTab = function (k) {
    try { show(k); window.scrollTo(0, 0); return true; } catch (e) { return false; }
  };

  APP.openStillViewer = function (urls, startIdx, title) {
    if (typeof window.__openStillViewer === "function") {
      window.__openStillViewer(urls, startIdx || 0, title || "");
      return true;
    }
    return false;
  };

  /* 게임용 — 감독과 주연을 한 번에 가져옵니다.
     감독만 따로, 배우만 따로 물으면 요청이 두 배가 됩니다. */
  APP.crew = function (tmdbId) {
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (!tmdbId || key.length < 20) return Promise.resolve(null);
    return retry(function () {
      return tmdb("/movie/" + tmdbId + "/credits", auth(key), "");
    }, 2).then(function (c) {
      var d = (c.crew || []).filter(function (x) { return x.job === "Director"; })[0];
      return {
        dir: d ? d.name : "",
        cast: (c.cast || []).slice(0, 4).map(function (x) { return x.name; })
      };
    }).catch(function () { return null; });
  };

  APP.clearLibrary = function () {
    if (!isGuestCollageMode() && !APP.requireLogin("서재 비우기")) return 0;
    var n = APP.library.length;
    APP.library = [];
    APP.media = {};
    REMOVED = {};
    if (APP.me && APP.me.id) {
      Store.set("library:u" + APP.me.id, "[]");
      Store.set("removed:u" + APP.me.id, "{}");
    }
    Store.del("library");
    Store.del("removed");
    Store.del("tmdb-media");
    try { if (window.storage && window.storage.delete) window.storage.delete("shelf-order"); }
    catch (e) {}
    if (isGuestCollageMode()) { saveGuestCollage(); libRefresh(); APP.notify(); return n; }
    libRefresh(); reloadAll();
    qlog("서재를 비웠습니다 (" + n + "편). 별점과 코멘트는 그대로 있어서, 다시 담으면 되살아납니다.");
    return n;
  };

  function reloadAll() {
    APP.notify();
    KEYS.forEach(function (k) { if (made[k]) rebuild(k); });
    try { renderMobileHome(); } catch (e) {}
  }

  function qlog(m) { $("qlog").innerHTML = m; }

  /* ══ 통합 검색 ══
     제목 · 감독 · 배우를 고르지 않고 한 번에 찾습니다.
     TMDB 의 영화 검색은 제목만 보므로, 인물 검색을 함께 돌려
     그 사람의 작품까지 같은 화면에 보여 줍니다. */
  var searched = false;     /* 한 번이라도 검색해야 "검색" 탭이 생깁니다 */
  var qseq = 0;             /* 늦게 도착한 이전 검색 결과는 버립니다 */
  var S = null;             /* 지금 보여 주는 검색 결과 */

  $("qgo").addEventListener("click", function () { doSearch(); });

  /* ══ 인물 화면 바로 열기 ══
     취향 분석의 감독 이름, 검색 자동완성에서 씁니다. 검색 탭을 열어
     "인물 한 명의 연출작·출연작" 화면을 그대로 보여 줍니다.
       opt.id   사람 번호를 알면 바로, 없으면 이름으로 찾습니다.
       opt.role "dir"(감독) | "cast"(배우) — 동명이인을 가를 때 씁니다. */
  function mergeInfo(p, info) {
    if (!info) return;
    if (info.profile && !p.profile_path) p.profile_path = info.profile;
    if (S && S.direct && info.name) p.name = info.name;
    if (!p.known_for_department && info.dep) p.known_for_department = info.dep;
  }

  function personSearchList(q, a) {
    return retry(function () {
      return tmdb("/search/person", a, "&query=" + encodeURIComponent(q) + "&include_adult=false");
    }, 2).then(function (r) { return r.results || []; });
  }

  /* 이름 여러 개(한글·영문 표기)로 차례로 찾아, 이름이 가장 정확히 맞는 사람을 고릅니다. */
  function findPersonAny(names, role, a) {
    var wants = names.filter(Boolean).map(normT);
    var best = null, bestS = -1;
    var chain = Promise.resolve();
    names.filter(Boolean).forEach(function (n) {
      chain = chain.then(function () {
        if (bestS >= 100) return;
        return personSearchList(n, a).then(function (list) {
          list.forEach(function (p) {
            var sc = 0;
            if (wants.indexOf(normT(p.name)) >= 0 || wants.indexOf(normT(p.original_name)) >= 0) sc += 100;
            if (role === "dir" && p.known_for_department === "Directing") sc += 40;
            if (role === "cast" && p.known_for_department === "Acting") sc += 40;
            sc += Math.min(p.popularity || 0, 30);
            if (sc > bestS) { best = p; bestS = sc; }
          });
        }).catch(function () {});
      });
    });
    return chain.then(function () { return best; });
  }

  APP.openPerson = function (name, opt) {
    opt = opt || {};
    var role = opt.role === "cast" ? "cast" : "dir";
    var from = (current === "search") ? ((S && S.from) || "rate") : current;
    var prevS = (current === "search") ? S : null;
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    var seq = ++qseq;

    S = { a: null, titles: { list: [], page: 1, pages: 1, query: "" }, people: [], who: -1,
          groups: null, info: null, pcache: {}, personFirst: true,
          direct: true, from: from, prevS: prevS };
    openSearchTab();
    $("qres").innerHTML = "";
    if (key.length < 20) {
      qlog("먼저 오른쪽 위 <b>TMDB 연결</b>에서 API 키를 넣어주세요. 인물 정보도 같은 키를 씁니다.");
      return;
    }
    var a = auth(key);
    S.a = a;
    qlog("<b>" + qesc(name) + "</b> 불러오는 중…");

    var found = opt.id
      ? Promise.resolve({ id: opt.id, name: name, profile_path: opt.photo || null,
                          known_for_department: opt.dep || (role === "dir" ? "Directing" : "Acting"),
                          known_for: [] })
      : findPersonAny([name].concat(opt.names || []), role, a);

    found.then(function (p) {
      if (seq !== qseq) return;
      if (!p) { qlog("<b>" + qesc(name) + "</b> 을(를) TMDB 에서 찾지 못했습니다."); return; }
      S.people = [p];
      qlog("");
      loadPerson(0);
    }).catch(function (e) { if (seq === qseq) qlog(explain(e, a)); });
  };

  /* ══ 검색 자동완성 ══
     입력하는 동안 이름이 비슷한 인물을 아래에 띄웁니다.
       1) 자주 찾는 감독·배우 목록과 내 서재의 감독·출연진 — 즉시, 앞글자만 맞아도 나옵니다.
       2) TMDB 인물 검색 — 두 글자부터, 입력이 잠깐 멈추면.
     두 가지를 합쳐 같은 사람은 하나로 묶습니다. */
  var PEOPLE_HINT = [
    ["크리스토퍼 놀란","Christopher Nolan","D",100],["스티븐 스필버그","Steven Spielberg","D",98],
    ["마틴 스코세이지","Martin Scorsese","D",96,"마틴 스콜세지"],["쿠엔틴 타란티노","Quentin Tarantino","D",97],
    ["봉준호","Bong Joon Ho","D",98],["박찬욱","Park Chan-wook","D",95],["이창동","Lee Chang-dong","D",70],
    ["홍상수","Hong Sang-soo","D",66],["김기덕","Kim Ki-duk","D",58],["김지운","Kim Jee-woon","D",68],
    ["나홍진","Na Hong-jin","D",70],["연상호","Yeon Sang-ho","D",60],["최동훈","Choi Dong-hoon","D",60],
    ["류승완","Ryoo Seung-wan","D",60],["데이빗 핀처","David Fincher","D",92,"데이비드 핀처"],
    ["데이빗 린치","David Lynch","D",80,"데이비드 린치"],["드니 빌뇌브","Denis Villeneuve","D",90],
    ["리들리 스콧","Ridley Scott","D",88],["제임스 카메론","James Cameron","D",92],
    ["피터 잭슨","Peter Jackson","D",85],["팀 버튼","Tim Burton","D",85],["웨스 앤더슨","Wes Anderson","D",88],
    ["조엘 코엔","Joel Coen","D",70],["에단 코엔","Ethan Coen","D",65],["알프레드 히치콕","Alfred Hitchcock","D",85],
    ["스탠리 큐브릭","Stanley Kubrick","D",90],["프랜시스 포드 코폴라","Francis Ford Coppola","D",85],
    ["우디 앨런","Woody Allen","D",70],["클린트 이스트우드","Clint Eastwood","D",80],
    ["폴 토마스 앤더슨","Paul Thomas Anderson","D",78],["그레타 거윅","Greta Gerwig","D",80],
    ["조던 필","Jordan Peele","D",78],["가이 리치","Guy Ritchie","D",65],["대런 아로노프스키","Darren Aronofsky","D",75],
    ["기예르모 델 토로","Guillermo del Toro","D",82],["알폰소 쿠아론","Alfonso Cuarón","D",75],
    ["미야자키 하야오","Hayao Miyazaki","D",95],["고레에다 히로카즈","Hirokazu Kore-eda","D",70],
    ["왕가위","Wong Kar-wai","D",80],["이안","Ang Lee","D",70,"리안"],["세르조 레오네","Sergio Leone","D",65],
    ["라스 폰 트리에","Lars von Trier","D",60],["루카 구아다니노","Luca Guadagnino","D",65],
    ["리처드 링클레이터","Richard Linklater","D",65],["샘 멘데스","Sam Mendes","D",65],
    ["크리스 콜럼버스","Chris Columbus","D",50],["크리스토퍼 맥쿼리","Christopher McQuarrie","D",45],
    ["크리스 프랫","Chris Pratt","A",92],["크리스 에반스","Chris Evans","A",94],
    ["크리스 헴스워스","Chris Hemsworth","A",94],["크리스 파인","Chris Pine","A",78],["크리스 록","Chris Rock","A",66],
    ["크리스찬 베일","Christian Bale","A",95,"크리스티안 베일"],["크리스틴 스튜어트","Kristen Stewart","A",75],
    ["크리스틴 위그","Kristen Wiig","A",60],["크리스토퍼 워컨","Christopher Walken","A",65],
    ["크리스토퍼 리","Christopher Lee","A",60],["크리스토프 왈츠","Christoph Waltz","A",75],
    ["레오나르도 디카프리오","Leonardo DiCaprio","A",99],["브래드 피트","Brad Pitt","A",98],
    ["톰 크루즈","Tom Cruise","A",96],["톰 행크스","Tom Hanks","A",96],["톰 홀랜드","Tom Holland","A",92],
    ["톰 하디","Tom Hardy","A",94],["톰 히들스턴","Tom Hiddleston","A",86],
    ["로버트 다우니 주니어","Robert Downey Jr.","A",96],["조니 뎁","Johnny Depp","A",90],
    ["덴젤 워싱턴","Denzel Washington","A",90],["모건 프리먼","Morgan Freeman","A",88],
    ["윌 스미스","Will Smith","A",88],["휴 잭맨","Hugh Jackman","A",90],["라이언 고슬링","Ryan Gosling","A",94],
    ["라이언 레이놀즈","Ryan Reynolds","A",90],["마고 로비","Margot Robbie","A",94],["엠마 스톤","Emma Stone","A",92],
    ["엠마 왓슨","Emma Watson","A",90],["엠마 톰슨","Emma Thompson","A",65],["스칼렛 요한슨","Scarlett Johansson","A",95],
    ["안젤리나 졸리","Angelina Jolie","A",90],["나탈리 포트만","Natalie Portman","A",90],
    ["메릴 스트립","Meryl Streep","A",90],["케이트 윈슬렛","Kate Winslet","A",88],
    ["티모시 샬라메","Timothée Chalamet","A",94],["제니퍼 로렌스","Jennifer Lawrence","A",90],
    ["안야 테일러조이","Anya Taylor-Joy","A",85,"안야 테일러 조이"],
    ["송강호","Song Kang-ho","A",96],["이병헌","Lee Byung-hun","A",94],["최민식","Choi Min-sik","A",88],
    ["황정민","Hwang Jung-min","A",80],["하정우","Ha Jung-woo","A",85],["마동석","Ma Dong-seok","A",90],
    ["유아인","Yoo Ah-in","A",80],["전도연","Jeon Do-yeon","A",85],["김혜수","Kim Hye-soo","A",80],
    ["배두나","Bae Doona","A",82],["공유","Gong Yoo","A",80],["정우성","Jung Woo-sung","A",78],
    ["이정재","Lee Jung-jae","A",88],["박서준","Park Seo-joon","A",70],["손예진","Son Ye-jin","A",72],
    ["윤여정","Youn Yuh-jung","A",78],["김윤석","Kim Yun-seok","A",75],["조인성","Jo In-sung","A",70],
    ["이선균","Lee Sun-kyun","A",80],["박해일","Park Hae-il","A",65],["설경구","Sol Kyung-gu","A",65],
    ["김태리","Kim Tae-ri","A",70]
  ];

  var sg = { items: [], at: -1, seq: 0, timer: null, cache: {} };
  var SG_DEPT = { Directing: "감독", Acting: "배우" };

  /* 외래어 표기 차이를 무시하는 비교 키 — 데이빗 = 데이비드, 스티븐 = 스티브.
       · 받침을 뗍니다 (빗 → 비)
       · 외래어에서 끼워 넣는 "으" 모음 글자(드·트·스·크·프 …)를 뗍니다. 단, 단어 맨 앞 글자는 남깁니다.
       · ㅐ 와 ㅔ 를 같게 봅니다 (브래드 = 브레드)
       · 입력 도중의 낱자(ㅅ, ㅏ 등)는 무시해서 치는 중에도 목록이 깜빡이지 않게 합니다.
     한글이 아닌 글자는 소문자로만 바꿉니다. */
  function normP(x) {
    var str = String(x || "").replace(/[\s·.\-'’]/g, "").toLowerCase(), out = "";
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0x3131 && c <= 0x3163) continue;                       // 낱자
      if (c < 0xAC00 || c > 0xD7A3) { out += str.charAt(i); continue; }
      var n = c - 0xAC00, jung = Math.floor(n / 28) % 21, cho = Math.floor(n / 588);
      if (jung === 18 && out.length > 0) continue;                    // ㅡ 끼움 모음
      if (jung === 1) jung = 5;                                       // ㅐ → ㅔ
      else if (jung === 7) jung = 5;                                  // ㅖ → ㅔ
      out += String.fromCharCode(0xAC00 + (cho * 21 + jung) * 28);    // 받침 없이
    }
    return out;
  }

  /* 입력한 이름과 같은 사람으로 볼 수 있는 다른 표기들(한글·영문). 통합 검색에서 함께 찾습니다. */
  function altNames(q) {
    var nq = normP(q), out = [];
    if (nq.length < 2) return out;
    PEOPLE_HINT.forEach(function (h) {
      var names = [h[0], h[4], h[1]].filter(Boolean);
      if (!names.some(function (n) { return normP(n) === nq; })) return;
      names.forEach(function (n) { if (n !== q && out.indexOf(n) < 0) out.push(n); });
    });
    return out.slice(0, 3);
  }

  /* 이름 전체의 앞부분이 맞으면 2, 이름 속 한 단어의 앞부분이 맞으면 1 (놀란 → 크리스토퍼 놀란) */
  function nameHit(nq, names) {
    var best = 0;
    names.forEach(function (n) {
      if (!n) return;
      if (normP(n).indexOf(nq) === 0) { best = Math.max(best, 2); return; }
      String(n).split(/[\s·.\-]+/).forEach(function (w) {
        if (w && normP(w).indexOf(nq) === 0) best = Math.max(best, 1);
      });
    });
    return best;
  }

  function localPeople(nq) {
    var out = [];
    PEOPLE_HINT.forEach(function (h) {
      var o = { name: h[0], names: [h[0], h[4], h[1]].filter(Boolean), en: h[1],
                dep: h[2] === "D" ? "Directing" : "Acting", id: null, photo: null,
                pop: h[3], known: "", src: "hint" };
      if (nameHit(nq, o.names)) out.push(o);
    });
    /* 내 서재의 감독·출연진 — 번호를 알고 있어 바로 열립니다. */
    (APP.library || []).forEach(function (f) {
      if (f.dir && f.dir !== "미상") {
        var o = { name: f.dir, names: [f.dir], en: "", dep: "Directing", id: f.dirId || null,
                  photo: null, pop: 60, known: f.ko || "", src: "lib" };
        if (nameHit(nq, o.names)) out.push(o);
      }
      (f.cast || []).forEach(function (c) {
        if (!c || !c[0]) return;
        var o = { name: c[0], names: [c[0]], en: "", dep: "Acting", id: c[2] || null,
                  photo: null, pop: 40, known: f.ko || "", src: "lib" };
        if (nameHit(nq, o.names)) out.push(o);
      });
    });
    return out;
  }

  function fromTmdbPerson(p) {
    return { name: p.name, names: [p.name, p.original_name].filter(Boolean), en: p.original_name || "",
             dep: p.known_for_department || "", id: p.id, photo: p.profile_path || null,
             pop: p.popularity || 0, src: "tmdb",
             known: (p.known_for || []).map(function (k) { return k.title || k.name || ""; })
                      .filter(Boolean).slice(0, 2).join(", ") };
  }

  /* 같은 사람(이름 표기 하나라도 겹침)은 한 줄로 묶고, 번호·사진은 있는 쪽을 씁니다. */
  function mergeSugg(nq, base, tm) {
    var map = {}, list = [];
    function put(o) {
      var ks = o.names.map(normP), hit = null, i;
      for (i = 0; i < ks.length; i++) if (map[ks[i]]) { hit = map[ks[i]]; break; }
      if (hit) {
        if (o.id && !hit.id) hit.id = o.id;
        if (o.photo && !hit.photo) hit.photo = o.photo;
        if (o.known && !hit.known) hit.known = o.known;
        if (!hit.en && o.en) hit.en = o.en;
        o.names.forEach(function (n) { if (hit.names.indexOf(n) < 0) hit.names.push(n); });
        hit.pop = Math.max(hit.pop || 0, o.pop || 0);
        hit.names.forEach(function (n) { map[normP(n)] = hit; });
        return;
      }
      list.push(o);
      ks.forEach(function (k) { map[k] = o; });
    }
    base.forEach(put);
    tm.map(fromTmdbPerson).forEach(put);
    list.forEach(function (o) { o.hit = nameHit(nq, o.names); });
    list.sort(function (x, y) { return (y.hit * 1000 + (y.pop || 0)) - (x.hit * 1000 + (x.pop || 0)); });
    return list.slice(0, 8);
  }

  function hideSugg() {
    var box = $("qsugg");
    if (box) box.hidden = true;
    sg.at = -1; sg.seq++;
    clearTimeout(sg.timer);
  }

  /* 서재에 있는 영화 중 앞글자가 맞는 것 — 즉시 나옵니다. */
  function localMovies(nq) {
    var out = [];
    (APP.library || []).forEach(function (f) {
      var hit = nameHit(nq, [f.ko, f.en]);
      if (!hit) return;
      var m = APP.media[f.id];
      out.push({ kind: "m", id: f.tmdbId || (m && m.tmdbId) || null, libId: f.id, name: f.ko,
                 en: f.en || "", year: f.year || "", img: (m && m.poster) || null, hit: hit, src: "lib" });
    });
    out.sort(function (x, y) { return y.hit - x.hit; });
    return out.slice(0, 3);
  }

  /* 서재의 영화를 먼저, 그 뒤에 TMDB 결과(관련도 순). 같은 작품은 하나로. */
  function mergeMovies(local, tm) {
    var seen = {}, out = [];
    function key(o) { return o.id ? "t" + o.id : "n" + normP(o.name) + o.year; }
    local.forEach(function (o) { seen[key(o)] = o; out.push(o); });
    tm.slice(0, 8).forEach(function (h) {
      var o = { kind: "m", id: h.id, libId: null, name: h.title || h.original_title || "",
                en: h.original_title || "", year: String(h.release_date || "").slice(0, 4),
                img: h.poster_path ? IMG + "w92" + h.poster_path : null, src: "tmdb" };
      if (!o.name) return;
      var k = key(o);
      if (seen[k]) { if (!seen[k].img && o.img) seen[k].img = o.img; return; }
      seen[k] = o; out.push(o);
    });
    return out.slice(0, 5);
  }

  /* 인물이 먼저, 영화가 그 아래. 영화가 있으면 인물은 5명까지만 보여 목록이 길어지지 않게 합니다. */
  function buildItems(nq, tmP, tmM) {
    var ppl = mergeSugg(nq, localPeople(nq), tmP);
    var mov = mergeMovies(localMovies(nq), tmM);
    return mov.length ? ppl.slice(0, 5).concat(mov) : ppl;
  }

  function paintSugg(items) {
    var box = $("qsugg");
    sg.items = items; sg.at = -1;
    if (!items.length || document.activeElement !== $("q")) { box.hidden = true; return; }
    var hasM = items.some(function (o) { return o.kind === "m"; });
    var hasP = items.some(function (o) { return o.kind !== "m"; });
    var html = "", last = "";
    items.forEach(function (o, i) {
      var isM = o.kind === "m", sub, img;
      if (hasM && hasP) {
        var g = isM ? "영화" : "인물";
        if (g !== last) { html += '<div class="sgl">' + g + "</div>"; last = g; }
      }
      if (isM) {
        sub = [o.en && o.en !== o.name ? o.en : "", o.year || ""].filter(Boolean).join(" · ");
        img = o.img;
      } else {
        sub = [SG_DEPT[o.dep] || o.dep || "",
               o.en && o.en !== o.name ? o.en : "", o.known].filter(Boolean).join(" · ");
        img = o.photo ? IMG + "w92" + o.photo : null;
      }
      html += '<button type="button" class="sg" role="option" aria-selected="false" data-i="' + i + '">' +
        (img ? '<img class="sgf" alt="" loading="eager" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" src="' + qesc(img) + '">' : '<span class="sgf"></span>') +
        '<span class="sgm"><b>' + qesc(o.name) + "</b><span>" + qesc(sub) + "</span></span></button>";
    });
    var curQ = ($("q") && $("q").value || "").trim();
    if (curQ) {
      html += '<button type="button" class="sg-all" data-sgall="1"><span>「' + qesc(curQ) + '」 전체 결과 모달로 보기</span><span>Enter ↵</span></button>';
    }
    box.innerHTML = html;
    box.hidden = false;
  }

  function moveSugg(d) {
    var n = sg.items.length;
    if (!n) return;
    sg.at = (sg.at + d + n + 1) % (n + 1) - 1;          // -1(선택 없음) ~ n-1 을 돌아갑니다
    Array.prototype.forEach.call($("qsugg").querySelectorAll(".sg"), function (b, i) {
      b.setAttribute("aria-selected", i === sg.at ? "true" : "false");
      if (i === sg.at) b.scrollIntoView({ block: "nearest" });
    });
  }

  function pickSugg(i) {
    var o = sg.items[i];
    if (!o) return;
    hideSugg();
    $("q").value = o.name;
    $("q").blur();
    if (o.kind === "m") {                       // 영화는 상세 화면으로 (서재에 없으면 담지 않고 보여만 줍니다)
      if (o.id) openFromSearch(o.id); else APP.openRecord(o.libId);
      return;
    }
    APP.openPerson(o.name, { id: o.id, dep: o.dep, photo: o.photo, names: o.names,
                             role: o.dep === "Directing" ? "dir" : "cast" });
  }

  function onTyping() {
    var q = $("q").value.trim();
    clearTimeout(sg.timer);
    if (!q) { hideSugg(); return; }
    var mine = ++sg.seq, nq = normP(q), ck = q.toLowerCase();
    if (!nq) { hideSugg(); return; }
    var c = sg.cache[ck] || { p: [], m: [] };
    paintSugg(buildItems(nq, c.p, c.m));                                  // 즉시
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20 || q.length < 2 || sg.cache[ck]) return;
    var a = auth(key);
    sg.timer = setTimeout(function () {
      Promise.all([
        personSearchList(q, a).catch(function () { return []; }),
        searchTitles(q, a).then(function (r) { return r.list || []; }).catch(function () { return []; })
      ]).then(function (x) {
        sg.cache[ck] = { p: x[0], m: x[1] };
        // 상위 인물·영화 썸네일 즉시 백그라운드 선로딩 (클릭·엔터 시 0ms 표시)
        try {
          (x[0] || []).slice(0, 5).forEach(function (p) { if (p && p.profile_path) { var im = new Image(); im.referrerPolicy = "no-referrer"; im.src = IMG + "w185" + p.profile_path; } });
          (x[1] || []).slice(0, 6).forEach(function (m) { if (m && m.poster_path) { var im = new Image(); im.referrerPolicy = "no-referrer"; im.src = IMG + "w154" + m.poster_path; } });
        } catch (e) {}
        if (mine !== sg.seq) return;                                      // 그새 더 입력했으면 버립니다
        paintSugg(buildItems(nq, x[0], x[1]));
      });
    }, 120);
  }

  $("q").addEventListener("input", onTyping);
  $("q").addEventListener("focus", function () { if ($("q").value.trim()) onTyping(); });
  $("q").addEventListener("blur", function () { setTimeout(hideSugg, 150); });
  $("q").addEventListener("keydown", function (e) {
    var open = !$("qsugg").hidden && sg.items.length;
    if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault(); moveSugg(e.key === "ArrowDown" ? 1 : -1); return;
    }
    if (e.key === "Escape") { hideSugg(); return; }
    if (e.key === "Enter") {
      if (open && sg.at >= 0) { e.preventDefault(); pickSugg(sg.at); return; }
      doSearch();
    }
  });
  $("qsugg").addEventListener("mousedown", function (e) { e.preventDefault(); });   // 입력칸 초점 유지
  $("qsugg").addEventListener("click", function (e) {
    var allB = e.target.closest && e.target.closest("[data-sgall]");
    if (allB) { doSearch(); return; }
    var b = e.target.closest && e.target.closest("[data-i]");
    if (b) pickSugg(parseInt(b.dataset.i, 10));
  });
  (function bindSearchModalControls() {
    var sv = $("searchview"), closeB = $("qModalClose"), form = $("qmForm"), inp = $("qmInput"), clr = $("qmClr");
    if (closeB) closeB.addEventListener("click", closeSearchModal);
    if (sv) sv.addEventListener("click", function (ev) { if (ev.target === sv) closeSearchModal(); });
    var liveT = 0;
    if (inp) {
      inp.addEventListener("input", function () {
        var v = inp.value;
        if ($("q")) $("q").value = v;
        if (clr) clr.hidden = !v.trim();
        clearTimeout(liveT);
        if (v.trim().length >= 2) {
          liveT = setTimeout(function () { doSearch(true); }, 320);
        }
      });
    }
    if (clr) clr.addEventListener("click", function () {
      if (inp) { inp.value = ""; inp.focus(); }
      if ($("q")) $("q").value = "";
      clr.hidden = true;
      if ($("qres")) $("qres").innerHTML = "";
      if ($("qlog")) $("qlog").textContent = "영화 제목이나 감독·배우 이름을 입력해 보세요.";
    });
    if (form) form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      clearTimeout(liveT);
      if (inp && $("q")) $("q").value = inp.value;
      doSearch(false);
    });
  })();
  /* 화면 대부분이 iframe 이라 그 안을 누르면 바깥 click 이 오지 않습니다. 초점이 옮겨 가면 닫습니다. */
  window.addEventListener("blur", hideSugg);

  function openSearchModal(focusInput) {
    var sv = $("searchview");
    if (!sv) return;
    sv.hidden = false;
    sv.scrollTop = 0;
    if (typeof window.__bringModalToFront === "function") window.__bringModalToFront(sv);
    var mi = $("qmInput"), ti = $("q"), mc = $("qmClr");
    if (mi && ti && mi.value !== ti.value) mi.value = ti.value;
    if (mc && mi) mc.hidden = !mi.value.trim();
    if (focusInput && mi) setTimeout(function () { mi.focus(); mi.select(); }, 35);
  }
  function closeSearchModal() {
    var sv = $("searchview");
    if (sv) { sv.hidden = true; sv.classList.remove("anim-in"); }
  }
  window.__openSearchModal = openSearchModal;
  window.__closeSearchModal = closeSearchModal;

  function openSearchTab() {
    openSearchModal(false);
  }

  function resetSearchTab() {
    hideSugg();
    qseq++;
    S = null;
    if ($("q")) $("q").value = "";
    if ($("qres")) $("qres").innerHTML = "";
    if ($("qlog")) $("qlog").textContent = "";
    if (searched) {
      searched = false;
      MENUS = MENUS.filter(function (m) { return m.id !== "search"; });
    }
  }

  function qesc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function searchMoviePage(q, a, page, extra) {
    return retry(function () {
      return tmdb("/search/movie", a, "&query=" + encodeURIComponent(q) +
        "&include_adult=false&page=" + page + (extra || ""));
    }, 2);
  }

  /* 제목 검색. "괴물 2006" 처럼 연도를 붙인 말과, 띄어쓰기 때문에
     못 찾는 경우까지 한 번 더 시도합니다. */
  function searchTitles(q, a) {
    var ym = q.match(/^(.*\S)\s+\(?((?:19|20)\d{2})\)?$/);
    var withYear = ym
      ? searchMoviePage(ym[1], a, 1, "&primary_release_year=" + ym[2])
      : Promise.resolve({ results: [] });
    return Promise.all([searchMoviePage(q, a, 1), withYear]).then(function (x) {
      var main = x[0], dated = x[1].results || [];
      if (!(main.results || []).length && !dated.length && /\s/.test(q)) {
        var tight = q.replace(/\s+/g, "");
        return searchMoviePage(tight, a, 1).then(function (r) {
          return { list: r.results || [], query: tight, page: 1, pages: r.total_pages || 1 };
        });
      }
      var seen = {};
      var list = dated.concat(main.results || []).filter(function (h) {
        if (seen[h.id]) return false;
        seen[h.id] = 1; return true;
      });
      return { list: list, query: q, page: 1, pages: main.total_pages || 1 };
    });
  }

  /* 인물 검색. 감독을 먼저, 그다음은 인기순입니다. */
  function searchPeopleList(q, a) {
    return retry(function () {
      return tmdb("/search/person", a, "&query=" + encodeURIComponent(q) + "&include_adult=false");
    }, 2).then(function (r) {
      return (r.results || []).filter(function (p) { return (p.known_for || []).length; })
        .sort(function (x, y) {
          var dx = x.known_for_department === "Directing" ? 1 : 0;
          var dy = y.known_for_department === "Directing" ? 1 : 0;
          if (dx !== dy) return dy - dx;
          return (y.popularity || 0) - (x.popularity || 0);
        }).slice(0, 6);
    });
  }

  /* 한 사람의 작품을 연출 · 출연 · 그 밖의 참여로 나눕니다. */
  function personGroups(p, a) {
    /* 인물 정보(생년·출생지)와 작품 목록을 한 번에 받습니다. */
    return retry(function () {
      return tmdb("/person/" + p.id, a, "&append_to_response=movie_credits");
    }, 2)
      .then(function (d) {
        var r = d.movie_credits || {};
        var info = { birthday: d.birthday || "", deathday: d.deathday || "",
                     place: d.place_of_birth || "", profile: d.profile_path || "",
                     name: d.name || "", dep: d.known_for_department || "" };
        function tidy(list) {
          var seen = {};
          return list.filter(function (m) {
            if (!m.id || seen[m.id]) return false;
            seen[m.id] = 1; return true;
          }).sort(function (x, y) {
            return String(y.release_date || "").localeCompare(String(x.release_date || ""));
          });
        }
        var dir = tidy((r.crew || []).filter(function (c) { return c.job === "Director"; }));
        /* 본인 역으로 나온 다큐멘터리는 출연작에서 뺍니다. */
        var cast = tidy((r.cast || []).filter(function (c) {
          return !/^(self\b|himself|herself)|본인|자신/i.test(c.character || "");
        }));
        var dep = p.known_for_department;
        var groups = [];
        if (dir.length) groups.push({ label: "연출작", films: dir });
        if (cast.length) groups.push({ label: "출연작", films: cast });
        if (dep === "Acting") groups.sort(function (x) { return x.label === "출연작" ? -1 : 1; });
        /* 각본 · 음악 · 촬영처럼 다른 일로 알려진 사람 */
        if ((dep !== "Directing" && dep !== "Acting") || !groups.length) {
          var etc = tidy((r.crew || []).filter(function (c) { return c.job !== "Director"; }));
          if (etc.length) groups.unshift({ label: "참여작", films: etc });
        }
        return { groups: groups, info: info };
      });
  }

  /* 이름으로 찾은 것인지 판단합니다. 맞으면 인물의 작품을 위에 둡니다. */
  function looksLikePerson(q, titles, p) {
    if (!p) return false;
    if (titles.some(function (h) {
      return normT(h.title) === normT(q) && (h.vote_count || 0) >= 20;
    })) return false;
    if (normT(p.name) === normT(q)) return true;
    return !titles.some(function (h) { return (h.vote_count || 0) >= 200; });
  }

  function filmRow(h, rIdx) {
    var have = !!APP.findByTmdb(h.id);
    var isPersonView = !!(S && S.who >= 0);
    var lang = APP.filmoLang || "ko";
    var name = isPersonView ? APP.filmoTitle(h, lang) : (h.title || h.original_title || "");
    var year = String(h.release_date || "").slice(0, 4);
    var subOrig = (h.original_title && h.original_title !== name) ? h.original_title : "";
    var bits = [subOrig, year, "★ " + (Math.round((h.vote_average || 0) * 10) / 10)];
    if (h.job && h.job !== "Director") bits.push(isPersonView ? APP.formatFilmoRole(h.job, lang) : h.job);
    else if (h.character) {
      var chTxt = isPersonView ? APP.formatFilmoRole(h.character, lang) : h.character;
      bits.push(chTxt && chTxt.indexOf("본인") === 0 ? chTxt : (chTxt + (lang === "ko" ? " 역" : "")));
    }
    var isTop = (typeof rIdx === "number" && rIdx < 10);
    return '<div class="qr">' +
      '<img class="open" data-open="' + h.id + '" loading="' + (isTop ? 'eager" fetchpriority="high' : 'lazy') + '" decoding="async" referrerpolicy="no-referrer" alt=""' +
        (h.poster_path ? ' src="' + IMG + "w154" + h.poster_path + '"' : "") + ">" +
      '<span class="m"><b class="open" role="link" tabindex="0" data-open="' + h.id + '">' +
        qesc(name) + "</b><span>" + qesc(bits.filter(Boolean).join(" · ")) + "</span></span>" +
      (have ? '<button data-add="' + h.id + '" disabled>담김</button>'
            : '<button data-add="' + h.id + '">담기</button>') +
      "</div>";
  }

  function paintSearch() {
    if (!S) return;
    var titleHTML = "";
    if (S.titles.list.length) {
      titleHTML = '<h3 class="sh">제목<em>' + S.titles.list.length + "편" +
        (S.titles.page < S.titles.pages ? " 이상" : "") + "</em></h3>" +
        S.titles.list.map(filmRow).join("") +
        (S.titles.page < S.titles.pages ? '<button class="more" data-more>더 보기</button>' : "");
    }

    /* 사람을 하나 골랐으면 그 사람의 작품 화면만 보여 줍니다. */
    if (S.who >= 0 && S.people[S.who]) {
      $("qres").innerHTML = personDetailHTML(S.people[S.who]);
      return;
    }

    /* 고르기 전에는 얼굴·직업·대표작이 담긴 인물 카드만 늘어놓습니다. */
    var personHTML = "";
    if (S.people.length) {
      personHTML = '<h3 class="sh">인물<em>' + S.people.length + "명</em></h3>" +
        '<div class="pcards">' + S.people.map(personCard).join("") + "</div>";
    }

    $("qres").innerHTML = S.personFirst ? personHTML + titleHTML : titleHTML + personHTML;
  }

  var DEPT = { Directing: "감독", Acting: "배우", Writing: "각본", Production: "제작",
               Sound: "음악", Camera: "촬영", Editing: "편집", Art: "미술",
               "Costume & Make-Up": "의상·분장", "Visual Effects": "시각효과", Crew: "스태프" };

  function faceHTML(p) {
    return p.profile_path
      ? '<img class="pface" loading="eager" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" alt="' + qesc(p.name) + '" src="' + IMG + "w185" + p.profile_path + '">'
      : '<span class="pface" role="img" aria-label="사진 없음"></span>';
  }

  /* 인물 한 명 — 얼굴, 이름, 직업, 대표작. 누르면 작품이 열립니다. */
  function personCard(p, i) {
    var known = (p.known_for || []).map(function (k) { return k.title || k.name || ""; })
      .filter(Boolean).slice(0, 3).join(", ");
    var orig = p.original_name && p.original_name !== p.name ? p.original_name : "";
    return '<button class="pcard" data-who="' + i + '">' + faceHTML(p) +
      '<span class="pm"><b>' + qesc(p.name) + "</b>" +
        '<span>' + qesc([DEPT[p.known_for_department] || p.known_for_department || "", orig]
          .filter(Boolean).join(" · ")) + "</span>" +
        (known ? '<span class="pk">대표작 · ' + qesc(known) + "</span>" : "") +
      "</span>" +
      '<span class="pgo">작품 보기 ›</span></button>';
  }

  function ymd(s) { return String(s || "").replace(/-/g, "."); }

  /* 고른 사람 — 위에 프로필, 아래에 연출작·출연작 */
  function personDetailHTML(p) {
    var info = S.info || {}, bits = [];
    var dep = DEPT[p.known_for_department] || p.known_for_department || "";
    if (dep) bits.push(dep);
    if (info.birthday) bits.push(ymd(info.birthday) + (info.deathday ? " – " + ymd(info.deathday) : " 생"));
    var curLang = APP.filmoLang || "ko";
    var langSeg = '<div class="md-lang-seg" role="group" aria-label="제목 언어 통일" style="margin-left:auto">' +
      '<button type="button" data-plang="ko" aria-pressed="' + (curLang === "ko") + '">한글</button>' +
      '<button type="button" data-plang="orig" aria-pressed="' + (curLang === "orig") + '">원제</button>' +
      '</div>';
    var head = '<button class="pback" data-pback>' +
      (S.direct ? "← 돌아가기" : "← 인물 목록") + "</button>" +
      '<div class="phead">' + faceHTML(p) + "<div style=\"flex:1;min-width:140px\"><h2>" + qesc(p.name) + "</h2>" +
        (bits.length ? "<p>" + qesc(bits.join(" · ")) + "</p>" : "") +
        (info.place ? "<p>" + qesc(info.place) + "</p>" : "") +
      "</div>" + langSeg + "</div>";
    var body = S.groups === null
      ? '<p class="hint">작품을 불러오는 중…</p>'
      : S.groups.length
        ? S.groups.map(function (g) {
            return '<h3 class="sh">' + g.label + "<em>" + g.films.length + "편</em></h3>" +
              g.films.map(filmRow).join("");
          }).join("")
        : '<p class="hint">TMDB 에 등록된 작품이 없습니다.</p>';
    return head + body;
  }

  /* 서재에 담은 상태를 단추에 다시 맞춥니다. */
  function syncSearch() {
    Array.prototype.forEach.call($("qres").querySelectorAll("[data-add]"), function (b) {
      var have = !!APP.findByTmdb(parseInt(b.dataset.add, 10));
      b.disabled = have;
      b.textContent = have ? "담김" : "담기";
    });
  }

  /* 인물 카드를 눌렀을 때. 한 번 받은 사람은 다시 받지 않습니다. */
  function loadPerson(i) {
    var seq = qseq, a = S.a, p = S.people[i];
    S.who = i;
    window.scrollTo(0, 0);
    if (S.pcache[p.id]) {
      S.groups = S.pcache[p.id].groups; S.info = S.pcache[p.id].info;
      mergeInfo(p, S.info);
      paintSearch(); return;
    }
    S.groups = null; S.info = null; paintSearch();
    personGroups(p, a).then(function (g) {
      S.pcache[p.id] = g;
      if (seq !== qseq || S.who !== i) return;     /* 그새 목록으로 돌아갔으면 그리지 않습니다 */
      S.groups = g.groups; S.info = g.info; mergeInfo(p, g.info); paintSearch();
      var flat = [];
      (g.groups || []).forEach(function (gr) { (gr.films || []).forEach(function (fm) { flat.push(fm); }); });
      APP.localizeFilmoTitles(flat, function () {
        if (seq !== qseq || S.who !== i) return;
        paintSearch();
      });
    }).catch(function (e) {
      if (seq !== qseq || S.who !== i) return;
      S.groups = []; S.info = null; paintSearch(); qlog(explain(e, a));
    });
  }

  function backToPeople() {
    if (S && S.direct) {
      if (S.prevS) { S = S.prevS; paintSearch(); var sv0 = $("searchview"); if (sv0) sv0.scrollTop = 0; return; }
      closeSearchModal();
      return;
    }
    S.who = -1; S.groups = null; S.info = null;
    paintSearch();
    var sv1 = $("searchview");
    if (sv1) sv1.scrollTop = 0;
  }

  function doSearch(keepFocus) {
    var q = ($("q") && $("q").value || "").trim();
    if (!q) return;
    hideSugg();
    if (!keepFocus && $("q")) $("q").blur();
    openSearchModal(false);
    var seq = ++qseq;
    S = null;
    $("qres").innerHTML = "";

    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) { qlog("먼저 오른쪽 위 <b>TMDB 연결</b>에서 API 키를 넣어주세요. 검색도 같은 키를 씁니다."); return; }
    var a = auth(key);
    var cachedSg = sg.cache[q.toLowerCase()];
    if (cachedSg && ((cachedSg.p && cachedSg.p.length) || (cachedSg.m && cachedSg.m.length))) {
      var preTitles = { query: q, list: (cachedSg.m || []).slice(), page: 1, pages: 1 };
      var prePeople = (cachedSg.p || []).slice(0, 6);
      S = { a: a, titles: preTitles, people: prePeople, who: -1, groups: null, info: null, pcache: {},
            personFirst: looksLikePerson(q, preTitles.list, prePeople[0]) };
      qlog("<b>" + qesc(q) + "</b> 검색 결과입니다. 전체 목록을 동기화하는 중…");
      paintSearch();
    } else {
      qlog("<b>" + qesc(q) + "</b> 검색 중…");
    }

    var people = Promise.all([q].concat(altNames(q)).map(function (n) {
      return searchPeopleList(n, a).catch(function () { return []; });
    })).then(function (lists) {
      var seen = {}, all = [];
      lists.forEach(function (l) {
        l.forEach(function (p) { if (!seen[p.id]) { seen[p.id] = 1; all.push(p); } });
      });
      if (lists.length < 2) return all;
      return all.sort(function (x, y) {
        var dx = x.known_for_department === "Directing" ? 1 : 0;
        var dy = y.known_for_department === "Directing" ? 1 : 0;
        if (dx !== dy) return dy - dx;
        return (y.popularity || 0) - (x.popularity || 0);
      }).slice(0, 6);
    });
    Promise.all([searchTitles(q, a), people]).then(function (x) {
      if (seq !== qseq) return;
      var titles = x[0], ppl = x[1];
      if (!titles.list.length && !ppl.length) {
        qlog("<b>" + qesc(q) + "</b> 검색 결과가 없습니다. 원제나 영문 표기로도 해보세요.");
        return;
      }
      /* who: -1 = 인물 카드 목록 단계, 0 이상 = 그 사람의 작품을 연 단계 */
      S = { a: a, titles: titles, people: ppl, who: -1, groups: null, info: null, pcache: {},
            personFirst: looksLikePerson(q, titles.list, ppl[0]) };
      qlog("<b>" + qesc(q) + "</b> 검색 결과입니다. " +
        (ppl.length ? "인물을 누르면 출연작·연출작이 열리고, " : "") +
        "제목을 누르면 상세 정보가 열리며, <b>담기</b>를 누르면 서재에 들어갑니다.");
      paintSearch();
    }).catch(function (e) { if (seq === qseq) qlog(explain(e, a)); });
  }

  function moreTitles(btn) {
    var seq = qseq, t = S.titles;
    btn.disabled = true; btn.textContent = "불러오는 중…";
    searchMoviePage(t.query, S.a, t.page + 1).then(function (r) {
      if (seq !== qseq) return;
      var seen = {};
      t.list.forEach(function (h) { seen[h.id] = 1; });
      t.list = t.list.concat((r.results || []).filter(function (h) { return !seen[h.id]; }));
      t.page += 1;
      paintSearch();
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = "더 보기";
      qlog(explain(e, S.a));
    });
  }

  /* 제목을 누르면 기록 화면의 상세를 엽니다. 서재에 없는 작품은 담지 않고 보여만 줍니다. */
  function openFromSearch(tmdbId) {
    var f = APP.findByTmdb(tmdbId);
    APP.openRecord(f ? f.id : tmdbId);
  }

  $("qres").addEventListener("click", function (e) {
    var t = e.target.closest("[data-add],[data-open],[data-who],[data-pback],[data-more],[data-plang]");
    if (!t || !S) return;
    if (t.hasAttribute("data-plang")) {
      APP.setFilmoLang(t.getAttribute("data-plang"));
      paintSearch();
      if (APP.filmoLang === "ko" && S.groups) {
        var flat = [];
        S.groups.forEach(function (gr) { (gr.films || []).forEach(function (fm) { flat.push(fm); }); });
        APP.localizeFilmoTitles(flat, function () { paintSearch(); });
      }
      return;
    }
    if (t.hasAttribute("data-add")) addFilm(parseInt(t.dataset.add, 10), t, S.a);
    else if (t.hasAttribute("data-open")) openFromSearch(parseInt(t.dataset.open, 10));
    else if (t.hasAttribute("data-who")) loadPerson(parseInt(t.dataset.who, 10));
    else if (t.hasAttribute("data-pback")) backToPeople();
    else moreTitles(t);
  });
  $("qres").addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target.closest('[role="link"][data-open]');
    if (!t) return;
    e.preventDefault();
    openFromSearch(parseInt(t.dataset.open, 10));
  });

  function addFilm(tmdbId, btn, a) {
    if (!APP.requireLogin("서재에 담기")) return;
    btn.disabled = true; btn.textContent = "…";
    detail(tmdbId, a).then(function (d) {
      return retry(function () { return tmdb("/movie/" + tmdbId + "/credits", a, ""); }, 2)
        .then(function (c) { return { d: d, c: c }; });
    }).then(function (x) {
      var f = toFilm(x.d, x.c);
      if (REMOVED[f.id]) delete REMOVED[f.id];
      APP.library.push(f);

      var backs = pickCleanBackdrops(x.d.images && x.d.images.backdrops, 6);
      var vid = (x.d.videos && x.d.videos.results || []).filter(function (v) {
        return v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser");
      })[0];
      if (x.d.poster_path) {
        APP.media[f.id] = {
          id: f.id, tmdbId: tmdbId, how: "직접 담기",
          matched: f.ko + " (" + f.year + ")",
          poster: IMG + "w500" + x.d.poster_path,
          stills: backs, trailer: vid ? vid.key : null
        };
      }
      btn.textContent = "담김";
      libSave();
      syncSearch();
      if ($("remember") && $("remember").checked) {
        Store.set("tmdb-media", JSON.stringify({ v: CACHE_VER, list: mediaList() }));
      }
      libRefresh(); reloadAll();
      qlog("<b>" + f.ko + "</b> 을 서재에 넣었습니다. 서재 " + APP.library.length + "편.");
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = "담기";
      qlog(explain(e, a));
    });
  }

  function mediaList() {
    return Object.keys(APP.media).map(function (k) { return APP.media[k]; });
  }

  /* ══════════ 기록 가져오기 ══════════ */

  /* 따옴표 안에 쉼표와 줄바꿈이 들어 있어서, 한 글자씩 읽어야 안전합니다.
     왓챠피디아 내보내기는 코멘트에 줄바꿈이 그대로 들어갑니다. */
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else q = false;
        } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
  }

  /* 왓챠피디아와 레터박스는 열 이름이 다릅니다. 헤더를 보고 갈라냅니다. */
  function readRows(rows) {
    if (!rows.length) return { kind: null, items: [] };
    var head = rows[0].map(function (x) { return x.trim().toLowerCase(); });
    var ix = {};
    head.forEach(function (h, i) { ix[h] = i; });

    var kind = null;
    if ("title" in ix && "watchedat" in ix) kind = "왓챠피디아";
    else if ("name" in ix && ("letterboxd uri" in ix || "letterboxd url" in ix)) kind = "레터박스";
    else if ("title" in ix || "name" in ix) kind = "일반";
    if (!kind) return { kind: null, items: [] };

    var body = rows.slice(1);
    var items = [];
    body.forEach(function (r) {
      function g(k) { return (k in ix && r[ix[k]] !== undefined) ? String(r[ix[k]]).trim() : ""; }
      var type = g("type").toUpperCase();
      if (type === "TV") return;                       // TV 는 건너뜁니다
      var title = g("title") || g("name");
      if (!title) return;
      var rating = parseFloat(g("rating"));
      items.push({
        title: title,
        year: parseInt(g("year"), 10) || 0,
        score: isNaN(rating) ? 0 : Math.round(Math.max(0, Math.min(5, rating)) * 2) / 2,
        comment: g("review"),
        spoiler: g("spoiler").toLowerCase() === "true",
        at: (g("watchedat") || g("watched date") || g("date")).slice(0, 10),
        /* 왓챠피디아 내보내기에는 감독 이름이 들어 있습니다. 제목으로 못 찾을 때 씁니다. */
        directors: g("directors").split(",").map(function (x) { return x.trim(); })
                     .filter(Boolean)
      });
    });
    return { kind: kind, items: items };
  }

  var CAP = 300;                                        // 한 번에 처리할 최대 편수

  /* ── 제목으로 못 찾을 때를 위한 도우미 ──
     왓챠피디아 제목은 TMDB 와 다른 경우가 많습니다.
       · "화양연화 특별판", "클리프행어 리마스터드" — 판본 꼬리표가 붙음
       · "엔딩 노트" ↔ "엔딩노트" — 띄어쓰기가 다름
       · "셀린느와 줄리…" ↔ "셀린과 줄리…" — 외래어 표기가 다름
       · TMDB 에 한국어 제목이 아예 없음
     그래서 제목을 여러 모양으로 바꿔 보고, 그래도 안 되면 감독 + 연도로 찾습니다. */
  var EDITION_RE = /(디지털\s*)?(리마스터(드|링)?|특별판|감독판|디렉터스\s*컷|완전판|확장판|무삭제판|재개봉|기념판|\d+\s*주년(\s*기념)?|4K|IMAX|아이맥스|UHD)/gi;

  function esc(x) {
    return String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* 검색어 후보. yearOnly 는 너무 짧아져 엉뚱한 영화가 걸릴 수 있어 연도로 확인할 때만 씁니다. */
  function titleVariants(t) {
    var out = [], seen = {};
    function add(x, yearOnly) {
      x = String(x || "").replace(/\s+/g, " ").trim();
      if (!x || seen[x]) return;
      seen[x] = 1;
      out.push({ q: x, yearOnly: !!yearOnly });
    }
    add(t);
    var c = String(t || "").replace(/[\(\[（【][^\)\]）】]*[\)\]）】]/g, " ")
                           .replace(EDITION_RE, " ").replace(/[\s\-–—:：]+$/, "");
    add(c);
    add(c.replace(/\s+/g, ""));
    var parts = c.split(/\s*[:：]\s*|\s+[-–—]\s+/);
    if (parts.length > 1) add(parts[0], true);
    return out;
  }

  /* 두 제목이 글자 단위로 얼마나 겹치는지 (0~1) */
  function dice(x, y) {
    x = normT(x); y = normT(y);
    if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;
    var A = {}, B = {}, i, k, n = 0, ka = 0, kb = 0;
    for (i = 0; i < x.length - 1; i++) A[x.substr(i, 2)] = 1;
    for (i = 0; i < y.length - 1; i++) B[y.substr(i, 2)] = 1;
    for (k in A) { ka++; if (B[k]) n++; }
    for (k in B) kb++;
    return 2 * n / (ka + kb);
  }

  /* 감독 이름으로 TMDB 인물을 찾고, 그 감독의 연출작 중 연도가 맞는 영화들을 모읍니다. */
  function directorFilms(it, a) {
    var names = (it.directors || []).slice(0, 3), pool = {};
    return names.reduce(function (p, name) {
      return p.then(function () {
        return retry(function () {
          return tmdb("/search/person", a, "&query=" + encodeURIComponent(name));
        }, 2).then(function (r) {
          var all = r.results || [];
          var ppl = all.filter(function (x) { return x.known_for_department === "Directing"; });
          ppl = (ppl.length ? ppl : all).slice(0, 3);
          return Promise.all(ppl.map(function (pp) {
            return retry(function () {
              return tmdb("/person/" + pp.id + "/movie_credits", a, "");
            }, 2).then(function (c) {
              (c.crew || []).forEach(function (m) { if (m.job === "Director") pool[m.id] = m; });
            }, function () {});
          }));
        }, function () {});
      });
    }, Promise.resolve()).then(function () {
      return Object.keys(pool).map(function (k) { return pool[k]; });
    });
  }

  /* 감독 + 연도로 한 편을 고릅니다. 연도가 1년 안쪽으로 맞아야 하고,
     같은 조건이 여럿이면 제목이 더 닮은 쪽을 고릅니다. */
  function byDirector(it, a) {
    if (!it.year || !(it.directors || []).length) return Promise.resolve(null);
    return directorFilms(it, a).then(function (list) {
      var best = null, bs = -1e9;
      list.forEach(function (m) {
        var y = parseInt(String(m.release_date || "").slice(0, 4), 10) || 0;
        if (!y) return;
        var gap = Math.abs(y - it.year);
        var sim = Math.max(dice(it.title, m.title), dice(it.title, m.original_title));
        if (gap > 2 || (gap === 2 && sim < 0.3)) return;
        var sc = (gap === 0 ? 10 : (gap === 1 ? 6 : 2)) + sim * 8 + Math.min((m.vote_count || 0) / 500, 3);
        if (sc > bs) { bs = sc; best = m; }
      });
      if (best) best._how = "감독+연도";
      return best;
    });
  }

  /* 제목 변형 → 감독+연도 순으로 찾습니다. 첫 두 단계는 예전과 같습니다. */
  function findMovie(it, a) {
    var steps = [];
    titleVariants(it.title).forEach(function (v) {
      if (it.year) steps.push({ q: v.q, y: it.year });
      if (!v.yearOnly) steps.push({ q: v.q, y: null });
    });
    var i = 0;
    function next() {
      if (i >= steps.length) return Promise.resolve(null);
      var st = steps[i], first = (i === 0 || i === 1);
      i++;
      return search(st.q, st.y, a).then(function (h) {
        if (h) { h._how = first ? "제목" : "제목 변형"; return h; }
        return next();
      });
    }
    return next().then(function (h) { return h || byDirector(it, a); });
  }

  /* 직접 고르기용 후보. 제목 변형 검색 + 감독 연출작을 합쳐 점수순으로 돌려줍니다. */
  function candidatesFor(it, a, typed) {
    var pool = {};
    function add(h, q, bonus) {
      if (!h || !h.id) return;
      var sc = scoreHit(h, q, it.year) + (bonus || 0) +
               Math.max(dice(q, h.title), dice(q, h.original_title)) * 6;
      if (!pool[h.id] || sc > pool[h.id].sc) pool[h.id] = { h: h, sc: sc };
    }
    var m = typed && (/\/movie\/(\d+)/.exec(typed) || /^\s*(\d{2,9})\s*$/.exec(typed));
    if (m) {
      return retry(function () { return tmdb("/movie/" + m[1], a, ""); }, 2)
        .then(function (d) { return [d]; }, function () { return []; });
    }
    var qs = typed ? [typed] : titleVariants(it.title).map(function (v) { return v.q; });
    return qs.reduce(function (p, q) {
      return p.then(function () {
        return retry(function () {
          return tmdb("/search/movie", a, "&query=" + encodeURIComponent(q));
        }, 2).then(function (r) {
          (r.results || []).slice(0, 6).forEach(function (h) { add(h, q, 0); });
        }, function () {});
      });
    }, Promise.resolve()).then(function () {
      if (typed || !it.year) return;
      return directorFilms(it, a).then(function (list) {
        list.forEach(function (h) {
          var y = parseInt(String(h.release_date || "").slice(0, 4), 10) || 0;
          if (y && Math.abs(y - it.year) <= 3) add(h, it.title, 8);
        });
      });
    }).then(function () {
      return Object.keys(pool).map(function (k) { return pool[k]; })
        .sort(function (x, y) { return y.sc - x.sc; }).slice(0, 8)
        .map(function (e) { return e.h; });
    });
  }

  /* 가져온 별점·코멘트를 작품에 붙이고 저장합니다. */
  function applyRecord(it, f) {
    var r = APP.rec(f.id);
    if (it.score) r.score = it.score;
    if (it.comment) { r.comment = it.comment; r.spoiler = it.spoiler; }
    if (it.at) r.at = it.at;
    if (it.score || it.comment) r.status = "봤어요";
    APP.persist(f.id);                 // 서버(또는 이 브라우저)에 저장합니다
  }

  var imp = { ok: 0, total: 0, fails: [], guessed: [], kind: "" };

  function impSummary() {
    var left = imp.fails.filter(Boolean).length;
    $("impState").textContent = imp.ok + "편 가져옴";
    $("impLog").innerHTML = "<b>" + imp.ok + "편</b>을 서재에 담고 별점·코멘트를 옮겼습니다." +
      (left ? " " + left + "편은 TMDB 에서 찾지 못했습니다. 아래에서 <b>직접 찾기</b>로 고를 수 있습니다." : "");
  }

  function impRender() {
    var html = "";
    var g = imp.guessed;
    if (g.length) {
      html += "<b>감독 + 연도로 맞춘 작품 " + g.length + "편</b> — 맞는지 확인해 주세요" +
        g.slice(0, 40).map(function (x) {
          return '<div class="improw"><span class="t">' + esc(x.title) + '</span>' +
                 '<span class="s">' + esc(x.matched) + "</span></div>";
        }).join("");
    }
    var left = imp.fails.map(function (it, i) { return it ? i : -1; }).filter(function (i) { return i >= 0; });
    if (left.length) {
      html += '<div style="margin-top:' + (g.length ? 14 : 0) + 'px"><b>못 찾은 작품</b></div>' +
        left.slice(0, 60).map(function (i) {
          var it = imp.fails[i];
          return '<div class="improw" id="impRow-' + i + '"><span class="t">' + esc(it.title) +
                 (it.year ? " · " + it.year : "") +
                 (it.directors.length ? " · " + esc(it.directors[0]) : "") + "</span>" +
                 '<span class="s"><button class="mini" data-find="' + i + '">직접 찾기</button></span></div>' +
                 '<div class="impfind" id="impFind-' + i + '" hidden></div>';
        }).join("") +
        (left.length > 60 ? '<div class="improw"><span class="t">… 외 ' + (left.length - 60) + "편</span></div>" : "");
    }
    $("impOut").innerHTML = html;
  }

  function runImport(text) {
    if (!APP.requireLogin("기록 가져오기")) return;
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    if (key.length < 20) {
      $("impLog").innerHTML = "먼저 아래 <b>TMDB 연결</b>에서 키를 넣어주세요. 제목을 맞추는 데 필요합니다.";
      return;
    }
    var parsed = readRows(parseCSV(text));
    if (!parsed.kind || !parsed.items.length) {
      $("impLog").innerHTML = "형식을 알아보지 못했습니다. 첫 줄에 열 이름이 있는 CSV 여야 합니다.";
      return;
    }

    var a = auth(key);
    var all = parsed.items, items = all.slice(0, CAP), done = 0;
    imp = { ok: 0, total: all.length, fails: [], guessed: [], kind: parsed.kind };
    $("impGo").disabled = true;
    $("impOut").innerHTML = "";
    $("impLog").innerHTML = "<b>" + parsed.kind + "</b> 형식 · " + all.length + "편을 읽었습니다" +
      (all.length > CAP ? " (이번에는 앞 " + CAP + "편만 처리합니다)" : "") + ". 맞추는 중…";

    function one(it) {
      return findMovie(it, a)
        .then(function (h) {
          if (!h) { imp.fails.push(it); return; }
          return APP.addByTmdbId(h.id).then(function (f) {
            applyRecord(it, f);
            imp.ok++;
            if (h._how === "감독+연도") {
              imp.guessed.push({ title: it.title,
                matched: (f.ko || "") + " (" + (f.year || "") + ")" });
            }
          });
        })
        .catch(function () { imp.fails.push(it); });
    }

    var queue = items.slice();
    function worker() {
      var it = queue.shift();
      if (!it) return Promise.resolve();
      return one(it).then(function () {
        done++;
        $("impFill").style.width = (done / items.length * 100) + "%";
        if (done % 5 === 0 || done === items.length) {
          $("impLog").innerHTML = "맞추는 중… <b>" + done + " / " + items.length + "</b>편";
        }
        return new Promise(function (go) { setTimeout(go, 130); }).then(worker);
      });
    }

    Promise.all([worker(), worker(), worker()]).then(function () {
      saveMediaDebounced(true);
      APP.notify();
      libSave(); libRefresh(); reloadAll();
      try { renderMobileHome(); } catch (e) {}
      $("impGo").disabled = false;
      impSummary();
      impRender();
      if (all.length > CAP) {
        $("impOut").innerHTML += '<p class="hint">남은 ' + (all.length - CAP) +
          "편은 CSV 에서 처리한 줄을 지우고 다시 넣으면 이어서 가져옵니다.</p>";
      }
    });
  }

  /* ── 못 찾은 작품을 직접 고르기 ── */
  function candHTML(list, i) {
    if (!list.length) return '<div class="hint">후보가 없습니다. 위 칸에 영어 제목이나 TMDB 주소를 넣어 보세요.</div>';
    return '<div class="cands">' + list.map(function (h) {
      var y = String(h.release_date || "").slice(0, 4);
      return '<button class="cand" data-pick="' + h.id + '" data-fi="' + i + '">' +
        (h.poster_path ? '<img src="https://image.tmdb.org/t/p/w92' + h.poster_path + '" alt="">' : "<img alt=\"\">") +
        '<span class="m"><b>' + esc(h.title || h.original_title) + "</b>" + (y ? " (" + y + ")" : "") +
        "<small>" + esc(h.original_title || "") + "</small></span></button>";
    }).join("") + "</div>";
  }

  function openFind(i, typed) {
    var box = $("impFind-" + i), it = imp.fails[i];
    if (!box || !it) return;
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    var a = auth(key);
    if (box.hidden || typed !== undefined) {
      var prev = box.querySelector("input");
      var val = typed !== undefined ? typed : (prev ? prev.value : it.title);
      box.hidden = false;
      box.innerHTML = '<div class="row"><input type="text" value="' + esc(val) +
        '" placeholder="제목 · TMDB 주소 · TMDB 번호" data-q="' + i + '">' +
        '<button class="mini" data-go="' + i + '">검색</button></div><div class="res hint">찾는 중…</div>';
      candidatesFor(it, a, typed && typed.trim() ? typed : null).then(function (list) {
        box.querySelector(".res").innerHTML = candHTML(list, i);
        box.querySelector(".res").classList.remove("hint");
      }).catch(function () {
        box.querySelector(".res").innerHTML = "검색하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
      });
    } else {
      box.hidden = true;
    }
  }

  function pickCand(i, tmdbId, btn) {
    var it = imp.fails[i];
    if (!it) return;
    btn.disabled = true;
    APP.addByTmdbId(tmdbId).then(function (f) {
      applyRecord(it, f);
      imp.ok++;
      imp.fails[i] = null;
      var row = $("impRow-" + i), box = $("impFind-" + i);
      if (row) row.innerHTML = '<span class="t">' + esc(it.title) + '</span><span class="s">담았습니다 → ' +
        esc((f.ko || "") + " (" + (f.year || "") + ")") + "</span>";
      if (box) box.parentNode.removeChild(box);
      libSave(); libRefresh(); APP.notify(); reloadAll();
      impSummary();
    }).catch(function () {
      btn.disabled = false;
      btn.insertAdjacentHTML("afterend", '<span class="hint"> 담지 못했습니다</span>');
    });
  }

  $("impOut").addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("button") : null;
    if (!t) return;
    if (t.hasAttribute("data-find")) openFind(+t.getAttribute("data-find"));
    else if (t.hasAttribute("data-go")) {
      var i = +t.getAttribute("data-go"), inp = $("impFind-" + i).querySelector("input");
      openFind(i, inp ? inp.value : "");
    } else if (t.hasAttribute("data-pick")) {
      pickCand(+t.getAttribute("data-fi"), +t.getAttribute("data-pick"), t);
    }
  });
  $("impOut").addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || !e.target.hasAttribute || !e.target.hasAttribute("data-q")) return;
    e.preventDefault();
    openFind(+e.target.getAttribute("data-q"), e.target.value);
  });

  $("impFile").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      $("impText").value = String(fr.result).slice(0, 400000);
      $("impLog").innerHTML = "<b>" + f.name + "</b> 을 읽었습니다. <b>가져오기</b>를 누르세요.";
    };
    fr.readAsText(f, "utf-8");
  });

  $("impGo").addEventListener("click", function () {
    var t = $("impText").value.trim();
    if (!t) { $("impLog").innerHTML = "CSV 파일을 고르거나 내용을 붙여넣어 주세요."; return; }
    runImport(t);
  });

  /* ── 지금 어디서 돌고 있는지 스스로 알려줍니다 ── */
  (function envCheck() {
    var embedded = false;
    try { embedded = (window.top !== window.self); } catch (e) { embedded = true; }
    var proto = location.protocol;
    var bits = [];
    bits.push("실행 위치 <code>" + proto + "</code>");
    bits.push(embedded ? "다른 페이지 <b>안에 끼워진 상태</b>" : "독립 창");

    if (embedded) {
      $("env").innerHTML = '<div class="bad"><b>이 페이지가 다른 창 안에 끼워져 실행되고 있습니다.</b> ' +
        "이런 환경에서는 TMDB 로 나가는 요청이 차단되는 경우가 많습니다. " +
        "브라우저 주소창에 직접 넣으면 JSON 이 보이는데 여기서는 안 되는 이유가 이것입니다." +
        "<br><b>해결</b> — 파일을 내려받아 Chrome 에서 <b>직접</b> 열어보세요. " +
        "그래도 막히면 아래 <b>받아온 정보를 붙여넣기</b>를 쓰시면 됩니다." +
        "<br><span style='opacity:.75'>" + bits.join(" · ") + "</span></div>";
    } else if (proto === "file:") {
      $("env").innerHTML = '<div class="good">' + bits.join(" · ") +
        " — 내려받은 파일을 직접 열었습니다. 이 상태면 요청이 정상적으로 나갑니다.</div>";
    } else {
      $("env").innerHTML = '<div class="good">' + bits.join(" · ") + "</div>";
    }
  })();

  /* ── 붙여넣기로 채우기 ── */
  $("usepaste").addEventListener("click", function () {
    var raw = $("paste").value.trim();
    if (!raw) { log("붙여넣을 내용이 없습니다."); return; }
    var list;
    try {
      var o = JSON.parse(raw);
      list = Array.isArray(o) ? o : (o && o.list);
      if (!Array.isArray(list)) throw new Error("배열이 아닙니다");
    } catch (e) {
      $("misses").innerHTML = '<div class="bad"><b>읽지 못했습니다.</b> ' + e.message +
        "<br>media.json 의 내용을 <b>전체</b> 복사해 붙여넣어 주세요. <code>[</code> 로 시작해야 합니다.</div>";
      return;
    }
    apply(list, true);
    if ($("remember").checked) {
      Store.set("tmdb-media", JSON.stringify({ v: CACHE_VER, list: list }));
    }
  });

  /* ── 서재는 로그인 확인(APP.boot) 후 해당 계정 전용으로만 불러옵니다. ── */
  APP.library = [];
  libRefresh();
  bootKey();

  /* ── 시작할 때: 파일에 적힌 키 → 저장된 캐시 → 저장된 키 순으로 ── */
  (function () {
    /* 파일에 심어둔 API 키를 즉시 채워 첫 로딩부터 바로 연결되게 합니다. */
    var hardT = (MY_TMDB_KEY || "").trim();
    var hardO = (MY_OMDB_KEY || "").trim();
    if (hardO.length >= 6 && $("omdb")) $("omdb").value = hardO;
    if (hardT.length >= 20 && $("key")) {
      if (hardT !== TMDB_PROXY_SENTINEL) $("key").value = hardT;
      APP.keysBaked = true;
      var hk = $("hook"), ob = document.getElementById("openHook"), mh = document.getElementById("mActHook");
      if (hk) hk.style.display = "none";
      if (ob) ob.style.display = "none";
      if (mh) mh.style.display = "none";
    }
    /* 파일에 심어둔 CSV 가 있으면 그것을 먼저 씁니다. */
    if ((MY_KOBIS_KEY || "").trim()) APP.kobisKey = MY_KOBIS_KEY.trim();
    var hc = (MY_CINEMA_CSV || "").trim(), hs = (MY_SCHEDULE_CSV || "").trim();
    if (hc) APP.savedCSV.cinema = hc;
    if (hs) APP.savedCSV.schedule = hs;
  })();

  function bootKey() {
    if (Store.where) $("storeWhere").textContent = Store.where;
    else {
      $("remember").checked = false; $("remember").disabled = true;
      $("storeWhere").textContent = "저장 불가한 환경";
    }

    var hardO = (MY_OMDB_KEY || "").trim();
    if (hardO.length >= 6) $("omdb").value = hardO;
    Store.get("crit").then(function (raw) {
      try {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === "object") {
          Object.keys(saved).forEach(function (k) { if (!APP.crit[k]) APP.crit[k] = saved[k]; });
        }
      } catch (e) {}
    });

    var hard = (MY_TMDB_KEY || "").trim();
    if (hard.length >= 20) {
      if (hard !== TMDB_PROXY_SENTINEL) $("key").value = hard;
      APP.keysBaked = true;

      /* 키가 파일에 심어져 있으면 넣을 일이 없습니다.
         연결 패널과 그 버튼을 아예 감춥니다. */
      var hk = $("hook"), ob = document.getElementById("openHook"), mh = document.getElementById("mActHook");
      if (hk) hk.style.display = "none";
      if (ob) ob.style.display = "none";
      if (mh) mh.style.display = "none";

      /* 저장된 포스터 정보가 있으면 TMDB 를 다시 부르지 않고 그걸 씁니다.
         (예전에는 열 때마다 36편을 처음부터 다시 받아서 '포스터를 불러오는 중'이 매번 떴습니다.)
         저장된 게 없을 때만 TMDB 에서 받습니다. */
      Store.get("tmdb-media").then(function (raw) {
        var cached = null;
        try { var o = JSON.parse(raw); if (o && o.v === CACHE_VER) cached = o.list; } catch (e) {}
        if (cached && cached.length) {
          apply(cached, true);
          try { schedulePrefetch(); } catch (e) {}
          return;
        }
        // 홈 첫 화면 포스터·큐레이션 로딩을 방해하지 않도록 36편 기본 미디어 백필은 유휴 시점으로 지연
        setTimeout(function () {
          var kick = function () {
            log("파일에 적어둔 키를 씁니다. 불러오는 중…");
            run(hard, true);
          };
          if (typeof requestIdleCallback === "function") requestIdleCallback(kick, { timeout: 3000 });
          else kick();
        }, 3600);
      });
      return;
    }

    Store.get("omdb-key").then(function (k) { if (k) $("omdb").value = k; });
    Store.get("kobis-key").then(function (k) { if (k) APP.kobisKey = k; });
    ["cinema", "schedule"].forEach(function (k) {
      Store.get("csv-" + k).then(function (v) { if (v) APP.savedCSV[k] = v; });
    });
    Store.get("crit").then(function (raw) {
      try { APP.crit = JSON.parse(raw) || {}; } catch (e) { APP.crit = {}; }
    });

    Store.get("tmdb-media").then(function (raw) {
      var cached = null;
      try { var o = JSON.parse(raw); if (o && o.v === CACHE_VER) cached = o.list; } catch (e) {}
      if (cached && cached.length) {
        apply(cached, true);
        Store.get("tmdb-key").then(function (k) { if (k) $("key").value = k; });
        return;
      }
      Store.get("tmdb-key").then(function (k) {
        if (k && k.length >= 20) {
          $("key").value = k;
          log("저장해둔 키를 찾았습니다. 불러오는 중…");
          run(k, true);
        } else {
          log(Store.where
            ? "키는 <b>" + Store.where + "</b>에만 저장되고, 요청은 TMDB 서버로만 갑니다."
            : "이 환경에서는 키를 저장할 수 없어 이번 화면에서만 유지됩니다. 파일 상단의 MY_TMDB_KEY 에 적어두는 방법이 있습니다.");
        }
      });
    });
  }

  function syncPanelsVisibility() {
    var pn = document.querySelector(".panels");
    if (!pn) return;
    var hasOpen = !!pn.querySelector("details[open]");
    var kNow = (typeof current === "string" && current) ? current : "mhome";
    var hideByTab = (kNow === "board" || kNow === "mhome" || (typeof isMobileUI === "function" && isMobileUI() && kNow !== "mypage"));
    pn.hidden = !hasOpen && hideByTab;
  }

  function toggleDrawer(detId, btnId) {
    if (detId === "imp" && !APP.requireLogin("기록 가져오기")) return;
    var d = document.getElementById(detId);
    if (!d) return;
    var willOpen = !d.open;
    if (willOpen) {
      if (typeof window.__resetMobileOverlays === "function") window.__resetMobileOverlays();
      else {
        var _sv = document.getElementById("msectview"), _dv = document.getElementById("mdetail"), _cm = document.getElementById("cinemaModal");
        if (_sv) _sv.hidden = true;
        if (_dv) _dv.hidden = true;
        if (_cm) _cm.hidden = true;
      }
      /* 다른 열린 서랍이 있으면 닫고, .panels 를 먼저 보이게 합니다. */
      Array.prototype.forEach.call(document.querySelectorAll(".panels details[open]"), function (other) {
        if (other !== d) other.open = false;
      });
      var pn = document.querySelector(".panels");
      if (pn) pn.hidden = false;
    }
    d.open = willOpen;
    syncPanelsVisibility();
    var b = btnId ? document.getElementById(btnId) : null;
    if (b) b.dataset.open = d.open ? "1" : "0";
    if (d.open) {
      setTimeout(function () {
        try { d.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
      }, 20);
    }
  }

  [["openLib", "lib"], ["openImp", "imp"], ["openHook", "hook"]].forEach(function (x) {
    var b = document.getElementById(x[0]), d = document.getElementById(x[1]);
    if (d) {
      d.addEventListener("toggle", function () {
        if (b) b.dataset.open = d.open ? "1" : "0";
        syncPanelsVisibility();
      });
    }
    if (!b || !d) return;
    b.addEventListener("click", function () {
      toggleDrawer(x[1], x[0]);
    });
  });

  /* ── 순수 컬러 테마 (마크·폰트 변경 없음, 색감만 전환) ── */
  var COLOR_THEMES = [
    { id: "dark",     name: "다크",           mode: "dark",  bg: "#0B0B0D",                                            dot: "#F5F5F7", bar: "#000000" },
    { id: "light",    name: "라이트",         mode: "light", bg: "#F4F4F6",                                            dot: "#141416", bar: "#f5f5f7" },
    { id: "burgundy", name: "리퀴드 레드",     mode: "light", bg: "linear-gradient(135deg,#FFF0F5 0%,#FF7AA2 55%,#FF375F 100%)", dot: "#FF2D5F", bar: "#FDEFF3" },
    { id: "navy",     name: "리퀴드 블루",     mode: "light", bg: "linear-gradient(135deg,#EBF6FF 0%,#66C7FF 55%,#007AFF 100%)", dot: "#007AFF", bar: "#EAF4FF" },
    { id: "forest",   name: "리퀴드 에메랄드", mode: "light", bg: "linear-gradient(135deg,#EBFCF4 0%,#63E6B4 55%,#10B96B 100%)", dot: "#10B96B", bar: "#EBFBF3" },
    { id: "espresso", name: "리퀴드 앰버",     mode: "light", bg: "linear-gradient(135deg,#FFF8EC 0%,#FFD07A 55%,#F59E0B 100%)", dot: "#E8820C", bar: "#FDF6EB" }
  ];
  var COLOR_THEME_MAP = {};
  COLOR_THEMES.forEach(function (t) { COLOR_THEME_MAP[t.id] = t; });

  var THEME = document.documentElement.getAttribute("data-theme") || "dark";
  if (!COLOR_THEME_MAP[THEME]) THEME = "dark";
  var MODE = COLOR_THEME_MAP[THEME].mode;

  var IS_SAMSUNG_BROWSER = /SamsungBrowser/i.test(navigator.userAgent || "");

  function tellMode(f) {
    try {
      f.style.colorScheme = (MODE === "light" ? "only light" : "only dark");
      f.contentWindow.postMessage({ tag: "proto-mode", mode: MODE, theme: THEME }, "*");
    } catch (e) {}
  }

  function applyTheme(tid, quiet) {
    if (tid === "liquid") tid = "light";
    else if (tid === "liquid_dark") tid = "navy";
    var spec = COLOR_THEME_MAP[tid] || COLOR_THEME_MAP.dark;
    THEME = spec.id;
    MODE = spec.mode;
    var cs = (MODE === "light") ? "only light" : "only dark";
    document.documentElement.setAttribute("data-theme", THEME);
    document.documentElement.setAttribute("data-mode", MODE);
    document.documentElement.style.colorScheme = cs;
    try {
      var mt = document.querySelector('meta[name="theme-color"]');
      if (mt) mt.setAttribute("content", spec.bar);
      var mc = document.querySelector('meta[name="color-scheme"]');
      if (mc) mc.setAttribute("content", cs);
    } catch (e) {}
    var thHint = document.getElementById("themeHint");
    if (thHint) {
      if (IS_SAMSUNG_BROWSER && MODE === "light") {
        thHint.textContent = "삼성 인터넷 '어둡게 보기'가 켜져 있으면 라이트 모드가 자동 반전됩니다. 브라우저 메뉴에서 '밝게 보기'를 선택해 주세요.";
        thHint.hidden = false;
      } else {
        thHint.hidden = true;
      }
    }
    var lbl = document.getElementById("themeBtnLbl");
    if (lbl) lbl.textContent = (THEME === "dark" || THEME === "light") ? "테마" : spec.name;
    var grid = document.getElementById("themeGrid");
    if (grid) {
      Array.prototype.forEach.call(grid.querySelectorAll(".th-opt"), function (el) {
        el.setAttribute("aria-checked", el.getAttribute("data-th") === THEME ? "true" : "false");
      });
    }
    KEYS.forEach(function (k) { if (made[k]) tellMode(made[k]); });
    if (!quiet) {
      try { localStorage.setItem("fa-color-theme", THEME); } catch (e) {}
      Store.set("fa-color-theme", THEME);
      Store.set("mode", MODE);
    }
  }

  function applyMode(m, quiet) {
    applyTheme(m === "light" ? "light" : "dark", quiet);
  }

  (function () {
    var pop = document.getElementById("themePop");
    var grid = document.getElementById("themeGrid");
    var btnPc = document.getElementById("themeBtn");
    var btnMob = document.getElementById("mThemeBtn");

    if (grid) {
      grid.innerHTML = COLOR_THEMES.map(function (t) {
        return '<button type="button" class="th-opt" role="radio" data-th="' + t.id + '" aria-checked="' + (t.id === THEME ? 'true' : 'false') + '">' +
          '<span class="th-sw" style="background:' + t.bg + '"><i style="background:' + t.dot + '"></i></span>' +
          '<strong>' + t.name + '</strong>' +
        '</button>';
      }).join("");
      grid.addEventListener("click", function (ev) {
        var x = ev.target.closest && ev.target.closest("[data-th]");
        if (!x) return;
        applyTheme(x.getAttribute("data-th"), false);
        closeThemePop();
      });
    }

    function setExpanded(on) {
      if (btnPc) btnPc.setAttribute("aria-expanded", on ? "true" : "false");
      if (btnMob) btnMob.setAttribute("aria-expanded", on ? "true" : "false");
    }
    function closeThemePop() {
      if (pop) pop.hidden = true;
      setExpanded(false);
    }
    function toggleThemePop(anchor) {
      if (!pop) return;
      if (!pop.hidden) { closeThemePop(); return; }
      if (window.innerWidth > 760 && anchor) {
        var r = anchor.getBoundingClientRect();
        var zm = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
        var vw = window.innerWidth / zm;
        var left = Math.min(vw - 304, Math.max(12, (r.right / zm) - 288));
        pop.style.top = Math.round((r.bottom / zm) + 10) + "px";
        pop.style.left = Math.round(left) + "px";
        pop.style.right = "auto";
        pop.style.bottom = "auto";
      } else {
        pop.style.top = ""; pop.style.left = ""; pop.style.right = ""; pop.style.bottom = "";
      }
      pop.hidden = false;
      setExpanded(true);
    }

    if (btnPc) btnPc.addEventListener("click", function (ev) { ev.stopPropagation(); toggleThemePop(btnPc); });
    if (btnMob) btnMob.addEventListener("click", function (ev) { ev.stopPropagation(); toggleThemePop(btnMob); });
    document.addEventListener("click", function (ev) {
      if (!pop || pop.hidden) return;
      if (pop.contains(ev.target) || (btnPc && btnPc.contains(ev.target)) || (btnMob && btnMob.contains(ev.target))) return;
      closeThemePop();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && pop && !pop.hidden) closeThemePop();
    });

    try { localStorage.removeItem("fa-theme"); } catch (e) {}
    Store.get("fa-color-theme").then(function (t) {
      if (t && COLOR_THEME_MAP[t]) { applyTheme(t, true); return; }
      return Store.get("mode").then(function (m) { applyTheme(m === "light" ? "light" : "dark", true); });
    }).catch(function () { applyTheme(THEME, true); });
  })();

  var KEYS = ["rate", "mypage", "shelf", "record", "collage", "zine", "taste", "collection", "tasting", "bedtime", "atlas", "alchemy", "calendar", "biff", "cinema", "seatview", "together", "quiz", "shop", "board"];
  var frame = document.getElementById("frame");
  var made = {}, current = KEYS[0];

  function rebuild(k) {
    var f = made[k];
    if (!f) return;
    var hidden = f.hidden;
    f.remove();
    delete made[k];
    var n = build(k);
    n.hidden = hidden;
  }

  var IFRAME_IOS_INJECT =
    "<link rel=\"stylesheet\" crossorigin href=\"https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css\" media=\"print\" onload=\"this.media='all'\">" +
    "<style>" +
    ":root{--sans:\"Pretendard Variable\",Pretendard,-apple-system,BlinkMacSystemFont,\"Apple SD Gothic Neo\",\"Noto Sans KR\",system-ui,sans-serif !important;}" +
    "body,button,input,select,textarea{font-family:\"Pretendard Variable\",Pretendard,-apple-system,BlinkMacSystemFont,\"Apple SD Gothic Neo\",\"Noto Sans KR\",system-ui,sans-serif;letter-spacing:-.015em;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;}" +
    "html{color-scheme:only dark !important;}" +
    "html[data-mode=\"light\"]{color-scheme:only light !important;}" +
    "html,body{background:transparent !important;}" +
    "::-webkit-scrollbar{width:7px;height:7px}" +
    "::-webkit-scrollbar-track{background:transparent}" +
    "::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:999px}" +
    "html[data-mode=\"light\"] ::-webkit-scrollbar-thumb{background:rgba(0,0,0,.18)}" +
    "html,body,button,a,[role=button]{-webkit-tap-highlight-color:transparent !important;}" +
    "button,a,[role=button]{touch-action:manipulation;}" +
    "button:focus:not(:focus-visible){outline:none;}" +
    "button:not(.case):not(.spine):not(.st):not(.tape):not(.fr-dd-opt):not(.fr-dd-btn):not(.hit):not(.seat){transition:transform .14s cubic-bezier(.22,1,.36,1),opacity .12s ease,background-color .14s ease,border-color .14s ease,color .14s ease !important;}" +
    "button:not(:disabled):not(.case):not(.spine):not(.st):not(.tape):not(.fr-dd-opt):not(.fr-dd-btn):not(.hit):not(.seat):active,button.is-pressed:not(:disabled):not(.case):not(.spine):not(.st):not(.tape):not(.fr-dd-opt):not(.fr-dd-btn):not(.hit):not(.seat){transform:scale(.982) !important;opacity:.86;}" +
    "html[data-theme=\"burgundy\"]{--panel:rgba(255,255,255,.56) !important;--panel2:rgba(255,255,255,.72) !important;--panel3:rgba(255,244,248,.82) !important;--edge:rgba(255,255,255,.82) !important;--edge-hi:rgba(255,45,95,.55) !important;--lamp:#E82252 !important;--lamp-deep:#C41944 !important;--paper:#1E1016 !important;--mut:#5C3E4B !important;--dim:#856372 !important;--gold:#E82252 !important;--rose:#E82252 !important;--dd-bg:rgba(255,255,255,.74) !important;--dd-menu:rgba(255,250,252,.92) !important;--dd-border:rgba(255,255,255,.86) !important;--lg-rim:rgba(255,88,136,.26);}" +
    "html[data-theme=\"navy\"]{--panel:rgba(255,255,255,.56) !important;--panel2:rgba(255,255,255,.74) !important;--panel3:rgba(240,248,255,.84) !important;--edge:rgba(255,255,255,.84) !important;--edge-hi:rgba(0,122,255,.55) !important;--lamp:#007AFF !important;--lamp-deep:#005ECB !important;--paper:#0E1828 !important;--mut:#3B5474 !important;--dim:#627B9B !important;--gold:#007AFF !important;--rose:#007AFF !important;--dd-bg:rgba(255,255,255,.76) !important;--dd-menu:rgba(248,252,255,.94) !important;--dd-border:rgba(255,255,255,.88) !important;--lg-rim:rgba(10,132,255,.24);}" +
    "html[data-theme=\"forest\"]{--panel:rgba(255,255,255,.56) !important;--panel2:rgba(255,255,255,.72) !important;--panel3:rgba(240,253,247,.84) !important;--edge:rgba(255,255,255,.82) !important;--edge-hi:rgba(16,185,107,.55) !important;--lamp:#0DA665 !important;--lamp-deep:#0A824F !important;--paper:#0E2018 !important;--mut:#385B4C !important;--dim:#608273 !important;--gold:#0DA665 !important;--rose:#0DA665 !important;--dd-bg:rgba(255,255,255,.76) !important;--dd-menu:rgba(248,255,252,.94) !important;--dd-border:rgba(255,255,255,.86) !important;--lg-rim:rgba(24,188,112,.24);}" +
    "html[data-theme=\"espresso\"]{--panel:rgba(255,255,255,.58) !important;--panel2:rgba(255,255,255,.74) !important;--panel3:rgba(255,248,238,.84) !important;--edge:rgba(255,255,255,.84) !important;--edge-hi:rgba(232,130,12,.55) !important;--lamp:#D97706 !important;--lamp-deep:#B45309 !important;--paper:#22170D !important;--mut:#5E4834 !important;--dim:#866F5A !important;--gold:#D97706 !important;--rose:#D97706 !important;--dd-bg:rgba(255,255,255,.76) !important;--dd-menu:rgba(255,252,247,.94) !important;--dd-border:rgba(255,255,255,.88) !important;--lg-rim:rgba(236,144,24,.26);}" +
    "html[data-theme]:not([data-theme=\"dark\"]):not([data-theme=\"light\"]) :is(.box,.room,.hall-card,.code-bar,.icon-btn,.mob-hall-pick,.card,.post,.side,.sleeve,.done,.chipbtn,.fr-dd-btn,.fr-dd-menu,.empty){background:linear-gradient(155deg,rgba(255,255,255,.76) 0%,rgba(255,255,255,.46) 60%,rgba(255,255,255,.64) 100%) !important;-webkit-backdrop-filter:blur(24px) saturate(210%) brightness(1.06) !important;backdrop-filter:blur(24px) saturate(210%) brightness(1.06) !important;border-color:rgba(255,255,255,.82) !important;box-shadow:0 12px 30px -12px rgba(0,0,0,.12),inset 0 1.5px 1px rgba(255,255,255,.96),inset 0 -1px 1.5px var(--lg-rim,rgba(0,0,0,.06)) !important;}" +
    "</style>" +
    "<script>(function(){var p=null,sx=0,sy=0,st=0,pid=null,didClick=false;" +
    "document.addEventListener('click',function(){didClick=true;},true);" +
    "document.addEventListener('pointerdown',function(ev){" +
      "if(ev.pointerType==='mouse'&&ev.button!==0)return;" +
      "var b=ev.target&&ev.target.closest&&ev.target.closest('button,[role=button]');" +
      "if(!b||b.disabled||b.classList.contains('half')||b.classList.contains('full'))return;" +
      "if(p)p.classList.remove('is-pressed');" +
      "p=b;pid=ev.pointerId;sx=ev.clientX;sy=ev.clientY;st=Date.now();didClick=false;" +
      "b.classList.add('is-pressed');" +
    "},{passive:true});" +
    "document.addEventListener('pointermove',function(ev){" +
      "if(!p||ev.pointerId!==pid)return;" +
      "if(Math.hypot(ev.clientX-sx,ev.clientY-sy)>14){p.classList.remove('is-pressed');p=null;pid=null;}" +
    "},{passive:true});" +
    "document.addEventListener('pointerup',function(ev){" +
      "if(!p||ev.pointerId!==pid)return;" +
      "var el=p,moved=Math.hypot(ev.clientX-sx,ev.clientY-sy),dur=Date.now()-st;" +
      "p=null;pid=null;el.classList.remove('is-pressed');" +
      "if(ev.pointerType==='mouse'&&moved<=10&&dur<500&&el.isConnected&&!el.disabled){" +
        "var hit=document.elementFromPoint(ev.clientX,ev.clientY);" +
        "if(hit&&(hit===el||el.contains(hit))){" +
          "setTimeout(function(){if(!didClick&&el.isConnected&&!el.disabled){didClick=true;el.click();}},40);" +
        "}" +
      "}" +
    "},{passive:true});" +
    "function drop(){if(p){p.classList.remove('is-pressed');p=null;pid=null;}Array.prototype.forEach.call(document.querySelectorAll('.is-pressed'),function(x){x.classList.remove('is-pressed');});}" +
    "document.addEventListener('pointercancel',drop,{passive:true});" +
    "function _isEd(t){if(!t||!t.tagName)return false;var g=t.tagName.toUpperCase();return g==='INPUT'||g==='TEXTAREA'||!!t.isContentEditable;}" +
    "document.addEventListener('contextmenu',function(e){if(!_isEd(e.target))e.preventDefault();},true);" +
    "document.addEventListener('dragstart',function(e){var t=e.target;if(t&&t.tagName==='IMG'&&!(t.closest&&t.closest('[draggable=true]'))){e.preventDefault();}},true);" +
    "document.addEventListener('keydown',function(e){var k=(e.key||'').toLowerCase(),c=e.ctrlKey||e.metaKey,s=e.shiftKey,a=e.altKey;if(e.keyCode===123||k==='f12'||(c&&s&&(k==='i'||k==='j'||k==='c'||k==='k'))||(c&&a&&(k==='i'||k==='j'||k==='u'||k==='c'))||(c&&!s&&(k==='u'||k==='s'))){e.preventDefault();e.stopPropagation();return false;}},true);" +
    "window.addEventListener('blur',drop,{passive:true});" +
    "window.addEventListener('message',function(ev){var d=ev.data;if(d&&d.tag==='proto-mode'){if(d.mode){document.documentElement.setAttribute('data-mode',d.mode);var cs=(d.mode==='light'?'only light':'only dark');document.documentElement.style.colorScheme=cs;var mc=document.querySelector('meta[name=color-scheme]');if(mc)mc.setAttribute('content',cs);}if(d.theme)document.documentElement.setAttribute('data-theme',d.theme);}});" +
    "document.addEventListener('visibilitychange',drop,{passive:true});" +
    "})();<\/script>";

  var TAB_VER = "367";
  var _tabDocCache = {};
  var _tabDocProm = {};

  function loadTabDoc(k) {
    if (_tabDocCache[k]) return Promise.resolve(_tabDocCache[k]);
    var inlineEl = document.getElementById("src-" + k);
    if (inlineEl) {
      var inDoc = inlineEl.textContent.replace(/<\\\/script>/g, "<\/script>");
      _tabDocCache[k] = inDoc;
      return Promise.resolve(inDoc);
    }
    if (_tabDocProm[k]) return _tabDocProm[k];
    _tabDocProm[k] = fetch("/tabs/" + encodeURIComponent(k) + ".html?v=" + TAB_VER, { credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (txt) {
        _tabDocCache[k] = txt;
        delete _tabDocProm[k];
        return txt;
      })
      .catch(function (err) {
        delete _tabDocProm[k];
        throw err;
      });
    return _tabDocProm[k];
  }

  function _mountTabDoc(f, k, rawDoc) {
    if (!f || !f.isConnected || made[k] !== f) return;
    var cs = (MODE === "light") ? "only light" : "only dark";
    f.style.colorScheme = cs;
    var doc = String(rawDoc || "").replace(/<html\b(?![^>]*data-mode=)/i, '<html data-mode="' + MODE + '" data-theme="' + THEME + '" style="color-scheme:' + cs + '"');
    var csMeta = '<meta name="color-scheme" content="' + cs + '">';
    var baseTag = ((location.protocol === "http:" || location.protocol === "https:") && doc.indexOf("<base ") === -1)
      ? '<base href="' + location.origin + '/">'
      : '';
    // v356: 모든 20개 섹션 탭의 렌더링 차단 Google Fonts(Noto Sans KR 등) 동기 <link> 제거 (Pretendard 캐시 즉시 사용!)
    doc = doc.replace(/<link\b[^>]*href=["']https?:\/\/fonts\.googleapis\.com[^"']*["'][^>]*>/gi, "");
    if (baseTag && /<head\b[^>]*>/i.test(doc)) doc = doc.replace(/<head\b[^>]*>/i, function (m) { return m + baseTag; });
    var extraHead = csMeta + IFRAME_IOS_INJECT;
    if (k === "collage" && !(APP.me && APP.me.logged_in)) extraHead += GUEST_COLLAGE_BAR_INJECT;
    if (k === "alchemy") extraHead += ALCHEMY_PRESETS_INJECT;
    if (doc.indexOf("</head>") !== -1) doc = doc.replace("</head>", extraHead + "</head>");
    f.srcdoc = doc;
    setTimeout(function () { if (f.isConnected) tellMode(f); }, 120);
  }

  function build(k) {
    var f = document.createElement("iframe");
    f.title = k;
    f.setAttribute("data-k", k);
    f.setAttribute("allow", "geolocation");
    f.addEventListener("load", function () { tellMode(f); });
    frame.appendChild(f);
    made[k] = f;
    if (_tabDocCache[k]) {
      _mountTabDoc(f, k, _tabDocCache[k]);
    } else {
      loadTabDoc(k).then(function (txt) {
        _mountTabDoc(f, k, txt);
      }).catch(function () {
        if (f.isConnected && made[k] === f) {
          f.srcdoc = '<!DOCTYPE html><html lang="ko"><body style="margin:0;padding:40px 20px;background:transparent;color:#9b9ba6;font-family:system-ui,sans-serif;text-align:center"><p>화면을 불러오지 못했습니다. 새로고침해 주세요.</p></body></html>';
        }
      });
    }
    return f;
  }

  /* 바깥 스크롤 위치를 보이는 화면에 알려줍니다.
     iframe 은 스크롤이 없으므로 이 값이 있어야 안쪽에서 패널을 따라 내릴 수 있습니다. */
  var _pushScrollRaf = 0;
  var _lastPushKey = "";
  function pushScrollNow() {
    _pushScrollRaf = 0;
    if (document.hidden || current === "home") return;
    var f = null;
    for (var k in made) {
      if (made[k] && !made[k].hidden) { f = made[k]; break; }
    }
    if (!f || f.hidden) return;
    try {
      var r = f.getBoundingClientRect();
      var topVal = Math.round(-r.top);
      var vhVal = window.innerHeight;
      var key = (f.getAttribute("data-k") || "") + ":" + topVal + ":" + vhVal;
      if (key === _lastPushKey) return;
      _lastPushKey = key;
      f.contentWindow.postMessage({
        tag: "proto-scroll",
        top: topVal,
        vh: vhVal
      }, "*");
    } catch (e) {}
  }
  function pushScroll() {
    if (_pushScrollRaf) return;
    _pushScrollRaf = requestAnimationFrame(pushScrollNow);
  }
  window.addEventListener("scroll", pushScroll, { passive: true });
  window.addEventListener("resize", pushScroll, { passive: true });

  /* 안쪽에서 만든 파일을 부모가 대신 내려받습니다.
     iframe 에서 시작한 다운로드는 브라우저가 막는 경우가 있는데,
     최상위 문서인 부모가 하면 막히지 않습니다. */
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (d && d.tag === "proto-iframe-modal") {
      _iframeModalOpen = !!d.open;
      if (_iframeModalOpen) _pushOverlayHistory("iframe:" + (d.name || "modal"));
      return;
    }
    if (d && d.tag === "proto-detail" && d.item) {
      if (typeof APP.openDetail === "function") APP.openDetail(d.item);
      else if (typeof window.__openMovieDetail === "function") window.__openMovieDetail(d.item);
      return;
    }
    if (d && d.tag === "proto-cinema-modal" && d.payload) {
      if (typeof APP.openCinemaModal === "function") APP.openCinemaModal(d.payload);
      else if (typeof window.__openCinemaModal === "function") window.__openCinemaModal(d.payload);
      return;
    }
    if (d && d.tag === "proto-person" && d.name) {
      if (typeof APP.openPersonModal === "function") APP.openPersonModal(d.name, d.opt || {});
      else if (typeof window.__openPersonModal === "function") window.__openPersonModal(d.name, d.opt || {});
      return;
    }
    if (d && d.tag === "proto-nav" && d.k) {
      try { show(d.k); window.scrollTo(0, 0); } catch (e) {}
      return;
    }
    if (d && d.tag === "proto-onboard") {
      if (typeof window.__openOnboardModal === "function") window.__openOnboardModal();
      return;
    }
    if (d && d.tag === "proto-import") {
      if (typeof window.__openQuickImport === "function") window.__openQuickImport();
      return;
    }
    if (d && d.tag === "proto-social-user" && d.uid) {
      if (typeof window.__openUserProfile === "function") window.__openUserProfile(Number(d.uid));
      return;
    }
    if (d && d.tag === "proto-lists") {
      if (typeof window.__openListHub === "function") window.__openListHub(d.tab || "public");
      return;
    }
    if (d && d.tag === "proto-share-profile") {
      if (typeof window.__shareMyProfile === "function") window.__shareMyProfile(!!d.openTab);
      return;
    }
    if (d && d.tag === "proto-still" && (d.src || d.urls)) {
      var list = Array.isArray(d.urls) && d.urls.length ? d.urls : [d.src];
      if (typeof APP.openStillViewer === "function") APP.openStillViewer(list, d.idx || 0, d.title || "");
      else if (typeof window.__openStillViewer === "function") window.__openStillViewer(list, d.idx || 0, d.title || "");
      return;
    }
    if (!d || !d.blob) return;

    if (d.tag === "proto-download") {
      try {
        var url = URL.createObjectURL(d.blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = d.name || "download";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
      } catch (err) {}
      return;
    }

    if (d.tag === "proto-open") {
      try {
        var u2 = URL.createObjectURL(d.blob);
        window.open(u2, "_blank");
        setTimeout(function () { URL.revokeObjectURL(u2); }, 30000);
      } catch (err) {}
    }
  });

  /* ── 화면 캡처로 저장 ──
     캔버스가 오염되는 것은 "외부에서 받아온 이미지" 를 그렸기 때문입니다.
     화면 캡처로 얻은 영상은 외부 리소스가 아니라 내 화면이므로 오염되지 않습니다.
     그래서 file:// 로 열어도 저장이 됩니다.
     대신 화면에 보이는 만큼만, 화면 해상도만큼만 담깁니다. */
  function capReply(ok, msg) {
    var f = made[current];
    if (!f) return;
    try { f.contentWindow.postMessage({ tag: "proto-capture-result", ok: ok, msg: msg }, "*"); }
    catch (e) {}
  }

  function captureRegion(local, name) {
    var f = made[current];
    if (!f) { capReply(false, "화면을 찾지 못했습니다."); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      capReply(false, "이 브라우저는 화면 캡처를 지원하지 않습니다.");
      return;
    }

    /* 캡처는 눈에 보이는 부분만 담깁니다. 먼저 그 자리로 옮깁니다. */
    var ir = f.getBoundingClientRect();
    var want = window.scrollY + ir.top + local.y - 24;
    if (ir.top + local.y < 0 || ir.top + local.y + local.h > window.innerHeight) {
      window.scrollTo(0, Math.max(0, want));
    }

    setTimeout(function () {
      var r2 = f.getBoundingClientRect();
      var vx = r2.left + local.x, vy = r2.top + local.y, vw = local.w, vh = local.h;

      if (vh > window.innerHeight - 8) {
        capReply(false, "콜라주가 화면보다 큽니다. 줄 수를 줄이거나 창을 키운 뒤 다시 시도하세요.");
        return;
      }

      navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser" }, audio: false
      }).then(function (stream) {
        var v = document.createElement("video");
        v.srcObject = stream;
        v.muted = true;

        function stop() { stream.getTracks().forEach(function (t) { t.stop(); }); }

        v.onloadedmetadata = function () {
          v.play();
          /* 첫 프레임이 실제로 들어올 때까지 잠깐 기다립니다. */
          setTimeout(function () {
            try {
              var sx = v.videoWidth / window.innerWidth;
              var sy = v.videoHeight / window.innerHeight;
              var cw = Math.round(vw * sx), ch = Math.round(vh * sy);
              var c = document.createElement("canvas");
              c.width = cw; c.height = ch;
              c.getContext("2d").drawImage(
                v,
                Math.round(vx * sx), Math.round(vy * sy),
                Math.round(vw * sx), Math.round(vh * sy),
                0, 0, cw, ch
              );
              c.toBlob(function (blob) {
                stop();
                if (!blob) { capReply(false, "캡처한 화면을 이미지로 바꾸지 못했습니다."); return; }
                try {
                  var url = URL.createObjectURL(blob);
                  var a = document.createElement("a");
                  a.href = url; a.download = name || "collage.png";
                  document.body.appendChild(a); a.click(); a.remove();
                  setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
                } catch (e) {}
                capReply(true, "캡처해서 저장했습니다. " + cw + "×" + ch + "px, " +
                               Math.round(blob.size / 1024) + " KB");
              }, "image/png");
            } catch (e) {
              stop();
              capReply(false, "캡처에 실패했습니다 — " + e.message);
            }
          }, 320);
        };
      }).catch(function (e) {
        capReply(false, e && e.name === "NotAllowedError"
          ? "캡처 권한이 거부되었습니다. 다시 눌러 <b>이 탭</b>을 선택해주세요."
          : "캡처를 시작하지 못했습니다 — " + (e && e.message));
      });
    }, 260);
  }

  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.tag !== "proto-capture") return;
    captureRegion(d.rect, d.name);
  });

  /* 안쪽에서 부탁한 위치로 페이지를 옮겨 줍니다. */
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.tag !== "proto-scrollto") return;
    var f = made[current];
    if (!f) return;
    var top = f.getBoundingClientRect().top + window.scrollY + (d.y || 0) - 16;
    window.scrollTo({ top: Math.max(0, top), behavior: d.instant ? "auto" : "smooth" });
  });

  /* 자유게시판 등 iframe 내부 사진 확대를 부모 뷰포트 정중앙 라이트박스로 띄웁니다. */
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.tag !== "proto-zoom" || !d.url) return;
    var u = String(d.url);
    if (!(u.indexOf("/api/posts/images/") === 0 || u.indexOf("https://") === 0 || u.indexOf("http://") === 0)) return;
    var old = document.getElementById("faProtoZoom");
    if (old) old.remove();
    var ov = document.createElement("div");
    ov.id = "faProtoZoom";
    ov.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.90);display:flex;align-items:center;justify-content:center;padding:20px;cursor:zoom-out;backdrop-filter:blur(4px)";
    var img = document.createElement("img");
    img.src = u;
    img.alt = "첨부 사진 확대";
    img.style.cssText = "max-width:100%;max-height:90vh;border-radius:10px;box-shadow:0 24px 64px rgba(0,0,0,.78);object-fit:contain";
    var cls = document.createElement("button");
    cls.type = "button";
    cls.setAttribute("aria-label", "닫기");
    cls.textContent = "✕";
    cls.style.cssText = "position:fixed;top:16px;right:16px;width:40px;height:40px;border-radius:999px;border:1px solid rgba(255,255,255,.24);background:rgba(20,20,24,.88);color:#fff;font-size:17px;cursor:pointer;display:flex;align-items:center;justify-content:center";
    ov.appendChild(img);
    ov.appendChild(cls);
    function close() { document.removeEventListener("keydown", onKey); ov.remove(); }
    function onKey(ev) { if (ev.key === "Escape") close(); }
    ov.addEventListener("click", function (ev) { if (ev.target === ov || ev.target === cls) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(ov);
  });

  /* 자식이 알려준 높이로 iframe 을 늘립니다. */
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.tag !== "proto-height") return;
    var f = made[d.k];
    if (f && d.h > 120) f.style.height = d.h + "px";
  });

  /* 같은 출처로 읽을 수 있으면 보조 수단으로도 맞춥니다. */
  function fit() {
    var f = made[current];
    if (!f) return;
    try {
      var d = f.contentDocument;
      if (!d || !d.body) return;
      var el = d.querySelector(".wrap, .room") || d.body.firstElementChild;
      var h = el ? Math.ceil(el.offsetTop + el.offsetHeight + 24) : d.documentElement.scrollHeight;
      if (h > 120) f.style.height = h + "px";
    } catch (e) {}
  }


  /* ══ 메뉴 셋과 그 안의 섹션 ══
     화면 열한 개를 한 줄에 늘어놓으면 무엇부터 볼지 알 수 없습니다.
     "무엇을 하러 왔는가"로 셋으로 묶고, 고른 뒤에 섹션을 보여줍니다. */
  var MENUS = [
    { id: "home", label: "홈",
      secs: ["mhome"] },
    { id: "log",  label: "기록",
      secs: ["rate", "shelf", "record", "collage", "zine", "taste"] },
    { id: "show", label: "상영",
      secs: ["cinema", "seatview", "calendar", "biff", "together"] },
    { id: "coll", label: "컬렉션",
      secs: ["collection", "tasting", "bedtime", "atlas", "alchemy", "quiz", "shop"] },
    { id: "board", label: "자유게시판",
      secs: ["board"] }
  ];

  var SEC = {
    mhome:      { name: "홈" },
    rate:       { name: "평가" },
    shelf:      { name: "진열장" },
    record:     { name: "기록" },
    collage:    { name: "콜라주" },
    zine:       { name: "매거진 진(Zine)" },
    taste:      { name: "취향 분석" },
    cinema:     { name: "극장 시간표" },
    seatview:   { name: "좌석 시야" },
    calendar:   { name: "개봉 달력" },
    biff:       { name: "부산국제영화제" },
    together:   { name: "온라인 시네마" },
    collection: { name: "선정 목록" },
    tasting:    { name: "블라인드 테이스팅" },
    bedtime:    { name: "취침 전 영화" },
    atlas:      { name: "성지순례 3D" },
    alchemy:    { name: "DNA 연금술" },
    quiz:       { name: "영화 퀴즈" },
    shop:       { name: "영화 게임" },
    board:      { name: "자유게시판" }
  };
;
;

  var curMenu = "home";

  function menuOf(k) {
    for (var i = 0; i < MENUS.length; i++)
      if (MENUS[i].secs.indexOf(k) >= 0) return MENUS[i].id;
    return MENUS[0].id;
  }

  function renderMenu() {
    var el = document.getElementById("menu");
    if (!el) return;
    el.innerHTML = MENUS.map(function (m) {
      var isCur = (m.id === curMenu && current !== "mypage" && current !== "search");
      return '<button data-menu="' + m.id + '" aria-current="' +
        isCur + '">' + m.label + "</button>";
    }).join("");
    function prewarmSectionData(secKey) {
      if (!secKey || secKey === "home" || secKey === "mhome") return;
      if (!_tabDocCache[secKey]) loadTabDoc(secKey).catch(function () {});
      if (secKey === "tasting" && typeof APP.prewarmTastingBatch === "function") APP.prewarmTastingBatch();
      else if (secKey === "quiz" && typeof APP.prewarmQuizRandom === "function") APP.prewarmQuizRandom();
      else if (secKey === "bedtime" && typeof APP.prewarmBedtime === "function") APP.prewarmBedtime();
      else if (secKey === "collection" && typeof loadColPostersOnce === "function") loadColPostersOnce(450).catch(function () {});
      else if (secKey === "cinema" && typeof APP.nowPlaying === "function") APP.nowPlaying().catch(function () {});
      else if (secKey === "atlas" && !window.__atlasPreWarmed && (location.protocol === "http:" || location.protocol === "https:")) {
        window.__atlasPreWarmed = true;
        fetch("/api/atlas/region-films?region=%EB%B6%80%EC%82%B0", { credentials: "same-origin" }).catch(function () {});
      }
      else if (secKey === "board" && !window.__boardPreWarmed && (location.protocol === "http:" || location.protocol === "https:")) {
        window.__boardPreWarmed = true;
        fetch("/api/posts?page=1", { credentials: "same-origin" }).catch(function () {});
      }
    }
    window.__prewarmSectionData = prewarmSectionData;
    Array.prototype.forEach.call(el.querySelectorAll("[data-menu]"), function (b) {
      var pre = function () {
        var m = MENUS.filter(function (x) { return x.id === b.dataset.menu; })[0];
        if (m && m.secs) {
          m.secs.slice(0, 3).forEach(function (sk) { prewarmSectionData(sk); });
        }
      };
      b.addEventListener("pointerenter", pre, { passive: true });
      b.addEventListener("touchstart", pre, { passive: true });
      b.addEventListener("click", function () {
        var m = MENUS.filter(function (x) { return x.id === b.dataset.menu; })[0];
        if (!m || (m.id === curMenu && current === m.secs[0])) return;
        curMenu = m.id;
        show(m.secs[0]);          /* 메뉴를 고르면 그 안의 첫 섹션으로 */
      });
    });
  }

  function renderSecnav(k) {
    var el = document.getElementById("secnav");
    if (!el) return;
    var m = MENUS.filter(function (x) { return x.id === curMenu; })[0];
    el.innerHTML = m.secs.map(function (n) {
      return '<button data-k="' + n + '" aria-pressed="' + (n === k) + '">' +
        SEC[n].name + "</button>";
    }).join("");
    Array.prototype.forEach.call(el.querySelectorAll("[data-k]"), function (b) {
      var preS = function () {
        if (typeof window.__prewarmSectionData === "function") window.__prewarmSectionData(b.dataset.k);
      };
      b.addEventListener("pointerenter", preS, { passive: true });
      b.addEventListener("touchstart", preS, { passive: true });
      b.addEventListener("click", function () { show(b.dataset.k); });
    });
  }

  /* 큰 제목에는 '메뉴' 이름을 씁니다.
     섹션 이름을 쓰면 모듈이 스스로 그리는 제목과 두 번 겹칩니다. */
  function renderHead(k) {
    var m = MENUS.filter(function (x) { return x.id === curMenu; })[0];
    var t = document.getElementById("secTitle");
    var n = document.getElementById("secNote");
    if (t) t.textContent = m ? m.label : "";
    if (n) n.textContent = "";
  }

  /* 부산국제영화제 탭은 두 갈래입니다 — 상영작 목록과 관람 편성.
     각 화면이 별도 문서라 한 문서에 합치면 CSS 와 코드가 부딪힙니다.
     그래서 탭 안에서 어느 화면을 보일지만 고릅니다. */
  var biffSub = "biff";
  function renderSubBar() {
    var bar = document.getElementById("subbar");
    if (bar) { bar.hidden = true; bar.innerHTML = ""; }
  }

  /* 영화 추가·기록 가져오기 서랍은 지금 보는 화면에 딸린 것입니다.
     열어 둔 채로 다른 화면에 가면 엉뚱한 서랍이 따라다니는 꼴이 됩니다. */
  function closeDrawers() {
    Array.prototype.forEach.call(
      document.querySelectorAll(".panels details[open]"), function (d) {
        d.open = false;
      });
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-open="1"]'), function (b) {
        b.dataset.open = "0";
      });
  }

  /* ── 컬렉션 표지 미리 받기 ──
     컬렉션 iframe 은 탭을 처음 누를 때 만들어지므로, 그때 표지를 한꺼번에
     받게 되어 처음 열 때 오래 걸립니다. 첫 화면이 한가해진 뒤 조용히 띄워
     표지를 미리 받아 저장해 둡니다. 한 번 받은 표지는 다시 찾지 않습니다.

     첫 화면 로딩과 겹치면 TMDB 요청이 몰려 거절당하므로(429),
     서재를 다 받은 뒤 여유를 두고 시작합니다. */
  function prefetchCollection() {
    if (made["collection"]) return;                 // 이미 열어봤으면 그만
    if (!navigator.onLine) return;
    var f = build("collection");
    f._prefetch = true;
    f.hidden = true;                                 // 만들되 보이지 않게
  }

  var preScheduled = false;
  function schedulePrefetch() {
    if (preScheduled) return;
    preScheduled = true;
    if (!navigator.onLine) return;
    // 홈 렌더링이 안정된 유휴 시간에 핵심 탭 HTML 텍스트만 가볍게 선적재 (iframe 미생성 · 0ms 탭 전환!)
    // v367: 부팅 직후 19개 탭 동시 요청으로 홈 포스터/API 대역폭을 잠식하던 병목 제거!
    // 모바일은 핵심 3개, PC는 핵심 5개만 유휴 시 가볍게 예열 (나머지 탭은 호버·터치 즉시 프리패치!)
    var warmTabs = isMobileUI()
      ? ["rate", "collection", "record"]
      : ["rate", "collection", "record", "tasting", "board"];
    var runWarm = function () {
      var idx = 0;
      function next() {
        if (idx >= warmTabs.length || document.hidden) return;
        var k = warmTabs[idx++];
        if (!_tabDocCache[k]) loadTabDoc(k).catch(function () {});
        setTimeout(next, 320);
      }
      next();
      if (!isMobileUI()) {
        setTimeout(function () {
          if (document.hidden || typeof APP.popular !== "function") return;
          APP.popular(2, { sort: "vote_count.desc", minVotes: 300 }).catch(function () {});
        }, 900);
      }
    };
    setTimeout(function () {
      if (typeof requestIdleCallback === "function") requestIdleCallback(runWarm, { timeout: 3000 });
      else runWarm();
    }, isMobileUI() ? 2200 : 1400);
  }
  // 홈/모달 카드 포인터 호버·터치 시 작품 상세(APP.preview) 선행 프리패치 (클릭 즉시 모달 표시!)
  (function bindCardDetailPrefetch() {
    var _pfTimer = 0, _lastPfTid = 0;
    function preCard(ev) {
      var card = ev.target && ev.target.closest && ev.target.closest(".mcard[data-mtid], .md-rec-card[data-rtid]");
      if (!card || typeof APP.preview !== "function") return;
      var tid = parseInt(card.getAttribute("data-mtid") || card.getAttribute("data-rtid") || "0", 10);
      if (!tid || tid === _lastPfTid) return;
      clearTimeout(_pfTimer);
      _pfTimer = setTimeout(function () {
        _lastPfTid = tid;
        APP.preview(tid).catch(function () {});
      }, ev.type === "touchstart" ? 0 : 95);
    }
    document.addEventListener("pointerover", preCard, { passive: true });
    document.addEventListener("touchstart", preCard, { passive: true });
  })();

  /* ══ SPA + History API 라우팅 ══
     http/https 환경에서는 /rate, /collage, /board 같은 깔끔한 경로(Path)를 사용하고,
     기존 #rate 북마크로 들어와도 자동으로 /rate 로 변환해 호환성을 유지합니다. */
  var USE_HISTORY_PATH = (location.protocol === "http:" || location.protocol === "https:");
  var muteHash = false;          /* 뒤로/앞으로 가기(popstate)로 온 것인지 표시 */
  var routeInited = false;       /* 최초 진입 replaceState 여부 */

  function pathOf(k) {
    if (!k || k === "mhome" || k === "home") return "/";
    return "/" + k;
  }

  function routeOf() {
    /* 1) 기존 #해시 북마크/공유 링크 호환 */
    var h = (location.hash || "").replace(/^#/, "").trim();
    if (h) {
      if (h === "home" || h === "mhome") return "mhome";
      if (KEYS.indexOf(h) >= 0 || (h === "search" && searched)) return h;
    }
    /* 2) History API 경로(/rate, /collage, /board 등) 판독 */
    if (USE_HISTORY_PATH) {
      var seg = (location.pathname || "/").replace(/^\/+|\/+$/g, "").split("/")[0];
      if (!seg || seg === "home" || seg === "mhome") return "mhome";
      if (KEYS.indexOf(seg) >= 0) return seg;
      if (seg === "search" && searched) return "search";
    }
    return "";
  }
  function hashOf() { return routeOf(); }

  /* ══ 크롬·모바일 뒤로가기 통합 오버레이 & 탭 히스토리 매니저 (v348) ══ */
  var OVERLAY_MODAL_IDS = [
    "stillViewer", "msheetWrap", "mdetail", "moodModal",
    "searchview", "msectview", "cinemaModal", "talkModal", "socialModal", "listModal"
  ];
  var _overlayOrder = [];
  var _iframeModalOpen = false;
  var _suppressOverlayPush = false;

  function _pushOverlayHistory(ovId) {
    if (_suppressOverlayPush) return;
    try {
      var st = history.state;
      if (st && st.faOverlay === ovId) return;
      history.pushState({ faOverlay: ovId, tab: current || "mhome", ts: Date.now() }, "", location.pathname + location.search + location.hash);
    } catch (e) {}
  }

  function _getTopVisibleOverlay() {
    var openList = [];
    for (var i = 0; i < OVERLAY_MODAL_IDS.length; i++) {
      var id = OVERLAY_MODAL_IDS[i];
      var el = document.getElementById(id);
      if (!el || el.hidden) continue;
      var z = parseInt(el.style.zIndex || "0", 10) || (id === "stillViewer" ? 1300 : (id === "msheetWrap" ? 1290 : 1180));
      var ord = _overlayOrder.lastIndexOf(id);
      openList.push({ id: id, el: el, prio: (id === "stillViewer" ? 3 : (id === "msheetWrap" ? 2 : 1)), z: z, ord: ord });
    }
    if (!openList.length) return null;
    openList.sort(function (a, b) {
      return (b.prio - a.prio) || (b.z - a.z) || (b.ord - a.ord);
    });
    return openList[0];
  }

  function _closeOverlayById(id, el) {
    _suppressOverlayPush = true;
    try {
      if (id === "stillViewer" && typeof window.__closeStillViewer === "function") {
        window.__closeStillViewer();
      } else if (id === "talkModal" && typeof window.__closeTalkModal === "function") {
        window.__closeTalkModal();
      } else if (el) {
        el.hidden = true;
        el.classList.remove("anim-in");
        if (id === "stillViewer") el.innerHTML = "";
      }
      _overlayOrder = _overlayOrder.filter(function (x) { return x !== id; });
    } catch (e) {}
    setTimeout(function () { _suppressOverlayPush = false; }, 0);
  }

  function _initOverlayHistoryObserver() {
    if (typeof MutationObserver === "undefined") return;
    var prevHidden = {};
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var el = muts[i].target;
        if (!el || !el.id) continue;
        var isHid = !!el.hidden;
        var wasHid = prevHidden[el.id];
        prevHidden[el.id] = isHid;
        if (wasHid && !isHid) {
          _overlayOrder = _overlayOrder.filter(function (x) { return x !== el.id; });
          _overlayOrder.push(el.id);
          _pushOverlayHistory(el.id);
        } else if (!wasHid && isHid) {
          _overlayOrder = _overlayOrder.filter(function (x) { return x !== el.id; });
        }
      }
    });
    OVERLAY_MODAL_IDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      prevHidden[id] = !!el.hidden;
      obs.observe(el, { attributes: true, attributeFilter: ["hidden"] });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", _initOverlayHistoryObserver);
  else _initOverlayHistoryObserver();

  function onHistoryNav(ev) {
    // 1) iframe 내부 모달(예: 24개 상영관 선택 시트)이 열려 있으면 최우선으로 닫기
    if (_iframeModalOpen) {
      _iframeModalOpen = false;
      var curF = made[current];
      if (curF && curF.contentWindow) {
        try { curF.contentWindow.postMessage({ tag: "proto-close-modal" }, "*"); } catch (e) {}
        return;
      }
    }
    // 2) 열려 있는 최상위 오버레이 모달이 있으면 사이트를 나가지 않고 해당 모달만 깔끔하게 닫기!
    var topOv = _getTopVisibleOverlay();
    if (topOv) {
      _closeOverlayById(topOv.id, topOv.el);
      return;
    }
    // 3) 모달이 이미 X 버튼으로 닫혀 있고 같은 탭의 낡은 faOverlay 히스토리 엔트리에 걸렸으면 자동 스킵
    var k = routeOf() || "mhome";
    var st = (ev && ev.state) || history.state;
    if (k === current) {
      if (st && st.faOverlay) {
        try { history.back(); } catch (e) {}
      }
      return;
    }
    muteHash = true;
    show(k);
    muteHash = false;
  }

  window.addEventListener("popstate", onHistoryNav);
  window.addEventListener("hashchange", onHistoryNav);

  // 블라인드 테이스팅 탭 진입 시 부모 창에 포커스가 남아 있어도 방향키·Space·Enter가 씹히지 않도록 즉시 전달!
  window.addEventListener("keydown", function (e) {
    if (current !== "tasting") return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (_getTopVisibleOverlay && _getTopVisibleOverlay()) return;
    var k = e.key;
    if (k === "ArrowLeft" || k === "ArrowRight" || k === " " || k === "Enter" || k === "n" || k === "N") {
      var tf = made["tasting"];
      if (tf && tf.contentWindow) {
        e.preventDefault();
        try { tf.contentWindow.postMessage({ tag: "proto-key", key: k }, "*"); } catch (err) {}
      }
    }
  });

  function isMobileUI() { return window.innerWidth <= 760; }

  var HOME_BASE_LS_KEY = "wr_home_base_ls_v3";
  var HOME_EXP_LS_KEY = "wr_home_exp_v4";
  try { sessionStorage.removeItem("wr_home_base_v1"); sessionStorage.removeItem("wr_home_base_v2"); localStorage.removeItem("wr_home_exp_v1"); localStorage.removeItem("wr_home_exp_v2"); localStorage.removeItem("wr_home_exp_v3"); } catch (e) {}
  var _hbInit = (function () {
    try {
      var o = JSON.parse(localStorage.getItem(HOME_BASE_LS_KEY) || "null");
      if (o && o._ts && (Date.now() - o._ts < 6 * 3600 * 1000)) return o;
    } catch (e) {}
    return {};
  })();
  var mMostRatedCache = _hbInit.most || null, mTrendingCache = _hbInit.trending || null,
      mKoCache = _hbInit.ko || null, mTopRatedCache = _hbInit.top || null,
      mPredCache = null, mNowPlayingCache = _hbInit.now || null;
  var _baseSaveT = 0;
  function saveHomeBaseCache() {
    if (_baseSaveT) return;
    var flush = function () {
      _baseSaveT = 0;
      try {
        localStorage.setItem(HOME_BASE_LS_KEY, JSON.stringify({
          _ts: Date.now(),
          most: mMostRatedCache && mMostRatedCache.length ? mMostRatedCache : null,
          trending: mTrendingCache && mTrendingCache.length ? mTrendingCache : null,
          ko: mKoCache && mKoCache.length ? mKoCache : null,
          top: mTopRatedCache && mTopRatedCache.length ? mTopRatedCache : null,
          now: mNowPlayingCache && mNowPlayingCache.length ? mNowPlayingCache : null
        }));
      } catch (e) {}
    };
    if (typeof requestIdleCallback === "function") _baseSaveT = requestIdleCallback(flush, { timeout: 1500 });
    else _baseSaveT = setTimeout(flush, 180);
  }
  var mHomeLoading = false, mHomeRetry = 0, mPredKey = "";
  var mHomeExpStore = (function () {
    try {
      var raw = JSON.parse(localStorage.getItem(HOME_EXP_LS_KEY) || "{}");
      if (raw && typeof raw === "object") return raw;
    } catch (e) {}
    return {};
  })();
  function saveHomeExpStore() {
    try {
      var keys = Object.keys(mHomeExpStore);
      if (keys.length > 40) {
        keys.slice(0, keys.length - 30).forEach(function (k) { delete mHomeExpStore[k]; });
      }
      localStorage.setItem(HOME_EXP_LS_KEY, JSON.stringify(mHomeExpStore));
    } catch (e) {}
  }
  var mHomeSlotCache = {};       // dynamic deckId -> raw TMDB movie array
  var mHomeSlotLoading = {};     // deckId -> true while fetching
  var mHomeCuratedCache = {};    // deckId -> resolved movie array
  var mHomeCuratedLoading = {};  // deckId -> true while resolving
  var mHomeLikeCache = {};       // seedTmdbId -> similar movies array
  var mHomeLikeLoading = {};     // seedTmdbId -> true
  var mColPostersMap = null;     // /api/collection-posters 캐시
  var mColPostersProm = null;
  var mHomeShuffling = false;

  /* ── 홈 큐레이션 4대 로테이션 덱 정의 ── */
  var HOME_FESTIVAL_DECKS = [
    {
      id: "fest_cannes", title: "칸 영화제 황금종려상 수상작", tag: "영화제", tagCls: "award",
      list: [
        [2025, "그저 사고였을 뿐", "It Was Just an Accident", 0, "fa"],
        [2024, "아노라", "Anora"],
        [2023, "추락의 해부", "Anatomie d'une chute", 0, "fr"],
        [2022, "슬픔의 삼각형", "Triangle of Sadness"],
        [2021, "티탄", "Titane", 0, "fr"],
        [2019, "기생충", "Parasite", 496243],
        [2018, "어느 가족", "Shoplifters", 0, "ja"],
        [2017, "더 스퀘어", "The Square", 0, "sv"],
        [2016, "나, 다니엘 블레이크", "I, Daniel Blake"],
        [2014, "윈터 슬립", "Winter Sleep", 0, "tr"],
        [2013, "가장 따뜻한 색, 블루", "Blue Is the Warmest Color", 0, "fr"],
        [2012, "아무르", "Amour", 0, "fr"],
        [2011, "트리 오브 라이프", "The Tree of Life"],
        [2010, "엉클 분미", "Uncle Boonmee Who Can Recall His Past Lives", 0, "th"],
        [2009, "하얀 리본", "The White Ribbon", 0, "de"],
        [2007, "4개월, 3주… 그리고 2일", "4 Months, 3 Weeks and 2 Days", 0, "ro"],
        [2002, "피아니스트", "The Pianist"],
        [2000, "어둠 속의 댄서", "Dancer in the Dark"]
      ]
    },
    {
      id: "fest_bluedragon", title: "최근 청룡영화상 최우수작품상 · 화제작", defaultLang: "ko",
      list: [
        [2025, "어쩔수가없다", "No Other Choice"],
        [2024, "하얼빈", "Harbin"],
        [2024, "파묘", "Exhuma"],
        [2023, "서울의 봄", "12.12: The Day"],
        [2023, "밀수", "Smugglers"],
        [2023, "콘크리트 유토피아", "Concrete Utopia"],
        [2022, "헤어질 결심", "Decision to Leave"],
        [2022, "올빼미", "The Night Owl"],
        [2021, "모가디슈", "Escape from Mogadishu"],
        [2021, "자산어보", "The Book of Fish", 0, "ko"],
        [2020, "남산의 부장들", "The Man Standing Next"],
        [2019, "기생충", "Parasite", 496243],
        [2017, "1987", "1987: When the Day Comes"],
        [2017, "택시운전사", "A Taxi Driver"],
        [2015, "내부자들", "Inside Men"],
        [2015, "암살", "Assassination"],
        [2013, "변호인", "The Attorney"],
        [2012, "피에타", "Pieta", 123377]
      ]
    },
    {
      id: "fest_oscar", title: "아카데미 작품상 수상작", tag: "아카데미", tagCls: "award",
      list: [
        [2024, "아노라", "Anora"],
        [2023, "오펜하이머", "Oppenheimer"],
        [2022, "에브리씽 에브리웨어 올 앳 원스", "Everything Everywhere All at Once"],
        [2021, "코다", "CODA"],
        [2020, "노매드랜드", "Nomadland"],
        [2019, "기생충", "Parasite", 496243],
        [2018, "그린 북", "Green Book"],
        [2017, "셰이프 오브 워터", "The Shape of Water"],
        [2016, "문라이트", "Moonlight"],
        [2015, "스포트라이트", "Spotlight"],
        [2014, "버드맨", "Birdman"],
        [2013, "노예 12년", "12 Years a Slave"],
        [2012, "아르고", "Argo"],
        [2011, "아티스트", "The Artist"],
        [2010, "킹스 스피치", "The King's Speech"],
        [2007, "노인을 위한 나라는 없다", "No Country for Old Men"],
        [2006, "디파티드", "The Departed"],
        [2003, "반지의 제왕: 왕의 귀환", "The Lord of the Rings: The Return of the King"]
      ]
    },
    {
      id: "fest_venice", title: "베니스 영화제 황금사자상 수상작", tag: "베니스", tagCls: "award",
      list: [
        [2025, "파더 마더 시스터 브라더", "Father Mother Sister Brother"],
        [2024, "룸 넥스트 도어", "The Room Next Door"],
        [2023, "가여운 것들", "Poor Things"],
        [2021, "레벤느망", "Happening", 0, "fr"],
        [2020, "노매드랜드", "Nomadland"],
        [2019, "조커", "Joker"],
        [2018, "로마", "Roma", 0, "es"],
        [2017, "셰이프 오브 워터", "The Shape of Water"],
        [2014, "비둘기, 가지에 앉아 존재를 성찰하다", "A Pigeon Sat on a Branch Reflecting on Existence", 0, "sv"],
        [2012, "피에타", "Pieta", 123377],
        [2011, "파우스트", "Faust", 0, "de"],
        [2010, "썸웨어", "Somewhere"],
        [2008, "레슬러", "The Wrestler"],
        [2007, "색, 계", "Lust, Caution", 0, "zh"],
        [2006, "스틸 라이프", "Still Life", 0, "zh"],
        [2005, "브로크백 마운틴", "Brokeback Mountain"],
        [2003, "리턴", "The Return", 0, "ru"]
      ]
    },
    {
      id: "fest_berlin", title: "베를린 영화제 황금곰상 수상작", tag: "베를린", tagCls: "award",
      list: [
        [2024, "드림스", "Dreams", 0, "no"],
        [2024, "다호메이", "Dahomey", 0, "fr", true],
        [2023, "파리 아다망에서 만난 사람들", "On the Adamant", 0, "fr", true],
        [2022, "알카라스의 여름", "Alcarràs", 0, "ca"],
        [2021, "배드 럭 뱅잉", "Bad Luck Banging or Loony Porn", 0, "ro"],
        [2020, "사탄은 없다", "There Is No Evil", 0, "fa"],
        [2019, "시너님", "Synonyms", 0, "fr"],
        [2017, "우리는 같은 꿈을 꾼다", "On Body and Soul", 0, "hu"],
        [2016, "화염의 바다", "Fire at Sea", 0, "it", true],
        [2015, "택시", "Taxi", 0, "fa"],
        [2014, "백일염화", "Black Coal, Thin Ice", 0, "zh"],
        [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"],
        [2007, "엘리트 부대", "Elite Squad", 0, "pt"],
        [2004, "미치고 싶을 때", "Head-On", 0, "de"],
        [2001, "센과 치히로의 행방불명", "Spirited Away", 0, "ja"],
        [1999, "매그놀리아", "Magnolia"]
      ]
    },
    {
      id: "fest_baeksang", title: "백상예술대상 영화 부문 대상 · 작품상", defaultLang: "ko",
      list: [
        [2024, "하얼빈", "Harbin"],
        [2024, "파묘", "Exhuma"],
        [2023, "서울의 봄", "12.12: The Day"],
        [2022, "헤어질 결심", "Decision to Leave"],
        [2022, "올빼미", "The Night Owl"],
        [2021, "모가디슈", "Escape from Mogadishu"],
        [2021, "자산어보", "The Book of Fish", 0, "ko"],
        [2020, "소리도 없이", "Voice of Silence"],
        [2019, "기생충", "Parasite", 496243],
        [2018, "공작", "The Spy Gone North"],
        [2018, "증인", "Innocent Witness"],
        [2017, "1987", "1987: When the Day Comes"],
        [2017, "남한산성", "The Fortress"],
        [2016, "아가씨", "The Handmaiden"],
        [2016, "곡성", "The Wailing"],
        [2016, "동주", "DongJu: The Portrait of a Poet"],
        [2015, "암살", "Assassination"]
      ]
    },
    {
      id: "fest_cannes_jury", title: "칸 영화제 심사위원대상 · 감독상 걸작", tag: "칸 영화제", tagCls: "award",
      list: [
        [2023, "존 오브 인터레스트", "The Zone of Interest", 0, "de"],
        [2022, "헤어질 결심", "Decision to Leave", 0, "ko"],
        [2022, "클로즈", "Close", 0, "fr"],
        [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"],
        [2021, "아네트", "Annette"],
        [2018, "콜드 워", "Cold War", 0, "pl"],
        [2018, "블랙클랜스맨", "BlacKkKlansman"],
        [2015, "사울의 아들", "Son of Saul", 0, "hu"],
        [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel"],
        [2013, "인사이드 르윈", "Inside Llewyn Davis"],
        [2011, "드라이브", "Drive"],
        [2009, "예언자", "A Prophet", 0, "fr"],
        [2003, "올드보이", "Oldboy", 0, "ko"],
        [2001, "멀홀랜드 드라이브", "Mulholland Drive"],
        [2000, "하나 그리고 둘", "Yi Yi", 0, "zh"],
        [1996, "브레이킹 더 웨이브", "Breaking the Waves"],
        [1988, "시네마 천국", "Cinema Paradiso", 0, "it"],
        [1959, "400번의 구타", "The 400 Blows", 0, "fr"]
      ]
    },
    {
      id: "fest_oscar_intl", title: "아카데미 국제장편영화상 걸작선", tag: "아카데미", tagCls: "award",
      list: [
        [2024, "아임 스틸 히어", "I'm Still Here", 0, "pt"],
        [2023, "존 오브 인터레스트", "The Zone of Interest", 0, "de"],
        [2022, "서부 전선 이상 없다", "All Quiet on the Western Front", 0, "de"],
        [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"],
        [2020, "어나더 라운드", "Another Round", 0, "da"],
        [2019, "기생충", "Parasite", 496243],
        [2018, "로마", "Roma", 0, "es"],
        [2015, "사울의 아들", "Son of Saul", 0, "hu"],
        [2013, "이다", "Ida", 0, "pl"],
        [2012, "아무르", "Amour", 0, "fr"],
        [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"],
        [2006, "타인의 삶", "The Lives of Others", 0, "de"],
        [2000, "와호장룡", "Crouching Tiger, Hidden Dragon", 0, "zh"],
        [1999, "내 어머니의 모든 것", "All About My Mother", 0, "es"],
        [1988, "시네마 천국", "Cinema Paradiso", 0, "it"],
        [1982, "화니와 알렉산더", "Fanny and Alexander", 0, "sv"],
        [1963, "8과 1/2", "8½", 0, "it"],
        [1954, "길", "La Strada", 0, "it"]
      ]
    },
    {
      id: "fest_sundance", title: "선댄스 영화제 심사위원대상 · 화제작", tag: "선댄스", tagCls: "award",
      list: [
        [2023, "패스트 라이브즈", "Past Lives"],
        [2021, "코다", "CODA"],
        [2020, "미나리", "Minari"],
        [2017, "콜 미 바이 유어 네임", "Call Me by Your Name"],
        [2016, "맨체스터 바이 더 씨", "Manchester by the Sea"],
        [2015, "더 위치", "The Witch"],
        [2014, "위플래쉬", "Whiplash"],
        [2014, "보이후드", "Boyhood"],
        [2013, "오스카 그랜트의 어떤 하루", "Fruitvale Station"],
        [2012, "비스트", "Beasts of the Southern Wild"],
        [2010, "윈터스 본", "Winter's Bone"],
        [2006, "미스 리틀 선샤인", "Little Miss Sunshine"],
        [2004, "프라이머", "Primer"],
        [2001, "도니 다코", "Donnie Darko"],
        [2000, "메멘토", "Memento"],
        [1992, "저수지의 개들", "Reservoir Dogs"],
        [1989, "섹스, 거짓말 그리고 비디오테이프", "Sex, Lies, and Videotape"],
        [1984, "블러드 심플", "Blood Simple"]
      ]
    },
    {
      id: "fest_locarno", title: "로카르노 · 로테르담 아트하우스 수상작", tag: "아트하우스", tagCls: "award",
      list: [
        [2019, "비탈리나 바렐라", "Vitalina Varela", 0, "pt"],
        [2015, "지금은맞고그때는틀리다", "Right Now, Wrong Then", 0, "ko"],
        [2014, "이전의 것들로부터", "From What Is Before", 0, "tl"],
        [2011, "무산일기", "The Journals of Musan", 0, "ko"],
        [2009, "똥파리", "Breathless", 0, "ko"],
        [2004, "거북이도 날 수 있다", "Turtles Can Fly", 0, "ku"],
        [2003, "봄 여름 가을 겨울 그리고 봄", "Spring, Summer, Fall, Winter... and Spring", 0, "ko"],
        [2018, "환토", "A Land Imagined", 0, "zh"],
        [1997, "거울", "The Mirror", 0, "fa"],
        [1996, "돼지가 우물에 빠진 날", "The Day a Pig Fell into the Well", 0, "ko"],
        [1994, "청경", "Ermo", 0, "zh"],
        [1989, "달마가 동쪽으로 간 까닭은?", "Why Has Bodhi-Dharma Left for the East?", 0, "ko"],
        [1984, "천국보다 낯선", "Stranger Than Paradise"],
        [1974, "셀린느와 줄리 배 타러 가다", "Celine and Julie Go Boating", 0, "fr"],
        [1969, "제트", "Z", 0, "fr"],
        [1957, "일 그리도", "Il Grido", 0, "it"]
      ]
    },
    {
      id: "fest_cesar", title: "프랑스 세자르상 · 유럽영화상 걸작선", tag: "유럽 영화제", tagCls: "award",
      list: [
        [2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"],
        [2022, "슬픔의 삼각형", "Triangle of Sadness"],
        [2021, "레벤느망", "Happening", 0, "fr"],
        [2020, "어나더 라운드", "Another Round", 0, "da"],
        [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"],
        [2019, "레 미제라블", "Les Misérables", 0, "fr"],
        [2018, "콜드 워", "Cold War", 0, "pl"],
        [2018, "더 페이버릿: 여왕의 여자", "The Favourite"],
        [2017, "120 BPM", "BPM (Beats per Minute)", 0, "fr"],
        [2016, "엘르", "Elle", 0, "fr"],
        [2013, "이다", "Ida", 0, "pl"],
        [2012, "아무르", "Amour", 0, "fr"],
        [2009, "예언자", "A Prophet", 0, "fr"],
        [2006, "타인의 삶", "The Lives of Others", 0, "de"],
        [2002, "피아니스트", "The Pianist"],
        [2001, "아멜리에", "Amélie", 0, "fr"],
        [1995, "증오", "La Haine", 0, "fr"],
        [1980, "마지막 지하철", "The Last Metro", 0, "fr"]
      ]
    },
    {
      id: "fest_biff", title: "부산국제영화제(BIFF) 발굴 · 한국 독립영화 걸작", tag: "부산국제영화제", tagCls: "award", defaultLang: "ko",
      list: [
        [2022, "같은 속옷을 입는 두 여자", "The Apartment with Two Women"],
        [2021, "혼자 사는 사람들", "Aloners"],
        [2019, "남매의 여름밤", "Moving On"],
        [2019, "찬실이는 복도 많지", "Lucky Chan-sil"],
        [2019, "윤희에게", "Moonlit Winter"],
        [2018, "벌새", "House of Hummingbird"],
        [2018, "메기", "Maggie"],
        [2017, "소공녀", "Microhabitat"],
        [2017, "죄 많은 소녀", "After My Death"],
        [2016, "우리들", "The World of Us"],
        [2015, "4등", "Fourth Place"],
        [2013, "한공주", "Han Gong-ju"],
        [2013, "족구왕", "The King of Jokgu"],
        [2012, "지슬: 끝나지 않은 세월 2", "Jiseul"],
        [2011, "돼지의 왕", "The King of Pigs"],
        [2010, "파수꾼", "Bleak Night"],
        [2010, "무산일기", "The Journals of Musan"],
        [2008, "똥파리", "Breathless"]
      ]
    },
    {
      id: "fest_oscar_photo", title: "아카데미 촬영상 · 시각미학의 정점", tag: "촬영미학", tagCls: "award",
      list: [
        [2024, "브루탈리스트", "The Brutalist"],
        [2023, "오펜하이머", "Oppenheimer"],
        [2021, "듄", "Dune"],
        [2019, "1917", "1917"],
        [2018, "로마", "Roma", 0, "es"],
        [2017, "블레이드 러너 2049", "Blade Runner 2049"],
        [2016, "라라랜드", "La La Land"],
        [2015, "레버넌트: 죽음에서 돌아온 자", "The Revenant"],
        [2014, "버드맨", "Birdman"],
        [2013, "그래비티", "Gravity"],
        [2012, "라이프 오브 파이", "Life of Pi"],
        [2010, "인셉션", "Inception"],
        [2007, "데어 윌 비 블러드", "There Will Be Blood"],
        [2006, "판의 미로: 오필리아와 세 개의 열쇠", "Pan's Labyrinth", 0, "es"],
        [1979, "지옥의 묵시록", "Apocalypse Now"],
        [1978, "천국의 나날들", "Days of Heaven"],
        [1975, "배리 린든", "Barry Lyndon"],
        [1962, "아라비아의 로렌스", "Lawrence of Arabia"]
      ]
    },
    {
      id: "fest_bafta", title: "골든글로브 · BAFTA 작품상 수작선", tag: "시상식", tagCls: "award",
      list: [
        [2024, "콘클라베", "Conclave"],
        [2024, "브루탈리스트", "The Brutalist"],
        [2023, "오펜하이머", "Oppenheimer"],
        [2022, "이니셰린의 밴시", "The Banshees of Inisherin"],
        [2022, "파벨만스", "The Fabelmans"],
        [2021, "파워 오브 도그", "The Power of the Dog"],
        [2019, "1917", "1917"],
        [2018, "로마", "Roma", 0, "es"],
        [2017, "쓰리 빌보드", "Three Billboards Outside Ebbing, Missouri"],
        [2016, "라라랜드", "La La Land"],
        [2014, "보이후드", "Boyhood"],
        [2010, "소셜 네트워크", "The Social Network"],
        [2007, "어톤먼트", "Atonement"],
        [2005, "브로크백 마운틴", "Brokeback Mountain"],
        [1999, "아메리칸 뷰티", "American Beauty"],
        [1993, "피아노", "The Piano"]
      ]
    }
,
    {"id": "fest_oscar_dir", "title": "아카데미 감독상 역대 명작", "tag": "아카데미", "tagCls": "award", "list": [[2024, "아노라", "Anora"], [2023, "오펜하이머", "Oppenheimer"], [2022, "에브리씽 에브리웨어 올 앳 원스", "Everything Everywhere All at Once"], [2021, "파워 오브 도그", "The Power of the Dog"], [2020, "노매드랜드", "Nomadland"], [2019, "기생충", "Parasite", 496243], [2018, "로마", "Roma", 0, "es"], [2017, "셰이프 오브 워터", "The Shape of Water"], [2016, "라라랜드", "La La Land"], [2015, "레버넌트: 죽음에서 돌아온 자", "The Revenant"], [2013, "그래비티", "Gravity"], [2012, "라이프 오브 파이", "Life of Pi"], [2007, "노인을 위한 나라는 없다", "No Country for Old Men"], [2005, "브로크백 마운틴", "Brokeback Mountain"], [2002, "피아니스트", "The Pianist"], [1998, "라이언 일병 구하기", "Saving Private Ryan"], [1993, "쉰들러 리스트", "Schindler's List"], [1974, "대부 2", "The Godfather Part II"]]},
    {"id": "fest_oscar_screen", "title": "아카데미 각본상 · 이야기의 힘", "tag": "각본상", "tagCls": "award", "list": [[2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"], [2022, "에브리씽 에브리웨어 올 앳 원스", "Everything Everywhere All at Once"], [2021, "벨파스트", "Belfast"], [2020, "프라미싱 영 우먼", "Promising Young Woman"], [2019, "기생충", "Parasite", 496243], [2017, "겟 아웃", "Get Out"], [2016, "맨체스터 바이 더 씨", "Manchester by the Sea"], [2015, "스포트라이트", "Spotlight"], [2013, "그녀", "Her"], [2012, "장고: 분노의 추적자", "Django Unchained"], [2011, "미드나잇 인 파리", "Midnight in Paris"], [2006, "미스 리틀 선샤인", "Little Miss Sunshine"], [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind"], [2003, "사랑도 통역이 되나요?", "Lost in Translation"], [2002, "그녀에게", "Talk to Her", 0, "es"], [1996, "파고", "Fargo"], [1994, "펄프 픽션", "Pulp Fiction"], [1974, "차이나타운", "Chinatown"]]},
    {"id": "fest_oscar_anim", "title": "아카데미 장편애니메이션상 걸작선", "tag": "애니메이션", "tagCls": "award", "list": [[2024, "플로우", "Flow"], [2023, "그대들은 어떻게 살 것인가", "The Boy and the Heron", 0, "ja"], [2022, "기예르모 델토로의 피노키오", "Guillermo del Toro's Pinocchio"], [2021, "엔칸토: 마법의 세계", "Encanto"], [2020, "소울", "Soul"], [2018, "스파이더맨: 뉴 유니버스", "Spider-Man: Into the Spider-Verse"], [2017, "코코", "Coco"], [2016, "주토피아", "Zootopia"], [2015, "인사이드 아웃", "Inside Out"], [2013, "겨울왕국", "Frozen"], [2010, "토이 스토리 3", "Toy Story 3"], [2009, "업", "Up"], [2008, "월-E", "WALL·E"], [2007, "라따뚜이", "Ratatouille"], [2004, "인크레더블", "The Incredibles"], [2003, "니모를 찾아서", "Finding Nemo"], [2001, "센과 치히로의 행방불명", "Spirited Away", 0, "ja"], [2001, "슈렉", "Shrek"]]},
    {"id": "fest_cannes_scr", "title": "칸 영화제 각본상 · 연기상 수작", "tag": "칸 영화제", "tagCls": "award", "list": [[2024, "서브스턴스", "The Substance"], [2023, "괴물", "Monster", 0, "ja"], [2023, "퍼펙트 데이즈", "Perfect Days", 0, "ja"], [2022, "브로커", "Broker", 0, "ko"], [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"], [2021, "사랑할 땐 누구나 최악이 된다", "The Worst Person in the World", 0, "no"], [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"], [2019, "페인 앤 글로리", "Pain and Glory", 0, "es"], [2017, "킬링 디어", "The Killing of a Sacred Deer"], [2016, "세일즈맨", "The Salesman", 0, "fa"], [2014, "리바이어던", "Leviathan", 0, "ru"], [2013, "천주정", "A Touch of Sin", 0, "zh"], [2012, "더 헌트", "The Hunt", 0, "da"], [2010, "시", "Poetry", 0, "ko"], [2007, "밀양", "Secret Sunshine", 0, "ko"], [2006, "귀향", "Volver", 0, "es"], [2004, "아무도 모른다", "Nobody Knows", 0, "ja"], [2000, "화양연화", "In the Mood for Love", 0, "cn"]]},
    {"id": "fest_venice_dir", "title": "베니스 영화제 은사자상 · 감독상 걸작", "tag": "베니스", "tagCls": "award", "list": [[2024, "브루탈리스트", "The Brutalist"], [2023, "악은 존재하지 않는다", "Evil Does Not Exist", 0, "ja"], [2022, "본즈 앤 올", "Bones and All"], [2022, "이니셰린의 밴시", "The Banshees of Inisherin"], [2021, "파워 오브 도그", "The Power of the Dog"], [2020, "스파이의 아내", "Wife of a Spy", 0, "ja"], [2018, "더 페이버릿: 여왕의 여자", "The Favourite"], [2016, "녹터널 애니멀스", "Nocturnal Animals"], [2015, "아노말리사", "Anomalisa"], [2012, "마스터", "The Master"], [2007, "아임 낫 데어", "I'm Not There"], [2004, "빈 집", "3-Iron", 0, "ko"], [2003, "자토이치", "Zatoichi", 0, "ja"], [2002, "오아시스", "Oasis", 0, "ko"], [1990, "좋은 친구들", "GoodFellas"], [1954, "7인의 사무라이", "Seven Samurai", 0, "ja"]]},
    {"id": "fest_berlin_jury", "title": "베를린 영화제 심사위원대상 · 감독상", "tag": "베를린", "tagCls": "award", "list": [[2024, "여행자의 필요", "A Traveler's Needs", 0, "ko"], [2023, "어파이어", "Afire", 0, "de"], [2022, "소설가의 영화", "The Novelist's Film", 0, "ko"], [2021, "우연과 상상", "Wheel of Fortune and Fantasy", 0, "ja"], [2020, "도망친 여자", "The Woman Who Ran", 0, "ko"], [2020, "전혀아니다", "Never Rarely Sometimes Always"], [2019, "신의 은총으로", "By the Grace of God", 0, "fr"], [2018, "개들의 섬", "Isle of Dogs"], [2017, "밤의 해변에서 혼자", "On the Beach at Night Alone", 0, "ko"], [2015, "45년 후", "45 Years"], [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel"], [2014, "보이후드", "Boyhood"], [2011, "토리노의 말", "The Turin Horse", 0, "hu"], [2010, "유령 작가", "The Ghost Writer"], [2008, "데어 윌 비 블러드", "There Will Be Blood"], [1995, "비포 선라이즈", "Before Sunrise"]]},
    {"id": "fest_afa", "title": "아시안필름어워즈(AFA) · 아시아 거장전", "tag": "아시아", "tagCls": "award", "list": [[2023, "악은 존재하지 않는다", "Evil Does Not Exist", 0, "ja"], [2022, "헤어질 결심", "Decision to Leave", 0, "ko"], [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"], [2019, "기생충", "Parasite", 496243], [2018, "어느 가족", "Shoplifters", 0, "ja"], [2018, "버닝", "Burning", 0, "ko"], [2016, "아가씨", "The Handmaiden", 0, "ko"], [2015, "자객 섭은낭", "The Assassin", 0, "zh"], [2013, "일대종사", "The Grandmaster", 0, "cn"], [2012, "피에타", "Pieta", 123377], [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"], [2010, "엉클 분미", "Uncle Boonmee Who Can Recall His Past Lives", 0, "th"], [2009, "마더", "Mother", 0, "ko"], [2008, "도쿄 소나타", "Tokyo Sonata", 0, "ja"], [2007, "밀양", "Secret Sunshine", 0, "ko"], [2006, "괴물", "The Host", 0, "ko"]]},
    {"id": "fest_cahiers", "title": "카이에 뒤 시네마 선정 올해의 영화", "tag": "카이에", "tagCls": "award", "list": [[2023, "트렌케 라우켄", "Trenque Lauquen", 0, "es"], [2022, "퍼시피케이션", "Pacifiction", 0, "fr"], [2021, "퍼스트 카우", "First Cow"], [2020, "시티 홀", "City Hall", 0, "en", true], [2017, "와일드 보이즈", "The Wild Boys", 0, "fr"], [2016, "토니 에드만", "Toni Erdmann", 0, "de"], [2015, "미아 마드레", "Mia Madre", 0, "it"], [2013, "호수의 이방인", "Stranger by the Lake", 0, "fr"], [2012, "홀리 모터스", "Holy Motors", 0, "fr"], [2010, "엉클 분미", "Uncle Boonmee Who Can Recall His Past Lives", 0, "th"], [2009, "잡초", "Wild Grass", 0, "fr"], [2007, "데쓰 프루프", "Death Proof"], [2005, "폭력의 역사", "A History of Violence"], [2004, "열대병", "Tropical Malady", 0, "th"], [2003, "엘리펀트", "Elephant"], [2001, "멀홀랜드 드라이브", "Mulholland Drive"]]},
    {"id": "fest_nyfcc", "title": "뉴욕 · LA 비평가협회상 작품상", "tag": "비평가상", "tagCls": "award", "list": [[2024, "브루탈리스트", "The Brutalist"], [2024, "아노라", "Anora"], [2023, "플라워 킬링 문", "Killers of the Flower Moon"], [2023, "존 오브 인터레스트", "The Zone of Interest", 0, "de"], [2022, "타르", "Tár"], [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"], [2020, "퍼스트 카우", "First Cow"], [2019, "아이리시맨", "The Irishman"], [2018, "로마", "Roma", 0, "es"], [2017, "레이디 버드", "Lady Bird"], [2016, "문라이트", "Moonlight"], [2015, "캐롤", "Carol"], [2014, "보이후드", "Boyhood"], [2010, "소셜 네트워크", "The Social Network"], [2007, "데어 윌 비 블러드", "There Will Be Blood"], [2004, "사이드웨이", "Sideways"]]},
    {"id": "fest_spirit", "title": "인디펜던트 스피릿 어워즈 · 미국 독립영화", "tag": "인디 시네마", "tagCls": "award", "list": [[2024, "아노라", "Anora"], [2023, "패스트 라이브즈", "Past Lives"], [2022, "에브리씽 에브리웨어 올 앳 원스", "Everything Everywhere All at Once"], [2021, "로스트 도터", "The Lost Daughter"], [2020, "노매드랜드", "Nomadland"], [2019, "페어웰", "The Farewell"], [2018, "빌 스트리트가 말할 수 있다면", "If Beale Street Could Talk"], [2017, "겟 아웃", "Get Out"], [2016, "문라이트", "Moonlight"], [2015, "스포트라이트", "Spotlight"], [2014, "버드맨", "Birdman"], [2013, "노예 12년", "12 Years a Slave"], [2010, "블랙 스완", "Black Swan"], [2008, "레슬러", "The Wrestler"], [2006, "미스 리틀 선샤인", "Little Miss Sunshine"], [2000, "메멘토", "Memento"]]}
  ];

  var HOME_CINEPHILE_DECKS = [
    {
      id: "cine_ko100", title: "한국영화 100선", defaultLang: "ko",
      list: [
        [1960, "하녀", "The Housemaid"],
        [2003, "살인의 추억", "Memories of Murder"],
        [2019, "기생충", "Parasite", 496243, "ko"],
        [1961, "오발탄", "Aimless Bullet"],
        [2003, "올드보이", "Oldboy"],
        [1975, "바보들의 행진", "The March of Fools"],
        [2010, "시", "Poetry"],
        [1998, "8월의 크리스마스", "Christmas in August"],
        [2022, "헤어질 결심", "Decision to Leave"],
        [1996, "돼지가 우물에 빠진 날", "The Day a Pig Fell into the Well"],
        [1934, "청춘의 십자로", "Crossroads of Youth"],
        [1941, "반도의 봄", "Spring of Korean Peninsula"],
        [1949, "마음의 고향", "A Hometown in Heart"],
        [1955, "미망인", "The Widow"],
        [1955, "피아골", "Piagol"],
        [1956, "자유부인", "Madame Freedom"],
        [1958, "지옥화", "The Flower in Hell"],
        [1961, "사랑방 손님과 어머니", "The Houseguest and My Mother"],
        [1961, "마부", "The Coachman"],
        [1963, "돌아오지 않는 해병", "The Marines Who Never Returned"],
        [1966, "물레방아", "The Watermill"],
        [1967, "안개", "Mist"],
        [1967, "귀로", "Homebound"],
        [1968, "휴일", "A Day Off"],
        [1968, "장군의 수염", "The General's Mustache"],
        [1971, "화녀", "Woman of Fire"],
        [1972, "화분", "The Pollen of Flowers"],
        [1974, "별들의 고향", "Heavenly Homecoming to Stars"],
        [1975, "삼포가는 길", "The Road to Sampo"],
        [1975, "영자의 전성시대", "Yeong-ja's Heydays"],
        [1977, "이어도", "Iodo"],
        [1978, "살인나비를 쫓는 여자", "Killer Butterfly"],
        [1980, "바람불어 좋은날", "A Fine, Windy Day"],
        [1980, "최후의 증인", "The Last Witness"],
        [1980, "짝코", "Pursuit of Death"],
        [1980, "피막", "The Hut"],
        [1981, "만다라", "Mandala"],
        [1982, "꼬방동네 사람들", "People of Kkobang Neighborhood"],
        [1983, "바보선언", "Declaration of Fools"],
        [1984, "고래사냥", "Whale Hunting"],
        [1985, "길소뜸", "Gilsoddeum"],
        [1985, "깊고 푸른 밤", "Deep Blue Night"],
        [1986, "씨받이", "The Surrogate Woman"],
        [1987, "기쁜 우리 젊은 날", "Our Joyful Young Days"],
        [1988, "상계동 올림픽", "Sanggyedong Olympic", 0, "ko", true],
        [1988, "칠수와 만수", "Chilsu and Mansu"],
        [1988, "개그맨", "Gagman"],
        [1989, "달마가 동쪽으로 간 까닭은?", "Why Has Bodhi-Dharma Left for the East?"],
        [1990, "우묵배미의 사랑", "Lovers in Woomuk-baemi"],
        [1990, "파업전야", "The Night Before the Strike"],
        [1990, "그들도 우리처럼", "Black Republic"],
        [1990, "남부군", "North Korean Partisan in South Korea"],
        [1991, "경마장 가는 길", "The Road to Racetrack"],
        [1993, "서편제", "Sopyonje"],
        [1993, "첫사랑", "First Love"],
        [1995, "낮은 목소리 - 아시아에서 여성으로 산다는 것", "The Murmuring", 0, "ko", true],
        [1995, "검으나 땅에 희나 백성", "The People in White"],
        [1996, "꽃잎", "A Petal"],
        [1997, "초록 물고기", "Green Fish"],
        [1997, "접속", "The Contact"],
        [1997, "넘버 3", "No. 3"],
        [1998, "강원도의 힘", "The Power of Kangwon Province"],
        [1999, "여고괴담 두번째 이야기", "Memento Mori"],
        [1999, "박하사탕", "Peppermint Candy"],
        [1999, "인정사정 볼것 없다", "Nowhere to Hide"],
        [1999, "쉬리", "Shiri"],
        [2000, "죽거나 혹은 나쁘거나", "Die Bad"],
        [2000, "춘향뎐", "Chunhyang"],
        [2000, "반칙왕", "The Foul King"],
        [2000, "공동경비구역 J.S.A", "Joint Security Area"],
        [2001, "와이키키 브라더스", "Waikiki Brothers"],
        [2001, "봄날은 간다", "One Fine Spring Day"],
        [2001, "고양이를 부탁해", "Take Care of My Cat"],
        [2001, "소름", "Sorum"],
        [2002, "복수는 나의 것", "Sympathy for Mr. Vengeance"],
        [2003, "송환", "Repatriation", 0, "ko", true],
        [2003, "지구를 지켜라!", "Save the Green Planet!"],
        [2005, "친절한 금자씨", "Lady Vengeance"],
        [2005, "그때 그사람들", "The President's Last Bang"],
        [2005, "왕의 남자", "The King and the Clown"],
        [2006, "괴물", "The Host"],
        [2006, "타짜", "Tazza: The High Rollers"],
        [2006, "파산의 기술", "The Technique of Bankruptcy", 0, "ko", true],
        [2006, "가족의 탄생", "Family Ties"],
        [2007, "밀양", "Secret Sunshine"],
        [2009, "박쥐", "Thirst"],
        [2009, "마더", "Mother"],
        [2011, "두 개의 문", "Two Doors", 0, "ko", true],
        [2012, "지슬 - 끝나지않은 세월2", "Jiseul"],
        [2014, "도희야", "A Girl at My Door"],
        [2016, "곡성", "The Wailing"],
        [2016, "비밀은 없다", "The Truth Beneath"],
        [2016, "동주", "DongJu: The Portrait of a Poet"],
        [2016, "아가씨", "The Handmaiden"],
        [2016, "우리들", "The World of Us"],
        [2016, "부산행", "Train to Busan"],
        [2018, "버닝", "Burning"],
        [2018, "벌새", "House of Hummingbird"],
        [2021, "자산어보", "The Book of Fish"]
      ]
    },
    {
      id: "cine_leedongjin", title: "이동진 평론가의 만점작", tag: "평론가", tagCls: "cine",
      list: [
        [2022, "헤어질 결심", "Decision to Leave"],
        [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"],
        [2019, "기생충", "Parasite", 496243],
        [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"],
        [2018, "버닝", "Burning", 0, "ko"],
        [2017, "팬텀 스레드", "Phantom Thread"],
        [2014, "보이후드", "Boyhood"],
        [2012, "마스터", "The Master"],
        [2007, "데어 윌 비 블러드", "There Will Be Blood"],
        [2007, "노인을 위한 나라는 없다", "No Country for Old Men"],
        [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind"],
        [2003, "살인의 추억", "Memories of Murder", 0, "ko"],
        [2001, "멀홀랜드 드라이브", "Mulholland Drive"],
        [2000, "화양연화", "In the Mood for Love", 0, "cn"],
        [1994, "중경삼림", "Chungking Express", 0, "cn"],
        [1994, "쇼생크 탈출", "The Shawshank Redemption"],
        [1991, "베로니카의 이중생활", "The Double Life of Veronique", 0, "fr"],
        [1990, "클로즈 업", "Close-Up", 0, "fa"]
      ]
    },
    {
      id: "cine_a24", title: "A24 시그니처 컬렉션", tag: "스튜디오", tagCls: "cine",
      list: [
        [2023, "존 오브 인터레스트", "The Zone of Interest", 0, "de"],
        [2023, "패스트 라이브즈", "Past Lives"],
        [2024, "시빌 워: 분열의 시대", "Civil War"],
        [2022, "애프터썬", "Aftersun"],
        [2022, "에브리씽 에브리웨어 올 앳 원스", "Everything Everywhere All at Once"],
        [2021, "그린 나이트", "The Green Knight"],
        [2020, "미나리", "Minari"],
        [2019, "미드소마", "Midsommar"],
        [2019, "언컷 젬스", "Uncut Gems"],
        [2019, "라이트하우스", "The Lighthouse"],
        [2018, "유전", "Hereditary"],
        [2017, "플로리다 프로젝트", "The Florida Project"],
        [2017, "레이디 버드", "Lady Bird"],
        [2017, "고스트 스토리", "A Ghost Story"],
        [2016, "문라이트", "Moonlight"],
        [2015, "더 랍스터", "The Lobster"],
        [2014, "엑스 마키나", "Ex Machina"]
      ]
    },
    {
      id: "cine_slow", title: "모더니즘 · 슬로우 시네마 거장전", tag: "아트하우스", tagCls: "cine",
      list: [
        [1979, "잠입자", "Stalker", 0, "ru"],
        [1975, "거울", "Mirror", 0, "ru"],
        [1972, "솔라리스", "Solaris", 0, "ru"],
        [1994, "사탄탱고", "Satantango", 0, "hu"],
        [2011, "토리노의 말", "The Turin Horse", 0, "hu"],
        [2010, "엉클 분미", "Uncle Boonmee Who Can Recall His Past Lives", 0, "th"],
        [2004, "열대병", "Tropical Malady", 0, "th"],
        [2018, "콜드 워", "Cold War", 0, "pl"],
        [2013, "이다", "Ida", 0, "pl"],
        [1968, "휴일", "A Day Off", 0, "ko"],
        [2000, "하나 그리고 둘", "Yi Yi", 0, "zh"],
        [1991, "고령가 소년 살인사건", "A Brighter Summer Day", 0, "zh"],
        [1984, "파리, 텍사스", "Paris, Texas"],
        [1987, "베를린 천사의 시", "Wings of Desire", 0, "de"],
        [1953, "동경 이야기", "Tokyo Story", 0, "ja"],
        [1975, "잔느 딜망", "Jeanne Dielman, 23, quai du Commerce, 1080 Bruxelles", 0, "fr"],
        [2012, "아무르", "Amour", 0, "fr"]
      ]
    },
    {
      id: "cine_bw", title: "명암의 미학, 흑백 영화 걸작선", tag: "흑백 시네마", tagCls: "cine",
      list: [
        [2018, "로마", "Roma", 0, "es"],
        [2018, "콜드 워", "Cold War", 0, "pl"],
        [2013, "이다", "Ida", 0, "pl"],
        [2019, "라이트하우스", "The Lighthouse"],
        [2021, "자산어보", "The Book of Fish", 0, "ko"],
        [2012, "프란시스 하", "Frances Ha"],
        [1995, "증오", "La Haine", 0, "fr"],
        [1993, "쉰들러 리스트", "Schindler's List"],
        [1980, "분노의 주먹", "Raging Bull"],
        [1966, "페르소나", "Persona", 0, "sv"],
        [1963, "8과 1/2", "8½", 0, "it"],
        [1960, "사이코", "Psycho"],
        [1957, "12명의 성난 사람들", "12 Angry Men"],
        [1957, "제7의 봉인", "The Seventh Seal", 0, "sv"],
        [1954, "7인의 사무라이", "Seven Samurai", 0, "ja"],
        [1950, "선셋 대로", "Sunset Boulevard"],
        [1941, "시민 케인", "Citizen Kane"]
      ]
    },
    {
      id: "cine_jeong", title: "정성일의 시네필 안내서", tag: "시네필", tagCls: "cine",
      list: [
        [1939, "게임의 규칙", "The Rules of the Game", 0, "fr"],
        [1941, "시민 케인", "Citizen Kane"],
        [1960, "네 멋대로 해라", "Breathless", 0, "fr"],
        [1953, "동경 이야기", "Tokyo Story", 0, "ja"],
        [1954, "이탈리아 여행", "Journey to Italy", 0, "it"],
        [1956, "수색자", "The Searchers"],
        [1958, "현기증", "Vertigo"],
        [1963, "8과 1/2", "8½", 0, "it"],
        [1966, "페르소나", "Persona", 0, "sv"],
        [1972, "대부", "The Godfather"],
        [1975, "거울", "Mirror", 0, "ru"],
        [1989, "비정성시", "A City of Sadness", 0, "zh"],
        [1991, "고령가 소년 살인사건", "A Brighter Summer Day", 0, "zh"],
        [1994, "사탄탱고", "Sátántangó", 0, "hu"],
        [1960, "하녀", "The Housemaid", 0, "ko"],
        [2001, "멀홀랜드 드라이브", "Mulholland Drive"]
      ]
    },
    {
      id: "cine_21c", title: "21세기 시네마 걸작선", tag: "명작 큐레이션", tagCls: "cine",
      list: [
        [2001, "멀홀랜드 드라이브", "Mulholland Drive"],
        [2000, "화양연화", "In the Mood for Love", 0, "cn"],
        [2007, "데어 윌 비 블러드", "There Will Be Blood"],
        [2001, "센과 치히로의 행방불명", "Spirited Away", 0, "ja"],
        [2000, "하나 그리고 둘", "Yi Yi", 0, "zh"],
        [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind"],
        [2007, "조디악", "Zodiac"],
        [2006, "칠드런 오브 맨", "Children of Men"],
        [2011, "트리 오브 라이프", "The Tree of Life"],
        [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"],
        [2014, "보이후드", "Boyhood"],
        [2015, "매드 맥스: 분노의 도로", "Mad Max: Fury Road"],
        [2016, "문라이트", "Moonlight"],
        [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"],
        [2019, "기생충", "Parasite", 496243],
        [2022, "애프터썬", "Aftersun"],
        [2023, "존 오브 인터레스트", "The Zone of Interest", 0, "de"]
      ]
    },
    {
      id: "cine_sight", title: "사이트 앤 사운드(Sight & Sound) 역대 위대한 영화", tag: "역대 명작", tagCls: "cine",
      list: [
        [1975, "잔느 딜망", "Jeanne Dielman, 23, quai du Commerce, 1080 Bruxelles", 0, "fr"],
        [1958, "현기증", "Vertigo"],
        [1941, "시민 케인", "Citizen Kane"],
        [1953, "동경 이야기", "Tokyo Story", 0, "ja"],
        [2000, "화양연화", "In the Mood for Love", 0, "cn"],
        [1968, "2001: 스페이스 오디세이", "2001: A Space Odyssey"],
        [1999, "아름다운 직업", "Beau Travail", 0, "fr"],
        [2001, "멀홀랜드 드라이브", "Mulholland Drive"],
        [1929, "카메라를 든 사나이", "Man with a Movie Camera"],
        [1952, "사랑은 비를 타고", "Singin' in the Rain"],
        [1927, "선라이즈", "Sunrise: A Song of Two Humans"],
        [1939, "게임의 규칙", "The Rules of the Game", 0, "fr"],
        [1963, "8과 1/2", "8½", 0, "it"],
        [1979, "잠입자", "Stalker", 0, "ru"],
        [1966, "페르소나", "Persona", 0, "sv"],
        [1990, "클로즈업", "Close-Up", 0, "fa"],
        [1928, "잔 다르크의 수난", "The Passion of Joan of Arc", 0, "fr"],
        [1972, "대부", "The Godfather"]
      ]
    },
    {
      id: "cine_nouvelle", title: "프랑스 누벨바그의 혁명", tag: "영화 사조", tagCls: "cine",
      list: [
        [1960, "네 멋대로 해라", "Breathless", 0, "fr"],
        [1959, "400번의 구타", "The 400 Blows", 0, "fr"],
        [1962, "5시부터 7시까지의 클레오", "Cléo from 5 to 7", 0, "fr"],
        [1962, "쥴 앤 짐", "Jules and Jim", 0, "fr"],
        [1963, "경멸", "Contempt", 0, "fr"],
        [1965, "미치광이 피에로", "Pierrot le Fou", 0, "fr"],
        [1959, "히로시마 내 사랑", "Hiroshima Mon Amour", 0, "fr"],
        [1961, "지난해 마리앙바드에서", "Last Year at Marienbad", 0, "fr"],
        [1962, "비브르 사 비", "Vivre Sa Vie", 0, "fr"],
        [1964, "쉘부르의 우산", "The Umbrellas of Cherbourg", 0, "fr"],
        [1967, "로슈포르의 연인들", "The Young Girls of Rochefort", 0, "fr"],
        [1969, "모드 집에서의 하룻밤", "My Night at Maud's", 0, "fr"],
        [1986, "녹색 광선", "The Green Ray", 0, "fr"],
        [1973, "아메리칸 나이트", "Day for Night", 0, "fr"],
        [1958, "사형대의 엘리베이터", "Elevator to the Gallows", 0, "fr"],
        [1959, "소매치기", "Pickpocket", 0, "fr"]
      ]
    },
    {
      id: "cine_neorealism", title: "이탈리아 네오리얼리즘과 황금기 거장", tag: "클래식", tagCls: "cine",
      list: [
        [1948, "자전거 도둑", "Bicycle Thieves", 0, "it"],
        [1945, "무방비 도시", "Rome, Open City", 0, "it"],
        [1952, "움베르토 D", "Umberto D.", 0, "it"],
        [1954, "길", "La Strada", 0, "it"],
        [1960, "달콤한 인생", "La Dolce Vita", 0, "it"],
        [1963, "8과 1/2", "8½", 0, "it"],
        [1960, "정사", "L'Avventura", 0, "it"],
        [1961, "밤", "La Notte", 0, "it"],
        [1962, "태양은 외로워", "L'Eclisse", 0, "it"],
        [1966, "욕망", "Blow-Up"],
        [1963, "레오파드", "The Leopard", 0, "it"],
        [1960, "로코와 그의 형제들", "Rocco and His Brothers", 0, "it"],
        [1970, "순응자", "The Conformist", 0, "it"],
        [1962, "마마 로마", "Mamma Roma", 0, "it"],
        [1968, "테오레마", "Teorema", 0, "it"],
        [1988, "시네마 천국", "Cinema Paradiso", 0, "it"]
      ]
    },
    {
      id: "cine_taiwan", title: "대만 뉴웨이브 — 에드워드 양 · 허우샤오시엔", tag: "대만 시네마", tagCls: "cine",
      list: [
        [2000, "하나 그리고 둘", "Yi Yi", 0, "zh"],
        [1991, "고령가 소년 살인사건", "A Brighter Summer Day", 0, "zh"],
        [1985, "타이페이 스토리", "Taipei Story", 0, "zh"],
        [1986, "공포분자", "Terrorizers", 0, "zh"],
        [1989, "비정성시", "A City of Sadness", 0, "zh"],
        [2001, "밀레니엄 맘보", "Millennium Mambo", 0, "zh"],
        [1986, "연연풍진", "Dust in the Wind", 0, "zh"],
        [1984, "동동적 가기", "A Summer at Grandpa's", 0, "zh"],
        [1993, "희몽인생", "The Puppetmaster", 0, "zh"],
        [1998, "해상화", "Flowers of Shanghai", 0, "zh"],
        [2015, "자객 섭은낭", "The Assassin", 0, "zh"],
        [1994, "애정만세", "Vive L'Amour", 0, "zh"],
        [1998, "구멍", "The Hole", 0, "zh"],
        [1994, "음식남녀", "Eat Drink Man Woman", 0, "zh"],
        [1993, "결혼 피로연", "The Wedding Banquet", 0, "zh"],
        [2019, "아호, 나의 아들", "A Sun", 0, "zh"]
      ]
    },
    {
      id: "cine_hk_wong", title: "왕가위와 홍콩의 밤, 네온 시네마", tag: "홍콩 시네마", tagCls: "cine",
      list: [
        [2000, "화양연화", "In the Mood for Love", 0, "cn"],
        [1994, "중경삼림", "Chungking Express", 0, "cn"],
        [1997, "해피 투게더", "Happy Together", 0, "cn"],
        [1995, "타락천사", "Fallen Angels", 0, "cn"],
        [1990, "아비정전", "Days of Being Wild", 0, "cn"],
        [1994, "동사서독", "Ashes of Time", 0, "cn"],
        [2004, "2046", "2046", 0, "cn"],
        [1988, "열혈남아", "As Tears Go By", 0, "cn"],
        [1996, "첨밀밀", "Comrades: Almost a Love Story", 0, "cn"],
        [2002, "무간도", "Infernal Affairs", 0, "cn"],
        [1986, "영웅본색", "A Better Tomorrow", 0, "cn"],
        [1989, "첩혈쌍웅", "The Killer", 0, "cn"],
        [1992, "첩혈속집", "Hard Boiled", 0, "cn"],
        [1997, "메이드 인 홍콩", "Made in Hong Kong", 0, "cn"],
        [2005, "흑사회", "Election", 0, "cn"],
        [2006, "익사일", "Exiled", 0, "cn"]
      ]
    },
    {
      id: "cine_iran", title: "이란 시네마의 시학 — 키아로스타미 · 파르하디 · 파나히", tag: "이란 시네마", tagCls: "cine",
      list: [
        [1990, "클로즈업", "Close-Up", 0, "fa"],
        [1987, "내 친구의 집은 어디인가", "Where Is the Friend's House?", 0, "fa"],
        [1997, "체리 향기", "Taste of Cherry", 0, "fa"],
        [1992, "그리고 삶은 계속된다", "Life, and Nothing More...", 0, "fa"],
        [1994, "올리브 나무 사이로", "Through the Olive Trees", 0, "fa"],
        [1999, "바람이 우리를 데려다 주리라", "The Wind Will Carry Us", 0, "fa"],
        [2010, "사랑을 카피하다", "Certified Copy", 0, "fr"],
        [2012, "사랑에 빠진 것처럼", "Like Someone in Love", 0, "ja"],
        [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"],
        [2009, "어바웃 엘리", "About Elly", 0, "fa"],
        [2016, "세일즈맨", "The Salesman", 0, "fa"],
        [2015, "택시", "Taxi", 0, "fa"],
        [1995, "하얀 풍선", "The White Balloon", 0, "fa"],
        [2022, "노 베어스", "No Bears", 0, "fa"],
        [2025, "그저 사고였을 뿐", "It Was Just an Accident", 0, "fa"],
        [1997, "천국의 아이들", "Children of Heaven", 0, "fa"]
      ]
    },
    {
      id: "cine_suspense", title: "히치콕에서 드 팔마까지, 서스펜스의 미학", tag: "서스펜스", tagCls: "cine",
      list: [
        [1960, "싸이코", "Psycho", 0, "en"],
        [1958, "현기증", "Vertigo", 0, "en"],
        [1954, "이창", "Rear Window", 0, "en"],
        [1959, "북북서로 진로를 돌려라", "North by Northwest", 0, "en"],
        [1946, "오명", "Notorious", 0, "en"],
        [1948, "로프", "Rope", 0, "en"],
        [1963, "새", "The Birds", 0, "en"],
        [1940, "레베카", "Rebecca", 0, "en"],
        [1951, "열차 안의 낯선 자들", "Strangers on a Train", 0, "en"],
        [1954, "다이얼 M을 돌려라", "Dial M for Murder", 0, "en"],
        [1981, "필사의 추적", "Blow Out", 0, "en"],
        [1980, "드레스드 투 킬", "Dressed to Kill", 0, "en"],
        [1984, "바디 더블", "Body Double", 0, "en"],
        [1976, "캐리", "Carrie", 0, "en"],
        [1983, "스카페이스", "Scarface", 0, "en"],
        [1987, "언터처블", "The Untouchables", 0, "en"],
        [1993, "칼리토", "Carlito's Way", 0, "en"],
        [2012, "패션, 위험한 열정", "Passion", 0, "en"]
      ]
    },
    {
      id: "cine_modern_suspense", title: "현대 서스펜스 · 심리 스릴러 걸작선", tag: "스릴러", tagCls: "cine",
      list: [
        [2007, "조디악", "Zodiac", 0, "en"],
        [2013, "프리즈너스", "Prisoners", 0, "en"],
        [2003, "살인의 추억", "Memories of Murder", 0, "ko"],
        [2018, "버닝", "Burning", 0, "ko"],
        [2005, "히든", "Caché", 0, "fr"],
        [1997, "큐어", "Cure", 0, "ja"],
        [1955, "디아볼릭", "Diabolique", 0, "fr"],
        [1991, "양들의 침묵", "The Silence of the Lambs", 0, "en"],
        [1995, "세븐", "Se7en", 0, "en"],
        [2003, "올드보이", "Oldboy", 0, "ko"],
        [2022, "헤어질 결심", "Decision to Leave", 0, "ko"],
        [2014, "나를 찾아줘", "Gone Girl", 0, "en"],
        [2010, "셔터 아일랜드", "Shutter Island", 0, "en"],
        [2014, "나이트크롤러", "Nightcrawler", 0, "en"],
        [2015, "시카리오: 암살자의 도시", "Sicario", 0, "en"],
        [2010, "그을린 사랑", "Incendies", 0, "fr"]
      ]
    },
    {
      id: "cine_newhollywood", title: "1970년대 아메리칸 뉴시네마 혁명", tag: "70s 클래식", tagCls: "cine",
      list: [
        [1972, "대부", "The Godfather"],
        [1974, "대부 2", "The Godfather Part II"],
        [1976, "택시 드라이버", "Taxi Driver"],
        [1974, "차이나타운", "Chinatown"],
        [1979, "지옥의 묵시록", "Apocalypse Now"],
        [1975, "뻐꾸기 둥지 위로 날아간 새", "One Flew Over the Cuckoo's Nest"],
        [1975, "뜨거운 오후", "Dog Day Afternoon"],
        [1974, "컨버세이션", "The Conversation"],
        [1975, "내슈빌", "Nashville"],
        [1975, "배리 린든", "Barry Lyndon"],
        [1978, "천국의 나날들", "Days of Heaven"],
        [1971, "프렌치 커넥션", "The French Connection"],
        [1978, "디어 헌터", "The Deer Hunter"],
        [1976, "네트워크", "Network"],
        [1976, "모두가 대통령의 사람들", "All the President's Men"],
        [1973, "황무지", "Badlands"]
      ]
    },
    {
      id: "cine_nordic", title: "북유럽 시네마 — 베르그만 · 트리에 · 카우리스마키", tag: "북유럽", tagCls: "cine",
      list: [
        [1966, "페르소나", "Persona", 0, "sv"],
        [1957, "제7의 봉인", "The Seventh Seal", 0, "sv"],
        [1957, "산딸기", "Wild Strawberries", 0, "sv"],
        [1982, "화니와 알렉산더", "Fanny and Alexander", 0, "sv"],
        [1978, "가을 소나타", "Autumn Sonata", 0, "sv"],
        [1972, "외침과 속삭임", "Cries and Whispers", 0, "sv"],
        [2011, "멜랑콜리아", "Melancholia"],
        [1996, "브레이킹 더 웨이브", "Breaking the Waves"],
        [2003, "도그빌", "Dogville"],
        [2000, "어둠 속의 댄서", "Dancer in the Dark"],
        [2002, "과거가 없는 남자", "The Man Without a Past", 0, "fi"],
        [2023, "사랑은 낙엽을 타고", "Fallen Leaves", 0, "fi"],
        [2020, "어나더 라운드", "Another Round", 0, "da"],
        [2021, "사랑할 땐 누구나 최악이 된다", "The Worst Person in the World", 0, "no"],
        [2012, "더 헌트", "The Hunt", 0, "da"],
        [2008, "렛 미 인", "Let the Right One In", 0, "sv"]
      ]
    },
    {
      id: "cine_japan_master", title: "일본 영화의 거장들 — 오즈 · 구로사와 · 고레에다", tag: "일본 시네마", tagCls: "cine",
      list: [
        [1953, "동경 이야기", "Tokyo Story", 0, "ja"],
        [1949, "만춘", "Late Spring", 0, "ja"],
        [1962, "꽁치의 맛", "An Autumn Afternoon", 0, "ja"],
        [1954, "7인의 사무라이", "Seven Samurai", 0, "ja"],
        [1950, "라쇼몽", "Rashomon", 0, "ja"],
        [1952, "이키루", "Ikiru", 0, "ja"],
        [1963, "천국과 지옥", "High and Low", 0, "ja"],
        [1985, "란", "Ran", 0, "ja"],
        [1953, "우게츠 이야기", "Ugetsu", 0, "ja"],
        [1954, "산쇼 다유", "Sansho the Bailiff", 0, "ja"],
        [1962, "할복", "Harakiri", 0, "ja"],
        [1964, "모래의 여자", "Woman in the Dunes", 0, "ja"],
        [2004, "아무도 모른다", "Nobody Knows", 0, "ja"],
        [2008, "걸어도 걸어도", "Still Walking", 0, "ja"],
        [2018, "어느 가족", "Shoplifters", 0, "ja"],
        [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"],
        [2023, "괴물", "Monster", 0, "ja"],
        [1997, "큐어", "Cure", 0, "ja"]
      ]
    },
    {
      id: "cine_neon_mubi", title: "NEON · MUBI 동시대 아트하우스 큐레이션", tag: "아트하우스", tagCls: "cine",
      list: [
        [2024, "아노라", "Anora"],
        [2024, "서브스턴스", "The Substance"],
        [2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"],
        [2023, "퍼펙트 데이즈", "Perfect Days", 0, "ja"],
        [2023, "사랑은 낙엽을 타고", "Fallen Leaves", 0, "fi"],
        [2023, "키메라", "La Chimera", 0, "it"],
        [2023, "악은 존재하지 않는다", "Evil Does Not Exist", 0, "ja"],
        [2022, "애프터썬", "Aftersun"],
        [2022, "헤어질 결심", "Decision to Leave", 0, "ko"],
        [2022, "슬픔의 삼각형", "Triangle of Sadness"],
        [2021, "사랑할 땐 누구나 최악이 된다", "The Worst Person in the World", 0, "no"],
        [2021, "티탄", "Titane", 0, "fr"],
        [2021, "쁘띠 마망", "Petite Maman", 0, "fr"],
        [2020, "퍼스트 카우", "First Cow"],
        [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"],
        [2019, "기생충", "Parasite", 496243]
      ]
    },
    {
      id: "cine_about_cinema", title: "영화를 사랑하는 영화, 시네마에 대한 헌사", tag: "메타 시네마", tagCls: "cine",
      list: [
        [1988, "시네마 천국", "Cinema Paradiso", 0, "it"],
        [1963, "8과 1/2", "8½", 0, "it"],
        [1973, "아메리칸 나이트", "Day for Night", 0, "fr"],
        [1950, "선셋 대로", "Sunset Boulevard"],
        [2022, "바빌론", "Babylon"],
        [2022, "파벨만스", "The Fabelmans"],
        [2019, "원스 어폰 어 타임... 인 할리우드", "Once Upon a Time... in Hollywood"],
        [2001, "멀홀랜드 드라이브", "Mulholland Drive"],
        [1952, "사랑은 비를 타고", "Singin' in the Rain"],
        [1963, "경멸", "Contempt", 0, "fr"],
        [1990, "클로즈업", "Close-Up", 0, "fa"],
        [1924, "셜록 주니어", "Sherlock Jr."],
        [2011, "휴고", "Hugo"],
        [1994, "에드 우드", "Ed Wood"],
        [1992, "플레이어", "The Player"],
        [2011, "아티스트", "The Artist"]
      ]
    },
    {
      id: "cine_jazz_music", title: "밤의 선율, 재즈와 음악이 흐르는 시네마", tag: "음악 · 재즈", tagCls: "cine",
      list: [
        [2016, "라라랜드", "La La Land"],
        [2014, "위플래쉬", "Whiplash"],
        [2018, "콜드 워", "Cold War", 0, "pl"],
        [2013, "인사이드 르윈", "Inside Llewyn Davis"],
        [2023, "블루 자이언트", "Blue Giant", 0, "ja"],
        [1958, "사형대의 엘리베이터", "Elevator to the Gallows", 0, "fr"],
        [2020, "소울", "Soul"],
        [1986, "라운드 미드나잇", "Round Midnight"],
        [1988, "버드", "Bird"],
        [1998, "피아니스트의 전설", "The Legend of 1900"],
        [2007, "원스", "Once"],
        [2016, "싱 스트리트", "Sing Street"],
        [1984, "아마데우스", "Amadeus"],
        [1964, "쉘부르의 우산", "The Umbrellas of Cherbourg", 0, "fr"],
        [2021, "틱, 틱... 붐!", "tick, tick... BOOM!"],
        [1999, "부에나 비스타 소셜 클럽", "Buena Vista Social Club", 0, "", true]
      ]
    },
    {
      id: "cine_winter_sea", title: "바다 · 안개 · 겨울의 고독한 풍경", tag: "무드 큐레이션", tagCls: "cine",
      list: [
        [1996, "파고", "Fargo"],
        [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind"],
        [2016, "맨체스터 바이 더 씨", "Manchester by the Sea"],
        [1995, "러브레터", "Love Letter", 0, "ja"],
        [2019, "윤희에게", "Moonlit Winter", 0, "ko"],
        [1963, "겨울 빛", "Winter Light", 0, "sv"],
        [1988, "안개 속의 풍경", "Landscape in the Mist", 0, "el"],
        [1998, "8월의 크리스마스", "Christmas in August", 0, "ko"],
        [2001, "봄날은 간다", "One Fine Spring Day", 0, "ko"],
        [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"],
        [2022, "이니셰린의 밴시", "The Banshees of Inisherin"],
        [2013, "이다", "Ida", 0, "pl"],
        [2015, "45년 후", "45 Years"],
        [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"],
        [1972, "솔라리스", "Solaris", 0, "ru"],
        [2015, "캐롤", "Carol"]
      ]
    },
    {
      id: "cine_ko_classic", title: "한국영화사의 고전과 모더니즘 (1960~2000)", tag: "한국영화사", tagCls: "cine", defaultLang: "ko",
      list: [
        [1960, "하녀", "The Housemaid"],
        [1961, "오발탄", "Aimless Bullet"],
        [1968, "휴일", "A Day Off"],
        [1961, "사랑방 손님과 어머니", "The Houseguest and My Mother"],
        [1961, "마부", "The Coachman"],
        [1975, "바보들의 행진", "The March of Fools"],
        [1981, "만다라", "Mandala"],
        [1985, "길소뜸", "Gilsoddeum"],
        [1993, "서편제", "Sopyonje"],
        [1996, "돼지가 우물에 빠진 날", "The Day a Pig Fell into the Well"],
        [1997, "초록물고기", "Green Fish"],
        [1998, "8월의 크리스마스", "Christmas in August"],
        [1999, "박하사탕", "Peppermint Candy"],
        [1999, "인정사정 볼 것 없다", "Nowhere to Hide"],
        [2000, "공동경비구역 JSA", "Joint Security Area"],
        [2001, "고양이를 부탁해", "Take Care of My Cat"]
      ]
    }
,
    {"id": "cine_ghibli", "title": "스튜디오 지브리 전집 컬렉션", "tag": "지브리", "tagCls": "cine", "defaultLang": "ja", "list": [[2001, "센과 치히로의 행방불명", "Spirited Away"], [1988, "이웃집 토토로", "My Neighbor Totoro"], [1997, "모노노케 히메", "Princess Mononoke"], [2004, "하울의 움직이는 성", "Howl's Moving Castle"], [1989, "마녀 배달부 키키", "Kiki's Delivery Service"], [1986, "천공의 성 라퓨타", "Castle in the Sky"], [1984, "바람계곡의 나우시카", "Nausicaä of the Valley of the Wind"], [1992, "붉은 돼지", "Porco Rosso"], [1995, "귀를 기울이면", "Whisper of the Heart"], [2008, "벼랑 위의 포뇨", "Ponyo"], [2013, "바람이 분다", "The Wind Rises"], [2013, "가구야 공주 이야기", "The Tale of the Princess Kaguya"], [1988, "반딧불이의 묘", "Grave of the Fireflies"], [1991, "추억은 방울방울", "Only Yesterday"], [2010, "마루 밑 아리에티", "Arrietty"], [2023, "그대들은 어떻게 살 것인가", "The Boy and the Heron"]]},
    {"id": "cine_pixar", "title": "픽사 애니메이션 명작선", "tag": "픽사", "tagCls": "cine", "list": [[1995, "토이 스토리", "Toy Story"], [2010, "토이 스토리 3", "Toy Story 3"], [2008, "월-E", "WALL·E"], [2015, "인사이드 아웃", "Inside Out"], [2017, "코코", "Coco"], [2020, "소울", "Soul"], [2009, "업", "Up"], [2007, "라따뚜이", "Ratatouille"], [2003, "니모를 찾아서", "Finding Nemo"], [2004, "인크레더블", "The Incredibles"], [2001, "몬스터 주식회사", "Monsters, Inc."], [2021, "루카", "Luca"], [2022, "메이의 새빨간 비밀", "Turning Red"], [2024, "인사이드 아웃 2", "Inside Out 2"]]},
    {"id": "cine_searchlight", "title": "서치라이트 픽처스(Searchlight) 걸작", "tag": "스튜디오", "tagCls": "cine", "list": [[2023, "가여운 것들", "Poor Things"], [2022, "이니셰린의 밴시", "The Banshees of Inisherin"], [2020, "노매드랜드", "Nomadland"], [2019, "조조 래빗", "Jojo Rabbit"], [2018, "더 페이버릿: 여왕의 여자", "The Favourite"], [2017, "쓰리 빌보드", "Three Billboards Outside Ebbing, Missouri"], [2017, "셰이프 오브 워터", "The Shape of Water"], [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel"], [2014, "버드맨", "Birdman"], [2013, "노예 12년", "12 Years a Slave"], [2010, "블랙 스완", "Black Swan"], [2009, "500일의 썸머", "500 Days of Summer"], [2008, "슬럼독 밀리어네어", "Slumdog Millionaire"], [2006, "미스 리틀 선샤인", "Little Miss Sunshine"]]},
    {"id": "cine_focus", "title": "포커스 피처스 아트하우스 컬렉션", "tag": "스튜디오", "tagCls": "cine", "list": [[2024, "콘클라베", "Conclave"], [2023, "바튼 아카데미", "The Holdovers"], [2022, "타르", "Tár"], [2021, "리코리쉬 피자", "Licorice Pizza"], [2018, "블랙클랜스맨", "BlacKkKlansman"], [2017, "팬텀 스레드", "Phantom Thread"], [2012, "문라이즈 킹덤", "Moonrise Kingdom"], [2007, "어톤먼트", "Atonement"], [2005, "브로크백 마운틴", "Brokeback Mountain"], [2005, "오만과 편견", "Pride & Prejudice"], [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind"], [2003, "사랑도 통역이 되나요?", "Lost in Translation"], [2002, "피아니스트", "The Pianist"], [2002, "파 프롬 헤븐", "Far from Heaven"]]},
    {"id": "dir_bong", "title": "봉준호 필모그래피 · 장르를 비트는 거장", "tag": "감독 특집", "tagCls": "cine", "list": [[2019, "기생충", "Parasite", 496243], [2003, "살인의 추억", "Memories of Murder", 0, "ko"], [2009, "마더", "Mother", 0, "ko"], [2006, "괴물", "The Host", 0, "ko"], [2013, "설국열차", "Snowpiercer"], [2017, "옥자", "Okja"], [2000, "플란다스의 개", "Barking Dogs Never Bite", 0, "ko"], [2025, "미키 17", "Mickey 17"]]},
    {"id": "dir_park", "title": "박찬욱의 미장센과 복수의 미학", "tag": "감독 특집", "tagCls": "cine", "list": [[2022, "헤어질 결심", "Decision to Leave", 0, "ko"], [2016, "아가씨", "The Handmaiden", 0, "ko"], [2003, "올드보이", "Oldboy", 0, "ko"], [2005, "친절한 금자씨", "Lady Vengeance", 0, "ko"], [2002, "복수는 나의 것", "Sympathy for Mr. Vengeance", 0, "ko"], [2000, "공동경비구역 JSA", "Joint Security Area", 0, "ko"], [2009, "박쥐", "Thirst", 0, "ko"], [2013, "스토커", "Stoker"], [2006, "싸이보그지만 괜찮아", "I'm a Cyborg, But That's OK", 0, "ko"], [2025, "어쩔수가없다", "No Other Choice", 0, "ko"]]},
    {"id": "dir_lee", "title": "이창동의 시선 · 삶과 문학의 영화", "tag": "감독 특집", "tagCls": "cine", "defaultLang": "ko", "list": [[2018, "버닝", "Burning"], [2010, "시", "Poetry"], [2007, "밀양", "Secret Sunshine"], [2002, "오아시스", "Oasis"], [1999, "박하사탕", "Peppermint Candy"], [1997, "초록물고기", "Green Fish"]]},
    {"id": "dir_hong", "title": "홍상수의 일상, 술자리, 그리고 대화", "tag": "감독 특집", "tagCls": "cine", "defaultLang": "ko", "list": [[2015, "지금은맞고그때는틀리다", "Right Now, Wrong Then"], [2017, "밤의 해변에서 혼자", "On the Beach at Night Alone"], [2020, "도망친 여자", "The Woman Who Ran"], [2022, "소설가의 영화", "The Novelist's Film"], [2017, "그 후", "The Day After"], [2010, "하하하", "Hahaha"], [2011, "북촌방향", "The Day He Arrives"], [2002, "생활의 발견", "On the Occasion of Remembering the Turning Gate"], [1998, "강원도의 힘", "The Power of Kangwon Province"], [1996, "돼지가 우물에 빠진 날", "The Day a Pig Fell into the Well"], [2024, "여행자의 필요", "A Traveler's Needs"], [2013, "우리 선희", "Our Sunhi"]]},
    {"id": "dir_nolan", "title": "크리스토퍼 놀란의 시간과 구조", "tag": "감독 특집", "tagCls": "cine", "list": [[2023, "오펜하이머", "Oppenheimer"], [2014, "인터스텔라", "Interstellar"], [2010, "인셉션", "Inception"], [2008, "다크 나이트", "The Dark Knight"], [2017, "덩케르크", "Dunkirk"], [2006, "프레스티지", "The Prestige"], [2000, "메멘토", "Memento"], [2020, "테넷", "Tenet"], [2005, "배트맨 비긴즈", "Batman Begins"], [2012, "다크 나이트 라이즈", "The Dark Knight Rises"], [2002, "인썸니아", "Insomnia"], [1998, "미행", "Following"]]},
    {"id": "dir_scorsese", "title": "마틴 스코세이지의 아메리카 연대기", "tag": "감독 특집", "tagCls": "cine", "list": [[1976, "택시 드라이버", "Taxi Driver"], [1990, "좋은 친구들", "GoodFellas"], [1980, "분노의 주먹", "Raging Bull"], [2013, "더 울프 오브 월 스트리트", "The Wolf of Wall Street"], [2006, "디파티드", "The Departed"], [2010, "셔터 아일랜드", "Shutter Island"], [1995, "카지노", "Casino"], [2019, "아이리시맨", "The Irishman"], [2023, "플라워 킬링 문", "Killers of the Flower Moon"], [2016, "사일런스", "Silence"], [1982, "코미디의 왕", "The King of Comedy"], [1985, "특근", "After Hours"], [1993, "순수의 시대", "The Age of Innocence"], [2011, "휴고", "Hugo"]]},
    {"id": "dir_fincher", "title": "데이비드 핀처의 집요한 시선", "tag": "감독 특집", "tagCls": "cine", "list": [[1995, "세븐", "Se7en"], [1999, "파이트 클럽", "Fight Club"], [2007, "조디악", "Zodiac"], [2010, "소셜 네트워크", "The Social Network"], [2014, "나를 찾아줘", "Gone Girl"], [2011, "밀레니엄: 여자를 증오한 남자들", "The Girl with the Dragon Tattoo"], [2008, "벤자민 버튼의 시간은 거꾸로 간다", "The Curious Case of Benjamin Button"], [1997, "더 게임", "The Game"], [2002, "패닉 룸", "Panic Room"], [2020, "맹크", "Mank"], [2023, "더 킬러", "The Killer"]]},
    {"id": "dir_tarantino", "title": "쿠엔틴 타란티노의 대사와 쾌감", "tag": "감독 특집", "tagCls": "cine", "list": [[1994, "펄프 픽션", "Pulp Fiction"], [1992, "저수지의 개들", "Reservoir Dogs"], [2009, "바스터즈: 거친 녀석들", "Inglourious Basterds"], [2012, "장고: 분노의 추적자", "Django Unchained"], [2019, "원스 어폰 어 타임... 인 할리우드", "Once Upon a Time... in Hollywood"], [2003, "킬 빌: 1부", "Kill Bill: Vol. 1"], [2004, "킬 빌: 2부", "Kill Bill: Vol. 2"], [1997, "재키 브라운", "Jackie Brown"], [2015, "헤이트풀 8", "The Hateful Eight"]]},
    {"id": "dir_kubrick", "title": "스탠리 큐브릭의 완벽주의 우주", "tag": "감독 특집", "tagCls": "cine", "list": [[1968, "2001: 스페이스 오디세이", "2001: A Space Odyssey"], [1980, "샤이닝", "The Shining"], [1971, "시계태엽 오렌지", "A Clockwork Orange"], [1975, "배리 린든", "Barry Lyndon"], [1964, "닥터 스트레인지러브", "Dr. Strangelove"], [1957, "영광의 길", "Paths of Glory"], [1987, "풀 메탈 재킷", "Full Metal Jacket"], [1999, "아이즈 와이드 샷", "Eyes Wide Shut"], [1956, "킬링", "The Killing"], [1960, "스파르타쿠스", "Spartacus"]]},
    {"id": "dir_pta", "title": "폴 토마스 앤더슨(PTA)의 세계", "tag": "감독 특집", "tagCls": "cine", "list": [[2007, "데어 윌 비 블러드", "There Will Be Blood"], [2012, "마스터", "The Master"], [2017, "팬텀 스레드", "Phantom Thread"], [1999, "매그놀리아", "Magnolia"], [1997, "부기 나이트", "Boogie Nights"], [2002, "펀치 드렁크 러브", "Punch-Drunk Love"], [2021, "리코리쉬 피자", "Licorice Pizza"], [2014, "인히어런트 바이스", "Inherent Vice"]]},
    {"id": "dir_coen", "title": "코엔 형제의 블랙 유머와 운명", "tag": "감독 특집", "tagCls": "cine", "list": [[2007, "노인을 위한 나라는 없다", "No Country for Old Men"], [1996, "파고", "Fargo"], [2013, "인사이드 르윈", "Inside Llewyn Davis"], [1998, "위대한 레보스키", "The Big Lebowski"], [1990, "밀러스 크로싱", "Miller's Crossing"], [1991, "바톤 핑크", "Barton Fink"], [2009, "시리어스 맨", "A Serious Man"], [2000, "오 형제여 어디에 있는가", "O Brother, Where Art Thou?"], [2010, "더 브레이브", "True Grit"], [1984, "블러드 심플", "Blood Simple"]]},
    {"id": "dir_villeneuve", "title": "드니 빌뇌브의 웅장한 스케일과 정적", "tag": "감독 특집", "tagCls": "cine", "list": [[2024, "듄: 파트 2", "Dune: Part Two"], [2021, "듄", "Dune"], [2017, "블레이드 러너 2049", "Blade Runner 2049"], [2016, "컨택트", "Arrival"], [2015, "시카리오: 암살자의 도시", "Sicario"], [2013, "프리즈너스", "Prisoners"], [2010, "그을린 사랑", "Incendies", 0, "fr"], [2013, "에너미", "Enemy"]]},
    {"id": "dir_wes", "title": "웨스 앤더슨의 파스텔 대칭 동화", "tag": "감독 특집", "tagCls": "cine", "list": [[2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel"], [2012, "문라이즈 킹덤", "Moonrise Kingdom"], [2009, "판타스틱 Mr. 폭스", "Fantastic Mr. Fox"], [2001, "로얄 테넌바움", "The Royal Tenenbaums"], [2018, "개들의 섬", "Isle of Dogs"], [2021, "프렌치 디스패치", "The French Dispatch"], [2023, "애스터로이드 시티", "Asteroid City"], [1998, "맥스군 사랑에 빠지다", "Rushmore"], [2007, "다즐링 주식회사", "The Darjeeling Limited"], [2004, "스티브 지소와의 해저 생활", "The Life Aquatic with Steve Zissou"]]},
    {"id": "dir_koreeda", "title": "고레에다 히로카즈 · 가족이라는 풍경", "tag": "감독 특집", "tagCls": "cine", "list": [[2018, "어느 가족", "Shoplifters", 0, "ja"], [2023, "괴물", "Monster", 0, "ja"], [2004, "아무도 모른다", "Nobody Knows", 0, "ja"], [2008, "걸어도 걸어도", "Still Walking", 0, "ja"], [2013, "그렇게 아버지가 된다", "Like Father, Like Son", 0, "ja"], [2015, "바닷마을 다이어리", "Our Little Sister", 0, "ja"], [2016, "태풍이 지나가고", "After the Storm", 0, "ja"], [1998, "원더풀 라이프", "After Life", 0, "ja"], [1995, "환상의 빛", "Maborosi", 0, "ja"], [2022, "브로커", "Broker", 0, "ko"]]},
    {"id": "dir_lanthimos", "title": "요르고스 란티모스의 기묘한 우화", "tag": "감독 특집", "tagCls": "cine", "list": [[2023, "가여운 것들", "Poor Things"], [2018, "더 페이버릿: 여왕의 여자", "The Favourite"], [2015, "더 랍스터", "The Lobster"], [2017, "킬링 디어", "The Killing of a Sacred Deer"], [2009, "송곳니", "Dogtooth", 0, "el"], [2024, "카인즈 오브 카인드니스", "Kinds of Kindness"]]},
    {"id": "dir_almodovar", "title": "페드로 알모도바르의 강렬한 색채와 열정", "tag": "감독 특집", "tagCls": "cine", "list": [[1999, "내 어머니의 모든 것", "All About My Mother", 0, "es"], [2002, "그녀에게", "Talk to Her", 0, "es"], [2006, "귀향", "Volver", 0, "es"], [2019, "페인 앤 글로리", "Pain and Glory", 0, "es"], [2011, "내가 사는 피부", "The Skin I Live In", 0, "es"], [1988, "신경쇠약 직전의 여자", "Women on the Verge of a Nervous Breakdown", 0, "es"], [2021, "패러렐 마더스", "Parallel Mothers", 0, "es"], [2024, "룸 넥스트 도어", "The Room Next Door"]]},
    {"id": "dir_lynch", "title": "데이비드 린치의 꿈과 악몽", "tag": "감독 특집", "tagCls": "cine", "list": [[2001, "멀홀랜드 드라이브", "Mulholland Drive"], [1986, "블루 벨벳", "Blue Velvet"], [1980, "엘리펀트 맨", "The Elephant Man"], [1977, "이레이저헤드", "Eraserhead"], [1997, "로스트 하이웨이", "Lost Highway"], [1999, "스트레이트 스토리", "The Straight Story"], [1990, "광란의 사랑", "Wild at Heart"], [1992, "트윈 픽스", "Twin Peaks: Fire Walk with Me"]]},
    {"id": "dir_spielberg", "title": "스티븐 스필버그 · 영화의 마법사", "tag": "감독 특집", "tagCls": "cine", "list": [[1993, "쉰들러 리스트", "Schindler's List"], [1993, "쥬라기 공원", "Jurassic Park"], [1998, "라이언 일병 구하기", "Saving Private Ryan"], [1975, "죠스", "Jaws"], [1982, "E.T.", "E.T. the Extra-Terrestrial"], [1981, "레이더스", "Raiders of the Lost Ark"], [2002, "캐치 미 이프 유 캔", "Catch Me If You Can"], [2002, "마이너리티 리포트", "Minority Report"], [2001, "A.I.", "A.I. Artificial Intelligence"], [2022, "파벨만스", "The Fabelmans"], [1977, "미지와의 조우", "Close Encounters of the Third Kind"], [2005, "뮌헨", "Munich"]]},
    {"id": "mood_rainy", "title": "비 오는 날 꺼내 보는 영화", "tag": "비 오는 날", "tagCls": "cine", "list": [[2000, "화양연화", "In the Mood for Love", 0, "cn"], [2003, "살인의 추억", "Memories of Murder", 0, "ko"], [2019, "기생충", "Parasite", 496243], [1995, "세븐", "Se7en"], [2022, "헤어질 결심", "Decision to Leave", 0, "ko"], [1976, "택시 드라이버", "Taxi Driver"], [2017, "블레이드 러너 2049", "Blade Runner 2049"], [1982, "블레이드 러너", "Blade Runner"], [2013, "어바웃 타임", "About Time"], [1952, "사랑은 비를 타고", "Singin' in the Rain"], [1988, "이웃집 토토로", "My Neighbor Totoro", 0, "ja"], [2013, "언어의 정원", "The Garden of Words", 0, "ja"], [1994, "쇼생크 탈출", "The Shawshank Redemption"], [2016, "곡성", "The Wailing", 0, "ko"], [2011, "미드나잇 인 파리", "Midnight in Paris"], [1979, "잠입자", "Stalker", 0, "ru"]]},
    {"id": "mood_summer", "title": "한여름의 기억, 햇살과 청량함", "tag": "여름 시네마", "tagCls": "cine", "list": [[2017, "콜 미 바이 유어 네임", "Call Me by Your Name"], [2022, "애프터썬", "Aftersun"], [1998, "8월의 크리스마스", "Christmas in August", 0, "ko"], [2019, "남매의 여름밤", "Moving On", 0, "ko"], [2017, "플로리다 프로젝트", "The Florida Project"], [1986, "스탠 바이 미", "Stand by Me"], [2006, "시간을 달리는 소녀", "The Girl Who Leapt Through Time", 0, "ja"], [2009, "썸머 워즈", "Summer Wars", 0, "ja"], [1999, "기쿠지로의 여름", "Kikujiro", 0, "ja"], [1994, "중경삼림", "Chungking Express", 0, "cn"], [2015, "바닷마을 다이어리", "Our Little Sister", 0, "ja"], [1986, "녹색 광선", "The Green Ray", 0, "fr"], [1954, "이창", "Rear Window"], [2012, "문라이즈 킹덤", "Moonrise Kingdom"]]},
    {"id": "mood_winter", "title": "눈 내리고 차가운 날, 여운이 길게 남는 겨울 영화", "tag": "겨울 시네마", "tagCls": "cine", "list": [[1995, "러브레터", "Love Letter", 0, "ja"], [2019, "윤희에게", "Moonlit Winter", 0, "ko"], [1996, "파고", "Fargo"], [2023, "바튼 아카데미", "The Holdovers"], [2008, "렛 미 인", "Let the Right One In", 0, "sv"], [2015, "캐롤", "Carol"], [2004, "이터널 선샤인", "Eternal Sunshine of the Spotless Mind", 38], [2018, "콜드 워", "Cold War", 440298, "pl"], [1963, "겨울 빛", "Winter Light", 0, "sv"], [2013, "설국열차", "Snowpiercer"], [2015, "레버넌트: 죽음에서 돌아온 자", "The Revenant", 281957], [1982, "괴물", "The Thing", 1091], [2021, "드라이브 마이 카", "Drive My Car", 758866, "ja"], [2014, "그랜드 부다페스트 호텔", "The Grand Budapest Hotel", 120467], [1980, "샤이닝", "The Shining", 694], [2013, "인사이드 르윈", "Inside Llewyn Davis"]]},
    {"id": "mood_road", "title": "로드무비 · 길 위에서 만나는 자유", "tag": "로드무비", "tagCls": "cine", "list": [[1984, "파리, 텍사스", "Paris, Texas"], [2006, "미스 리틀 선샤인", "Little Miss Sunshine"], [2020, "노매드랜드", "Nomadland"], [2021, "드라이브 마이 카", "Drive My Car", 0, "ja"], [2007, "인투 더 와일드", "Into the Wild"], [2014, "와일드", "Wild"], [2018, "그린 북", "Green Book"], [1991, "델마와 루이스", "Thelma & Louise"], [2013, "월터의 상상은 현실이 된다", "The Secret Life of Walter Mitty"], [2001, "이 투 마마", "Y Tu Mamá También", 0, "es"], [2004, "모터싸이클 다이어리", "The Motorcycle Diaries", 0, "es"], [1969, "이지 라이더", "Easy Rider"], [1999, "스트레이트 스토리", "The Straight Story"], [1974, "도시의 앨리스", "Alice in the Cities", 0, "de"]]},
    {"id": "mood_chamber", "title": "밀실과 한정된 공간의 극한 서스펜스", "tag": "밀실 스릴러", "tagCls": "cine", "list": [[1957, "12명의 성난 사람들", "12 Angry Men"], [1954, "이창", "Rear Window"], [1948, "로프", "Rope"], [2013, "로크", "Locke"], [2010, "베리드", "Buried"], [1982, "괴물", "The Thing"], [1979, "에이리언", "Alien"], [2016, "클로버필드 10번지", "10 Cloverfield Lane"], [1997, "큐브", "Cube"], [2014, "엑스 마키나", "Ex Machina"], [2015, "헤이트풀 8", "The Hateful Eight"], [2015, "룸", "Room"], [2013, "설국열차", "Snowpiercer"], [2002, "폰 부스", "Phone Booth"]]},
    {"id": "mood_court", "title": "숨 막히는 법정 드라마 · 진실 공방", "tag": "법정극", "tagCls": "cine", "list": [[1957, "12명의 성난 사람들", "12 Angry Men"], [1957, "검찰측 증인", "Witness for the Prosecution"], [2023, "추락의 해부", "Anatomy of a Fall", 0, "fr"], [1992, "어 퓨 굿 맨", "A Few Good Men"], [1962, "앵무새 죽이기", "To Kill a Mockingbird"], [1959, "살인의 해부", "Anatomy of a Murder"], [2015, "스포트라이트", "Spotlight"], [2013, "변호인", "The Attorney", 0, "ko"], [2019, "다크 워터스", "Dark Waters"], [2020, "트라이얼 오브 더 시카고 7", "The Trial of the Chicago 7"], [1993, "필라델피아", "Philadelphia"], [2011, "씨민과 나데르의 별거", "A Separation", 0, "fa"]]},
    {"id": "mood_food", "title": "식욕을 깨우는 음식 · 요리 시네마", "tag": "미식 시네마", "tagCls": "cine", "list": [[2018, "리틀 포레스트", "Little Forest", 0, "ko"], [2014, "아메리칸 셰프", "Chef"], [2007, "라따뚜이", "Ratatouille"], [1994, "음식남녀", "Eat Drink Man Woman", 0, "zh"], [2006, "카모메 식당", "Kamome Diner", 0, "ja"], [1985, "담뽀뽀", "Tampopo", 0, "ja"], [2023, "프렌치 수프", "The Taste of Things", 0, "fr"], [1987, "바베트의 만찬", "Babette's Feast", 0, "da"], [2009, "줄리 & 줄리아", "Julie & Julia"], [2022, "더 메뉴", "The Menu"], [2015, "앙: 단팥 인생 이야기", "Sweet Bean", 0, "ja"], [1996, "빅 나이트", "Big Night"]]},
    {"id": "mood_artist", "title": "예술가와 창작자의 치열한 초상", "tag": "예술가", "tagCls": "cine", "list": [[1984, "아마데우스", "Amadeus"], [2014, "위플래쉬", "Whiplash"], [2010, "블랙 스완", "Black Swan"], [2022, "타르", "Tár"], [2017, "팬텀 스레드", "Phantom Thread"], [2019, "타오르는 여인의 초상", "Portrait of a Lady on Fire", 0, "fr"], [2013, "인사이드 르윈", "Inside Llewyn Davis"], [2014, "버드맨", "Birdman"], [2024, "브루탈리스트", "The Brutalist"], [2017, "러빙 빈센트", "Loving Vincent"], [2002, "피아니스트", "The Pianist"], [2016, "라라랜드", "La La Land"], [2021, "틱, 틱... 붐!", "tick, tick... BOOM!"], [1966, "안드레이 루블료프", "Andrei Rublev", 0, "ru"]]},
    {"id": "mood_twist", "title": "예측 불가 · 완벽한 반전이 있는 영화", "tag": "반전 명작", "tagCls": "cine", "list": [[2003, "올드보이", "Oldboy", 0, "ko"], [1999, "식스 센스", "The Sixth Sense"], [1995, "유주얼 서스펙트", "The Usual Suspects"], [2000, "메멘토", "Memento"], [2010, "셔터 아일랜드", "Shutter Island"], [2006, "프레스티지", "The Prestige"], [2016, "아가씨", "The Handmaiden", 0, "ko"], [2019, "기생충", "Parasite", 496243], [2010, "그을린 사랑", "Incendies", 0, "fr"], [2016, "컨택트", "Arrival"], [2014, "나를 찾아줘", "Gone Girl"], [1999, "파이트 클럽", "Fight Club"], [2016, "인비저블 게스트", "The Invisible Guest", 0, "es"], [2001, "디 아더스", "The Others"]]},
    {"id": "mood_time", "title": "시간을 다루는 SF · 타임루프 걸작", "tag": "시간 SF", "tagCls": "cine", "list": [[2014, "인터스텔라", "Interstellar"], [2016, "컨택트", "Arrival"], [2014, "엣지 오브 투모로우", "Edge of Tomorrow"], [1995, "12 몽키즈", "12 Monkeys"], [2012, "루퍼", "Looper"], [2020, "테넷", "Tenet"], [2004, "프라이머", "Primer"], [1993, "사랑의 블랙홀", "Groundhog Day"], [2013, "어바웃 타임", "About Time"], [2006, "시간을 달리는 소녀", "The Girl Who Leapt Through Time", 0, "ja"], [1985, "백 투 더 퓨처", "Back to the Future"], [2020, "팜 스프링스", "Palm Springs"], [2013, "코히어런스", "Coherence"], [1962, "환송대", "La Jetée", 0, "fr"]]},
    {"id": "mood_dystopia", "title": "디스토피아와 근미래의 서늘한 경고", "tag": "디스토피아", "tagCls": "cine", "list": [[1982, "블레이드 러너", "Blade Runner"], [2017, "블레이드 러너 2049", "Blade Runner 2049"], [2006, "칠드런 오브 맨", "Children of Men"], [1997, "가타카", "Gattaca"], [1999, "매트릭스", "The Matrix"], [2013, "설국열차", "Snowpiercer"], [2015, "매드 맥스: 분노의 도로", "Mad Max: Fury Road"], [1985, "브라질", "Brazil"], [2005, "브이 포 벤데타", "V for Vendetta"], [1988, "아키라", "Akira", 0, "ja"], [1995, "공각기동대", "Ghost in the Shell", 0, "ja"], [2014, "엑스 마키나", "Ex Machina"], [2013, "그녀", "Her"], [1927, "메트로폴리스", "Metropolis", 0, "de"]]}
  ];

  var HOME_EXPLORE_DECKS = [
    { id: "exp_ko2000", title: "2000년대 한국영화 황금기", minMeta: 60, opts: { lang: "ko", from: "2000-01-01", to: "2009-12-31", sort: "vote_average.desc", minVotes: 180, minAvg: 7.2, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_hk90", title: "1990년대 홍콩 시네마", minMeta: 60, opts: { lang: "cn", from: "1986-01-01", to: "2004-12-31", sort: "vote_average.desc", minVotes: 150, minAvg: 7.2, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_french", title: "프랑스 시네마 명작선", minMeta: 65, opts: { lang: "fr", sort: "vote_average.desc", minVotes: 450, minAvg: 7.4, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_japan", title: "일본 시네마 · 애니메이션 명작", minMeta: 65, opts: { lang: "ja", sort: "vote_average.desc", minVotes: 600, minAvg: 7.5, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_italy", title: "이탈리아 시네마 클래식 · 모던", minMeta: 65, opts: { lang: "it", sort: "vote_average.desc", minVotes: 300, minAvg: 7.4, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_thriller", title: "숨 막히는 심리 스릴러 · 미스터리", minMeta: 65, opts: { genre: "53,9648", sort: "vote_average.desc", minVotes: 1200, minAvg: 7.4, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_sf", title: "상상력을 자극하는 SF 걸작", minMeta: 65, opts: { genre: "878", sort: "vote_average.desc", minVotes: 1500, minAvg: 7.4, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_noir", title: "긴장감 넘치는 범죄 · 누아르", minMeta: 65, opts: { genre: "80", sort: "vote_average.desc", minVotes: 1400, minAvg: 7.5, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_horror", title: "심야에 만나는 호러 · 오컬트", minMeta: 65, opts: { genre: "27", sort: "vote_average.desc", minVotes: 900, minAvg: 7.2, minRuntime: 75, withoutGenres: "10770,99" }, maxPage: 2 },
    { id: "exp_7080", title: "1970~80년대 시대의 걸작들", minMeta: 68, opts: { from: "1970-01-01", to: "1989-12-31", sort: "vote_average.desc", minVotes: 1000, minAvg: 7.6, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_90s", title: "1990년대 세계 영화 황금기", minMeta: 65, opts: { from: "1990-01-01", to: "1999-12-31", sort: "vote_average.desc", minVotes: 1400, minAvg: 7.6, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_ko2010", title: "2010년대 한국영화 수작선", minMeta: 60, opts: { lang: "ko", from: "2010-01-01", to: "2019-12-31", sort: "vote_average.desc", minVotes: 200, minAvg: 7.2, withoutGenres: "10770" }, maxPage: 3 },
    { id: "exp_2020s", title: "2020년대 평단 극찬 화제작", minMeta: 68, strictMeta: true, opts: { from: "2020-01-01", to: "2026-12-31", sort: "vote_average.desc", minVotes: 600, minAvg: 7.4, withoutGenres: "10770" }, maxPage: 3 },
    { id: "exp_uk", title: "영국 시네마 · 클래식과 모던", minMeta: 65, opts: { originCountry: "GB", sort: "vote_average.desc", minVotes: 700, minAvg: 7.4, minRuntime: 75, withoutGenres: "10770,99,16" }, maxPage: 3 },
    { id: "exp_spanish", title: "스페인 · 라틴 아메리카 시네마 명작", minMeta: 65, opts: { lang: "es", sort: "vote_average.desc", minVotes: 450, minAvg: 7.4, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_german", title: "독일 · 오스트리아 시네마 명작선", minMeta: 65, opts: { lang: "de", sort: "vote_average.desc", minVotes: 250, minAvg: 7.3, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_romance", title: "여운이 오래 남는 로맨스 · 멜로", minMeta: 65, opts: { genre: "10749", sort: "vote_average.desc", minVotes: 1000, minAvg: 7.4, withoutGenres: "10770,16" }, maxPage: 3 },
    { id: "exp_war", title: "묵직한 울림, 전쟁 · 역사 대서사시", minMeta: 68, opts: { genre: "10752", sort: "vote_average.desc", minVotes: 800, minAvg: 7.5, withoutGenres: "10770" }, maxPage: 2 },
    { id: "exp_docu", title: "현실보다 강렬한 극장판 다큐멘터리", minMeta: 68, opts: { genre: "99", allowDocu: true, sort: "vote_average.desc", minVotes: 300, minAvg: 7.6, minRuntime: 75, withoutGenres: "10770,10402" }, maxPage: 2 },
    {
      id: "exp_short", title: "95분 이내, 짧지만 강렬한 걸작",
      list: [
        [2004, "비포 선셋", "Before Sunset"],
        [1966, "페르소나", "Persona", 0, "sv"],
        [2018, "콜드 워", "Cold War", 0, "pl"],
        [2013, "이다", "Ida", 0, "pl"],
        [1950, "라쇼몽", "Rashomon", 0, "ja"],
        [1957, "영광의 길", "Paths of Glory"],
        [1960, "네 멋대로 해라", "Breathless", 0, "fr"],
        [1962, "5시부터 7시까지의 클레오", "Cléo from 5 to 7", 0, "fr"],
        [1948, "자전거 도둑", "Bicycle Thieves", 0, "it"],
        [1955, "사냥꾼의 밤", "The Night of the Hunter"],
        [2012, "프란시스 하", "Frances Ha"],
        [2021, "쁘띠 마망", "Petite Maman", 0, "fr"],
        [2002, "펀치 드렁크 러브", "Punch-Drunk Love"],
        [1996, "트레인스포팅", "Trainspotting"],
        [1998, "롤라 런", "Run Lola Run", 0, "de"],
        [1986, "스탠 바이 미", "Stand by Me"],
        [2017, "고스트 스토리", "A Ghost Story"],
        [2013, "로크", "Locke"],
        [2013, "그래비티", "Gravity"],
        [1959, "소매치기", "Pickpocket", 0, "fr"],
        [1945, "밀회", "Brief Encounter"],
        [1936, "모던 타임즈", "Modern Times"]
      ]
    }
,
    {"id": "eg_60s_drama", "title": "1960년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_crime", "title": "1960년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_thril", "title": "1960년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_rom", "title": "1960년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 200, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_com", "title": "1960년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_myst", "title": "1960년대 미스터리 · 추리", "minMeta": 62, "maxPage": 2, "opts": {"genre": "9648", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 160, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_war", "title": "1960년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 160, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_hist", "title": "1960년대 역사 · 실화 드라마", "minMeta": 65, "maxPage": 2, "opts": {"genre": "36", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 160, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_60s_adv", "title": "1960년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "1960-01-01", "to": "1969-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_70s_drama", "title": "1970년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 320, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_crime", "title": "1970년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 320, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_thril", "title": "1970년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 320, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_sf", "title": "1970년대 SF 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "878", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 230, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_70s_rom", "title": "1970년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 230, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_com", "title": "1970년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 320, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_act", "title": "1970년대 액션 명작", "minMeta": 60, "maxPage": 2, "opts": {"genre": "28", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 320, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_hor", "title": "1970년대 호러 · 오컬트", "minMeta": 60, "maxPage": 2, "opts": {"genre": "27", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 176, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_myst", "title": "1970년대 미스터리 · 추리", "minMeta": 62, "maxPage": 2, "opts": {"genre": "9648", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 176, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_war", "title": "1970년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 176, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_hist", "title": "1970년대 역사 · 실화 드라마", "minMeta": 65, "maxPage": 2, "opts": {"genre": "36", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 176, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_70s_adv", "title": "1970년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "1970-01-01", "to": "1979-12-31", "sort": "vote_average.desc", "minVotes": 320, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_80s_drama", "title": "1980년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 450, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_crime", "title": "1980년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 450, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_thril", "title": "1980년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 450, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_sf", "title": "1980년대 SF 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "878", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 324, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_80s_rom", "title": "1980년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 324, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_com", "title": "1980년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 450, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_act", "title": "1980년대 액션 명작", "minMeta": 60, "maxPage": 2, "opts": {"genre": "28", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 450, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_hor", "title": "1980년대 호러 · 오컬트", "minMeta": 60, "maxPage": 2, "opts": {"genre": "27", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 247, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_war", "title": "1980년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 247, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_80s_anim", "title": "1980년대 애니메이션 명작", "minMeta": 65, "maxPage": 2, "opts": {"genre": "16", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 247, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_80s_adv", "title": "1980년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 450, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_80s_fant", "title": "1980년대 판타지 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "14", "from": "1980-01-01", "to": "1989-12-31", "sort": "vote_average.desc", "minVotes": 324, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_90s_drama", "title": "1990년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 650, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_crime", "title": "1990년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 650, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_thril", "title": "1990년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 650, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_sf", "title": "1990년대 SF 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "878", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 468, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_90s_rom", "title": "1990년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 468, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_com", "title": "1990년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 650, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_act", "title": "1990년대 액션 명작", "minMeta": 60, "maxPage": 2, "opts": {"genre": "28", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 650, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_hor", "title": "1990년대 호러 · 오컬트", "minMeta": 60, "maxPage": 2, "opts": {"genre": "27", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 357, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_myst", "title": "1990년대 미스터리 · 추리", "minMeta": 62, "maxPage": 2, "opts": {"genre": "9648", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 357, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_war", "title": "1990년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 357, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_hist", "title": "1990년대 역사 · 실화 드라마", "minMeta": 65, "maxPage": 2, "opts": {"genre": "36", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 357, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_90s_anim", "title": "1990년대 애니메이션 명작", "minMeta": 65, "maxPage": 2, "opts": {"genre": "16", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 357, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_90s_adv", "title": "1990년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 650, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_90s_fant", "title": "1990년대 판타지 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "14", "from": "1990-01-01", "to": "1999-12-31", "sort": "vote_average.desc", "minVotes": 468, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_00s_drama", "title": "2000년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 800, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_crime", "title": "2000년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 800, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_thril", "title": "2000년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 800, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_sf", "title": "2000년대 SF 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "878", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 576, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_00s_rom", "title": "2000년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 576, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_com", "title": "2000년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 800, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_act", "title": "2000년대 액션 명작", "minMeta": 60, "maxPage": 2, "opts": {"genre": "28", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 800, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_hor", "title": "2000년대 호러 · 오컬트", "minMeta": 60, "maxPage": 2, "opts": {"genre": "27", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 440, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_myst", "title": "2000년대 미스터리 · 추리", "minMeta": 62, "maxPage": 2, "opts": {"genre": "9648", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 440, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_war", "title": "2000년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 440, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_hist", "title": "2000년대 역사 · 실화 드라마", "minMeta": 65, "maxPage": 2, "opts": {"genre": "36", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 440, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_00s_anim", "title": "2000년대 애니메이션 명작", "minMeta": 65, "maxPage": 2, "opts": {"genre": "16", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 440, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_00s_adv", "title": "2000년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 800, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_00s_fant", "title": "2000년대 판타지 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "14", "from": "2000-01-01", "to": "2009-12-31", "sort": "vote_average.desc", "minVotes": 576, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_10s_drama", "title": "2010년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 950, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_crime", "title": "2010년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 950, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_thril", "title": "2010년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 950, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_sf", "title": "2010년대 SF 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "878", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 684, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_10s_rom", "title": "2010년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 684, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_com", "title": "2010년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 950, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_act", "title": "2010년대 액션 명작", "minMeta": 60, "maxPage": 2, "opts": {"genre": "28", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 950, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_hor", "title": "2010년대 호러 · 오컬트", "minMeta": 60, "maxPage": 2, "opts": {"genre": "27", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 522, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_myst", "title": "2010년대 미스터리 · 추리", "minMeta": 62, "maxPage": 2, "opts": {"genre": "9648", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 522, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_war", "title": "2010년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 522, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_hist", "title": "2010년대 역사 · 실화 드라마", "minMeta": 65, "maxPage": 2, "opts": {"genre": "36", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 522, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_10s_anim", "title": "2010년대 애니메이션 명작", "minMeta": 65, "maxPage": 2, "opts": {"genre": "16", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 522, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_10s_adv", "title": "2010년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 950, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_10s_fant", "title": "2010년대 판타지 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "14", "from": "2010-01-01", "to": "2019-12-31", "sort": "vote_average.desc", "minVotes": 684, "minAvg": 7.3, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_20s_drama", "title": "2020년대 드라마 걸작", "minMeta": 64, "maxPage": 2, "opts": {"genre": "18", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 400, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_crime", "title": "2020년대 범죄 · 누아르", "minMeta": 64, "maxPage": 2, "opts": {"genre": "80", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 400, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_thril", "title": "2020년대 심리 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"genre": "53", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 400, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_sf", "title": "2020년대 SF 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "878", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 288, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_20s_rom", "title": "2020년대 로맨스 · 멜로", "minMeta": 62, "maxPage": 2, "opts": {"genre": "10749", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 288, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_com", "title": "2020년대 코미디 · 위트", "minMeta": 62, "maxPage": 2, "opts": {"genre": "35", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 400, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_act", "title": "2020년대 액션 명작", "minMeta": 60, "maxPage": 2, "opts": {"genre": "28", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 400, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_hor", "title": "2020년대 호러 · 오컬트", "minMeta": 60, "maxPage": 2, "opts": {"genre": "27", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_myst", "title": "2020년대 미스터리 · 추리", "minMeta": 62, "maxPage": 2, "opts": {"genre": "9648", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_war", "title": "2020년대 전쟁 · 시대극", "minMeta": 65, "maxPage": 2, "opts": {"genre": "10752", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_hist", "title": "2020년대 역사 · 실화 드라마", "minMeta": 65, "maxPage": 2, "opts": {"genre": "36", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99,16"}},
    {"id": "eg_20s_anim", "title": "2020년대 애니메이션 명작", "minMeta": 65, "maxPage": 2, "opts": {"genre": "16", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 220, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_20s_adv", "title": "2020년대 어드벤처 · 모험", "minMeta": 60, "maxPage": 2, "opts": {"genre": "12", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 400, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "eg_20s_fant", "title": "2020년대 판타지 걸작", "minMeta": 62, "maxPage": 2, "opts": {"genre": "14", "from": "2020-01-01", "to": "2026-12-31", "sort": "vote_average.desc", "minVotes": 288, "minAvg": 7.2, "minRuntime": 75, "withoutGenres": "10770,99"}},
    {"id": "w_ko_crime", "title": "한국 범죄 · 스릴러 명작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "80|53", "minVotes": 120, "minAvg": 7.0}},
    {"id": "w_ko_rom", "title": "한국 로맨스 · 멜로 수작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "10749", "minVotes": 80, "minAvg": 7.0}},
    {"id": "w_ko_drama", "title": "한국 드라마 · 휴먼 걸작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "18", "minVotes": 150, "minAvg": 7.2}},
    {"id": "w_ko_com", "title": "한국 코미디 · 블랙코미디", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "35", "minVotes": 100, "minAvg": 7.1}},
    {"id": "w_ko_hor", "title": "한국 공포 · 오컬트 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "27", "minVotes": 90, "minAvg": 7.0}},
    {"id": "w_ko_act", "title": "한국 액션 · 누아르 수작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "28", "minVotes": 140, "minAvg": 7.0}},
    {"id": "w_ko_2020s", "title": "2020년대 한국영화 화제작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "from": "2020-01-01", "minVotes": 80, "minAvg": 7.0}},
    {"id": "w_ko_hist", "title": "한국 시대극 · 역사 영화", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ko", "genre": "36|10752", "minVotes": 80, "minAvg": 7.0}},
    {"id": "w_ja_drama", "title": "일본 드라마 · 일상 영화 명작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "lang": "ja", "genre": "18", "minVotes": 180, "minAvg": 7.3}},
    {"id": "w_ja_anim", "title": "일본 극장판 애니메이션 걸작선", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ja", "genre": "16", "minVotes": 450, "minAvg": 7.5}},
    {"id": "w_ja_thril", "title": "일본 심리 스릴러 · 미스터리", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "lang": "ja", "genre": "53|9648", "minVotes": 120, "minAvg": 7.1}},
    {"id": "w_ja_rom", "title": "일본 로맨스 · 청춘 영화", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "lang": "ja", "genre": "10749", "minVotes": 150, "minAvg": 7.2}},
    {"id": "w_ja_classic", "title": "일본 고전 시네마 (1950~70년대)", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ja", "from": "1950-01-01", "to": "1979-12-31", "minVotes": 140, "minAvg": 7.5}},
    {"id": "w_ja_2010s", "title": "2010~20년대 일본 실사 명작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "lang": "ja", "from": "2010-01-01", "minVotes": 150, "minAvg": 7.3}},
    {"id": "w_fr_rom", "title": "프랑스 로맨스 · 감성 드라마", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "fr", "genre": "10749", "minVotes": 220, "minAvg": 7.2}},
    {"id": "w_fr_crime", "title": "프랑스 범죄 · 스릴러 · 누아르", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "fr", "genre": "80|53", "minVotes": 180, "minAvg": 7.2}},
    {"id": "w_fr_com", "title": "프랑스 코미디 · 위트 걸작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "fr", "genre": "35", "minVotes": 250, "minAvg": 7.2}},
    {"id": "w_fr_classic", "title": "프랑스 클래식 (1950~70년대)", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "fr", "from": "1950-01-01", "to": "1979-12-31", "minVotes": 180, "minAvg": 7.4}},
    {"id": "w_fr_modern", "title": "2010~20년대 프랑스 동시대 영화", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "fr", "from": "2010-01-01", "minVotes": 260, "minAvg": 7.2}},
    {"id": "w_it_classic", "title": "이탈리아 클래식 (1945~79년)", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "it", "from": "1945-01-01", "to": "1979-12-31", "minVotes": 180, "minAvg": 7.4}},
    {"id": "w_it_modern", "title": "이탈리아 모던 드라마 · 로맨스", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "it", "from": "1980-01-01", "minVotes": 200, "minAvg": 7.3}},
    {"id": "w_es_thril", "title": "스페인 · 라틴 반전 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "es", "genre": "53|9648", "minVotes": 220, "minAvg": 7.2}},
    {"id": "w_es_drama", "title": "스페인 · 라틴 드라마 걸작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "es", "genre": "18", "minVotes": 250, "minAvg": 7.3}},
    {"id": "w_de_drama", "title": "독일 · 오스트리아 드라마 · 역사", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "de", "genre": "18|36", "minVotes": 180, "minAvg": 7.3}},
    {"id": "w_uk_crime", "title": "영국 범죄 · 블랙코미디", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "originCountry": "GB", "genre": "80|35", "minVotes": 600, "minAvg": 7.2}},
    {"id": "w_uk_rom", "title": "영국 로맨스 · 시대극 멜로", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "originCountry": "GB", "genre": "10749", "minVotes": 550, "minAvg": 7.2}},
    {"id": "w_uk_thril", "title": "영국 미스터리 · 스릴러", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "originCountry": "GB", "genre": "53|9648", "minVotes": 600, "minAvg": 7.2}},
    {"id": "w_nordic_sv", "title": "스웨덴 시네마 걸작선", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "sv", "minVotes": 120, "minAvg": 7.2}},
    {"id": "w_nordic_da", "title": "덴마크 시네마 · 북유럽 수작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "da", "minVotes": 120, "minAvg": 7.2}},
    {"id": "w_hk_action", "title": "홍콩 액션 · 누아르 · 무협", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "cn", "genre": "28|80", "minVotes": 120, "minAvg": 7.1}},
    {"id": "w_zh_drama", "title": "중화권 · 대만 드라마 걸작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "zh", "genre": "18", "minVotes": 120, "minAvg": 7.3}},
    {"id": "w_iran", "title": "이란 시네마 평단 극찬작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "fa", "minVotes": 80, "minAvg": 7.3}},
    {"id": "w_poland", "title": "폴란드 · 동유럽 아트하우스", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "pl", "minVotes": 80, "minAvg": 7.2}},
    {"id": "w_russia", "title": "러시아 · 구소련 시네마 걸작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "ru", "minVotes": 120, "minAvg": 7.4}},
    {"id": "w_brazil", "title": "브라질 · 남미 시네마 수작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "pt", "minVotes": 140, "minAvg": 7.3}},
    {"id": "w_india", "title": "인도 시네마 고평점 걸작선", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "hi", "minVotes": 220, "minAvg": 7.5}},
    {"id": "w_us_4050", "title": "1940~50년대 할리우드 황금기 고전", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99", "lang": "en", "from": "1940-01-01", "to": "1959-12-31", "minVotes": 350, "minAvg": 7.5}},
    {"id": "w_us_indie90", "title": "1990년대 미국 인디 · 드라마 명작", "minMeta": 62, "maxPage": 2, "opts": {"sort": "vote_average.desc", "minRuntime": 75, "withoutGenres": "10770,99,16", "lang": "en", "genre": "18", "from": "1990-01-01", "to": "1999-12-31", "minVotes": 600, "minAvg": 7.4}},
    {"id": "x_short_com", "title": "100분 이내 가볍게 웃는 코미디", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "35", "maxRuntime": 100, "minRuntime": 75, "minVotes": 700, "minAvg": 7.1, "withoutGenres": "10770,99,16"}},
    {"id": "x_short_thril", "title": "100분 이내 숨 막히는 스릴러", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "53", "maxRuntime": 100, "minRuntime": 75, "minVotes": 600, "minAvg": 7.1, "withoutGenres": "10770,99,16"}},
    {"id": "x_short_rom", "title": "100분 이내 여운 남는 로맨스", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "10749", "maxRuntime": 100, "minRuntime": 75, "minVotes": 450, "minAvg": 7.2, "withoutGenres": "10770,99,16"}},
    {"id": "x_short_hor", "title": "95분 이내 짧고 강렬한 공포 영화", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "27", "maxRuntime": 95, "minRuntime": 75, "minVotes": 500, "minAvg": 7.0, "withoutGenres": "10770,99,16"}},
    {"id": "x_short_drama", "title": "95분 이내 압축된 밀도의 드라마", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "18", "maxRuntime": 95, "minRuntime": 75, "minVotes": 600, "minAvg": 7.4, "withoutGenres": "10770,99,16"}},
    {"id": "x_long_epic", "title": "150분 이상 묵직한 대서사시", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "18", "minRuntime": 150, "minVotes": 900, "minAvg": 7.6, "withoutGenres": "10770,99,16"}},
    {"id": "x_long_sf", "title": "145분 이상 광활한 SF · 판타지 대작", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "878|14", "minRuntime": 145, "minVotes": 1000, "minAvg": 7.4, "withoutGenres": "10770,99,16"}},
    {"id": "x_long_crime", "title": "145분 이상 대하 범죄 · 누아르", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "80", "minRuntime": 145, "minVotes": 800, "minAvg": 7.5, "withoutGenres": "10770,99,16"}},
    {"id": "x_crime_com", "title": "범죄 × 코미디 · 케이퍼와 블랙유머", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "80,35", "minRuntime": 80, "minVotes": 650, "minAvg": 7.2, "withoutGenres": "10770,99,16"}},
    {"id": "x_sf_hor", "title": "우주와 심연 · SF 호러 걸작", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "878,27", "minRuntime": 80, "minVotes": 500, "minAvg": 7.1, "withoutGenres": "10770,99,16"}},
    {"id": "x_sf_rom", "title": "SF × 로맨스 · 시간을 건너는 사랑", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "878,10749", "minRuntime": 80, "minVotes": 450, "minAvg": 7.2, "withoutGenres": "10770,99"}},
    {"id": "x_myst_hor", "title": "미스터리 × 호러 · 서늘한 수수께끼", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "9648,27", "minRuntime": 80, "minVotes": 600, "minAvg": 7.1, "withoutGenres": "10770,99,16"}},
    {"id": "x_rom_com", "title": "로맨틱 코미디 · 기분 좋은 설렘", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "10749,35", "minRuntime": 80, "minVotes": 900, "minAvg": 7.2, "withoutGenres": "10770,99,16"}},
    {"id": "x_music_drama", "title": "음악이 흐르는 드라마 · 뮤지컬", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "10402,18", "minRuntime": 80, "minVotes": 500, "minAvg": 7.3, "withoutGenres": "10770,99"}},
    {"id": "x_war_hist", "title": "역사의 한복판 · 전쟁 실화 대작", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "10752,36", "minRuntime": 85, "minVotes": 600, "minAvg": 7.4, "withoutGenres": "10770,99,16"}},
    {"id": "x_western", "title": "서부극 클래식과 네오 웨스턴", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "37", "minRuntime": 80, "minVotes": 400, "minAvg": 7.3, "withoutGenres": "10770,99,16"}},
    {"id": "x_act_thril", "title": "숨 돌릴 틈 없는 액션 스릴러", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "28,53", "minRuntime": 85, "minVotes": 1200, "minAvg": 7.3, "withoutGenres": "10770,99,16"}},
    {"id": "x_act_sf", "title": "폭발적 쾌감의 SF 액션 블록버스터", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "28,878", "minRuntime": 85, "minVotes": 1400, "minAvg": 7.3, "withoutGenres": "10770,99,16"}},
    {"id": "x_fam_anim", "title": "어른도 울리는 가족 · 애니메이션", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "16,10751", "minRuntime": 78, "minVotes": 900, "minAvg": 7.5, "withoutGenres": "10770,99"}},
    {"id": "x_adv_fant", "title": "광활한 세계관 · 어드벤처 판타지", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "12,14", "minRuntime": 85, "minVotes": 1100, "minAvg": 7.3, "withoutGenres": "10770,99"}},
    {"id": "x_crime_myst", "title": "정교한 두뇌전 · 범죄 미스터리", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "80,9648", "minRuntime": 85, "minVotes": 700, "minAvg": 7.3, "withoutGenres": "10770,99,16"}},
    {"id": "x_drama_thril", "title": "묵직한 심리전 · 드라마 스릴러", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "18,53", "minRuntime": 85, "minVotes": 1000, "minAvg": 7.5, "withoutGenres": "10770,99,16"}},
    {"id": "x_hist_thril", "title": "실화 기반 첩보 · 역사 스릴러", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "36,53", "minRuntime": 85, "minVotes": 450, "minAvg": 7.2, "withoutGenres": "10770,99,16"}},
    {"id": "x_drama_com", "title": "웃음 끝에 여운 · 드라마 코미디", "minMeta": 63, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "18,35", "minRuntime": 85, "minVotes": 1000, "minAvg": 7.5, "withoutGenres": "10770,99,16"}},
    {"id": "x_mid_gem", "title": "입소문으로 살아남은 저평가 수작", "minMeta": 65, "strictMeta": true, "maxPage": 2, "opts": {"sort": "vote_average.desc", "genre": "18|53", "minRuntime": 85, "minVotes": 350, "maxVotes": 2200, "minAvg": 7.4, "withoutGenres": "10770,99,16,10402"}}
  ];

  var HOME_TREND_DECKS = [
    { id: "tr_now",        title: "지금 한국 극장 상영작 · 기대작",    tag: "현재 상영", kind: "nowPlaying" },
    { id: "tr_trending",   title: "지금 인기 있는 호평작",              tag: "트렌드",    minMeta: 60, opts: { sort: "popularity.desc", minVotes: 250, minAvg: 6.9, minRuntime: 75, withoutGenres: "10770,99" }, maxPage: 3 },
    { id: "tr_most",       title: "가장 평가가 많이 된 명작",            tag: "인기 명작", minMeta: 62, opts: { sort: "vote_count.desc", minVotes: 500, minAvg: 7.3, minRuntime: 75, withoutGenres: "10770,99" }, maxPage: 3 },
    { id: "tr_ko",         title: "한국영화 추천 명작",                  tag: "한국영화",  minMeta: 60, opts: { lang: "ko", sort: "vote_count.desc", minVotes: 150, minAvg: 7.0, minRuntime: 75, withoutGenres: "10770,99" }, maxPage: 3 },
    { id: "tr_hidden",     title: "숨은 보석 같은 고평점 명작",          tag: "숨은 명작", minMeta: 65, strictMeta: true, opts: { sort: "vote_average.desc", minVotes: 400, maxVotes: 3200, minAvg: 7.5, minRuntime: 80, withoutGenres: "10770,16,99,10402" }, maxPage: 4 },
    { id: "tr_classic",    title: "시간이 흘러도 빛나는 클래식 걸작",    tag: "클래식",    minMeta: 65, opts: { to: "1979-12-31", sort: "vote_average.desc", minVotes: 600, minAvg: 7.6, minRuntime: 75, withoutGenres: "10770,99,10402" }, maxPage: 3 },
    { id: "tr_recent_gem", title: "최근 5년, 놓치기 아까운 수작",        tag: "최근 수작", minMeta: 65, strictMeta: true, opts: { from: "2021-01-01", sort: "vote_average.desc", minVotes: 350, maxVotes: 3500, minAvg: 7.4, minRuntime: 80, withoutGenres: "10770,16,99,10402" }, maxPage: 3 },
    { id: "tr_90min",      title: "100분 이내, 부담 없는 고평점 영화",   tag: "짧은 명작", minMeta: 62, opts: { sort: "vote_average.desc", minVotes: 700, minAvg: 7.4, minRuntime: 75, maxRuntime: 100, withoutGenres: "10770,99,16,10402" }, maxPage: 3 },
    { id: "tr_epic",       title: "150분 이상, 압도적 스케일의 대작",    tag: "대서사시",  minMeta: 65, opts: { sort: "vote_average.desc", minVotes: 900, minAvg: 7.6, minRuntime: 150, withoutGenres: "10770,99,16,10402" }, maxPage: 2 },
    { id: "tr_world",      title: "할리우드 너머, 세계 영화 고평점 추천",tag: "세계 영화", minMeta: 65, opts: { nonEn: true, sort: "vote_average.desc", minVotes: 400, minAvg: 7.6, minRuntime: 80, withoutGenres: "10770,99,16,10402" }, maxPage: 4 }
  ];

  var HOME_CUR_LS_KEY = "wr_home_cur_cache_v3";
  var HOME_ROT_LS_KEY = "wr_home_rot_v1";
  try { localStorage.removeItem("wr_home_cur_cache_v1"); localStorage.removeItem("wr_home_cur_cache_v2"); } catch (e) {}
  var mHomeCurStore = (function () {
    try {
      var raw = JSON.parse(localStorage.getItem(HOME_CUR_LS_KEY) || "{}");
      if (raw && typeof raw === "object") return raw;
    } catch (e) {}
    return {};
  })();
  var _curSaveT = 0;
  function saveHomeCurStore() {
    if (_curSaveT) return;
    var flush = function () {
      _curSaveT = 0;
      try {
        var keys = Object.keys(mHomeCurStore);
        if (keys.length > 1200) {
          keys.slice(0, keys.length - 1000).forEach(function (k) { delete mHomeCurStore[k]; });
        }
        localStorage.setItem(HOME_CUR_LS_KEY, JSON.stringify(mHomeCurStore));
      } catch (e) {}
    };
    if (typeof requestIdleCallback === "function") _curSaveT = requestIdleCallback(flush, { timeout: 1400 });
    else _curSaveT = setTimeout(flush, 160);
  }

  /* ── 0.05초 큐레이션 로딩: 서버 RAM/DB 전체 520편 스냅샷을 1회(~10KB gzip) 경량 동기화 ── */
  var mCurSnapDone = false;
  var mCurSnapProm = null;
  var mHomeCuratedFailTs = {};
  function syncHomeCuratedSnapshot() {
    if (mCurSnapProm) return mCurSnapProm;
    if (!(location.protocol === "http:" || location.protocol === "https:")) {
      mCurSnapDone = true;
      return Promise.resolve(0);
    }
    var _eb = (window.__FA_EARLY__ && window.__FA_EARLY__.boot) ? window.__FA_EARLY__.boot : null;
    var srcProm = _eb
      ? _eb.then(function (bundle) {
          if (bundle && bundle.ok) {
            // 1) base 5종(most/trending/ko/top/now) 즉시 적재 -> 추가 /api/home/base-bundle 왕복 0회!
            var b = bundle.base;
            var baseDirty = false;
            if (b && b.ok) {
              if (b.most && b.most.length && !(mMostRatedCache && mMostRatedCache.length)) { mMostRatedCache = b.most; baseDirty = true; }
              if (b.trending && b.trending.length && !(mTrendingCache && mTrendingCache.length)) { mTrendingCache = b.trending; baseDirty = true; }
              if (b.ko && b.ko.length && !(mKoCache && mKoCache.length)) { mKoCache = b.ko; baseDirty = true; }
              if (b.top && b.top.length && !(mTopRatedCache && mTopRatedCache.length)) { mTopRatedCache = b.top; baseDirty = true; }
              if (b.now && b.now.length && !(mNowPlayingCache && mNowPlayingCache.length)) { mNowPlayingCache = b.now; baseDirty = true; }
              if (baseDirty) saveHomeBaseCache();
            }
            // 2) 날씨 추천 캐시 즉시 적재 -> 추가 /api/home/weather-rec 왕복 0회!
            var w = bundle.wx;
            var wc = (window.__FA_EARLY__ && window.__FA_EARLY__.city) || "seoul";
            if (w && w.ok && Array.isArray(w.items) && w.items.length) {
              w._ts = Date.now();
              if (!window.__wxCache) window.__wxCache = {};
              window.__wxCache[wc] = w;
              try { localStorage.setItem("fa_wx_v3_" + wc, JSON.stringify(w)); } catch (e) {}
            }
            if (bundle.cur && bundle.cur.m) return bundle.cur;
          }
          return fetch("/api/home/curated-snapshot", { credentials: "same-origin" })
            .then(function (r) { return r.ok ? r.json() : null; });
        })
      : fetch("/api/home/curated-snapshot", { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; });

    mCurSnapProm = srcProm
      .then(function (d) {
        mCurSnapDone = true;
        var mp = d && d.m;
        var nowT = Date.now(), added = 0;
        if (mp && typeof mp === "object") {
          Object.keys(mp).forEach(function (ck) {
            var row = mp[ck];
            if (!Array.isArray(row) || !row[0] || !row[3]) return;
            var prev = mHomeCurStore[ck];
            if (prev && prev.id === row[0] && prev.poster_path === row[3] && (nowT - (prev._ts || 0) < 10 * 86400 * 1000)) return;
            mHomeCurStore[ck] = {
              id: row[0],
              title: row[1] || "",
              original_title: (prev && prev.original_title) || "",
              release_date: (row[2] || "") + "-01-01",
              poster_path: row[3],
              vote_average: row[4] || 0,
              genre_ids: Array.isArray(row[5]) ? row[5] : [],
              overview: (prev && prev.overview) || "",
              _ts: nowT
            };
            added++;
          });
          if (added) setTimeout(saveHomeCurStore, 1200);
        }
        try { renderMobileHome(); } catch (e) {}
        return added;
      })
      .catch(function () { mCurSnapDone = true; return 0; });
    return mCurSnapProm;
  }
  // 페이지 진입 즉시(0ms) 병렬 발사!
  syncHomeCuratedSnapshot();

  function loadColPostersOnce(maxWaitMs) {
    if (mColPostersMap) return Promise.resolve(mColPostersMap);
    if (!mColPostersProm) {
      mColPostersProm = fetch("/api/collection-posters", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (j) { mColPostersMap = (j && typeof j === "object") ? j : {}; return mColPostersMap; })
        .catch(function () { mColPostersMap = {}; return mColPostersMap; });
    }
    if (!maxWaitMs) return mColPostersProm;
    return Promise.race([
      mColPostersProm,
      new Promise(function (res) { setTimeout(function () { res(mColPostersMap || {}); }, maxWaitMs); })
    ]);
  }

  function pickAntiRepeat(pool, poolKey, historyObj, excludeIds) {
    var recent = Array.isArray(historyObj[poolKey]) ? historyObj[poolKey] : [];
    var ex = Array.isArray(excludeIds) ? excludeIds : [];
    var cands = pool.filter(function (d) { return recent.indexOf(d.id) < 0 && ex.indexOf(d.id) < 0; });
    if (!cands.length) cands = pool.filter(function (d) { return ex.indexOf(d.id) < 0; });
    if (!cands.length) cands = pool.slice();
    var chosen = cands[Math.floor(Math.random() * cands.length)];
    var keepN = Math.min(32, Math.max(2, Math.floor(pool.length * 0.45)));
    historyObj[poolKey] = [chosen.id].concat(recent.filter(function (x) { return x !== chosen.id; })).slice(0, keepN);
    return chosen;
  }

  function seededHash(num, salt) {
    var x = ((Number(num) || 0) * 2654435761 ^ ((Number(salt) || 0) * 1597334677)) >>> 0;
    x = (((x >>> 16) ^ x) * 0x45d9f3b) >>> 0;
    return ((x >>> 16) ^ x) / 4294967295;
  }

  function seededShuffle(arr, salt) {
    return (arr || []).slice().sort(function (a, b) {
      var ka = (a && (a.id || a.tmdbId || a)) || 0;
      var kb = (b && (b.id || b.tmdbId || b)) || 0;
      return seededHash(ka, salt) - seededHash(kb, salt);
    });
  }

  var mHomePlan = null;
  var mPredDiscCache = {};
  var mPredDiscLoading = {};
  var mPredSimMap = {};
  var mPredSimLoading = {};

  var HOME_PLAN_LS_KEY = "fa_home_plan_v1";
  function _findDeckById(arr, id) {
    if (!id) return null;
    for (var i = 0; i < arr.length; i++) { if (arr[i].id === id) return arr[i]; }
    return null;
  }

  function pickHomeRotation(forceNew) {
    // 15분 내 재방문·새로고침은 방금 캐시한 구성을 그대로 유지해 0ms 즉시 표시!
    // ("다른 큐레이션" 버튼 클릭 시에만 forceNew=true 로 새 조합 생성)
    if (!forceNew) {
      try {
        var saved = JSON.parse(localStorage.getItem(HOME_PLAN_LS_KEY) || "null");
        if (saved && saved._ts && (Date.now() - saved._ts < 15 * 60 * 1000)) {
          var f1 = _findDeckById(HOME_FESTIVAL_DECKS, saved.f1);
          var f2 = _findDeckById(HOME_FESTIVAL_DECKS, saved.f2);
          var c1 = _findDeckById(HOME_CINEPHILE_DECKS, saved.c1);
          var c2 = _findDeckById(HOME_CINEPHILE_DECKS, saved.c2);
          var e1 = _findDeckById(HOME_EXPLORE_DECKS, saved.e1);
          var e2 = _findDeckById(HOME_EXPLORE_DECKS, saved.e2);
          var t1 = _findDeckById(HOME_TREND_DECKS, saved.t1);
          if (f1 && c1 && e1 && t1 && Array.isArray(saved.order) && saved.order.length >= 6) {
            mHomePlan = {
              festival: f1, festival2: f2 || HOME_FESTIVAL_DECKS[0],
              explore: e1, explorePage: saved.ep1 || 1,
              explore2: e2 || HOME_EXPLORE_DECKS[0], explore2Page: saved.ep2 || 1,
              cinephile: c1, cinephile2: c2 || HOME_CINEPHILE_DECKS[0],
              trend: t1, trendPage: saved.tp || 1,
              predPage: saved.pp || 1,
              persPref: saved.pers || "like",
              slotOrder: saved.order,
              seedSalt: saved.salt || 1
            };
            return mHomePlan;
          }
        }
      } catch (e) {}
    }

    var hist = {};
    try { hist = JSON.parse(localStorage.getItem(HOME_ROT_LS_KEY) || "{}") || {}; } catch (e) { hist = {}; }
    var fest1 = pickAntiRepeat(HOME_FESTIVAL_DECKS, "fest", hist);
    var fest2 = pickAntiRepeat(HOME_FESTIVAL_DECKS, "fest", hist, [fest1.id]);
    var cine1 = pickAntiRepeat(HOME_CINEPHILE_DECKS, "cine", hist);
    var cine2 = pickAntiRepeat(HOME_CINEPHILE_DECKS, "cine", hist, [cine1.id]);
    var exp   = pickAntiRepeat(HOME_EXPLORE_DECKS, "exp", hist);
    var exp2  = pickAntiRepeat(HOME_EXPLORE_DECKS, "exp", hist, [exp.id]);
    var tr    = pickAntiRepeat(HOME_TREND_DECKS, "trend", hist);
    var expPage  = (exp.maxPage && exp.maxPage > 1) ? (1 + Math.floor(Math.random() * exp.maxPage)) : 1;
    var exp2Page = (exp2.maxPage && exp2.maxPage > 1) ? (1 + Math.floor(Math.random() * exp2.maxPage)) : 1;
    var trPage  = (tr.maxPage && tr.maxPage > 1) ? (1 + Math.floor(Math.random() * tr.maxPage)) : 1;
    var predPage = 1 + Math.floor(Math.random() * 4);
    var persKinds = ["like", "dir", "top", "rec"];
    var persPref = pickAntiRepeat(persKinds.map(function (k) { return { id: k }; }), "pers", hist).id;

    // 상단 1번 슬롯에 즉시 표시 가능한 큐레이션·추천이 안정적으로 배치되도록 구성
    var layouts = [
      { id: "lay_fest", order: ["fest1", "pred",  "cine1", "exp",   "pers",  "exp2",  "trend", "weather"] },
      { id: "lay_cine", order: ["cine1", "fest1", "pred",  "exp",   "cine2", "pers",  "trend", "weather"] },
      { id: "lay_pred", order: ["pred",  "fest1", "exp",   "cine1", "pers",  "fest2", "trend", "weather"] },
      { id: "lay_exp",  order: ["exp",   "cine1", "fest1", "pred",  "exp2",  "pers",  "trend", "weather"] },
      { id: "lay_mix",  order: ["cine1", "pred",  "fest1", "exp",   "pers",  "cine2", "trend", "weather"] }
    ];
    var pickedLayout = pickAntiRepeat(layouts, "layout", hist);
    var seedSalt = Math.floor(Math.random() * 100000);

    try {
      localStorage.setItem(HOME_ROT_LS_KEY, JSON.stringify(hist));
      localStorage.setItem(HOME_PLAN_LS_KEY, JSON.stringify({
        _ts: Date.now(),
        f1: fest1.id, f2: fest2.id,
        c1: cine1.id, c2: cine2.id,
        e1: exp.id, ep1: expPage,
        e2: exp2.id, ep2: exp2Page,
        t1: tr.id, tp: trPage,
        pp: predPage, pers: persPref,
        order: pickedLayout.order, salt: seedSalt
      }));
    } catch (e) {}
    mHomePlan = {
      festival: fest1,
      festival2: fest2,
      explore: exp,
      explorePage: expPage,
      explore2: exp2,
      explore2Page: exp2Page,
      cinephile: cine1,
      cinephile2: cine2,
      trend: tr,
      trendPage: trPage,
      predPage: predPage,
      persPref: persPref,
      slotOrder: pickedLayout.order,
      seedSalt: seedSalt
    };
    return mHomePlan;
  }
  pickHomeRotation(false);

  var mHomeCuratedLimit = {};
  function resolveCuratedDeck(deck, quiet, reqLimit, isTopPriority) {
    if (!deck || !deck.list) return;
    var defLim = isTopPriority ? 14 : 18;
    var targetLim = Math.min(deck.list.length, reqLimit || Math.max(mHomeCuratedLimit[deck.id] || 0, defLim));
    if (mHomeCuratedCache[deck.id] && (mHomeCuratedLimit[deck.id] || 0) >= targetLim && !mHomeCuratedLoading[deck.id]) return;
    if (mHomeCuratedLoading[deck.id]) return;
    mHomeCuratedLimit[deck.id] = targetLim;
    var sliceList = deck.list.slice(0, targetLim);
    var key = (($("key") && $("key").value) || MY_TMDB_KEY || "").replace(/\s+/g, "");
    var a = key.length >= 20 ? auth(key) : null;
    var now = Date.now();
    var TTL = 14 * 86400 * 1000;

    function normC(s) {
      return String(s || "").replace(/[′’‘`]/g, "'").replace(/[\s·.,'":!?\-–—()\[\]]/g, "").toLowerCase();
    }
    function langMatches(actual, want) {
      if (!want || !actual) return true;
      if (want === actual) return true;
      if ((want === "zh" || want === "cn") && (actual === "zh" || actual === "cn" || actual === "yue")) return true;
      if (want === "no" && (actual === "no" || actual === "nb" || actual === "nn")) return true;
      return false;
    }

    /* 1단계: localStorage · 내 서재에서 동기 즉시 복원 (네트워크 0ms 대기!) */
    var results = new Array(sliceList.length);
    var pending = [];
    var needVoteFill = [];
    var needColMap = false;

    function quickVoteOf(tid) {
      if (!tid) return 0;
      var mc = mHomeMcStore && mHomeMcStore[String(tid)];
      if (mc && mc.imdb > 0) return Number(mc.imdb);
      var cr = APP.crit && APP.crit["t" + tid];
      if (cr && cr.imdb > 0) return Number(cr.imdb);
      return 0;
    }

    sliceList.forEach(function (entry, idx) {
      var yr = entry[0], ko = entry[1], en = entry[2] || "", fixedTid = entry[3] || 0;
      var wantLang = entry[4] || deck.defaultLang || "";
      var isDoc = !!entry[5];
      var ck = ko + "|" + yr + (wantLang ? ("|" + wantLang) : "");

      var cached = mHomeCurStore[ck];
      if (cached && cached.id && cached.poster_path && (now - (cached._ts || 0) < TTL)) {
        var cVote = (cached.vote_average > 0) ? cached.vote_average : quickVoteOf(cached.id);
        results[idx] = {
          id: cached.id, title: cached.title || ko, original_title: cached.original_title || en,
          release_date: cached.release_date || (yr + "-01-01"),
          poster_path: cached.poster_path, vote_average: cVote,
          genre_ids: cached.genre_ids || [], overview: cached.overview || ""
        };
        /* 포스터·ID가 캐시돼 있으면 별점 보강 때문에 레일 전체를 블로킹 재조회하지 않음 */
        return;
      }
      var libHit = fixedTid ? APP.findByTmdb(fixedTid) : null;
      if (!libHit) {
        libHit = (APP.library || []).filter(function (f) {
          return (normC(f.ko) === normC(ko) || (en && f.en && normC(f.en) === normC(en))) &&
                 (!f.year || Math.abs(parseInt(f.year, 10) - yr) <= 2);
        })[0] || null;
      }
      if (libHit) {
        var lTid = APP.tmdbIdOf(libHit.id) || fixedTid;
        var lPost = mPosterOf(libHit);
        if (lTid && lPost) {
          var pPath = String(lPost).replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "");
          if (pPath.charAt(0) === "/") {
            var lVote = (libHit.imdb > 0) ? libHit.imdb : quickVoteOf(lTid);
            results[idx] = {
              id: lTid, title: libHit.ko || ko, original_title: libHit.en || en,
              release_date: (libHit.year || yr) + "-01-01",
              poster_path: pPath, vote_average: lVote,
              genre_ids: [], overview: ""
            };
            /* 서재 히트 즉시 표시 (블로킹 재조회 제거) */
            return;
          }
        }
      }
      if (!wantLang) needColMap = true;
      pending.push({ idx: idx, yr: yr, ko: ko, en: en, fixedTid: fixedTid, wantLang: wantLang, isDoc: isDoc, ck: ck });
    });

    var readyNow = results.filter(Boolean);
    if ((!pending.length && !needVoteFill.length) || !a) {
      mHomeCuratedCache[deck.id] = readyNow;
      mHomeCuratedLoading[deck.id] = false;
      return;
    }
    if (readyNow.length >= 2) {
      mHomeCuratedCache[deck.id] = readyNow;
    }
    mHomeCuratedLoading[deck.id] = true;

    var canBatchSrv = (location.protocol === "http:" || location.protocol === "https:");
    var colWait = (needColMap && !canBatchSrv) ? loadColPostersOnce(350) : Promise.resolve(mColPostersMap || {});
    colWait.then(function (colMap) {
      var todo = needVoteFill.slice();
      var colHits = 0;
      pending.forEach(function (item) {
        var srvKey = item.ko + "|" + item.yr;
        var srv = !item.fixedTid && !item.wantLang && colMap && (colMap[srvKey] || colMap[item.ko + "|" + (item.yr + 1)] || colMap[item.ko + "|" + (item.yr - 1)]);
        if (srv && srv[0] && srv[1]) {
          var sVote = quickVoteOf(srv[0]);
          results[item.idx] = {
            id: srv[0], title: item.ko, original_title: item.en,
            release_date: (srv[2] || item.yr) + "-01-01",
            poster_path: srv[1], vote_average: sVote, genre_ids: [], overview: ""
          };
          colHits++;
          /* collection_posters DB 히트 즉시 사용 */
          return;
        }
        todo.push(item);
      });

      var pubTimer = null;
      function publish(done) {
        if (pubTimer) { clearTimeout(pubTimer); pubTimer = null; }
        var clean = results.filter(Boolean);
        if (clean.length || done) mHomeCuratedCache[deck.id] = clean;
        if (done) mHomeCuratedLoading[deck.id] = false;
        if (!quiet) {
          renderMobileHome();
          try { if (typeof window.__syncCuratedSection === "function") window.__syncCuratedSection(deck.id); } catch (e) {}
        }
      }
      function schedulePublish() {
        if (quiet || pubTimer) return;
        pubTimer = setTimeout(function () {
          pubTimer = null;
          var clean = results.filter(Boolean);
          if (clean.length >= 2) {
            mHomeCuratedCache[deck.id] = clean;
            renderMobileHome();
          }
        }, 65);
      }

      if (!todo.length) {
        publish(true);
        return;
      }
      if (colHits && results.filter(Boolean).length >= 3) publish(false);

      /* 고속 경로: 서버 1회 배치 요청(/api/home/curated-resolve)으로 12병렬 TMDB + 서버 RAM 캐시 즉시 수령! */
      if (canBatchSrv && todo.length >= 2) {
        var reqItems = todo.map(function (it) {
          return [it.yr, it.ko, it.en || "", it.fixedTid || 0, it.wantLang || "", it.isDoc ? 1 : 0];
        });
        var _ac = (typeof AbortController === "function") ? new AbortController() : null;
        var _abT = _ac ? setTimeout(function () { try { _ac.abort(); } catch (e) {} }, 8000) : 0;
        fetch("/api/home/curated-resolve", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          signal: _ac ? _ac.signal : undefined,
          body: JSON.stringify({ items: reqItems })
        }).then(function (r) { if (_abT) clearTimeout(_abT); return r; }, function (e) { if (_abT) clearTimeout(_abT); throw e; })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            if (!j || !Array.isArray(j.items)) return false;
            var gotAny = false, dirtySrv = false;
            j.items.forEach(function (m, i) {
              var it = todo[i];
              if (!it || !m || !m.id || !m.poster_path) return;
              results[it.idx] = m;
              mHomeCurStore[it.ck] = Object.assign({ _ts: Date.now() }, m);
              gotAny = true;
              dirtySrv = true;
            });
            if (dirtySrv) saveHomeCurStore();
            if (gotAny) {
              publish(true);
              return true;
            }
            return false;
          })
          .catch(function () { return false; })
          .then(function (handled) {
            if (handled) return;
            runClientFallback();
          });
        return;
      }
      runClientFallback();
      function runClientFallback() {

      function lookupOne(item) {
        if (item.fixedTid) {
          return retry(function () { return tmdb("/movie/" + item.fixedTid, a, ""); }, 1)
            .then(function (d) { return d && d.id && (d.poster_path || item.keepPoster) ? d : null; })
            .catch(function () { return null; });
        }
        var wantKo = normC(item.ko);
        var wantEn = normC(item.en);
        var isMultiWordEn = String(item.en || "").trim().indexOf(" ") >= 0;
        function scoreList(list) {
          if (!Array.isArray(list) || !list.length) return null;
          var best = null, bestSc = -1, bestExact = false;
          list.forEach(function (m) {
            if (!m || !m.id || !m.poster_path) return;
            var my = parseInt(String(m.release_date || "").slice(0, 4), 10) || 0;
            var yd = my ? Math.abs(my - item.yr) : 9;
            if (my && yd > 2) return;
            var mt = normC(m.title), mo = normC(m.original_title);
            var exactKo = !!(wantKo && (mt === wantKo || mo === wantKo));
            var exactEn = !!(wantEn && (mo === wantEn || mt === wantEn));
            var partialKo = !exactKo && wantKo.length >= 3 && (mt.indexOf(wantKo) >= 0 || mo.indexOf(wantKo) >= 0);
            // 단일 영단어("Passion"→"Passioni" 등) 부분일치 오매칭 원천 차단!
            var partialEn = !exactEn && isMultiWordEn && wantEn.length >= 7 && (mo.indexOf(wantEn) >= 0 || mt.indexOf(wantEn) >= 0);
            if (!exactKo && !exactEn && !partialKo && !partialEn) return;

            var vc = Number(m.vote_count || 0);
            var va = Number(m.vote_average || 0);
            var sc = (yd === 0 ? 95 : yd === 1 ? 65 : 35);
            if (exactKo) sc += 130;
            else if (exactEn) sc += 115;
            else if (partialKo) sc += 25;
            else if (partialEn) sc += 16;

            if (item.wantLang) {
              if (langMatches(m.original_language, item.wantLang)) sc += 145;
              else sc -= 280;
            }
            if (!item.isDoc && Array.isArray(m.genre_ids) && m.genre_ids.indexOf(99) >= 0) {
              sc -= 110;
            }
            if (Array.isArray(m.genre_ids) && m.genre_ids.indexOf(10770) >= 0) {
              sc -= 100;
            }
            // 무명 1~5표 작품 · 저평점(4.8 미만) 동명이작 강하게 감점!
            if (vc < 5 && item.yr >= 1970) sc -= 115;
            else if (vc < 15 && item.yr >= 1985) sc -= 55;
            if (va > 0 && va < 4.8 && vc >= 2) sc -= 80;
            sc += Math.min(44, Math.log(vc + 1) * 6.5);
            if (sc > bestSc) { bestSc = sc; best = m; bestExact = (exactKo || exactEn); }
          });
          if (!best || bestSc < 125) return null;
          best._matchExact = bestExact;
          return best;
        }
        function searchQ(q, useYear) {
          if (!q) return Promise.resolve([]);
          var cleanQ = String(q).replace(/[′’‘]/g, "'").trim();
          var extra = "&query=" + encodeURIComponent(cleanQ) + "&include_adult=false" +
                      (useYear && item.yr ? ("&primary_release_year=" + item.yr) : "");
          return retry(function () { return tmdb("/search/movie", a, extra); }, 1)
            .then(function (r) { return (r && r.results) || []; })
            .catch(function () { return []; });
        }
        function mergeArrays(arrs) {
          var seen = {}, out = [];
          arrs.forEach(function (list) {
            (list || []).forEach(function (m) {
              if (m && m.id && !seen[m.id]) { seen[m.id] = 1; out.push(m); }
            });
          });
          return out;
        }
        // 1차: 연도 지정 단일 쿼리 — 단, 정확한 제목 일치 + 충분한 투표수(25+)가 확인된 경우에만 즉시 확정!
        var primaryQ = (item.wantLang === "ko" || !item.en) ? item.ko : item.en;
        var altQ = (primaryQ === item.ko) ? item.en : item.ko;
        return searchQ(primaryQ, true).then(function (res1) {
          var hit1 = scoreList(res1);
          var minConfVotes = item.yr < 1970 ? 8 : 25;
          if (hit1 && hit1._matchExact && (hit1.vote_count || 0) >= minConfVotes && (!(hit1.vote_average > 0) || hit1.vote_average >= 5.2)) {
            return hit1;
          }
          // 2차: 영화제 개봉연도/극장 개봉연도 1년 차이(±1~2년) 및 다른 언어 제목까지 모두 합쳐 정밀 비교!
          var calls2 = [searchQ(primaryQ, false)];
          if (altQ && altQ !== primaryQ) calls2.push(searchQ(altQ, false));
          return Promise.all(calls2).then(function (res2) {
            return scoreList(mergeArrays([res1].concat(res2)));
          });
        }).catch(function () { return null; });
      }

      var cursor = 0, dirty = false, foundCnt = 0;
      function worker() {
        if (cursor >= todo.length) return Promise.resolve();
        var item = todo[cursor++];
        return lookupOne(item).then(function (m) {
          if (m && m.id && (m.poster_path || item.keepPoster)) {
            var norm = {
              id: m.id,
              title: (APP.hasHangul && APP.hasHangul(m.title)) ? m.title : (item.ko || m.title || m.original_title),
              original_title: m.original_title || item.en || "",
              release_date: m.release_date || (item.yr + "-01-01"),
              poster_path: m.poster_path || item.keepPoster,
              vote_average: m.vote_average || 0,
              genre_ids: Array.isArray(m.genre_ids) ? m.genre_ids : (Array.isArray(m.genres) ? m.genres.map(function (g) { return g.id; }) : []),
              overview: m.overview || ""
            };
            results[item.idx] = norm;
            mHomeCurStore[item.ck] = Object.assign({ _ts: Date.now() }, norm);
            dirty = true;
            foundCnt++;
            if (foundCnt >= 4) schedulePublish();
          }
        }).then(worker);
      }

      var poolSize = quiet ? Math.min(3, todo.length) : Math.min(8, todo.length);
      var pool = [];
      for (var w = 0; w < poolSize; w++) pool.push(worker());
      Promise.all(pool).then(function () {
        if (dirty) saveHomeCurStore();
        publish(true);
      });
      }
    });
  }

  var HOME_MC_LS_KEY = "wr_mc_cache_v3";
  try { localStorage.removeItem("wr_mc_cache_v1"); localStorage.removeItem("wr_mc_cache_v2"); } catch (e) {}
  var mHomeMcStore = (function () {
    try {
      var raw = JSON.parse(localStorage.getItem(HOME_MC_LS_KEY) || "{}");
      if (raw && typeof raw === "object") return raw;
    } catch (e) {}
    return {};
  })();
  function saveHomeMcStore() {
    try {
      var keys = Object.keys(mHomeMcStore);
      if (keys.length > 900) {
        keys.slice(0, keys.length - 700).forEach(function (k) { delete mHomeMcStore[k]; });
      }
      localStorage.setItem(HOME_MC_LS_KEY, JSON.stringify(mHomeMcStore));
    } catch (e) {}
  }

  /* 메타크리틱 60점(또는 minMeta) 미만·저평가 작품 자동 제외 품질 게이트 */
  function filterByMetacritic(list, minMeta, strictMeta) {
    var cutoff = Math.max(60, Number(minMeta) || 60);
    var clean = (list || []).filter(function (m) { return m && m.id && m.poster_path; });
    if (!clean.length) return Promise.resolve([]);
    var now = Date.now(), TTL = 14 * 86400 * 1000;
    var todo = [];
    clean.forEach(function (m) {
      var key = String(m.id);
      var hit = mHomeMcStore[key];
      if (hit && (now - (hit._ts || 0) < TTL)) return;
      todo.push({
        id: m.id,
        en: m.original_title || m.title || "",
        year: String(m.release_date || "").slice(0, 4)
      });
    });

    function getCritCombined(tid) {
      var st = mHomeMcStore[String(tid)] || null;
      var cr = (APP.crit && APP.crit["t" + tid]) || null;
      if (!st && !cr) return null;
      return {
        meta: (st && st.meta != null) ? st.meta : (cr && cr.meta != null ? cr.meta : null),
        rt:   (st && st.rt   != null) ? st.rt   : (cr && cr.rt   != null ? cr.rt   : null),
        imdb: (st && st.imdb != null) ? st.imdb : (cr && cr.imdb != null ? cr.imdb : null)
      };
    }

    function applyFilter() {
      var verifiedMeta = [];
      var fallbackHigh = [];
      clean.forEach(function (m) {
        var st = getCritCombined(m.id);
        // 로튼토마토 55% 미만(예: RT 13% 혹평작) 무조건 제외!
        if (st && st.rt != null && st.rt < 55) return;
        if (st && st.meta != null) {
          if (st.meta >= cutoff) verifiedMeta.push(m);
          return;
        }
        if (st && st.imdb != null) {
          if (st.imdb >= (strictMeta ? 7.2 : 6.9)) fallbackHigh.push(m);
          return;
        }
        if (!strictMeta && (m.vote_average || 0) >= 7.4) {
          fallbackHigh.push(m);
        }
      });
      if (strictMeta) {
        return verifiedMeta.length >= 8 ? verifiedMeta : verifiedMeta.concat(fallbackHigh).slice(0, 18);
      }
      return verifiedMeta.concat(fallbackHigh);
    }

    if (!todo.length) return Promise.resolve(applyFilter());
    var ctrl = (typeof AbortController === "function") ? new AbortController() : null;
    var abt = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 7000) : null;
    var fOpts = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: todo })
    };
    if (ctrl) fOpts.signal = ctrl.signal;
    return fetch("/api/critics/batch", fOpts).then(function (r) {
      if (abt) clearTimeout(abt);
      return r.ok ? r.json() : null;
    }).then(function (j) {
      var scores = j && j.scores;
      if (scores && typeof scores === "object") {
        Object.keys(scores).forEach(function (tid) {
          var s = scores[tid] || {};
          mHomeMcStore[tid] = {
            meta: s.meta != null ? s.meta : null,
            imdb: s.imdb != null ? s.imdb : null,
            rt: s.rt != null ? s.rt : null,
            _ts: Date.now()
          };
        });
        saveHomeMcStore();
      }
      return applyFilter();
    }).catch(function () {
      if (abt) clearTimeout(abt);
      return applyFilter();
    });
  }

  function applyCachedMcQuick(list, minMeta, strictMeta) {
    var cutoff = Math.max(60, Number(minMeta) || 60);
    return (list || []).filter(function (m) {
      if (!m || !m.id || !m.poster_path) return false;
      var st = mHomeMcStore[String(m.id)] || null;
      var cr = (APP.crit && APP.crit["t" + m.id]) || null;
      var meta = (st && st.meta != null) ? st.meta : (cr && cr.meta != null ? cr.meta : null);
      var rt   = (st && st.rt   != null) ? st.rt   : (cr && cr.rt   != null ? cr.rt   : null);
      var imdb = (st && st.imdb != null) ? st.imdb : (cr && cr.imdb != null ? cr.imdb : null);
      if (rt != null && rt < 55) return false;
      if (meta != null) return meta >= cutoff;
      if (imdb != null) return imdb >= (strictMeta ? 7.2 : 6.9);
      if (strictMeta) return false;
      return (m.vote_average || 0) >= 6.9;
    });
  }

  function ensureExploreDeck(deck, page) {
    if (!deck) return;
    if (deck.list) { resolveCuratedDeck(deck); return; }
    if (!deck.opts || typeof APP.popular !== "function") return;
    var ck = deck.id + ":" + (page || 1);
    if (mHomeSlotCache[ck] || mHomeSlotLoading[ck]) return;

    var minMeta = Math.max(60, Number(deck.minMeta) || 60);
    var strictMeta = !!deck.strictMeta || /수작|보석|극찬/.test(String(deck.title || ""));

    // 1) localStorage 12시간 캐시 즉시 복원 (0ms!)
    var saved = mHomeExpStore[ck];
    if (saved && Array.isArray(saved.items) && saved.items.length && (Date.now() - (saved._ts || 0) < 12 * 3600 * 1000)) {
      mHomeSlotCache[ck] = applyCachedMcQuick(saved.items, minMeta, strictMeta);
      if (mHomeSlotCache[ck].length >= 6) return;
    }

    mHomeSlotLoading[ck] = true;
    APP.popular(page || 1, deck.opts).then(function (list) {
      var quick = applyCachedMcQuick(list, minMeta, strictMeta);
      // 2) TMDB 응답 즉시 화면에 포스터 표시 (strictMeta 도 빈 스켈레톤 대기 없이 바로 노출 후 백그라운드 정제!)
      var immediateList = quick.length >= 4 ? quick : (list || []).filter(function (m) { return m && m.id && m.poster_path; }).slice(0, 14);
      if (immediateList.length) {
        mHomeSlotCache[ck] = immediateList;
        mHomeSlotLoading[ck] = false;
        renderMobileHome();
      }
      // 3) 메타크리틱 60+ 검증 후 저평가작 제거 + 부족하면 다음 페이지 보충 + 12시간 캐시 저장
      return filterByMetacritic(list, minMeta, strictMeta).then(function (passed) {
        if (passed.length >= 10) return passed;
        var altPage = (page || 1) > 1 ? 1 : 2;
        return APP.popular(altPage, deck.opts).then(function (list2) {
          return filterByMetacritic(list2, minMeta, strictMeta).then(function (passed2) {
            var seen = {}, merged = [];
            passed.concat(passed2).forEach(function (m) {
              if (m && m.id && !seen[m.id]) { seen[m.id] = 1; merged.push(m); }
            });
            return merged;
          });
        }).catch(function () { return passed; });
      }).then(function (finalList) {
        var prevIds = (mHomeSlotCache[ck] || []).map(function (x) { return x.id; }).join(",");
        var nextIds = (finalList || []).map(function (x) { return x.id; }).join(",");
        mHomeSlotCache[ck] = finalList || [];
        mHomeSlotLoading[ck] = false;
        if (finalList && finalList.length) {
          mHomeExpStore[ck] = { _ts: Date.now(), items: finalList };
          saveHomeExpStore();
        }
        if (prevIds !== nextIds || quick.length < (strictMeta ? 6 : 1)) renderMobileHome();
      });
    }).catch(function () {
      mHomeSlotCache[ck] = [];
      mHomeSlotLoading[ck] = false;
      renderMobileHome();
    });
  }

  /* 유휴 시간에 다음 새로고침용 큐레이션 덱을 백그라운드로 미리 캐시 (다음 로딩 0ms) */
  var mHomePrewarmed = false;
  function scheduleHomePrewarm() {
    if (mHomePrewarmed) return;
    mHomePrewarmed = true;
    var run = function () {
      var all = HOME_FESTIVAL_DECKS.concat(HOME_CINEPHILE_DECKS).concat(
        HOME_EXPLORE_DECKS.filter(function (d) { return !!d.list; })
      );
      var picked = 0;
      for (var i = 0; i < all.length && picked < 2; i++) {
        var dk = all[i];
        if (!dk || !dk.list || mHomeCuratedCache[dk.id] || mHomeCuratedLoading[dk.id]) continue;
        // 아직 localStorage 에 다 안 찬 덱만 조용히 미리 채움
        var missing = dk.list.some(function (e) {
          var wl = e[4] || dk.defaultLang || "";
          var k = e[1] + "|" + e[0] + (wl ? ("|" + wl) : "");
          return !(mHomeCurStore[k] && mHomeCurStore[k].poster_path);
        });
        if (missing) {
          resolveCuratedDeck(dk, true);
          picked++;
        }
      }
      // 홈 배치 예열은 서버 부하·쿼터 보호를 위해 생략하고 작품 상세 진입 시 즉시 조회합니다.
    };
    setTimeout(function () {
      if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 6000 });
      else run();
    }, 5500);
  }
  var mSheetItem = null;

  function mEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function mPosterOf(f) {
    if (!f) return "";
    var tid = APP.tmdbIdOf(f.id) || f.tmdbId || 0;
    var md = (APP.media && (APP.media[f.id] || (tid ? APP.media["t" + tid] : null))) || null;
    if (md && md.poster) {
      if (!f.poster) f.poster = md.poster;
      if (tid) saveLibPoster(tid, md.poster);
      return md.poster;
    }
    if (f.poster) {
      if (tid) saveLibPoster(tid, f.poster);
      return f.poster;
    }
    var fromCompact = getLibPoster(tid);
    if (fromCompact) {
      f.poster = fromCompact;
      if (APP.media && !APP.media[f.id]) {
        APP.media[f.id] = { id: f.id, tmdbId: tid, poster: fromCompact, stills: [], trailer: null };
      }
      return fromCompact;
    }
    if (mColPostersMap && f.ko && f.year) {
      var ck = f.ko + "|" + f.year;
      var srv = mColPostersMap[ck] || mColPostersMap[f.ko + "|" + (parseInt(f.year, 10) + 1)] || mColPostersMap[f.ko + "|" + (parseInt(f.year, 10) - 1)];
      if (srv && srv[1] && (!tid || !srv[0] || Number(srv[0]) === Number(tid))) {
        var srvUrl = IMG + "w342" + srv[1];
        f.poster = srvUrl;
        if (tid) saveLibPoster(tid, srv[1]);
        return srvUrl;
      }
    }
    return "";
  }

  APP.posterUrlOf = mPosterOf;

  window.__mImgErr = function (el) {
    if (!el) return;
    var step = parseInt(el.getAttribute("data-retry") || "0", 10);
    var orig = el.getAttribute("data-orig") || el.getAttribute("src") || "";
    if (!el.getAttribute("data-orig")) el.setAttribute("data-orig", orig);
    if (step === 0 && orig) {
      el.setAttribute("data-retry", "1");
      if (orig.indexOf("/w342/") >= 0) { el.src = orig.replace("/w342/", "/w500/"); return; }
      if (orig.indexOf("/w500/") >= 0) { el.src = orig.replace("/w500/", "/w342/"); return; }
    }
    if (step <= 1 && orig) {
      el.setAttribute("data-retry", "2");
      setTimeout(function () {
        if (orig.indexOf("/t/p/w") >= 0) {
          el.src = orig.replace(/\/t\/p\/w\d+\//, "/t/p/w185/");
        } else {
          el.src = orig;
        }
      }, 450);
      return;
    }
    var box = el.parentNode;
    if (box) {
      var t = el.getAttribute("alt") || "";
      el.style.display = "none";
      if (!box.querySelector(".mpost-ph")) {
        var ph = document.createElement("div");
        ph.className = "mpost-ph";
        ph.innerHTML = "<b>" + mEsc(t) + "</b>";
        box.appendChild(ph);
      }
    }
  };

  function mCardHtml(item, idx, rowId, rowRank) {
    var isMob = isMobileUI();
    var isTopRow = (rowId !== "__sect__" && rowRank === 0 && idx < (isMob ? 4 : 6));
    var isSecondRow = (rowId !== "__sect__" && rowRank === 1 && idx < (isMob ? 3 : 5));
    var lazyAttr = isTopRow
      ? ' loading="eager" fetchpriority="high"'
      : (isSecondRow ? ' loading="eager"' : ' loading="lazy" fetchpriority="low"');
    // 모바일 홈 카드(104~115px)는 w185 포스터로 68% 경량화 (상세 모달 진입 시 원본 w342 자동 유지!)
    var cardPoster = item.poster || "";
    if (cardPoster) {
      if (isMob) cardPoster = cardPoster.replace(/\/t\/p\/(?:w342|w500|original)\//, "/t/p/w185/");
      else cardPoster = cardPoster.replace(/\/t\/p\/(?:w500|original)\//, "/t/p/w342/");
    }
    var img = cardPoster
      ? '<img src="' + mEsc(cardPoster) + '" alt="' + mEsc(item.title) + '" width="120" height="180"' + lazyAttr + ' decoding="async" referrerpolicy="no-referrer" onerror="window.__mImgErr(this)">'
      : '<div class="mpost-ph"><b>' + mEsc(item.title) + '</b>' +
        (item.year ? '<span>' + mEsc(item.year) + '</span>' : '') + '</div>';
    var rateCls = item.dimRate ? "mrate dim" : "mrate";
    var _mtid = item.tmdbId || (item.rawTmdb && item.rawTmdb.id) || (item.id && typeof APP.tmdbIdOf === "function" ? APP.tmdbIdOf(item.id) : "") || "";
    return '<button type="button" class="mcard" data-mrow="' + rowId + '" data-midx="' + idx + '"' + (_mtid ? (' data-mtid="' + _mtid + '"') : '') + '>' +
      '<div class="mpost">' + img + '</div>' +
      '<span class="mtitle">' + mEsc(item.title) + '</span>' +
      '<span class="' + rateCls + '">' + mEsc(item.rateText) + '</span>' +
    '</button>';
  }

  var mHomeRows = {}, mSectionMeta = {}, mActiveSect = null, mDetailSeq = 0;

  function computePredictedScore(m, prof) {
    var P = (prof && typeof prof === "object") ? prof : APP.tasteProfile();
    return APP.predictScore(m, P);
  }

  var _mhomeRaf = 0;
  var _mhomeSecSigs = {};
  function renderMobileHome(immediate) {
    var host = document.getElementById("mhome");
    if (!host || host.hidden) return;
    if (!immediate && host.firstElementChild) {
      if (_mhomeRaf) return;
      _mhomeRaf = requestAnimationFrame(function () {
        _mhomeRaf = 0;
        _renderMobileHomeNow();
      });
      return;
    }
    if (_mhomeRaf) { cancelAnimationFrame(_mhomeRaf); _mhomeRaf = 0; }
    _renderMobileHomeNow();
  }

  function _renderMobileHomeNow() {
    var host = document.getElementById("mhome");
    if (!host || host.hidden) return;
    mHomeRows = {};

    var lib = (APP.library || []).slice();
    var rated = lib.filter(function (f) { return APP.score(f.id) > 0; });
    rated.sort(function (a, b) { return APP.score(b.id) - APP.score(a.id); });
    var profile = APP.tasteProfile();
    var userAvg = profile.overall || 0;

    var dirMap = {};
    rated.forEach(function (f) {
      var d = (f.dir || "").split(",")[0].trim();
      if (!d) return;
      if (!dirMap[d]) dirMap[d] = { name: d, films: [], sum: 0 };
      dirMap[d].films.push(f);
      dirMap[d].sum += APP.score(f.id);
    });
    var topDirs = [];
    Object.keys(dirMap).forEach(function (d) {
      var g = dirMap[d];
      if (g.films.length < 2) return;
      g.avg = g.sum / g.films.length;
      topDirs.push(g);
    });
    topDirs.sort(function (a, b) { return (b.avg - a.avg) || (b.films.length - a.films.length); });
    if (!mHomePlan) pickHomeRotation();
    var plan = mHomePlan;
    var topDir = topDirs.length ? topDirs[plan.seedSalt % Math.min(5, topDirs.length)] : null;

    var recent = lib.filter(function (f) {
      var r = APP.records && APP.records[f.id];
      return r && (r.at || r.score > 0 || r.comment);
    }).sort(function (a, b) {
      var ra = (APP.records[a.id] && APP.records[a.id].at) || "";
      var rb = (APP.records[b.id] && APP.records[b.id].at) || "";
      return rb.localeCompare(ra);
    });

    function fromLib(f, prefix) {
      var sc = APP.score(f.id);
      var lbl = f.year ? f.year + "년" : "기록하기";
      var isDim = !sc;
      if (sc) {
        lbl = (prefix || "★ ") + sc.toFixed(1);
      } else {
        var prL = APP.predictScore(f, profile);
        if (prL && prL.score > 0) {
          lbl = (prL.personalized ? "예상 ★ " : "평균 ★ ") + prL.score.toFixed(1);
          isDim = !prL.personalized;
        }
      }
      return {
        kind: "lib", id: f.id, tmdbId: APP.tmdbIdOf(f.id),
        title: f.ko || f.en || "", year: f.year || "", dir: f.dir || "",
        poster: mPosterOf(f), score: sc,
        rateText: lbl,
        dimRate: isDim
      };
    }

    function fromTmdb(m) {
      var yr = String(m.release_date || "").slice(0, 4);
      var pr = APP.predictScore(m, profile);
      var label = yr ? yr + "년" : "상세 보기";
      if (pr.score > 0) {
        if (pr.isMine) label = "★ " + pr.score.toFixed(1);
        else if (pr.personalized) label = "예상 ★ " + pr.score.toFixed(1);
        else label = "평균 ★ " + pr.score.toFixed(1);
      }
      return {
        kind: "tmdb", id: null, tmdbId: m.id, rawTmdb: m,
        title: m.title || m.original_title || "", year: yr, dir: "",
        poster: m.poster_path ? IMG + "w342" + m.poster_path : "",
        overview: m.overview || "", score: pr.isMine ? pr.score : 0,
        predScore: pr.score || 0,
        rateText: label,
        dimRate: !(pr.score > 0 && (pr.isMine || pr.personalized))
      };
    }

    var needPopular = !(mMostRatedCache && mMostRatedCache.length) ||
                      !(mTrendingCache && mTrendingCache.length) ||
                      !(mKoCache && mKoCache.length) ||
                      !(mTopRatedCache && mTopRatedCache.length);
    if (needPopular && !mHomeLoading && typeof APP.popular === "function") {
      mHomeLoading = true;
      var _earlyBootP = (window.__FA_EARLY__ && window.__FA_EARLY__.boot) ? window.__FA_EARLY__.boot : null;
      var baseProm = (location.protocol === "http:" || location.protocol === "https:")
        ? (_earlyBootP
            ? _earlyBootP.then(function (x) {
                var xb = x && x.base;
                if (xb && xb.ok && ((xb.most && xb.most.length) || (xb.trending && xb.trending.length))) return xb;
                return fetch("/api/home/base-bundle", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
              })
            : fetch("/api/home/base-bundle", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }))
            .then(function (b) {
              if (b && ((b.most && b.most.length) || (b.trending && b.trending.length))) {
                if (b.now && b.now.length && !(mNowPlayingCache && mNowPlayingCache.length)) mNowPlayingCache = b.now;
                return [b.most || null, b.trending || null, b.ko || null, b.top || null];
              }
              return null;
            })
            .catch(function () { return null; })
        : Promise.resolve(null);
      baseProm.then(function (bundled) {
        if (bundled) return bundled;
        return Promise.all([
          (mMostRatedCache && mMostRatedCache.length) ? Promise.resolve(mMostRatedCache) : APP.popular(1, { sort: "vote_count.desc", minVotes: 500, minAvg: 7.3, minRuntime: 75, withoutGenres: "10770,99" }).catch(function () { return null; }),
          (mTrendingCache && mTrendingCache.length) ? Promise.resolve(mTrendingCache) : APP.popular(1, { sort: "popularity.desc", minVotes: 250, minAvg: 6.9, minRuntime: 75, withoutGenres: "10770,99" }).catch(function () { return null; }),
          (mKoCache && mKoCache.length) ? Promise.resolve(mKoCache) : APP.popular(1, { lang: "ko", minVotes: 150, minAvg: 7.0, minRuntime: 75, withoutGenres: "10770,99" }).catch(function () { return null; }),
          (mTopRatedCache && mTopRatedCache.length) ? Promise.resolve(mTopRatedCache) : APP.popular(1, { sort: "vote_average.desc", minVotes: 1500, minAvg: 7.5, minRuntime: 75, withoutGenres: "10770,99" }).catch(function () { return null; })
        ]);
      }).then(function (res) {
        if (res[0] && res[0].length) mMostRatedCache = res[0];
        if (res[1] && res[1].length) mTrendingCache = res[1];
        if (res[2] && res[2].length) mKoCache = res[2];
        if (res[3] && res[3].length) mTopRatedCache = res[3];
        saveHomeBaseCache();
        mHomeLoading = false;
        var stillMissing = !(mMostRatedCache && mMostRatedCache.length) ||
                           !(mTrendingCache && mTrendingCache.length) ||
                           !(mKoCache && mKoCache.length) ||
                           !(mTopRatedCache && mTopRatedCache.length);
        if (stillMissing && mHomeRetry < 3) {
          mHomeRetry++;
          setTimeout(function () { renderMobileHome(); }, mHomeRetry * 1800);
        } else if (!stillMissing) {
          mHomeRetry = 0;
        }
        renderMobileHome();
      });
    }

    // 예상 별점이 높은 작품: 매 로테이션마다 내 고평점 풀(상위 16편)에서 다른 4편을 시드로 뽑고,
    // TMDB 고평점 다중 페이지(1~4)를 함께 섞어 항상 새로운 예상 별점 추천작을 제안합니다!
    var highRatedPool = rated.filter(function (f) { return APP.score(f.id) >= 4.0 && APP.tmdbIdOf(f.id); });
    if (highRatedPool.length < 4) highRatedPool = rated.filter(function (f) { return !!APP.tmdbIdOf(f.id); });
    var rotatedSeeds = seededShuffle(highRatedPool.slice(0, 16), plan.seedSalt + 31).slice(0, 4);
    var seedObjs = rotatedSeeds.map(function (f) {
      var tid = APP.tmdbIdOf(f.id);
      return tid ? { tmdbId: tid, ko: f.ko || "" } : null;
    }).filter(Boolean);
    var curPredKey = seedObjs.map(function (s) { return s.tmdbId; }).sort().join(",");
    if (profile.n === 0 || seedObjs.length < 2) {
      mPredCache = null; mPredKey = "";
    } else if (mPredSimMap[curPredKey]) {
      mPredCache = mPredSimMap[curPredKey];
      mPredKey = curPredKey;
    } else if (!mPredSimLoading[curPredKey] && typeof APP.similarTo === "function") {
      mPredKey = curPredKey;
      mPredSimLoading[curPredKey] = true;
      (function (kSnap) {
        APP.similarTo(seedObjs).then(function (list) {
          var norm = (list || []).map(function (m) {
            if (!m) return null;
            var mid = m.tmdbId || m.id;
            var pp = m.poster_path || (m.poster ? String(m.poster).replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "") : "");
            var va = m.vote_average != null ? m.vote_average : (m.pub ? m.pub * 2 : 0);
            return {
              id: mid,
              title: m.ko || m.title || "",
              original_title: m.en || m.original_title || "",
              release_date: m.release_date || (m.year ? String(m.year) + "-01-01" : ""),
              poster_path: pp,
              vote_average: va,
              genre_ids: Array.isArray(m.genres) ? m.genres : (Array.isArray(m.genre_ids) ? m.genre_ids : []),
              overview: m.overview || "",
              _simBoost: 0.28
            };
          }).filter(function (m) {
            return m && m.id && m.poster_path && (m.vote_average || 0) >= 6.4 && !APP.findByTmdb(m.id);
          });
          mPredSimMap[kSnap] = norm;
          if (curPredKey === kSnap && norm.length) {
            mPredCache = norm;
            renderMobileHome();
          }
        }).catch(function () {}).then(function () {
          mPredSimLoading[kSnap] = false;
        });
      })(curPredKey);
    }

    // 예상 별점 후보용 다중 페이지(1~4) 고평점 풀도 로테이션마다 유동 조회
    var predPg = plan.predPage || 1;
    var predDiscKey = "predPg:" + predPg;
    if (predPg > 1 && !mPredDiscCache[predDiscKey] && !mPredDiscLoading[predDiscKey] && typeof APP.popular === "function") {
      mPredDiscLoading[predDiscKey] = true;
      APP.popular(predPg, { sort: "vote_average.desc", minVotes: 1200, withoutGenres: "10770" }).then(function (arr) {
        mPredDiscCache[predDiscKey] = (arr || []).filter(function (m) { return m && m.id && m.poster_path; });
        renderMobileHome();
      }).catch(function () {
        mPredDiscCache[predDiscKey] = [];
      }).then(function () { mPredDiscLoading[predDiscKey] = false; });
    }

    // 로테이션 슬롯 2단계 초고속 점진 로딩:
    // 1단계(0ms): 화면 상단 1~3번 큐레이션 슬롯의 앞 6편씩만 단 1회 통합 배치 요청(/api/home/curated-resolve)으로 즉시 페인트!
    // 2단계(320ms): 상단 슬롯 나머지 7~18편 + 하단 4~8번 슬롯을 백그라운드로 부드럽게 보충!
    var wantSlots = plan.slotOrder || ["fest1", "pred", "cine1", "exp", "pers", "cine2", "trend"];
    function deckObjOfSlot(slotKey) {
      if (slotKey === "fest1") return plan.festival;
      if (slotKey === "fest2") return plan.festival2;
      if (slotKey === "cine1") return plan.cinephile;
      if (slotKey === "cine2") return plan.cinephile2;
      if (slotKey === "exp" && plan.explore && plan.explore.list) return plan.explore;
      if (slotKey === "exp2" && plan.explore2 && plan.explore2.list) return plan.explore2;
      return null;
    }
    function launchSlotDeck(slotKey, isTop, limOverride) {
      if (slotKey === "fest1") resolveCuratedDeck(plan.festival, false, limOverride || 0, isTop);
      else if (slotKey === "fest2" && plan.festival2) resolveCuratedDeck(plan.festival2, false, limOverride || 0, isTop);
      else if (slotKey === "cine1") resolveCuratedDeck(plan.cinephile, false, limOverride || 0, isTop);
      else if (slotKey === "cine2" && plan.cinephile2) resolveCuratedDeck(plan.cinephile2, false, limOverride || 0, isTop);
      else if (slotKey === "exp") ensureExploreDeck(plan.explore, plan.explorePage);
      else if (slotKey === "exp2" && plan.explore2) ensureExploreDeck(plan.explore2, plan.explore2Page);
    }

    var heroSlots = wantSlots.slice(0, 4);
    var heroCurDecks = [];
    var heroCurBatch = [];
    var heroNow = Date.now(), heroTTL = 14 * 86400 * 1000;
    var canHeroBatch = (location.protocol === "http:" || location.protocol === "https:");

    heroSlots.forEach(function (sk) {
      var dk = deckObjOfSlot(sk);
      if (dk && dk.list) {
        if (mHomeCuratedCache[dk.id] && mHomeCuratedCache[dk.id].length >= 6) return;
        if (mHomeCuratedLoading[dk.id]) return;
        if (mHomeCuratedFailTs[dk.id] && (heroNow - mHomeCuratedFailTs[dk.id] < 15000)) return;
        var head = dk.list.slice(0, 10);
        var ready = [], miss = [];
        head.forEach(function (e, ei) {
          var wl = e[4] || dk.defaultLang || "";
          var ck = e[1] + "|" + e[0] + (wl ? ("|" + wl) : "");
          var c = mHomeCurStore[ck];
          if (c && c.id && c.poster_path && (heroNow - (c._ts || 0) < heroTTL)) {
            ready[ei] = c;
          } else if (ei < 6) {
            miss.push({ dk: dk, ei: ei, e: e, wl: wl, ck: ck });
          }
        });
        var readyClean = ready.filter(Boolean);
        if (readyClean.length >= 6 && !miss.length) {
          mHomeCuratedCache[dk.id] = readyClean;
          mHomeCuratedLimit[dk.id] = Math.max(mHomeCuratedLimit[dk.id] || 0, readyClean.length);
        } else if (canHeroBatch && miss.length) {
          if (readyClean.length >= 2) mHomeCuratedCache[dk.id] = readyClean;
          mHomeCuratedLoading[dk.id] = true;
          heroCurDecks.push({ dk: dk, ready: ready, miss: miss });
          miss.forEach(function (m) { heroCurBatch.push(m); });
        } else {
          launchSlotDeck(sk, true, 6);
        }
      } else if (sk === "exp" || sk === "exp2") {
        launchSlotDeck(sk, true);
      }
    });

    if (heroCurBatch.length) {
      // 0ms 스냅샷이 진행 중이면 최대 400ms만 기다려보고, 이미 채워진 항목은 POST에서 통째로 제외!
      var waitSnap = (!mCurSnapDone && mCurSnapProm)
        ? Promise.race([mCurSnapProm, new Promise(function (res) { setTimeout(res, 250); })])
        : Promise.resolve();
      waitSnap.then(function () {
        var nowAfter = Date.now();
        var stillMiss = heroCurBatch.filter(function (it) {
          var c = mHomeCurStore[it.ck];
          return !(c && c.id && c.poster_path && (nowAfter - (c._ts || 0) < heroTTL));
        });
        function finishHeroDecks(didFail) {
          heroCurDecks.forEach(function (hd) {
            var dk = hd.dk;
            var filled = dk.list.slice(0, 10).map(function (e) {
              var wl = e[4] || dk.defaultLang || "";
              var ck = e[1] + "|" + e[0] + (wl ? ("|" + wl) : "");
              return mHomeCurStore[ck] || null;
            }).filter(function (x) { return x && x.id && x.poster_path; });
            mHomeCuratedLoading[dk.id] = false;
            if (filled.length) {
              mHomeCuratedCache[dk.id] = filled;
              mHomeCuratedLimit[dk.id] = Math.max(mHomeCuratedLimit[dk.id] || 0, filled.length);
              delete mHomeCuratedFailTs[dk.id];
            } else if (didFail) {
              mHomeCuratedFailTs[dk.id] = Date.now();
            }
          });
          renderMobileHome();
          setTimeout(function () {
            heroCurDecks.forEach(function (hd) {
              if (!mHomeCuratedFailTs[hd.dk.id] && (mHomeCuratedLimit[hd.dk.id] || 0) < Math.min(16, hd.dk.list.length)) {
                resolveCuratedDeck(hd.dk, false, Math.min(16, hd.dk.list.length), false);
              }
            });
          }, 260);
        }
        if (!stillMiss.length) {
          finishHeroDecks(false);
          return;
        }
        var heroReq = stillMiss.map(function (it) {
          var e = it.e;
          return [e[0], e[1], e[2] || "", e[3] || 0, it.wl || "", e[5] ? 1 : 0];
        });
        var _hac = (typeof AbortController === "function") ? new AbortController() : null;
        var _habT = _hac ? setTimeout(function () { try { _hac.abort(); } catch (e) {} }, 6500) : 0;
        fetch("/api/home/curated-resolve", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          signal: _hac ? _hac.signal : undefined,
          body: JSON.stringify({ items: heroReq })
        }).then(function (r) { if (_habT) clearTimeout(_habT); return r.ok ? r.json() : null; }, function () { if (_habT) clearTimeout(_habT); return null; })
          .then(function (j) {
            var dirtyH = false;
            if (j && Array.isArray(j.items)) {
              j.items.forEach(function (m, idxH) {
                var slot = stillMiss[idxH];
                if (!slot || !m || !m.id || !m.poster_path) return;
                mHomeCurStore[slot.ck] = Object.assign({ _ts: Date.now() }, m);
                dirtyH = true;
              });
            }
            if (dirtyH) saveHomeCurStore();
            finishHeroDecks(!j || !Array.isArray(j.items));
          });
      });
    } else {
      heroSlots.forEach(function (sk) {
        var dk = deckObjOfSlot(sk);
        if (dk && dk.list && (mHomeCuratedLimit[dk.id] || 0) < Math.min(16, dk.list.length)) {
          setTimeout(function () { resolveCuratedDeck(dk, false, Math.min(16, dk.list.length), false); }, 280);
        }
      });
    }

    var lowerSlots = wantSlots.slice(4).filter(function (s) {
      return s === "fest1" || s === "fest2" || s === "cine1" || s === "cine2" || s === "exp" || s === "exp2";
    });
    if (lowerSlots.length) {
      var lowerSig = String(plan.seedSalt || 0) + ":" + lowerSlots.join(",");
      if (window.__mLowerPlanSig !== lowerSig) {
        if (window.__mLowerLaunchTimer) { clearTimeout(window.__mLowerLaunchTimer); window.__mLowerLaunchTimer = 0; }
        window.__mLowerPlanSig = lowerSig;
        window.__mLowerDoneSig = "";
      }
      if (window.__mLowerDoneSig !== lowerSig && !window.__mLowerLaunchTimer) {
        window.__mLowerLaunchTimer = setTimeout(function () {
          window.__mLowerLaunchTimer = 0;
          window.__mLowerDoneSig = lowerSig;
          lowerSlots.forEach(function (sk) { launchSlotDeck(sk, false); });
        }, isMobileUI() ? 120 : 100);
      }
    }
    if (plan.trend) {
      if (plan.trend.kind === "nowPlaying" && !mNowPlayingCache && typeof APP.nowPlaying === "function") {
        mNowPlayingCache = [];
        APP.nowPlaying().then(function (arr) {
          mNowPlayingCache = (arr || []).filter(function (m) { return m && m.id && m.poster_path; });
          saveHomeBaseCache();
          renderMobileHome();
        }).catch(function () { mNowPlayingCache = []; });
      } else if (plan.trend.opts && ((plan.trendPage || 1) > 1 || (plan.trend.id !== "tr_trending" && plan.trend.id !== "tr_most" && plan.trend.id !== "tr_ko"))) {
        ensureExploreDeck(plan.trend, plan.trendPage || 1);
      }
    }

    // 취향 파생: "《OOO》을 좋아했다면" 시드 작품 선정 (상위 14편에서 유동 로테이션)
    var likePool = rated.filter(function (f) { return APP.score(f.id) >= 4 && APP.tmdbIdOf(f.id); });
    var likeSeed = likePool.length ? likePool[plan.seedSalt % Math.min(14, likePool.length)] : null;
    var likeSeedTid = likeSeed ? APP.tmdbIdOf(likeSeed.id) : 0;
    if (likeSeedTid && !mHomeLikeCache[likeSeedTid] && !mHomeLikeLoading[likeSeedTid] && typeof APP.similarTo === "function") {
      mHomeLikeLoading[likeSeedTid] = true;
      (function (tidSnap, koSnap) {
        setTimeout(function () {
          APP.similarTo([{ tmdbId: tidSnap, ko: koSnap }]).then(function (list) {
        mHomeLikeCache[likeSeedTid] = (list || []).map(function (m) {
          if (!m) return null;
          var mid = m.tmdbId || m.id;
          var pp = m.poster_path || (m.poster ? String(m.poster).replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "") : "");
          return {
            id: mid, title: m.ko || m.title || "", original_title: m.en || m.original_title || "",
            release_date: m.release_date || (m.year ? String(m.year) + "-01-01" : ""),
            poster_path: pp, vote_average: m.vote_average != null ? m.vote_average : (m.pub ? m.pub * 2 : 0),
            genre_ids: Array.isArray(m.genres) ? m.genres : (Array.isArray(m.genre_ids) ? m.genre_ids : []),
            overview: m.overview || ""
          };
        }).filter(function (m) { return m && m.id && m.poster_path; });
          }).catch(function () {
            mHomeLikeCache[tidSnap] = [];
          }).then(function () {
            mHomeLikeLoading[tidSnap] = false;
            renderMobileHome();
          });
        }, isMobileUI() ? 350 : 120);
      })(likeSeedTid, likeSeed.ko || "");
    }

    var sections = [];
    var usedTmdb = {};
    function markUsed(items) {
      (items || []).forEach(function (it) { if (it && it.tmdbId) usedTmdb[it.tmdbId] = 1; });
    }
    function isFeedExcluded(it) {
      if (!it) return false;
      var tid = Number(it.tmdbId || it.id || 0);
      if (tid === 13855) return true;
      var ti = String(it.title || it.ko || "").trim();
      var yr = String(it.year || it.release_date || "").slice(0, 4);
      if (ti === "추격자" && (!yr || yr === "2008" || yr === "2007")) return true;
      return false;
    }
    function dedupeItems(items, keepMin) {
      var base = (items || []).filter(function (it) { return !isFeedExcluded(it); });
      var filt = base.filter(function (it) { return !it.tmdbId || !usedTmdb[it.tmdbId]; });
      return filt.length >= (keepMin || 6) ? filt : base;
    }

    function pushCuratedSlot(deck, fallbackTagCls) {
      if (!deck) return;
      var raw = mHomeCuratedCache[deck.id];
      if (raw && raw.length) {
        var items = raw.map(function (m) { return fromTmdb(m); }).filter(function (it) { return !isFeedExcluded(it); });
        sections.push({
          id: deck.id, title: deck.title,
          tag: deck.tag || "", tagCls: deck.tagCls || fallbackTagCls || "",
          curatedDeck: deck,
          items: items
        });
        markUsed(items.slice(0, 10));
      } else if (mHomeCuratedLoading[deck.id] || mHomeCuratedCache[deck.id] === undefined) {
        sections.push({
          id: deck.id, title: deck.title,
          tag: deck.tag || "", tagCls: deck.tagCls || fallbackTagCls || "",
          loading: true, items: []
        });
      }
    }

    function pushPredSlot() {
      var predSeen = {}, predPool = [];
      var sources = [mPredCache, mPredDiscCache[predDiscKey], mTopRatedCache, mMostRatedCache, mTrendingCache];
      sources.forEach(function (arr) {
        (arr || []).forEach(function (m) {
          if (!m || !m.id || !m.poster_path || predSeen[m.id]) return;
          var fEx = APP.findByTmdb(m.id);
          if (fEx && APP.score(fEx.id) > 0) return;
          predSeen[m.id] = 1;
          predPool.push(m);
        });
      });
      // 예상 별점이 높은 상위권을 유지하되, 매 로테이션 시드 기반 가중치 변동(±0.28)으로 매번 새로운 추천작이 앞에 오게!
      var scored = predPool.map(function (m) {
        var base = (APP.predictScore(m, profile).score || 0) + (m._simBoost || 0);
        var jitter = (seededHash(m.id, plan.seedSalt) - 0.5) * 0.56;
        return { m: m, rank: base + jitter };
      });
      scored.sort(function (a, b) { return b.rank - a.rank; });
      if (scored.length) {
        var predItems = dedupeItems(scored.slice(0, 32).map(function (x) { return fromTmdb(x.m); }), 12).slice(0, 24);
        sections.push({
          id: "pred", title: profile.n > 0 ? "예상 별점이 높은 작품" : "평균 별점이 높은 작품",
          tag: profile.n > 0 ? "취향 예측" : "추천", tagCls: profile.n > 0 ? "pers" : "",
          predMode: true, userAvg: userAvg,
          tmdbOpts: { sort: "vote_average.desc", minVotes: 1200 }, page: predPg,
          items: predItems
        });
        markUsed(predItems.slice(0, 10));
      } else if (mHomeLoading || mPredLoading) {
        sections.push({
          id: "pred", title: profile.n > 0 ? "예상 별점이 높은 작품" : "평균 별점이 높은 작품",
          tag: profile.n > 0 ? "취향 예측" : "추천", tagCls: profile.n > 0 ? "pers" : "",
          loading: true, items: []
        });
      }
    }

    function pushExploreSlot(expDeck, expPg) {
      if (!expDeck) return;
      if (expDeck.list) {
        pushCuratedSlot(expDeck, "");
        return;
      }
      var expKey = expDeck.id + ":" + (expPg || 1);
      var expRaw = mHomeSlotCache[expKey];
      if (expRaw && expRaw.length) {
        var expItems = dedupeItems(expRaw.map(function (m) { return fromTmdb(m); }), 8);
        sections.push({
          id: expDeck.id, title: expDeck.title,
          tmdbOpts: expDeck.opts, page: expPg || 1,
          minMeta: expDeck.minMeta || 60,
          items: expItems
        });
        markUsed(expItems.slice(0, 10));
      } else if (mHomeSlotLoading[expKey] || mHomeSlotCache[expKey] === undefined) {
        sections.push({
          id: expDeck.id, title: expDeck.title,
          loading: true, items: []
        });
      }
    }

    function pushPersSlot() {
      var persBuilt = false;
      var tryOrder = [plan.persPref, "like", "dir", "top", "rec"];
      for (var pi = 0; pi < tryOrder.length && !persBuilt; pi++) {
        var pk = tryOrder[pi];
        if (pk === "like" && likeSeed && mHomeLikeCache[likeSeedTid] && mHomeLikeCache[likeSeedTid].length >= 4) {
          var lkItems = dedupeItems(mHomeLikeCache[likeSeedTid].map(function (m) { return fromTmdb(m); }), 4);
          sections.push({
            id: "like_" + likeSeedTid, title: "《" + (likeSeed.ko || likeSeed.en) + "》을 좋아했다면",
            tag: "취향 맞춤", tagCls: "pers",
            items: lkItems
          });
          markUsed(lkItems.slice(0, 10));
          persBuilt = true;
        } else if (pk === "dir" && topDir) {
          sections.push({
            id: "dir", title: "선호하는 감독 " + topDir.name + "의 작품",
            tag: "선호 감독", tagCls: "pers",
            items: topDir.films.map(function (f) { return fromLib(f, "★ "); })
          });
          persBuilt = true;
        } else if (pk === "top" && rated.length >= 3) {
          var topShuffled = seededShuffle(rated.slice(0, 30), plan.seedSalt + 7);
          sections.push({
            id: "top", title: "높은 별점을 준 작품",
            tag: "내 서재", tagCls: "pers",
            items: topShuffled.map(function (f) { return fromLib(f, "★ "); })
          });
          persBuilt = true;
        } else if (pk === "rec" && recent.length >= 3) {
          sections.push({
            id: "rec", title: "최근 기록한 영화",
            tag: "최근 기록", tagCls: "pers",
            items: recent.map(function (f) { return fromLib(f, "★ "); })
          });
          persBuilt = true;
        }
      }
    }

    function pushTrendSlot() {
      var trDeck = plan.trend;
      var trPg = plan.trendPage || 1;
      var trList = null;
      if (trDeck.id === "tr_now") trList = mNowPlayingCache;
      else if (trPg === 1 && trDeck.id === "tr_trending") trList = mTrendingCache;
      else if (trPg === 1 && trDeck.id === "tr_most") trList = mMostRatedCache;
      else if (trPg === 1 && trDeck.id === "tr_ko") trList = mKoCache;
      else trList = mHomeSlotCache[trDeck.id + ":" + trPg];

      if (trList && trList.length) {
        var trFiltered = (trDeck.id === "tr_now") ? trList : applyCachedMcQuick(trList, trDeck.minMeta || 60, !!trDeck.strictMeta);
        var trItems = dedupeItems((trFiltered.length >= 6 ? trFiltered : trList).map(function (m) { return fromTmdb(m); }), 8);
        sections.push({
          id: trDeck.id, title: trDeck.title,
          tag: trDeck.tag, tagCls: "",
          tmdbOpts: trDeck.opts || null, page: trPg,
          items: trItems
        });
        markUsed(trItems.slice(0, 10));
      } else if (mHomeSlotLoading[trDeck.id + ":" + trPg]) {
        sections.push({
          id: trDeck.id, title: trDeck.title,
          tag: trDeck.tag, tagCls: "",
          loading: true, items: []
        });
      } else if (mTrendingCache && mTrendingCache.length) {
        sections.push({
          id: "trending", title: "지금 인기 있는 영화",
          tag: "트렌드", tagCls: "",
          tmdbOpts: { sort: "popularity.desc", minVotes: 150 }, page: 1,
          items: dedupeItems(mTrendingCache.map(function (m) { return fromTmdb(m); }), 8)
        });
      } else if (mHomeLoading || (trDeck.id === "tr_now" && Array.isArray(mNowPlayingCache) && !mNowPlayingCache.length)) {
        sections.push({
          id: trDeck.id, title: trDeck.title,
          tag: trDeck.tag, tagCls: "",
          loading: true, items: []
        });
      }
    }

    /* ── 한국 10개 권역 실시간 날씨 · 지역 맞춤 큐레이션 슬롯 ── */
    var WX_DEFAULT_CITIES = [
      { id: "seoul", name: "서울" }, { id: "busan", name: "부산" },
      { id: "incheon", name: "인천" }, { id: "daegu", name: "대구" },
      { id: "daejeon", name: "대전" }, { id: "gwangju", name: "광주" },
      { id: "ulsan", name: "울산" }, { id: "gangneung", name: "강릉" },
      { id: "jeonju", name: "전주" }, { id: "jeju", name: "제주" }
    ];
    if (!window.__wxV1Cleaned) {
      window.__wxV1Cleaned = true;
      try {
        ["seoul","busan","incheon","daegu","daejeon","gwangju","ulsan","gangneung","jeonju","jeju"].forEach(function (k) {
          localStorage.removeItem("fa_wx_v1_" + k);
          localStorage.removeItem("fa_wx_v2_" + k);
        });
      } catch (e) {}
    }
    var wxCity = (function () {
      try { return localStorage.getItem("fa-wx-city") || localStorage.getItem("fa_wx_city_v1") || "seoul"; } catch (e) { return "seoul"; }
    })();
    if (!window.__wxCache) window.__wxCache = {};
    if (!window.__wxLoading) window.__wxLoading = {};
    function ensureWeatherRec(cityId) {
      if (!(location.protocol === "http:" || location.protocol === "https:")) return;
      var c = cityId || "seoul";
      if (!window.__wxCache[c]) {
        try {
          var rawW = JSON.parse(localStorage.getItem("fa_wx_v3_" + c) || "null");
          if (rawW && rawW._ts && (Date.now() - rawW._ts < 10 * 60 * 1000) && Array.isArray(rawW.items) && rawW.items.length) {
            window.__wxCache[c] = rawW;
          }
        } catch (e) {}
      }
      if (window.__wxCache[c] && (Date.now() - (window.__wxCache[c]._ts || 0) < 10 * 60 * 1000)) return;
      if (window.__wxLoading[c]) return;
      window.__wxLoading[c] = true;
      fetch("/api/home/weather-rec?city=" + encodeURIComponent(c), { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          window.__wxLoading[c] = false;
          if (d && d.ok && Array.isArray(d.items) && d.items.length) {
            d._ts = Date.now();
            window.__wxCache[c] = d;
            try { localStorage.setItem("fa_wx_v3_" + c, JSON.stringify(d)); } catch (e) {}
            renderMobileHome();
          }
        })
        .catch(function () { window.__wxLoading[c] = false; });
    }
    if (window.__wxCache[wxCity] || window.__wxUserPicked) {
      window.__wxUserPicked = false;
      ensureWeatherRec(wxCity);
    } else if (!window.__wxInitTimer) {
      // 맨 아래 날씨 슬롯은 상단 큐레이션이 먼저 대역폭을 쓰도록 280ms 뒤 조용히 로드
      window.__wxInitTimer = setTimeout(function () {
        window.__wxInitTimer = 0;
        ensureWeatherRec(wxCity);
      }, isMobileUI() ? 420 : 260);
    }

    function pushWeatherSlot() {
      var wxData = window.__wxCache[wxCity];
      if (wxData && Array.isArray(wxData.items) && wxData.items.length) {
        var wxItems = wxData.items.map(function (m) { return fromTmdb(m); });
        var wxTempTxt = (wxData.temp != null) ? (" " + Math.round(wxData.temp) + "°C") : "";
        var wxExtraTxt = wxData.extra ? (" · " + wxData.extra) : "";
        sections.push({
          id: "wx_live",
          title: wxData.title || "오늘 날씨에 어울리는 영화",
          isWeather: true,
          wxCity: wxCity,
          wxBadge: (wxData.cityName || "서울") + " · " + (wxData.cond || "실시간") + wxTempTxt + wxExtraTxt,
          wxCities: (Array.isArray(wxData.cities) && wxData.cities.length) ? wxData.cities : WX_DEFAULT_CITIES,
          items: wxItems
        });
        markUsed(wxItems.slice(0, 8));
      } else if (window.__wxLoading[wxCity]) {
        sections.push({
          id: "wx_live",
          title: "지금 날씨에 어울리는 영화",
          isWeather: true,
          wxCity: wxCity,
          wxCities: WX_DEFAULT_CITIES,
          loading: true,
          items: []
        });
      }
    }

    wantSlots.forEach(function (slotKey) {
      if (slotKey === "weather") pushWeatherSlot();
      else if (slotKey === "fest1") pushCuratedSlot(plan.festival, "award");
      else if (slotKey === "fest2") pushCuratedSlot(plan.festival2, "award");
      else if (slotKey === "cine1") pushCuratedSlot(plan.cinephile, "cine");
      else if (slotKey === "cine2") pushCuratedSlot(plan.cinephile2, "cine");
      else if (slotKey === "pred") pushPredSlot();
      else if (slotKey === "exp") pushExploreSlot(plan.explore, plan.explorePage);
      else if (slotKey === "exp2") pushExploreSlot(plan.explore2, plan.explore2Page);
      else if (slotKey === "pers") pushPersSlot();
      else if (slotKey === "trend") pushTrendSlot();
    });

    mSectionMeta = {};
    var barHtml =
      '<div class="mhome-bar">' +
        '<span class="mhome-bar-lbl">시네마 큐레이션 · ' + (HOME_FESTIVAL_DECKS.length + HOME_CINEPHILE_DECKS.length + HOME_EXPLORE_DECKS.length + HOME_TREND_DECKS.length) + '개 컬렉션</span>' +
        '<div class="mhome-bar-acts">' +
          '<button type="button" class="mhome-shuffle' + (mHomeShuffling ? ' spinning' : '') + '" data-mact="shuffleHome" title="다른 영화제 · 테마 큐레이션으로 새로 구성">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>' +
              '<path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>' +
            '</svg>' +
            '<span>다른 큐레이션</span>' +
          '</button>' +
        '</div>' +
      '</div>';


    var moodBarHtml =
      '<div class="mood-box" id="homeMoodBox">' +
        '<form class="mood-row" id="homeMoodForm">' +
          '<input type="text" class="mood-in" id="homeMoodIn" maxlength="160" autocomplete="off" ' +
            'value="' + mEsc(window.__moodLastText || "") + '" ' +
            'placeholder="어떤 단어나 문장이든 자유롭게 (예: 고양이와 재즈, 1970년대 부산 바다, 엘리베이터…)">' +
          '<button type="submit" class="mood-go">추천받기</button>' +
        '</form>' +
      '</div>';

    var promoHtml =
      '<div class="mpromo-list">' +
        '<button type="button" class="mpromo" data-mact="openTalkHub">' +
          '<div><b>이슈 영화 실시간 톡</b><span>최근 화제작과 개봉작을 두고 다른 관객들과 실시간으로 감상을 나눠 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mact="openListHub">' +
          '<div><b>유저 커스텀 영화 리스트 · 3D 진열장 공유</b><span>나만의 영화 리스트를 만들고 공개 프로필 링크(/u/닉네임)로 3D 진열장을 공유해 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mact="openSocialHub">' +
          '<div><b>시네필 팔로우 · 취향 궁합 분석</b><span>다른 회원과 나란히 별점을 비교하고, 나와 취향이 잘 맞는 시네필을 팔로우해 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mgo="cinema">' +
          '<div><b>내 주변 극장 시간표 · 좌석 시야</b><span>위치 허용으로 가까운 극장 시간표와 IMAX 명당을 바로 확인해 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mgo="together">' +
          '<div><b>온라인 시네마 · 재즈 라운지</b><span>프리미엄 3D 상영관과 보이스 라운지에서 친구들과 함께 감상해 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mgo="atlas">' +
          '<div><b>시네마 성지순례 아틀라스 (3D 지구본)</b><span>명작 영화의 실제 촬영지를 3D 지구본에 꽂고 하루 여행 코스를 만들어 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mgo="alchemy">' +
          '<div><b>시네마 DNA 연금술사</b><span>전혀 다른 두 영화를 합성해 가상 신작 시놉시스와 포스터를 만들어 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mgo="zine">' +
          '<div><b>A5 독립영화 매거진 · 진(Zine) PDF</b><span>내 별점과 한줄평을 실물 출력용 A5 매거진 PDF로 자동 조판해 소장해 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
        '<button type="button" class="mpromo" data-mgo="quiz">' +
          '<div><b>영화 스틸컷 퀴즈</b><span>장면 한 컷만 보고 영화 제목을 맞혀 보세요.</span></div>' +
          '<i>›</i>' +
        '</button>' +
      '</div>';

    /* 1) 상단 버튼 바 + 기분 검색창 + 하단 프로모 껍데기는 최초 1회만 생성 (리렌더 시 깜빡임/흔들림 0%) */
    var wantWelcome = false;
    try {
      wantWelcome = (APP.me !== null) && lib.length === 0 && rated.length === 0 && !localStorage.getItem("fa_onb_dismiss_v1");
    } catch (e) {}
    var welcomeHtml = wantWelcome
      ? '<div class="mhome-welcome" id="mhomeWelcome">' +
          '<div class="mw-top">' +
            '<div>' +
              '<span class="mw-kicker">FILM ARCHIVE</span>' +
              '<h2 class="mw-title">영화를 기록하고, 3D로 진열하고, 함께 보는 시네필 아카이브</h2>' +
              '<p class="mw-sub">본 영화 3편만 평가하면 취향별 예상 별점과 나만의 3D 블루레이 진열장이 바로 열립니다.</p>' +
            '</div>' +
            '<button type="button" class="mw-close" data-mact="dismissWelcome" aria-label="안내 닫기">✕</button>' +
          '</div>' +
          '<div class="mw-acts">' +
            '<button type="button" class="mw-btn pri" data-mact="openOnboard">10초 만에 내 취향 세팅</button>' +
            '<button type="button" class="mw-btn" data-mgo="shelf">3D 진열장 체험하기</button>' +
            '<button type="button" class="mw-btn" data-mgo="together">온라인 상영관 구경</button>' +
          '</div>' +
        '</div>'
      : '';

    var secsBox = document.getElementById("mhomeSecs");
    if (!secsBox) {
      host.innerHTML =
        '<div id="mhomeHead"><div id="mhomeWelcomeSlot">' + welcomeHtml + '</div>' + barHtml + moodBarHtml + '</div>' +
        '<div id="mhomeSecs"></div>' +
        '<div id="mhomePromo">' + promoHtml + '</div>';
      _mhomeSecSigs = {};
      secsBox = document.getElementById("mhomeSecs");
      var mf = document.getElementById("homeMoodForm");
      if (mf) mf.onsubmit = function (ev) {
        ev.preventDefault();
        var inp = document.getElementById("homeMoodIn");
        var val = inp ? inp.value.trim() : "";
        if (val.length < 1) { if (inp) inp.focus(); return; }
        if (typeof window.__openMoodModal === "function") window.__openMoodModal(val);
      };
    } else {
      var wSlot = document.getElementById("mhomeWelcomeSlot");
      if (wSlot) {
        var hasW = !!wSlot.firstElementChild;
        if (wantWelcome && !hasW) wSlot.innerHTML = welcomeHtml;
        else if (!wantWelcome && hasW) wSlot.innerHTML = "";
      }
      var shufBtn = host.querySelector(".mhome-shuffle");
      if (shufBtn) shufBtn.classList.toggle("spinning", !!mHomeShuffling);
    }

    function buildSecInner(sec, rowRank) {
      if (sec.loading && !sec.items.length) {
        var skels = '';
        for (var si = 0; si < 7; si++) {
          skels += '<div class="mcard-skel" aria-hidden="true"><div class="sk-post"></div><div class="sk-l1"></div><div class="sk-l2"></div></div>';
        }
        var wxSkelBar = '';
        if (sec.isWeather && sec.wxCities) {
          var cP0 = sec.wxCities.map(function (c) {
            return '<button type="button" class="wx-city-pill" data-wxcity="' + mEsc(c.id) + '" aria-pressed="' + (c.id === sec.wxCity ? 'true' : 'false') + '">' + mEsc(c.name) + '</button>';
          }).join("");
          wxSkelBar = '<div class="wx-meta-row"><span class="wx-badge">날씨 확인 중…</span><span class="wx-cities">' + cP0 + '</span></div>';
        }
        return '<div class="msect-hd">' +
            '<div class="msect-title-wrap"><h3>' + mEsc(sec.title) + '</h3></div>' +
          '</div>' + wxSkelBar +
          '<div class="mrail-wrap"><div class="mrail">' + skels + '</div></div>';
      }
      var wxSubHtml = '';
      if (sec.isWeather && sec.wxBadge) {
        var cPills = (sec.wxCities || []).map(function (c) {
          return '<button type="button" class="wx-city-pill" data-wxcity="' + mEsc(c.id) + '" aria-pressed="' + (c.id === sec.wxCity ? 'true' : 'false') + '">' + mEsc(c.name) + '</button>';
        }).join("");
        wxSubHtml = '<div class="wx-meta-row"><span class="wx-badge">' + mEsc(sec.wxBadge) + '</span><span class="wx-cities">' + cPills + '</span></div>';
      }
      return '<div class="msect-hd" data-msect="' + sec.id + '" role="button" tabindex="0" aria-label="' + mEsc(sec.title) + ' 전체 보기">' +
          '<div class="msect-title-wrap"><h3>' + mEsc(sec.title) + '</h3></div>' +
          '<button type="button" class="msect-more" data-msect="' + sec.id + '" aria-label="' + mEsc(sec.title) + ' 전체 보기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg></button>' +
        '</div>' + wxSubHtml +
        '<div class="mrail-wrap">' +
          '<button type="button" class="mrail-nav prev is-edge" data-mscroll="-1" aria-label="이전"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.75 5.75L8.5 12l6.25 6.25"/></svg></button>' +
          '<div class="mrail">' + sec.items.slice(0, isMobileUI() ? 10 : 18).map(function (it, i) { return mCardHtml(it, i, sec.id, rowRank); }).join("") + '</div>' +
          '<button type="button" class="mrail-nav next" data-mscroll="1" aria-label="다음"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.25 5.75L15.5 12l-6.25 6.25"/></svg></button>' +
        '</div>';
    }

    function secSigOf(sec) {
      if (sec.loading && !sec.items.length) return "L|" + sec.title + "|" + (sec.wxCity || "");
      return "R|" + sec.title + "|" + (sec.wxBadge || "") + "|" + sec.items.slice(0, 18).map(function (it) {
        return (it.tmdbId || it.id || "") + ":" + (it.poster ? 1 : 0) + ":" + (it.rateText || "");
      }).join(",");
    }

    /* 2) 변경된 섹션만 제자리에서 패치 — 이미 로드된 섹션·포스터·가로 스크롤 100% 보존! */
    if (!sections.length) {
      var emptyKey = mHomeLoading ? "empty-load" : "empty-err";
      if (_mhomeSecSigs.__empty !== emptyKey) {
        _mhomeSecSigs = { __empty: emptyKey };
        secsBox.innerHTML = '<div class="msect" data-sec-id="__empty"><div class="msect-hd"><h3>' +
          (mHomeLoading ? '작품을 불러오는 중…' : '작품 목록을 불러오지 못했습니다') + '</h3>' +
          (mHomeLoading ? '' : '<button type="button" class="msect-more" data-mact="retryHome">다시 시도</button>') +
        '</div></div>';
      }
    } else {
      var existingNodes = {};
      Array.prototype.forEach.call(secsBox.children, function (nd) {
        var sid = nd.getAttribute("data-sec-id");
        if (sid) existingNodes[sid] = nd;
      });
      var wantIds = {};
      var nextSigs = {};
      sections.forEach(function (sec, idxPos) {
        mHomeRows[sec.id] = sec.items;
        mSectionMeta[sec.id] = sec;
        wantIds[sec.id] = 1;
        var sig = secSigOf(sec);
        nextSigs[sec.id] = sig;
        var node = existingNodes[sec.id];
        if (!node) {
          node = document.createElement("div");
          node.className = "msect";
          node.setAttribute("data-sec-id", sec.id);
          node.innerHTML = buildSecInner(sec, idxPos);
        } else if (_mhomeSecSigs[sec.id] !== sig) {
          var prevRail = node.querySelector(".mrail");
          var prevScroll = prevRail ? prevRail.scrollLeft : 0;
          node.innerHTML = buildSecInner(sec, idxPos);
          if (prevScroll > 0) {
            var newRail = node.querySelector(".mrail");
            if (newRail) newRail.scrollLeft = prevScroll;
          }
        }
        var curAtPos = secsBox.children[idxPos];
        if (curAtPos !== node) {
          secsBox.insertBefore(node, curAtPos || null);
        }
      });
      Array.prototype.slice.call(secsBox.children).forEach(function (nd) {
        var sid = nd.getAttribute("data-sec-id");
        if (!wantIds[sid]) secsBox.removeChild(nd);
      });
      _mhomeSecSigs = nextSigs;
    }
    var missVis = [], missSeen = {};
    sections.forEach(function (sec) {
      (sec.items || []).slice(0, 18).forEach(function (it) {
        if (it && it.kind === "lib" && !it.poster && it.id && !missSeen[it.id]) {
          missSeen[it.id] = 1;
          var fObj = (APP.library || []).filter(function (x) { return x.id === it.id; })[0];
          if (fObj) missVis.push(fObj);
        }
      });
    });
    if (missVis.length) hydrateLibraryPosters(missVis);
    if (sections.length) scheduleHomePrewarm();
  }

  function openMobileSheet(item) {
    if (!item) return;
    mSheetItem = item;
    var wrap = document.getElementById("msheetWrap");
    var body = document.getElementById("msheetBody");
    if (!wrap || !body) return;

    function paint(detail) {
      var libFilm = item.id ? APP.findById(item.id) : (item.tmdbId ? APP.findByTmdb(item.tmdbId) : null);
      var curScore = libFilm ? APP.score(libFilm.id) : 0;
      var title = (detail && detail.ko) || item.title;
      var sub = [
        (detail && detail.year) || item.year,
        detail && detail.runtime ? detail.runtime + "분" : "",
        detail && detail.genres ? detail.genres : "",
        (detail && detail.crew && detail.crew[0] ? detail.crew[0][1] : item.dir)
      ].filter(Boolean).join(" · ");
      var poster = (detail && detail.poster) || item.poster || "";
      var ov = (detail && detail.overview) || item.overview || (libFilm && libFilm.note) || "";
      var starsHtml = [1, 2, 3, 4, 5].map(function (v) {
        return '<button type="button" data-mstar="' + v + '" class="' + (curScore >= v ? "on" : "") + '">★</button>';
      }).join("");

      body.innerHTML =
        '<div class="msheet-top">' +
          (poster ? '<img class="msheet-post" src="' + mEsc(poster) + '" alt="">' : '') +
          '<div class="msheet-info">' +
            '<h3>' + mEsc(title) + '</h3>' +
            '<div class="msheet-meta">' + mEsc(sub || "영화 정보") + '</div>' +
            '<div class="msheet-stars">' + starsHtml +
              '<span class="msheet-score">' + (curScore ? "★ " + curScore.toFixed(1) : "별점 매기기") + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        (ov ? '<p class="msheet-ov">' + mEsc(ov) + '</p>' : '<p class="msheet-ov">별점을 누르면 내 서재에 바로 기록됩니다.</p>') +
        '<div class="msheet-acts">' +
          '<button type="button" id="mSheetClose">닫기</button>' +
          (libFilm
            ? '<button type="button" class="pri" id="mSheetGo">내 기록에서 보기</button>'
            : '<button type="button" class="pri" id="mSheetAdd">내 서재에 담기</button>') +
        '</div>';

      body.querySelectorAll("[data-mstar]").forEach(function (b) {
        b.onclick = function () {
          var v = parseInt(b.getAttribute("data-mstar"), 10);
          var f = item.id ? APP.findById(item.id) : (item.tmdbId ? APP.findByTmdb(item.tmdbId) : null);
          if (f) {
            APP.setScore(f.id, APP.score(f.id) === v ? 0 : v);
            paint(detail);
            renderMobileHome();
          } else if (item.tmdbId && typeof APP.addByTmdbId === "function") {
            APP.addByTmdbId(item.tmdbId).then(function (added) {
              if (added) { item.id = added.id; APP.setScore(added.id, v); }
              paint(detail);
              renderMobileHome();
            });
          }
        };
      });
      var cls = document.getElementById("mSheetClose");
      if (cls) cls.onclick = function () { wrap.hidden = true; };
      var go = document.getElementById("mSheetGo");
      if (go && libFilm) go.onclick = function () {
        wrap.hidden = true;
        if (typeof APP.openRecord === "function") APP.openRecord(libFilm.id);
        else show("record");
      };
      var add = document.getElementById("mSheetAdd");
      if (add && item.tmdbId) add.onclick = function () {
        add.disabled = true; add.textContent = "담는 중…";
        APP.addByTmdbId(item.tmdbId).then(function (added) {
          if (added) item.id = added.id;
          paint(detail);
          renderMobileHome();
        }).catch(function () { add.disabled = false; add.textContent = "내 서재에 담기"; });
      };
    }

    paint(null);
    wrap.hidden = false;
    if (item.tmdbId && typeof APP.preview === "function") {
      APP.preview(item.tmdbId).then(function (d) {
        if (mSheetItem === item && !wrap.hidden) paint(d);
      }).catch(function () {});
    }
  }

  function renderMobileChrome(k) {
    var topTabs = document.getElementById("mtopTabs");
    var subBar = document.getElementById("msub");
    var myBar = document.getElementById("mmybar");
    var mnav = document.getElementById("mnav");
    var mSearchBtn = document.getElementById("mSearchBtn");
    var mLoginBtn = document.getElementById("mLoginBtn");

    document.body.classList.toggle("m-searching", k === "search");

    if (mSearchBtn) {
      mSearchBtn.setAttribute("aria-pressed", String(k === "search"));
    }
    if (mLoginBtn) {
      if (APP.me) {
        mLoginBtn.textContent = APP.me.nickname || APP.me.name || "내 계정";
        mLoginBtn.classList.add("in");
      } else {
        mLoginBtn.textContent = "로그인";
        mLoginBtn.classList.remove("in");
      }
    }

    // 상단 왓챠 스타일 큰 카테고리 바: 홈 | 기록 | 상영 | 컬렉션 | 게시판
    if (topTabs) {
      var items = [
        { id: "mhome", label: "홈", active: k === "mhome" },
        { id: "log",   label: "기록", active: k !== "mhome" && k !== "search" && k !== "mypage" && curMenu === "log" },
        { id: "show",  label: "상영", active: k !== "mhome" && k !== "search" && k !== "mypage" && curMenu === "show" },
        { id: "coll",  label: "컬렉션", active: k !== "mhome" && k !== "search" && k !== "mypage" && curMenu === "coll" },
        { id: "board", label: "게시판", active: k === "board" }
      ];
      topTabs.innerHTML = items.map(function (it, idx) {
        return (idx ? '<span class="mtop-sep" aria-hidden="true"></span>' : '') +
          '<button type="button" data-mtop="' + it.id + '" aria-current="' + it.active + '">' + it.label + '</button>';
      }).join("");
    }

    // 하위 서브 탭 바
    if (subBar) {
      var showSub = (k !== "mhome" && k !== "search" && k !== "mypage" && k !== "board");
      var mObj = MENUS.filter(function (x) { return x.id === curMenu; })[0];
      if (showSub && mObj && mObj.secs.length > 1) {
        subBar.hidden = false;
        subBar.innerHTML = mObj.secs.map(function (n) {
          return '<button type="button" data-mk="' + n + '" aria-pressed="' + (n === k) + '">' + SEC[n].name + '</button>';
        }).join("");
      } else {
        subBar.hidden = true;
        subBar.innerHTML = "";
      }
    }

    // MY 탭 전용 빠른 도구 바
    if (myBar) {
      myBar.hidden = (k !== "mypage");
      var ab = document.getElementById("mActAcct");
      if (ab) ab.textContent = APP.me ? (APP.me.nickname || APP.me.name || "내 계정") : "로그인";
      var ao = document.getElementById("mActOut");
      if (ao) ao.hidden = !APP.me;
    }

    // 하단 5탭 고정 바 활성화 표시 (홈 · 검색 · 평가 · 상영 · MY)
    if (mnav) {
      var activeBot = "";
      if (k === "mhome") activeBot = "mhome";
      else if (k === "search") activeBot = "search";
      else if (k === "rate") activeBot = "rate";
      else if (k === "mypage") activeBot = "mypage";
      else if (menuOf(k) === "show") activeBot = "cinema";
      else activeBot = "";
      Array.prototype.forEach.call(mnav.querySelectorAll("[data-mtab]"), function (b) {
        b.setAttribute("aria-current", String(b.getAttribute("data-mtab") === activeBot));
      });
    }
  }

  (function bindMobileChrome() {
    var topTabs = document.getElementById("mtopTabs");
    if (topTabs) {
      var preMTop = function (e) {
        var b = e.target.closest && e.target.closest("[data-mtop]");
        if (!b || typeof window.__prewarmSectionData !== "function") return;
        var id = b.getAttribute("data-mtop");
        var m = MENUS.filter(function (x) { return x.id === id; })[0];
        if (m && m.secs && m.secs[0]) window.__prewarmSectionData(m.secs[0]);
      };
      topTabs.addEventListener("pointerenter", preMTop, { passive: true, capture: true });
      topTabs.addEventListener("touchstart", preMTop, { passive: true });
    }
    if (topTabs) topTabs.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-mtop]");
      if (!b) return;
      var id = b.getAttribute("data-mtop");
      if (id === "mhome") { show("mhome"); window.scrollTo(0, 0); return; }
      var m = MENUS.filter(function (x) { return x.id === id; })[0];
      if (m) { curMenu = m.id; show(m.secs[0]); window.scrollTo(0, 0); }
    });

    var subBar = document.getElementById("msub");
    if (subBar) {
      var preMSub = function (e) {
        var b = e.target.closest && e.target.closest("[data-mk]");
        if (b && typeof window.__prewarmSectionData === "function") window.__prewarmSectionData(b.getAttribute("data-mk"));
      };
      subBar.addEventListener("pointerenter", preMSub, { passive: true, capture: true });
      subBar.addEventListener("touchstart", preMSub, { passive: true });
    }
    if (subBar) subBar.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-mk]");
      if (!b) return;
      show(b.getAttribute("data-mk"));
      window.scrollTo(0, 0);
    });

    var mnav = document.getElementById("mnav");
    if (mnav) {
      var preMobNav = function (e) {
        var b = e.target.closest && e.target.closest("[data-mtab]");
        var tk = b && b.getAttribute("data-mtab");
        if (tk && tk !== "mhome" && tk !== "search" && !_tabDocCache[tk]) loadTabDoc(tk).catch(function () {});
      };
      mnav.addEventListener("pointerenter", preMobNav, { passive: true, capture: true });
      mnav.addEventListener("touchstart", preMobNav, { passive: true });
    }
    if (mnav) mnav.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-mtab]");
      if (!b) return;
      var t = b.getAttribute("data-mtab");
      show(t);
      window.scrollTo(0, 0);
      if (t === "search") {
        if (typeof window.__openSearchModal === "function") {
          if ($("qlog") && !$("qres").innerHTML.trim()) $("qlog").textContent = "영화 제목이나 감독·배우 이름을 입력해 보세요.";
          window.__openSearchModal(true);
        }
      }
    });

    var mSearchBtn = document.getElementById("mSearchBtn");
    if (mSearchBtn) mSearchBtn.addEventListener("click", function () {
      if (typeof window.__openSearchModal === "function") {
        if ($("qlog") && !$("qres").innerHTML.trim()) $("qlog").textContent = "영화 제목이나 감독·배우 이름을 입력해 보세요.";
        window.__openSearchModal(true);
      }
    });

    var mLoginBtn = document.getElementById("mLoginBtn");
    if (mLoginBtn) mLoginBtn.addEventListener("click", function () {
      if (!APP.me) { location.href = "/login"; return; }
      show("mypage");
      window.scrollTo(0, 0);
    });

    var mActOut = document.getElementById("mActOut");
    if (mActOut) mActOut.addEventListener("click", function () {
      location.href = "/logout";
    });

    var modalZTop = 1185;
    function bringModalToFront(el) {
      if (!el) return;
      var anyOpen = ["searchview", "msectview", "moodModal", "cinemaModal", "mdetail", "talkModal", "socialModal"].some(function (id) {
        var n = document.getElementById(id);
        return n && n !== el && !n.hidden;
      });
      if (!anyOpen || modalZTop >= 1280) modalZTop = 1185;
      else modalZTop++;
      el.style.zIndex = String(modalZTop);
    }
    window.__bringModalToFront = bringModalToFront;

    function closeMobileOverlays() {
      var sv = document.getElementById("msectview");
      var dv = document.getElementById("mdetail");
      var cm = document.getElementById("cinemaModal");
      var sw = document.getElementById("msheetWrap");
      if (sv) { sv.hidden = true; sv.classList.remove("anim-in"); }
      if (dv) { dv.hidden = true; dv.classList.remove("anim-in"); }
      if (cm) { cm.hidden = true; cm.classList.remove("anim-in"); }
      var mm = document.getElementById("moodModal"); if (mm) { mm.hidden = true; mm.classList.remove("anim-in"); }
      try { closeTalkModal(); } catch (e) { var tm = document.getElementById("talkModal"); if (tm) { tm.hidden = true; tm.classList.remove("anim-in"); } }
      var sm = document.getElementById("socialModal"); if (sm) { sm.hidden = true; sm.classList.remove("anim-in"); }
      var stv = document.getElementById("stillViewer"); if (stv) { stv.hidden = true; stv.classList.remove("anim-in"); stv.innerHTML = ""; }
      if (sw) sw.hidden = true;
      mActiveSect = null;
      var svM = document.getElementById("searchview"); if (svM) { svM.hidden = true; svM.classList.remove("anim-in"); }
      ["searchview", "msectview", "moodModal", "cinemaModal", "mdetail", "talkModal", "socialModal"].forEach(function (id) {
        var n = document.getElementById(id);
        if (n) n.style.zIndex = "";
      });
      modalZTop = 1185;
      mDetailSeq++;
    }
    window.__resetMobileOverlays = closeMobileOverlays;
    window.__refreshMobileSection = function () {
      var sv = document.getElementById("msectview");
      if (sv && !sv.hidden && mActiveSect) renderMobileSectionView();
    };
    window.__syncCuratedSection = function (deckId) {
      var sv = document.getElementById("msectview");
      if (!sv || sv.hidden || !mActiveSect || !mActiveSect.curatedDeck || mActiveSect.curatedDeck.id !== deckId) return;
      var raw = mHomeCuratedCache[deckId] || [];
      var prof = APP.tasteProfile();
      mActiveSect.items = raw.map(function (m) {
        var yr = String(m.release_date || "").slice(0, 4);
        var pr = APP.predictScore(m, prof);
        var lb = yr ? yr + "년" : "상세 보기";
        if (pr.score > 0) {
          if (pr.isMine) lb = "★ " + pr.score.toFixed(1);
          else if (pr.personalized) lb = "예상 ★ " + pr.score.toFixed(1);
          else lb = "평균 ★ " + pr.score.toFixed(1);
        }
        return {
          kind: "tmdb", id: null, tmdbId: m.id, rawTmdb: m,
          title: m.title || m.original_title || "", year: yr, dir: "",
          poster: m.poster_path ? IMG + "w342" + m.poster_path : "",
          overview: m.overview || "", score: pr.isMine ? pr.score : 0,
          rateText: lb,
          dimRate: !(pr.score > 0 && (pr.isMine || pr.personalized))
        };
      });
      renderMobileSectionView();
    };

    function renderMobileSectionView() {
      var sv = document.getElementById("msectview");
      if (!sv || !mActiveSect) return;
      var sec = mActiveSect;
      var profNow = APP.tasteProfile();
      if (sec.id === "pred") sec.title = profNow.n > 0 ? "예상 별점이 높은 작품" : "평균 별점이 높은 작품";
      var missSect = [];
      sec.items.forEach(function (it) {
        if (it.kind === "lib" && it.id) {
          var fObj = (APP.library || []).filter(function (x) { return x.id === it.id; })[0];
          if (fObj) {
            var pNow = mPosterOf(fObj);
            if (pNow) it.poster = pNow;
            else missSect.push(fObj);
          }
        }
        if (it.kind === "tmdb" && it.rawTmdb) {
          var pr = APP.predictScore(it.rawTmdb, profNow);
          var yr = it.year || String(it.rawTmdb.release_date || "").slice(0, 4);
          var lb = yr ? yr + "년" : "상세 보기";
          if (pr.score > 0) {
            if (pr.isMine) lb = "★ " + pr.score.toFixed(1);
            else if (pr.personalized) lb = "예상 ★ " + pr.score.toFixed(1);
            else lb = "평균 ★ " + pr.score.toFixed(1);
          }
          it.score = pr.isMine ? pr.score : 0;
          it.rateText = lb;
          it.dimRate = !(pr.score > 0 && (pr.isMine || pr.personalized));
        }
      });
      var cards = sec.items.map(function (it, idx) {
        return mCardHtml(it, idx, "__sect__");
      }).join("");
      var curDeck = sec.curatedDeck || null;
      var curLim = curDeck ? (mHomeCuratedLimit[curDeck.id] || sec.items.length) : 0;
      var curHasMore = !!(curDeck && curDeck.list && curLim < curDeck.list.length);
      var curBusy = !!(curDeck && mHomeCuratedLoading[curDeck.id]);
      var moreHtml = sec.tmdbOpts
        ? '<button type="button" class="msect-morebtn" id="mSectMoreBtn">' +
            (sec.loading ? "불러오는 중…" : "더 보기") + '</button>'
        : (curHasMore
            ? '<button type="button" class="msect-morebtn" id="mSectMoreBtn">' +
                (curBusy ? "불러오는 중…" : ("더 보기 (" + Math.min(curLim, curDeck.list.length) + " / " + curDeck.list.length + "편)")) + '</button>'
            : "");
      var msShell = ensureShell(sv, "ms-shell");
      msShell.innerHTML =
          '<div class="mover-hd">' +
            '<button type="button" class="mover-back" id="mSectBack" aria-label="뒤로"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
            '<h2>' + mEsc(sec.title) + '</h2>' +
            '<span class="mover-cnt">' + sec.items.length + '편</span>' +
          '</div>' +
          '<div class="msect-grid">' + cards + '</div>' +
          moreHtml;

      if (missSect.length) hydrateLibraryPosters(missSect.slice(0, 24));
      var bk = document.getElementById("mSectBack");
      if (bk) bk.onclick = function () { sv.hidden = true; mActiveSect = null; };

      var mb = document.getElementById("mSectMoreBtn");
      if (mb && curHasMore && !curBusy) {
        mb.onclick = function () {
          mb.disabled = true; mb.textContent = "불러오는 중…";
          resolveCuratedDeck(curDeck, false, curLim + 24);
        };
      } else if (mb && sec.tmdbOpts && !sec.loading) {
        mb.onclick = function () {
          sec.loading = true;
          mb.disabled = true; mb.textContent = "불러오는 중…";
          var nextPage = (sec.page || 1) + 1;
          APP.popular(nextPage, sec.tmdbOpts).then(function (list) {
            return sec.minMeta ? filterByMetacritic(list, sec.minMeta) : list;
          }).then(function (list) {
            sec.page = nextPage;
            var seenIds = {};
            sec.items.forEach(function (x) { if (x.tmdbId) seenIds[x.tmdbId] = 1; });
            (list || []).forEach(function (m) {
              if (!m || !m.id || seenIds[m.id]) return;
              if (sec.predMode && APP.findByTmdb(m.id)) return;
              seenIds[m.id] = 1;
              var yr = String(m.release_date || "").slice(0, 4);
              var pr = APP.predictScore(m);
              var lbl = yr ? yr + "년" : "상세 보기";
              if (pr.score > 0) {
                if (pr.isMine) lbl = "★ " + pr.score.toFixed(1);
                else if (pr.personalized) lbl = "예상 ★ " + pr.score.toFixed(1);
                else lbl = "평균 ★ " + pr.score.toFixed(1);
              }
              sec.items.push({
                kind: "tmdb", id: null, tmdbId: m.id, rawTmdb: m,
                title: m.title || m.original_title || "", year: yr, dir: "",
                poster: m.poster_path ? IMG + "w342" + m.poster_path : "",
                overview: m.overview || "", score: pr.isMine ? pr.score : 0,
                rateText: lbl,
                dimRate: !(pr.score > 0 && (pr.isMine || pr.personalized))
              });
            });
            sec.loading = false;
            renderMobileSectionView();
          }).catch(function () {
            sec.loading = false;
            renderMobileSectionView();
          });
        };
      }
    }

    function openMobileSection(secId) {
      var meta = mSectionMeta[secId];
      if (!meta) return;
      mActiveSect = {
        id: meta.id, title: meta.title, predMode: !!meta.predMode, userAvg: meta.userAvg || 0,
        tmdbOpts: meta.tmdbOpts || null, curatedDeck: meta.curatedDeck || null, minMeta: meta.minMeta || 0, page: meta.page || 1, loading: false,
        items: meta.items.slice()
      };
      var sv = document.getElementById("msectview");
      if (!sv) return;
      var wasOpen = !sv.hidden;
      sv.hidden = false;
      bringModalToFront(sv);
      sv.scrollTop = 0;
      renderMobileSectionView();
      if (!wasOpen) triggerOverlayAnim(sv);
    }

    var msectview = document.getElementById("msectview");
    if (msectview) msectview.addEventListener("click", function (e) {
      if (e.target === msectview) { msectview.hidden = true; mActiveSect = null; return; }
      var card = e.target.closest && e.target.closest(".mcard");
      if (card && mActiveSect) {
        var idx = parseInt(card.getAttribute("data-midx"), 10);
        if (mActiveSect.items[idx]) openMobileDetail(mActiveSect.items[idx]);
      }
    });

    function openPersonFilmo(pid, role, name, fromTmdbId, prevItem) {
      var dv = document.getElementById("mdetail");
      if (!dv) return;
      var wasOpen = !dv.hidden;
      var seq = ++mDetailSeq;
      var curData = null;
      var translating = false;
      dv.hidden = false;
      bringModalToFront(dv);
      dv.scrollTop = 0;

      function renderFilmo(data, loading) {
        if (seq !== mDetailSeq) return;
        if (data) curData = data;
        else data = curData;
        var lang = APP.filmoLang || "ko";
        var titleTxt = (data && data.name) || name || "필모그래피";
        var roleTxt = (data && data.job) || (role === "dir" ? "감독" : "출연");
        var films = (data && data.films) || [];
        var photoHtml = (data && data.photo)
          ? '<img src="' + mEsc(data.photo) + '" alt="' + mEsc(titleTxt) + '">'
          : mEsc(titleTxt.slice(0, 1));

        var bodyHtml = loading
          ? '<p class="md-ov" style="color:#8e8e98">필모그래피를 불러오는 중…</p>'
          : (films.length
              ? '<div class="md-filmo-grid">' + films.map(function (m, idx) {
                  var dispTitle = APP.filmoTitle(m, lang);
                  var roleDisp = (m.job && m.job !== "Director") ? APP.formatFilmoRole(m.job, lang) : "";
                  var sub = [m.year ? m.year + "년" : "", roleDisp].filter(Boolean).join(" · ");
                  var libM = m.id && typeof APP.findByTmdb === "function" ? APP.findByTmdb(m.id) : null;
                  var mySc = libM ? (Number(APP.score(libM.id)) || 0) : 0;
                  return '<button type="button" class="md-rec-card" data-fidx="' + idx + '">' +
                    '<div class="md-rec-post">' +
                      (m.poster ? '<img src="' + mEsc(m.poster) + '" alt="' + mEsc(dispTitle) + '" loading="lazy">' : '') +
                      (mySc > 0 ? '<span class="md-filmo-my">★ ' + mySc.toFixed(1) + '</span>' : '') +
                    '</div>' +
                    '<span class="md-rec-t">' + mEsc(dispTitle) + '</span>' +
                    (sub ? '<span class="md-rec-s">' + mEsc(sub) + '</span>' : '') +
                  '</button>';
                }).join("") + '</div>'
              : '<p class="md-ov" style="color:#8e8e98">표시할 필모그래피가 없습니다.</p>');

        var langSegHtml = films.length
          ? '<div class="md-lang-seg" role="group" aria-label="필모그래피 제목 언어 통일">' +
              '<button type="button" data-flang="ko" aria-pressed="' + (lang === "ko") + '">한글</button>' +
              '<button type="button" data-flang="orig" aria-pressed="' + (lang === "orig") + '">원제</button>' +
            '</div>'
          : "";
        var trNote = (translating && lang === "ko") ? '<span class="md-lang-trnote">제목 한글 정리 중…</span>' : "";

        var mdShell = ensureShell(dv, "md-shell");
        mdShell.innerHTML =
            '<div class="mover-hd">' +
              '<button type="button" class="mover-back" id="mFilmoBack" aria-label="뒤로"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
              '<h2>' + mEsc(titleTxt) + ' 필모그래피</h2>' +
              (films.length ? '<span class="mover-cnt">' + films.length + '편</span>' : '') +
            '</div>' +
            '<div class="md-body">' +
              '<div class="md-filmo-hero">' +
                '<div class="md-filmo-photo">' + photoHtml + '</div>' +
                '<div class="md-filmo-info">' +
                  '<h1 class="md-title" style="margin:0 0 2px">' + mEsc(titleTxt) + '</h1>' +
                  '<p class="md-meta" style="margin:0">' + (function () {
                    var myCnt = 0, mySum = 0;
                    films.forEach(function (m) {
                      var lf = m.id && typeof APP.findByTmdb === "function" ? APP.findByTmdb(m.id) : null;
                      var sc = lf ? (Number(APP.score(lf.id)) || 0) : 0;
                      if (sc > 0) { myCnt++; mySum += sc; }
                    });
                    var myTxt = myCnt ? (' · 내 평가 ' + myCnt + '편 (평균 ★ ' + (mySum / myCnt).toFixed(1) + ')') : '';
                    return mEsc(roleTxt) + (films.length ? ' · ' + films.length + '편' : '') + myTxt;
                  })() + trNote + '</p>' +
                '</div>' +
                langSegHtml +
              '</div>' +
              bodyHtml +
            '</div>';

        var bk = document.getElementById("mFilmoBack");
        if (bk) bk.onclick = function () {
          if (prevItem) openMobileDetail(prevItem);
          else { dv.hidden = true; if (current === "mhome") renderMobileHome(); }
        };

        Array.prototype.forEach.call(dv.querySelectorAll("[data-flang]"), function (lb) {
          lb.onclick = function () {
            var nextL = lb.getAttribute("data-flang");
            if (nextL === APP.filmoLang) return;
            APP.setFilmoLang(nextL);
            renderFilmo(curData, false);
            if (nextL === "ko" && curData && curData.films && curData.films.length) {
              runLocalize(curData);
            }
          };
        });

        Array.prototype.forEach.call(dv.querySelectorAll("[data-fidx]"), function (b) {
          b.onclick = function () {
            var m = films[parseInt(b.getAttribute("data-fidx"), 10)];
            if (m && m.id) {
              var resolvedPid = (curData && curData.id) || pid || 0;
              openMobileDetail({
                kind: "tmdb", id: null, tmdbId: m.id,
                title: APP.filmoTitle(m, APP.filmoLang), year: m.year, poster: m.poster || "",
                _backToPerson: { pid: resolvedPid, role: role, name: titleTxt, fromTmdbId: fromTmdbId || 0, prevItem: prevItem || null }
              });
            }
          };
        });
      }

      function runLocalize(data) {
        if (!data || !data.films || !data.films.length || APP.filmoLang !== "ko") return;
        var need = data.films.some(function (m) {
          return m && !(m.titleKo && APP.hasHangul(m.titleKo)) && !APP.hasHangul(m.title);
        });
        if (!need) return;
        translating = true;
        renderFilmo(data, false);
        APP.localizeFilmoTitles(data.films, function () {
          if (seq !== mDetailSeq) return;
          renderFilmo(data, false);
        }).then(function () {
          if (seq !== mDetailSeq) return;
          translating = false;
          renderFilmo(data, false);
        });
      }

      renderFilmo(null, true);
      if (!wasOpen) triggerOverlayAnim(dv);
      if (typeof APP.personCredits === "function") {
        APP.personCredits(pid || 0, role, name, fromTmdbId || 0).then(function (data) {
          renderFilmo(data, false);
          runLocalize(data);
        }).catch(function () {
          renderFilmo(null, false);
        });
      } else {
        renderFilmo(null, false);
      }
    }

    window.__openPersonModal = function (name, opt) {
      opt = opt || {};
      var role = opt.role === "cast" ? "cast" : "dir";
      openPersonFilmo(opt.id || 0, role, name || "", opt.fromTmdbId || 0, null);
    };

    function openMobileDetail(item) {
      var dv = document.getElementById("mdetail");
      if (!dv || !item) return;
      var wasOpen = !dv.hidden;
      var seq = ++mDetailSeq;
      dv.hidden = false;
      bringModalToFront(dv);
      dv.scrollTop = 0;

      var libFilm = item.id
        ? (APP.library || []).filter(function (x) { return x.id === item.id; })[0]
        : (item.tmdbId ? APP.findByTmdb(item.tmdbId) : null);
      var tid = (libFilm && APP.tmdbIdOf(libFilm.id)) || item.tmdbId || 0;
      var curInfo = null;
      var curRecs = null; // null = loading, [] = empty
      var curComments = null; // null = loading, [] = empty
      var revealedSpoilers = {};
      var cmtDraft = null;
      var cmtSpoilerDraft = null;
      var _cachedCrit = (libFilm && APP.crit[libFilm.id]) || (tid && APP.crit["t" + tid]) || null;
      var curCrit = (_cachedCrit && _cachedCrit._v === CRIT_VER) ? _cachedCrit : null;
      var critDone = !!(curCrit && curCrit._checked);
      var critRtOnlyPending = false;
      var critRequested = false;
      var critAutoRetried = false;
      function loadCritOnce(iid, hintObj, forceRetry) {
        if (!forceRetry && (critDone || critRequested)) return;
        if (!tid && !iid) return;
        if (typeof APP.critByTmdb !== "function") { critDone = true; return; }
        if (forceRetry) {
          if (tid) delete APP.crit["t" + tid];
          if (libFilm && libFilm.id) delete APP.crit[libFilm.id];
          critDone = false;
          critRtOnlyPending = false;
          paint(curInfo);
        }
        critRequested = true;
        APP.critByTmdb(tid, iid || null, libFilm ? libFilm.id : null, hintObj || null, function (partial, rtPending) {
          if (seq !== mDetailSeq) return;
          if (partial) curCrit = partial;
          critRtOnlyPending = !!rtPending;
          critDone = !rtPending;
          paint(curInfo);
        }, !!forceRetry).then(function (c) {
          if (seq !== mDetailSeq) return;
          if (c) curCrit = c;
          critRtOnlyPending = false;
          critDone = true;
          var emptyRes = !(curCrit && (curCrit.imdb != null || curCrit.meta != null || curCrit.rt != null || curCrit.rtAudience != null));
          if (emptyRes && !critAutoRetried && curInfo && (curInfo.imdbId || curInfo.en)) {
            critAutoRetried = true;
            loadCritOnce(curInfo.imdbId || null, { en: curInfo.en || "", year: curInfo.year || "" }, true);
            return;
          }
          paint(curInfo);
        }).catch(function () {
          if (seq !== mDetailSeq) return;
          critRtOnlyPending = false;
          critDone = true;
          paint(curInfo);
        });
      }

      function ensureLibFilm() {
        if (libFilm) return Promise.resolve(libFilm);
        if (!tid) return Promise.reject(new Error("TMDB ID 없음"));
        return APP.addByTmdbId(tid).then(function (f) { libFilm = f; return f; });
      }

      function paint(info) {
        if (seq !== mDetailSeq) return;
        if (info) curInfo = info;
        else info = curInfo;

        var rec = libFilm ? APP.rec(libFilm.id) : { score: 0, status: "", comment: "", spoiler: false };
        var sc = rec.score || 0;
        var title = (info && info.ko) || (libFilm && libFilm.ko) || item.title || "";
        var en = (info && info.en) || (libFilm && libFilm.en) || "";
        var year = (info && info.year) || (libFilm && libFilm.year) || item.year || "";
        var rt = (info && info.runtime) || (libFilm && libFilm.runtime) || 0;
        var genres = (info && info.genres) || (libFilm && libFilm.genre) || "";
        var poster = (info && info.poster) || (libFilm && mPosterOf(libFilm)) || item.poster || "";
        var ov = (info && info.overview) || item.overview || "";
        var stills = (info && info.stills) || [];
        var trailer = (info && info.trailer) || "";
        var tmdbVote = (info && (info.tmdbVote || info.imdb)) || (libFilm && libFilm.imdb) || 0;
        var imdbIdNow = (curCrit && curCrit.imdbId) || (info && info.imdbId) || (libFilm && libFilm.imdbId) || (libFilm && APP.media[libFilm.id] && APP.media[libFilm.id].imdbId) || null;
        var ratingsParts = [];
        var predObj = !sc ? APP.predictScore({
          id: libFilm ? libFilm.id : null,
          tmdbId: tid,
          tmdbVote: tmdbVote,
          year: year,
          genres: genres,
          dir: (info && info.crew && info.crew[0] && info.crew[0][0] === "감독") ? info.crew[0][1] : (libFilm && libFilm.dir),
          crew: info && info.crew
        }) : null;
        if (predObj && predObj.score > 0) {
          if (predObj.personalized) {
            var pTitle = predObj.reasons && predObj.reasons.length ? (' title="' + mEsc(predObj.reasons.join(" · ")) + '"') : '';
            ratingsParts.push('<span class="md-rbadge pred"' + pTitle + '><b>★ ' + predObj.score.toFixed(1) + '</b>예상 별점</span>');
          } else {
            ratingsParts.push('<span class="md-rbadge avg"><b>★ ' + predObj.score.toFixed(1) + '</b>평균 별점</span>');
          }
        }
        if (curCrit && curCrit.imdb != null) {
          var imdbInner = '<b>' + curCrit.imdb.toFixed(1) + '</b>IMDb';
          ratingsParts.push(imdbIdNow
            ? '<a class="md-rbadge imdb" href="https://www.imdb.com/title/' + encodeURIComponent(imdbIdNow) + '/" target="_blank" rel="noopener">' + imdbInner + '</a>'
            : '<span class="md-rbadge imdb">' + imdbInner + '</span>');
        }
        if (curCrit && curCrit.meta != null) {
          var mcls = curCrit.meta >= 61 ? "meta-g" : (curCrit.meta >= 40 ? "meta-y" : "meta-r");
          ratingsParts.push('<span class="md-rbadge ' + mcls + '"><b>' + curCrit.meta + '</b>메타크리틱</span>');
        }
        if (curCrit && curCrit.rt != null) {
          var rcls = curCrit.rt >= 60 ? "rt-f" : "rt-r";
          var rtTip = curCrit.rtAudience != null ? (' title="평론가 ' + curCrit.rt + '% · 관객 ' + curCrit.rtAudience + '%"') : '';
          var rtIn = '<b>' + curCrit.rt + '%</b>' + (curCrit.rtCertified ? '로튼 신선인증' : '로튼토마토');
          ratingsParts.push(curCrit.rtUrl
            ? '<a class="md-rbadge ' + rcls + '" href="' + mEsc(curCrit.rtUrl) + '" target="_blank" rel="noopener"' + rtTip + '>' + rtIn + '</a>'
            : '<span class="md-rbadge ' + rcls + '"' + rtTip + '>' + rtIn + '</span>');
        } else if (curCrit && curCrit.rtAudience != null) {
          var acls = curCrit.rtAudience >= 60 ? "rt-f" : "rt-r";
          var aIn = '<b>' + curCrit.rtAudience + '%</b>로튼 관객';
          ratingsParts.push(curCrit.rtUrl
            ? '<a class="md-rbadge ' + acls + '" href="' + mEsc(curCrit.rtUrl) + '" target="_blank" rel="noopener">' + aIn + '</a>'
            : '<span class="md-rbadge ' + acls + '">' + aIn + '</span>');
        }

        var hasAnyCrit = !!(curCrit && (curCrit.imdb != null || curCrit.meta != null || curCrit.rt != null || curCrit.rtAudience != null));
        if (!critDone && tid) {
          ratingsParts.push('<span class="md-rload">' + (critRtOnlyPending && hasAnyCrit ? '추가 평론 확인 중…' : '평론 점수 불러오는 중…') + '</span>');
        } else if (critDone && tid && !hasAnyCrit) {
          ratingsParts.push('<button type="button" class="md-rretry" id="mdCritRetry">평론 점수 다시 불러오기</button>');
        }
        var ratingsHtml = ratingsParts.length ? '<div class="md-ratings">' + ratingsParts.join("") + '</div>' : '';

        var metaParts = [en && en !== title ? en : "", year ? year + "년" : "", rt ? rt + "분" : "", genres].filter(Boolean);
        var starsHtml = [1, 2, 3, 4, 5].map(function (n) {
          var fill = sc >= n ? 100 : (sc >= n - 0.5 ? 50 : 0);
          var gid = "mdsg" + seq + "_" + n;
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

        var statuses = [["wish", "보고싶어요"], ["watching", "보는 중"], ["done", "봤어요"]];
        var stHtml = statuses.map(function (pair) {
          return '<button type="button" class="md-stbtn" data-mdst="' + pair[0] + '" aria-pressed="' + (rec.status === pair[0]) + '">' + pair[1] + '</button>';
        }).join("");

        // 감독 · 출연 클릭 버튼 (누르면 필모그래피 열림)
        var dirRow = info && info.crew ? info.crew.filter(function (c) { return c[0] === "감독"; })[0] : null;
        var dirName = (dirRow && dirRow[1]) || (libFilm && libFilm.dir) || "";
        var dirPid = (dirRow && dirRow[2]) || 0;
        var castList = (info && info.cast) || [];

        var peopleHtml = "";
        if (dirName || castList.length) {
          peopleHtml = '<div class="md-card"><h3>감독 · 출연 <small style="font-weight:400;opacity:.65">(누르면 필모그래피)</small></h3>';
          if (dirName) {
            peopleHtml += '<div class="md-prow-lbl">감독</div><div class="md-pchips">' +
              '<button type="button" class="md-pchip" data-pid="' + dirPid + '" data-prole="dir" data-pname="' + mEsc(dirName) + '">' + mEsc(dirName) + '</button>' +
            '</div>';
          }
          if (castList.length) {
            peopleHtml += '<div class="md-prow-lbl">출연</div><div class="md-pchips">' +
              castList.map(function (c) {
                return '<button type="button" class="md-pchip" data-pid="' + (c[2] || 0) + '" data-prole="cast" data-pname="' + mEsc(c[0]) + '">' +
                  mEsc(c[0]) + (c[1] ? '<small>' + mEsc(c[1]) + '</small>' : '') +
                '</button>';
              }).join("") +
            '</div>';
          }
          peopleHtml += '</div>';
        }

        var mediaHtml = "";
        if (trailer || stills.length) {
          var visStills = stills.slice(0, 6);
          var extraCnt = stills.length - visStills.length;
          mediaHtml = '<div class="md-card"><div class="md-card-hd"><h3>예고편 · 스틸컷</h3>' +
            (stills.length ? '<span class="md-card-sub">' + stills.length + '장 · 눌러서 크게 보기</span>' : '') +
            '</div>' +
            (trailer ? '<a class="md-trailer-link" href="https://www.youtube.com/watch?v=' + encodeURIComponent(trailer) + '" target="_blank" rel="noopener">▶ 유튜브 예고편 보기</a>' : '') +
            (visStills.length ? '<div class="md-stills">' + visStills.map(function (u, sIdx) {
              var isLastMore = (extraCnt > 0 && sIdx === visStills.length - 1);
              return '<button type="button" class="md-still-btn" data-still-idx="' + sIdx + '" aria-label="스틸컷 ' + (sIdx + 1) + '번 크게 보기">' +
                '<img src="' + mEsc(u) + '" alt="' + mEsc(title) + ' 스틸컷 ' + (sIdx + 1) + '" loading="lazy">' +
                (isLastMore
                  ? '<span class="md-still-more">+' + extraCnt + '</span>'
                  : '<span class="md-still-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></span>') +
              '</button>';
            }).join("") + '</div>' : '') +
          '</div>';
        }

        // 추천 작품 섹션
        var recsHtml = "";
        if (tid) {
          if (curRecs === null) {
            recsHtml = '<div class="md-card"><h3>관련 작품</h3><p class="md-ov" style="color:#8e8e98;font-size:12.5px">관련 작품을 불러오는 중…</p></div>';
          } else if (curRecs.length) {
            recsHtml = '<div class="md-card"><h3>관련 작품</h3><div class="md-rec-wrap">' +
              '<button type="button" class="md-rec-nav prev is-edge" data-mdscroll="-1" aria-label="이전"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.25 6.25L8.5 12l5.75 5.75"/></svg></button>' +
              '<div class="md-rec-rail">' +
              curRecs.slice(0, 12).map(function (r, idx) {
                var rPr = APP.predictScore({ tmdbId: r.tmdbId, pub: r.pub, genres: r.genres, year: r.year });
                var rTxt = rPr.score > 0
                  ? (rPr.isMine ? ("★ " + rPr.score.toFixed(1)) : ((rPr.personalized ? "예상 ★ " : "평균 ★ ") + rPr.score.toFixed(1)))
                  : (r.pub ? ("평균 ★ " + Number(r.pub).toFixed(1)) : "");
                var sub = [r.year ? r.year + "년" : "", rTxt].filter(Boolean).join(" · ");
                return '<button type="button" class="md-rec-card" data-ridx="' + idx + '">' +
                  '<div class="md-rec-post">' + (r.poster ? '<img src="' + mEsc(r.poster) + '" alt="' + mEsc(r.ko) + '" loading="lazy">' : '') + '</div>' +
                  '<span class="md-rec-t">' + mEsc(r.ko) + '</span>' +
                  (sub ? '<span class="md-rec-s">' + mEsc(sub) + '</span>' : '') +
                '</button>';
              }).join("") +
              '</div>' +
              '<button type="button" class="md-rec-nav next" data-mdscroll="1" aria-label="다음"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9.75 6.25L15.5 12l-5.75 5.75"/></svg></button>' +
            '</div></div>';
          }
        }

        var inShelf = !!libFilm;
        var shelfBtnHtml = (tid || libFilm)
          ? '<div class="md-hero-acts">' +
              '<button type="button" class="md-shelf-btn" id="mdShelfBtn" aria-pressed="' + inShelf + '">' +
                (inShelf ? '✓ 진열장에 담김 (빼기)' : '+ 진열장에 담기') +
              '</button>' +
              (tid ? '<button type="button" class="md-list-btn" id="mdListBtn">+ 리스트에 담기</button>' : '') +
              (tid ? '<button type="button" class="md-talk-btn" id="mdTalkBtn"><span class="live-dot" aria-hidden="true"></span>실시간 톡</button>' : '') +
            '</div>'
          : '';

        // 지금 볼 수 있는 OTT (한국 기준 · TMDB/JustWatch)
        var ottHtml = "";
        if (tid) {
          var ott = info && info.ott ? info.ott : null;
          var ottAttr = (ott && ott.link)
            ? '<a class="md-card-sub" href="' + mEsc(ott.link) + '" target="_blank" rel="noopener">한국 기준 · JustWatch ↗</a>'
            : '<span class="md-card-sub">한국 기준</span>';
          if (!info) {
            ottHtml = '<div class="md-card"><div class="md-card-hd"><h3>지금 볼 수 있는 OTT</h3>' + ottAttr + '</div>' +
              '<p class="md-ott-empty">국내 OTT 정보를 불러오는 중…</p></div>';
          } else {
            var groups = [
              { lbl: "구독", list: (ott && ott.flatrate) || [] },
              { lbl: "무료", list: (ott && ott.free) || [] },
              { lbl: "대여", list: (ott && ott.rent) || [] },
              { lbl: "구매", list: (ott && ott.buy) || [] }
            ].filter(function (g) { return g.list.length > 0; });
            if (groups.length) {
              ottHtml = '<div class="md-card"><div class="md-card-hd"><h3>지금 볼 수 있는 OTT</h3>' + ottAttr + '</div>' +
                '<div class="md-ott-groups">' +
                  groups.map(function (g) {
                    return '<div class="md-ott-group">' +
                      '<span class="md-ott-lbl">' + g.lbl + '</span>' +
                      '<div class="md-ott-list">' +
                        g.list.map(function (p) {
                          var inner = (p.logo ? '<img src="' + mEsc(p.logo) + '" alt="" loading="lazy">' : '') +
                            '<span>' + mEsc(p.name) + '</span>';
                          return p.url
                            ? '<a class="md-ott-pill" href="' + mEsc(p.url) + '" target="_blank" rel="noopener">' + inner + '</a>'
                            : '<span class="md-ott-pill">' + inner + '</span>';
                        }).join("") +
                      '</div></div>';
                  }).join("") +
                '</div></div>';
            } else {
              ottHtml = '<div class="md-card"><div class="md-card-hd"><h3>지금 볼 수 있는 OTT</h3>' + ottAttr + '</div>' +
                '<p class="md-ott-empty">현재 국내 OTT 스트리밍·대여 정보가 없습니다.</p></div>';
            }
          }
        }

        // 다른 이용자 코멘트 (스포일러 가림 포함)
        var userCmtsHtml = "";
        if (tid) {
          var cCount = Array.isArray(curComments) ? curComments.length : 0;
          var cSub = curComments === null ? "불러오는 중…" : (cCount ? (cCount + "개") : "아직 없음");
          var cBody = "";
          if (curComments === null) {
            cBody = '<p class="md-ott-empty">다른 이용자 코멘트를 불러오는 중…</p>';
          } else if (!curComments.length) {
            cBody = '<p class="md-ott-empty">아직 등록된 코멘트가 없습니다. 첫 감상을 남겨 보세요.</p>';
          } else {
            cBody = '<div class="md-ucmt-list">' + curComments.map(function (c, idx) {
              var isSpoil = !!c.spoiler;
              var isOpen = !!revealedSpoilers[idx];
              var bodyEl = "";
              if (isSpoil && !isOpen) {
                bodyEl = '<div class="md-spoil-wrap">' +
                  '<p class="md-spoil-blur" aria-hidden="true">' + mEsc(c.text) + '</p>' +
                  '<button type="button" class="md-spoil-btn" data-spopen="' + idx + '">스포일러 포함 · 눌러서 보기</button>' +
                '</div>';
              } else {
                bodyEl = '<p class="md-ucmt-body">' + mEsc(c.text) + '</p>' +
                  (isSpoil ? '<button type="button" class="md-spoil-hide" data-sphide="' + idx + '">스포일러 다시 가리기</button>' : '');
              }
              return '<div class="md-ucmt' + (c.mine ? ' mine' : '') + '">' +
                '<div class="md-ucmt-hd">' +
                  (c.user_id && !c.mine ? '<button type="button" class="md-ucmt-who" data-uid="' + c.user_id + '" title="프로필 및 취향 궁합 보기">' + mEsc(c.who || "익명") + '</button>' : '<b>' + mEsc(c.who || "익명") + '</b>') +
                  (c.mine ? '<span class="md-ucmt-tag">내 코멘트</span>' : '') +
                  (isSpoil ? '<span class="md-ucmt-tag sp">스포일러</span>' : '') +
                  (c.score != null ? '<span class="md-ucmt-sc">★ ' + Number(c.score).toFixed(1) + '</span>' : '') +
                  (c.at ? '<span class="md-ucmt-at">' + mEsc(c.at) + '</span>' : '') +
                '</div>' +
                bodyEl +
              '</div>';
            }).join("") + '</div>';
          }
          userCmtsHtml = '<div class="md-card"><div class="md-card-hd"><h3>다른 이용자 코멘트</h3><span class="md-card-sub">' + cSub + '</span></div>' + cBody + '</div>';
        }

        var cmtVal = cmtDraft !== null ? cmtDraft : (rec.comment || "");
        var spVal = cmtSpoilerDraft !== null ? cmtSpoilerDraft : !!rec.spoiler;
        var needNickHint = !!(APP.me && APP.me.logged_in && !APP.me.nickname);

        var mdShell = ensureShell(dv, "md-shell");
        mdShell.innerHTML =
          '<div class="mover-hd">' +
            '<button type="button" class="mover-back" id="mDetailBack" aria-label="뒤로"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg></button>' +
            '<h2>' + mEsc(title) + '</h2>' +
          '</div>' +
          '<div class="md-body">' +
            '<div class="md-hero">' +
              '<div class="md-post">' + (poster ? '<img src="' + mEsc(poster) + '" alt="' + mEsc(title) + '">' : '') + '</div>' +
              '<div>' +
                '<h1 class="md-title">' + mEsc(title) + '</h1>' +
                (metaParts.length ? '<p class="md-meta">' + mEsc(metaParts.join(" · ")) + '</p>' : '') +
                '<div class="md-badges">' +
                  (item.badge ? '<span class="md-badge">' + mEsc(item.badge) + '</span>' : '') +
                  (inShelf ? '<span class="md-badge">내 진열장</span>' : '') +
                '</div>' +
                ratingsHtml +
                shelfBtnHtml +
              '</div>' +
            '</div>' +
            '<div class="md-card">' +
              '<h3>내 평가 · 관람 상태</h3>' +
              '<div class="md-stars-row">' +
                '<div class="md-stars" id="mdStars">' + starsHtml + '</div>' +
                '<span class="md-score-txt' + (sc ? '' : ' dim') + '" id="mdScoreTxt">' + (sc ? "★ " + sc.toFixed(1) : "평가 전") + '</span>' +
                (sc ? '<button type="button" class="md-clear-btn" id="mdClearScore">지우기</button>' : '') +
              '</div>' +
              '<div class="md-status-row">' + stHtml + '</div>' +
            '</div>' +
            ottHtml +
            (ov ? '<div class="md-card"><h3>줄거리</h3><p class="md-ov">' + mEsc(ov) + '</p></div>' : '') +
            peopleHtml +
            mediaHtml +
            recsHtml +
            '<div class="md-card">' +
              '<h3>내 코멘트</h3>' +
              '<textarea class="md-cmt" id="mdCmtIn" maxlength="4000" placeholder="이 작품에 대한 감상을 남겨 보세요…">' + mEsc(cmtVal) + '</textarea>' +
              '<div class="md-cmt-row">' +
                '<label class="md-spoil-chk"><input type="checkbox" id="mdCmtSpoiler"' + (spVal ? ' checked' : '') + '> 스포일러 포함</label>' +
                '<button type="button" class="md-save" id="mdCmtSave">코멘트 저장</button>' +
              '</div>' +
              (needNickHint ? '<p class="md-cmt-hint">닉네임을 설정하면 다른 이용자 코멘트 목록에도 함께 공개됩니다.</p>' : '') +
            '</div>' +
            userCmtsHtml +
          '</div>';

        var bCritRetry = document.getElementById("mdCritRetry");
        if (bCritRetry) bCritRetry.onclick = function () {
          var retryIid = (curInfo && curInfo.imdbId) || (libFilm && libFilm.imdbId) || null;
          var retryHint = { en: (curInfo && curInfo.en) || (libFilm && libFilm.en) || "", year: (curInfo && curInfo.year) || (libFilm && libFilm.year) || item.year || "" };
          loadCritOnce(retryIid, retryHint, true);
        };
        var bk = document.getElementById("mDetailBack");
        if (bk) bk.onclick = function () {
          if (item && item._backToPerson) {
            var bp = item._backToPerson;
            openPersonFilmo(bp.pid, bp.role, bp.name, bp.fromTmdbId, bp.prevItem);
            return;
          }
          dv.hidden = true;
          if (current === "mhome") renderMobileHome();
          if (mActiveSect) renderMobileSectionView();
        };

        var tb = document.getElementById("mdTalkBtn");
        if (tb && tid) tb.onclick = function () {
          var pPath = poster ? String(poster).replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "") : "";
          if (typeof window.__openTalkRoom === "function") {
            window.__openTalkRoom({ tmdbId: tid, title: title, poster_path: pPath, year: year });
          }
        };
        var lbBtn = document.getElementById("mdListBtn");
        if (lbBtn && tid) lbBtn.onclick = function () {
          var pPath = poster ? String(poster).replace(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "") : "";
          if (typeof window.__openAddToList === "function") {
            window.__openAddToList({ tmdb_id: tid, title: title, year: String(year || ""), poster_path: pPath });
          }
        };

        var sb = document.getElementById("mdShelfBtn");
        if (sb) sb.onclick = function () {
          if (!APP.requireLogin("진열장 관리")) return;
          sb.disabled = true;
          if (libFilm) {
            APP.removeFilm(libFilm.id);
            libFilm = null;
            paint(info);
          } else if (tid) {
            sb.textContent = "담는 중…";
            APP.addByTmdbId(tid).then(function (f) {
              libFilm = f;
              paint(info);
            }).catch(function () {
              sb.disabled = false;
              sb.textContent = "+ 진열장에 담기";
            });
          }
        };

        // 스틸컷 클릭 → 시네마 라이트박스 뷰어
        Array.prototype.forEach.call(dv.querySelectorAll(".md-still-btn"), function (b) {
          b.onclick = function () {
            var sIdx = parseInt(b.getAttribute("data-still-idx"), 10) || 0;
            if (typeof window.__openStillViewer === "function") {
              window.__openStillViewer(stills, sIdx, title);
            }
          };
        });

        // 감독 · 출연 클릭 → 필모그래피
        Array.prototype.forEach.call(dv.querySelectorAll(".md-pchip"), function (b) {
          b.onclick = function () {
            var pid = parseInt(b.getAttribute("data-pid"), 10) || 0;
            var prole = b.getAttribute("data-prole") || "cast";
            var pname = b.getAttribute("data-pname") || "";
            openPersonFilmo(pid, prole, pname, tid, item);
          };
        });

        // 추천 작품 클릭 → 해당 작품 상세
        Array.prototype.forEach.call(dv.querySelectorAll("[data-ridx]"), function (b) {
          b.onclick = function () {
            var r = curRecs && curRecs[parseInt(b.getAttribute("data-ridx"), 10)];
            if (r && r.tmdbId) {
              openMobileDetail({
                kind: "tmdb", id: null, tmdbId: r.tmdbId,
                title: r.ko, year: r.year ? String(r.year) : "", poster: r.poster || ""
              });
            }
          };
        });

        var starsBox = document.getElementById("mdStars");
        if (starsBox) (function bindMdStars(box, savedScore) {
          var scoreTxt = document.getElementById("mdScoreTxt");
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
              if (val > 0) {
                scoreTxt.textContent = "★ " + val.toFixed(1);
                scoreTxt.classList.remove("dim");
              } else {
                scoreTxt.textContent = "평가 전";
                scoreTxt.classList.add("dim");
              }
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
            var nextScore = (savedScore === picked) ? 0 : picked;
            delete box.dataset.hover;
            paintVal(nextScore, false);
            ensureLibFilm().then(function (f) {
              APP.setScore(f.id, nextScore);
              paint(info);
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
        })(starsBox, sc);

        var clr = document.getElementById("mdClearScore");
        if (clr) clr.onclick = function () {
          if (!libFilm) return;
          APP.setScore(libFilm.id, 0);
          paint(info);
        };

        Array.prototype.forEach.call(dv.querySelectorAll("[data-mdst]"), function (b) {
          b.onclick = function () {
            if (!APP.requireLogin("관람 상태 저장")) return;
            var st = b.getAttribute("data-mdst");
            ensureLibFilm().then(function (f) {
              var r = APP.rec(f.id);
              r.status = (r.status === st) ? "" : st;
              if (typeof APP.persist === "function") APP.persist(f.id);
              APP.notify();
              paint(info);
            }).catch(function () {});
          };
        });

        var cIn = document.getElementById("mdCmtIn");
        var cSp = document.getElementById("mdCmtSpoiler");
        if (cIn) cIn.addEventListener("input", function () { cmtDraft = cIn.value; });
        if (cSp) cSp.addEventListener("change", function () { cmtSpoilerDraft = !!cSp.checked; });

        Array.prototype.forEach.call(dv.querySelectorAll(".md-ucmt-who[data-uid]"), function (b) {
          b.onclick = function () {
            var targetUid = parseInt(b.getAttribute("data-uid"), 10);
            if (targetUid && typeof window.__openUserProfile === "function") window.__openUserProfile(targetUid);
          };
        });
        Array.prototype.forEach.call(dv.querySelectorAll("[data-spopen]"), function (b) {
          b.onclick = function () {
            revealedSpoilers[parseInt(b.getAttribute("data-spopen"), 10)] = true;
            paint(curInfo);
          };
        });
        Array.prototype.forEach.call(dv.querySelectorAll("[data-sphide]"), function (b) {
          b.onclick = function () {
            delete revealedSpoilers[parseInt(b.getAttribute("data-sphide"), 10)];
            paint(curInfo);
          };
        });

        var cSave = document.getElementById("mdCmtSave");
        if (cSave) cSave.onclick = function () {
          if (!APP.requireLogin("코멘트 저장")) return;
          var txt = (document.getElementById("mdCmtIn").value || "").trim();
          var spOn = !!(document.getElementById("mdCmtSpoiler") && document.getElementById("mdCmtSpoiler").checked);
          cSave.disabled = true;
          cSave.textContent = "저장 중…";
          ensureLibFilm().then(function (f) {
            var r = APP.rec(f.id);
            r.comment = txt;
            r.spoiler = spOn;
            r.at = new Date().toISOString().slice(0, 10);
            cmtDraft = null;
            cmtSpoilerDraft = null;
            if (typeof APP.persist === "function") APP.persist(f.id);
            APP.notify();
            var flushP = (typeof APP.flush === "function") ? APP.flush() : Promise.resolve();
            return flushP.then(function () {
              if (seq !== mDetailSeq) return;
              loadComments();
              var btnNow = document.getElementById("mdCmtSave");
              if (btnNow) {
                btnNow.disabled = false;
                btnNow.textContent = "저장됨";
                setTimeout(function () {
                  var b2 = document.getElementById("mdCmtSave");
                  if (b2) b2.textContent = "코멘트 저장";
                }, 1200);
              }
            });
          }).catch(function () {
            var btnNow = document.getElementById("mdCmtSave");
            if (btnNow) { btnNow.disabled = false; btnNow.textContent = "코멘트 저장"; }
          });
        };
      }

      paint(null);
      if (!wasOpen) triggerOverlayAnim(dv);
      var initIid = (libFilm && libFilm.imdbId) || (libFilm && APP.media[libFilm.id] && APP.media[libFilm.id].imdbId) || null;
      var initHint = {
        en: (libFilm && libFilm.en) || (item.rawTmdb && item.rawTmdb.original_title) || item.en || "",
        year: (libFilm && libFilm.year) || item.year || ""
      };
      if (initIid || tid) loadCritOnce(initIid, initHint);
      if (tid && typeof APP.preview === "function") {
        APP.preview(tid).then(function (detail) {
          if (detail) {
            if (_dedupedStillsCache[tid]) detail.stills = _dedupedStillsCache[tid];
            paint(detail);
            loadCritOnce(detail.imdbId || null, { en: detail.en || initHint.en, year: detail.year || initHint.year });
            var rawSt = detail.stillsRaw || detail.stills || [];
            if (rawSt.length > 1 && !_dedupedStillsCache[tid]) {
              dedupeDetailStills(rawSt, 12, tid).then(function (cleanSt) {
                if (seq !== mDetailSeq || !cleanSt || !cleanSt.length) return;
                if (cleanSt.length !== (detail.stills || []).length || cleanSt.some(function (u, idx) { return u !== detail.stills[idx]; })) {
                  detail.stills = cleanSt;
                  paint(detail);
                }
              });
            }
          } else {
            loadCritOnce(null, initHint);
          }
        }).catch(function () {
          loadCritOnce(null, initHint);
        });
      } else if (tid) {
        loadCritOnce(null, initHint);
      }
      function loadComments() {
        if (!tid || typeof APP.comments !== "function") {
          curComments = [];
          return;
        }
        APP.comments(tid).then(function (list) {
          if (seq !== mDetailSeq) return;
          curComments = Array.isArray(list) ? list : [];
          paint(curInfo);
        }).catch(function () {
          if (seq !== mDetailSeq) return;
          curComments = [];
          paint(curInfo);
        });
      }
      if (tid) loadComments();

      if (tid && typeof APP.similarTo === "function") {
        APP.similarTo([{ tmdbId: tid, ko: item.title || "" }]).then(function (list) {
          if (seq !== mDetailSeq) return;
          curRecs = Array.isArray(list) ? list : [];
          paint(curInfo);
        }).catch(function () {
          if (seq !== mDetailSeq) return;
          curRecs = [];
          paint(curInfo);
        });
      }
    }

    window.__openMovieDetail = function (idOrItem) {
      if (!idOrItem) return;
      if (typeof idOrItem === "object") { openMobileDetail(idOrItem); return; }
      var libFilm = (APP.library || []).filter(function (x) { return x.id === idOrItem; })[0];
      if (!libFilm) {
        var n = parseInt(idOrItem, 10);
        if (n) libFilm = APP.findByTmdb(n);
      }
      if (libFilm) {
        openMobileDetail({
          kind: "lib", id: libFilm.id, tmdbId: APP.tmdbIdOf(libFilm.id),
          title: libFilm.ko || libFilm.en || "", year: libFilm.year || "",
          poster: mPosterOf(libFilm)
        });
      } else {
        var tid = parseInt(idOrItem, 10) || 0;
        if (tid) openMobileDetail({ kind: "tmdb", id: null, tmdbId: tid, title: "불러오는 중…" });
      }
    };

    var mdetEl = document.getElementById("mdetail");
    if (mdetEl) mdetEl.addEventListener("click", function (e) {
      var msc = e.target.closest && e.target.closest("[data-mdscroll]");
      if (msc) {
        var wrap = msc.closest && msc.closest(".md-rec-wrap");
        var rail = wrap && wrap.querySelector(".md-rec-rail");
        if (rail) {
          var dir = parseInt(msc.getAttribute("data-mdscroll"), 10) || 1;
          rail.scrollBy({ left: dir * Math.max(260, Math.round(rail.clientWidth * 0.78)), behavior: "smooth" });
        }
        return;
      }
      if (e.target === mdetEl) { mdetEl.hidden = true; renderMobileHome(); }
    });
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
          import("/xray.js?v=367").then(function (mod) {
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
          import("/diorama25d.js?v=367").then(function (mod) {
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
      addArr(mNowPlayingCache);
      addArr(mTrendingCache);
      if (out.length < 12) addArr(mMostRatedCache);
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
      if ((!mNowPlayingCache || !mNowPlayingCache.length) && typeof APP.nowPlaying === "function") {
        APP.nowPlaying().then(function (arr) {
          if (arr && arr.length) {
            mNowPlayingCache = arr.filter(function (m) { return m && m.id && m.poster_path; });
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


    var moodModalEl = document.getElementById("moodModal");
    if (moodModalEl) moodModalEl.addEventListener("click", function (e) {
      if (e.target === moodModalEl) { moodModalEl.hidden = true; moodModalEl.classList.remove("anim-in"); }
    });

    window.addEventListener("keydown", function (e) {
      var stv = document.getElementById("stillViewer");
      if (stv && !stv.hidden) {
        if (e.key === "Escape") { e.preventDefault(); closeStillViewer(); return; }
        if (e.key === "ArrowLeft" && svState.urls.length > 1) { e.preventDefault(); svState.idx--; renderStillViewer(); return; }
        if (e.key === "ArrowRight" && svState.urls.length > 1) { e.preventDefault(); svState.idx++; renderStillViewer(); return; }
        return;
      }
      if (e.key === "Escape") {
        var openModals = ["listModal", "socialModal", "talkModal", "mdetail", "cinemaModal", "moodModal", "searchview", "msectview"].map(function (id) {
          var el = document.getElementById(id);
          if (!el || el.hidden) return null;
          var z = parseInt(el.style.zIndex || (window.getComputedStyle ? getComputedStyle(el).zIndex : "0"), 10) || 0;
          return { id: id, el: el, z: z };
        }).filter(Boolean).sort(function (a, b) { return b.z - a.z; });
        if (!openModals.length) return;
        var topM = openModals[0];
        if (topM.id === "talkModal") { closeTalkModal(); return; }
        if (topM.id === "mdetail") { topM.el.hidden = true; topM.el.classList.remove("anim-in"); renderMobileHome(); return; }
        if (topM.id === "msectview") { topM.el.hidden = true; topM.el.classList.remove("anim-in"); mActiveSect = null; return; }
        topM.el.hidden = true;
        topM.el.classList.remove("anim-in");
      }
    });

    var mhome = document.getElementById("mhome");
    if (mhome) mhome.addEventListener("pointerdown", function (e) {
      var card = e.target.closest && e.target.closest(".mcard");
      if (!card || typeof APP.critByTmdb !== "function") return;
      var r = card.getAttribute("data-mrow"), i = parseInt(card.getAttribute("data-midx"), 10);
      var it = mHomeRows[r] && mHomeRows[r][i];
      if (!it || !it.tmdbId) return;
      var hit = APP.crit && APP.crit["t" + it.tmdbId];
      if (hit && hit._v === CRIT_VER && hit._checked) return;
      var enHint = (it.rawTmdb && it.rawTmdb.original_title) || it.en || "";
      APP.critByTmdb(it.tmdbId, null, it.id || null, { en: enHint, year: it.year || "" });
    }, { passive: true });
    function syncRailNavEdges(rail) {
      if (!rail) return;
      var wrap = rail.parentElement;
      if (!wrap) return;
      var prev = wrap.querySelector(".mrail-nav.prev, .md-rec-nav.prev");
      var next = wrap.querySelector(".mrail-nav.next, .md-rec-nav.next");
      var maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
      if (prev) prev.classList.toggle("is-edge", rail.scrollLeft <= 4);
      if (next) next.classList.toggle("is-edge", maxScroll <= 4 || rail.scrollLeft >= maxScroll - 4);
    }
    document.addEventListener("scroll", function (ev) {
      var t = ev.target;
      if (t && t.classList && (t.classList.contains("mrail") || t.classList.contains("md-rec-rail"))) {
        if (t._edgeRaf) return;
        t._edgeRaf = requestAnimationFrame(function () { t._edgeRaf = 0; syncRailNavEdges(t); });
      }
    }, { capture: true, passive: true });
    document.addEventListener("pointerenter", function (ev) {
      var t = ev.target;
      if (t && t.classList && (t.classList.contains("mrail-wrap") || t.classList.contains("md-rec-wrap"))) {
        syncRailNavEdges(t.querySelector(".mrail, .md-rec-rail"));
      }
    }, true);
    if (mhome) mhome.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var hd = e.target && e.target.closest && e.target.closest(".msect-hd[data-msect]");
      if (!hd) return;
      e.preventDefault();
      openMobileSection(hd.getAttribute("data-msect"));
    });
    if (mhome) mhome.addEventListener("click", function (e) {
      var wxBtn = e.target.closest && e.target.closest("[data-wxcity]");
      if (wxBtn) {
        var cid = wxBtn.getAttribute("data-wxcity") || "seoul";
        try { localStorage.setItem("fa-wx-city", cid); localStorage.setItem("fa_wx_city_v1", cid); } catch (ex) {}
        window.__wxUserPicked = true;
        renderMobileHome(true);
        return;
      }
      var scBtn = e.target.closest && e.target.closest("[data-mscroll]");
      if (scBtn) {
        var wrap = scBtn.closest && scBtn.closest(".mrail-wrap");
        var rail = wrap && wrap.querySelector(".mrail");
        if (rail) {
          var dir = parseInt(scBtn.getAttribute("data-mscroll"), 10) || 1;
          rail.scrollBy({ left: dir * Math.max(460, Math.round(rail.clientWidth * 0.82)), behavior: "smooth" });
        }
        return;
      }
      var sectBtn = e.target.closest && e.target.closest("[data-msect]");
      if (sectBtn) {
        openMobileSection(sectBtn.getAttribute("data-msect"));
        return;
      }
      var card = e.target.closest && e.target.closest(".mcard");
      if (card) {
        var r = card.getAttribute("data-mrow"), i = parseInt(card.getAttribute("data-midx"), 10);
        var it = mHomeRows[r] && mHomeRows[r][i];
        if (it) openMobileDetail(it);
        return;
      }
      var go = e.target.closest && e.target.closest("[data-mgo]");
      if (go) { closeMobileOverlays(); show(go.getAttribute("data-mgo")); window.scrollTo(0, 0); return; }
      var moodSh = e.target.closest && e.target.closest("[data-mood-shuf]");
      if (moodSh) {
        window.__moodChipPage = ((window.__moodChipPage || 0) + 1) % 3;
        var hmc = document.getElementById("homeMoodChips");
        if (hmc && typeof window.__renderMoodChipsHtml === "function") hmc.innerHTML = window.__renderMoodChipsHtml("data-mood-ex");
        return;
      }
      var moodEx = e.target.closest && e.target.closest("[data-mood-ex]");
      if (moodEx) {
        var qMood = moodEx.getAttribute("data-mood-ex") || "";
        var hi = document.getElementById("homeMoodIn");
        if (hi) hi.value = qMood;
        if (qMood && typeof window.__openMoodModal === "function") window.__openMoodModal(qMood);
        return;
      }
      var act = e.target.closest && e.target.closest("[data-mact]");
      if (act && act.getAttribute("data-mact") === "openOnboard") {
        if (typeof window.__openOnboardModal === "function") window.__openOnboardModal();
        return;
      }
      if (act && act.getAttribute("data-mact") === "dismissWelcome") {
        try { localStorage.setItem("fa_onb_dismiss_v1", "1"); } catch (ex) {}
        var ws = document.getElementById("mhomeWelcomeSlot");
        if (ws) ws.innerHTML = "";
        return;
      }
      if (act && act.getAttribute("data-mact") === "openTalkHub") {
        if (typeof window.__openTalkHub === "function") window.__openTalkHub();
        return;
      }
      if (act && act.getAttribute("data-mact") === "openSocialHub") {
        if (typeof window.__openSocialHub === "function") window.__openSocialHub();
        return;
      }
      if (act && act.getAttribute("data-mact") === "openListHub") {
        if (typeof window.__openListHub === "function") window.__openListHub("public");
        return;
      }
      if (act && act.getAttribute("data-mact") === "shuffleHome") {
        mHomeShuffling = true;
        pickHomeRotation(true);
        renderMobileHome();
        setTimeout(function () { mHomeShuffling = false; var b = document.querySelector(".mhome-shuffle"); if (b) b.classList.remove("spinning"); }, 460);
        return;
      }
      if (act && act.getAttribute("data-mact") === "retryHome") {
        mHomeRetry = 0; mHomeLoading = false; renderMobileHome(); return;
      }
      if (act && act.getAttribute("data-mact") === "imp") {
        show("mypage");
        setTimeout(function () { var d = document.getElementById("imp"); if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth" }); } }, 80);
      }
    });

    // 영화 카드 호버 시 120ms 후 평론 점수 선예열 (클릭 즉시 표시!)
    var _hovCritTimer = null;
    if (mhome) mhome.addEventListener("mouseover", function (e) {
      var card = e.target && e.target.closest && e.target.closest(".mcard");
      if (!card || typeof APP.prefetchCrit !== "function") return;
      clearTimeout(_hovCritTimer);
      _hovCritTimer = setTimeout(function () {
        var r = card.getAttribute("data-mrow"), i = parseInt(card.getAttribute("data-midx"), 10);
        var it = mHomeRows[r] && mHomeRows[r][i];
        if (it && it.tmdbId) APP.prefetchCrit(it.tmdbId, it.en || "", it.year || "");
      }, 120);
    }, { passive: true });

    var wrap = document.getElementById("msheetWrap");
    if (wrap) wrap.addEventListener("click", function (e) {
      if (e.target === wrap) wrap.hidden = true;
    });

    var mActAcct = document.getElementById("mActAcct");
    if (mActAcct) mActAcct.addEventListener("click", function () {
      if (!APP.me) { location.href = "/login"; return; }
      askNick(APP.me.nickname || "");
    });
    var mActImp = document.getElementById("mActImp");
    if (mActImp) mActImp.addEventListener("click", function () {
      toggleDrawer("imp", "openImp");
    });
    var mActHook = document.getElementById("mActHook");
    if (mActHook) mActHook.addEventListener("click", function () {
      toggleDrawer("hook", "openHook");
    });
    var mActProfile = document.getElementById("mActProfile");
    if (mActProfile) mActProfile.addEventListener("click", function () {
      if (typeof window.__shareMyProfile === "function") window.__shareMyProfile(true);
    });
    var mActLists = document.getElementById("mActLists");
    if (mActLists) mActLists.addEventListener("click", function () {
      if (typeof window.__openListHub === "function") window.__openListHub("public");
    });
    var mActSocial = document.getElementById("mActSocial");
    if (mActSocial) mActSocial.addEventListener("click", function () {
      if (typeof window.__openSocialHub === "function") window.__openSocialHub();
    });
    var mActBoard = document.getElementById("mActBoard");
    if (mActBoard) mActBoard.addEventListener("click", function () { show("board"); window.scrollTo(0, 0); });


  })();


  /* ── 비로그인 콜라주 전용 격리 세션(sessionStorage) & 빠른 영화 추가 바 ── */
  var GUEST_COL_KEY = "fa_guest_collage_v1";
  var _guestColActive = false;

  function isGuestCollageMode() {
    return !(APP.me && APP.me.logged_in) && (current === "collage" || _guestColActive);
  }
  function saveGuestCollage() {
    if (!isGuestCollageMode()) return;
    try {
      sessionStorage.setItem(GUEST_COL_KEY, JSON.stringify({
        library: APP.library || [],
        media: APP.media || {},
        records: records || {}
      }));
    } catch (e) {}
  }
  function enterGuestCollage() {
    if (APP.me && APP.me.logged_in) { _guestColActive = false; return; }
    _guestColActive = true;
    try {
      var raw = JSON.parse(sessionStorage.getItem(GUEST_COL_KEY) || "null");
      if (raw && Array.isArray(raw.library)) {
        APP.library = raw.library;
        APP.media = raw.media || {};
        Object.keys(records).forEach(function (k) { delete records[k]; });
        var rr = raw.records || {};
        Object.keys(rr).forEach(function (k) { records[k] = rr[k]; });
        APP.library.forEach(function (f) { if (f && f.tmdbId) TMDBOF[f.id] = f.tmdbId; });
        return;
      }
    } catch (e) {}
    APP.library = [];
    APP.media = {};
    Object.keys(records).forEach(function (k) { delete records[k]; });
  }
  function leaveGuestCollage() {
    if (!_guestColActive) return;
    saveGuestCollage();
    _guestColActive = false;
    if (!(APP.me && APP.me.logged_in)) {
      APP.library = [];
      APP.media = {};
      Object.keys(records).forEach(function (k) { delete records[k]; });
    }
  }

  var GUEST_COLLAGE_BAR_INJECT =
    "<style id='faGuestColCss'>" +
    ".fa-gcol{margin:0 0 14px;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);display:flex;flex-direction:column;gap:8px}" +
    "html[data-mode='light'] .fa-gcol{border-color:rgba(0,0,0,.10);background:#f5f5f8}" +
    ".fa-gcol-row{display:flex;gap:7px;flex-wrap:wrap;align-items:center}" +
    ".fa-gcol-in{flex:1;min-width:170px;height:36px;padding:0 12px;border-radius:9px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.28);color:inherit;font:inherit;font-size:13px;outline:none}" +
    "html[data-mode='light'] .fa-gcol-in{border-color:rgba(0,0,0,.16);background:#fff;color:#141416}" +
    ".fa-gcol-btn{height:36px;padding:0 12px;border-radius:9px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:inherit;font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}" +
    ".fa-gcol-btn.pri{background:#f4f4f7;color:#111114;border-color:#f4f4f7}" +
    "html[data-mode='light'] .fa-gcol-btn{background:#fff;border-color:rgba(0,0,0,.14);color:#141416}" +
    "html[data-mode='light'] .fa-gcol-btn.pri{background:#141416;color:#fff;border-color:#141416}" +
    ".fa-gcol-hits{display:flex;gap:7px;overflow-x:auto;padding-bottom:2px}" +
    ".fa-gcol-hit{flex:none;display:inline-flex;align-items:center;gap:7px;padding:4px 10px 4px 4px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit;font:inherit;font-size:12px;cursor:pointer}" +
    "html[data-mode='light'] .fa-gcol-hit{background:#fff;border-color:rgba(0,0,0,.12)}" +
    ".fa-gcol-hit img{width:26px;height:39px;border-radius:4px;object-fit:cover;display:block}" +
    ".fa-gcol-st{font-size:11.5px;opacity:.7}" +
    "</style>" +
    "<script>(function(){" +
    "function mountGuestBar(){" +
    "  var P=window.parent&&window.parent.APP; if(!P||(P.me&&P.me.logged_in)) return;" +
    "  if(document.getElementById('faGuestColBar')) return;" +
    "  var host=document.querySelector('.wrap')||document.body;" +
    "  var bar=document.createElement('div'); bar.id='faGuestColBar'; bar.className='fa-gcol';" +
    "  bar.innerHTML=" +
    "    '<div class=\"fa-gcol-row\">'+" +
    "      '<input type=\"text\" class=\"fa-gcol-in\" id=\"faGcQ\" placeholder=\"콜라주에 넣을 영화 제목 검색 (예: 기생충, 화양연화, 인터스텔라)…\">'+" +
    "      '<button type=\"button\" class=\"fa-gcol-btn pri\" id=\"faGcSearch\">검색</button>'+" +
    "      '<button type=\"button\" class=\"fa-gcol-btn\" id=\"faGcPreset\">추천 9편 채우기</button>'+" +
    "      '<button type=\"button\" class=\"fa-gcol-btn\" id=\"faGcClear\">비우기</button>'+" +
    "    '</div>'+" +
    "    '<div class=\"fa-gcol-hits\" id=\"faGcHits\" hidden></div>'+" +
    "    '<div class=\"fa-gcol-st\" id=\"faGcSt\">영화를 검색해 담으면 바로 콜라주로 만들고 PNG 저장할 수 있습니다.</div>';" +
    "  var h1=host.querySelector('h1'); if(h1&&h1.nextSibling) host.insertBefore(bar,h1.nextSibling); else host.insertBefore(bar,host.firstChild);" +
    "  var qIn=document.getElementById('faGcQ'), hitsEl=document.getElementById('faGcHits'), stEl=document.getElementById('faGcSt');" +
    "  function updSt(m){if(stEl)stEl.textContent=m||('현재 '+((P.library||[]).length)+'편 담김');}" +
    "  function doSearch(){" +
    "    var q=(qIn.value||'').trim(); if(!q||typeof P.searchMovies!=='function') return;" +
    "    updSt('검색 중…'); hitsEl.hidden=false; hitsEl.innerHTML='';" +
    "    P.searchMovies(q).then(function(list){" +
    "      var arr=(list||[]).filter(function(x){return x&&x.id;}).slice(0,8);" +
    "      if(!arr.length){updSt('검색 결과가 없습니다.');hitsEl.hidden=true;return;}" +
    "      updSt('작품을 클릭하면 콜라주에 바로 추가됩니다.');" +
    "      hitsEl.innerHTML=arr.map(function(m){" +
    "        var pu=m.poster_path?('https://image.tmdb.org/t/p/w92'+m.poster_path):'';" +
    "        var yr=String(m.release_date||'').slice(0,4);" +
    "        return '<button type=\"button\" class=\"fa-gcol-hit\" data-gcid=\"'+m.id+'\">'+(pu?'<img src=\"'+pu+'\" alt=\"\">':'')+'<span>'+(m.title||m.original_title||'')+(yr?' ('+yr+')':'')+'</span></button>';" +
    "      }).join('');" +
    "      [].forEach.call(hitsEl.querySelectorAll('[data-gcid]'),function(b){" +
    "        b.onclick=function(){" +
    "          var tid=parseInt(b.getAttribute('data-gcid'),10); if(!tid) return;" +
    "          b.disabled=true; updSt('작품 담는 중…');" +
    "          P.addByTmdbId(tid).then(function(f){" +
    "            if(f&&typeof P.setScore==='function') P.setScore(f.id,4.5);" +
    "            updSt((f?f.ko:'작품')+' 추가 완료 · 현재 '+(P.library||[]).length+'편');" +
    "          }).catch(function(){b.disabled=false;updSt('추가하지 못했습니다.');});" +
    "        };" +
    "      });" +
    "    }).catch(function(){updSt('검색에 실패했습니다.');});" +
    "  }" +
    "  document.getElementById('faGcSearch').onclick=doSearch;" +
    "  qIn.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();doSearch();}});" +
    "  document.getElementById('faGcPreset').onclick=function(){" +
    "    var ids=[496243,843,157336,670,120467,313369,11104,705996,27205];" +
    "    var btn=this; btn.disabled=true; updSt('대표 명작 9편을 불러오는 중…');" +
    "    Promise.all(ids.map(function(id){return P.addByTmdbId(id).then(function(f){if(f)P.setScore(f.id,4.5);}).catch(function(){});})).then(function(){" +
    "      btn.disabled=false; updSt('9편 준비 완료 · 아래에서 칸 수·레이아웃을 골라 저장해 보세요.');" +
    "    });" +
    "  };" +
    "  document.getElementById('faGcClear').onclick=function(){ if(typeof P.clearLibrary==='function') P.clearLibrary(); updSt('콜라주 목록을 비웠습니다.'); };" +
    "}" +
    "if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',mountGuestBar); else mountGuestBar();" +
    "})();<\/script>";


  /* ── DNA 연금술 무한 자유 단어 · 전 세계 영화 2편 랜덤 연성 바 (프리셋 제거 · v346) ── */
  var ALCHEMY_PRESETS_INJECT =
    "<style id='faAlcInfCss'>" +
    ".fa-ai-box{margin:0 0 16px;padding:14px 15px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.035);display:flex;flex-direction:column;gap:9px}" +
    "html[data-mode='light'] .fa-ai-box{border-color:rgba(0,0,0,.10);background:#f6f6fa}" +
    ".fa-ai-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}" +
    ".fa-ai-hd b{font-size:13.5px;font-weight:800;letter-spacing:-.01em}" +
    ".fa-ai-hd small{font-size:11.5px;opacity:.68}" +
    ".fa-ai-row{display:flex;gap:7px;flex-wrap:wrap;align-items:center}" +
    ".fa-ai-in{flex:1;min-width:210px;height:38px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.28);color:inherit;font:inherit;font-size:13px;outline:none}" +
    "html[data-mode='light'] .fa-ai-in{border-color:rgba(0,0,0,.16);background:#fff;color:#141416}" +
    ".fa-ai-sel{height:38px;padding:0 10px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.28);color:inherit;font:inherit;font-size:12px;font-weight:700}" +
    "html[data-mode='light'] .fa-ai-sel{border-color:rgba(0,0,0,.16);background:#fff;color:#141416}" +
    ".fa-ai-btn{height:38px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:inherit;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap}" +
    ".fa-ai-btn.pri{background:#f4f4f7;color:#111114;border-color:#f4f4f7}" +
    "html[data-mode='light'] .fa-ai-btn{background:#fff;border-color:rgba(0,0,0,.14);color:#141416}" +
    "html[data-mode='light'] .fa-ai-btn.pri{background:#141416;color:#fff;border-color:#141416}" +
    ".fa-ai-res{margin-top:4px;padding:15px 17px;border-radius:12px;border:1px solid rgba(56,189,248,.32);background:rgba(12,14,22,.82);display:flex;flex-direction:column;gap:8px}" +
    "html[data-mode='light'] .fa-ai-res{background:#fff;border-color:rgba(2,132,199,.32)}" +
    ".fa-ai-res h3{margin:0;font-size:19px;font-weight:800;letter-spacing:-.02em}" +
    ".fa-ai-res .en{font-size:11px;letter-spacing:.08em;opacity:.62;text-transform:uppercase}" +
    ".fa-ai-res p{margin:0;font-size:13px;line-height:1.68}" +
    ".fa-ai-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}" +
    ".fa-ai-chip{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06)}" +
    "</style>" +
    "<script>(function(){" +
    "function mountAlcInf(){" +
    "  if(document.getElementById('faAlcInfBox')) return;" +
    "  var host=document.querySelector('.wrap')||document.body;" +
    "  var box=document.createElement('section'); box.id='faAlcInfBox'; box.className='fa-ai-box';" +
    "  var seed=1, lastSetting='', lastPayload=null;" +
    "  box.innerHTML=" +
    "    '<div class=\"fa-ai-hd\"><b>무한 자유 DNA 연성</b><small>프리셋 없이 어떤 단어나 문장을 넣든, 혹은 전 세계 영화 2편을 무작위로 섞어 매번 새 작품을 연성합니다</small></div>'+" +
    "    '<div class=\"fa-ai-row\">'+" +
    "      '<input type=\"text\" class=\"fa-ai-in\" id=\"faAiIn\" maxlength=\"160\" placeholder=\"어떤 단어든 자유롭게 (예: 고장 난 엘리베이터 + 귤 + 4:3 흑백, 사이버펑크 영도 해녀…)\">'+" +
    "      '<select class=\"fa-ai-sel\" id=\"faAiTone\" aria-label=\"장르 톤\">'+" +
    "        '<option value=\"thriller\">스릴러</option><option value=\"arthouse\">슬로우·예술</option><option value=\"noir\">흑백 누아르</option><option value=\"melo\">멜로</option><option value=\"sf\">SF</option><option value=\"horror\">심리 호러</option><option value=\"comedy\">블랙코미디</option>'+" +
    "      '</select>'+" +
    "      '<button type=\"button\" class=\"fa-ai-btn pri\" id=\"faAiGo\">자유 단어 연성</button>'+" +
    "      '<button type=\"button\" class=\"fa-ai-btn\" id=\"faAiRand\">전 세계 2편 랜덤 연성 🎲</button>'+" +
    "    '</div>'+" +
    "    '<div id=\"faAiOut\"></div>';" +
    "  var h1=host.querySelector('h1,header'); if(h1&&h1.nextSibling) host.insertBefore(box,h1.nextSibling); else host.insertBefore(box,host.firstChild);" +
    "  var inp=document.getElementById('faAiIn'), toneSel=document.getElementById('faAiTone'), out=document.getElementById('faAiOut');" +
    "  function apiBase(){ try{if(window.parent&&window.parent.location&&window.parent.location.origin!=='null') return window.parent.location.origin;}catch(e){} return ''; }" +
    "  function runFuse(payload, label){" +
    "    lastPayload=payload;" +
    "    out.innerHTML='<div class=\"fa-ai-res\"><p style=\"opacity:.75\">'+(label||'자유 DNA')+' 연성 중…</p></div>';" +
    "    payload.seed=seed++; payload.prev_setting=lastSetting;" +
    "    fetch(apiBase()+'/api/alchemy/fuse',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(payload)})" +
    "    .then(function(r){return r.ok?r.json():null;}).then(function(d){" +
    "      if(!d||!d.ok||!d.story){out.innerHTML='<div class=\"fa-ai-res\"><p>연성에 실패했습니다. 다시 시도해 주세요.</p></div>';return;}" +
    "      var s=d.story; lastSetting=s.setting||'';" +
    "      var acts=(Array.isArray(s.acts)&&s.acts.length)?s.acts:[s.act1,s.act2,s.act3].filter(Boolean);" +
    "      var tags=(Array.isArray(s.tags)?s.tags:[]).slice(0,5).map(function(t){return '<span class=\"fa-ai-chip\">#'+String(t)+'</span>';}).join('');" +
    "      out.innerHTML='<div class=\"fa-ai-res\">'+" +
    "        '<div class=\"en\">'+String(s.en_title||'ORIGINAL DNA')+(label?' · '+label:'')+'</div>'+" +
    "        '<h3>'+String(s.title||'무제')+'</h3>'+" +
    "        (s.logline?'<p style=\"font-weight:700\">'+String(s.logline)+'</p>':'')+" +
    "        acts.map(function(x,i){return '<p><b style=\"opacity:.7\">ACT '+(i+1)+'</b> '+String(x||'')+'</p>';}).join('')+" +
    "        (s.opening_scene?'<p style=\"opacity:.85;font-size:12.5px\">🎬 '+String(s.opening_scene)+'</p>':'')+" +
    "        (s.visual_note?'<p style=\"opacity:.78;font-size:12px\">🎥 '+String(s.visual_note)+'</p>':'')+" +
    "        (s.sound_note?'<p style=\"opacity:.78;font-size:12px\">🔊 '+String(s.sound_note)+'</p>':'')+" +
    "        (tags?'<div class=\"fa-ai-acts\">'+tags+'</div>':'')+" +
    "        '<div class=\"fa-ai-acts\"><button type=\"button\" class=\"fa-ai-btn pri\" id=\"faAiRe\" style=\"height:32px;font-size:12px\">완전히 다른 변주 다시 연성 ↻</button></div>'+" +
    "      '</div>';" +
    "      var rb=document.getElementById('faAiRe'); if(rb) rb.onclick=function(){ if(lastPayload) runFuse(Object.assign({},lastPayload), label); };" +
    "    }).catch(function(){out.innerHTML='<div class=\"fa-ai-res\"><p>네트워크 오류가 발생했습니다.</p></div>';});" +
    "  }" +
    "  document.getElementById('faAiGo').onclick=function(){" +
    "    var w=(inp.value||'').trim(); if(!w){inp.focus();return;}" +
    "    runFuse({tmdb_a:0,tmdb_b:0,tone:toneSel.value||'thriller',twist:w}, w);" +
    "  };" +
    "  inp.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();document.getElementById('faAiGo').click();}});" +
    "  document.getElementById('faAiRand').onclick=function(){" +
    "    var w=(inp.value||'').trim();" +
    "    out.innerHTML='<div class=\"fa-ai-res\"><p style=\"opacity:.75\">전 세계 영화에서 무작위 2편을 고르는 중…</p></div>';" +
    "    fetch(apiBase()+'/api/alchemy/random-pair',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null;}).then(function(d){" +
    "      if(!d||!d.ok||!d.pair||d.pair.length<2){out.innerHTML='<div class=\"fa-ai-res\"><p>무작위 조합을 가져오지 못했습니다.</p></div>';return;}" +
    "      var a=d.pair[0], b=d.pair[1];" +
    "      runFuse({tmdb_a:a.id,tmdb_b:b.id,ko_a:a.ko,en_a:a.en,year_a:a.year,ko_b:b.ko,en_b:b.en,year_b:b.year,tone:toneSel.value||'thriller',twist:w}, a.ko+' × '+b.ko);" +
    "    }).catch(function(){out.innerHTML='<div class=\"fa-ai-res\"><p>네트워크 오류가 발생했습니다.</p></div>';});" +
    "  };" +
    "}" +
    "if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',mountAlcInf); else mountAlcInf();" +
    "})();<\/script>";

  var AUTH_ONLY_TABS = {
    record: "기록",
    taste: "취향 분석",
    mypage: "마이페이지"
  };

  function renderAuthGate(k) {
    var ag = document.getElementById("authgate");
    if (!ag) return;
    var label = AUTH_ONLY_TABS[k] || "내 서재";
    if (APP.me === null) {
      ag.innerHTML =
        '<span class="ag-badge">로그인 확인 중</span>' +
        '<h3>잠시만 기다려 주세요…</h3>' +
        '<p>계정 로그인 상태를 확인하고 있습니다.</p>';
      return;
    }
    ag.innerHTML =
      '<span class="ag-badge">회원 전용 서재</span>' +
      '<h3>로그인 후 ' + label + '을 이용해 보세요</h3>' +
      '<p>기록 · 취향 분석 · 마이페이지는 내 계정에 안전하게 저장되며, 로그인한 상태에서만 이용할 수 있습니다. (3D 진열장은 로그인 없이도 체험할 수 있어요!)</p>' +
      '<button type="button" class="ag-btn" id="agLoginBtn">Google 계정으로 로그인</button>';
    var btn = document.getElementById("agLoginBtn");
    if (btn) btn.onclick = function () { location.href = "/login?next=" + encodeURIComponent(pathOf(k)); };
  }

  function clearPressedUi() {
    Array.prototype.forEach.call(document.querySelectorAll(".is-pressed"), function (el) {
      el.classList.remove("is-pressed");
    });
  }

  function show(k) {
    var prev = current;
    if (typeof window.__resetMobileOverlays === "function") window.__resetMobileOverlays();
    else {
      var _sv = document.getElementById("msectview"), _dv = document.getElementById("mdetail"), _cm = document.getElementById("cinemaModal");
      if (_sv) _sv.hidden = true;
      if (_dv) _dv.hidden = true;
      if (_cm) _cm.hidden = true;
    }
    clearPressedUi();
    if (k === "search") {
      if (typeof window.__openSearchModal === "function") window.__openSearchModal(true);
      return;
    }
    if (k === "home") k = "mhome";
    var isMHome = (k === "mhome");
    var finding = (k === "search");        /* 검색 결과는 iframe 이 아니라 본문에 있습니다 */
    var needLogin = !!(AUTH_ONLY_TABS[k] && !(APP.me && APP.me.logged_in));
    var want = (k === "biff") ? biffSub : k;
    var nextKey = isMHome ? "mhome" : (finding ? "search" : want);
    var tabChanged = (prev !== nextKey);

    if (prev === "search" && !finding) resetSearchTab();
    if (!finding && document.activeElement && document.activeElement !== document.body) {
      try { document.activeElement.blur(); } catch (e) {}
    }

    if (k === "collage" && !(APP.me && APP.me.logged_in)) enterGuestCollage();
    else if (prev === "collage" && k !== "collage") leaveGuestCollage();
    current = k;
    /* v355 초고속 LRU 탭 풀: 무거운 WebGL 탭(shelf/atlas/shop)만 떠날 때 해제하고,
       평가·기록·컬렉션·테이스팅·퀴즈·취침 전 영화 등 경량 탭은 최대 5개까지 메모리에 유지해 재진입 0ms! */
    var HEAVY_DISPOSE_TABS = { shelf: 1, atlas: 1, shop: 1 };
    if (!window.__faTabLru) window.__faTabLru = [];
    if (!isMHome && !finding && !needLogin && want && !HEAVY_DISPOSE_TABS[want]) {
      window.__faTabLru = window.__faTabLru.filter(function (x) { return x !== want; });
      window.__faTabLru.push(want);
      while (window.__faTabLru.length > 5) {
        var evict = window.__faTabLru.shift();
        if (evict !== want && made[evict]) {
          made[evict].remove();
          delete made[evict];
        }
      }
    }
    KEYS.forEach(function (n) {
      var f = made[n];
      if (!f) return;
      if (isMHome || finding || needLogin || n !== want) {
        if (f._prefetch || (!HEAVY_DISPOSE_TABS[n] && window.__faTabLru.indexOf(n) >= 0)) {
          f.hidden = true;
        } else {
          f.remove();
          delete made[n];
        }
      } else {
        f._prefetch = false;
        var wasHidden = !!f.hidden;
        f.hidden = false;
        if (wasHidden && f.contentWindow) {
          try { f.contentWindow.postMessage({ tag: "proto-shown", k: n }, "*"); } catch (err) {}
        }
      }
    });
    if (!isMHome && !finding && !needLogin && !made[want]) build(want);
    var mhomeEl = document.getElementById("mhome");
    if (mhomeEl) {
      mhomeEl.hidden = !isMHome;
      if (isMHome && tabChanged) {
        Array.prototype.forEach.call(mhomeEl.querySelectorAll(".mrail"), function (rl) {
          rl.scrollLeft = 0;
        });
      }
    }
    var agEl = document.getElementById("authgate");
    if (agEl) {
      agEl.hidden = !needLogin;
      if (needLogin) renderAuthGate(k);
    }
    frame.hidden = isMHome || finding || needLogin;
    if (finding && typeof window.__openSearchModal === "function") window.__openSearchModal(true);
    if (isMHome) renderMobileHome(true);
    if (k === "collection" || k === "tasting" || k === "quiz" || k === "bedtime") {
      try { if (typeof APP.prewarmQuizRandom === "function") APP.prewarmQuizRandom(); } catch (e) {}
      try { if (typeof APP.prewarmTastingBatch === "function") APP.prewarmTastingBatch(); } catch (e) {}
      try { if (typeof APP.prewarmBedtime === "function") APP.prewarmBedtime(); } catch (e) {}
    }
    if (finding) syncSearch();
    renderSubBar(k);
    closeDrawers();
    if (tabChanged) window.scrollTo(0, 0);

    /* 자유게시판·홈은 닫힌 영화 서랍을 숨기되, 사용자가 '가져오기'를 열면 즉시 표시합니다. */
    syncPanelsVisibility();

    var hdEl = document.querySelector(".head");
    if (hdEl) hdEl.hidden = isMHome;

    if (!muteHash) {
      try {
        if (USE_HISTORY_PATH) {
          var pwant = pathOf(isMHome ? "mhome" : k);
          var curUrl = (location.pathname || "/") + (location.hash || "");
          if (!routeInited && !isMHome) {
            history.replaceState({ tab: "mhome", seed: true }, "", "/");
            history.pushState({ tab: k }, "", pwant);
          } else if (curUrl !== pwant) {
            if (routeInited) history.pushState({ tab: isMHome ? "mhome" : k }, "", pwant);
            else history.replaceState({ tab: isMHome ? "mhome" : k }, "", pwant);
          } else if (!routeInited) {
            history.replaceState({ tab: isMHome ? "mhome" : k }, "", pwant);
          }
        } else {
          var hwant = "#" + (isMHome ? "home" : k);
          if (location.hash !== hwant) {
            if (routeInited && location.hash) history.pushState(null, "", hwant);
            else history.replaceState(null, "", hwant);
          }
        }
        routeInited = true;
      } catch (e) {}
    }
    try {
      var _secMeta = SEC[k];
      var _tLabel = isMHome ? "" : (k === "mypage" ? "마이페이지" : (k === "search" ? "검색" : (_secMeta && _secMeta.name ? _secMeta.name : "")));
      document.title = _tLabel ? (_tLabel + " · FILM ARCHIVE") : "FILM ARCHIVE";
    } catch (e) {}
    if (isMHome) curMenu = "home";
    else if (!finding && k !== "mypage") curMenu = menuOf(k);
    var openMyEl = document.getElementById("openMy");
    if (openMyEl) openMyEl.setAttribute("aria-current", k === "mypage" ? "true" : "false");
    renderMenu();
    renderSecnav(k);
    renderHead(k);
    renderMobileChrome(k);
    current = isMHome ? "mhome" : want;
    if (!isMHome && !finding) {
      setTimeout(fit, 60);
      setTimeout(fit, 400);
    }
  }

  var home = document.getElementById("goHome");
  if (home) home.addEventListener("click", function () {
    if (current === "mhome") {
      try { history.replaceState(null, "", USE_HISTORY_PATH ? "/" : "#home"); } catch (e) {}
      location.reload();
      return;
    }
    pickHomeRotation();
    show("mhome");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* 새로고침해도 보던 화면이 그대로 열립니다. (PC·모바일 첫 진입 모두 홈 피드) */
  show(hashOf() || "mhome");

  /* ══ 로그인 · 닉네임 ══ */
  function paintAcct() {
    var b = document.getElementById("acct");
    if (!b) return;
    b.hidden = false;
    if (!APP.me) {
      /* 좁은 화면에서는 "구글 계정으로 로그인" 이 잘리므로 짧게 씁니다. */
      b.textContent = window.innerWidth < 760 ? "로그인" : "구글 계정으로 로그인";
      b.className = "pill solid";
      b.onclick = function () { location.href = "/login"; };
      return;
    }
    b.textContent = APP.me.nickname || APP.me.name || "내 계정";
    b.className = "pill ring";
    b.onclick = function (e) { e.stopPropagation(); toggleAcct(); };

    var who = document.getElementById("acctwho");
    if (who) who.textContent = APP.me.email || "";
    try { renderMobileChrome(current); } catch (e) {}
  }

  /* 화면 폭이 바뀌면 버튼 글자를 다시 정합니다(가로↔세로 전환). */
  (function () {
    var t = null;
    window.addEventListener("resize", function () {
      clearTimeout(t);
      t = setTimeout(function () { try { paintAcct(); } catch (e) {} }, 150);
    }, { passive: true });
  })();

  /* 계정 메뉴 열고 닫기 */
  function toggleAcct(force) {
    var m = document.getElementById("acctmenu");
    var b = document.getElementById("acct");
    if (!m) return;
    var open = (force === undefined) ? m.hidden : force;
    m.hidden = !open;
    if (b) b.setAttribute("aria-expanded", open ? "true" : "false");
  }

  (function bindAcctMenu() {
    var pubProfBtn = document.getElementById("mPubProfile");
    if (pubProfBtn) pubProfBtn.onclick = function () {
      toggleAcct(false);
      if (typeof window.__shareMyProfile === "function") window.__shareMyProfile(true);
    };
    var listsMenuBtn = document.getElementById("mLists");
    if (listsMenuBtn) listsMenuBtn.onclick = function () {
      toggleAcct(false);
      if (typeof window.__openListHub === "function") window.__openListHub("public");
    };
    var socBtn = document.getElementById("mSocial");
    if (socBtn) socBtn.onclick = function () {
      toggleAcct(false);
      if (typeof window.__openSocialHub === "function") window.__openSocialHub();
    };
    var nick = document.getElementById("mNick");
    var out = document.getElementById("mOut");
    if (nick) nick.onclick = function () {
      toggleAcct(false);
      askNick((APP.me && APP.me.nickname) || "");
    };
    if (out) out.onclick = function () {
      toggleAcct(false);
      /* 서버가 세션을 지우고 첫 화면으로 보냅니다. */
      location.href = "/logout";
    };
    /* 화면 대부분이 iframe 입니다. iframe 안을 누르면 그 클릭이 바깥 문서로
       전달되지 않아, document 의 click 만으로는 메뉴가 닫히지 않습니다.
       iframe 이 초점을 가져가면 바깥 창은 blur 를 받으므로 그것으로 감지합니다. */
    window.addEventListener("blur", function () { toggleAcct(false); });

    /* 셸 영역(막대·머리말)을 눌렀을 때 */
    document.addEventListener("click", function (e) {
      var m = document.getElementById("acctmenu");
      if (!m || m.hidden) return;
      if (e.target.closest && e.target.closest(".acctwrap")) return;
      toggleAcct(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") toggleAcct(false);
    });
  })();

  /* 닉네임 창. 처음 로그인하면 저절로, 이름을 누르면 다시 열립니다. */
  function askNick(cur) {
    var wrap = document.getElementById("nickwrap");
    var input = document.getElementById("nickin");
    var msg = document.getElementById("nickmsg");
    if (!wrap) return;
    wrap.hidden = false;
    input.value = cur || "";
    msg.textContent = "";
    msg.className = "nickmsg";
    setTimeout(function () { input.focus(); }, 40);

    function send() {
      var v = (input.value || "").trim();
      /* 서버도 검사하지만, 여기서 먼저 걸러 헛걸음을 줄입니다. */
      if (!/^[가-힣a-zA-Z0-9_]{2,16}$/.test(v)) {
        msg.className = "nickmsg";
        msg.textContent = "한글·영문·숫자·밑줄 2~16자로 적어주세요";
        return;
      }
      msg.className = "nickmsg";
      msg.textContent = "확인하는 중…";
      fetch("/api/nickname", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: v })
      }).then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, d: d }; });
      }).then(function (res) {
        if (!res.ok) {
          msg.className = "nickmsg";
          msg.textContent = res.d.error || "정하지 못했습니다";
          return;
        }
        APP.me.nickname = res.d.nickname;
        msg.className = "nickmsg ok";
        msg.textContent = "정했습니다";
        paintAcct();
        setTimeout(function () { wrap.hidden = true; if (!cur) _maybeRunPostLoginOnboard(); }, 500);
      }).catch(function () {
        msg.className = "nickmsg";
        msg.textContent = "서버에 닿지 못했습니다";
      });
    }

    document.getElementById("nickok").onclick = send;
    input.onkeydown = function (e) { if (e.key === "Enter") send(); };

    /* 이미 닉네임이 있는 사람은 그냥 닫을 수 있게 합니다. */
    wrap.onclick = function (e) {
      if (e.target === wrap && cur) wrap.hidden = true;
    };
  }

  (function bindAuthModal() {
    var aw = document.getElementById("authwrap");
    var cancel = document.getElementById("authCancel");
    var go = document.getElementById("authGo");
    if (cancel && aw) cancel.onclick = function () { aw.hidden = true; };
    if (go) go.onclick = function () { location.href = "/login"; };
    if (aw) aw.onclick = function (e) { if (e.target === aw) aw.hidden = true; };
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && aw && !aw.hidden) aw.hidden = true;
    });
  })();


  /* ── 10초 취향 퀵 스타트 모달 & 신규 유저 온보딩 컨트롤러 ── */
  var ONBOARD_FILMS = [
    { tid: 496243, ko: "기생충", year: 2019 },
    { tid: 157336, ko: "인터스텔라", year: 2014 },
    { tid: 155,    ko: "다크 나이트", year: 2008 },
    { tid: 313369, ko: "라라랜드", year: 2016 },
    { tid: 705996, ko: "헤어질 결심", year: 2022 },
    { tid: 670,    ko: "올드보이", year: 2003 },
    { tid: 129,    ko: "센과 치히로의 행방불명", year: 2001 },
    { tid: 278,    ko: "쇼생크 탈출", year: 1994 },
    { tid: 27205,  ko: "인셉션", year: 2010 },
    { tid: 244786, ko: "위플래쉬", year: 2014 },
    { tid: 843,    ko: "화양연화", year: 2000 },
    { tid: 120467, ko: "그랜드 부다페스트 호텔", year: 2014 }
  ];
  var _onbPicks = {};  // tid -> score (1..5)
  var _onbBusy = false;

  function _markOnbDone() {
    try {
      if (APP.me && APP.me.id) localStorage.setItem("fa_onb_done_" + APP.me.id, "1");
    } catch (e) {}
  }

  window.__openQuickImport = function () {
    var modal = document.getElementById("onboardModal");
    if (modal) modal.hidden = true;
    if (!(APP.me && APP.me.logged_in)) {
      location.href = "/login?next=" + encodeURIComponent("/mypage");
      return;
    }
    show("mypage");
    setTimeout(function () {
      var d = document.getElementById("imp");
      if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth" }); }
    }, 90);
  };

  function _updateOnbHeader() {
    var txt = document.getElementById("onbProgTxt");
    var bar = document.getElementById("onbProgBar");
    var btn = document.getElementById("onbSubmit");
    var pickedTids = Object.keys(_onbPicks).filter(function (k) { return _onbPicks[k] > 0; });
    var cnt = pickedTids.length;
    var pct = Math.min(100, Math.round((cnt / 3) * 100));
    if (txt) txt.textContent = cnt >= 3 ? (cnt + "편 선택 완료 · 바로 시작할 수 있어요!") : (cnt + " / 3편 선택됨");
    if (bar) bar.style.width = pct + "%";
    var loggedIn = !!(APP.me && APP.me.logged_in);
    if (btn && !_onbBusy) {
      btn.disabled = cnt === 0;
      if (cnt === 0) btn.textContent = "1편 이상 별점을 눌러 주세요";
      else if (loggedIn) btn.textContent = cnt + "편 저장하고 3D 진열장 열기 →";
      else btn.textContent = "Google 로그인하고 " + cnt + "편 바로 저장 →";
    }
  }

  function _paintOnbCardStars(box, val, hoverMode) {
    if (!box) return;
    var sts = box.querySelectorAll(".onb-st");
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
    var card = box.closest && box.closest(".onb-card");
    if (card) {
      var tid = parseInt(box.getAttribute("data-otid"), 10);
      var saved = _onbPicks[tid] || 0;
      card.classList.toggle("rated", saved > 0);
      var badge = card.querySelector(".onb-sc");
      if (badge) {
        if (val > 0) {
          badge.textContent = "★ " + val.toFixed(1);
          badge.hidden = false;
        } else {
          badge.hidden = true;
        }
      }
    }
  }

  function _onbValFromClientX(box, clientX, fallback) {
    var sts = box.querySelectorAll(".onb-st");
    var left, w;
    if (sts.length >= 2) {
      var r0 = sts[0].getBoundingClientRect();
      var rLast = sts[sts.length - 1].getBoundingClientRect();
      left = r0.left;
      w = rLast.right - r0.left;
    } else {
      var r = box.getBoundingClientRect();
      left = r.left;
      w = r.width;
    }
    if (!w || w <= 0) return fallback || 0;
    var rel = (clientX - left) / w;
    if (rel <= 0.02) return 0;
    var raw = Math.ceil(Math.min(1, Math.max(0.05, rel)) * 10) / 2;
    return Math.max(0.5, Math.min(5, raw));
  }

  /* 온보딩 12편 포스터 초고속 해결: 이미 수신된 부트 번들·큐레이션 캐시에서 TMDB 직결 CDN URL 즉시 추출 (Render 프록시 12중 병목 제거!) */
  function _resolveOnbPosterPath(m) {
    if (!m || !m.tid) return "";
    // 1) 홈 큐레이션 스냅샷(mHomeCurStore: boot-bundle / localStorage) — 12편 전원 포함
    var directKey = m.ko + "|" + m.year;
    if (mHomeCurStore && mHomeCurStore[directKey] && mHomeCurStore[directKey].poster_path) {
      return mHomeCurStore[directKey].poster_path;
    }
    if (mHomeCurStore) {
      var keys = Object.keys(mHomeCurStore);
      for (var i = 0; i < keys.length; i++) {
        var row = mHomeCurStore[keys[i]];
        if (row && Number(row.id) === m.tid && row.poster_path) return row.poster_path;
      }
    }
    // 2) 홈 베이스 캐시 5종(most/trending/ko/top/now)
    var pools = [mMostRatedCache, mTrendingCache, mKoCache, mTopRatedCache, mNowPlayingCache];
    for (var pi = 0; pi < pools.length; pi++) {
      var list = pools[pi];
      if (!Array.isArray(list)) continue;
      for (var li = 0; li < list.length; li++) {
        var it = list[li];
        if (it && Number(it.id) === m.tid && it.poster_path) return it.poster_path;
      }
    }
    // 3) 기존 서재/미디어 캐시
    var lf = APP.findByTmdb ? APP.findByTmdb(m.tid) : null;
    if (lf) {
      var p = (APP.media && APP.media[lf.id] && APP.media[lf.id].poster) || lf.poster || "";
      if (p && p.indexOf("image.tmdb.org/t/p/") >= 0) {
        return p.replace(/^https?:\/\/image\.tmdb\.org\/t\/p\/w\d+/, "");
      }
    }
    return "";
  }

  function _resolveOnbPosterUrl(m) {
    var sz = (window.innerWidth <= 760) ? "w185" : "w342";
    var pp = _resolveOnbPosterPath(m);
    if (pp && pp.charAt(0) === "/") {
      return IMG + sz + pp;
    }
    return "/api/watch/poster/" + m.tid + "?lang=ko&sz=" + sz;
  }

  function _paintOnbModal(forceRebuild) {
    var grid = document.getElementById("onbGrid");
    if (!grid) return;
    _updateOnbHeader();

    if (forceRebuild || !grid.firstElementChild) {
      var anyProxy = false;
      grid.innerHTML = ONBOARD_FILMS.map(function (m) {
        var sc = _onbPicks[m.tid] || 0;
        var srcUrl = _resolveOnbPosterUrl(m);
        if (srcUrl.indexOf("/api/watch/poster/") === 0) anyProxy = true;
        var fbUrl = "/api/watch/poster/" + m.tid + "?lang=ko&sz=w342";
        var stars = [1, 2, 3, 4, 5].map(function (n) {
          var fill = sc >= n ? 100 : (sc >= n - 0.5 ? 50 : 0);
          var gid = "onbsg_" + m.tid + "_" + n;
          return '<button type="button" class="onb-st" data-v="' + n + '" aria-label="' + m.ko + ' ' + n + '점">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
              '<defs><linearGradient id="' + gid + '">' +
                '<stop offset="' + fill + '%" stop-color="var(--onb-st-fill)"/>' +
                '<stop offset="' + fill + '%" stop-color="var(--onb-st-empty)"/>' +
              '</linearGradient></defs>' +
              '<path fill="url(#' + gid + ')" d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4 6.2 20.4l1.1-6.4L2.6 9.4l6.5-.9z"/>' +
            '</svg>' +
            '<span class="half" data-v="' + (n - 0.5) + '"></span>' +
          '</button>';
        }).join("");
        return '<div class="onb-card' + (sc ? ' rated' : '') + '">' +
          '<div class="onb-post">' +
            '<img src="' + srcUrl + '" data-onb-tid="' + m.tid + '" alt="' + m.ko + '" loading="eager" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" ' +
              'onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + fbUrl + '\';}">' +
            '<span class="onb-sc"' + (sc ? '' : ' hidden') + '>' + (sc ? ('★ ' + sc.toFixed(1)) : '') + '</span>' +
          '</div>' +
          '<span class="onb-ti">' + m.ko + '</span>' +
          '<div class="onb-stars" data-otid="' + m.tid + '">' + stars + '</div>' +
        '</div>';
      }).join("");
      // 모달을 부트 번들 완료 직전에 열었더라도 스냅샷 도착 즉시 직결 CDN으로 자동 승격!
      if (anyProxy && mCurSnapProm && typeof mCurSnapProm.then === "function") {
        mCurSnapProm.then(function () {
          var imgs = grid.querySelectorAll("img[data-onb-tid]");
          Array.prototype.forEach.call(imgs, function (im) {
            if (im.complete && im.naturalWidth > 0) return;
            var tid = parseInt(im.getAttribute("data-onb-tid"), 10);
            var fm = ONBOARD_FILMS.filter(function (x) { return x.tid === tid; })[0];
            if (!fm) return;
            var fast = _resolveOnbPosterUrl(fm);
            if (fast && fast.indexOf("image.tmdb.org") >= 0 && im.src !== fast) im.src = fast;
          });
        });
      }
      return;
    }

    Array.prototype.forEach.call(grid.querySelectorAll(".onb-stars"), function (box) {
      var tid = parseInt(box.getAttribute("data-otid"), 10);
      delete box.dataset.hover;
      _paintOnbCardStars(box, _onbPicks[tid] || 0, false);
    });
  }

  function _saveOnbPicksToAccount(picksMap) {
    var entries = Object.keys(picksMap || {}).map(function (k) {
      return { tid: parseInt(k, 10), sc: Number(picksMap[k]) || 0 };
    }).filter(function (x) { return x.tid > 0 && x.sc > 0; });
    if (!entries.length) return Promise.resolve(0);
    var saved = 0;
    return Promise.all(entries.map(function (item) {
      return APP.addByTmdbId(item.tid).then(function (f) {
        if (f && f.id) {
          APP.setScore(f.id, item.sc);
          saved++;
        }
      }).catch(function () {});
    })).then(function () { return saved; });
  }

  window.__openOnboardModal = function () {
    var modal = document.getElementById("onboardModal");
    if (!modal) return;
    _onbBusy = false;
    var st = document.getElementById("onbStatus");
    if (st) st.textContent = "";
    _paintOnbModal(false);
    modal.hidden = false;
  };

  (function bindOnboardModal() {
    var modal = document.getElementById("onboardModal");
    if (!modal) return;
    var grid = document.getElementById("onbGrid");
    var closeBtn = document.getElementById("onbClose");
    var skipBtn = document.getElementById("onbSkip");
    var impBtn = document.getElementById("onbGoImport");
    var subBtn = document.getElementById("onbSubmit");
    var stEl = document.getElementById("onbStatus");

    function closeModal() {
      if (_onbBusy) return;
      modal.hidden = true;
      _markOnbDone();
    }
    if (closeBtn) closeBtn.onclick = closeModal;
    if (skipBtn) skipBtn.onclick = closeModal;
    if (impBtn) impBtn.onclick = function () { _markOnbDone(); window.__openQuickImport(); };
    modal.addEventListener("click", function (ev) { if (ev.target === modal) closeModal(); });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !modal.hidden) closeModal();
    });

    if (grid) {
      var activeTouchBox = null, touchVal = null, touchBlockUntil = 0;
      var activeDragBox = null, dragVal = null;

      function commitOnb(box, picked) {
        var tid = parseInt(box.getAttribute("data-otid"), 10);
        if (!tid) return;
        var prev = _onbPicks[tid] || 0;
        var next = (prev === picked) ? 0 : picked;
        _onbPicks[tid] = next;
        delete box.dataset.hover;
        _paintOnbCardStars(box, next, false);
        _updateOnbHeader();
      }

      grid.addEventListener("mousemove", function (e) {
        if (_onbBusy || Date.now() < touchBlockUntil) return;
        if (activeDragBox) {
          var dv = _onbValFromClientX(activeDragBox, e.clientX, 0);
          dragVal = dv;
          activeDragBox.dataset.hover = "1";
          _paintOnbCardStars(activeDragBox, dv, true);
          return;
        }
        var box = e.target.closest && e.target.closest(".onb-stars");
        var hit = e.target.closest && e.target.closest("[data-v]");
        if (!box || !hit) return;
        box.dataset.hover = "1";
        _paintOnbCardStars(box, parseFloat(hit.getAttribute("data-v")), true);
      });

      grid.addEventListener("mouseout", function (e) {
        if (activeDragBox) return;
        var box = e.target.closest && e.target.closest(".onb-stars");
        if (!box) return;
        if (e.relatedTarget && box.contains(e.relatedTarget)) return;
        var tid = parseInt(box.getAttribute("data-otid"), 10);
        delete box.dataset.hover;
        _paintOnbCardStars(box, _onbPicks[tid] || 0, false);
      });

      grid.addEventListener("mousedown", function (e) {
        if (_onbBusy || e.button !== 0 || Date.now() < touchBlockUntil) return;
        var box = e.target.closest && e.target.closest(".onb-stars");
        if (!box) return;
        e.preventDefault();
        activeDragBox = box;
        var hit = e.target.closest && e.target.closest("[data-v]");
        dragVal = hit ? parseFloat(hit.getAttribute("data-v")) : _onbValFromClientX(box, e.clientX, 0);
        box.dataset.hover = "1";
        _paintOnbCardStars(box, dragVal, true);
      });

      window.addEventListener("mouseup", function () {
        if (!activeDragBox) return;
        var box = activeDragBox, v = dragVal;
        activeDragBox = null; dragVal = null;
        if (v !== null) commitOnb(box, v);
      });

      grid.addEventListener("touchstart", function (e) {
        if (_onbBusy || !e.touches || !e.touches.length) return;
        var box = e.target.closest && e.target.closest(".onb-stars");
        if (!box) return;
        touchBlockUntil = Date.now() + 700;
        activeTouchBox = box;
        box.dataset.hover = "1";
        touchVal = _onbValFromClientX(box, e.touches[0].clientX, 0);
        _paintOnbCardStars(box, touchVal, true);
      }, { passive: true });

      grid.addEventListener("touchmove", function (e) {
        if (!activeTouchBox || !e.touches || !e.touches.length) return;
        e.preventDefault();
        touchBlockUntil = Date.now() + 700;
        activeTouchBox.dataset.hover = "1";
        touchVal = _onbValFromClientX(activeTouchBox, e.touches[0].clientX, 0);
        _paintOnbCardStars(activeTouchBox, touchVal, true);
      }, { passive: false });

      grid.addEventListener("touchend", function () {
        if (!activeTouchBox) return;
        touchBlockUntil = Date.now() + 700;
        var box = activeTouchBox, v = touchVal;
        activeTouchBox = null; touchVal = null;
        if (v !== null) commitOnb(box, v);
      });

      grid.addEventListener("touchcancel", function () {
        if (!activeTouchBox) return;
        var box = activeTouchBox;
        var tid = parseInt(box.getAttribute("data-otid"), 10);
        activeTouchBox = null; touchVal = null;
        delete box.dataset.hover;
        _paintOnbCardStars(box, _onbPicks[tid] || 0, false);
      });
    }

    if (subBtn) subBtn.onclick = function () {
      if (_onbBusy) return;
      var picked = {};
      var cnt = 0;
      Object.keys(_onbPicks).forEach(function (k) {
        if (_onbPicks[k] > 0) { picked[k] = _onbPicks[k]; cnt++; }
      });
      if (!cnt) return;

      if (!(APP.me && APP.me.logged_in)) {
        try { localStorage.setItem("fa_onb_pending_v1", JSON.stringify(picked)); } catch (e) {}
        location.href = "/login?next=" + encodeURIComponent("/shelf");
        return;
      }

      _onbBusy = true;
      subBtn.disabled = true;
      subBtn.textContent = "내 서재와 3D 진열장 구성 중…";
      if (stEl) stEl.textContent = cnt + "편의 영화 정보를 불러와 저장하고 있습니다…";
      _saveOnbPicksToAccount(picked).then(function (n) {
        _onbBusy = false;
        _onbPicks = {};
        _markOnbDone();
        try { localStorage.setItem("fa_onb_dismiss_v1", "1"); } catch (e) {}
        modal.hidden = true;
        try { renderMobileHome(true); } catch (e) {}
        show("shelf");
        window.scrollTo(0, 0);
      }).catch(function () {
        _onbBusy = false;
        _paintOnbModal();
        if (stEl) stEl.textContent = "저장 중 일시 오류가 발생했습니다. 다시 눌러 주세요.";
      });
    };
  })();

  function _maybeRunPostLoginOnboard() {
    if (!(APP.me && APP.me.logged_in)) return;
    // 1) 비로그인 상태에서 고른 퀵 스타트 별점이 있다면 로그인 직후 자동 저장!
    var pendingRaw = null;
    try { pendingRaw = localStorage.getItem("fa_onb_pending_v1"); } catch (e) {}
    if (pendingRaw) {
      try { localStorage.removeItem("fa_onb_pending_v1"); } catch (e) {}
      try {
        var parsed = JSON.parse(pendingRaw);
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length) {
          _markOnbDone();
          _saveOnbPicksToAccount(parsed).then(function () {
            try { localStorage.setItem("fa_onb_dismiss_v1", "1"); } catch (e) {}
            try { renderMobileHome(true); } catch (e) {}
            if (current === "shelf" && made.shelf) rebuild("shelf");
          });
          return;
        }
      } catch (e) {}
    }
    // 2) 기록 0편 신규 회원이면 최초 1회만 10초 퀵 스타트 모달 자동 표시!
    if ((APP.library || []).length > 0) return;
    var doneKey = "fa_onb_done_" + (APP.me.id || "0");
    var already = false;
    try { already = !!localStorage.getItem(doneKey); } catch (e) {}
    if (already) return;
    setTimeout(function () {
      if ((APP.library || []).length === 0 && typeof window.__openOnboardModal === "function") {
        window.__openOnboardModal();
      }
    }, 350);
  }

  /* 시작 즉시 로그인 상태를 확인하고, 로그인된 계정의 서재와 기록만 불러옵니다. */
  APP.boot().then(function () {
    paintAcct();
    if (APP.me) reloadAll();
    else {
      libRefresh();
      /* 비로그인 상태에서 서재 탭에 들어와 있으면 로그인 안내 화면으로 갱신합니다. */
      if (AUTH_ONLY_TABS[current]) show(current);
    }
    if (APP.me && AUTH_ONLY_TABS[current]) show(current);
    try {
      renderMobileHome();
      renderMobileChrome(current);
    } catch (e) {}
    if (APP.me && !APP.me.nickname) askNick("");
    else if (APP.me) _maybeRunPostLoginOnboard();
  }).catch(function () {
    try { paintAcct(); } catch (e) {}
  });

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && current === "mhome") {
      var missing = !(mMostRatedCache && mMostRatedCache.length) || !(mTrendingCache && mTrendingCache.length);
      if (missing && !mHomeLoading) { mHomeRetry = 0; renderMobileHome(); }
    }
  });

  function ensureShell(container, cls) {
    var sh = container.querySelector(":scope > ." + cls);
    if (!sh) {
      container.innerHTML = "";
      sh = document.createElement("div");
      sh.className = cls;
      container.appendChild(sh);
    }
    return sh;
  }

  function triggerOverlayAnim(el) {
    if (!el) return;
    if (el._animTimer) { clearTimeout(el._animTimer); el._animTimer = null; }
    if (el._animDone) { el.removeEventListener("animationend", el._animDone); el._animDone = null; }
    el.classList.remove("anim-in");
    void el.offsetWidth;
    el.classList.add("anim-in");
    var isMob = window.innerWidth <= 760;
    var finish = function () {
      if (el._animTimer) { clearTimeout(el._animTimer); el._animTimer = null; }
      if (el._animDone) { el.removeEventListener("animationend", el._animDone); el._animDone = null; }
      el.classList.remove("anim-in");
    };
    el._animDone = function (ev) {
      if (isMob) {
        if (ev.target === el) finish();
      } else {
        if (ev.target && ev.target.classList && (ev.target.classList.contains("md-shell") || ev.target.classList.contains("ms-shell"))) finish();
      }
    };
    el.addEventListener("animationend", el._animDone);
    el._animTimer = setTimeout(finish, 360);
  }

  (function bindApplePress() {
    var pressedEl = null, pid = null, sx = 0, sy = 0, st = 0, didClick = false;
    document.addEventListener("click", function () { didClick = true; }, true);
    document.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      var target = e.target && e.target.closest && e.target.closest("button, .mcard, .md-rec-card, .mpromo, [role='button']");
      if (!target || target.disabled || target.classList.contains("md-st")) return;
      if (pressedEl) pressedEl.classList.remove("is-pressed");
      pressedEl = target;
      pid = e.pointerId;
      sx = e.clientX; sy = e.clientY; st = Date.now(); didClick = false;
      target.classList.add("is-pressed");
    }, { passive: true });
    document.addEventListener("pointermove", function (e) {
      if (!pressedEl || e.pointerId !== pid) return;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) {
        pressedEl.classList.remove("is-pressed");
        pressedEl = null; pid = null;
      }
    }, { passive: true });
    document.addEventListener("pointerup", function (e) {
      if (!pressedEl || e.pointerId !== pid) return;
      var el = pressedEl;
      pressedEl = null; pid = null;
      el.classList.remove("is-pressed");
    }, { passive: true });
    function dropPress() {
      if (pressedEl) { pressedEl.classList.remove("is-pressed"); pressedEl = null; pid = null; }
      clearPressedUi();
    }
    document.addEventListener("pointercancel", dropPress, { passive: true });
    window.addEventListener("blur", dropPress, { passive: true });
    document.addEventListener("visibilitychange", dropPress, { passive: true });
  })();

  /* TMDB 키가 없거나 저장분으로 시작한 경우에도 한 번은 예약해 둡니다.
     schedulePrefetch 안에서 중복을 막습니다. */
  schedulePrefetch();
})();
