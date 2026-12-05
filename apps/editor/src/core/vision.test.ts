import { describe, expect, it } from 'vitest';
import { FACE_SIZE, SEG_SIZE, Tracker, faceDecode, faceDocOf, faceFit, faceMask, faceMaskSize, segMaskOf, segPrep, type Face, type Level } from './vision';

describe('人物の切り抜き', () => {
  it('入力は平面ごとで、[-1, 1]', () => {
    const rgb = new Uint8Array(SEG_SIZE * SEG_SIZE * 3); rgb[0] = 255; rgb[1] = 0; rgb[2] = 128;
    const x = segPrep(rgb), n = SEG_SIZE * SEG_SIZE;
    expect(x.length).toBe(3 * n);
    expect(x[0]).toBeCloseTo(1); expect(x[n]).toBeCloseTo(-1); expect(Math.abs(x[2 * n])).toBeLessThan(0.01);
  });
  it('人物の平面を使い、前のフレームと混ぜる', () => {
    const n = SEG_SIZE * SEG_SIZE, out = new Float32Array(2 * n); out[n] = 1;
    const m = segMaskOf(out, null, 0.7); expect(m[0]).toBe(255); expect(m[1]).toBe(0);
    const m2 = segMaskOf(out, new Uint8Array(n).fill(100), 0.5); expect(m2[0]).toBe(178); expect(m2[1]).toBe(50);
  });
});

describe('顔', () => {
  it('顔を 1 つ取り出す（Rust と同じ値）', () => {
    const lv = (s: number): Level => { const n = (FACE_SIZE / s) ** 2; return [new Float32Array(n), new Float32Array(n), new Float32Array(n * 4), new Float32Array(n * 10)]; };
    const L = [lv(8), lv(16), lv(32)], i = 3 * 20 + 5;
    (L[2][0] as Float32Array)[i] = 1; (L[2][1] as Float32Array)[i] = 1;
    (L[2][2] as Float32Array)[i * 4] = 0.5; (L[2][2] as Float32Array)[i * 4 + 1] = 0.5;
    (L[2][3] as Float32Array)[i * 10 + 4] = 0.25; (L[2][3] as Float32Array)[i * 10 + 5] = 0.75;
    const f = faceDecode(L, 640, 320, 0.6);
    expect(f.length).toBe(1);
    expect(f[0].x).toBeCloseTo(160 / 640, 4); expect(f[0].y).toBeCloseTo(96 / 320, 4); expect(f[0].w).toBeCloseTo(32 / 640, 4);
    expect(f[0].kps[4]).toBeCloseTo(5.25 * 32 / 640, 4); expect(f[0].kps[5]).toBeCloseTo(3.75 * 32 / 320, 4);
  });
  it('番号を保って追う', () => {
    const f = (x: number): Face => ({ x, y: 0.4, w: 0.1, h: 0.1, score: 0.9, kps: [] });
    const t = new Tracker(3), ids = (L: [number, Face][]) => L.map((q) => q[0]);
    expect(ids(t.step([f(0.1), f(0.6)]))).toEqual([1, 2]);
    expect(ids(t.step([f(0.62), f(0.12)]))).toEqual([2, 1]);
    expect(t.step([f(0.14)])[0][0]).toBe(1);
    /* 途中の状態を残して、続きから */
    const t2 = Tracker.from(JSON.parse(JSON.stringify(t)));
    expect(ids(t2.step([f(0.15), f(0.63)]))).toEqual([1, 2]);
    expect(t2.step([f(0.15), f(0.63), f(0.85)])[2][0]).toBe(3);
  });
  it('マスクは顔を覆う', () => {
    const m = faceMask([{ x: 0.4, y: 0.3, w: 0.2, h: 0.3 }], 100, 100);
    expect(m[45 * 100 + 50]).toBe(255); expect(m[5 * 100 + 5]).toBe(0); expect(m[95 * 100 + 50]).toBe(0);
  });
  it('大きさとまとめ', () => {
    expect(faceFit(16 / 9)).toEqual([640, 360]); expect(faceFit(9 / 16)).toEqual([360, 640]);
    expect(faceMaskSize(16 / 9)).toEqual([256, 144]);
    const a: Face = { x: 0.1, y: 0.1, w: 0.1, h: 0.1, score: 1, kps: [] }, b: Face = { ...a, w: 0.2 };
    const d = faceDocOf([[[1, a]], [[1, b], [2, a]]], 10, 5);
    expect(d.faces).toEqual([{ id: 1, n: 2, at: 5, box: [0.1, 0.1, 0.2, 0.1] }, { id: 2, n: 1, at: 5.1, box: [0.1, 0.1, 0.1, 0.1] }]);
    expect(d.list[1][1]).toEqual([2, 0.1, 0.1, 0.1, 0.1]);
  });
});
