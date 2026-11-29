// @ts-nocheck
/* ================================================================
   色を選ぶメニュー（独自の UI）：色見本のボタン（data-cpk）を押すと開く。
   彩度と明るさの四角・色相のバー・16 進の入力・よく使う色・最近使った色。
   動かしている間もプレビューに反映し、元に戻すの記録は開いてから最初に変えたときの 1 回だけ。閉じたら画面全体を描き直す
   ================================================================ */
import { hostById } from './deco';
import { redrawProg } from './engine';
import { changed, mark, saveP } from './store';

var PRESET = ['#ffffff', '#d9d9d9', '#8c8c8c', '#404040', '#000000', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#30b0ff', '#007aff', '#5856d6', '#af52de', '#ff2d55', '#a2845e'];
var POP = null;

function hexToHsv(hex) {
  var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''), v = m ? parseInt(m[1], 16) : 0xffffff;
  var r = (v >> 16 & 255) / 255, g = (v >> 8 & 255) / 255, b = (v & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, hh = 0;
  if (d) hh = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh * 60, mx ? d / mx : 0, mx];
}
function hsvToHex(hh, s, v) {
  var f = function (n) { var k = (n + hh / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(function (x) { return ('0' + Math.round(x * 255).toString(16)).slice(-2); }).join('');
}
function recent() { try { return JSON.parse(localStorage.getItem('matsuko.recentColors') || '[]'); } catch (e) { return []; } }
function remember(hex) { try { var L = recent().filter(function (x) { return x !== hex; }); L.unshift(hex); localStorage.setItem('matsuko.recentColors', JSON.stringify(L.slice(0, 8))); } catch (e) {} }

export function closePicker() {
  if (!POP) return;
  var p = POP; POP = null; p.el.remove();
  removeEventListener('pointerdown', p.out, true); removeEventListener('keydown', p.key, true);
  if (p.dirty) { remember(p.hex); changed(); }
}
export function openPicker(btn) {
  closePicker();
  var host = hostById(btn.dataset.cid), key = btn.dataset.k; if (!host) return;
  var hex = String(host[key] || btn.dataset.v || '#ffffff').toLowerCase(), hsv = hexToHsv(hex);
  var el = document.createElement('div'); el.className = 'cpkpop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '色を選ぶ');
  el.innerHTML = '<canvas class="cpksv" width="220" height="150"></canvas><div class="cpkmk"></div><canvas class="cpkhue" width="220" height="14"></canvas><div class="cpkhk"></div>' +
    '<div class="cpkrow"><span class="cpknow"></span><input class="inp cpkhex" maxlength="7" spellcheck="false" aria-label="色（16 進）"></div>' +
    '<div class="cpkgrid">' + PRESET.map(function (c) { return '<button class="cpksw" style="background:' + c + '" data-c="' + c + '" aria-label="' + c + '"></button>'; }).join('') + '</div>' +
    (recent().length ? '<div class="cpkcap">最近使った色</div><div class="cpkgrid">' + recent().map(function (c) { return '<button class="cpksw" style="background:' + c + '" data-c="' + c + '" aria-label="' + c + '"></button>'; }).join('') + '</div>' : '');
  document.body.appendChild(el);
  var r = btn.getBoundingClientRect(), w = el.offsetWidth, hgt = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  el.style.top = (r.bottom + hgt + 8 < innerHeight ? r.bottom + 6 : Math.max(8, r.top - hgt - 6)) + 'px';
  var sv = el.querySelector('.cpksv'), hue = el.querySelector('.cpkhue'), mk = el.querySelector('.cpkmk'), hk = el.querySelector('.cpkhk'), now = el.querySelector('.cpknow'), inp = el.querySelector('.cpkhex');
  var p = POP = { el: el, hex: hex, dirty: false };
  function drawSv() {
    var x = sv.getContext('2d'), W = sv.width, H = sv.height;
    x.fillStyle = hsvToHex(hsv[0], 1, 1); x.fillRect(0, 0, W, H);
    var g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    var g2 = x.createLinearGradient(0, 0, 0, H); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, '#000'); x.fillStyle = g2; x.fillRect(0, 0, W, H);
  }
  (function () { var x = hue.getContext('2d'), g = x.createLinearGradient(0, 0, hue.width, 0); for (var i = 0; i <= 6; i++) g.addColorStop(i / 6, hsvToHex(i * 60 % 360, 1, 1)); x.fillStyle = g; x.fillRect(0, 0, hue.width, hue.height); })();
  function marks() {
    mk.style.left = sv.offsetLeft + hsv[1] * sv.offsetWidth + 'px'; mk.style.top = sv.offsetTop + (1 - hsv[2]) * sv.offsetHeight + 'px';
    hk.style.left = hue.offsetLeft + hsv[0] / 360 * hue.offsetWidth + 'px'; hk.style.top = hue.offsetTop + 'px';
    now.style.background = p.hex; if (document.activeElement !== inp) inp.value = p.hex;
  }
  function apply(h2) {
    h2 = h2.toLowerCase(); if (h2 === p.hex && p.dirty) return;
    if (!p.dirty) { mark(); p.dirty = true; }
    p.hex = h2; host[key] = h2; btn.style.background = h2; btn.dataset.v = h2;
    redrawProg(); saveP(); marks();
  }
  function drag(target, fn) {
    target.addEventListener('pointerdown', function (e) {
      e.preventDefault(); var rr = target.getBoundingClientRect();
      var mv = function (ev) { fn(Math.max(0, Math.min(1, (ev.clientX - rr.left) / rr.width)), Math.max(0, Math.min(1, (ev.clientY - rr.top) / rr.height))); };
      var up = function () { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      mv(e); addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
  }
  drag(sv, function (x, y) { hsv[1] = x; hsv[2] = 1 - y; apply(hsvToHex(hsv[0], hsv[1], hsv[2])); });
  drag(hue, function (x) { hsv[0] = x * 359.9; drawSv(); apply(hsvToHex(hsv[0], hsv[1], hsv[2])); });
  el.addEventListener('click', function (e) { var b = e.target.closest('.cpksw'); if (!b) return; hsv = hexToHsv(b.dataset.c); drawSv(); apply(b.dataset.c); });
  inp.addEventListener('input', function () { var v = inp.value.trim(); if (v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) { hsv = hexToHsv(v); drawSv(); apply(v); } });
  p.out = function (e) { if (!el.contains(e.target) && e.target !== btn) closePicker(); };
  p.key = function (e) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); closePicker(); } };
  addEventListener('pointerdown', p.out, true); addEventListener('keydown', p.key, true);
  drawSv(); marks();
}

export function init() {
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cpk]'); if (!b) return;
    e.preventDefault(); if (POP && POP.btn === b) return closePicker(); openPicker(b); if (POP) POP.btn = b;
  });
}
