import { describe, expect, it } from "vitest";
import { okuText } from "./r-price";

describe("「地価×地図の面積」の数（計算で出した値：上から3けた以上）", () => {
  it("1億以上は億、1億未満は万で上から3けた、1万未満は円（「0万円」にしない）", () => {
    expect(okuText(1_234_000_000)).toBe("12.3億円");
    expect(okuText(302_000_000)).toBe("3.02億円");
    expect(okuText(85_000_000)).toBe("8,500万円");
    expect(okuText(1_234_567)).toBe("123万円");
    expect(okuText(567_890)).toBe("56.8万円");
    expect(okuText(70_000)).toBe("7.00万円");
    expect(okuText(9_876)).toBe("9,880円");
    expect(okuText(99_960_000)).toBe("1.00億円");
  });
});
