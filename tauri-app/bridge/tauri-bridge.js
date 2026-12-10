(function () {
  "use strict";
  function findTauri() {
    try { if (window.__TAURI__ && window.__TAURI__.core) return window.__TAURI__; } catch (e) {}
    try { if (window.parent && window.parent !== window && window.parent.__TAURI__ && window.parent.__TAURI__.core) return window.parent.__TAURI__; } catch (e) {}
    try { if (window.top && window.top !== window && window.top.__TAURI__ && window.top.__TAURI__.core) return window.top.__TAURI__; } catch (e) {}
    return null;
  }
  var TAURI = findTauri();
  if (!TAURI || !TAURI.core || typeof TAURI.core.invoke !== "function") return;
  if (window.__FA_TAURI_BRIDGED__) return;
  window.__FA_TAURI_BRIDGED__ = true;

  var API_ORIGIN = "https://filmicarchive-server.onrender.com";
  var invoke = TAURI.core.invoke;
  var listen = (TAURI.event && typeof TAURI.event.listen === "function") ? TAURI.event.listen : null;
  var TOKEN_LS = "fa_app_token_v1";
  var isTopWin = (window.self === window.top);

  function readToken() {
    try {
      if (window.top && window.top.__FA_APP_TOKEN__) return String(window.top.__FA_APP_TOKEN__);
    } catch (e) {}
    try { return localStorage.getItem(TOKEN_LS) || ""; } catch (e) {}
    return "";
  }
  function writeToken(tok) {
    var v = String(tok || "");
    try { if (window.top) window.top.__FA_APP_TOKEN__ = v; } catch (e) {}
    try {
      if (v) localStorage.setItem(TOKEN_LS, v);
      else localStorage.removeItem(TOKEN_LS);
    } catch (e) {}
  }

  // 최상위 창에서만 Rust SQLite 영구 토큰 복원
  if (isTopWin) {
    var initTok = readToken();
    if (initTok) writeToken(initTok);
    invoke("auth_get_token").then(function (tok) {
      if (tok && tok !== readToken()) {
        writeToken(tok);
        if (window.APP && typeof window.APP.boot === "function") {
          window.APP.boot().catch(function () {});
        }
      }
    }).catch(function () {});
  }

  function showNativeToast(msg) {
    var doc = document;
    try { if (!isTopWin && window.top && window.top.document) doc = window.top.document; } catch (e) {}
    var id = "__faNativeToast";
    var el = doc.getElementById(id);
    if (!el) {
      el = doc.createElement("div");
      el.id = id;
      el.style.cssText = "position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:99999;padding:10px 16px;border-radius:999px;background:rgba(16,16,22,.94);color:#f3f3f6;border:1px solid rgba(255,255,255,.18);font:700 12.5px/1.3 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.45);pointer-events:none;transition:opacity .2s";
      (doc.body || doc.documentElement).appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.opacity = "0"; }, 2200);
  }

  function isRemotePath(urlStr) {
    if (typeof urlStr !== "string") return false;
    return (
      urlStr.indexOf("/api/") === 0 ||
      urlStr === "/me" || urlStr.indexOf("/me?") === 0 ||
      urlStr === "/login" || urlStr.indexOf("/login?") === 0 ||
      urlStr === "/logout" ||
      urlStr.indexOf("/watch/") === 0 ||
      urlStr === "/shop3d" || urlStr.indexOf("/shop3d?") === 0 ||
      urlStr.indexOf("/u/") === 0 ||
      urlStr.indexOf("/list/") === 0
    );
  }

  function toRemoteUrl(urlStr) {
    if (typeof urlStr !== "string") return urlStr;
    if (urlStr.indexOf("http://") === 0 || urlStr.indexOf("https://") === 0) return urlStr;
    if (isRemotePath(urlStr)) return API_ORIGIN + urlStr;
    return urlStr;
  }

  function toHandoffUrl(pathStr) {
    var tok = readToken();
    if (tok && pathStr.indexOf("/") === 0) {
      return API_ORIGIN + "/app-handoff?token=" + encodeURIComponent(tok) + "&next=" + encodeURIComponent(pathStr);
    }
    return API_ORIGIN + pathStr;
  }

  // ── 1) 로컬 SQLite SWR 캐시 대상 경로 판별 ──
  function sqliteTtlFor(pathWithQuery) {
    if (pathWithQuery.indexOf("/api/home/boot-bundle") === 0) return 300;
    if (pathWithQuery.indexOf("/api/home/curated-snapshot") === 0) return 1800;
    if (pathWithQuery.indexOf("/api/critics/snapshot") === 0) return 1800;
    if (pathWithQuery.indexOf("/api/year-index/") === 0) return 86400 * 7;
    if (pathWithQuery.indexOf("/api/marquee") === 0) return 86400 * 7;
    if (pathWithQuery.indexOf("/api/coverage/gap-picks") === 0) return 86400 * 7;
    if (pathWithQuery.indexOf("/api/tmdb/movie/") === 0) return 86400 * 3;
    if (pathWithQuery.indexOf("/api/collection-posters") === 0) return 86400;
    if (pathWithQuery.indexOf("/me?with_records=1") === 0) return 120;
    return 0;
  }

  // ── 2) fetch() 패치 (최상위 창 + 모든 srcdoc iframe 탭 공통 적용!) ──
  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var rawUrl = (typeof input === "string") ? input : (input && input.url ? input.url : "");
    var method = String((init && init.method) || (typeof input !== "string" && input && input.method) || "GET").toUpperCase();

    // srcdoc iframe에서 <base href="http://tauri.localhost/"> 때문에 절대 URL로 바뀐 /api/ 요청도 감지!
    var localOrigin = "";
    try { localOrigin = window.top.location.origin; } catch (e) { localOrigin = location.origin; }
    var fullUrl = rawUrl;
    if (isRemotePath(rawUrl)) {
      fullUrl = API_ORIGIN + rawUrl;
    } else if (localOrigin && rawUrl.indexOf(localOrigin + "/") === 0) {
      var stripped = rawUrl.slice(localOrigin.length);
      if (isRemotePath(stripped)) fullUrl = API_ORIGIN + stripped;
    }

    if (fullUrl.indexOf(API_ORIGIN) !== 0) {
      return origFetch(input, init);
    }

    var authToken = readToken();
    var nextInit = Object.assign({}, init || {});
    var headers = new Headers(nextInit.headers || (typeof input !== "string" && input && input.headers) || {});
    headers.set("X-FA-App", "tauri2");
    if (authToken && !headers.has("Authorization")) {
      headers.set("Authorization", "Bearer " + authToken);
    }
    nextInit.headers = headers;
    nextInit.credentials = "omit";

    var relPath = fullUrl.slice(API_ORIGIN.length);
    var ttl = (method === "GET") ? sqliteTtlFor(relPath) : 0;
    var cacheKey = ttl > 0 ? ("http:" + (authToken ? "u:" : "g:") + relPath) : "";

    function doNetwork() {
      return origFetch(fullUrl, nextInit).then(function (resp) {
        if (cacheKey && resp && resp.ok) {
          var cc = (resp.headers.get("Cache-Control") || "").toLowerCase();
          if (cc.indexOf("no-store") < 0 || relPath.indexOf("/me?with_records=1") === 0) {
            resp.clone().text().then(function (txt) {
              if (txt && txt.length > 2 && txt.length < 1800000) {
                invoke("cache_set", { key: cacheKey, value: txt, ttlSec: ttl }).catch(function () {});
              }
            }).catch(function () {});
          }
        }
        return resp;
      });
    }

    if (!cacheKey) return doNetwork();

    return invoke("cache_get", { key: cacheKey }).then(function (hit) {
      if (hit && hit.value) {
        doNetwork().catch(function () {});
        return new Response(hit.value, {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8", "X-Cache": "SQLITE-LOCAL" }
        });
      }
      return doNetwork();
    }).catch(function () {
      return doNetwork();
    });
  };

  // XMLHttpRequest 호환 보강
  if (typeof window.XMLHttpRequest === "function") {
    var origXhrOpen = XMLHttpRequest.prototype.open;
    var origXhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      var u = toRemoteUrl(String(url || ""));
      this._faRemote = (u.indexOf(API_ORIGIN) === 0);
      var args = Array.prototype.slice.call(arguments);
      args[1] = u;
      return origXhrOpen.apply(this, args);
    };
    XMLHttpRequest.prototype.send = function () {
      if (this._faRemote) {
        try {
          this.setRequestHeader("X-FA-App", "tauri2");
          var tok = readToken();
          if (tok) this.setRequestHeader("Authorization", "Bearer " + tok);
        } catch (e) {}
      }
      return origXhrSend.apply(this, arguments);
    };
  }

  // EventSource(SSE 실시간 상영관/톡) URL 보정 + app_token 첨부
  if (typeof window.EventSource === "function") {
    var OrigES = window.EventSource;
    window.EventSource = function (url, cfg) {
      var u = toRemoteUrl(String(url || ""));
      var tok = readToken();
      if (tok && u.indexOf(API_ORIGIN) === 0 && u.indexOf("app_token=") < 0) {
        u += (u.indexOf("?") < 0 ? "?" : "&") + "app_token=" + encodeURIComponent(tok);
      }
      return new OrigES(u, cfg);
    };
    window.EventSource.prototype = OrigES.prototype;
  }

  // window.open("/watch/CODE") 등 상대경로 3D 상영관/프로필 이동 시 세션 승계 URL로 보정
  var origWinOpen = window.open;
  window.open = function (url, target, feats) {
    var u = String(url || "");
    if (u.indexOf("/watch/") === 0 || u === "/shop3d" || u.indexOf("/u/") === 0 || u.indexOf("/list/") === 0) {
      var dest = toHandoffUrl(u);
      try { window.top.location.href = dest; return window.top; } catch (e) {}
      return origWinOpen.call(window, dest, target, feats);
    }
    return origWinOpen.apply(window, arguments);
  };

  // /api/watch/poster/... 등 상대경로 이미지 src를 백엔드 절대 URL로 자동 보정
  function fixImgSrc(img) {
    if (!img || !img.getAttribute) return;
    var s = img.getAttribute("src") || "";
    if (s.indexOf("/api/") === 0) {
      img.setAttribute("src", API_ORIGIN + s);
    }
  }
  var imgObs = new MutationObserver(function (muts) {
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === "attributes" && m.target.tagName === "IMG") {
        fixImgSrc(m.target);
      } else if (m.addedNodes && m.addedNodes.length) {
        for (var j = 0; j < m.addedNodes.length; j++) {
          var nd = m.addedNodes[j];
          if (!nd || nd.nodeType !== 1) continue;
          if (nd.tagName === "IMG") fixImgSrc(nd);
          else if (nd.querySelectorAll) {
            var imgs = nd.querySelectorAll('img[src^="/api/"]');
            for (var k = 0; k < imgs.length; k++) fixImgSrc(imgs[k]);
          }
        }
      }
    }
  });
  imgObs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });

  // ── 3) Google OAuth 외부 브라우저 로그인 + 3D 상영관 링크 세션 승계 ──
  function startAppLogin() {
    var url = API_ORIGIN + "/login?app=1";
    invoke("open_external_url", { url: url }).catch(function () {
      origWinOpen.call(window, url, "_blank", "noopener");
    });
  }

  function handleLogout() {
    writeToken("");
    invoke("auth_clear_token").catch(function () {});
    invoke("cache_clear_auth").catch(function () {});
    showNativeToast("로그아웃되었습니다");
    setTimeout(function () { try { window.top.location.reload(); } catch (e) { location.reload(); } }, 250);
  }

  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href === "/login" || href.indexOf("/login?") === 0) {
      ev.preventDefault();
      startAppLogin();
    } else if (href === "/logout") {
      ev.preventDefault();
      handleLogout();
    } else if (href.indexOf("/watch/") === 0 || href === "/shop3d" || href.indexOf("/u/") === 0 || href.indexOf("/list/") === 0) {
      ev.preventDefault();
      try { window.top.location.href = toHandoffUrl(href); } catch (e) { location.href = toHandoffUrl(href); }
    }
  }, true);

  window.__FA_APP_LOGIN__ = startAppLogin;
  window.__FA_APP_LOGOUT__ = handleLogout;

  if (isTopWin && listen) {
    listen("fa-auth-token", function (ev) {
      var tok = ev && ev.payload ? String(ev.payload).trim() : "";
      if (!tok) return;
      writeToken(tok);
      invoke("cache_clear_auth").catch(function () {});
      showNativeToast("Google 계정이 연결되었습니다");
      setTimeout(function () { location.reload(); }, 300);
    }).catch(function () {});
  }

  // ── 4) 네이티브 파일 저장 (Zine PDF, Elo TOP 10 PNG, 콜라주, CSV 다운로드 대응) ──
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download") && this.href && (this.href.indexOf("data:") === 0 || this.href.indexOf("blob:") === 0)) {
      var fname = this.getAttribute("download") || ("film-archive-" + Date.now() + ".png");
      var href = this.href;
      function sendB64(b64) {
        invoke("save_export_file", { filename: fname, base64Data: b64 })
          .then(function (savedPath) { showNativeToast("저장 완료: " + (savedPath || fname)); })
          .catch(function () { showNativeToast("파일 저장에 실패했습니다"); });
      }
      if (href.indexOf("data:") === 0) {
        var comma = href.indexOf(",");
        if (comma > 0) sendB64(href.slice(comma + 1));
        return;
      }
      origFetch(href).then(function (r) { return r.blob(); }).then(function (blob) {
        var fr = new FileReader();
        fr.onload = function () {
          var s = String(fr.result || "");
          var c = s.indexOf(",");
          if (c > 0) sendB64(s.slice(c + 1));
        };
        fr.readAsDataURL(blob);
      }).catch(function () {});
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  // ── 5) Android 하드웨어 뒤로가기 버튼 가드 (모달 닫기 -> 홈 복귀 -> 2회 탭 종료) ──
  if (isTopWin) {
    var lastBackAt = 0;
    try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
    window.addEventListener("popstate", function () {
      var modalIds = ["cinemaModal", "mdetail", "msectview", "msearch", "authwrap", "nickwrap"];
      for (var i = 0; i < modalIds.length; i++) {
        var el = document.getElementById(modalIds[i]);
        if (el && !el.hidden && el.style.display !== "none") {
          el.hidden = true;
          try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
          return;
        }
      }
      var mhome = document.getElementById("mhome");
      if (mhome && mhome.hidden && window.APP && typeof window.APP.goTab === "function") {
        window.APP.goTab("mhome");
        try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
        return;
      }
      var now = Date.now();
      if (now - lastBackAt < 2000) {
        invoke("app_exit").catch(function () {});
        return;
      }
      lastBackAt = now;
      showNativeToast("뒤로 버튼을 한 번 더 누르면 앱이 종료됩니다");
      try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
    });
  }
})();
