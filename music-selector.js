/* PARATA AIR: checkbox-selected music playlist with native media streaming. */
(function () {
  'use strict';
  function mount() {
    if (document.getElementById('music-select')) return;
    var audio = document.getElementById('boarding-music');
    var controls = document.getElementById('music-controls');
    var toggle = document.getElementById('music-toggle');
    var label = document.getElementById('music-label');
    var titleButton = document.getElementById('music-open-list');
    var titles = document.querySelectorAll('.music-title-track > span');
    var menu = document.getElementById('music-menu');
    var status = document.getElementById('music-status');
    var list = document.getElementById('music-list');
    if (!audio || !controls || !toggle || !menu || !list) return;
    audio.loop = false;
    var tracks = [], current = null, wanted = false, pending = false, generation = 0;
    var selected = null, failures = 0, skipTimer = null, scan = null, refreshTimer = null;
    var lastRefreshAt = 0;
    var storageKey = 'parata-selected-music-v1';
    var site = 'https://hwangjoonyoun-create.github.io/parata-air-notices/';
    try {
      var saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved)) selected = saved.filter(function (x) { return typeof x === 'string'; });
    } catch (_) {}
    var style = document.createElement('style');
    style.textContent = '#music-controls #music-select{position:static;display:inline-flex;align-items:center;gap:.4em;margin:0 0 0 .3em;padding:6px 0;border:0;background:transparent;color:inherit;font:inherit;opacity:1;cursor:pointer;white-space:nowrap}#music-select svg{width:1em;height:1em}#music-menu .music-selection-heading{margin:0 0 10px;font:700 15px/1.4 "Malgun Gothic",sans-serif;color:#e8f6ff}#music-list .music-check-row{display:flex;align-items:center;gap:10px;margin:7px 0;padding:10px;border:1px solid #617b9a;border-radius:5px;background:#17375c;cursor:pointer;color:#d9e9f9}#music-list .music-check-row.is-current{border-color:#a8dbff;color:#fff0b8;background:#23466b}#music-list .music-check-row input{position:static;flex:0 0 20px;width:20px;height:20px;margin:0;opacity:1;accent-color:#a8dbff;cursor:pointer}#music-list .music-check-row span{overflow-wrap:anywhere;min-width:0}';
    document.head.appendChild(style);
    var selectButton = document.createElement('button');
    selectButton.id = 'music-select'; selectButton.type = 'button';
    selectButton.setAttribute('aria-controls','music-menu');
    selectButton.setAttribute('aria-label','반복 재생할 음악 선택');
    selectButton.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 5H18M6 10H18M6 15H18"/></g><g fill="currentColor"><circle cx="2" cy="5" r="1"/><circle cx="2" cy="10" r="1"/><circle cx="2" cy="15" r="1"/></g></svg><span>곡 선택</span>';
    controls.appendChild(selectButton);
    var heading = document.createElement('h2'); heading.className = 'music-selection-heading'; heading.textContent = '반복 재생할 음악 선택';
    menu.insertBefore(heading,menu.firstChild);
    // These actions are no longer part of the player menu.
    var refresh = document.getElementById('music-refresh'); if (refresh) refresh.remove();
    var links = menu.querySelectorAll('.music-link'); for (var k=0;k<links.length;k++) links[k].remove();
    var startSelected = document.createElement('button'); startSelected.type = 'button'; startSelected.id = 'music-start-selected'; startSelected.textContent = '선택 곡 재생';
    var close = document.getElementById('music-close'); menu.insertBefore(startSelected,close);
    function chosen(track) { return selected === null || selected.indexOf(track.path) >= 0; }
    function activeTracks() { return tracks.filter(chosen); }
    function message(s) { status.textContent = s; }
    function show(show) {
      menu.hidden = !show;
      selectButton.setAttribute('aria-expanded',String(show));
      titleButton.setAttribute('aria-expanded',String(show));
      if (show && Date.now() - lastRefreshAt > 15000) refreshList();
    }
    function update() {
      var playing = wanted && !audio.paused;
      label.textContent = playing ? 'Playing' : 'Pause';
      toggle.setAttribute('aria-pressed',String(playing));
      toggle.setAttribute('aria-label',playing ? '음악 일시정지' : '선택한 음악 반복 재생');
      var icon = toggle.querySelector('.music-play-icon path');
      if (icon) icon.setAttribute('d',playing ? 'M1 1 L9 7 L1 13 Z' : 'M1 1H4V13H1Z M6 1H9V13H6Z');
    }
    function selectionMessage() {
      var count = activeTracks().length;
      message(count ? tracks.length + '곡 중 ' + count + '곡 선택 · 체크한 곡만 반복 재생합니다.' : '반복 재생할 곡을 한 곡 이상 체크해 주세요.');
      startSelected.disabled = count === 0;
    }
    function clearSkip() { if (skipTimer !== null) { clearTimeout(skipTimer); skipTimer = null; } }
    function pause() { wanted=false; generation++; pending=false; clearSkip(); audio.pause(); update(); }
    function next() {
      var available = activeTracks();
      if (!available.length) { pause(); selectionMessage(); return; }
      var at = current ? tracks.findIndex(function (t) { return t.path === current.path; }) : -1;
      for (var i=1;i<=tracks.length;i++) {
        var candidate = tracks[(at+i) % tracks.length];
        if (chosen(candidate)) { load(candidate); return; }
      }
    }
    function fail() {
      if (!wanted || skipTimer !== null) return;
      failures++;
      if (failures >= activeTracks().length) {
        pause(); message('선택한 곡을 재생할 수 없습니다. 인터넷 연결과 음원 파일을 확인해 주세요.'); show(true); return;
      }
      skipTimer=setTimeout(function () { skipTimer=null; if (wanted) next(); },500);
    }
    function play() {
      if (!wanted || pending || !current || !audio.paused) return;
      var token=generation; pending=true;
      var request;
      try { request=audio.play(); } catch (_) { pending=false; fail(); return; }
      Promise.resolve(request).then(function () {
        if (token!==generation) return; pending=false; update();
      },function (error) {
        if (token!==generation) return; pending=false;
        if (error.name==='AbortError') return;
        if (error.name==='NotAllowedError') { pause(); message('상단 재생 버튼을 한 번 더 눌러 주세요.'); show(true); }
        else fail();
      });
    }
    function load(track) {
      generation++; pending=false; clearSkip(); audio.pause(); current=track;
      audio.src=track.url; audio.load();
      for (var i=0;i<titles.length;i++) titles[i].textContent=track.name;
      titleButton.title=track.name;
      titleButton.setAttribute('aria-label',track.name+' · 음악 선택');
      draw(); update(); if (wanted) play();
    }
    function draw() {
      list.textContent='';
      tracks.forEach(function (track) {
        var row=document.createElement('label');
        row.className='music-check-row'+(current && current.path===track.path ? ' is-current' : '');
        var input=document.createElement('input'); input.type='checkbox'; input.checked=chosen(track);
        input.setAttribute('aria-label',track.name+' 반복 재생');
        var name=document.createElement('span'); name.textContent=track.name;
        row.appendChild(input); row.appendChild(name); list.appendChild(row);
        input.addEventListener('change',function () {
          if (selected===null) selected=tracks.map(function (t) { return t.path; });
          selected=selected.filter(function (path) { return path!==track.path; });
          if (input.checked) selected.push(track.path);
          try { localStorage.setItem(storageKey,JSON.stringify(selected)); } catch (_) {}
          selectionMessage();
          if (current && !chosen(current)) {
            if (wanted && activeTracks().length) { failures=0; next(); }
            else { pause(); current=null; audio.removeAttribute('src'); audio.load(); for(var j=0;j<titles.length;j++)titles[j].textContent='음악 선택'; draw(); }
          }
        });
      });
      selectionMessage();
    }
    function begin() {
      if (!activeTracks().length) { show(true); selectionMessage(); return; }
      wanted=true; failures=0; show(false);
      if (!current || !chosen(current) || !tracks.some(function(t){return t.path===current.path;})) load(activeTracks()[0]);
      else if (audio.error) load(current); else play();
    }
    function apply(entries) {
      if (!Array.isArray(entries)) throw Error('Invalid playlist');
      tracks=entries.filter(function (e) { return e.type==='file' && typeof e.name==='string' && e.path==='music/'+e.name && /\.(mp3|m4a|aac|ogg|wav|flac|opus)$/i.test(e.name); }).map(function(e){return {name:e.name,path:e.path,url:site+e.path.split('/').map(encodeURIComponent).join('/')+(e.revision?'?v='+encodeURIComponent(e.revision):'')};}).sort(function(a,b){return a.name.localeCompare(b.name,'ko',{numeric:true});});
      if (current && !tracks.some(function(t){return t.path===current.path;})) { if (wanted) next(); else current=null; }
      draw();
    }
    function refreshList() {
      if (scan) return scan;
      var timer, controller=typeof AbortController==='function'?new AbortController():null;
      var options={cache:'no-store'};if(controller)options.signal=controller.signal;
      var timeout=new Promise(function(_,reject){timer=setTimeout(function(){if(controller)controller.abort();reject(Error('Timeout'));},15000);});
      scan=Promise.race([fetch(site+'music/playlist.json?v='+Date.now(),options),timeout]).then(function(r){if(!r.ok)throw Error('Playlist');return r.json();}).then(function(entries){apply(entries);lastRefreshAt=Date.now();}).catch(function(){
        if (!tracks.length) message('음악 목록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
      }).then(function(){clearTimeout(timer);scan=null;});
      return scan;
    }
    toggle.addEventListener('click',function(){if(wanted)pause();else begin();});
    selectButton.addEventListener('click',function(){show(menu.hidden);});
    titleButton.addEventListener('click',function(){show(menu.hidden);});
    startSelected.addEventListener('click',begin);
    close.addEventListener('click',function(){show(false);});
    audio.addEventListener('ended',function(){if(wanted){failures=0;next();}});
    audio.addEventListener('error',function(){if(audio.error)fail();});
    audio.addEventListener('playing',update); audio.addEventListener('pause',update);
    function startRefresh(){if(refreshTimer===null)refreshTimer=setInterval(refreshList,300000);}
    window.addEventListener('pagehide',function(){pause();clearInterval(refreshTimer);refreshTimer=null;});
    window.addEventListener('pageshow',startRefresh);
    update(); show(false); refreshList(); startRefresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
}());
