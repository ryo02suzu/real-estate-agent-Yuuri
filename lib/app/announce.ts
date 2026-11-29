// 画面読み上げへのお知らせ（A11Y-03。docs/features.md の 200 の C）。前は、調べ終わったこと・読めなかったことが、画面読み上げに何も
// 伝わらなかった（スマホは何も、PC は「調べています…」だけ）。各画面（PC・スマホ）に、見えない polite の領域を 1 つだけ置き
// （components/live-region.tsx。いつも置いておき、中の字だけを変える）、節目だけを短く言う：
// - 結果を出した（「〈住所〉の結果を出しました」。住所は端末の中で読み上げるだけで、残さない・送らない）
// - 読み込みが落ち着いたとき（読み込み中が 1.5 秒続けて 0）に、読めなかった項目があれば「読み込めなかった項目が N 件あります」
// - 読み直したあと落ち着いたら「読み直しました」（まだ読めなければ「読み直しましたが、読み込めなかった項目が N 件あります」）
// データが 1 つ届くたびには言わない。続けて言うときは 2.5 秒あける（前の文を読み終える前に次の文で消さない。間に来た文は最新の 1 つだけ）。
// コピーのお知らせ（PC の components/desk/ui.tsx のトースト）・地図の重ねの一言（components/live-map.tsx）は、それぞれの role=status が言うので、
// ここでは言わない（二重にしない）
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRetryCount } from "./reload";

/** 続けて言うときにあける間 */
export const GAP_MS = 2500;
/** 読み込み中が 0 のまま、これだけ続いたら「落ち着いた」とする（建物は地番を読んでから読むので、間で 0 になることがある） */
export const SETTLE_MS = 1500;
/** 言った文を領域に残す時間（あとから読み上げの見回りで古い文に当たらないように、消す） */
const KEEP_MS = 10_000;

let text = "";
let lastAt = -Infinity;
let next: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let clearTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(t: string): void {
  text = t;
  for (const l of listeners) l();
}

function flush(): void {
  timer = undefined;
  const msg = next;
  next = undefined;
  if (!msg) return;
  clearTimeout(clearTimer);
  // 同じ文をもう一度言うときも読み上げるよう、いったん空にしてから入れる
  set("");
  lastAt = Date.now();
  timer = setTimeout(() => {
    timer = undefined;
    set(msg);
    clearTimer = setTimeout(() => set(""), KEEP_MS);
    // 待っている間に次の文が来ていたら、間をあけて言う
    if (next) timer = setTimeout(flush, Math.max(0, lastAt + GAP_MS - Date.now()));
  }, 100);
}

/** 画面読み上げに短く言う（前の文から 2.5 秒あける。待っている間に来た文は、最新の 1 つだけ言う） */
export function announce(msg: string): void {
  next = msg;
  if (timer === undefined) timer = setTimeout(flush, Math.max(0, lastAt + GAP_MS - Date.now()));
}

/** いま領域に出している字 */
export const announcementText = (): string => text;

/** 領域に出す字（components/live-region.tsx） */
export function useAnnouncement(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    announcementText,
    () => "",
  );
}

/** 「〈住所〉の結果を出しました」（地図で選んだ所など、名前が無ければ「選んだ場所」） */
export const resultMessage = (label: string): string => `${label.trim() || "選んだ場所"}の結果を出しました`;
/** 「読み込めなかった項目が N 件あります」 */
export const unreadMessage = (n: number): string => `読み込めなかった項目が ${n} 件あります`;

/** 落ち着いたときの覚え（そのときの読み直しの回数と、読めなかった項目の数） */
export type LoadWatch = { gen: number; failed: number };

/**
 * 読み込みが落ち着いたときに言うこと（無ければ say なし）。gen は読み直した回数の合計（lib/app/reload.ts）。
 * - 前に落ち着いてから読み直した → 「読み直しました」（まだ読めないものがあれば、その数も）
 * - 読み直していないのに、読めなかった項目が増えた（初めて落ち着いたときを含む） → 「読み込めなかった項目が N 件あります」
 * - ほか（全部読めた・数が変わらない）は言わない
 */
export function settledMessage(w: LoadWatch | undefined, failed: number, gen: number): { say?: string; next: LoadWatch } {
  const now = { gen, failed };
  if (w && gen !== w.gen) return { say: failed ? `読み直しましたが、${unreadMessage(failed)}` : "読み直しました", next: now };
  if (failed > (w?.failed ?? 0)) return { say: unreadMessage(failed), next: now };
  return { next: now };
}

/** 物件の画面で、読み込みの節目を言う（pending・failed は要注意点の「読み込み中だった項目」「読めなかったデータ」の数。lib/app/triage.ts） */
export function useLoadAnnouncer(pending: number, failed: number): void {
  const gen = useRetryCount();
  const watch = useRef<LoadWatch | undefined>(undefined);
  // 物件を開いたときは読み込み中から始まる
  const loading = useRef(true);
  useEffect(() => {
    if (pending > 0) {
      loading.current = true;
      return;
    }
    if (!loading.current) return;
    const t = setTimeout(() => {
      loading.current = false;
      const r = settledMessage(watch.current, failed, gen);
      watch.current = r.next;
      if (r.say) announce(r.say);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [pending, failed, gen]);
}

/** 試験のために最初の状態に戻す */
export function resetAnnounce(): void {
  clearTimeout(timer);
  clearTimeout(clearTimer);
  timer = clearTimer = next = undefined;
  lastAt = -Infinity;
  text = "";
}
