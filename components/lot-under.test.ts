import { afterEach, describe, expect, it } from "vitest";
import { clearLotOk, lotOkKey, setLotOk } from "@/lib/app/lot-ok";
import { ROADLIKE_NEIGHBORS, tileBounds, tileOf, type Parcel, type ParcelFeature, type ParcelSource, type Polygon } from "@/lib/roadmap/parcel";
import { mergeParcelSources } from "@/lib/roadmap/parcel-tiles";
import { lotUnderAt, lotUnderText, type LotUnder } from "./lot-under";

// ---- タイルの作り物（lib/roadmap/parcel.test.ts と同じ形） ----
const START = { lat: 35.66, lng: 139.7 };
const [SX, SY] = tileOf(START.lat, START.lng);
const K = "渋谷区_神南_１丁目__";

/** タイルの中の、左下 (fx, fy) から幅 fw・高さ fh（タイルに対する割合）の四角い筆 */
function box(fx: number, fy: number, fw: number, fh: number): Polygon {
  const [w, s, e, n] = tileBounds(SX, SY);
  const lng = (f: number) => w + (e - w) * f;
  const lat = (f: number) => s + (n - s) * f;
  return [
    [
      [lng(fx), lat(fy)],
      [lng(fx + fw), lat(fy)],
      [lng(fx + fw), lat(fy + fh)],
      [lng(fx), lat(fy + fh)],
      [lng(fx), lat(fy)],
    ],
  ];
}
const at = (fx: number, fy: number) => {
  const [w, s, e, n] = tileBounds(SX, SY);
  return [s + (n - s) * fy, w + (e - w) * fx] as const;
};

type Fake = { kuiki: string; chiban: string; polygon: Polygon; estimated?: "high" | "low"; sanko?: string };
function fakeSource(features: Fake[]): ParcelSource {
  return {
    async tile(x, y) {
      if (x !== SX || y !== SY) return null;
      return features.map((f): ParcelFeature => ({ kuiki: f.kuiki, chiban: f.chiban, polygons: () => [f.polygon], ...(f.estimated ? { estimated: f.estimated } : {}), ...(f.sanko ? { sanko: f.sanko } : {}) }));
    },
  };
}

/** 細長い筆「51-3W2」の右に、小さな筆を n 筆並べる（道路のように、まわりの多くの筆に接する） */
const strip = (n: number): Fake[] => [
  { kuiki: K, chiban: "51-3W2", polygon: box(0.1, 0.1, 0.01, n * 0.02) },
  ...Array.from({ length: n }, (_, i) => ({ kuiki: K, chiban: `${100 + i}`, polygon: box(0.11, 0.1 + i * 0.02, 0.02, 0.02) })),
];

const TOWN: Fake[] = [
  { kuiki: K, chiban: "39-7", polygon: box(0.4, 0.4, 0.03, 0.03) },
  { kuiki: K, chiban: "道-5", polygon: box(0.5, 0.4, 0.02, 0.2) },
  { kuiki: K, chiban: "水-2", polygon: box(0.6, 0.4, 0.02, 0.2) },
  { kuiki: K, chiban: "筆界未定地-1", polygon: box(0.7, 0.7, 0.03, 0.03) },
];

const AIM = { aim: "建物の上に合わせてください" };

afterEach(() => clearLotOk());

