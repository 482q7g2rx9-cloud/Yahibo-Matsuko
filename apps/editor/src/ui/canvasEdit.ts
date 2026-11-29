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
import { TITLE_FONTS, TITLE_PRESETS, fontById, titleFont } from './titleStyles';
import { relabel, runAt, setRun } from './richText';
import { closePicker } from './colorPicker';

var SW = 640, SC = null;
function scratch(w, h) { SC = SC || document.createElement('canvas'); if (SC.width !== w || SC.height !== h) { SC.width = w; SC.height = h; } var x = SC.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); return x; }
function onPage() { return S.page === 'edit' || S.page === 'fx'; }
function editable(c) { return c && (c.type === 'media' || c.type === 'title' && c.st !== 'credit') && !locked(c); }

/** 時刻 t に見えているクリップ（上に重なっているものから） */
function layers(t) {
  var out = [];
  vTracks().forEach(function (tr) { if (tr.hide) return; P.clips.forEach(function (c) { if (c.tr === tr.id && t >= c.start - 1e-9 && t < cEnd(c) && (c.type === 'media' || c.type === 'title')) out.push(c); }); });
  return out;
}
/** クリップだけを小さな絵に描いて、不透明度（1 画素 1 バイト）を返す。
    同じ状態（クリップの値・時刻・画面の比）なら覚えておいた結果を使う（ポインターを動かすたび・描き直すたびに描かない） */
