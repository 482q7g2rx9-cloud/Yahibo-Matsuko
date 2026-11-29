// @ts-nocheck
/* ================================================================
   スタイルのエフェクト（M6）：縁取り・シャドー・クリッピング・マスク・グラデーション・凸エッジ（映像・画像のクリップ）
   - 縁取り・グラデーション・凸エッジは「上に重ねる絵」、クリッピング・マスクは「見える範囲（白＝見える）」として、
     クリップの 100% の大きさの絵を作る。プレビューはこの絵を canvas で合成し、書き出しは同じ絵を PNG にして FFmpeg に渡す
     （overlay と alphamerge。プレビューと同じ見た目）
   - シャドーは、拡大・回転・不透明度のあとの形（透明なところを除く）から作る。プレビューは canvas の影、書き出しは
     同じ大きさ（1080p の画面での px）のぼかし（gblur）
   値はクリップに平らに持つ（数値の欄・キーフレームと同じ形）
   ================================================================ */

/** 既定の値 */
export var DECO_DEF = {
  bdW: 0, bdC: '#ffffff',
  shOp: 0, shX: 12, shY: 12, shB: 16, shC: '#000000',
  cpL: 0, cpR: 0, cpT: 0, cpB: 0,
  mkS: '', mkX: 0, mkY: 0, mkW: 60, mkH: 60, mkF: 20, mkInv: 0,
  grOp: 0, grA: '#ff8a00', grB: '#6a00ff', grAng: 90,
  bvW: 0, bvL: 60,
};
export function dv(c, k) { var v = c && c[k]; return v == null || v === '' ? DECO_DEF[k] : v; }
export function hasOver(c) { return dv(c, 'bdW') > 0 || dv(c, 'grOp') > 0 || dv(c, 'bvW') > 0; }
export function hasMask(c) { return !!dv(c, 'mkS') || dv(c, 'cpL') > 0 || dv(c, 'cpR') > 0 || dv(c, 'cpT') > 0 || dv(c, 'cpB') > 0; }
export function hasShadow(c) { return dv(c, 'shOp') > 0; }
export function hasDeco(c) { return !!c && (hasOver(c) || hasMask(c) || hasShadow(c)); }

function rgb(hex) { var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); var v = m ? parseInt(m[1], 16) : 0; return [v >> 16 & 255, v >> 8 & 255, v & 255]; }
function rgba(hex, a) { var c = rgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

var CACHE = {}, KEYS = [];
function cached(key, make) { if (CACHE[key]) return CACHE[key]; var v = make(); CACHE[key] = v; KEYS.push(key); if (KEYS.length > 40) delete CACHE[KEYS.shift()]; return v; }
var OVER_KEYS = ['bdW', 'bdC', 'grOp', 'grA', 'grB', 'grAng', 'bvW', 'bvL'], MASK_KEYS = ['cpL', 'cpR', 'cpT', 'cpB', 'mkS', 'mkX', 'mkY', 'mkW', 'mkH', 'mkF', 'mkInv'];
function keyOf(c, keys, w, h, k) { return keys.map(function (x) { return dv(c, x); }).join('|') + '@' + w + 'x' + h + '@' + k.toFixed(4); }

/** 上に重ねる絵（w×h、k は 1080p に対する倍率）：グラデーション → 凸エッジ → 縁取り */
export function overCanvas(c, w, h, k) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  return cached('o' + keyOf(c, OVER_KEYS, w, h, k), function () {
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h; var x = cv.getContext('2d');
    var go = dv(c, 'grOp') / 100;
    if (go > 0) {
      var a = dv(c, 'grAng') * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), L = Math.abs(w * dx) + Math.abs(h * dy);
      var g = x.createLinearGradient(w / 2 - dx * L / 2, h / 2 - dy * L / 2, w / 2 + dx * L / 2, h / 2 + dy * L / 2);
      g.addColorStop(0, rgba(dv(c, 'grA'), go)); g.addColorStop(1, rgba(dv(c, 'grB'), go)); x.fillStyle = g; x.fillRect(0, 0, w, h);
    }
    var bw = dv(c, 'bvW') * k, bl = dv(c, 'bvL') / 100;
    if (bw > 0.5) {
      bw = Math.min(bw, w / 2, h / 2);
      var poly = function (pts, col) { x.beginPath(); pts.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.closePath(); x.fillStyle = col; x.fill(); };
      poly([[0, 0], [w, 0], [w - bw, bw], [bw, bw]], 'rgba(255,255,255,' + 0.75 * bl + ')');
      poly([[0, 0], [bw, bw], [bw, h - bw], [0, h]], 'rgba(255,255,255,' + 0.45 * bl + ')');
      poly([[w, 0], [w, h], [w - bw, h - bw], [w - bw, bw]], 'rgba(0,0,0,' + 0.45 * bl + ')');
      poly([[0, h], [bw, h - bw], [w - bw, h - bw], [w, h]], 'rgba(0,0,0,' + 0.75 * bl + ')');
    }
    var sw = dv(c, 'bdW') * k;
    if (sw > 0.25) { x.lineWidth = sw; x.strokeStyle = rgba(dv(c, 'bdC'), 1); x.strokeRect(sw / 2, sw / 2, w - sw, h - sw); }
    return cv;
  });
}

