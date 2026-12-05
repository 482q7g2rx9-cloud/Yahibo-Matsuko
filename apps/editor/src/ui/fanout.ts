// @ts-nocheck
/* ================================================================
   複数のテロップをまとめて編集する
   テロップを 2 つ以上選んでいるとき、インスペクタ・エフェクトコントロールなど（横のパネル）で
   代表のテロップ（primary）を変えると、変わった値をほかの選んだテロップにも写す。
   文字・開始・トラック・キーフレームなど、テロップごとに違うものは写さない。
   ================================================================ */
import { C } from './project';
import { S } from './state';
import { primary } from './editOps';

export var FAN = { snap: null, hold: false, noMark: false };
/* 写さない値 */
var SKIP = { id: 1, tr: 1, start: 1, in: 1, label: 1, runs: 1, kf: 1, link: 1, m: 1, type: 1 };

/** 選んでいるのが 2 つ以上のテロップだけなら、その並び */
export function multiTitles() {
  var L = (S.sel || []).map(C).filter(Boolean);
  return L.length > 1 && L.every(function (c) { return c.type === 'title'; }) ? L : null;
}

function take() { var c = primary(); FAN.snap = c ? { id: c.id, v: JSON.stringify(c) } : null; }

/** 代表のテロップで変わった値を、ほかの選んだテロップに写す（store.ts の saveP から呼ぶ） */
export function fanApply() {
  if (!FAN.snap || FAN.hold) return;
  var c = C(FAN.snap.id), L = multiTitles();
  if (!c || !L || L.indexOf(c) < 0) { FAN.snap = null; return; }
  var cur = JSON.stringify(c);
  if (cur === FAN.snap.v) return;
  var b = JSON.parse(FAN.snap.v), keys = {};
  Object.keys(b).concat(Object.keys(c)).forEach(function (k) { if (!SKIP[k] && JSON.stringify(b[k]) !== JSON.stringify(c[k])) keys[k] = 1; });
  L.forEach(function (t) {
    if (t === c) return;
    Object.keys(keys).forEach(function (k) { if (c[k] === undefined) delete t[k]; else t[k] = JSON.parse(JSON.stringify(c[k])); });
  });
  FAN.snap.v = cur;
}

/** 写し終えた（まとめて付けたあとなど）：今の代表の値から数え直す */
export function fanReset() { if (multiTitles()) take(); else FAN.snap = null; }

/* 横のパネル（と色選び）での操作の前に、代表の値を覚えておく。ほかの場所の操作では写さない */
function onEv(e) {
  var t = e.target, inP = t && t.closest && t.closest('.pn, .cpkpop');
  if (!inP) { fanApply(); FAN.snap = null; return; }
  if (!multiTitles()) { FAN.snap = null; return; }
  var c = primary();
  /* まだ写していない変更があれば（つまみを動かしている途中など）、覚え直さない */
  if (FAN.snap && c && FAN.snap.id === c.id && FAN.snap.v !== JSON.stringify(c)) return;
  take();
}

export function init() {
  ['pointerdown', 'keydown', 'input', 'change', 'focusin'].forEach(function (k) { document.addEventListener(k, onEv, true); });
}
