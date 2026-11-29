// 物件の公式の道路の地図（道路種別図・指定道路図など）を、MICHILU から開いたこと。このタブのメモリの中だけに置く
// （端末にも残さない・どこにも送らない。ページを閉じる・読み込み直すと消える）。
// 地図から戻ってきたときに、その場で確かめたことを残せるようにするために使う：PC の道路の項目の「地図で確かめたら」と記録の近道（R3）、
// スマホの下の帯の「種別・幅員を記録」（R12）、記録の欄の確かめた方法の初めの値「公式サイト」（R5）。
// 地図を開いたことは、地図を読んだ・確かめた証拠ではない（方法は選び直せる。判定にも使わない）
import { useSyncExternalStore } from "react";

/** 開いた地図（物件の鍵ごと。lib/property-id.ts） */
export type MapVisit = { pid: string; url: string; label: string; at: number };

/** 開いてからこの時間が過ぎたら、もう「戻ってきた」とは見なさない（3 時間） */
export const MAP_VISIT_MS = 3 * 60 * 60 * 1000;
/** 覚えておく数（古いものから捨てる） */
const MAX = 50;

let visits: MapVisit[] = [];
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** 物件 pid の公式の地図 link を開いた（地図のボタン・リンクを押したとき） */
export function noteMapOpen(pid: string, link: { url: string; label: string }, now = Date.now()): void {
  if (!pid) return;
  visits = [...visits.filter((v) => !(v.pid === pid && v.url === link.url)), { pid, url: link.url, label: link.label, at: now }].slice(-MAX);
  for (const l of listeners) l();
}

/** 物件 pid の公式の地図を、within の間に開いたか（いちばん新しいもの。無ければ undefined） */
export function mapOpenedFor(pid: string, now = Date.now(), within = MAP_VISIT_MS): MapVisit | undefined {
  for (let i = visits.length - 1; i >= 0; i--) {
    const v = visits[i];
    if (v.pid === pid && now - v.at <= within) return v;
  }
  return undefined;
}

/** 試験用：覚えたものを消す */
export function clearMapVisits(): void {
  visits = [];
  for (const l of listeners) l();
}

const snapshot = () => visits;

/** 画面用：物件 pid の公式の地図をこのタブで開いたか（地図を開いたら描き直す。時間が過ぎたかは描くときに見る） */
export function useMapOpened(pid: string): MapVisit | undefined {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return mapOpenedFor(pid);
}
