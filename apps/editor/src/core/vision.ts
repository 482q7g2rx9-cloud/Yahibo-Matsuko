/* ================================================================
   人物の切り抜き・顔の検出の、モデルの前後の計算（ブラウザ版の AI 機能で使う）
   Rust の matsuko-core（seg.rs・face.rs・yolox.rs の iou）と同じ計算。テストも同じ値で確かめる
   ================================================================ */

/** PP-HumanSeg の入力の大きさ */
export const SEG_SIZE = 192;

/** 192×192 の RGB（3 バイトずつ）を、[-1, 1] の平面ごとの並び（NCHW）にする */
export function segPrep(rgb: Uint8Array | Uint8ClampedArray, stride = 3): Float32Array {
  const n = SEG_SIZE * SEG_SIZE, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = rgb[i * stride + c] / 127.5 - 1;
  return x;
}

/** モデルの出力（2 平面のうち、人物の平面）を 0〜255 のマスクにする。前のフレームと混ぜて、ちらつきを抑える */
export function segMaskOf(out: Float32Array, prev: Uint8Array | null, keep: number): Uint8Array {
  const n = SEG_SIZE * SEG_SIZE, m = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let v = Math.min(1, Math.max(0, out[n + i])) * 255;
    if (prev) v = keep * v + (1 - keep) * prev[i];
    m[i] = Math.round(v);
  }
  return m;
}

/** YuNet の入力の大きさ */
export const FACE_SIZE = 640;
export const STRIDES = [8, 16, 32];

export interface Face { x: number; y: number; w: number; h: number; score: number; kps: number[] }
interface Box { x: number; y: number; w: number; h: number }

export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1), u = a.w * a.h + b.w * b.h - i;
  return u <= 0 ? 0 : i / u;
}

/** 640 に収まる大きさ（偶数） */
export function faceFit(ar: number): [number, number] {
  const a = Math.min(10, Math.max(0.1, ar)), even = (v: number) => Math.min(FACE_SIZE, Math.max(16, Math.round(v / 2) * 2));
  return a >= 1 ? [FACE_SIZE, even(FACE_SIZE / a)] : [even(FACE_SIZE * a), FACE_SIZE];
}
/** 顔のマスクの大きさ（幅 256、縦は絵の縦横比に合わせる） */
export function faceMaskSize(ar: number): [number, number] {
  return [256, Math.min(2048, Math.max(16, Math.round(256 / Math.min(10, Math.max(0.1, ar)) / 2) * 2))];
}

/** w×h の BGR（stride バイトずつ。RGBA なら 4 で、順は rgbOrder）を、640×640 の左上に置いた平面ごとの並びにする */
export function facePrep(px: Uint8Array | Uint8ClampedArray, w: number, h: number, stride = 3, rgba = false): Float32Array {
  const n = FACE_SIZE * FACE_SIZE, x = new Float32Array(3 * n);
  for (let yy = 0; yy < Math.min(h, FACE_SIZE); yy++) for (let xx = 0; xx < Math.min(w, FACE_SIZE); xx++) {
    const s = (yy * w + xx) * stride, d = yy * FACE_SIZE + xx;
    /* モデルは BGR の順 */
    x[d] = px[s + (rgba ? 2 : 0)]; x[n + d] = px[s + 1]; x[2 * n + d] = px[s + (rgba ? 0 : 2)];
  }
  return x;
}

export type Level = [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>, ArrayLike<number>];

/** YuNet の出力（3 段：cls・obj・bbox・kps）から顔を取り出す。座標は絵（w×h）に対する割合 */
export function faceDecode(outs: Level[], w: number, h: number, conf: number): Face[] {
  const v: (Box & { score: number; k: number[] })[] = [];
  STRIDES.forEach((st, si) => {
    const [cls, obj, bb, kps] = outs[si], cols = FACE_SIZE / st;
    for (let i = 0; i < Math.min(cls.length, obj.length); i++) {
      const sc = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (sc < conf) continue;
      const r = Math.floor(i / cols), c = i % cols;
      const cx = (c + bb[i * 4]) * st, cy = (r + bb[i * 4 + 1]) * st, fw = Math.exp(bb[i * 4 + 2]) * st, fh = Math.exp(bb[i * 4 + 3]) * st;
      const k: number[] = [];
      for (let j = 0; j < 5; j++) {
        k.push(((kps[i * 10 + 2 * j] || 0) + c) * st / w);
        k.push(((kps[i * 10 + 2 * j + 1] || 0) + r) * st / h);
      }
      v.push({ x: cx - fw / 2, y: cy - fh / 2, w: fw, h: fh, score: sc, k });
    }
  });
  v.sort((a, b) => b.score - a.score);
  const keep: typeof v = [];
  v.forEach((d) => { if (keep.every((q) => iou(q, d) <= 0.3)) keep.push(d); });
  return keep.map((d) => ({ x: d.x / w, y: d.y / h, w: d.w / w, h: d.h / h, score: d.score, kps: d.k }));
}

