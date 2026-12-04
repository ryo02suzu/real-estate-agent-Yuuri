// 住所で調べたときに、ついでに探す地番の筆が遅い（番地が地番の地域。広い範囲の地図データを読む）ときの続き。
// lookup（lib/roadmap/index.ts）は、住所の地点が分かってから約 2.5 秒待っても筆が見つからなければ、住所の地点の結果を先に返し、
// 筆の探しはここで続ける。画面は「地番 50-10 の土地（筆）を探しています…」と出し、見つかったら「筆で表示する」を出す（勝手に動かさない）。
// 前は筆を探し終えるまで（3〜11 秒、ときに 40 秒）何も出なかった。端末の中だけ（送るものは今までの筆の探しと同じ）
import type { LookupResult } from "./index";

export type LotFollow = { status: "found"; result: Extract<LookupResult, { status: "ok" }> } | { status: "not_found" | "no_map" | "error" };

/** 筆を探すのを待つ長さの上限（これを過ぎたら「読み込めませんでした」） */
export const LOT_FOLLOW_MS = 20000;

const pending = new Map<string, Promise<LotFollow>>();
let seq = 0;

/** 続けている筆の探しを預け、その鍵を返す */
export function followLot(search: Promise<LotFollow>): string {
  const key = `lot-${++seq}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const capped = Promise.race([
    search.catch((): LotFollow => ({ status: "error" })),
    new Promise<LotFollow>((resolve) => {
      timer = setTimeout(() => resolve({ status: "error" }), LOT_FOLLOW_MS);
    }),
  ]).finally(() => clearTimeout(timer));
  pending.set(key, capped);
  // 古いものから捨てる（画面が見るのは、いま出している結果の 1 つだけ）
  while (pending.size > 8) pending.delete(pending.keys().next().value!);
  return key;
}

/** 預けた筆の探しの結果（知らない鍵なら undefined） */
export function lotFollow(key: string): Promise<LotFollow> | undefined {
  return pending.get(key);
}
