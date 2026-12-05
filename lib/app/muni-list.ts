// 対応している市区町村の一覧（lib/roadmap/municipalities.ts の MUNICIPALITIES）を、使うときに読む（PERF-01）。
// 一覧は市区町村ごとの公式の地図・図の割り付けまで入った大きな表（約 0.8MB）で、前は画面が動き出す前に必ず読んでいた。
// 今は、調べるとき（app/page.tsx が調べる部品と一緒に読む）・手が空いたとき・一覧や数を出す画面を開いたときに読む。
// 読めなかったら failed（画面は数を「—」・一覧を「読み込めませんでした」にする。次に開いたときに読み直す）
import { useEffect, useSyncExternalStore } from "react";
import type { Municipality } from "@/lib/roadmap/municipalities";
import { importRetry } from "@/lib/net";

type State = { list: Municipality[] | null; failed: boolean };

let state: State = { list: null, failed: false };
let loading: Promise<Municipality[]> | null = null;
const subs = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const f of subs) f();
}

/** 一覧を読む（同時に呼んでも 1 回。読めなかったら、次に呼んだときに読み直す） */
export function loadMunicipalities(): Promise<Municipality[]> {
  loading ??= importRetry(() => import("@/lib/roadmap/municipalities"), 3, "市区町村の一覧").then(
    (m) => {
      set({ list: m.MUNICIPALITIES, failed: false });
      return m.MUNICIPALITIES;
    },
    (e: unknown) => {
      loading = null;
      set({ list: null, failed: true });
      throw e;
    },
  );
  return loading;
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const SERVER: State = { list: null, failed: false };

/**
 * 一覧と、読めなかったか。want が true になったら読み始める（シートを開いたとき・数を出す画面を出したとき）。
 * 読めていれば want に関係なくすぐ返す
 */
export function useMunicipalities(want = true): State {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER,
  );
  useEffect(() => {
    if (want && !state.list) void loadMunicipalities().catch(() => {});
  }, [want]);
  return s;
}
