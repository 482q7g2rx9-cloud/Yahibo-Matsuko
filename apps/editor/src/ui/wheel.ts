// @ts-nocheck
/* ホイール・トラックパッドの量の扱い（trackpad.ts・タイムライン・エフェクトページで共通） */
/** ホイールの量を px にそろえる（行・ページ単位で届くものがある） */
export function wheelPx(e, d) { return d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1); }
/** Ctrl＋ホイール（ピンチ）の拡大率。ピンチは細かい値で何回も届き、マウスのホイールは 100 前後で 1 回ずつ届くので、量に合わせて変える */
export function wheelZoom(e) {
  var dy = wheelPx(e, e.deltaY); if (!dy) return 1;
  var k = Math.abs(dy) < 50 ? 0.01 : Math.log(1.25) / 100;
  return Math.max(0.5, Math.min(2, Math.exp(-dy * k)));
}


/** 画面に触れている指の数（touch.ts が数える。2 本以上のときは、トラックパッドの gesture イベントを使わない） */
export var TOUCH = { n: 0 };