describe("地図で選ぶ前の、印の下の筆", () => {
  it("ふつうの筆：登記の地番と図面上の面積を 1 行で言う", async () => {
    const u = await lotUnderAt(...at(0.415, 0.415), fakeSource(TOWN));
    expect(u.status).toBe("lot");
    expect(u.status === "lot" && u.off).toBeUndefined();
    expect(lotUnderText(u, AIM)).toMatch(/^この地点の筆：39-7・約[\d,]+㎡$/);
    // 吹き出しでは、地番区域の名前も（数字は半角）
    expect(lotUnderText(u, { ...AIM, kuiki: true })).toMatch(/^この地点の筆：39-7（渋谷区神南1丁目）・約[\d,]+㎡$/);
  });

  it("道路・水路（地番なし）の筆：地番・面積を言わず、建物の上に合わせるよう案内する", async () => {
    const road = await lotUnderAt(...at(0.51, 0.5), fakeSource(TOWN));
    expect(road).toMatchObject({ status: "lot", off: "道路" });
    expect(lotUnderText(road, AIM)).toBe("道路の筆の上です。建物の上に合わせてください");
    const water = await lotUnderAt(...at(0.61, 0.5), fakeSource(TOWN));
    expect(lotUnderText(water, AIM)).toBe("水路の筆の上です。建物の上に合わせてください");
  });

  it(`隣地が ${ROADLIKE_NEIGHBORS} 筆以上の筆：道路などの可能性と言い、その地番・面積は出さない（結果の画面と同じ境目）`, async () => {
    const many = await lotUnderAt(...at(0.105, 0.3), fakeSource(strip(ROADLIKE_NEIGHBORS)));
    expect(many).toMatchObject({ status: "lot", off: "large" });
    const text = lotUnderText(many, AIM);
    expect(text).toBe("道路などの筆の可能性（建物の上に合わせてください）");
    expect(text).not.toMatch(/51-3|㎡/);
    // 1 筆少なければ、ふつうの筆（地図データの印「W2」は出さない）
    const fewer = await lotUnderAt(...at(0.105, 0.3), fakeSource(strip(ROADLIKE_NEIGHBORS - 1)));
    expect(fewer.status === "lot" && fewer.off).toBeUndefined();
    expect(lotUnderText(fewer, AIM)).toMatch(/^この地点の筆：51-3・約[\d,]+㎡$/);
  });

  it("「この筆で進める」を押してある大きな筆は、ふつうの筆として言う", async () => {
    setLotOk(lotOkKey({ kuiki: K, chibanRaw: "51-3W2" }), true);
    const u = await lotUnderAt(...at(0.105, 0.3), fakeSource(strip(ROADLIKE_NEIGHBORS)));
    expect(u.status === "lot" && u.off).toBeUndefined();
    expect(lotUnderText(u, AIM)).toMatch(/^この地点の筆：51-3・約/);
  });

  it("地番の無い筆（筆界未定地など）は呼び方だけ（データの通し番号は出さない）", async () => {
    const u = await lotUnderAt(...at(0.715, 0.715), fakeSource(TOWN));
    expect(lotUnderText(u, AIM)).toBe("この地点の筆：筆界未定地");
  });

  it("筆が無い地点・データの無い地域・読めなかった、を分けて言う（どれも選ぶことは止めない）", async () => {
    const none = await lotUnderAt(...at(0.9, 0.9), fakeSource(TOWN));
    expect(none).toEqual({ status: "none" });
    // となりのタイル（データなし）
    const [w, , e] = tileBounds(SX, SY);
    const noData = await lotUnderAt(at(0.5, 0.5)[0], e + (e - w) * 0.5, fakeSource(TOWN));
    expect(noData).toEqual({ status: "no_data" });
    const broken: ParcelSource = { tile: () => Promise.reject(new Error("offline")) };
    const error = await lotUnderAt(...at(0.415, 0.415), broken);
    expect(error).toEqual({ status: "error" });
    const texts = [none, noData, error, { status: "loading" } as LotUnder].map((u) => lotUnderText(u, AIM));
    expect(new Set(texts).size).toBe(4);
    expect(texts[0]).toBe("この地点は筆のデータなし（このまま調べられます）");
    expect(texts[1]).toBe("この辺りは筆のデータなし（このまま調べられます）");
    expect(texts[2]).toBe("筆のデータを読み込めませんでした（このまま調べられます）");
    expect(texts[3]).toBe("この地点の筆：読み込み中…");
  });

  it("あとのデータ（参考図・推定の筆）を読めずに筆が無ければ「筆のデータなし」と言わず、読めなかったと言う（確かめ直し E1）", async () => {
    const down: ParcelSource = { tile: () => Promise.reject(new Error("offline")) };
    const merged = mergeParcelSources(fakeSource(TOWN), down);
    expect(await lotUnderAt(...at(0.9, 0.9), merged)).toEqual({ status: "error" });
    // 読めた分に筆があれば、その筆を出す
    expect(lotUnderText(await lotUnderAt(...at(0.415, 0.415), merged), AIM)).toMatch(/^この地点の筆：/);
    // 読めれば、筆の無い地点は前と同じ「筆のデータなし」
    expect(await lotUnderAt(...at(0.9, 0.9), mergeParcelSources(fakeSource(TOWN), fakeSource([])))).toEqual({ status: "none" });
  });

  it("公図から推定した筆・地番参考図の筆は印を付け、面積は 10㎡ 単位の目安", () => {
    const base: Parcel = { kuiki: K, chiban: "12-3", chibanRaw: "12-3", pieces: [{ polygons: [box(0.4, 0.4, 0.031, 0.031)], tile: [SX, SY] }], point: { lat: START.lat, lng: START.lng } };
    const est = lotUnderText({ status: "lot", parcel: { ...base, estimated: "low" } }, AIM);
    expect(est).toMatch(/^この地点の筆：12-3（推定・ずれ大きめ）・約[\d,]+0㎡$/);
    const sanko = lotUnderText({ status: "lot", parcel: { ...base, sanko: "11201" } }, AIM);
    expect(sanko).toMatch(/^この地点の筆：12-3（地番参考図）・約[\d,]+0㎡$/);
  });
});
