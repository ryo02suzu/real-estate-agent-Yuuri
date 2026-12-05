import { describe, expect, it } from "vitest";
import { BOOT_AFTER_LOAD_MS, BOOT_CHECK_SCRIPT, BOOT_PROBE, BOOT_SLOW_MS, BOOT_TEXT, BOOTED_ATTR } from "./boot-check";

type El = { id: string; tag: string; text: string; attrs: Record<string, string>; children: El[]; parentNode: El | null; style: { cssText: string }; onclick?: () => void; type?: string };

/** <head> の見張り（本物の文字列をそのまま動かす）。document・window・時計を差し替える */
function boot({ probe = true, online = true }: { probe?: boolean; online?: boolean } = {}) {
  const attrs: Record<string, string> = { "data-launch": "film" };
  const el = (tag: string): El => {
    const e: El = { id: "", tag, text: "", attrs: {}, children: [], parentNode: null, style: { cssText: "" } };
    const proxy: El = new Proxy(e, {
      set(t, k, v) {
        if (k === "textContent") t.text = v;
        else (t as Record<string | symbol, unknown>)[k] = v;
        return true;
      },
      get(t, k) {
        if (k === "setAttribute") return (a: string, v: string) => (t.attrs[a] = v);
        if (k === "appendChild")
          return (c: El) => {
            t.children.push(c);
            c.parentNode = proxy;
          };
        if (k === "removeChild") return (c: El) => (t.children = t.children.filter((x) => x !== c));
        return (t as Record<string | symbol, unknown>)[k];
      },
    });
    return proxy;
  };
  const body = el("body");
  const docListeners: Record<string, (() => void)[]> = {};
  const winListeners: Record<string, ((e?: unknown) => void)[]> = {};
  const document = {
    documentElement: {
      hasAttribute: (k: string) => k in attrs,
      removeAttribute: (k: string) => delete attrs[k],
      setAttribute: (k: string, v: string) => (attrs[k] = v),
    },
    body,
    createElement: el,
    addEventListener: (k: string, f: () => void) => (docListeners[k] ??= []).push(f),
  };
  const window: Record<string, unknown> = { addEventListener: (k: string, f: (e?: unknown) => void) => (winListeners[k] ??= []).push(f) };
  let now = 0;
  const timers: { at: number; f: () => void }[] = [];
  const setTimeout = (f: () => void, ms: number) => timers.push({ at: now + ms, f });
  const tick = (ms: number) => {
    now += ms;
    for (const t of timers.filter((t) => t.at <= now)) {
      timers.splice(timers.indexOf(t), 1);
      t.f();
    }
  };
  if (probe) new Function("window", BOOT_PROBE)(window);
  new Function("window", "document", "setTimeout", "navigator", "location", BOOT_CHECK_SCRIPT)(window, document, setTimeout, { onLine: online }, { reload() {} });
  const texts = (e: El): string[] => [e.text, ...e.children.flatMap(texts)].filter(Boolean);
  return {
    attrs,
    body,
    shown: () => body.children.map((c) => ({ id: c.id, texts: texts(c) })),
    fire: (k: string, e?: unknown) => (k === "DOMContentLoaded" ? docListeners[k] : winListeners[k])?.forEach((f) => f(e)),
    tick,
    boot: () => (attrs[BOOTED_ATTR] = ""),
    window,
  };
}

const chunkError = { target: { src: "https://example.test/_next/static/chunks/abc.js" } };

describe("画面が動き出せないときの案内（app/layout.tsx の <head>）", () => {
  it("書き方を読めない古いブラウザ：DOMContentLoaded で「このブラウザでは使えません」を出し、起動の演出を外す", () => {
    const b = boot({ probe: false });
    expect(b.shown()).toEqual([]);
    b.fire("DOMContentLoaded");
    expect(b.shown()[0].id).toBe("michilu-boot");
    expect(b.shown()[0].texts).toEqual([BOOT_TEXT.oldTitle, BOOT_TEXT.oldBody, BOOT_TEXT.oldHint]);
    expect(b.attrs["data-launch"]).toBeUndefined();
  });

  it("部品を読めず、読み終えて 8 秒たっても動き出さない：読み込み直すボタンを出す", () => {
    const b = boot();
    b.fire("error", chunkError);
    b.fire("load");
    b.tick(BOOT_AFTER_LOAD_MS - 1);
    expect(b.shown()).toEqual([]);
    b.tick(1);
    expect(b.shown()[0].texts).toEqual([BOOT_TEXT.failTitle, BOOT_TEXT.failBody, BOOT_TEXT.reload]);
    expect(b.attrs["data-launch"]).toBeUndefined();
  });

  it("オフラインなら、つながってから押すよう添える", () => {
    const b = boot({ online: false });
    b.fire("error", { target: b.window, filename: "https://example.test/_next/static/chunks/x.js" });
    b.fire("load");
    b.tick(BOOT_AFTER_LOAD_MS);
    expect(b.shown()[0].texts).toContain(BOOT_TEXT.offline);
  });

  it("8 秒の間に動き出した・部品の失敗が無い・ほかのサイトの読み込みの失敗だけ：何も出さない", () => {
    const a = boot();
    a.fire("error", chunkError);
    a.fire("load");
    a.tick(3000);
    a.boot();
    a.tick(BOOT_AFTER_LOAD_MS);
    expect(a.shown()).toEqual([]);
    const c = boot();
    c.fire("load");
    c.tick(BOOT_AFTER_LOAD_MS * 3);
    expect(c.shown()).toEqual([]);
    const d = boot();
    d.fire("error", { target: { src: "https://maps.example.test/tile.png" } });
    d.fire("load");
    d.tick(BOOT_AFTER_LOAD_MS);
    expect(d.shown()).toEqual([]);
    expect(d.attrs["data-launch"]).toBe("film");
  });

  it("40 秒たっても読み終えない：下に「通信が遅いようです」の一行だけ。読み終えたら消す。動き出していれば出さない", () => {
    const b = boot();
    b.tick(BOOT_SLOW_MS - 1);
    expect(b.shown()).toEqual([]);
    b.tick(1);
    expect(b.shown()).toEqual([{ id: "michilu-boot-slow", texts: [BOOT_TEXT.slow] }]);
    expect(b.attrs["data-launch"]).toBe("film");
    b.fire("load");
    expect(b.shown()).toEqual([]);
    const c = boot();
    c.boot();
    c.tick(BOOT_SLOW_MS);
    expect(c.shown()).toEqual([]);
  });

  it("見張りの文字列は ES5 だけ（古いブラウザでも読める）。読めるかの一行は、わざと新しい書き方", () => {
    for (const bad of ["=>", "let ", "const ", "`", "class", "?.", "??"]) expect(BOOT_CHECK_SCRIPT).not.toContain(bad);
    expect(BOOT_PROBE).toContain("static{}");
    expect(BOOT_PROBE).toContain("(?<=");
    expect(BOOT_CHECK_SCRIPT).not.toMatch(/new Function|eval\(/);
  });
});
