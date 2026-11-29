// @ts-nocheck
/* ================================================================
   プレビューの上での編集（編集ページ・エフェクトページ）
   - 押す：その位置にいちばん上に見えているクリップ（映像・画像・テロップ・図形）を選ぶ
   - ドラッグ：位置 X・Y を動かす（キーフレームがあれば、再生ヘッドの位置のキーフレームの値。Shift で縦か横だけ）
   - テロップをダブルクリック：プレビューの上で文字を直す（Ctrl／⌘＋Enter・Esc・外を押すと決める）
   - 選んでいるクリップの範囲を点線の枠で示す
   当たり判定は、クリップを 1 つだけ小さな絵に描いて、押した所が透明でないかで決める（形・回転・エフェクトに沿う）
   ================================================================ */
import { S } from './state';
import { C, P, T, cEnd, vTracks } from './project';
import { AFTER, E, contentBox, drawClip, drawTitleClip, redrawProg } from './engine';
import { locked, selIds } from './editOps';
import { setProp, propVal } from './pages/edit';
import { changed, mark, saveP } from './store';
import { draw } from './render';

var SW = 384, SH = 216, SC = null;
function scratch(w, h) { SC = SC || document.createElement('canvas'); if (SC.width !== w || SC.height !== h) { SC.width = w; SC.height = h; } var x = SC.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); return x; }
function onPage() { return S.page === 'edit' || S.page === 'fx'; }
function editable(c) { return c && (c.type === 'media' || c.type === 'title' && c.st !== 'credit') && !locked(c); }

/** 時刻 t に見えているクリップ（上に重なっているものから） */
function layers(t) {
  var out = [];
  vTracks().forEach(function (tr) { if (tr.hide) return; P.clips.forEach(function (c) { if (c.tr === tr.id && t >= c.start - 1e-9 && t < cEnd(c) && (c.type === 'media' || c.type === 'title')) out.push(c); }); });
  return out;
}
/** クリップだけを小さな絵に描く（W×H の画面の比で） */
function alone(c, ar, t) {
  var w = SW, h = Math.max(1, Math.round(SW / ar)), x = scratch(w, h);
  if (c.type === 'title') drawTitleClip(x, w, h, c, t); else drawClip(x, w, h, c, t);
  return { x: x, w: w, h: h };
}
/** 押した所（0〜1 の割合）にいちばん上に見えているクリップ */
function hitAt(fx, fy, ar) {
  var t = S.t.edit, L = layers(t);
  for (var i = 0; i < L.length; i++) {
    var r = alone(L[i], ar, t), px = Math.floor(fx * r.w), py = Math.floor(fy * r.h);
    if (px < 0 || py < 0 || px >= r.w || py >= r.h) continue;
    var a = r.x.getImageData(px, py, 1, 1).data[3];
    if (a > 12) return L[i];
  }
  return null;
}
/** クリップの見えている範囲（0〜1 の割合：[左, 上, 幅, 高さ]）。見えなければ null */
function boundsOf(c, ar) {
  var r = alone(c, ar, S.t.edit), d = r.x.getImageData(0, 0, r.w, r.h).data, x0 = r.w, y0 = r.h, x1 = -1, y1 = -1;
  for (var j = 0; j < r.h; j++) for (var i = 0; i < r.w; i++) if (d[(j * r.w + i) * 4 + 3] > 12) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  if (x1 < 0) return null;
  return [x0 / r.w, y0 / r.h, (x1 - x0 + 1) / r.w, (y1 - y0 + 1) / r.h];
}
function selClip() { var c = C(S.sel[0]); return editable(c) && S.t.edit >= c.start - 1e-9 && S.t.edit < cEnd(c) ? c : null; }
/** 押した位置を、絵の映っている範囲の中の割合に */
function fracOf(cv, e) { var b = contentBox(cv), r = cv.getBoundingClientRect(), k = r.width / Math.max(1, cv.offsetWidth), ox = (b[0] - cv.offsetLeft) * k, oy = (b[1] - cv.offsetTop) * k; return { fx: (e.clientX - r.left - ox) / (b[2] * k), fy: (e.clientY - r.top - oy) / (b[3] * k), bw: b[2] * k, bh: b[3] * k, left: r.left + ox, top: r.top + oy }; }

