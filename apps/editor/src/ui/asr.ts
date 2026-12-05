// @ts-nocheck
/* ================================================================
   文字起こし（段階 5・デスクトップ版）：クリップの右クリック「文字起こし…」
   - src-tauri の asr.rs が、クリップの範囲の音を whisper.cpp で文字にし、テロップに向く長さの行（素材の秒）にして返す
   - 出力：テロップ（字幕。新しいトラックに 1 行ずつ）・台本（台本ページの「文字起こし」のシーン。テロップと紐づける）
   - 台本アプリの台本を取り込んでいるときは、台本には出さない（控えの差分が崩れるため）
   ================================================================ */
import { C, M, P, cEnd, uid } from './project';
import { S } from './state';
import { HOST } from './desktop';
import { changed, mark } from './store';
import { toast } from './menus';
import { draw } from './render';
import { A, btn, h, tc } from './util';
import { aiHas } from './aiParts';
import { addTrack } from './editOps';
import { asrScript, links } from './scriptLink';
import { rowText } from '../core/link';

export var ASR = { job: null, cid: null };
export var ASR_MODELS = [['w_tiny', 'tiny'], ['w_base', 'base'], ['w_small', 'small'], ['w_medium', 'medium'], ['w_turbo', 'large-v3-turbo']];
var LANGS = [['auto', '自動'], ['ja', '日本語'], ['en', '英語']];

export function asrReady() { return !!(HOST && HOST.asr); }
/** 文字にできるクリップ（音のある素材） */
export function asrable(c) { var m = c && c.type === 'media' && M(c.m); return !!(m && m.path && (m.k === '映像' || m.k === '音声' || m.k === 'テイク')); }
function models() { return ASR_MODELS.filter(function (x) { return aiHas(x[0]); }); }
function model() { var L = models(); if (L.some(function (x) { return x[0] === S.asrModel; })) return S.asrModel;
  return L.some(function (x) { return x[0] === 'w_base'; }) ? 'w_base' : L.length ? L[0][0] : null; }
/** 台本アプリから取り込んだ台本があるか（あれば、台本には出さない） */
function foreignScript() { return !!P.script && !asrScript(); }

export function openAsr(cid) {
  var c = C(cid); if (!asrReady() || !asrable(c)) return;
  ASR.cid = cid; render();
}
export function closeAsr() { if (ASR.job) return; ASR.cid = null; var d = document.getElementById('dlg'); d.hidden = true; d.innerHTML = ''; }

