// tab_injects.js — Lazy-loaded Tab Overlay Injectors (alchemy / guest collage · v368)
(function () {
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


  window.__FA_TAB_INJECTS__ = {
    guestCollage: typeof GUEST_COLLAGE_BAR_INJECT === 'string' ? GUEST_COLLAGE_BAR_INJECT : '',
    alchemy: typeof ALCHEMY_PRESETS_INJECT === 'string' ? ALCHEMY_PRESETS_INJECT : ''
  };
})();
