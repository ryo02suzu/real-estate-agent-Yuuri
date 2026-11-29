// 読めなかったデータを、その場で読み直す（docs/features.md の 200 の B）。前は「読み込めませんでした」が最後で、同じ住所で調べ直しても、
// つながり直しても読み直さなかった（ページを読み込み直すしかなかった）。
// - データを読むフック（components/*-card.tsx・components/app/use-property.ts・use-national.ts）は、データの種類（source）ごとの
//   「読み直しの回数」を effect の key に入れる（useReadKey）。回数が増えると、その行だけが読み込み中に戻って読み直す
// - フックは、読めなかった（error）・一部読めなかった間、その source を「読めなかったもの」に入れる（useReadState）
// - retry(source)：その source だけを読み直す（行の「読み直す」）。retryFailed()：読めなかったものだけを読み直す（「読めなかった N 件を
//   読み直す」・つながったとき・タブに戻ったとき・表示中の住所でもう一度「調べる」を押したとき）。読めたものは読み直さない
//   （ちらつかない・もう一度ダウンロードしない）
// - 8 秒たっても読み込み中なら、行の一言を「読み込み中…（通信が遅いようです）」にする（SLOW。lib/app/load-state.ts）
// 端末にも外にも何も残さない（メモリの中の回数だけ）
import { useEffect, useState, useSyncExternalStore } from "react";
import type { NetError } from "../net";
import { SLOW } from "./load-state";

/** 読み直しの回数（source → 回数） */
const attempts = new Map<string, number>();
/** 読み直した回数の合計（読み上げが「読み直しました」と言うかを決める。lib/app/announce.ts） */
let generation = 0;
/** 読めなかったもの（source → 読めなかったフックの数） */
const failing = new Map<string, number>();
/** 読めなかったもののうち、公開データの場所が変わったもの（gone。読み直しても読めないので failing には入れない。source → フックの数） */
const gone = new Map<string, number>();
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

const notify = () => {
  for (const l of listeners) l();
};

/** その source を読み直す（読めなかった行の「読み直す」。読めているものも、渡せば読み直す） */
export function retry(...sources: string[]): void {
  if (!sources.length) return;
  for (const s of sources) attempts.set(s, (attempts.get(s) ?? 0) + 1);
  generation++;
  notify();
}

/** いま読めなかったもの（読み直す対象） */
export const failedSources = (): string[] => [...failing.keys()];

/** 読めなかったものだけを読み直す。読み直した数を返す */
export function retryFailed(): number {
  const list = failedSources();
  retry(...list);
  return list.length;
}

/** その source の読み直しの回数 */
export const attemptOf = (source: string): number => attempts.get(source) ?? 0;

/** source を map に入れる。返す関数で外す（同じ source のフックが 2 つあれば、両方が外すまで残る） */
function mark(map: Map<string, number>, source: string): () => void {
  map.set(source, (map.get(source) ?? 0) + 1);
  notify();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const n = (map.get(source) ?? 1) - 1;
    if (n > 0) map.set(source, n);
    else map.delete(source);
    notify();
  };
}

/** source を「読めなかったもの」に入れる。返す関数で外す（同じ source のフックが 2 つあれば、両方が外すまで残る） */
export const markFailed = (source: string): (() => void) => mark(failing, source);

/** source を「場所が変わって読めなかったもの」（gone）に入れる。返す関数で外す */
export const markGone = (source: string): (() => void) => mark(gone, source);

/** いま場所が変わって読めないデータの種類の数 */
export const goneCount = (): number => gone.size;

/**
 * 「読めなかった N 件を読み直す」の N：読めなかったデータの一覧（listed 件）のうち、読み直せるもの。場所が変わったもの（gone）は 1 つの
 * データの種類が一覧の 1 行になるので引く（前は「読めなかった 2 件を読み直す」と言って 1 件だけ読み直していた）
 */
export const rereadableListed = (listed: number, goneN: number): number => Math.max(0, listed - goneN);

