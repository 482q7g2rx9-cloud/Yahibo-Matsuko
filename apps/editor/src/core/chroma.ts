/* ================================================================
   クロマキー：指定した色に近いところを透明にし、まわりに残った色かぶり（緑・青）を抑える。
   書き出しの FFmpeg（colorkey → despill）と同じ計算（crates/matsuko-core/src/export.rs の chroma_key）
   - 透明度：色の距離 diff = √((Δr²+Δg²+Δb²)/(3·255²))。sim 以下で透明、sim＋blend で不透明（その間はなめらかに）
   - 元の透明度に掛け合わせる
   - 色かぶり：キーが緑なら g から amount·max(g−(r+b)/2, 0) を引く（青なら b から）
   ================================================================ */
export interface ChromaOpt { key: [number, number, number]; sim: number; blend: number; spill: number }

/** 0〜100 の値から：許容量・境界のぼかし・色かぶり除去 */
export function chromaOpt(hex: string, t: number, b: number, sp: number): ChromaOpt {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''), v = m ? parseInt(m[1], 16) : 0x00ff00;
  return {
    key: [(v >> 16) & 255, (v >> 8) & 255, v & 255],
    sim: Math.max(0.01, Math.min(1, (+t || 0) / 100)),
    blend: Math.max(0, Math.min(1, (+b || 0) / 100)),
    spill: Math.max(0, Math.min(1, (+sp || 0) / 100)),
  };
}
/** キーの色が青寄りか（色かぶりを青で抑える） */
export function blueKey(o: ChromaOpt): boolean { return o.key[2] > o.key[1]; }

/** RGBA の画素の並び（Uint8ClampedArray）を、その場で書き換える */
export function chromaKey(d: Uint8ClampedArray | number[], o: ChromaOpt): void {
  const [kr, kg, kb] = o.key, ib = o.blend > 0 ? 1 / o.blend : 0, blue = blueKey(o), am = o.spill;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const dr = r - kr, dg = g - kg, db = b - kb;
    const diff = Math.sqrt((dr * dr + dg * dg + db * db) / (255 * 255 * 3));
    const ka = ib ? Math.trunc(Math.max(0, Math.min(1, (diff - o.sim) * ib)) * 255) : diff > o.sim ? 255 : 0;
    d[i + 3] = Math.round((d[i + 3] * ka) / 255);
    if (am > 0) {
      if (blue) { const s = Math.max(b - (r + g) / 2, 0); d[i + 2] = Math.max(0, Math.round(b - am * s)); }
      else { const s = Math.max(g - (r + b) / 2, 0); d[i + 1] = Math.max(0, Math.round(g - am * s)); }
    }
  }
}
