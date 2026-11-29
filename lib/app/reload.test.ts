import { describe, expect, it } from "vitest";
import { NetError } from "../net";
import { attemptOf, failedSources, failingCount, goneCount, markFailed, markGone, rereadable, rereadableListed, retry, retryFailed, visibleRetryDue, VISIBLE_GAP_MS } from "./reload";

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
  it("公開データの場所が変わった失敗（gone）は読み直さない。ほかの失敗・わけの分からない失敗は読み直す（RES-07）", () => {
    expect(rereadable(new NetError("gone", "市のデータ", 400))).toBe(false);
    for (const k of ["offline", "noanswer", "server", "blocked", "unreadable"] as const) expect(rereadable(new NetError(k, "市のデータ")), k).toBe(true);
    expect(rereadable(undefined)).toBe(true);
  });

  it("読み直せるものの数（一括の読み直しを出すか）は、入れる・外すと変わる", () => {
    const before = failingCount();
    const off = markFailed("gone-test");
    expect(failingCount()).toBe(before + 1);
    off();
    expect(failingCount()).toBe(before);
  });

  it("「読めなかった N 件を読み直す」の N は、場所が変わったもの（読み直さない）を引いた数", () => {
    // 柏崎市の道路（場所が変わった）とハザード（サーバーの不具合）が読めなかった：前は「2 件」と言って 1 件だけ読み直していた
    const before = goneCount();
    const off = markGone("t-roads");
    const off2 = markGone("t-roads");
    expect(goneCount()).toBe(before + 1);
    expect(rereadableListed(2, goneCount() - before)).toBe(1);
    off();
    off2();
    expect(goneCount()).toBe(before);
    expect(rereadableListed(2, 0)).toBe(2);
    expect(rereadableListed(1, 1)).toBe(0);
    // retryFailed は場所が変わったものを読み直さない
    expect(failedSources()).not.toContain("t-roads");
  });
});
