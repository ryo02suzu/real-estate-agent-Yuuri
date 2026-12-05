import { describe, expect, it } from "vitest";
import { lotNeighbors, parcelLines, pickKey, registryNeighbors, type ParcelInfo } from "./parcel-card";
import type { Parcel } from "@/lib/roadmap/parcel";

const parcel: Parcel = { kuiki: "131130001001", chiban: "34-1", chibanRaw: "34-1", pieces: [], point: { lat: 35.66, lng: 139.7 } };
const nb = (chiban: string) => ({ kuiki: "131130001001", chiban });

/** PC の見出し「隣地 N筆」・項目の要約・比較の行は、書類の「隣地（境界の確認・承諾の相手）」・スマホの札と同じ数（確かめ直し 2026-12-05・2回目） */
describe("隣地の数（道路などの可能性がある筆を除く）", () => {
  it("道路などの可能性がある筆を除き、書類の隣地（parcelLines の neighbors から roadLike を除いたもの）と同じ数になる", () => {
    const neighbors = [nb("34-2"), nb("34-21"), nb("51-3"), nb("52-2"), nb("道")];
    const info: Extract<ParcelInfo, { status: "ok" }> = { status: "ok", parcel, kind: "chiban", neighbors, roadLike: new Set([pickKey(nb("51-3")), pickKey(nb("52-2"))]) };
    // 境界が接している地番のある筆は 4（地番の無い道路は数えない）。隣地は 2
    expect(registryNeighbors(info)).toHaveLength(4);
    expect(lotNeighbors(info).map((n) => n.chiban)).toEqual(["34-2", "34-21"]);
    const lines = parcelLines(info);
    expect(lotNeighbors(info)).toHaveLength(lines.neighbors.length - lines.roadLike.length);
  });
  it("道路などの筆が無い・分からないときは、境界が接している地番のある筆の全部", () => {
    const info: Extract<ParcelInfo, { status: "ok" }> = { status: "ok", parcel, kind: "chiban", neighbors: [nb("34-2"), nb("34-21")] };
    expect(lotNeighbors(info)).toHaveLength(2);
    expect(lotNeighbors({ ...info, roadLike: new Set() })).toHaveLength(2);
  });
});
