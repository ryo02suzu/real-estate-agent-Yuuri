// 検索したときに地球から降りる演出を出すか（components/app/mobile-app.tsx の takeOff）。
// 持ち主の決まり（2026-11-21）：長い演出は待ち時間だけ。なので、はじめて調べる物件を、演出の部品と最初の地球の絵が端末にそろっていて
// 通信がよいときだけ飛ぶ。履歴・最近の検索・続きから・お気に入り・書類・出力・前に調べた住所は飛ばない（すぐ物件の画面）。
// 通信が弱い・分からない・オフライン・データ節約がオンのときも飛ばない（演出が待ち時間を延ばすので）

/** 演出の先読み（部品・地図の裏方・最初の地球の絵）がこれより長くかかったら、通信が弱いとみなす */
export const WEAK_MS = 2500;

export type FlightCheck = {
  /** ≡ の「動きの演出」がオン */
  motion: boolean;
  /** 端末の「視差効果を減らす」 */
  reduced: boolean;
  webgl: boolean;
  /** 先読みが終わって、部品・裏方・最初の地球の絵（8 枚中 6 枚以上）がそろった */
  ready: boolean;
  /** 先読みにかかった長さ（ミリ秒。終わっていなければ null） */
  prefetchMs: number | null;
  offline: boolean;
  /** データ節約がオン、または回線の速さの目安が 2G 以下 */
  slowLink: boolean;
  /** 前に調べた物件（履歴にある住所） */
  seen: boolean;
};

export function shouldFly(c: FlightCheck): boolean {
  if (!c.motion || c.reduced || !c.webgl || c.seen) return false;
  if (c.offline || c.slowLink) return false;
  return c.ready && c.prefetchMs !== null && c.prefetchMs <= WEAK_MS;
}