/** 場所が変わって読めないデータの種類の数（画面用） */
export function useGoneCount(): number {
  return useSyncExternalStore(subscribe, goneCount, () => 0);
}

/** いま読み直せる（読めなかった）データの種類の数 */
export const failingCount = (): number => failing.size;

/** 読み直せるものの数（0 なら「読めなかった N 件を読み直す」を出さない。場所が変わった失敗だけのとき。components/retry-button.tsx） */
export function useFailingCount(): number {
  return useSyncExternalStore(subscribe, failingCount, () => 0);
}

/**
 * 読み直せば読めるかもしれない失敗か。公開データの場所が変わった（NetError の gone：404・410・ArcGIS の「Invalid URL」）は、
 * 何度読んでも同じなので読み直さない（「読み直す」も出さない。RES-07。画面は「公開データの場所が変わりました（MICHILU の更新待ち）」）
 */
export const rereadable = (error?: NetError): boolean => error?.kind !== "gone";

/** 読み直した回数の合計（「読み直す」・「読めなかった N 件を読み直す」・つながったとき・タブに戻ったときに増える） */
export function useRetryCount(): number {
  return useSyncExternalStore(subscribe, () => generation, () => 0);
}

/** フックの effect の key（地点など）に、読み直しの回数を足す。読み直していなければ base のまま（今までと同じ key） */
export function useReadKey(source: string, base: string): string {
  const n = useSyncExternalStore(subscribe, () => attemptOf(source), () => 0);
  return n ? `${base}#${n}` : base;
}

/** 読み込み中がこれより長いと「通信が遅いようです」 */
export const SLOW_MS = 8000;

/**
 * フックが返す状態の共通の決まり。読めなかった（error）・一部読めなかった（partial）間は source を「読めなかったもの」に入れ、
 * 読み込み中が SLOW_MS より長くなったら SLOW（「読み込み中…（通信が遅いようです）」）にして返す。key は effect の key
 * （読み直すと変わるので、遅いかどうかも数え直す）
 */
export function useReadState<T extends { status: string }>(source: string, key: string, value: T, partial = false): T {
  // 場所が変わった失敗（gone）は、一括の読み直し・つながったとき・タブに戻ったときにも読み直さない（何度読んでも同じ）
  const failed = (value.status === "error" && rereadable((value as { error?: NetError }).error)) || partial;
  useEffect(() => (failed ? markFailed(source) : undefined), [source, failed]);
  // 場所が変わった失敗は、一括の読み直しの数から引くために数えておく
  const moved = value.status === "error" && !rereadable((value as { error?: NetError }).error);
  useEffect(() => (moved ? markGone(source) : undefined), [source, moved]);
  const loading = value.status === "loading";
  const [slowKey, setSlowKey] = useState<string | null>(null);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setSlowKey(key), SLOW_MS);
    return () => clearTimeout(t);
  }, [loading, key]);
  return loading && slowKey === key ? (SLOW as unknown as T) : value;
}

/** タブに戻ったときの読み直しは、この間に 1 回まで（読めない提供元に続けて読みに行かない） */
export const VISIBLE_GAP_MS = 30_000;
let lastVisible = 0;

/** タブに戻ったときに読み直すか（前に読み直してから VISIBLE_GAP_MS たっていれば読み直し、その時を覚える） */
export function visibleRetryDue(now: number): boolean {
  if (now - lastVisible < VISIBLE_GAP_MS) return false;
  lastVisible = now;
  return true;
}

/**
 * つながったとき・タブに戻ったときに、読めなかったものだけを読み直す（物件の画面が出ている間。PC・スマホ）。
 * オフラインの間に読んでいたものは、つながると lib/net.ts がそのまま続きを読むので、ここで読み直すのは読めなかったものだけ
 */
export function useAutoRetry(): void {
  useEffect(() => {
    const online = () => void retryFailed();
    const visible = () => {
      if (document.visibilityState === "visible" && failing.size && visibleRetryDue(Date.now())) retryFailed();
    };
    addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    return () => {
      removeEventListener("online", online);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
}
