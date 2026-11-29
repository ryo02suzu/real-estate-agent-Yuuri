import { describe, expect, it } from "vitest";
import { buildLinks, findMunicipality } from "./roadmap";
import { buildSummary } from "./summary";

describe("共有の文面（lib/summary.ts）", () => {
  it("まわりの道路を柏崎市のデータで読んだときは、出典とライセンスの全文の URL を道路の行のすぐ下に（CC BY 4.0 JP）", () => {
    const kz = findMunicipality("15205")!;
    const result = { status: "ok" as const, lat: 37.3719, lng: 138.5589, matchedAddress: "新潟県柏崎市中央町５－５０", town: "中央町", approximate: false, municipality: kz, links: buildLinks(kz, 37.3719, 138.5589) };
    const roads = [{ label: "法第42条第2項道路（2026年11月26日時点）", short: "2項道路", direction: "北", distance: 6 } as never];
    const lines = buildSummary(result, { roads }).split("\n");
    const at = lines.findIndex((l) => l.startsWith("【物件のまわりの道路"));
    expect(lines[at + 1]).toContain("法第42条第2項道路");
    expect(lines[at + 2]).toBe("  （出典：柏崎市「位置指定道路」「法第42条2項道路」（CC BY 4.0 JP）（MICHILU で加工して表示）（ライセンスの全文：https://creativecommons.org/licenses/by/4.0/deed.ja））");
    expect(buildSummary(result, {})).not.toContain("ライセンスの全文");
  });
});