function render() {
  var c = C(ASR.cid), d = document.getElementById('dlg'); if (!c) { closeAsr(); return; }
  var m = M(c.m), run = !!ASR.job, L = models(), cur = model(), fs = foreignScript();
  var title = S.asrTitle !== false, scr = !fs && !!S.asrScript;
  var row = function (k, v) { return '<div class="fg"><span>' + k + '</span>' + v + '</div>'; };
  var body = row('クリップ', '<span>' + h(m ? m.n : '') + '　' + tc(c.start) + '〜' + tc(cEnd(c)) + '</span>') +
    row('モデル', L.length ? '<select class="inp" data-in="asrModel" aria-label="文字起こしのモデル"' + (run ? ' disabled' : '') + '>' + L.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cur ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' : '<span class="row" style="gap:8px"><span class="mu">未インストール</span>' + btn('環境設定', 'asrPrefs', '', 's') + '</span>') +
    row('言語', '<select class="inp" data-in="asrLang" aria-label="言語"' + (run ? ' disabled' : '') + '>' + LANGS.map(function (x) { return '<option value="' + x[0] + '"' + ((S.asrLang || 'auto') === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>') +
    row('出力', '<span class="row" style="gap:14px;flex-wrap:wrap"><label class="row" style="gap:6px"><input type="checkbox" data-in="asrTitle"' + (title ? ' checked' : '') + (run ? ' disabled' : '') + '>テロップ（字幕）</label>' +
      '<label class="row" style="gap:6px"><input type="checkbox" data-in="asrScript"' + (scr ? ' checked' : '') + (run || fs ? ' disabled' : '') + '>台本</label>' + (fs ? '<span class="mu">台本アプリの台本があります</span>' : '') + '</span>') +
    (run ? '<div class="row" style="gap:12px;align-items:center;margin:10px 0 0"><div class="prog" style="flex:1;height:6px"><i data-asrbar style="width:' + Math.round(ASR.job.p * 100) + '%;height:6px"></i></div><span data-asrp class="t2" style="width:44px;text-align:right">' + Math.round(ASR.job.p * 100) + '%</span></div>' : '');
  d.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="asrT" style="min-width:420px"><h2 id="asrT">文字起こし</h2>' + body +
    '<div class="row" style="justify-content:flex-end;gap:8px;margin-top:14px">' + (run ? btn('中止', 'asrStop') : btn('閉じる', 'asrClose') + '<button class="b pri"' + A('asrGo') + (cur && (title || scr) ? '' : ' disabled') + '>文字にする</button>') + '</div></div>';
  d.hidden = false;
}

export function asrSet(k, v) {
  if (k === 'asrModel') S.asrModel = v; else if (k === 'asrLang') S.asrLang = v; else if (k === 'asrTitle') S.asrTitle = !!v; else if (k === 'asrScript') S.asrScript = !!v;
  render();
}

export function asrStart() {
  var c = C(ASR.cid), m = c && M(c.m), md = model(); if (!c || !m || !md || ASR.job) return;
  var id = uid('asr');
  ASR.job = { id: id, cid: c.id, p: 0, title: S.asrTitle !== false, script: !foreignScript() && !!S.asrScript };
  render();
  HOST.asr.start({ id: id, path: m.path, from: Math.max(0, c.in), to: c.out, model: md, lang: S.asrLang || 'auto' })
    .catch(function (e) { ASR.job = null; toast(String(e)); render(); });
}
export function asrCancel() { if (ASR.job && HOST) HOST.asr.cancel(ASR.job.id); }

function onJob(e) {
  var j = ASR.job; if (!j || e.id !== j.id) return;
  if (e.state === 'progress') {
    j.p = e.p; var b = document.querySelector('[data-asrbar]'), t = document.querySelector('[data-asrp]');
    if (b) b.style.width = Math.round(e.p * 100) + '%'; if (t) t.textContent = Math.round(e.p * 100) + '%'; return;
  }
  ASR.job = null;
  if (e.state === 'error') { toast(String(e.data && e.data.message || '文字にできませんでした')); render(); return; }
  var c = C(j.cid); if (!c) { closeAsr(); return; }
  var n = place(c, (e.data && e.data.lines) || [], j.title, j.script);
  closeAsr();
  toast(n ? n + ' 行を文字にしました' : '文字にできる声がありませんでした');
}

/** 行（素材の秒）を、タイムラインの時刻のテロップ・台本にする */
export function place(c, lines, title, script) {
  var L = [];
  lines.forEach(function (q) {
    var a = c.start + (q[0] - c.in), b = c.start + (q[1] - c.in), txt = String(q[2] || '').trim();
    a = Math.max(a, c.start); b = Math.min(b, cEnd(c));
    if (txt && b - a > 0.05) L.push({ a: a, b: b, text: txt });
  });
  /* 次の行と重ならないように */
  L.forEach(function (x, i) { var nx = L[i + 1]; if (nx && x.b > nx.a) x.b = Math.max(x.a + 0.1, nx.a); });
  if (!L.length) return 0;
  mark();
  var ids = [];
  if (title) {
    var tr = addTrack('v');
    L.forEach(function (x) { var t = { id: uid('c'), tr: tr.id, type: 'title', start: +x.a.toFixed(3), in: 0, out: +Math.max(0.2, x.b - x.a).toFixed(3), st: 'sub', label: x.text }; P.clips.push(t); ids.push(t.id); });
  }
  if (script) toScript(c, L, ids);
  changed();
  return L.length;
}

/** 台本ページに「文字起こし」のシーンを足す（文字起こしの台本がなければ作る）。テロップを作ったときは、行と紐づける */
function toScript(c, L, ids) {
  var m = M(c.m), now = new Date().toISOString();
  var s = P.script || (P.script = { projectId: 'asr-' + uid('p'), title: '文字起こし', exportSeq: 0, importedAt: now, scenes: [], rows: [] });
  s.exportSeq = (s.exportSeq || 0) + 1; s.importedAt = now;
  var so = s.scenes.reduce(function (a, x) { return Math.max(a, x.order || 0); }, 0) + 1, ro = s.rows.reduce(function (a, x) { return Math.max(a, x.order || 0); }, 0);
  var sc = { id: uid('sc'), order: so, title: (m ? m.n : 'クリップ') + '（' + tc(c.start) + '）' };
  s.scenes.push(sc);
  L.forEach(function (x, i) {
    var r = { id: uid('r'), sceneId: sc.id, order: ro + i + 1, rev: 1, time: tc(x.a), video: '', body: x.text };
    s.rows.push(r);
    if (ids[i]) links().push({ id: uid('lk'), clipId: ids[i], rowId: r.id, rev: 1, seen: rowText(r) });
  });
}

export function init() { if (asrReady()) HOST.asr.onJob(onJob); }
