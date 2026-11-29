/* デスクトップ版の素材の再生ウィンドウ（Rust の player.rs が開く）。
   window.playerLoad({ url, name, audio }) で素材を読み込む。スペースで再生／一時停止、Esc で閉じる */
(function () {
  var cur = null;
  function el() { return document.body.classList.contains('aud') ? document.getElementById('au') : document.getElementById('v'); }
  window.playerLoad = function (o) {
    if (!o || !o.url) return;
    ['v', 'au'].forEach(function (id) { var m = document.getElementById(id); m.pause(); m.removeAttribute('src'); m.load(); });
    document.body.classList.toggle('aud', !!o.audio);
    document.getElementById('n').textContent = '♪ ' + (o.name || '');
    document.title = o.name || '再生';
    cur = el(); cur.src = o.url; cur.play().catch(function () {});
  };
  window.playerToggle = function () { var m = el(); if (!m) return; if (m.paused) m.play().catch(function () {}); else m.pause(); };
  addEventListener('keydown', function (e) {
    if (e.key === ' ') { e.preventDefault(); window.playerToggle(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      var t = window.__TAURI_INTERNALS__;
      if (t) t.invoke('plugin:window|close', { label: 'player' }).catch(function () {});
    }
  });
  if (window.__PLAYER) window.playerLoad(window.__PLAYER);
})();
