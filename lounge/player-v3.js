(function () {
  'use strict';

  var first = document.getElementById('screen');
  var second = document.getElementById('standby');
  var status = document.getElementById('status');
  var playlist = [];
  var fallbackPlaylist = [{"type":"slide","src":"../weather/?design=1","duration":36000},"https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/03-tv-v2.mp4","https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/05-trim3-tv-v2.mp4","https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/02-tv-v2.mp4",{"type":"slide","src":"schedule.html","duration":30000},"https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/01-tv-v2.mp4","https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/04-tv-v2.mp4","https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/06-trim3-tv-v2.mp4"];
  var active = first;
  var visible = first;
  var index = 0;
  var failures = 0;
  var retry;
  var soundEnabled = false;
  var attempted = 0;
  var lastProgress = Date.now();
  var lastTime = -1;
  var recovering = false;
  var blocked = false;
  var wakeLock = null;
  var wakePending = false;
  var loading = document.getElementById('loading');
  var slideFrame = document.getElementById('information');
  var waitingTimer = null;
  var resumeAt = 0;
  var pendingSeek = 0;
  var frameStart = 0;
  var WAIT_MS = 10000;
  var slideFallbackUsed = false;
  var infoReadyHandler = null;
  var infoReadyTimer = null;
  var startGate = null;
  var startGateSince = 0;
  var starting = false;
  function clearStartGate() { clearTimeout(startGate); startGate = null; starting = false; }
  function slideVisible() { return slideFrame.classList.contains('is-visible'); }
  function clearWaiting() {
    clearTimeout(waitingTimer);
    waitingTimer = null;
  }
  function showWaiting(delay) {
    if (slideVisible()) { dismissWaiting(); return; }
    if (delay <= 0) { clearWaiting(); loading.hidden = false; return; }
    if (waitingTimer !== null || !loading.hidden) return;
    waitingTimer = setTimeout(function () {
      waitingTimer = null;
      if (!slideVisible()) loading.hidden = false;
    }, delay);
  }
  function dismissWaiting() {
    clearWaiting();
    loading.hidden = true;
  }
  var slideTimer = null;
  var slideLoadTimer = null;
  var slideRun = 0;
  var slideExitTimer = null;
  function isSlide(item) {
    if (arguments.length === 0) item = playlist[index];
    return !!item && typeof item === 'object' && item.type === 'slide';
  }
  function clearSlideTimers() {
    clearTimeout(slideTimer);
    clearTimeout(slideLoadTimer);
    clearTimeout(infoReadyTimer);
    clearTimeout(slideExitTimer);
    slideExitTimer = null;
    slideFrame.classList.remove('is-ending');
    if (infoReadyHandler) window.removeEventListener('message', infoReadyHandler);
    infoReadyHandler = null;
    slideTimer = null;
    slideLoadTimer = null;
  }
  function hideSlide() {
    clearSlideTimers();
    slideRun++;
    slideFrame.onload = null;
    slideFrame.onerror = null;
    if (slideFrame.classList.contains('is-visible')) {
      slideFrame.classList.remove('is-visible');
      slideFrame.setAttribute('aria-hidden', 'true');
      slideFrame.src = 'about:blank';
    }
  }
  function startSlide(item) {
    clearSlideTimers();
    var run = ++slideRun;
    slideFallbackUsed = false;
    var loaded = false, ready = false;
    function startTimer() {
      if (!loaded || !ready || run !== slideRun || !isSlide() || slideTimer !== null) return;
      clearTimeout(infoReadyTimer);
      slideTimer = setTimeout(function () { if (run === slideRun && isSlide()) advance(); }, item.duration);
    }
    infoReadyHandler = function (event) {
      if (event.origin !== location.origin || event.source !== slideFrame.contentWindow || !event.data || event.data.type !== 'lounge-info-ready') return;
      ready = true; startTimer();
    };
    window.addEventListener('message', infoReadyHandler);
    first.pause();
    second.pause();
    if (active === visible) active = other(active);
    status.hidden = true;
    preloadUpcoming(active);
    slideFrame.onload = function () {
      if (run !== slideRun || !isSlide()) return;
      clearTimeout(slideLoadTimer);
      dismissWaiting();
      slideFrame.classList.add('is-visible');
      slideFrame.removeAttribute('aria-hidden');
      loaded = true;
      infoReadyTimer = setTimeout(function () { ready = true; startTimer(); }, 20000);
      startTimer();
    };
    slideFrame.onerror = function () {
      if (run === slideRun && isSlide()) {
        clearSlideTimers();
        advance();
      }
    };
    slideLoadTimer = setTimeout(function () {
      if (run === slideRun && isSlide()) advance();
    }, 15000);
    slideFrame.src = item.src + (item.src.indexOf('?') >= 0 ? '&' : '?') + (item.src === 'schedule.html' ? 'v=schedule-line-v6' : 'v=info-hold-v5');
  }

  function keepAwake() {
    if (!navigator.wakeLock || document.hidden || wakeLock || wakePending) return;
    wakePending = true;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakePending = false;
      wakeLock = lock;
      lock.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () { wakePending = false; });
  }

  function other(player) {
    return player === first ? second : first;
  }

  function showStatus(message) {
    status.textContent = message;
    status.hidden = false;
  }

  function play(player) {
    var result = player.play();
    if (!result || typeof result.catch !== 'function') return;
    result.catch(function (error) {
      if (isSlide() || player !== active || error.name !== 'NotAllowedError' || !player.paused) return;
      if (!player.muted) {
        player.muted = true;
        play(player);
        return;
      }
      blocked = true;
      showWaiting(0);
      showStatus('리모컨의 확인 버튼을 눌러 재생하세요.');
    });
  }

  function playCurrent(force) {
    clearTimeout(retry);
    clearStartGate();
    clearWaiting();
    showWaiting(WAIT_MS);
    recovering = false;
    blocked = false;
    lastProgress = Date.now();
    lastTime = -1;
    var url = playlist[index];
    if (isSlide(url)) { startSlide(url); return; }
    clearSlideTimers();
    active.muted = !soundEnabled;
    pendingSeek = force ? resumeAt : 0;
    frameStart = pendingSeek;
    if (force || active.getAttribute('src') !== url || active.error) {
      active.preload = 'auto';
      active.src = url;
      active.load();
    }
    if (!pendingSeek) {
      if (slideVisible()) {
        starting = true;
        startGateSince = Date.now();
        active.classList.add('is-priming');
        waitForSlideVideo(active);
      } else play(active);
    }
  }

  function waitForSlideVideo(player) {
    if (!starting || player !== active || isSlide() || recovering) return;
    var elapsed = Date.now() - startGateSince;
    var remaining = isFinite(player.duration) ? player.duration - player.currentTime : 10;
    var goal = Math.min(12, Math.max(0, remaining - 0.25));
    var ahead = bufferAhead(player);
    if ((player.readyState >= 3 && ahead >= Math.min(goal,10)) ||
        (player.readyState >= 4 && ahead >= Math.min(goal,8)) ||
        (elapsed >= 25000 && player.readyState >= 3 && ahead >= 3)) {
      clearStartGate();
      lastProgress = Date.now();
      play(player);
      return;
    }
    if (elapsed >= 20000 && !slideFallbackUsed && ahead < 3) {
      slideFallbackUsed = true;
      var weights = {'01':11,'02':35,'03':37,'04':36,'05':8,'06':9};
      function size(url) { var m = typeof url === 'string' && url.match(/\/(\d\d)(?:-trim3)?-tv-v2\.mp4$/); return m ? weights[m[1]] : Infinity; }
      var best = index;
      for (var n = 1; n < 3; n++) {
        var candidate = (index + n) % playlist.length;
        if (isSlide(playlist[candidate])) break;
        if (size(playlist[candidate]) < size(playlist[best])) best = candidate;
      }
      if (best !== index) {
        var old = playlist[index]; playlist[index] = playlist[best]; playlist[best] = old;
        playCurrent(); return;
      }
    }
    clearTimeout(startGate);
    startGate = setTimeout(function () { waitForSlideVideo(player); }, 250);
  }

  function advance() {
    clearStartGate();
    clearSlideTimers();
    slideRun++;
    slideFrame.onload = null;
    slideFrame.onerror = null;
    if (visible === active) active = other(active);
    index = (index + 1) % playlist.length;
    attempted = 0;
    resumeAt = pendingSeek = frameStart = 0;
    playCurrent();
  }

  function showVideo(player) {
    if (player !== active || isSlide()) return;
    if (recovering || slideExitTimer !== null) return;
    // Keep the old frame visible until the incoming video actually advances.
    if (player !== visible) player.classList.add('is-priming');
    if (pendingSeek || player.readyState < (slideVisible() ? 3 : 2) ||
        ((player !== visible || slideFrame.classList.contains('is-visible') ||
          !loading.hidden) && player.currentTime < frameStart + (slideVisible() ? 0.25 : 0.08))) return;
    if (slideVisible()) {
      var remaining = isFinite(player.duration) ? player.duration - player.currentTime : 1;
      if (bufferAhead(player) < Math.min(1, Math.max(0, remaining - 0.1))) return;
    }
    player.classList.add('is-visible');
    player.classList.remove('is-priming');
    var previous = visible;
    player.removeAttribute('aria-hidden');
    player.setAttribute('aria-label', '파라타항공 라운지 영상');
    visible = player;
    if (previous !== player) {
      previous.classList.remove('is-visible');
      previous.classList.remove('is-priming');
      previous.setAttribute('aria-hidden', 'true');
      previous.pause();
      previous.removeAttribute('src');
      previous.preload = 'none';
      previous.load();
    }
    if (slideVisible()) {
      slideFrame.classList.add('is-ending');
      slideExitTimer = setTimeout(function () {
        slideExitTimer = null;
        if (player === active && !isSlide() && !player.paused && player.readyState >= 3) hideSlide();
        else slideFrame.classList.remove('is-ending');
      }, 300);
    } else hideSlide();
    dismissWaiting();
    lastProgress = Date.now();
    if (soundEnabled && player.muted) showStatus('화면을 누르면 소리가 켜집니다.');
    else status.hidden = true;
  }

  function preloadUpcoming(standby) {
    for (var offset = 1; offset < playlist.length; offset++) {
      var url = playlist[(index + offset) % playlist.length];
      if (typeof url !== 'string') continue;
      if (standby.getAttribute('src') === url) return;
      standby.classList.remove('is-priming');
      standby.preload = 'auto';
      standby.src = url;
      standby.load();
      return;
    }
  }

  function bufferAhead(player) {
    var ranges = player.buffered;
    if (!ranges) return 0;
    for (var i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= player.currentTime + 0.1 &&
          ranges.end(i) >= player.currentTime) return ranges.end(i) - player.currentTime;
    }
    return 0;
  }

  function preloadNext(player) {
    if (isSlide() || slideVisible() || player !== active || player !== visible || playlist.length < 2 ||
        !isFinite(player.duration) || player.paused || player.readyState < 3) return;
    var remaining = player.duration - player.currentTime;
    var ahead = bufferAhead(player);
    // Give the playing clip priority on weak connections; otherwise load early.
    if (ahead >= Math.min(12, remaining - 0.25) ||
        (remaining <= 15 && player.readyState >= 3)) preloadUpcoming(other(player));
  }

  function handleError(player) {
    if (isSlide() || player !== active || recovering || !playlist.length) return;
    clearTimeout(retry);
    recovering = true;
    clearStartGate();
    if (isFinite(player.currentTime) && player.currentTime > 0.1) resumeAt = player.currentTime;
    showWaiting(0);
    showStatus('영상을 다시 연결하는 중입니다.');
    if (attempted < 1) {
      attempted += 1;
      retry = setTimeout(function () { playCurrent(true); }, 1500);
      return;
    }
    failures += 1;
    if (failures >= playlist.length) {
      showStatus('영상을 불러오는 중입니다. 잠시 후 다시 시도합니다.');
      retry = setTimeout(function () { failures = 0; attempted = 0; playCurrent(true); }, 15000);
      return;
    }
    retry = setTimeout(advance, 500);
  }

  function startWithSound() {
    soundEnabled = true;
    blocked = false;
    lastProgress = Date.now();
    keepAwake();
    if (playlist.length && !isSlide()) {
      if (active.error) playCurrent(true);
      else {
        active.muted = false;
        play(active);
      }
    }
    var root = document.documentElement;
    var enterFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
    if (enterFullscreen && !document.fullscreenElement && !document.webkitFullscreenElement) {
      var result = enterFullscreen.call(root);
      if (result && typeof result.catch === 'function') result.catch(function () {});
    }
  }

  function loadPlaylist() {
    var request = new XMLHttpRequest();
    request.open('GET', 'playlist-v3.json?v=schedule-line-v6', true);
    request.timeout = 10000;
    request.onerror = request.ontimeout = retryPlaylist;
    request.onload = function () {
      var urls;
      try {
        urls = request.status === 200 ? JSON.parse(request.responseText) : null;
      } catch (error) {}
      if (!Array.isArray(urls) || !urls.length || !urls.every(function (url) {
        return (typeof url === 'string' && /^https:\/\//.test(url)) ||
          (isSlide(url) && (url.src === '../weather/?design=1' || url.src === 'schedule.html') &&
            typeof url.duration === 'number' && url.duration >= 12000 && url.duration <= 120000);
      })) {
        retryPlaylist();
        return;
      }
      playlist = urls.map(function (url) {
        if (isSlide(url) && url.src === 'schedule.html') return {type:'slide',src:url.src,duration:30000};
        var id = typeof url === 'string' && url.match(/\/(\d\d)(?:-tv-v1|-tv-v2)?\.mp4$/);
        if (id && (id[1] === '05' || id[1] === '06')) return 'https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/' + id[1] + '-trim3-tv-v2.mp4';
        return id ? 'https://hwangjoonyoun-create.github.io/parata-air-notices/lounge/media/' + id[1] + '-tv-v2.mp4' : url;
      });
      playCurrent();
    };
    request.send();
  }

  function retryPlaylist() {
    playlist = fallbackPlaylist.slice();
    playCurrent();
  }

  [first, second].forEach(function (player) {
    player.addEventListener('loadedmetadata', function () {
      if (player !== active || isSlide() || !pendingSeek) return;
      var seek = pendingSeek;
      pendingSeek = 0;
      try {
        player.currentTime = Math.min(seek, Math.max(0, player.duration - 0.5));
        frameStart = player.currentTime;
      } catch (error) { frameStart = 0; }
      play(player);
    });
    player.addEventListener('playing', function () { showVideo(player); });
    player.addEventListener('timeupdate', function () {
      if (!isSlide() && player === active && player.currentTime > lastTime + 0.05) {
        lastTime = player.currentTime;
        lastProgress = Date.now();
        if (player !== visible || slideFrame.classList.contains('is-visible') || !loading.hidden) showVideo(player);
        else clearWaiting();
        if (player.currentTime > 1) {
          failures = 0;
        }
      }
      preloadNext(player);
    });
    player.addEventListener('waiting', function () {
      if (player !== active || isSlide() || recovering || player.paused || player.ended) return;
      if (slideExitTimer !== null) {
        clearTimeout(slideExitTimer);
        slideExitTimer = null;
        slideFrame.classList.remove('is-ending');
      }
      showWaiting(WAIT_MS);
    });
    player.addEventListener('stalled', function () {
      if (player === active && !isSlide() && !recovering && !player.paused && !player.ended && player.readyState < 3) showWaiting(WAIT_MS);
    });
    player.addEventListener('error', function () { handleError(player); });
    player.addEventListener('ended', function () { if (player === active && !recovering && !isSlide()) advance(); });
    player.addEventListener('click', startWithSound);
  });
  document.addEventListener('keydown', function (event) {
    if ((event.key === 'Enter' || event.keyCode === 13) && !event.repeat) startWithSound();
  });
  loading.addEventListener('click', startWithSound);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      keepAwake();
      lastProgress = Date.now();
      if (playlist.length && !isSlide() && !starting && !recovering && !blocked && active.paused && !active.ended) play(active);
    }
  });
  setInterval(function () {
    if (document.hidden) return;
    if (!playlist.length || isSlide() || recovering || blocked) return;
    var quiet = Date.now() - lastProgress;
    if (starting && quiet <= 60000) return;
    if (quiet > (starting ? 60000 : 30000)) handleError(active);
    else if (quiet > 12000 && !pendingSeek && active.paused && !active.ended && !active.error) play(active);
  }, 2000);
  setInterval(keepAwake, 30000);
  keepAwake();
  loadPlaylist();
}());