/** 顔に番号を付けて、フレームをまたいで追う（keep フレーム見えなければ忘れる） */
export class Tracker {
  next = 1;
  live: [number, Face, number][] = [];
  constructor(public keep: number) {}
  static from(o: { next: number; live: [number, Face, number][]; keep: number }): Tracker {
    const t = new Tracker(o.keep); t.next = o.next; t.live = o.live; return t;
  }
  step(faces: Face[]): [number, Face][] {
    const pairs: [number, number, number][] = [];
    faces.forEach((f, i) => this.live.forEach((l, j) => {
      const o = iou(f, l[1]);
      const dx = f.x + f.w / 2 - (l[1].x + l[1].w / 2), dy = f.y + f.h / 2 - (l[1].y + l[1].h / 2);
      const near = Math.sqrt(dx * dx + dy * dy) < Math.max(l[1].w, l[1].h);
      if (o > 0.2 || near) pairs.push([o + (near ? 0.01 : 0), i, j]);
    }));
    pairs.sort((a, b) => b[0] - a[0]);
    const fi: (number | null)[] = faces.map(() => null), used = this.live.map(() => false);
    pairs.forEach(([, i, j]) => { if (fi[i] == null && !used[j]) { fi[i] = j; used[j] = true; } });
    const out: [number, Face][] = [];
    faces.forEach((f, i) => {
      const j = fi[i];
      if (j != null) { this.live[j][1] = f; this.live[j][2] = 0; out.push([this.live[j][0], f]); }
      else { const id = this.next++; this.live.push([id, f, 0]); used.push(true); out.push([id, f]); }
    });
    this.live.forEach((l, j) => { if (!(used[j] ?? true)) l[2]++; });
    this.live = this.live.filter((l) => l[2] <= this.keep);
    return out;
  }
}

/** 顔の楕円（髪まで少し広め、縁をぼかす）の、mw×mh のマスク */
export function faceMask(faces: Box[], mw: number, mh: number): Uint8Array {
  const m = new Uint8Array(mw * mh);
  faces.forEach((f) => {
    const cx = (f.x + f.w / 2) * mw, cy = (f.y + f.h * 0.42) * mh, rx = f.w * 0.75 * mw, ry = f.h * 0.78 * mh;
    if (rx < 0.5 || ry < 0.5) return;
    const fe = Math.max(1, Math.min(rx, ry) * 0.18);
    const x0 = Math.max(0, Math.floor(cx - rx - fe)), x1 = Math.min(mw, Math.ceil(cx + rx + fe));
    const y0 = Math.max(0, Math.floor(cy - ry - fe)), y1 = Math.min(mh, Math.ceil(cy + ry + fe));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      const d = (Math.sqrt(dx * dx + dy * dy) - 1) * Math.min(rx, ry);
      const v = Math.round(Math.min(1, Math.max(0, 0.5 - d / fe)) * 255), p = y * mw + x;
      if (v > m[p]) m[p] = v;
    }
  });
  return m;
}

/** 顔の結果（フレームごとの [番号, 顔]）から、JSON のフレームの並びと、顔ごとのまとめを作る（face.rs と同じ形） */
export function faceDocOf(frames: [number, Face][][], fps: number, t0: number) {
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  const list = frames.map((fr) => fr.map(([id, f]) => [id, r4(f.x), r4(f.y), r4(f.w), r4(f.h)].concat(f.kps.map(r4))));
  const sum = new Map<number, [number, number, Face]>();
  frames.forEach((fr, k) => fr.forEach(([id, f]) => {
    const e = sum.get(id) || [0, k, f]; e[0]++; if (f.w * f.h > e[2].w * e[2].h) e[2] = f; sum.set(id, e);
  }));
  const faces = [...sum.keys()].sort((a, b) => a - b).map((id) => {
    const [n, first, b] = sum.get(id)!;
    return { id, n, at: t0 + first / fps, box: [r4(b.x), r4(b.y), r4(b.w), r4(b.h)] };
  });
  return { list, faces };
}