/* 選んでいるクリップの枠（重ねた canvas に描く） */
function drawSel() {
  if (!onPage() || E.playing || ED) return;
  var c = selClip(); if (!c) return;
  [].forEach.call(document.querySelectorAll('canvas[data-progtop]'), function (o) {
    var base = o.previousElementSibling; if (!base || !base.hasAttribute('data-prog')) return;
    var b = boundsOf(c, base.width / base.height); if (!b) return;
    var x = o.getContext('2d'), W = o.width, H = o.height, d = window.devicePixelRatio || 1;
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.lineWidth = Math.max(1, d); x.setLineDash([4 * d, 3 * d]);
    x.strokeStyle = 'rgba(0,0,0,.6)'; x.strokeRect(Math.round(b[0] * W) + .5, Math.round(b[1] * H) + .5, Math.round(b[2] * W), Math.round(b[3] * H));
    x.lineDashOffset = 3.5 * d; x.strokeStyle = '#4aa3ff'; x.strokeRect(Math.round(b[0] * W) + .5, Math.round(b[1] * H) + .5, Math.round(b[2] * W), Math.round(b[3] * H));
    x.restore();
  });
}

/* ---------- テロップの文字をプレビューの上で直す ---------- */
var ED = null;
function closeEditor(keep) {
  if (!ED) return; var e = ED; ED = null; removeEventListener('pointerdown', e.out, true);
  if (!keep) { e.c.label = e.old; }
  e.ta.remove(); changed();
}
function openEditor(c, cv, e) {
  closeEditor(true);
  var f = fracOf(cv, e), b = boundsOf(c, cv.width / cv.height) || [0.3, 0.45, 0.4, 0.1];
  mark();
  var ta = document.createElement('textarea'); ta.className = 'cvted'; ta.value = c.label || ''; ta.setAttribute('aria-label', 'テロップの文字');
  var fs = Math.max(12, Math.min(48, (c.fsz || 59) / 1080 * f.bh));
  ta.style.cssText = 'left:' + (f.left + b[0] * f.bw - 6) + 'px;top:' + (f.top + b[1] * f.bh - 6) + 'px;min-width:' + Math.max(120, b[2] * f.bw + 12) + 'px;min-height:' + (b[3] * f.bh + 12) + 'px;font-size:' + fs + 'px';
  document.body.appendChild(ta);
  ED = { c: c, ta: ta, old: c.label || '' };
  ta.addEventListener('input', function () { c.label = ta.value; saveP(); redrawProg(); });
  ta.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); closeEditor(false); }
    else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); closeEditor(true); }
  });
  ED.out = function (ev) { if (ev.target !== ta) closeEditor(true); };
  addEventListener('pointerdown', ED.out, true);
  ta.focus(); ta.select();
}

/* ---------- 押す・ドラッグ ---------- */
var LAST = { id: null, t: 0 };
function onDown(e) {
  if (!onPage() || e.button !== 0 || S.trSel || ED) return;
  var cv = e.target.closest && e.target.closest('canvas[data-prog]'); if (!cv) return;
  var f = fracOf(cv, e); if (f.fx < 0 || f.fy < 0 || f.fx > 1 || f.fy > 1) return;
  var c = hitAt(f.fx, f.fy, cv.width / cv.height);
  if (!c || !editable(c)) return;
  e.preventDefault();
  /* 同じテロップを続けて 2 回押したら、文字を直す（1 回目で画面を描き直すので dblclick は使わない） */
  var now = Date.now(), dbl = LAST.id === c.id && now - LAST.t < 450; LAST = { id: c.id, t: now };
  if (dbl && c.type === 'title' && c.st !== 'shape') { LAST = { id: null, t: 0 }; openEditor(c, document.querySelector('canvas[data-prog]') || cv, e); return; }
  if (S.sel[0] !== c.id) { S.sel = selIds(c.id); draw(); }
  var x0 = propVal(c, 'x'), y0 = propVal(c, 'y'), sx = e.clientX, sy = e.clientY, moved = false;
  var mv = function (ev) {
    var dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!moved) { if (Math.abs(dx) + Math.abs(dy) < 4) return; moved = true; mark(); document.body.classList.add('cvmove'); }
    if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    setProp(c.id, 'x', +(x0 + dx / f.bw * 100).toFixed(2)); setProp(c.id, 'y', +(y0 + dy / f.bh * 100).toFixed(2));
  };
  var up = function () { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.classList.remove('cvmove'); if (moved) changed(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
/* 上に乗ったら、動かせるものの上では手の形のカーソル */
var HOV = 0;
function onMove(e) {
  if (!onPage() || e.buttons || ED) return;
  var cv = e.target.closest && e.target.closest('canvas[data-prog]'); if (!cv) return;
  if (HOV) return; HOV = requestAnimationFrame(function () {
    HOV = 0; var f = fracOf(cv, e), c = f.fx >= 0 && f.fy >= 0 && f.fx <= 1 && f.fy <= 1 ? hitAt(f.fx, f.fy, cv.width / cv.height) : null;
    cv.style.cursor = c && editable(c) && !S.trSel ? 'move' : '';
  });
}

export function init() {
  AFTER.push(drawSel);
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
}
