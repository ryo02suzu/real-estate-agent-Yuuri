import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 地図の部品（maplibre）は読まず、版だけ返す
vi.mock("./globe-flight", () => ({ MAPLIBRE_VERSION: "9.9.9" }));

/** 地球の絵（Image）を読んだ回数。すぐ届いたことにする */
let images = 0;
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  crossOrigin = "";
  set src(_: string) {
    images++;
    setTimeout(() => this.onload?.(), 0);
  }
}
const flush = () => new Promise((r) => setTimeout(r, 0));

let fetches: string[] = [];
/** fetch に渡された止める合図 */
let signals: AbortSignal[] = [];
/** true の間は、fetch がすぐには届かない（止められたら失敗する） */
let hang = false;
beforeEach(() => {
  vi.resetModules();
  images = 0;
  fetches = [];
  signals = [];
  hang = false;
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("fetch", (u: string, init?: { signal?: AbortSignal }) => {
    fetches.push(u);
    if (init?.signal) signals.push(init.signal);
    if (!hang) return Promise.resolve({ ok: true });
    return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function load() {
  const idle = await import("@/lib/app/idle");
  const space = await import("./flight-space");
  return { ...idle, ...space };
}

// 調べている間は、地球の演出の先読みを読み始めない（2 回目からの検索が、先読みと回線を取り合って遅れていた。M1）
describe("地球の演出の先読み（prefetchFlight）", () => {
  it("調べている・物件を見ている間は何も読まない。ホームに戻って手が空いたら読む", async () => {
    const s = await load();
    s.setSearchBusy(true);
    s.prefetchFlight();
    await flush();
    expect(fetches).toEqual([]);
    expect(images).toBe(0);
    s.setSearchBusy(false);
    s.prefetchFlight();
    await flush();
    await flush();
    expect(fetches).toEqual(["/maplibre/9.9.9/maplibre-gl-worker.mjs", "/maplibre/9.9.9/maplibre-gl-shared.mjs"]);
    expect(s.flightReady().ready).toBe(true);
  });

  it("読み始めたあとに調べ始めたら、裏方のファイルは読まない（読む時に確かめる）。そろわなかったことにして、次に読み直す", async () => {
    const s = await load();
    s.prefetchFlight();
    // 演出の部品を読んでいる間に「検索」
    s.setSearchBusy(true);
    await flush();
    await flush();
    expect(fetches).toEqual([]);
    expect(s.flightReady().ready).toBe(false);
    s.setSearchBusy(false);
    s.prefetchFlight();
    await flush();
    await flush();
    expect(fetches).toHaveLength(2);
    expect(s.flightReady().ready).toBe(true);
  });

  it("裏方のファイルを読んでいる途中に調べ始めたら、止めて、そろわなかったことにする。手が空いたら読み直す", async () => {
    const s = await load();
    hang = true;
    s.prefetchFlight();
    await flush();
    expect(fetches).toHaveLength(2);
    expect(signals).toHaveLength(2);
    s.setSearchBusy(true);
    expect(signals.every((x) => x.aborted)).toBe(true);
    await flush();
    await flush();
    expect(s.flightReady().ready).toBe(false);
    hang = false;
    s.setSearchBusy(false);
    s.prefetchFlight();
    await flush();
    await flush();
    expect(fetches).toHaveLength(4);
    expect(s.flightReady().ready).toBe(true);
  });

  it("読み終えたあとに調べ始めても、そろったまま（止めるものが無い）", async () => {
    const s = await load();
    s.prefetchFlight();
    await flush();
    await flush();
    expect(s.flightReady().ready).toBe(true);
    s.setSearchBusy(true);
    expect(signals.some((x) => x.aborted)).toBe(false);
    expect(s.flightReady().ready).toBe(true);
  });

  it("測ってから時間が経っていたら、そろっていないことにする（「検索」を押した時なので、その場では読み直さない）", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const s = await load();
    s.prefetchFlight();
    await flush();
    await flush();
    expect(s.flightReady().ready).toBe(true);
    const before = fetches.length;
    now += s.READY_FOR_MS + 1;
    expect(s.flightReady().ready).toBe(false);
    await flush();
    await flush();
    expect(fetches.length).toBe(before);
    // ホームに戻って手が空いたら、また読む
    s.prefetchFlight();
    await flush();
    await flush();
    expect(fetches.length).toBe(before + 2);
    expect(s.flightReady().ready).toBe(true);
  });
});
