import { describe, expect, it } from "vitest";
import { SANKO_ATTRIBUTION_UNKNOWN, SANKO_CITIES, sankoAttributionFor } from "./sanko-data";

describe("地図の出典：描いている市町村の地番参考図だけ（PC-08）", () => {
  const kawagoe = SANKO_CITIES["11201"];
  const ichikawa = SANKO_CITIES["12203"];

  it("描いている市町村の出典だけを出す（同じ市は 1 回）", () => {
    expect(kawagoe?.name).toBe("川越市");
    const t = sankoAttributionFor(["11201", "11201", "11201"]);
    expect(t).toBe(`地番参考図：${kawagoe.credit}（市町村のオープンデータ）を加工して作成`);
    expect(t).not.toContain(ichikawa.credit);
  });

  it("2 つの市を描いていれば、両方（描いた順）", () => {
    expect(sankoAttributionFor(["11201", "12203"])).toBe(`地番参考図：${kawagoe.credit}、${ichikawa.credit}（市町村のオープンデータ）を加工して作成`);
  });

  it("描いていなければ空（出典の枠に出さない）", () => {
    expect(sankoAttributionFor([])).toBe("");
  });

  it("一覧に無いコードの筆があれば、名前の分からない筆の一言も添える（出典を落とさない）", () => {
    expect(sankoAttributionFor(["99999"])).toBe(SANKO_ATTRIBUTION_UNKNOWN);
    expect(sankoAttributionFor(["11201", ""])).toBe(`地番参考図：${kawagoe.credit}（市町村のオープンデータ）を加工して作成 | ${SANKO_ATTRIBUTION_UNKNOWN}`);
  });

  it("どの市町村の筆も、読んだらその市町村の名前の付いた出典になる（地図の初めの文は、全部の市町村を並べず名前の分からない一言。E2）", () => {
    for (const [code, c] of Object.entries(SANKO_CITIES)) expect(sankoAttributionFor([code])).toBe(`地番参考図：${c.credit}（市町村のオープンデータ）を加工して作成`);
    expect(SANKO_ATTRIBUTION_UNKNOWN).toContain("地番参考図");
  });
});
