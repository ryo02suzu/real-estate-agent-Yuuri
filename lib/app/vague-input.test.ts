import { describe, expect, it } from "vitest";
import { vagueInput } from "./vague-input";

describe("入力が足りないときの字（COPY-14）", () => {
  it("何が足りないかを言い、例を出す。判定の言葉は使わない", () => {
    expect(vagueInput("numbers").title).toBe("番地だけでは調べられません");
    expect(vagueInput("pref").title).toBe("都道府県だけでは調べられません");
    expect(vagueInput("muni").title).toBe("市区町村だけでは調べられません");
    for (const r of ["numbers", "pref", "muni"] as const) {
      expect(vagueInput(r).body).toContain("例：渋谷区神南1-19-11");
      expect(vagueInput(r).body).not.toMatch(/クリック|タップ/);
    }
    expect(vagueInput("numbers").body).toContain("地番");
  });
});
