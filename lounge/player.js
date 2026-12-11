(function () {
  'use strict';

  var first = document.getElementById('screen');
  var second = document.getElementById('standby');
  var status = document.getElementById('status');
  var playlist = [];
  var active = first;
  var visible = first;
  var index = 0;
  var failures = 0;
  var retry;
  var soundEnabled = false;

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
      if (player !== active || error.name !== 'NotAllowedError' || !player.paused) return;
      if (!player.muted) {
        player.muted = true;
        play(player);
        return;
      }
      showStatus('리모컨의 확인 버튼을 눌러 재생하세요.');
    });
  }

  function playCurrent() {
    clearTimeout(retry);
    var url = playlist[index];
    active.muted = !soundEnabled;
    if (active.getAttribute('src') !== url || active.error) {
      active.preload = 'auto';
      active.src = url;
      active.load();
    }
    play(active);
  }

  function advance() {
    if (visible === active) active = other(active);
    index = (index + 1) % playlist.length;
    playCurrent();
  }

  function showVideo(player) {
    if (player !== active) return;
    failures = 0;
    if (soundEnabled && player.muted) showStatus('화면을 누르면 소리가 켜집니다.');
    else status.hidden = true;
    if (visible === player) return;

    var previous = visible;
    player.classList.add('is-visible');
    player.removeAttribute('aria-hidden');
    player.setAttribute('aria-label', '파라타항공 라운지 영상');
    visible = player;
    previous.classList.remove('is-visible');
    previous.setAttribute('aria-hidden', 'true');
    previous.pause();
    previous.removeAttribute('src');
    previous.preload = 'none';
    previous.load();
  }

  function preloadNext(player) {
    if (player !== active || player !== visible || playlist.length < 2 ||
        !isFinite(player.duration) || player.duration - player.currentTime > 12) return;
    var standby = other(player);
    var url = playlist[(index + 1) % playlist.length];
    if (standby.getAttribute('src') === url) return;
    standby.preload = 'auto';
    standby.src = url;
    standby.load();
  }

  function handleError(player) {
    if (player !== active) return;
    clearTimeout(retry);
    failures += 1;
    if (failures >= playlist.length) {
      showStatus('영상을 불러오는 중입니다. 잠시 후 다시 시도합니다.');
      retry = setTimeout(function () { failures = 0; playCurrent(); }, 15000);
      return;
    }
    retry = setTimeout(advance, 500);
  }

  function startWithSound() {
    soundEnabled = true;
    if (playlist.length) {
      if (active.error) playCurrent();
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
    request.open('GET', 'playlist.json?v=' + Date.now(), true);
    request.timeout = 10000;
    request.onerror = request.ontimeout = retryPlaylist;
    request.onload = function () {
      var urls;
      try {
        urls = request.status === 200 ? JSON.parse(request.responseText) : null;
      } catch (error) {}
      if (!Array.isArray(urls) || !urls.length || !urls.every(function (url) {
        return typeof url === 'string' && /^https:\/\//.test(url);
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
    showStatus('재생 목록을 불러오는 중입니다. 잠시 후 다시 시도합니다.');
    retry = setTimeout(loadPlaylist, 10000);
  }

  [first, second].forEach(function (player) {
    player.addEventListener('playing', function () { showVideo(player); });
    player.addEventListener('timeupdate', function () { preloadNext(player); });
    player.addEventListener('error', function () { handleError(player); });
    player.addEventListener('ended', function () { if (player === active) advance(); });
    player.addEventListener('click', startWithSound);
  });
  document.addEventListener('keydown', function (event) {
    if ((event.key === 'Enter' || event.keyCode === 13) && !event.repeat) startWithSound();
  });
  loadPlaylist();
}());
