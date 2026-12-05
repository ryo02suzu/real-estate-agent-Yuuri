import { describe, expect, it } from "vitest";
import { areaText, averageWidthM, clipRing, ringAreaM2, TSUBO_M2, tsuboNum } from "./area";
import { tileBounds, tileOf, type LngLat } from "../roadmap/parcel";

// 東京の緯度で、東西・南北に約10mの四角
const lat = 35.66;
const dLng = 10 / (111_320 * Math.cos((lat * Math.PI) / 180));
const dLat = 10 / 110_950;
const square: LngLat[] = [
  [139.7, lat],
  [139.7 + dLng, lat],
  [139.7 + dLng, lat + dLat],
  [139.7, lat + dLat],
];

describe("筆の面積", () => {
  it("10m 四方は約100㎡", () => {
    expect(ringAreaM2(square)).toBeCloseTo(100, 1);
  });

  it("四角で切り抜くと、はみ出した分を数えない", () => {
    const half = clipRing(square, [139.7, lat, 139.7 + dLng / 2, lat + 1]);
    expect(ringAreaM2(half)).toBeCloseTo(50, 1);
  });

  it("坪と㎡の表示", () => {
    expect(areaText(100)).toBe(`約100.00㎡（約${(100 / TSUBO_M2).toFixed(2)}坪）`);
  });

  it("坪の数は千の位で区切る（値は今までの小数1桁・整数の丸めのまま。COPY-07）", () => {
    expect(tsuboNum(166)).toBe("50.2");
    expect(tsuboNum(166)).toBe((166 / TSUBO_M2).toFixed(1));
    expect(tsuboNum(4081)).toBe("1,234.5");
    expect(tsuboNum(28_839, true)).toBe("8,724");
    expect(tsuboNum(221, true)).toBe("67");
  });
});

describe("筆の平均の幅（2 × 面積 ÷ 周りの長さ。道路などの隣の筆を見分ける。確かめ直し 6 の 2）", () => {
  // タイルの中の四角（m で指定。タイルの左下からのずれ）
  const [tx, ty] = tileOf(lat, 139.7);
  const rect = (x: number, y: number, fx0: number, fy0: number, wM: number, hM: number): LngLat[] => {
    const [w, s] = tileBounds(x, y);
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
    const x0 = w + fx0 / kx;
    const y0 = s + fy0 / 110_950;
    return [
      [x0, y0],
      [x0 + wM / kx, y0],
      [x0 + wM / kx, y0 + hM / 110_950],
      [x0, y0 + hM / 110_950],
    ];
  };
  it("細長い土地は幅に近く、四角い土地は一辺の半分", () => {
    expect(averageWidthM([{ polygons: [[rect(tx, ty, 50, 50, 300, 12)]], tile: [tx, ty] }])).toBeCloseTo((300 * 12) / 312, 0);
    expect(averageWidthM([{ polygons: [[rect(tx, ty, 50, 50, 110, 110)]], tile: [tx, ty] }])).toBeCloseTo(55, 0);
  });
  it("2 つのタイルに分かれた筆（のりしろで重なる）も、1 つのときと同じ幅（切り抜いた辺は周りに入れない）", () => {
    const [w, , e] = tileBounds(tx, ty);
    const tileW = (e - w) * 111_320 * Math.cos((lat * Math.PI) / 180);
    // 左のタイルの右端の 200m 手前から、右のタイルへ 200m（のりしろで 20m ずつはみ出している）
    const left = rect(tx, ty, tileW - 200, 50, 220, 12);
    const right = rect(tx + 1, ty, -20, 50, 220, 12);
    const one = averageWidthM([{ polygons: [[rect(tx, ty, 50, 50, 400, 12)]], tile: [tx, ty] }])!;
    expect(
      averageWidthM([
        { polygons: [[left]], tile: [tx, ty] },
        { polygons: [[right]], tile: [tx + 1, ty] },
      ]),
    ).toBeCloseTo(one, 1);
  });
});
