import { ALL_PREF_NAMES } from "./regions";
import { open } from "node:fs/promises";
import type { Source } from "pmtiles";
import { describe, expect, it } from "vitest";
import {
  BUILDING_ZOOM,
  buildingAt,
  buildingLabel,
  buildingPick,
  buildingTiles,
  buildingRows,
  plausibleArea,
  buildingSummary,
  storeysLabel,
  tilesNear,
  usageGroup,
  usageShort,
  type Building,
  type BuildingSource,
} from "./building";
import { buildingTileSource, plausibleYear } from "./building-tiles";
import SOURCE from "./data/building-source.json";
import { tileOf } from "./parcel";

/** 代表点と、範囲（代表点からの m）の建物 */
const bldg = (lng: number, lat: number, box: [number, number, number, number], props: Partial<Building> = {}): Building => ({ point: [lng, lat], box, ...props });

/** 地点 (lat, lng) から東へ ex m・北へ ny m の経度・緯度 */
const move = (lat: number, lng: number, ex: number, ny: number): [number, number] => [lng + ex / (110_950 * Math.cos((lat * Math.PI) / 180)), lat + ny / 110_950];

const LAT = 35.7295;
const LNG = 139.7109;
const [TX, TY] = tileOf(LAT, LNG, BUILDING_ZOOM);

/** 地点のタイルだけに建物がある偽のタイル */
const oneTile = (bs: Building[]): BuildingSource => ({ tile: async (x, y) => (x === TX && y === TY ? bs : null) });

describe("読むタイル", () => {
  it("タイルの真ん中なら1枚、端に近ければ隣のタイルも", () => {
    // タイルの中央の緯度経度
    const n = 2 ** BUILDING_ZOOM;
    const lng = ((TX + 0.5) / n) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (TY + 0.5)) / n))) * 180) / Math.PI;
    expect(tilesNear(lat, lng)).toEqual([[TX, TY]]);
    const lngW = (TX / n) * 360 - 180 + 1e-6;
    expect(tilesNear(lat, lngW)).toEqual([
      [TX - 1, TY],
      [TX, TY],
    ]);
  });
});

describe("地点の建物", () => {
  it("地点を範囲に含む建物のうち、代表点が近いもの", async () => {
    const [aLng, aLat] = move(LAT, LNG, 3, 2);
    const [bLng, bLat] = move(LAT, LNG, -12, 0);
    const r = await buildingAt(
      LAT,
      LNG,
      oneTile([bldg(aLng, aLat, [-8, -8, 8, 8], { usage: "共同住宅", above: 5 }), bldg(bLng, bLat, [-15, -10, 15, 10], { usage: "住宅", above: 2 })]),
    );
    expect(r?.hit?.building.usage).toBe("共同住宅");
    expect(r?.hit?.distance).toBeCloseTo(Math.hypot(3, 2), 0);
    expect(r?.others).toEqual([]);
  });

  it("物件の筆の中に代表点がある建物を先に。同じ筆のほかの建物も返す", async () => {
    // 筆：地点のまわり 20m 四方
    const sq = [move(LAT, LNG, -10, -10), move(LAT, LNG, 10, -10), move(LAT, LNG, 10, 10), move(LAT, LNG, -10, 10), move(LAT, LNG, -10, -10)];
    const near = move(LAT, LNG, -12, 0); // 筆の外（近い）
    const lot = move(LAT, LNG, 6, 0); // 筆の中
    const shed = move(LAT, LNG, -6, 7); // 筆の中だが地点は範囲の外（物置など）
    const r = await buildingAt(
      LAT,
      LNG,
      oneTile([
        bldg(near[0], near[1], [-14, -5, 14, 5], { usage: "住宅" }),
        bldg(lot[0], lot[1], [-8, -5, 8, 5], { usage: "共同住宅" }),
        bldg(shed[0], shed[1], [-2, -2, 2, 2], { usage: "その他" }),
      ]),
      [[sq]],
    );
    expect(r?.hit?.building.usage).toBe("共同住宅");
    expect(r?.hit?.onParcel).toBe(true);
    expect(r?.others.map((h) => h.building.usage)).toEqual(["その他"]);
  });

  it("地点に建物が無ければ hit は無し。PLATEAU の無い所は null", async () => {
    const far = move(LAT, LNG, 40, 0);
    expect(await buildingAt(LAT, LNG, oneTile([bldg(far[0], far[1], [-5, -5, 5, 5])]))).toEqual({ hit: undefined, others: [] });
    expect(await buildingAt(LAT, LNG, { tile: async () => null })).toBeNull();
  });

  it("タイルは地点だけで読み（筆を待たずに読める）、筆が分かってから選ぶ。結果は buildingAt と同じ（L2）", async () => {
    const sq = [move(LAT, LNG, -10, -10), move(LAT, LNG, 10, -10), move(LAT, LNG, 10, 10), move(LAT, LNG, -10, 10), move(LAT, LNG, -10, -10)];
    const lot = move(LAT, LNG, 6, 0);
    const near = move(LAT, LNG, -12, 0);
    const src = oneTile([bldg(near[0], near[1], [-14, -5, 14, 5], { usage: "住宅" }), bldg(lot[0], lot[1], [-8, -5, 8, 5], { usage: "共同住宅" })]);
    const tiles = await buildingTiles(LAT, LNG, src);
    expect(buildingPick(LAT, LNG, tiles, [[sq]])).toEqual(await buildingAt(LAT, LNG, src, [[sq]]));
    expect(buildingPick(LAT, LNG, tiles)).toEqual(await buildingAt(LAT, LNG, src));
    // 読めなかったタイルは、筆を待たずに失敗として返る
    await expect(buildingTiles(LAT, LNG, { tile: async () => Promise.reject(new Error("no answer")) })).rejects.toThrow("no answer");
  });
});

