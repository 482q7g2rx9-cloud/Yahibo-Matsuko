/* ================================================================
   合成モード（クリップの bm）。プレビューは canvas の globalCompositeOperation、
   書き出しは FFmpeg の blend（all_mode）で、同じ式（W3C の合成のしかた）になるものだけ
   ================================================================ */
export const BLEND_MODES: [string, string, string][] = [
  // [値, 名前, canvas の globalCompositeOperation]
  ['normal', '通常', 'source-over'],
  ['add', '加算', 'lighter'],
  ['multiply', '乗算', 'multiply'],
  ['screen', 'スクリーン', 'screen'],
  ['overlay', 'オーバーレイ', 'overlay'],
  ['hardlight', 'ハードライト', 'hard-light'],
  ['darken', '比較（暗）', 'darken'],
  ['lighten', '比較（明）', 'lighten'],
  ['difference', '差の絶対値', 'difference'],
];
/** canvas の合成のしかた（通常・知らない値なら null） */
export function blendOp(bm: string | undefined | null): string | null {
  if (!bm || bm === 'normal') return null;
  const x = BLEND_MODES.find((m) => m[0] === bm);
  return x ? x[2] : null;
}
