import { describe, expect, it } from "vitest";
import { ASK, BRING } from "./inquiry";

describe("窓口で聞くこと・持っていくもの", () => {
  it("聞くことは道路種別から。持っていくものもある", () => {
    expect(ASK[0]).toContain("建築基準法上の種別");
    expect(BRING.length).toBeGreaterThan(0);
  });
});
