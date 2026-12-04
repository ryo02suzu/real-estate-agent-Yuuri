"use client";

import { createContext, useContext, useEffect, useRef } from "react";
import type { BackStack } from "@/lib/app/back-stack";

/**
 * スマホの画面（components/app/mobile-app.tsx）が渡す「戻る」の仕組み（lib/app/back-stack.ts）。
 * PC の画面には無いので、共通の部品（components/sheet.tsx など）から呼んでも何もしない
 */
export const BackContext = createContext<BackStack | null>(null);

/**
 * 重ねて開くもの（シート・メニュー・地図・写真など）を、端末の「戻る」で閉じられるようにする。open の間だけ履歴に 1 つ積み、
 * 「戻る」が来たら onClose を呼ぶ。✕・背景・Esc で閉じたときは、積んだ分を戻す。back を渡すと、文脈の外（MobileApp 自身）でも使える
 */
export function useBackLayer(open: boolean, onClose: () => void, back?: BackStack | null) {
  const ctx = useContext(BackContext);
  const b = back === undefined ? ctx : back;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!b || !open) return;
    const l = b.addLayer(() => close.current());
    return () => l.remove();
  }, [b, open]);
}
