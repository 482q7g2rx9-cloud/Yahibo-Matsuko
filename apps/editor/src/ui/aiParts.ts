// @ts-nocheck
/* ================================================================
   AI 機能の部品（デスクトップ版・ブラウザ版）：環境設定の「AI 機能」の欄と、インストールされているかの確認
   部品は src-tauri の ai.rs がインストール・削除する（ダウンロード → SHA-256 の確認 → ai/<部品>/ に置く）
   ================================================================ */
import { aiHost } from './webAi';
import { toast } from './menus';
import { btn, h } from './util';

/** 一覧（null はまだ読んでいない）と、インストール中の進み具合 */
export var AI = { list: null, job: {}, queue: [] };
var hook = null;
export function onAiChange(f) { hook = f; }
export function aiRefresh() {
  var H = aiHost(); if (!H || !H.ai) return Promise.resolve();
  return H.ai.list().then(function (L) { AI.list = L || []; if (hook) hook(); }).catch(function () { AI.list = []; });
}
/** 解析の記録（結果の ai：モデル・設定・時刻）を 1 行にする。インスペクタ・エフェクトコントロールの「解析」の行 */
export function aiRecord(ai) {
  if (!ai || !ai.model) return '';
  var st = ai.settings || {}, d = new Date((+ai.at || 0) * 1000), pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var parts = [ai.model];
  if (st.fps) parts.push(Math.round(st.fps * 100) / 100 + 'fps');
  if (st.lang) parts.push(st.lang === 'auto' ? '言語：自動' : '言語：' + st.lang);
  if (st.gpu != null) parts.push(st.gpu ? 'GPU' : 'CPU');
  if (+ai.at) parts.push(d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()));
  return '<div class="fg"><span>解析</span><span class="mu" style="min-width:0;overflow-wrap:anywhere">' + h(parts.join('・')) + '</span></div>';
}
export function aiHas(id) { return !!(AI.list && AI.list.some(function (x) { return x.id === id && x.installed; })); }
function mb(n) { return n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB'; }

/** 環境設定の欄 */
export function aiPrefs() {
  var H = aiHost(); if (!H || !H.ai) return '<p class="mu">このブラウザでは AI 機能を使えません</p>';
  if (!AI.list) { aiRefresh(); return '<p class="mu">読み込み中…</p>'; }
  var row = function (x) {
      var j = AI.job[x.id], need = x.needs.filter(function (n) { return !aiHas(n); }), name = function (id) { var y = AI.list.filter(function (z) { return z.id === id; })[0]; return y ? y.name : id; };
      var act = !x.available ? '<span class="mu">この PC では使えません</span>' :
        j != null ? '<span class="row" style="gap:8px;min-width:200px"><span class="prog" style="flex:1"><i style="width:' + Math.round(j * 100) + '%"></i></span>' + btn('中止', 'aiCancel', x.id, 's') + '</span>' :
        x.installed ? '<span class="row" style="gap:8px"><span class="t-ok">インストール済み</span>' + btn('削除', 'aiRemove', x.id, 's') + '</span>' :
        need.length ? '<span class="mu">先に「' + h(name(need[0])) + '」をインストールしてください</span>' : btn('インストール（' + mb(x.size) + '）', 'aiInstall', x.id, 's');
      return '<div class="airow"><span><b style="font-weight:500">' + h(x.name) + '</b><br><span class="mu">' + h(x.desc) + '</span></span><span>' + act + '</span></div>';
    };
  /* 種類ごとに分けて並べる */
  var used = {}, out = CATS.map(function (g) {
    var L = AI.list.filter(function (x) { return g[1].indexOf(x.id) >= 0; }); L.forEach(function (x) { used[x.id] = 1; });
    return L.length ? '<div class="pgrp">' + g[0] + '</div>' + L.map(row).join('') : '';
  }).join('');
  var rest = AI.list.filter(function (x) { return !used[x.id]; });
  /* まだインストールしていないものを、まとめてインストール（必要なものから順に） */
  var todo = AI.list.filter(function (x) { return x.available && !x.installed && BIG.indexOf(x.id) < 0; }), busy = Object.keys(AI.job).length || AI.queue.length;
  var all = todo.length ? '<div class="row" style="justify-content:flex-end;margin:4px 0 2px">' + (busy ? btn('一括ダウンロードを中止', 'aiCancelAll', '', 's') : btn('一括ダウンロード（' + mb(todo.reduce(function (a, x) { return a + x.size; }, 0)) + '）', 'aiInstallAll', '', 's')) + '</div>' : '';
  return '<p class="mu" style="margin:0 0 6px">AIによる支援機能を追加します。AIは' + (H.web ? 'このブラウザ' : 'PC') + 'の中だけで動作し、外部にデータが送信されることはありません。</p>' + all + out + (rest.length ? '<div class="pgrp">その他</div>' + rest.map(row).join('') : '');
}
/** 種類（並べる順） */
var CATS = [['実行環境', ['ort']], ['トラッキング', ['vit']], ['人物の切り抜き', ['hseg']], ['顔', ['yunet']], ['物体検出', ['yolox_nano', 'yolox_tiny', 'yolox_s']], ['文字起こし', ['w_tiny', 'w_base', 'w_small', 'w_medium', 'w_turbo']]];
/** 大きいので一括ダウンロードには含めないもの */
var BIG = ['w_medium', 'w_turbo'];
export function aiInstall(id) { var H = aiHost(); if (!H) return; AI.job[id] = 0; if (hook) hook(); H.ai.install(id).catch(function (e) { delete AI.job[id]; toast(String(e)); if (hook) hook(); }); }
export function aiCancel(id) { var H = aiHost(); if (H) H.ai.cancel(id); }
/** 一括ダウンロード：必要なもの（ONNX Runtime）を先に、1 つずつ順に */
export function aiInstallAll() {
  if (!AI.list) return;
  var todo = AI.list.filter(function (x) { return x.available && !x.installed && AI.job[x.id] == null && BIG.indexOf(x.id) < 0; });
  todo.sort(function (a, b) { return a.needs.length - b.needs.length; });
  AI.queue = todo.map(function (x) { return x.id; });
  next();
}
export function aiCancelAll() { AI.queue = []; Object.keys(AI.job).forEach(aiCancel); if (hook) hook(); }
function next() { var id = AI.queue.shift(); if (id) aiInstall(id); else if (hook) hook(); }
export function aiRemove(id) { var H = aiHost(); if (!H) return; H.ai.remove(id).then(function () { toast('削除しました'); return aiRefresh(); }).catch(function (e) { toast(String(e)); }); }

export function init() {
  var H = aiHost(); if (!H || !H.ai) return;
  H.ai.onJob(function (e) {
    if (e.state === 'progress') { AI.job[e.id] = e.p; if (hook) hook(); return; }
    delete AI.job[e.id];
    if (e.state === 'done') { if (!AI.queue.length) toast('インストールしました'); }
    else { AI.queue = []; toast(String(e.data && e.data.message || 'インストールできませんでした')); }
    /* 一括ダウンロード中なら次へ（一覧を読み直してから） */
    aiRefresh().then(function () { if (AI.queue.length) next(); });
  });
  aiRefresh();
}
