import { describe, expect, it } from "vitest";
import { lotFollowLine } from "./use-lot-follow";

describe("筆を探すのが遅い住所の一言（MF-09）", () => {
  it("探している間・見つかったときだけ言う。見つからない・読めないときは、待ち切ったときと同じく何も言わない", () => {
    expect(lotFollowLine("50-10", "searching")?.short).toBe("地番 50-10 の土地（筆）を探しています…");
    const found = lotFollowLine("3-1", { status: "found", result: {} as never });
    expect(found?.short).toBe("地番 3-1 の筆が見つかりました");
    expect(found?.found).toBe(true);
    expect(lotFollowLine("15-3", { status: "not_found" })).toBeNull();
    expect(lotFollowLine("15-3", { status: "no_map" })).toBeNull();
    expect(lotFollowLine("15-3", { status: "error" })).toBeNull();
  });
});