/** 見える範囲（w×h）。alpha：プレビュー用（白、見えるところほど不透明）、gray：書き出し用（明るいほど見える、不透明） */
export function maskCanvas(c, w, h, k, gray) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  return cached((gray ? 'g' : 'm') + keyOf(c, MASK_KEYS, w, h, k), function () {
    /* 細かさは最大 640px で計算して、引き伸ばす（ぼかしの縁はなめらかなので十分） */
    var s = Math.min(1, 640 / Math.max(w, h)), mw = Math.max(1, Math.round(w * s)), mh = Math.max(1, Math.round(h * s));
    var sm = document.createElement('canvas'); sm.width = mw; sm.height = mh; var sx = sm.getContext('2d'), im = sx.createImageData(mw, mh), d = im.data;
    var shape = dv(c, 'mkS'), cx = (0.5 + dv(c, 'mkX') / 100) * w, cy = (0.5 + dv(c, 'mkY') / 100) * h, rx = Math.max(1, dv(c, 'mkW') / 200 * w), ry = Math.max(1, dv(c, 'mkH') / 200 * h);
    var f = Math.max(0.5, dv(c, 'mkF') * k), inv = !!+dv(c, 'mkInv');
    var l = dv(c, 'cpL') / 100 * w, r = w - dv(c, 'cpR') / 100 * w, t = dv(c, 'cpT') / 100 * h, b = h - dv(c, 'cpB') / 100 * h;
    var sstep = function (e) { return e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e); };
    for (var j = 0; j < mh; j++) for (var i = 0; i < mw; i++) {
      var px = (i + 0.5) / s, py = (j + 0.5) / s, v = px >= l && px < r && py >= t && py < b ? 1 : 0;
      if (v && shape) {
        var dist;
        if (shape === 'ellipse') { var ex = (px - cx) / rx, ey = (py - cy) / ry, rr = Math.sqrt(ex * ex + ey * ey); dist = (rr - 1) * Math.min(rx, ry); }
        else { var qx = Math.abs(px - cx) - rx, qy = Math.abs(py - cy) - ry; dist = qx > 0 || qy > 0 ? Math.sqrt(Math.max(qx, 0) * Math.max(qx, 0) + Math.max(qy, 0) * Math.max(qy, 0)) : Math.max(qx, qy); }
        var a = sstep(0.5 - dist / f);
        v *= inv ? 1 - a : a;
      }
      var o = (j * mw + i) * 4, g = Math.round(v * 255);
      if (gray) { d[o] = d[o + 1] = d[o + 2] = g; d[o + 3] = 255; } else { d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = g; }
    }
    sx.putImageData(im, 0, 0);
    if (mw === w && mh === h) return sm;
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h; var x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(sm, 0, 0, w, h);
    return cv;
  });
}

/** プレビュー：100% の大きさの絵（src、w×h）に重ねる絵と見える範囲を掛けた canvas */
var WORK = null;
export function applyDeco(src, w, h, c, k) {
  if (!hasOver(c) && !hasMask(c)) return src;
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  WORK = WORK || document.createElement('canvas'); if (WORK.width !== w || WORK.height !== h) { WORK.width = w; WORK.height = h; }
  var x = WORK.getContext('2d'); x.save(); x.clearRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; x.drawImage(src, 0, 0, w, h);
  if (hasOver(c)) x.drawImage(overCanvas(c, w, h, k), 0, 0);
  if (hasMask(c)) { x.globalCompositeOperation = 'destination-in'; x.drawImage(maskCanvas(c, w, h, k, false), 0, 0); }
  x.restore();
  return WORK;
}
/** プレビュー：シャドーを付けて描く準備（cx に影の設定をする）。k は 1080p に対する倍率 */
export function setShadow(cx, c, k) {
  if (!hasShadow(c)) return;
  cx.shadowColor = rgba(dv(c, 'shC'), dv(c, 'shOp') / 100);
  cx.shadowBlur = dv(c, 'shB') * k; cx.shadowOffsetX = dv(c, 'shX') * k; cx.shadowOffsetY = dv(c, 'shY') * k;
}
/** 書き出し：重ねる絵・見える範囲の PNG（大きさは書き出しの画面に合わせた 100% の大きさ） */
export function decoImages(c, w, h, k) {
  var o = {};
  if (hasOver(c)) o.over = overCanvas(c, w, h, k).toDataURL('image/png');
  if (hasMask(c)) o.mask = maskCanvas(c, w, h, k, true).toDataURL('image/png');
  return o;
}
export function rgbOf(hex) { return rgb(hex); }
