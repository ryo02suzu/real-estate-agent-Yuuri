// スマホの「道路」タブへ切り替えたときの送り（8）：公式の地図の大きなボタンから記録の行（「確かめた種別・幅員を記録」）までが、下の操作の帯
// より上に見えるよう、足りない分だけシートを上へ送る（前は 390 の画面でも記録の行が帯の下に隠れ、375x667 では地図のボタンまで帯の下にかかっていた）。
// 地図のボタンが上のタブの帯の下に隠れるほどは送らない。数字だけの計算（画面の部品は components/app/mobile-app.tsx）

/** 送る量の計算に使う位置（すべて画面の上からの px。測ったときのスクロール位置 scrollTop も） */
export type RevealBox = {
  /** 測ったときのスクロール位置 */
  scrollTop: number;
  /** 切り替えのあとに送るはずの位置（深く読んでいたらシートの先頭、ほかは今の位置） */
  base: number;
  /** 公式の地図の大きなボタンの上の端 */
  mainTop: number;
  /** 記録の行の下の端 */
  recordBottom: number;
  /** 下の操作の帯の上の端 */
  barTop: number;
  /** 上に留まったタブの帯の下の端（送ったあとに地図のボタンがここより上に行かないように） */
  stickyBottom: number;
};

/** すき間（帯・タブの帯と、ボタン・行のあいだ） */
export const REVEAL_GAP = 8;

/** 送り先のスクロール位置（送らなくてよければ base のまま）。記録の行が入りきらない画面では、地図のボタンが上のタブの帯の下に着くまで */
export function revealTarget(b: RevealBox): number {
  // 測ったときの位置から、送り先 t での位置へ：y(t) = y - (t - scrollTop)
  const need = b.scrollTop + b.recordBottom - (b.barTop - REVEAL_GAP);
  if (b.base >= need) return b.base;
  const limit = b.scrollTop + b.mainTop - (b.stickyBottom + REVEAL_GAP);
  return Math.max(b.base, Math.min(need, limit));
}
