import { afterEach, describe, expect, it, vi } from "vitest";
import { afterLoadIdle, slowLink } from "./idle";

afterEach(() => vi.unstubAllGlobals());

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
  it("読み終える前は待ち、読み終えたら手が空くのを待って呼ぶ", () => {
    const w = fakeWindow("loading", true);
    const fn = vi.fn();
    afterLoadIdle(fn);
    expect(w.calls.idle).toBe(0);
    w.listeners.load();
    expect(fn).not.toHaveBeenCalled();
    w.runIdle();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("手が空いたかを聞けないブラウザ（Safari など）は、読み終えてから時間で", () => {
    const w = fakeWindow("complete", false);
    const fn = vi.fn();
    afterLoadIdle(fn);
    expect(w.calls.timer).toBe(1);
    w.runTimer();
    expect(fn).toHaveBeenCalledTimes(1);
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
