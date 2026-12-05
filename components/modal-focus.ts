"use client";

// 重ねて開くもの（シート・スマホの全画面の地図・街の模型・写真）のフォーカスを、本物の画面でつなぐ（決まりは lib/app/modal-stack.ts）。
// 開いたら見出し（data-modal-title）へ移し、外を inert にし、閉じたら開く前の所へ戻す。PC・スマホ共通（A11Y-01）
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { createModalStack, type ModalLayer, type ModalStack } from "@/lib/app/modal-stack";

/** 開いている間も inert にしない、画面読み上げへのお知らせの欄（結果を出した・読み直した・ひとこと） */
const LIVE = "[aria-live], [role=status], [role=alert]";

/** root とお知らせの欄を使えるまま残し、その祖先の兄弟（ほかの画面の部品）を返す */
function outside(root: HTMLElement): HTMLElement[] {
  const keep = new Set<Element>();
  const add = (el: Element | null) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) keep.add(e);
  };
  add(root);
  for (const l of document.querySelectorAll(LIVE)) if (!root.contains(l)) add(l);
  const out: HTMLElement[] = [];
  for (const k of keep) {
    const p = k.parentElement;
    if (!p || k === document.body) continue;
    for (const c of p.children) if (!keep.has(c) && c instanceof HTMLElement && !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(c.tagName)) out.push(c);
  }
  return out;
}

const visible = (el: HTMLElement) => el.isConnected && !el.closest("[inert]") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

let shared: ModalStack<HTMLElement> | null = null;
let watcher: MutationObserver | null = null;
let frame = 0;

/** ページに 1 つの重なりの決まり（サーバーでは作らない） */
function modalStack(): ModalStack<HTMLElement> {
  return (shared ??= createModalStack<HTMLElement>({
    active: () => {
      const a = document.activeElement;
      return a instanceof HTMLElement && a !== document.body ? a : null;
    },
    outside,
    isInert: (el) => el.inert,
    setInert: (el, on) => (el.inert = on),
    canFocus: visible,
    contains: (root, el) => !!el && root.contains(el),
    focus: (el) => el.focus({ preventScroll: true }),
    title: (root) => (root.matches("[data-modal-title]") ? root : root.querySelector<HTMLElement>("[data-modal-title]")),
    home: () => [...document.querySelectorAll<HTMLElement>("[data-focus-home]")].find(visible) ?? null,
    lockScroll: (on) => {
      document.body.style.overflow = on ? "hidden" : "";
    },
  }));
}

/** 開いている間に画面の部品が増えた（地図の札・ひとことなど）：inert を付け直す（描き終えてから 1 回） */
function watch(on: boolean): void {
  if (on && !watcher && typeof MutationObserver !== "undefined") {
    watcher = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => shared?.refresh());
    });
    watcher.observe(document.body, { childList: true, subtree: true });
  } else if (!on && watcher) {
    watcher.disconnect();
    watcher = null;
    cancelAnimationFrame(frame);
  }
}

/** 重ねて開いているものがあるか（PC の重ねる画面の Esc は、こちらが閉じるのを待つ。components/desk/ui.tsx） */
export const hasModal = () => !!shared?.any();

/**
 * open の間、root を重ねて開いたものにする（見出しへフォーカス・外を inert・閉じたら戻す）。
 * 返す関数は、いまいちばん上か（Esc はいちばん上だけが閉じる）。el は root の今の要素（描く所が替わるものだけ渡す）
 */
export function useModalFocus(open: boolean, root: RefObject<HTMLElement | null>, el?: HTMLElement | null): () => boolean {
  const layer = useRef<ModalLayer<HTMLElement> | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!open || !el) return;
    const s = modalStack();
    const l = s.open(el);
    layer.current = l;
    watch(true);
    return () => {
      s.close(l);
      if (layer.current === l) layer.current = null;
      watch(s.any());
    };
    // el：root の要素が替わった（シートを document.body へ移した）ら、新しい要素でつなぎ直す
  }, [open, root, el]);
  return useCallback(() => !!layer.current && !!shared?.isTop(layer.current), []);
}