var AC = new Map();
function alphaOf(c, ar, t) {
  var key = ar.toFixed(4) + '|' + t.toFixed(3) + '|' + JSON.stringify(c);
  var hit = AC.get(key); if (hit) return hit;
  var w = SW, h = Math.max(1, Math.round(SW / ar)), x = scratch(w, h);
  if (c.type === 'title') drawTitleClip(x, w, h, c, t); else drawClip(x, w, h, c, t);
  var d = x.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
  for (var i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  var r = { w: w, h: h, a: a, b: null };
  AC.set(key, r); if (AC.size > 24) AC.delete(AC.keys().next().value);
  return r;
}
/** 押した所（0〜1 の割合）にいちばん上に見えているクリップ。
    テロップ・図形は選択の枠の中ならどこでも当たる（文字のすき間も）。映像・画像は透明でない所 */
function hitAt(fx, fy, ar, cw, ch) {
  var t = S.t.edit, L = layers(t);
  for (var i = 0; i < L.length; i++) {
    if (L[i].type === 'title') { var g = geomOf(L[i], ar, cw || 640, ch || 360); if (g && inPoly(fx, fy, [0, 2, 4, 6].map(function (k) { return g.pts[k]; }), ar)) return L[i]; continue; }
    var r = alphaOf(L[i], ar, t), px = Math.floor(fx * r.w), py = Math.floor(fy * r.h);
    if (px < 0 || py < 0 || px >= r.w || py >= r.h) continue;
    if (r.a[py * r.w + px] > 12) return L[i];
  }
  return null;
}
/** 点が多角形（回した枠）の中か（横は ar 倍して比べる） */
function inPoly(fx, fy, P, ar) {
  var inside = false, x = fx * ar, y = fy;
  for (var i = 0, j = P.length - 1; i < P.length; j = i++) {
    var xi = P[i][0] * ar, yi = P[i][1], xj = P[j][0] * ar, yj = P[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** クリップの見えている範囲（0〜1 の割合：[左, 上, 幅, 高さ]）。見えなければ null（覚えておく） */
function boundsOf(c, ar) {
  var r = alphaOf(c, ar, S.t.edit); if (r.b !== null) return r.b || null;
  var x0 = r.w, y0 = r.h, x1 = -1, y1 = -1;
  for (var j = 0; j < r.h; j++) { var row = j * r.w; for (var i = 0; i < r.w; i++) if (r.a[row + i] > 12) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; } }
  r.b = x1 < 0 ? 0 : [x0 / r.w, y0 / r.h, (x1 - x0 + 1) / r.w, (y1 - y0 + 1) / r.h];
  return r.b || null;
}
function selClip() { var c = C(S.sel[0]); return editable(c) && S.t.edit >= c.start - 1e-9 && S.t.edit < cEnd(c) ? c : null; }
/** 押した位置を、絵の映っている範囲の中の割合に */
function fracOf(cv, e) { var b = contentBox(cv), r = cv.getBoundingClientRect(), k = r.width / Math.max(1, cv.offsetWidth), ox = (b[0] - cv.offsetLeft) * k, oy = (b[1] - cv.offsetTop) * k; return { fx: (e.clientX - r.left - ox) / (b[2] * k), fy: (e.clientY - r.top - oy) / (b[3] * k), bw: b[2] * k, bh: b[3] * k, left: r.left + ox, top: r.top + oy }; }

/* ---------- 選んでいるクリップの枠とつまみ ----------
   枠は回転する前の形の範囲を、クリップの回転に合わせて回したもの。四隅と辺の真ん中のつまみで拡大・縮小、
   上へ伸びた線の先のつまみで回転、真ん中の丸で移動。座標は絵の映っている範囲の割合（横は ar 倍して回す） */
var GEO = null;
function geomOf(c, ar, cw, ch) {
  var t = S.t.edit, kf = c.kf ? Object.assign({}, c.kf) : null; if (kf) delete kf.rot;
  var flat = Object.assign({}, c, { rot: 0, kf: kf });
  var b = boundsOf(flat, ar); if (!b) return null;
  var px = 0.5 + propVal(c, 'x') / 100, py = 0.5 + propVal(c, 'y') / 100, a = propVal(c, 'rot') * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  var rot = function (fx, fy) { var ux = (fx - px) * ar, uy = fy - py; return [px + (ux * co - uy * si) / ar, py + ux * si + uy * co]; };
  /* 枠は絵から 6px 離す（画面の大きさ cw×ch で） */
  var gx = 6 / Math.max(1, cw), gy = 6 / Math.max(1, ch), x0 = b[0] - gx, y0 = b[1] - gy, x1 = b[0] + b[2] + gx, y1 = b[1] + b[3] + gy, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  var pts = [[x0, y0], [mx, y0], [x1, y0], [x1, my], [x1, y1], [mx, y1], [x0, y1], [x0, my]].map(function (q) { return rot(q[0], q[1]); });
  /* 回転のつまみ：真ん中から上へ、枠の高さの 3 分の 1（少なくとも 48px。回転に合わせて回す） */
  var rh = rot(mx, my - Math.max((y1 - y0) / 3, 48 / Math.max(1, ch)));
  return { id: c.id, ar: ar, piv: [px, py], ctr: rot(mx, my), pts: pts, rh: rh, a: a };
}
function toPx(q, o) { return [q[0] * o.width, q[1] * o.height]; }
function drawSel() {
  GEO = null;
  if (!onPage() || E.playing) return;
  var c = selClip(); if (!c) return;
  [].forEach.call(document.querySelectorAll('canvas[data-progtop]'), function (o) {
    var base = o.previousElementSibling; if (!base || !base.hasAttribute('data-prog')) return;
    /* 画面の拡大（CSS の zoom）を含めた、実際の大きさ（px） */
    var cb = contentBox(base), zk = base.getBoundingClientRect().width / Math.max(1, base.offsetWidth), g = geomOf(c, base.width / base.height, cb[2] * zk, cb[3] * zk); if (!g) return; GEO = g;
    var x = o.getContext('2d'), d = window.devicePixelRatio || 1, P = g.pts.map(function (q) { return toPx(q, o); }), C0 = toPx(g.ctr, o), R = toPx(g.rh, o);
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
    var line = function (fn) { x.beginPath(); fn(); x.lineWidth = 3 * d; x.strokeStyle = 'rgba(0,0,0,.35)'; x.stroke(); x.lineWidth = 1.25 * d; x.strokeStyle = '#fff'; x.stroke(); };
    line(function () { [0, 2, 4, 6].forEach(function (i, k) { if (k) x.lineTo(P[i][0], P[i][1]); else x.moveTo(P[i][0], P[i][1]); }); x.closePath(); });
    line(function () { x.moveTo(C0[0], C0[1]); x.lineTo(R[0], R[1]); });
    var dot = function (q, r) { x.beginPath(); x.arc(q[0], q[1], r * d, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 1.5 * d; x.strokeStyle = '#2f6f73'; x.stroke(); };
    P.forEach(function (q) { dot(q, 5); }); dot(R, 5); dot(C0, 7);
    x.restore();
  });
}
/** 押した所にあるつまみ：'s0'〜's7'（拡大・縮小）、'r'（回転）、'm'（真ん中の丸：移動）。なければ null */
function handleAt(f) {
  var g = GEO; if (!g) return null;
  var near = function (q, r) { return Math.hypot((f.fx - q[0]) * f.bw, (f.fy - q[1]) * f.bh) <= r; };
  if (near(g.rh, 9)) return 'r';
  for (var i = 0; i < 8; i++) if (near(g.pts[i], 9)) return 's' + i;
  if (near(g.ctr, 10)) return 'm';
  return null;
}
var CURS = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];

/* ---------- テロップの文字をプレビューの上で直す ---------- */
var ED = null;
function closeEditor(keep) {
  if (!ED) return; var e = ED; ED = null; removeEventListener('pointerdown', e.out, true); closePicker(); if (e.bar) e.bar.remove();
  if (!keep) { e.c.label = e.old; if (e.oldRuns) e.c.runs = e.oldRuns; else delete e.c.runs; }
  e.ta.remove(); changed();
}
/* 画面の文字をそのまま直す：見えない入力欄（文字は透明、カーソルと選択の色だけ見える）を、
   プレビューの文字と同じフォント・大きさ・行の高さ・揃えで重ね、打った文字はプレビューの描き直しで見せる */
function openEditor(c, cv, e) {
  closeEditor(true);
  var f = fracOf(cv, e), ar = cv.width / cv.height;
  var kf = c.kf ? Object.assign({}, c.kf) : null; if (kf) delete kf.rot;
  var b = boundsOf(Object.assign({}, c, { rot: 0, kf: kf }), ar) || [0.4, 0.45, 0.2, 0.1];
  mark();
  var sc = Math.max(0.01, propVal(c, 'scale') / 100), rot = propVal(c, 'rot');
  var fsz = c.fsz || { '小': .042, '中': .055, '大': .075 }[c.sz || '中'] * 1080 || 59, k = f.bh / 1080 * sc;
  var fs = fsz * k, lh = fs * ((c.lh || 135) / 100), lines = String(c.label || '').split('\n').length;
  var al = c.align || (c.st === 'credit' || c.st === 'sub' || c.st === 'center' ? 'center' : 'left');
  /* 揃えの基準：左揃えは文字の左端、右揃えは右端、中央は真ん中。縦は文字のまとまりの真ん中 */
  var bx = f.left + b[0] * f.bw, bw = b[2] * f.bw, cyy = f.top + (b[1] + b[3] / 2) * f.bh, W = Math.max(bw + 4 * fs, f.bw * 1.2);
  var left = al === 'left' ? bx : al === 'right' ? bx + bw - W : bx + bw / 2 - W / 2, top = cyy - lh * lines / 2;
  var px = f.left + (0.5 + propVal(c, 'x') / 100) * f.bw, py = f.top + (0.5 + propVal(c, 'y') / 100) * f.bh;
  var ta = document.createElement('textarea'); ta.className = 'cvted'; ta.value = c.label || ''; ta.setAttribute('aria-label', 'テロップの文字'); ta.spellcheck = false; ta.wrap = 'off';
  ta.style.cssText = 'left:' + left + 'px;top:' + top + 'px;width:' + W + 'px;height:' + (lh * lines) + 'px;font:' + titleFont(c.font, c.weight, fs) + ';line-height:' + lh + 'px;text-align:' + al +
    ';letter-spacing:' + ((c.ls || 0) * k) + 'px;transform-origin:' + (px - left) + 'px ' + (py - top) + 'px;transform:rotate(' + rot + 'deg);caret-color:' + (c.look && typeof c.look.fill === 'string' && c.look.fill.toLowerCase() !== '#ffffff' ? c.look.fill : '#4aa3ff');
  document.body.appendChild(ta);
  ED = { c: c, ta: ta, old: c.label || '', oldRuns: c.runs ? JSON.parse(JSON.stringify(c.runs)) : null, sel: null };
  ta.addEventListener('input', function () { relabel(c, ta.value); ta.style.height = lh * ta.value.split('\n').length + 'px'; saveP(); redrawProg(); syncBar(); });
  /* 文字の一部を選ぶと、その部分の見た目を変える小さなバーを出す */
  ['select', 'keyup', 'mouseup'].forEach(function (ev) { ta.addEventListener(ev, function () { setTimeout(syncBar, 0); }); });
  ta.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); closeEditor(false); }
    else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); closeEditor(true); }
  });
  ED.out = function (ev) { if (ev.target !== ta && !(ev.target.closest && ev.target.closest('.rtbar,.cpkpop'))) closeEditor(true); };
  addEventListener('pointerdown', ED.out, true);
  redrawProg();
  ta.focus(); ta.select();
}

