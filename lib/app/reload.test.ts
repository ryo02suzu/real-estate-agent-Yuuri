import { describe, expect, it } from "vitest";
import { attemptOf, failedSources, markFailed, retry, retryFailed, visibleRetryDue, VISIBLE_GAP_MS } from "./reload";

describe("読めなかったデータの読み直し（lib/app/reload.ts）", () => {
  it("retry はその種類の読み直しの回数だけを増やす（ほかの種類は読み直さない）", () => {
    const a = attemptOf("t-stations");
    const b = attemptOf("t-zoning");
    retry("t-stations");
    expect(attemptOf("t-stations")).toBe(a + 1);
    expect(attemptOf("t-zoning")).toBe(b);
    retry();
    expect(attemptOf("t-stations")).toBe(a + 1);
  });

  it("retryFailed は、読めなかったものだけを読み直す（読めたものは読み直さない）", () => {
    const off = markFailed("t-hazard");
    const okBefore = attemptOf("t-landPrice");
    const before = attemptOf("t-hazard");
    expect(failedSources()).toContain("t-hazard");
    expect(failedSources()).not.toContain("t-landPrice");
    const n = retryFailed();
    expect(n).toBeGreaterThanOrEqual(1);
    expect(attemptOf("t-hazard")).toBe(before + 1);
    expect(attemptOf("t-landPrice")).toBe(okBefore);
    off();
    expect(failedSources()).not.toContain("t-hazard");
    // 外したあとは読み直さない
    retryFailed();
    expect(attemptOf("t-hazard")).toBe(before + 1);
  });

  it("同じ種類のフックが 2 つ読めなかったときは、両方が外すまで読めなかったものに残る。外すのは 1 回だけ数える", () => {
    const a = markFailed("t-schools");
    const b = markFailed("t-schools");
    a();
    a();
    expect(failedSources()).toContain("t-schools");
    b();
    expect(failedSources()).not.toContain("t-schools");
  });

  it("タブに戻ったときの読み直しは、30 秒に 1 回まで（読めない提供元に続けて読みに行かない）", () => {
    const t0 = 10_000_000;
    expect(visibleRetryDue(t0)).toBe(true);
    expect(visibleRetryDue(t0 + 1000)).toBe(false);
    expect(visibleRetryDue(t0 + VISIBLE_GAP_MS - 1)).toBe(false);
    expect(visibleRetryDue(t0 + VISIBLE_GAP_MS)).toBe(true);
  });
});
