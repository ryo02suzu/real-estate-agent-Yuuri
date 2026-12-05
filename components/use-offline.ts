"use client";

// 端末がオフラインか（ブラウザの online / offline）。データの読み込みは、オフラインの間はつながるまで待って続きを読む（lib/net.ts）ので、
// そのあいだ画面に一言出す（スマホ：components/app/mobile-app.tsx、PC：components/desktop-shell.tsx、エラーの画面：app/error.tsx）
import { useSyncExternalStore } from "react";
import { checkOnline, isOffline, ONLINE_FLAG_EVENT } from "@/lib/net";

/** オフラインのときの一言（読み込みは、つながると自動で続きを読む） */
export const OFFLINE_NOTE = "オフラインです。つながると自動で読み直します。";

function subscribe(cb: () => void): () => void {
  addEventListener("online", cb);
  addEventListener("offline", cb);
  // ブラウザの印がオフラインのままでも、このサイトを読めた（lib/net.ts。印が違う）ときは、オフラインと言わない。
  // 開いたときに印がオフラインなら、本当に切れているか 1 回読んでみる
  addEventListener(ONLINE_FLAG_EVENT, cb);
  checkOnline();
  return () => {
    removeEventListener("online", cb);
    removeEventListener("offline", cb);
    removeEventListener(ONLINE_FLAG_EVENT, cb);
  };
}

export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, isOffline, () => false);
}
