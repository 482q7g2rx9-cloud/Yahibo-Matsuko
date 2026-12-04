// @ts-nocheck
/* ================================================================
   AI 機能の部品（デスクトップ版）：環境設定の「AI 機能」の欄と、インストールされているかの確認
   部品は src-tauri の ai.rs がインストール・削除する（ダウンロード → SHA-256 の確認 → ai/<部品>/ に置く）
   ================================================================ */
import { HOST } from './desktop';
import { toast } from './menus';
import { btn, h } from './util';

/** 一覧（null はまだ読んでいない）と、インストール中の進み具合 */
export var AI = { list: null, job: {} };
var hook = null;
export function onAiChange(f) { hook = f; }
export function aiRefresh() {
  if (!HOST || !HOST.ai) return Promise.resolve();
  return HOST.ai.list().then(function (L) { AI.list = L || []; if (hook) hook(); }).catch(function () { AI.list = []; });
}
export function aiHas(id) { return !!(AI.list && AI.list.some(function (x) { return x.id === id && x.installed; })); }
function mb(n) { return n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB'; }

/** 環境設定の欄 */
export function aiPrefs() {
  if (!HOST || !HOST.ai) return '<p class="mu">AI 機能はデスクトップ版で使えます</p>';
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
  return '<p class="mu" style="margin:0 0 6px">AIによる支援機能を追加します。AIはPCの中だけで動作し、外部にデータが送信されることはありません。</p>' + out + (rest.length ? '<div class="pgrp">その他</div>' + rest.map(row).join('') : '');
}
/** 種類（並べる順） */
var CATS = [['実行環境', ['ort']], ['トラッキング', ['vit']], ['物体検出', ['yolox_nano', 'yolox_tiny', 'yolox_s']]];
export function aiInstall(id) { if (!HOST) return; AI.job[id] = 0; if (hook) hook(); HOST.ai.install(id).catch(function (e) { delete AI.job[id]; toast(String(e)); if (hook) hook(); }); }
export function aiCancel(id) { if (HOST) HOST.ai.cancel(id); }
export function aiRemove(id) { if (!HOST) return; HOST.ai.remove(id).then(function () { toast('削除しました'); return aiRefresh(); }).catch(function (e) { toast(String(e)); }); }

export function init() {
  if (!HOST || !HOST.ai) return;
  HOST.ai.onJob(function (e) {
    if (e.state === 'progress') { AI.job[e.id] = e.p; if (hook) hook(); return; }
    delete AI.job[e.id];
    if (e.state === 'done') toast('インストールしました');
    else toast(String(e.data && e.data.message || 'インストールできませんでした'));
    aiRefresh();
  });
  aiRefresh();
}
