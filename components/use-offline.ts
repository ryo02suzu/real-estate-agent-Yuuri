"use client";

// 端末がオフラインか（ブラウザの online / offline）。データの読み込みは、オフラインの間はつながるまで待って続きを読む（lib/net.ts）ので、
// そのあいだ画面に一言出す（スマホ：components/app/mobile-app.tsx、PC：components/desktop-shell.tsx、エラーの画面：app/error.tsx）
import { useSyncExternalStore } from "react";

/** オフラインのときの一言（読み込みは、つながると自動で続きを読む） */
export const OFFLINE_NOTE = "オフラインです。つながると自動で読み直します。";

export function useOffline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      addEventListener("online", cb);
      addEventListener("offline", cb);
      return () => {
        removeEventListener("online", cb);
        removeEventListener("offline", cb);
      };
    },
    () => !navigator.onLine,
    () => false,
  );
}
