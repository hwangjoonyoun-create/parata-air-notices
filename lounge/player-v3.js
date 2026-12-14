(function () {
  'use strict';

  var first = document.getElementById('screen');
  var second = document.getElementById('standby');
  var status = document.getElementById('status');
  var playlist = [];
  var fallbackPlaylist = [{"type":"slide","src":"../weather/?design=1","duration":36000},"https://github.com/hwangjoonyoun-create/parata-air-notices/releases/download/lounge-playback-v2/05.mp4","https://github.com/hwangjoonyoun-create/parata-air-notices/releases/download/lounge-playback-v2/03.mp4","https://github.com/hwangjoonyoun-create/parata-air-notices/releases/download/lounge-playback-v2/06.mp4",{"type":"slide","src":"schedule.html","duration":24000},"https://github.com/hwangjoonyoun-create/parata-air-notices/releases/download/lounge-playback-v2/01.mp4","https://github.com/hwangjoonyoun-create/parata-air-notices/releases/download/lounge-playback-v2/04.mp4","https://github.com/hwangjoonyoun-create/parata-air-notices/releases/download/lounge-playback-v2/02.mp4"];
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
  function clearWaiting() {
    clearTimeout(waitingTimer);
    waitingTimer = null;
  }
  function showWaiting(delay) {
    if (delay <= 0) { clearWaiting(); loading.hidden = false; return; }
    if (waitingTimer !== null || !loading.hidden) return;
    waitingTimer = setTimeout(function () {
      waitingTimer = null;
      loading.hidden = false;
    }, delay);
  }
  function dismissWaiting() {
    clearWaiting();
    loading.hidden = true;
  }
  var slideTimer = null;
  var slideLoadTimer = null;
  var slideRun = 0;
  function isSlide(item) {
    if (arguments.length === 0) item = playlist[index];
    return !!item && typeof item === 'object' && item.type === 'slide';
  }
  function clearSlideTimers() {
    clearTimeout(slideTimer);
    clearTimeout(slideLoadTimer);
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
    first.pause();
    second.pause();
    if (active === visible) active = other(active);
    status.hidden = true;
    slideFrame.onload = function () {
      if (run !== slideRun || !isSlide()) return;
      clearTimeout(slideLoadTimer);
      dismissWaiting();
      slideFrame.classList.add('is-visible');
      slideFrame.removeAttribute('aria-hidden');
      var nextUrl = playlist[(index + 1) % playlist.length];
      if (typeof nextUrl === 'string') {
        active.preload = 'auto';
        if (active.getAttribute('src') !== nextUrl || active.error) {
          active.src = nextUrl;
          active.load();
        }
      }
      slideTimer = setTimeout(function () {
        if (run === slideRun && isSlide()) advance();
      }, item.duration);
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
    slideFrame.src = item.src + (item.src.indexOf('?') >= 0 ? '&' : '?') + (item.src === 'schedule.html' ? 'v=auto-schedule' : 'v=worker-weather');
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
    clearWaiting();
    showWaiting(700);
    recovering = false;
    blocked = false;
    lastProgress = Date.now();
    lastTime = -1;
    var url = playlist[index];
    if (isSlide(url)) { startSlide(url); return; }
    clearSlideTimers();
    active.muted = !soundEnabled;
    if (force || active.getAttribute('src') !== url || active.error) {
      active.preload = 'auto';
      active.src = url;
      active.load();
    }
    play(active);
  }

  function advance() {
    clearSlideTimers();
    slideRun++;
    slideFrame.onload = null;
    slideFrame.onerror = null;
    if (visible === active) active = other(active);
    index = (index + 1) % playlist.length;
    attempted = 0;
    playCurrent();
  }

  function showVideo(player) {
    if (player !== active || isSlide()) return;
    if (recovering) return;
    // Keep the information frame above the incoming video until a frame
    // has actually advanced. The 'playing' event alone can precede paint.
    player.classList.add('is-visible');
    if (slideFrame.classList.contains('is-visible') &&
        (player.readyState < 2 || player.currentTime < 0.08)) {
      return;
    }
    var previous = visible;
    player.removeAttribute('aria-hidden');
    player.setAttribute('aria-label', '파라타항공 라운지 영상');
    visible = player;
    if (previous !== player) {
      previous.classList.remove('is-visible');
      previous.setAttribute('aria-hidden', 'true');
      previous.pause();
      previous.removeAttribute('src');
      previous.preload = 'none';
      previous.load();
    }
    hideSlide();
    dismissWaiting();
    lastProgress = Date.now();
    if (soundEnabled && player.muted) showStatus('화면을 누르면 소리가 켜집니다.');
    else status.hidden = true;
  }

  function preloadNext(player) {
    if (isSlide() || player !== active || player !== visible || playlist.length < 2 ||
        !isFinite(player.duration) || player.duration - player.currentTime > 12) return;
    var standby = other(player);
    var url = playlist[(index + 1) % playlist.length];
    if (typeof url !== 'string') return;
    if (standby.getAttribute('src') === url) return;
    standby.preload = 'auto';
    standby.src = url;
    standby.load();
  }

  function handleError(player) {
    if (isSlide() || player !== active || recovering || !playlist.length) return;
    clearTimeout(retry);
    recovering = true;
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
    request.open('GET', 'playlist-v3.json?v=weather-first', true);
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
      playlist = urls;
      playCurrent();
    };
    request.send();
  }

  function retryPlaylist() {
    playlist = fallbackPlaylist.slice();
    playCurrent();
  }

  [first, second].forEach(function (player) {
    player.addEventListener('playing', function () { showVideo(player); });
    player.addEventListener('timeupdate', function () {
      if (!isSlide() && player === active && player.currentTime > lastTime + 0.05) {
        lastTime = player.currentTime;
        lastProgress = Date.now();
        if (slideFrame.classList.contains('is-visible') || !loading.hidden) showVideo(player);
        else clearWaiting();
        if (player.currentTime > 1) {
          failures = 0;
        }
      }
      preloadNext(player);
    });
    player.addEventListener('waiting', function () {
      if (player === active && !isSlide() && !recovering && !player.paused && !player.ended) showWaiting(700);
    });
    player.addEventListener('stalled', function () {
      if (player === active && !isSlide() && !recovering && !player.paused && !player.ended && player.readyState < 3) showWaiting(700);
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
      if (playlist.length && !isSlide() && !recovering && !blocked && active.paused && !active.ended) play(active);
    }
  });
  setInterval(function () {
    if (document.hidden) return;
    if (!playlist.length || isSlide() || recovering || blocked) return;
    if (Date.now() - lastProgress > 12000) handleError(active);
  }, 2000);
  setInterval(keepAwake, 30000);
  keepAwake();
  loadPlaylist();
}());
