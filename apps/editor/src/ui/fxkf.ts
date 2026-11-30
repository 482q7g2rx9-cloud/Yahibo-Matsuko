// @ts-nocheck
/* ================================================================
   エフェクト・テロップの値のキーフレーム（位置・拡大率・回転・不透明度のほかに）
   キーフレームの持ち方は動きと同じ（c.kf[鍵] = [{ t 素材の秒, v 値, e 変わり方 }]）。
   描くときは、その時刻の値を入れたクリップの写し（fxEval）で描く。
   重ねた 2 つ目からのエフェクト（c.fxx）の値には、まだ付けられない
   ================================================================ */
import { KF_PROPS, valueAt } from '../core/keyframes';

/** キーフレームを付けられる値と、その名前 */
export var FX_KF = {
  fsz: '文字サイズ', lh: '行間', ls: '文字の間隔',
  fxBlur: 'ぼかし', fxMosaic: 'モザイク', fxVig: '周辺を暗く',
  rbA: '放射ブラーの量', rbX: '放射ブラーの中心 X', rbY: '放射ブラーの中心 Y', lbR: 'レンズブラーの半径', mb: 'シャッター角',
  bdW: '縁取りの太さ', bdAng: '縁取りの角度',
  shOp: 'シャドーの不透明度', shX: 'シャドーのずれ X', shY: 'シャドーのずれ Y', shB: 'シャドーのぼかし',
  cpL: 'クリッピング 左', cpR: 'クリッピング 右', cpT: 'クリッピング 上', cpB: 'クリッピング 下',
  mkX: 'マスクの中心 X', mkY: 'マスクの中心 Y', mkW: 'マスクの幅', mkH: 'マスクの高さ', mkF: 'マスクの境界のぼかし',
  grOp: 'グラデーションの不透明度', grAng: 'グラデーションの角度', grX: 'グラデーションの中心 X', grY: 'グラデーションの中心 Y', grS: 'グラデーションの広がり', grAo: 'グラデーションの始まりの不透明度', grBo: 'グラデーションの終わりの不透明度',
  bvW: '凸エッジの幅', bvL: '凸エッジの光の強さ',
  spW: '図形の幅', spH: '図形の高さ', spR: '図形の角丸', spSW: '図形のストローク', spIn: '星の内側の大きさ', spStAng: 'ストロークの角度',
};
/** 動き以外でキーフレームが付いている値 */
export function fxKfKeys(c) { if (!c || !c.kf) return []; return Object.keys(c.kf).filter(function (k) { return KF_PROPS.indexOf(k) < 0 && c.kf[k] && c.kf[k].length; }); }
/** 時刻 T の値を入れたクリップの写し（エフェクト・文字サイズなど）。キーフレームがなければそのまま */
export function fxEval(c, T) {
  var keys = fxKfKeys(c); if (!keys.length) return c;
  var o = Object.assign({}, c); keys.forEach(function (k) { o[k] = valueAt(c, k, T); }); return o;
}
