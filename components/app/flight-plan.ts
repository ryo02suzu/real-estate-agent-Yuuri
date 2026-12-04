// 検索したときに地球から降りる演出を出すか（components/app/mobile-app.tsx の takeOff）。
// 持ち主の決まり（2026-11-21）：長い演出は待ち時間だけ。なので、はじめて調べる物件を、演出の部品と最初の地球の絵が端末にそろっていて
// 通信がよいときだけ飛ぶ。履歴・最近の検索・続きから・お気に入り・書類・出力・前に調べた住所は飛ばない（すぐ物件の画面）。
// 通信が弱い・分からない・オフライン・データ節約がオンのときも飛ばない（演出が待ち時間を延ばすので）

import { normalizeAddress } from "@/lib/property-id";
import { PREF_HEAD } from "@/lib/roadmap/dept";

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

/**
 * 前に調べた住所かを比べる形（演出を出すか・すぐ降りるかだけに使う。物件の鍵ではない）。全角・半角、空白、都道府県の有無、
 * 「一丁目」「1丁目」と「1-」、「番」「号」の違いをそろえる（「戸田市上戸田1丁目18-1」「埼玉県戸田市上戸田1-18-1」「戸田市上戸田一丁目18番1号」は
 * 同じ。前は字が違うと、履歴にある物件でも地球から降りていた）
 */
export function seenKey(address: string): string {
  return normalizeAddress(address)
    .replace(PREF_HEAD, "")
    .replace(/(\d+)丁目-?/g, "$1-")
    .replace(/-+$/, "");
}

/** 押したときの履歴：物件の鍵（lib/property-id.ts）と、住所を比べる形（地図で選んだ地点の行は住所で比べない） */
export type SeenBefore = { pids: ReadonlySet<string>; keys: ReadonlySet<string> };

export function seenBefore(history: readonly { address: string; pid?: string; ll?: unknown }[]): SeenBefore {
  return {
    pids: new Set(history.flatMap((h) => (h.pid ? [h.pid] : []))),
    keys: new Set(history.flatMap((h) => (h.ll ? [] : [seenKey(h.address)]))),
  };
}

/** 前に調べた物件か（物件の鍵が同じ、または住所のどれかが同じ。住所は入れた字・見つかった住所） */
export function isSeen(before: SeenBefore, r: { pid?: string; addresses: readonly (string | undefined)[] }): boolean {
  if (r.pid && before.pids.has(r.pid)) return true;
  return r.addresses.some((a) => !!a && before.keys.has(seenKey(a)));
}

/**
 * 飛んでいるときに調べ終わった：降りずに、すぐ物件の画面へ移るか。押したときは新しい住所に見えても、結果が前に調べた物件だった
 * （物件の鍵が履歴にある・見つかった住所が履歴の住所と同じ）とき、または調べるのに WEAK_MS より長くかかった（もう十分待たせた。
 * 回線が弱くなっていると、降りる間の写真もさらに待たせる）とき
 */
export function landAtOnce(c: { lookupMs: number; seen: boolean }): boolean {
  return c.seen || c.lookupMs > WEAK_MS;
}