/* ---------- 文字の一部の見た目のバー ----------
   色・フォント・太さ・大きさ・スタイル（ふち・影など）を、選んだ文字だけに付ける。「戻す」で全体と同じ見た目に */
function syncBar() {
  if (!ED) return; var ta = ED.ta, s = ta.selectionStart, e = ta.selectionEnd;
  if (document.activeElement === ta) ED.sel = s !== e ? [s, e] : null;
  if (!ED.sel) { if (ED.bar) { ED.bar.remove(); ED.bar = null; } return; }
  var c = ED.c, st = runAt(c, ED.sel[0]);
  var bar = ED.bar; if (!bar) { bar = ED.bar = document.createElement('div'); bar.className = 'rtbar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '選んだ文字の見た目'); document.body.appendChild(bar); bar.addEventListener('change', onBar); bar.addEventListener('click', onBar); }
  var fill = st.fill || (c.look && typeof c.look.fill === 'string' ? c.look.fill : '#ffffff'), opt = function (v, l, cur) { return '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + l + '</option>'; };
  bar.innerHTML = '<button class="cpk rtc" aria-label="選んだ文字の色" title="色" style="background:' + fill + '"></button>' +
    '<select class="inp" data-rt="font" aria-label="フォント">' + opt('', 'フォント', st.font || '') + TITLE_FONTS.map(function (f) { return opt(f.id, f.name.replace(/（.*）/, ''), st.font || ''); }).join('') + '</select>' +
    '<select class="inp" data-rt="weight" aria-label="太さ">' + opt('', '太さ', st.weight || '') + [[400, '細め'], [700, '標準'], [900, '極太']].map(function (w) { return opt(w[0], w[1], st.weight || ''); }).join('') + '</select>' +
    '<select class="inp" data-rt="size" aria-label="大きさ">' + [50, 75, 100, 125, 150, 200, 300].map(function (z) { return opt(z, z + '%', st.size || 100); }).join('') + '</select>' +
    '<select class="inp" data-rt="look" aria-label="スタイル">' + opt('', 'スタイル', st.lookId || '') + TITLE_PRESETS.map(function (p) { return opt(p.id, p.name, st.lookId || ''); }).join('') + '</select>' +
    '<button class="b s" data-rt="reset" aria-label="選んだ文字を全体と同じ見た目に戻す">戻す</button>';
  var cb = bar.querySelector('.rtc');
  cb._get = function () { return runAt(ED.c, ED.sel[0]).fill || fill; };
  cb._set = function (v) { applyRun({ fill: v }, true); };
  cb.dataset.cpk = ''; cb.dataset.v = fill;
  /* 位置：入力欄の上（画面からはみ出さない） */
  var r = ta.getBoundingClientRect(), bw = bar.offsetWidth, bh = bar.offsetHeight;
  bar.style.left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2)) + 'px';
  bar.style.top = (r.top - bh - 44 > 8 ? r.top - bh - 44 : r.bottom + 12) + 'px';
}
/** 選んだ文字に見た目を付ける（live：色選びの途中。元に戻すの記録は編集の始めの 1 回だけ） */
function applyRun(patch, live) {
  if (!ED || !ED.sel) return; var c = ED.c;
  setRun(c, ED.sel[0], ED.sel[1], patch); saveP(); redrawProg();
  if (!live) { ED.ta.focus(); ED.ta.setSelectionRange(ED.sel[0], ED.sel[1]); syncBar(); }
}
function onBar(e) {
  var t = e.target, k = t.dataset && t.dataset.rt; if (!k) return;
  if (e.type === 'click' && k !== 'reset') return;
  if (k === 'reset') return applyRun(null);
  var v = t.value;
  if (k === 'font') { var pf = { font: v || null }; if (v && fontById(v).weight) pf.weight = null; applyRun(pf); }
  else if (k === 'weight') applyRun({ weight: v ? +v : null });
  else if (k === 'size') applyRun({ size: +v === 100 ? null : +v });
  else if (k === 'look') { var pr = TITLE_PRESETS.filter(function (p) { return p.id === v; })[0]; applyRun(pr ? { look: JSON.parse(JSON.stringify(pr.look)), lookId: pr.id, fill: null } : { look: null, lookId: null }); }
}

