(function () {
  "use strict";
  var TAURI = window.__TAURI__;
  if (!TAURI || !TAURI.core || typeof TAURI.core.invoke !== "function") return;
  if (window.__FA_TAURI_BRIDGED__) return;
  window.__FA_TAURI_BRIDGED__ = true;

  var API_ORIGIN = "https://filmicarchive-server.onrender.com";
  var invoke = TAURI.core.invoke;
  var listen = (TAURI.event && typeof TAURI.event.listen === "function") ? TAURI.event.listen : null;
  var TOKEN_LS = "fa_app_token_v1";
  var authToken = "";
  try { authToken = localStorage.getItem(TOKEN_LS) || ""; } catch (e) {}

  // Rust SQLite에서 영구 저장된 로그인 토큰 동기 복원
  invoke("auth_get_token").then(function (tok) {
    if (tok && tok !== authToken) {
      authToken = tok;
      try { localStorage.setItem(TOKEN_LS, tok); } catch (e) {}
      if (window.APP && typeof window.APP.boot === "function") {
        window.APP.boot().catch(function () {});
      }
    }
  }).catch(function () {});

  function showNativeToast(msg) {
    var id = "__faNativeToast";
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement("div");
      el.id = id;
      el.style.cssText = "position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:99999;padding:10px 16px;border-radius:999px;background:rgba(16,16,22,.94);color:#f3f3f6;border:1px solid rgba(255,255,255,.18);font:700 12.5px/1.3 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.45);pointer-events:none;transition:opacity .2s";
      (document.body || document.documentElement).appendChild(el);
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

  // ── 2) fetch() 패치: 원격 API 라우팅 + Bearer 토큰 주입 + Rust SQLite 초고속 SWR ──
  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var rawUrl = (typeof input === "string") ? input : (input && input.url ? input.url : "");
    var method = String((init && init.method) || (typeof input !== "string" && input && input.method) || "GET").toUpperCase();
    var isRelApi = isRemotePath(rawUrl);
    var fullUrl = isRelApi ? (API_ORIGIN + rawUrl) : rawUrl;
    var isBackend = fullUrl.indexOf(API_ORIGIN) === 0;

    if (!isBackend) {
      return origFetch(input, init);
    }

    var nextInit = Object.assign({}, init || {});
    var headers = new Headers(nextInit.headers || (typeof input !== "string" && input && input.headers) || {});
    headers.set("X-FA-App", "tauri2");
    if (authToken && !headers.has("Authorization")) {
      headers.set("Authorization", "Bearer " + authToken);
    }
    nextInit.headers = headers;
    nextInit.credentials = "omit"; // 크로스오리진 쿠키 차단 회피 (Bearer 토큰 사용)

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

    // SQLite 캐시 우선 조회 -> 히트 시 5ms 이내 즉시 응답 + 백그라운드 자동 갱신(SWR)
    return invoke("cache_get", { key: cacheKey }).then(function (hit) {
      if (hit && hit.value) {
        // 백그라운드에서 최신화(네트워크 실패 무시)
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

  // EventSource(SSE 실시간 상영관/톡) URL도 백엔드 오리진으로 보정
  if (typeof window.EventSource === "function") {
    var OrigES = window.EventSource;
    window.EventSource = function (url, cfg) {
      var u = toRemoteUrl(String(url || ""));
      if (authToken && u.indexOf(API_ORIGIN) === 0 && u.indexOf("token=") < 0) {
        u += (u.indexOf("?") < 0 ? "?" : "&") + "app_token=" + encodeURIComponent(authToken);
      }
      return new OrigES(u, cfg);
    };
    window.EventSource.prototype = OrigES.prototype;
  }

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

  // ── 3) Google OAuth 외부 브라우저 로그인 + Deep-Link (`filmicarchive://auth?token=...`) 수신 ──
  function startAppLogin() {
    var url = API_ORIGIN + "/login?app=1";
    invoke("open_external_url", { url: url }).catch(function () {
      window.open(url, "_blank", "noopener");
    });
  }

  function handleLogout() {
    authToken = "";
    try { localStorage.removeItem(TOKEN_LS); } catch (e) {}
    invoke("auth_clear_token").catch(function () {});
    invoke("cache_clear_auth").catch(function () {});
    showNativeToast("로그아웃되었습니다");
    setTimeout(function () { location.reload(); }, 250);
  }

  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest('a[href="/login"], a[href^="/login?"], a[href="/logout"]');
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href.indexOf("/login") === 0) {
      ev.preventDefault();
      startAppLogin();
    } else if (href === "/logout") {
      ev.preventDefault();
      handleLogout();
    }
  }, true);

  window.__FA_APP_LOGIN__ = startAppLogin;
  window.__FA_APP_LOGOUT__ = handleLogout;

  if (listen) {
    listen("fa-auth-token", function (ev) {
      var tok = ev && ev.payload ? String(ev.payload).trim() : "";
      if (!tok) return;
      authToken = tok;
      try { localStorage.setItem(TOKEN_LS, tok); } catch (e) {}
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
  var isTopWin = (window.self === window.top);
  if (isTopWin) {
    var lastBackAt = 0;
    try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
    window.addEventListener("popstate", function () {
      // 1) 열린 모달·오버레이가 있으면 우선 닫기
      var modalIds = ["cinemaModal", "mdetail", "msectview", "msearch", "authwrap", "nickwrap"];
      for (var i = 0; i < modalIds.length; i++) {
        var el = document.getElementById(modalIds[i]);
        if (el && !el.hidden && el.style.display !== "none") {
          el.hidden = true;
          try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
          return;
        }
      }
      // 2) 홈이 아닌 하위 탭이면 홈으로 복귀
      var mhome = document.getElementById("mhome");
      if (mhome && mhome.hidden && window.APP && typeof window.APP.goTab === "function") {
        window.APP.goTab("mhome");
        try { history.pushState({ faGuard: 1 }, "", location.href); } catch (e) {}
        return;
      }
      // 3) 홈에서 2초 이내 두 번 누르면 종료 허용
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