describe("建物の文字", () => {
  it("用途の短い名前と区分", () => {
    expect(usageShort("店舗等併用共同住宅")).toBe("店舗併用共同");
    expect(usageShort("共同住宅")).toBe("共同住宅");
    expect(usageShort("業務施設")).toBe("業務");
    expect(usageShort("運輸倉庫施設")).toBe("運輸倉庫");
    expect(usageGroup("店舗等併用住宅")).toBe("mixed");
    expect(usageGroup("共同住宅")).toBe("apartment");
    expect(usageGroup("商業施設")).toBe("commercial");
    expect(usageGroup(undefined)).toBe("other");
  });
  it("地図の文字・要約・行", () => {
    const b = bldg(0, 0, [0, 0, 0, 0], { usage: "共同住宅", detail: "集合住宅", above: 5, below: 1, structure: "耐火造", height: 15.24, area: 320, survey: 2021 });
    expect(buildingLabel(b)).toBe("共同住宅 5F");
    expect(buildingLabel({ name: "池袋駅", usage: "運輸倉庫施設" })).toBe("池袋駅");
    expect(storeysLabel(b)).toBe("地上5階・地下1階");
    expect(buildingSummary(b)).toBe("共同住宅・地上5階・地下1階・耐火造");
    expect(buildingRows(b).map((r) => `${r.label}：${r.value}`)).toEqual([
      "用途：共同住宅（集合住宅）",
      "階数：地上5階・地下1階",
      "構造（防火）：耐火造",
      "高さ：約15.2m",
      "建築面積の目安：約320m²",
      "調査年：2021年",
    ]);
  });
  it("建物の外形の四角の 1/20 より小さい建築面積は、形と合わない値として出さない（渋谷区のデータの「約3m²」。2026-11-29。D19）", () => {
    // 地上5階・高さ約27.9m の建物で、建築面積が 3m²、外形の四角が 18×26m
    const odd = bldg(0, 0, [-9, -13, 9, 13], { usage: "商業施設", above: 5, below: 1, height: 27.9, area: 3 });
    expect(plausibleArea(odd)).toBe(false);
    expect(buildingRows(odd).find((r) => r.label === "建築面積の目安")?.value).toBe("不明（データの値が建物の形と合いません）");
    // 小さな建物でも、四角に合う面積は出す（3×3m の四角に 6m²）
    const shed = bldg(0, 0, [-1.5, -1.5, 1.5, 1.5], { area: 6 });
    expect(plausibleArea(shed)).toBe(true);
    expect(buildingRows(shed).find((r) => r.label === "建築面積の目安")?.value).toBe("約6m²");
    // 四角の無い建物は判断しない（今までどおり出す）
    expect(plausibleArea(bldg(0, 0, [0, 0, 0, 0], { area: 3 }))).toBe(true);
    // ちょうど 1/20 は出す
    expect(plausibleArea(bldg(0, 0, [-5, -5, 5, 5], { area: 5 }))).toBe(true);
  });
  it("2 階以上で 10m² 未満の建築面積も出さない（笹塚の「地上13階・約3m²」。1/20 の決まりを通った値。見直しの 7）", () => {
    const tower = bldg(0, 0, [-2, -6, 2, 6], { usage: "共同住宅", above: 13, area: 3 });
    expect(plausibleArea(tower)).toBe(false);
    expect(buildingRows(tower).find((r) => r.label === "建築面積の目安")?.value).toBe("不明（データの値が建物の形と合いません）");
    // 四角の無い建物でも、2 階以上で 10m² 未満は出さない
    expect(plausibleArea(bldg(0, 0, [0, 0, 0, 0], { above: 2, area: 9.5 }))).toBe(false);
    // 平屋の小屋・階数の無い建物・10m² ちょうどは今までどおり出す
    expect(plausibleArea(bldg(0, 0, [-1.5, -1.5, 1.5, 1.5], { above: 1, area: 6 }))).toBe(true);
    expect(plausibleArea(bldg(0, 0, [-1.5, -1.5, 1.5, 1.5], { area: 6 }))).toBe(true);
    expect(plausibleArea(bldg(0, 0, [-2, -2, 2, 2], { above: 3, area: 10 }))).toBe(true);
  });
});

