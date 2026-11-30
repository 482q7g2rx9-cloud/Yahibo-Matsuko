// @ts-nocheck
/* ================================================================
   進み具合の画面（プロジェクトファイルを開く・保存するときなど、時間のかかる作業）
   show(題名) → set(0〜1, 説明) → hide()。作業中は画面の操作を止める（#dlg を使う）
   ================================================================ */
import { h } from './util';

var ON = false, LAST = -1;
export function progressShow(title, text) {
  var d = document.getElementById('dlg');
  d.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="pgT" aria-busy="true"><h2 id="pgT">' + h(title) + '</h2>' +
    '<div class="row" style="gap:12px;align-items:center;margin:6px 0 10px"><div class="prog" style="flex:1;height:6px"><i data-pg style="width:0%;height:6px;transition:width .15s"></i></div><span data-pgp class="t2" style="width:44px;text-align:right;font-variant-numeric:tabular-nums">0%</span></div>' +
    '<p data-pgt class="mu" style="margin:0;min-height:1.5em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + h(text || '') + '</p></div>';
  d.hidden = false; ON = true; LAST = -1;
}
/** f：0〜1（null なら、進み具合の分からない作業として、棒を左右に動かさずに 100% 手前で止めておく） */
export function progressSet(f, text) {
  if (!ON) return;
  var bar = document.querySelector('[data-pg]'), pc = document.querySelector('[data-pgp]'), t = document.querySelector('[data-pgt]');
  if (f != null) { var p = Math.max(0, Math.min(100, Math.floor(f * 100))); if (p !== LAST) { LAST = p; if (bar) bar.style.width = p + '%'; if (pc) pc.textContent = p + '%'; } }
  if (text != null && t && t.textContent !== text) t.textContent = text;
}
export function progressHide() { if (!ON) return; ON = false; var d = document.getElementById('dlg'); d.hidden = true; d.innerHTML = ''; }
export function progressOn() { return ON; }
/** バイト数を MB などで */
export function bytes(n) { return n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB'; }
