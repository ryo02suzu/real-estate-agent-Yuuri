import { afterEach, describe, expect, it, vi } from "vitest";
import { EARLY_ATTR, EARLY_SEARCH_SCRIPT } from "./early-search";

type Submit = { defaultPrevented: boolean; target: unknown };

/** <head> の文字列を、ブラウザのまねの中で動かす（submit を聞く関数と、html に付けた印を返す） */
function run(wide = false) {
  const handlers: ((e: Submit) => void)[] = [];
  const attrs = new Map<string, string>();
  vi.stubGlobal("addEventListener", (type: string, fn: (e: Submit) => void) => type === "submit" && handlers.push(fn));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && /min-width: 1024px/.test(q) }));
  vi.stubGlobal("document", { documentElement: { setAttribute: (k: string, v: string) => attrs.set(k, v), removeAttribute: (k: string) => attrs.delete(k) } });
  new Function(EARLY_SEARCH_SCRIPT)();
  const blur = vi.fn();
  const form = (value: string, opts: { role?: string; action?: string } = {}) => ({
    getAttribute: (k: string) => (k === "role" ? (opts.role ?? "search") : k === "action" ? (opts.action ?? "javascript:throw new Error('React form unexpectedly submitted.')") : null),
    elements: { q: { value, blur } },
  });
  const submit = (target: unknown, defaultPrevented = false) => handlers.forEach((h) => h({ defaultPrevented, target }));
  return { submit, form, blur, marked: () => attrs.has(EARLY_ATTR) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * 画面が動き出す前に検索欄で「検索」を押したら、すぐ「調べています」を出す（確かめ直し 5 の MF-04 の続き）。前は動き出すまで
 * 何も変わらず、遅い回線では何十秒も押せたのか分からなかった
 */
describe("動き出す前の「検索」（EARLY_SEARCH_SCRIPT）", () => {
  it("React が覚えるフォーム（action が javascript:）に字があれば、印を付けてキーボードを閉じる", () => {
    const t = run();
    t.submit(t.form("渋谷区神南1-19-11"));
    expect(t.marked()).toBe(true);
    expect(t.blur).toHaveBeenCalledTimes(1);
  });
  it("動き出したあと（React が止めた）・空の欄・「地番」だけ・ほかのフォーム・PC の幅では何もしない", () => {
    const cases: [ReturnType<typeof run>, (t: ReturnType<typeof run>) => void][] = [
      [run(), (t) => t.submit(t.form("渋谷区神南1-19-11"), true)],
      [run(), (t) => t.submit(t.form("  "))],
      [run(), (t) => t.submit(t.form("地番 "))],
      [run(), (t) => t.submit(t.form("渋谷区", { role: "form" }))],
      [run(), (t) => t.submit(t.form("渋谷区", { action: "/search" }))],
      [run(true), (t) => t.submit(t.form("渋谷区神南1-19-11"))],
    ];
    for (const [t, act] of cases) {
      act(t);
      expect(t.marked()).toBe(false);
      expect(t.blur).not.toHaveBeenCalled();
    }
  });
  it("おかしな submit（target が無い）でも投げない", () => {
    const t = run();
    expect(() => t.submit(null)).not.toThrow();
    expect(t.marked()).toBe(false);
  });
});