describe("建物のデータの置き場所（data/building-source.json）", () => {
  it("置き場所は空（まだ作っていない）か R2 の PMTiles。データのある市区町村は5桁のコード", () => {
    expect(SOURCE.url === "" || /^https:\/\/.+\.pmtiles$/.test(SOURCE.url)).toBe(true);
    // regions.json の都道府県（準備中の地方も、データは作る）の市区町村コード
    for (const c of SOURCE.codes) expect(/^\d{5}$/.test(c) && c.slice(0, 2) in ALL_PREF_NAMES, c).toBe(true);
    if (SOURCE.url) {
      expect(SOURCE.edition).toMatch(/^\d{4}年\d{1,2}月時点$/);
      // 東京23区は全部ある
      for (let c = 13101; c <= 13123; c++) expect(SOURCE.codes).toContain(String(c));
    }
  });
});

// scripts/building-tiles/build.py で作ったタイル（試しに作ったもの）を読むとき：BUILDING_PMTILES=<ファイル> npx vitest run lib/roadmap/building.test.ts
const FILE = process.env.BUILDING_PMTILES;
const fileSource = (path: string): Source => ({
  getKey: () => path,
  getBytes: async (offset, length) => {
    const fh = await open(path, "r");
    try {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buf, 0, length, offset);
      return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead) };
    } finally {
      await fh.close();
    }
  },
});

describe.runIf(!!FILE)("作った建物のタイル", () => {
  it("建物の範囲の内側の地点で調べると、ほとんどはその建物を選ぶ（形が無いので、範囲の重なりで外れることはある）", async () => {
    const src = buildingTileSource(fileSource(FILE!));
    // 豊島区・江戸川区の住宅地のタイルの建物。代表点から範囲の角へ 30% 寄った地点で調べる
    const sample: Building[] = [];
    for (const [lat, lng] of [
      [35.7372, 139.7462],
      [35.6838, 139.8641],
    ]) {
      const t = (await src.tile(...tileOf(lat, lng, BUILDING_ZOOM))) ?? [];
      sample.push(...t.filter((_, i) => i % Math.max(1, Math.floor(t.length / 100)) === 0).slice(0, 100));
    }
    let same = 0;
    let n = 0;
    for (const b of sample) {
      for (const [sx, sy] of [
        [1, 1],
        [-1, -1],
      ]) {
        const [lng, lat] = move(b.point[1], b.point[0], 0.3 * (sx > 0 ? b.box[2] : b.box[0]), 0.3 * (sy > 0 ? b.box[3] : b.box[1]));
        const r = await buildingAt(lat, lng, src);
        n++;
        if (r?.hit?.building.point.join() === b.point.join()) same++;
      }
    }
    expect(n).toBeGreaterThan(300);
    expect(same / n).toBeGreaterThan(0.95);
  });
  it("豊島区の住宅地：用途・階数・構造が入っている", async () => {
    const src = buildingTileSource(fileSource(FILE!));
    const t = await src.tile(...tileOf(35.7372, 139.7462, BUILDING_ZOOM));
    const withUsage = (t ?? []).filter((b) => b.usage && b.above && b.structure);
    expect(withUsage.length).toBeGreaterThan(100);
  });
});

describe("建築年", () => {
  it("不明を表す 0・1 などは出さない", () => {
    expect(plausibleYear(1)).toBeUndefined();
    expect(plausibleYear(0)).toBeUndefined();
    expect(plausibleYear(undefined)).toBeUndefined();
    expect(plausibleYear(1978)).toBe(1978);
  });
});
