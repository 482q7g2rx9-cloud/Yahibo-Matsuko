/* ================================================================
   トランジションのオブジェクト（type: 'trans'、種類は tk）
   映像トラックに置いた範囲 [s, e] の間、それより下のトラック全体を「始まりの映像」から「終わりの映像」へ切り替える。
   - 始まりの映像（A）：s の時点で映っているクリップ。途中で終わるものは e まで延ばす（素材の続き。素材がなければ最後の絵で止める）
   - 終わりの映像（B）：e の時点で映っているクリップ（e ちょうどに始まるものを含む）。途中から始まるものは s から前倒しで映す（素材の前の部分。なければ最初の絵で止める）
   - 範囲の中だけにあるクリップは、どちらにも使わない
   書き出し（crates/matsuko-core/src/export.rs の trans_view）も同じ決まり
   ================================================================ */
export const TR_EPS = 1e-6;
export interface TClip { start: number; in: number; out: number }
function end(c: TClip): number { return c.start + Math.max(0, c.out - c.in); }

/** 切り替えに使う形のクリップ（side：'a' 始まり・'b' 終わり）。使わないものは null */
export function transView<T extends TClip>(c: T, s: number, e: number, side: 'a' | 'b'): T | null {
  if (side === 'a') {
    if (!(c.start <= s + TR_EPS && end(c) > s + TR_EPS)) return null;
    return end(c) < e ? { ...c, out: c.in + (e - c.start) } : c;
  }
  if (!(c.start <= e + TR_EPS && end(c) > e + TR_EPS)) return null;
  return c.start > s ? { ...c, start: s, in: c.in - (c.start - s) } : c;
}
