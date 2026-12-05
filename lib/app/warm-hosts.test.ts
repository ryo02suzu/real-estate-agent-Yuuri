import { afterEach, describe, expect, it, vi } from "vitest";

// 検索で読みに行く所へ先につなぐ（PERF-06）：住所などは送らず、つなぐ所は検索で必ず読む所だけ
describe("先につなぐ", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  function fakeHead() {
    const links: { rel: string; href: string; crossOrigin: string | null; dataset: Record<string, string>; remove: () => void }[] = [];
    const head = {
      querySelector: (sel: string) => links.find((l) => sel === `link[data-warm="${l.dataset.warm}"]`) ?? null,
      appendChild: (l: (typeof links)[number]) => links.push(l),
    };
    vi.stubGlobal("document", {
      head,
      createElement: () => {
        const l = { rel: "", href: "", crossOrigin: null as string | null, dataset: {} as Record<string, string>, remove: () => links.splice(links.indexOf(l), 1) };
        return l;
      },
    });
    return links;
  }
  it("つなぐ所は、住所の検索・市区町村の判定・地図・ハザードの地図・データの置き場所（https の所だけ）", async () => {
    const { SEARCH_ORIGINS } = await import("./warm-hosts");
    expect(SEARCH_ORIGINS.slice(0, 4)).toEqual(["https://msearch.gsi.go.jp", "https://mreversegeocoder.gsi.go.jp", "https://cyberjapandata.gsi.go.jp", "https://disaportaldata.gsi.go.jp"]);
    for (const o of SEARCH_ORIGINS) expect(o).toMatch(/^https:\/\/[a-z0-9.-]+$/);
  });
  it("Cookie なしの preconnect を所ごとに 1 つ。8 秒の間はつなぎ直さず、そのあとは前の印を外して付け直す", async () => {
    const links = fakeHead();
    const { warmSearchHosts, SEARCH_ORIGINS } = await import("./warm-hosts");
    expect(warmSearchHosts(100_000)).toBe(true);
    expect(links.map((l) => [l.rel, l.href, l.crossOrigin])).toEqual(SEARCH_ORIGINS.map((o) => ["preconnect", o, "anonymous"]));
    expect(warmSearchHosts(105_000)).toBe(false);
    expect(links).toHaveLength(SEARCH_ORIGINS.length);
    expect(warmSearchHosts(108_000)).toBe(true);
    expect(links).toHaveLength(SEARCH_ORIGINS.length);
  });
  it("画面の無い所（書き出しの途中）では何もしない", async () => {
    const { warmSearchHosts } = await import("./warm-hosts");
    expect(warmSearchHosts(1)).toBe(false);
  });
});
