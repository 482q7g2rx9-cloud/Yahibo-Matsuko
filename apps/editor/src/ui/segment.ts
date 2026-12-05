// @ts-nocheck
/* ================================================================
   人物の切り抜き（段階 3・デスクトップ版）：エフェクト「人物の切り抜き」（unit 'seg'）
   - 作る：src-tauri の seg.rs が、クリップの範囲の素材から人物のマスクを作り、プロジェクトの cache/mask/ に置く（c.sg）
   - 掛け方 sgM：cut 背景を消す・blur 背景をぼかす・mono 背景を白黒・dark 背景を暗く。sgA 強さ、sgI 人物の側に掛ける
   - プレビュー：マスクのファイルを少しずつ（16 フレームずつ）読んで覚えておく。書き出しは export.rs の units_chain（"seg"）
   ================================================================ */
import { C, M, uid } from './project';
import { HOST } from './desktop';
import { E, clearFxCache, idleRedraw } from './engine';
import { changed, mark } from './store';
import { toast } from './menus';
import { draw } from './render';
import { aiHas } from './aiParts';
import { fpsNum } from './exporter';
import { ps } from './projectSettings';

export var SEG = { job: null };
export var SEG_MODES = [['blur', '背景をぼかす'], ['mono', '背景を白黒'], ['dark', '背景を暗く'], ['cut', '背景を消す']];

export function segReady() { return !!(HOST && HOST.seg); }

/** マスクを作る（クリップの範囲の素材） */
export function segStart(c) {
  if (!segReady()) return;
  if (SEG.job) return toast('人物を探しています');
  if (!aiHas('hseg')) return toast('PP-HumanSeg が未インストールです');
  var m = M(c.m); if (!m || !m.path) return toast('素材のファイルがありません');
  var id = uid('seg'), name = String(c.id).replace(/[^A-Za-z0-9_-]/g, '') + '_' + id.replace(/[^A-Za-z0-9]/g, '').slice(-8) + '.gray';
  SEG.job = { id: id, cid: c.id, p: 0 };
  /* 画像は 1 枚だけ */
  var pic = m.k === '画像';
  HOST.seg.start({ id: id, path: m.path, from: pic ? 0 : Math.max(0, c.in), to: pic ? 1 : c.out, fps: fpsNum(ps().fps), name: name })
    .then(function () { draw(); }).catch(function (e) { SEG.job = null; toast(String(e)); draw(); });
}
export function segCancel() { if (SEG.job && HOST) HOST.seg.cancel(SEG.job.id); }

function onJob(e) {
  var j = SEG.job; if (!j || e.id !== j.id) return;
  if (e.state === 'progress') { j.p = e.p; var b = document.querySelector('[data-segbar]'); if (b) b.style.width = Math.round(e.p * 100) + '%'; return; }
  SEG.job = null;
  if (e.state === 'error') { toast(String(e.data && e.data.message || '人物を探せませんでした')); draw(); return; }
  var c = C(j.cid); if (!c) { draw(); return; }
  mark(); c.sg = e.data; if (!c.sgM) c.sgM = 'blur';
  clearFxCache(); toast('人物のマスクを作りました'); changed();
}

/* ---------- プレビュー：マスクを読む ---------- */
var CH = 16, CACHE = new Map(), WAIT = {}, CVS = new Map();
function fileUrl(f) {
  var cur = HOST && HOST.project && HOST.project.current; if (!cur || !cur.dir) return null;
  var d = cur.dir, sep = d.indexOf('\\') >= 0 ? '\\' : '/';
  return HOST.media.url(d.replace(/[\\/]+$/, '') + sep + 'cache' + sep + 'mask' + sep + f);
}
function chunk(sg, k) {
  var key = sg.f + '#' + k, hit = CACHE.get(key);
  if (hit) { CACHE.delete(key); CACHE.set(key, hit); return hit; }
  if (WAIT[key]) return null;
  var url = fileUrl(sg.f); if (!url) return null;
  var fs = sg.w * sg.h, a = k * CH * fs, n = Math.min(CH, sg.n - k * CH); if (n <= 0) return null;
  WAIT[key] = 1;
  fetch(url, { headers: { Range: 'bytes=' + a + '-' + (a + n * fs - 1) } }).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer().then(function (b) { return { b: b, full: r.status === 200 }; }); })
    .then(function (o) { var u = new Uint8Array(o.b); if (o.full) u = u.subarray(a, a + n * fs);
      CACHE.set(key, u); while (CACHE.size > 40) CACHE.delete(CACHE.keys().next().value);
      delete WAIT[key]; clearFxCache(); idleRedraw(); })
    .catch(function () { setTimeout(function () { delete WAIT[key]; }, 3000); });
  return null;
}
/** クリップのその時刻のマスク（白で、透明度が人物らしさ）。まだ読めていなければ null */
export function segMask(c, lt, inv) {
  var sg = c && c.sg; if (!sg || !sg.f || !sg.n || !sg.w) return null;
  var i = Math.max(0, Math.min(sg.n - 1, Math.round((lt - (+sg.t0 || 0)) * (+sg.fps || 30)))), k = Math.floor(i / CH);
  var ck = sg.f + '|' + i + '|' + (inv ? 1 : 0), cv = CVS.get(ck); if (cv) return cv;
  var u = chunk(sg, k);
  /* 再生中は、次の分も読んでおく */
  if (E.playing && (i % CH) > CH / 2) chunk(sg, k + 1);
  if (!u) return null;
  var fs = sg.w * sg.h, off = (i - k * CH) * fs;
  cv = document.createElement('canvas'); cv.width = sg.w; cv.height = sg.h;
  var x = cv.getContext('2d'), im = x.createImageData(sg.w, sg.h), d = im.data;
  for (var p = 0; p < fs; p++) { var v = u[off + p]; d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = 255; d[p * 4 + 3] = inv ? 255 - v : v; }
  x.putImageData(im, 0, 0);
  CVS.set(ck, cv); while (CVS.size > 24) CVS.delete(CVS.keys().next().value);
  return cv;
}

export function init() {
  if (segReady()) HOST.seg.onJob(onJob);
}
