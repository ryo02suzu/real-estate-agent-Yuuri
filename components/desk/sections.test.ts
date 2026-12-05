import { describe, expect, it } from "vitest";
import { sectionSummary } from "./sections";
import { pickKey, type ParcelInfo } from "../parcel-card";
import { ROADLIKE_NEIGHBORS, type Parcel } from "@/lib/roadmap/parcel";
import type { Ok, PropertyData } from "../app/use-property";

const parcel = (chibanRaw: string): Parcel => ({ kuiki: "131130001001", chiban: chibanRaw, chibanRaw, pieces: [], point: { lat: 35.66, lng: 139.7 } });
const nb = (chiban: string) => ({ kuiki: "131130001001", chiban });
const summary = (info: ParcelInfo, picked = false) =>
  sectionSummary("parcel", { result: { picked } as Ok, data: { parcels: info } as PropertyData, statuses: {} as never });

// PC のカルテの「筆・隣地」の要約は、見出しの「隣地 N筆」・比較・スマホのレポート・書類と同じ決まり（確かめ直し 2026-12-05・3回目）
describe("PC の「筆・隣地」の要約", () => {
  it("物件の筆なら、道路などの可能性がある筆を除いた隣地の数", () => {
    const info: ParcelInfo = { status: "ok", parcel: parcel("34-1"), kind: "chiban", neighbors: [nb("34-2"), nb("34-21"), nb("51-3")], roadLike: new Set([pickKey(nb("51-3"))]) };
    expect(summary(info)).toBe("隣地 2筆");
  });
  it("住所の地点の筆が隣地のとても多い筆（物件の土地ではなさそう）なら数えない（見出しにも数が無く、比較は「—」）", () => {
    const many = Array.from({ length: ROADLIKE_NEIGHBORS + 5 }, (_, i) => nb(`${100 + i}`));
    const info: ParcelInfo = { status: "ok", parcel: parcel("10-1"), kind: "address", neighbors: many };
    expect(summary(info)).toBe("住所の地点の筆（参考）");
    expect(summary({ ...info, kind: "picked" }, true)).toBe("地図で選んだ地点の筆（参考）");
    // 「この筆で進める」を押した筆は、物件の筆として数える
    expect(summary({ ...info, kind: "picked", accepted: true }, true)).toBe(`隣地 ${many.length}筆`);
  });
  it("地点の筆が道路・水路（地番なし）なら、書類と同じ「地番なし（道路・水路など）」", () => {
    const info: ParcelInfo = { status: "ok", parcel: parcel("道"), kind: "address", neighbors: [nb("34-2")] };
    expect(summary(info)).toBe("地番なし（道路・水路など）");
  });
});
