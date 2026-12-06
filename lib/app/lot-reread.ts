// 地番で探したが、地番の地図データを読めずに町の中心を出している結果の、筆の探し直し（E1）。
// 前は、読めなかったのに「番地まで見つからず町の中心を表示しているため、筆は出しません」「筆のデータなし」と出て、読めなかった印も
// 「読み直す」も無かった。いまは筆の行を「読み込めず」にして（components/parcel-card.tsx の useParcelInfo）、地番の「読み直す」
// （一括の読み直し・つながったとき・タブに戻ったときも）で、画面（app/page.tsx）が同じ住所・地番で筆を探し直し、同じ画面のまま
// 出し直す。探し直している間は、筆の行を読み込み中にする。端末にも外にも何も残さない（メモリの中の印だけ）
import { useSyncExternalStore } from "react";
import type { LookupResult } from "../roadmap";

let rereading = false;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** 筆を探し直している間の印を付ける・外す */
export function setLotRereading(v: boolean): void {
  if (rereading === v) return;
  rereading = v;
  for (const l of listeners) l();
}

/** 筆を探し直しているか */
export function useLotRereading(): boolean {
  return useSyncExternalStore(subscribe, () => rereading, () => false);
}

/** 地番で探したが、地番の地図データを読めずに町の中心を出している結果か（筆が無いのではなく、読めなかった） */
export function lotUnread(r: LookupResult): boolean {
  return r.status === "ok" && !r.parcel && !r.picked && !!r.approximate && r.parcelMiss?.reason === "error";
}
