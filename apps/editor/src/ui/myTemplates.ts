// @ts-nocheck
/* ================================================================
   マイテンプレート（テロップ）：選んだテロップの今の状態（文字・フォント・スタイル・エフェクト・アニメーション・
   キーフレーム・位置など、置き場所と長さ以外すべて）を名前を付けて保存し、テロップタブから使う。
   保存先はこの PC（localStorage）。プロジェクトをまたいで使える。
   使うとき：テロップを選んでいればその見た目にする（文字と長さはそのまま）。選んでいなければ、再生ヘッドの位置に新しく置く
   ================================================================ */
import { S } from './state';
import { C, cEnd } from './project';
import { A, btn, h } from './util';
import { addTitle, locked } from './editOps';
import { drawTitleClip } from './engine';
import { changed, mark } from './store';
import { ask, toast } from './menus';
import { draw } from './render';

var KEY = 'matsuko.myTemplates';
/* 置き場所・長さ・つながりは、テンプレートに入れない */
var STRUCT = { id: 1, tr: 1, start: 1, in: 1, out: 1, link: 1, type: 1, m: 1 };

export function myTemplates() { try { var L = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(L) ? L : []; } catch (e) { return []; } }
function store(L) { try { localStorage.setItem(KEY, JSON.stringify(L)); return true; } catch (e) { toast('テンプレートを保存できませんでした（保存できる量を超えた可能性があります）'); return false; } }
function byId(id) { return myTemplates().filter(function (x) { return x.id === id; })[0]; }

/** テロップの今の状態（置き場所と長さ以外） */
function propsOf(c) { var o = {}; Object.keys(c).forEach(function (k) { if (!STRUCT[k]) o[k] = c[k]; }); return JSON.parse(JSON.stringify(o)); }

/** 一覧の小さな絵：テロップだけを描いて、文字のある範囲を切り出す */
function thumbOf(c) {
  var W = 640, H = 360, cv = document.createElement('canvas'); cv.width = W; cv.height = H; var x = cv.getContext('2d');
  var t = c.start + Math.min(Math.max(0.6, (cEnd(c) - c.start) / 2), cEnd(c) - c.start - 0.01);
  try { drawTitleClip(x, W, H, c, t); } catch (e) {}
  var d = x.getImageData(0, 0, W, H).data, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (var j = 0; j < H; j += 2) for (var i = 0; i < W; i += 2) if (d[(j * W + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  var out = document.createElement('canvas'); out.width = 192; out.height = 108; var o = out.getContext('2d'); o.fillStyle = '#0b0b0d'; o.fillRect(0, 0, 192, 108);
  if (x1 >= 0) {
    var pad = 12, bx = Math.max(0, x0 - pad), by = Math.max(0, y0 - pad), bw = Math.min(W, x1 + pad) - bx, bh = Math.min(H, y1 + pad) - by, k = Math.min(192 / bw, 108 / bh, 1.6);
    o.drawImage(cv, bx, by, bw, bh, (192 - bw * k) / 2, (108 - bh * k) / 2, bw * k, bh * k);
  }
  return out.toDataURL('image/png');
}

/* 名前を入れるダイアログ（OK で fn(名前)） */
export function nameDlg(title, value, okLabel, fn, max) {
  var d = document.getElementById('dlg');
  d.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h2 id="dlgT">' + h(title) + '</h2>' +
    '<input class="inp" id="tplName" aria-label="' + h(title) + '" maxlength="' + (max || 40) + '" style="width:100%;height:32px;margin:4px 0 16px" value="' + h(value) + '">' +
    '<div class="row" style="gap:8px;justify-content:flex-end">' + btn('キャンセル', 'dlgNo', '', 'sec') + btn(okLabel, 'dlgOk', '', 'pri') + '</div></div>';
  d.hidden = false;
  var inp = document.getElementById('tplName');
  ask.fn = function () { var v = inp.value.trim(); if (v) fn(v); };
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); d.hidden = true; var f = ask.fn; ask.fn = null; if (f) f(); } });
  inp.focus(); inp.select();
}

/** テンプレートを作る（右クリックの「テンプレートを作成」） */
export function createTemplate(cid) {
  var c = C(cid); if (!c || c.type !== 'title') return toast('テロップを選んでください');
  var def = c.st === 'shape' ? '図形' : String(c.label || 'テロップ').split('\n')[0].slice(0, 20);
  nameDlg('テンプレートを作成', def, '作成', function (name) {
    var L = myTemplates(); L.push({ id: 'tp' + Date.now().toString(36), name: name, thumb: thumbOf(c), props: propsOf(c), at: Date.now() });
    if (store(L)) { S.etab = 'text'; S.tcatClosed = S.tcatClosed || {}; S.tcatClosed.mine = false; draw(); toast('「' + name + '」をマイテンプレートに登録しました'); }
  });
}

/** テンプレートを使う */
function fillFrom(tp, c, withText) {
  Object.keys(c).forEach(function (k) { if (!STRUCT[k] && (withText || k !== 'label')) delete c[k]; });
  var p = JSON.parse(JSON.stringify(tp.props)); if (!withText) delete p.label;
  Object.keys(p).forEach(function (k) { if (!STRUCT[k]) c[k] = p[k]; });
}
/** タイムラインへドラッグして置く：トラック tr の時刻 t に、テンプレートどおりのテロップを置く */
export function placeTemplate(id, t, tr) {
  var tp = byId(id); if (!tp) return;
  addTitle(tp.props.st || 'center', t, tr); var c = C(S.sel[0]); if (c && c.type === 'title') { fillFrom(tp, c, true); changed(); }
}
export function templateName(id) { var tp = byId(id); return tp ? tp.name : ''; }
export function applyTemplate(id) {
  var tp = byId(id); if (!tp) return;
  var fill = function (c, withText) { fillFrom(tp, c, withText); };
  var L = S.sel.map(C).filter(function (c) { return c && c.type === 'title' && !locked(c); });
  if (L.length) { mark(); L.forEach(function (c) { fill(c, false); }); changed(); return toast('「' + tp.name + '」にしました'); }
  addTitle(tp.props.st || 'center', S.t.edit); var c = C(S.sel[0]); if (c && c.type === 'title') { fill(c, true); changed(); }
}
export function renameTemplate(id) {
  var tp = byId(id); if (!tp) return;
  nameDlg('名前を変更', tp.name, '変更', function (name) { var L = myTemplates(); L.forEach(function (x) { if (x.id === id) x.name = name; }); if (store(L)) draw(); });
}
export function deleteTemplate(id) {
  var tp = byId(id); if (!tp) return;
  ask('テンプレートを削除', '「' + tp.name + '」を削除します。使っているテロップは変わりません。', '削除', function () { store(myTemplates().filter(function (x) { return x.id !== id; })); draw(); });
}

/** テロップタブの一覧 */
export function myGallery() {
  var L = myTemplates();
  if (!L.length) return '<div class="mu" style="text-align:center;padding:12px 0">まだありません</div>';
  return '<div class="tsg" role="list">' + L.map(function (x) {
    return '<button class="tsl" role="listitem" data-tpl="' + x.id + '" title="' + h(x.name) + '" aria-label="' + h(x.name) + '"' + A('tMine', x.id) + '><span class="tsb"><img src="' + x.thumb + '" alt=""></span><span class="tsn">' + h(x.name) + '</span></button>';
  }).join('') + '</div>';
}