/* ---------- 押す・ドラッグ ---------- */
var LAST = { id: null, t: 0 };
function dragHandle(c, hd, f, e) {
  var g = GEO, piv = [f.left + g.piv[0] * f.bw, f.top + g.piv[1] * f.bh], s0 = propVal(c, 'scale'), r0 = propVal(c, 'rot');
  var d0 = Math.max(1, Math.hypot(e.clientX - piv[0], e.clientY - piv[1])), a0 = Math.atan2(e.clientY - piv[1], e.clientX - piv[0]), moved = false;
  var mv = function (ev) {
    if (!moved) { moved = true; mark(); document.body.style.cursor = hd === 'r' ? 'grabbing' : CURS[+hd.slice(1)]; }
    if (hd === 'r') {
      var da = (Math.atan2(ev.clientY - piv[1], ev.clientX - piv[0]) - a0) * 180 / Math.PI, r = r0 + da;
      r = ((r + 180) % 360 + 360) % 360 - 180; if (ev.shiftKey) r = Math.round(r / 15) * 15;
      setProp(c.id, 'rot', +r.toFixed(1));
    } else {
      var k = Math.hypot(ev.clientX - piv[0], ev.clientY - piv[1]) / d0, sc = s0 * k; if (ev.shiftKey) sc = Math.round(sc / 5) * 5;
      setProp(c.id, 'scale', +Math.max(1, sc).toFixed(1));
    }
  };
  var up = function () { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.style.cursor = ''; if (moved) changed(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
function onDown(e) {
  if (!onPage() || e.button !== 0 || S.trSel || ED) return;
  var cv = e.target.closest && e.target.closest('canvas[data-prog]'); if (!cv) return;
  var f = fracOf(cv, e);
  /* つまみ：拡大・縮小と回転 */
  var hd = handleAt(f), sc0 = selClip();
  if (hd && sc0 && hd !== 'm') { e.preventDefault(); return dragHandle(sc0, hd, f, e); }
  if (f.fx < 0 || f.fy < 0 || f.fx > 1 || f.fy > 1) return;
  /* 上に重なっているものを先に選ぶ（選んでいるものの真ん中の丸が下にあっても） */
  var c = hitAt(f.fx, f.fy, cv.width / cv.height, f.bw, f.bh) || (hd === 'm' ? sc0 : null);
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
    HOV = 0; var f = fracOf(cv, e), hd = !S.trSel && handleAt(f);
    if (hd) { cv.style.cursor = hd === 'r' ? 'grab' : hd === 'm' ? 'move' : CURS[+hd.slice(1)]; return; }
    var c = f.fx >= 0 && f.fy >= 0 && f.fx <= 1 && f.fy <= 1 ? hitAt(f.fx, f.fy, cv.width / cv.height, f.bw, f.bh) : null;
    cv.style.cursor = c && editable(c) && !S.trSel ? 'move' : '';
  });
}

export function init() {
  AFTER.push(drawSel);
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
}
