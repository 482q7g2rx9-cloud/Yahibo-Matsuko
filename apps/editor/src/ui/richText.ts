// @ts-nocheck
/* ================================================================
   テロップの文字の一部だけの見た目（c.runs）
   runs：[{ s 始まり, e 終わり（文字列の位置。e は含まない）, st: { fill 色, font フォント, weight 太さ, size 大きさ（%）, look・lookId スタイル } }]
   重ならず、並んだ順。文字を直したときは、変わらなかった部分の見た目を保ち、増えた文字は前の文字の見た目を受け継ぐ
   ================================================================ */

/** 1 文字ずつの見た目（なければ null） */
export function styleArray(label, runs) {
  var n = String(label || '').length, a = new Array(n);
  for (var i = 0; i < n; i++) a[i] = null;
  (runs || []).forEach(function (r) { for (var i = Math.max(0, r.s); i < Math.min(n, r.e); i++) a[i] = r.st; });
  return a;
}
/** 1 文字ずつの見た目 → runs（同じ見た目が続くところをまとめる） */
export function compress(a) {
  var out = [], key = function (x) { return x ? JSON.stringify(x) : ''; };
  for (var i = 0; i < a.length; i++) {
    var st = a[i] && Object.keys(a[i]).length ? a[i] : null; if (!st) continue;
    var last = out[out.length - 1];
    if (last && last.e === i && key(last.st) === key(st)) last.e = i + 1; else out.push({ s: i, e: i + 1, st: st });
  }
  return out;
}
/** s〜e の文字の見た目を変える（patch の値が null の項目は消す。patch が null なら、その範囲を全体の見た目に戻す） */
export function setRun(c, s, e, patch) {
  var a = styleArray(c.label, c.runs);
  for (var i = Math.max(0, s); i < Math.min(a.length, e); i++) {
    if (!patch) { a[i] = null; continue; }
    var o = Object.assign({}, a[i] || {});
    Object.keys(patch).forEach(function (k) { if (patch[k] == null) delete o[k]; else o[k] = patch[k]; });
    a[i] = o;
  }
  var r = compress(a); if (r.length) c.runs = r; else delete c.runs;
}
/** s〜e の最初の文字の見た目 */
export function runAt(c, s) { var a = styleArray(c.label, c.runs); return a[Math.max(0, Math.min(a.length - 1, s))] || {}; }
/** 文字を直したとき：runs を新しい文字に合わせる */
export function relabel(c, next) {
  var old = String(c.label || ''); next = String(next || '');
  if (!c.runs || !c.runs.length || old === next) { c.label = next; return; }
  var a = styleArray(old, c.runs), p = 0, q = 0;
  while (p < old.length && p < next.length && old[p] === next[p]) p++;
  while (q < old.length - p && q < next.length - p && old[old.length - 1 - q] === next[next.length - 1 - q]) q++;
  var ins = next.length - p - q, inh = p > 0 ? a[p - 1] : null, b = a.slice(0, p);
  for (var i = 0; i < ins; i++) b.push(inh);
  b = b.concat(a.slice(old.length - q));
  c.label = next;
  var r = compress(b); if (r.length) c.runs = r; else delete c.runs;
}
