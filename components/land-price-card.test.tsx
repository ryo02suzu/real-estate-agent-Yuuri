import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LandPriceLine } from "./land-price-card";
import { loaded } from "./result-view";
import type { LandPriceHit } from "@/lib/roadmap/land-price";

const pt = (no: string, usage: LandPriceHit["usage"], price: number, distance: number): LandPriceHit => ({ kind: "公示", no, point: [139.48, 35.92], price, change: 2.7, usage, year: 2026, history: [], distance, bearing: "東" });
// 一番近い地点は住宅地、商業地の地点は 6 番目（近い5地点の外）
const hits = [pt("川越-1", "住宅地", 190_000, 230), pt("川越-2", "住宅地", 180_000, 300), pt("川越-3", "住宅地", 170_000, 350), pt("川越-4", "住宅地", 160_000, 380), pt("川越-6", "住宅地", 150_000, 400), pt("川越5-4", "商業地", 331_000, 410)];
const state = { status: "ok" as const, hits, rosenka: [] };

/** PC の概要の「近くの地価」・書類の販売図面は、相場の見出し・スマホ・3D の札と同じ地点（D12。2026-12-05） */
describe("近くの地価の代表の地点", () => {
  it("PC の概要の行：用途地域を渡すと、それに合う用途の地点（渡さなければ一番近い地点）", () => {
    const pc = renderToStaticMarkup(<LandPriceLine state={state} youto="商業地域" onOpen={() => {}} />);
    expect(pc).toContain("33.1万円");
    expect(pc).toContain("商業地・約410m");
    const plain = renderToStaticMarkup(<LandPriceLine state={state} onOpen={() => {}} />);
    expect(plain).toContain("19万円");
    expect(plain).toContain("住宅地・約230m");
  });

  it("書類に渡す形：一覧は近い5地点、代表の地点は全部の地点から選ぶ", () => {
    const input = loaded({
      zoning: { status: "ok", zoning: { youto: [{ name: "商業地域", code: 10, bcr: 80, far: 400 }], youtoNear: [], senbiki: "市街化区域", tokei: true, jyuntoshi: false, koudoti: false, others: [] } },
      parcels: { status: "loading" },
      roads: { status: "loading" },
      hazard: { status: "loading" },
      building: { status: "loading" },
      landPrice: state,
      schools: { status: "loading" },
    } as unknown as Parameters<typeof loaded>[0]);
    expect(input.landPrice?.map((h) => h.no)).toEqual(["川越-1", "川越-2", "川越-3", "川越-4", "川越-6"]);
    expect(input.landRef?.no).toBe("川越5-4");
  });
});
