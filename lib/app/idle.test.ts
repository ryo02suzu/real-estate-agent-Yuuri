import { afterEach, describe, expect, it, vi } from "vitest";
import { afterFirst, afterLoadIdle, loadFirst, searchBusy, setSearchBusy, slowLink, stopOnSearch } from "./idle";

afterEach(() => vi.unstubAllGlobals());
/** 待ちの続き（Promise の then）を進める */
const flush = () => new Promise((r) => setTimeout(r, 0));

// 回線が遅い・データを節約する設定（PERF-05）：先読みしない
describe("回線が遅いか", () => {
  it("データ節約・2G・3G は遅い。4G・分からない（iPhone の Safari には connection が無い）は遅くない", () => {
    const cases: [object | undefined, boolean][] = [
      [{ saveData: true, effectiveType: "4g" }, true],
      [{ effectiveType: "slow-2g" }, true],
      [{ effectiveType: "2g" }, true],
      [{ effectiveType: "3g" }, true],
      [{ effectiveType: "4g" }, false],
      [{}, false],
      [undefined, false],
    ];
    for (const [connection, slow] of cases) {
      vi.stubGlobal("navigator", { connection });
      expect(slowLink()).toBe(slow);
    }
  });
});

// 先読みを始める時：ページを読み終えて、手が空いたら
describe("読み終えて手が空いたら", () => {
  function fakeWindow(readyState: string, idle: boolean) {
    const listeners: Record<string, () => void> = {};
    const calls = { idle: 0, timer: 0 };
    let idleCb: (() => void) | null = null;
    let timerCb: (() => void) | null = null;
    vi.stubGlobal("document", { readyState });
    vi.stubGlobal("window", {
      addEventListener: (n: string, f: () => void) => (listeners[n] = f),
      removeEventListener: (n: string) => delete listeners[n],
      ...(idle ? { requestIdleCallback: (f: () => void) => ((idleCb = f), ++calls.idle), cancelIdleCallback: () => (idleCb = null) } : {}),
      setTimeout: (f: () => void) => ((timerCb = f), ++calls.timer),
      clearTimeout: () => (timerCb = null),
    });
    return { listeners, calls, runIdle: () => idleCb?.(), runTimer: () => timerCb?.() };
  }
  it("読み終える前は待ち、読み終えたら手が空くのを待って呼ぶ", async () => {
    const w = fakeWindow("loading", true);
    const fn = vi.fn();
    afterLoadIdle(fn);
    expect(w.calls.idle).toBe(0);
    w.listeners.load();
    await flush();
    expect(fn).not.toHaveBeenCalled();
    w.runIdle();
    await flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("手が空いたかを聞けないブラウザ（Safari など）は、読み終えてから時間で", async () => {
    const w = fakeWindow("complete", false);
    const fn = vi.fn();
    afterLoadIdle(fn);
    expect(w.calls.timer).toBe(1);
    w.runTimer();
    await flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("先に読み終えたいもの（調べる部品。loadFirst）があれば、手が空いても、それが終わるまで待つ（読めなくても終われば呼ぶ。PERF-01）", async () => {
    const w = fakeWindow("complete", true);
    let fail!: (e: unknown) => void;
    loadFirst(new Promise((_, no) => (fail = no)));
    const fn = vi.fn();
    afterLoadIdle(fn);
    w.runIdle();
    await flush();
    expect(fn).not.toHaveBeenCalled();
    fail(new Error("読めなかった"));
    await flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("afterFirst：先に読み終えたいものが終わってから。取り消したら呼ばない", async () => {
    let done!: () => void;
    loadFirst(new Promise<void>((ok) => (done = ok)));
    const fn = vi.fn();
    const gone = vi.fn();
    afterFirst(fn);
    afterFirst(gone)();
    await flush();
    expect(fn).not.toHaveBeenCalled();
    done();
    await flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(gone).not.toHaveBeenCalled();
    // もう終わっていれば、すぐ（次の待ちの続きで）
    const now = vi.fn();
    afterFirst(now);
    await flush();
    expect(now).toHaveBeenCalledTimes(1);
  });
  it("取り消したら呼ばない（ホームを離れた）", () => {
    const w = fakeWindow("loading", true);
    const fn = vi.fn();
    const cancel = afterLoadIdle(fn);
    cancel();
    expect(w.listeners.load).toBeUndefined();
    expect(w.calls.idle).toBe(0);
    expect(fn).not.toHaveBeenCalled();
  });
});

// 調べ始めたら、読んでいる途中の急がない先読みを止める（M1）
describe("調べ始めたら先読みを止める", () => {
  afterEach(() => setSearchBusy(false));
  it("調べ始めた時に 1 回だけ呼ぶ。読み終えて外したものは呼ばない。手が空いても呼ばない", () => {
    const a = vi.fn();
    const b = vi.fn();
    stopOnSearch(a);
    const unB = stopOnSearch(b);
    unB();
    setSearchBusy(false);
    expect(a).not.toHaveBeenCalled();
    setSearchBusy(true);
    expect(searchBusy()).toBe(true);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    setSearchBusy(false);
    setSearchBusy(true);
    expect(a).toHaveBeenCalledTimes(1);
  });
});
