/* Explicit track-selection control for the existing Parata Air music playlist. */
(function () {
  'use strict';
  function mount() {
    if (document.getElementById('music-select')) return;
    var controls = document.getElementById('music-controls');
    var menu = document.getElementById('music-menu');
    var list = document.getElementById('music-list');
    var title = document.getElementById('music-open-list');
    var refresh = document.getElementById('music-refresh');
    if (!controls || !menu || !list) return;
    var style = document.createElement('style');
    style.textContent = '#music-controls #music-select{position:static;display:inline-flex;align-items:center;gap:.4em;margin:0 0 0 .3em;padding:6px 0;border:0;background:transparent;color:inherit;font:inherit;font-weight:400;opacity:1;cursor:pointer;white-space:nowrap}#music-select svg{width:1em;height:1em;flex:0 0 auto}#music-menu .music-selection-heading{margin:0 0 10px;font:700 15px/1.4 "Malgun Gothic",sans-serif;color:#e8f6ff}#music-menu #music-list button{display:block;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;padding:10px;cursor:pointer}#music-menu #music-list button[aria-current=true]{border-color:#a8dbff;color:#fff0b8;background:#23466b}';
    document.head.appendChild(style);
    var button = document.createElement('button');
    button.id = 'music-select';
    button.type = 'button';
    button.setAttribute('aria-controls','music-menu');
    button.setAttribute('aria-expanded','false');
    button.setAttribute('aria-label','재생할 음악 선택');
    button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 5H18M6 10H18M6 15H18"/></g><g fill="currentColor"><circle cx="2" cy="5" r="1"/><circle cx="2" cy="10" r="1"/><circle cx="2" cy="15" r="1"/></g></svg><span>곡 선택</span>';
    controls.appendChild(button);
    var heading = document.createElement('h2');
    heading.className = 'music-selection-heading';
    heading.textContent = '음악 선택';
    menu.insertBefore(heading,menu.firstChild);
    function sync() { button.setAttribute('aria-expanded',String(!menu.hidden)); }
    button.addEventListener('click',function () {
      menu.hidden = !menu.hidden;
      if (title) title.setAttribute('aria-expanded',String(!menu.hidden));
      sync();
      if (!menu.hidden && refresh) refresh.click();
    });
    var close = document.getElementById('music-close');
    if (close) close.addEventListener('click',function () { button.setAttribute('aria-expanded','false'); });
    list.addEventListener('click',function (event) {
      var target = event.target;
      while (target && target !== list && target.tagName !== 'BUTTON') target = target.parentNode;
      if (target && target !== list) button.setAttribute('aria-expanded','false');
    });
    if (typeof MutationObserver === 'function') new MutationObserver(sync).observe(menu,{attributes:true,attributeFilter:['hidden']});
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
}());
