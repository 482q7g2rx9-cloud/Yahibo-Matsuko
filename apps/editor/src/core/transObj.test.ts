import { describe, expect, it } from 'vitest';
import { transView } from './transObj';

/* crates/matsuko-core/src/export.rs の trans_view_rules と同じ */
describe('transition object', () => {
  const X = { start: 0, in: 2, out: 7 }; // 0〜5
  const Y = { start: 5, in: 10, out: 14 }; // 5〜9
  const Z = { start: 4.5, in: 0, out: 1 }; // 4.5〜5.5（範囲の中だけ）
  it('A extends clips that end inside, B pre-rolls clips that start inside', () => {
    expect(transView(X, 4, 6, 'a')).toEqual({ start: 0, in: 2, out: 8 });
    expect(transView(X, 4, 6, 'b')).toBeNull();
    expect(transView(Y, 4, 6, 'a')).toBeNull();
    expect(transView(Y, 4, 6, 'b')).toEqual({ start: 4, in: 9, out: 14 });
    expect(transView(Z, 4, 6, 'a')).toBeNull();
    expect(transView(Z, 4, 6, 'b')).toBeNull();
  });
  it('a clip spanning the whole window is used on both sides unchanged', () => {
    const L = { start: 0, in: 0, out: 20 };
    expect(transView(L, 4, 6, 'a')).toBe(L);
    expect(transView(L, 4, 6, 'b')).toBe(L);
  });
  it('a clip starting exactly at the end is the B side; one ending exactly at the start is not the A side', () => {
    expect(transView({ start: 6, in: 3, out: 8 }, 4, 6, 'b')).toEqual({ start: 4, in: 1, out: 8 });
    expect(transView({ start: 0, in: 0, out: 4 }, 4, 6, 'a')).toBeNull();
  });
});
