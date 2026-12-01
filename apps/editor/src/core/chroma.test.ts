import { describe, expect, it } from 'vitest';
import { chromaKey, chromaOpt } from './chroma';

/* crates/matsuko-core/src/export.rs の chroma_vectors と同じ値 */
describe('chroma key', () => {
  it('keys out the key color, keeps far colors, blends between', () => {
    const o = chromaOpt('#00ff00', 30, 10, 50);
    const d = new Uint8ClampedArray([0, 255, 0, 255, 255, 0, 0, 255, 40, 200, 60, 255, 0, 255, 0, 128]);
    chromaKey(d, o);
    expect(d[3]).toBe(0);
    expect(d[7]).toBe(255);
    expect(d[4]).toBe(255);
    // (40,200,60)：diff ≈ 0.0882 → 透明。色かぶり：200−0.5·(200−50)=125
    expect(d[11]).toBe(0);
    expect(d[9]).toBe(125);
    expect(d[15]).toBe(0);
  });
  it('partial alpha in the blend band and blue key', () => {
    const o = chromaOpt('#0000ff', 30, 20, 0);
    const d = new Uint8ClampedArray([100, 100, 255, 255]);
    chromaKey(d, o);
    // diff = √((100²+100²)/(3·255²)) ≈ 0.3202 → (0.3202−0.3)/0.2 ≈ 0.101 → 25
    expect(d[3]).toBe(25);
    expect(d[2]).toBe(255);
  });
});
