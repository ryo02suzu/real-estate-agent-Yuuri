import { ALL_PREF_NAMES, PREF_NAMES } from "./regions";
import { open, stat } from "node:fs/promises";
import { PMTiles, tileIdToZxy, type Source } from "pmtiles";
import { describe, expect, it } from "vitest";
import SRC from "./data/land-price-source.json";
import {
  LAND_PRICE_ZOOM,
  approxYen,
  asOfText,
  changeText,
  distanceText,
  landPriceRows,
  landPriceSummary,
  nearestLandPrices,
  priceNum,
  priceText,
  round3,
  stationLabel,
  stationText,
  tsuboText,
  type LandPricePoint,
  type LandPriceSource,
} from "./land-price";
import { decodeLandPrice, landPriceTileSource } from "./land-price-tiles";
import { tileOf } from "./parcel";

const pt = (lng: number, lat: number, props: Partial<LandPricePoint> = {}): LandPricePoint => ({
  kind: "公示",
  no: "テスト-1",
  point: [lng, lat],
  price: 300_000,
  usage: "住宅地",
  year: 2026,
  history: [],
  ...props,
});

/** 画面の価格の書き方（「3.96万円/㎡」「1,234.5万円/㎡」「8,350円/㎡」）から円の値に読み戻す（小数を浮動小数で掛けずに、けたを並べて読む） */
function readBack(text: string): number {
  const m = text.match(/^([\d,]+)(?:\.(\d{1,4}))?(万)?円\/㎡$/);
  if (!m) return NaN;
  const int = Number(m[1].replace(/,/g, ""));
  return m[3] ? int * 10_000 + Number((m[2] ?? "").padEnd(4, "0")) : m[2] ? NaN : int;
}

describe("地価の文字", () => {
  it("価格・坪単価・前年比・距離・時点", () => {
    // ㎡あたり：PC・スマホ・書類で同じ書き方（COPY-07）。公表された値は丸めない：万で、小数は要るだけ・終わりの 0 は書かない。1万未満は円（確かめ直し 7 の HIGH-1）
    expect(priceText(4_410_000)).toBe("441万円/㎡");
    expect(priceText(3_140_000)).toBe("314万円/㎡");
    expect(priceText(455_000)).toBe("45.5万円/㎡");
    expect(priceText(450_000)).toBe("45万円/㎡");
    expect(priceText(331_000)).toBe("33.1万円/㎡");
    expect(priceText(39_600)).toBe("3.96万円/㎡");
    expect(priceText(23_600)).toBe("2.36万円/㎡");
    expect(priceText(10_700)).toBe("1.07万円/㎡");
    expect(priceText(1_235_000)).toBe("123.5万円/㎡");
    expect(priceText(12_340_000)).toBe("1,234万円/㎡");
    expect(priceText(12_345_000)).toBe("1,234.5万円/㎡");
    expect(priceText(8_350)).toBe("8,350円/㎡");
    expect(priceText(10_000)).toBe("1万円/㎡");
    expect(priceText(999_999)).toBe("99.9999万円/㎡");
    // 計算で出した値（取引の総額÷面積・平均・中央値）：上から3けた・「約」付き。どの桁でも3けたを全部書く（終わりの 0 も）
    expect(priceText(140_000_000 / 60, true)).toBe("約233万円/㎡");
    expect(priceText(17_712_345, true)).toBe("約1,770万円/㎡");
    expect(priceText(20_150_000, true)).toBe("約2,020万円/㎡");
    expect(priceText(83_456, true)).toBe("約8.35万円/㎡");
    expect(priceText(79_123, true)).toBe("約7.91万円/㎡");
    expect(priceText(70_012, true)).toBe("約7.00万円/㎡");
    expect(priceText(455_555, true)).toBe("約45.6万円/㎡");
    expect(priceText(700_400, true)).toBe("約70.0万円/㎡");
    expect(priceText(99_960, true)).toBe("約10.0万円/㎡");
    expect(priceText(8_346, true)).toBe("約8,350円/㎡");
    expect(priceNum(3_140_000)).toBe("314万");
    expect(priceNum(17_710_000)).toBe("1,771万");
    expect(priceNum(8_350)).toBe("8,350");
    expect(round3(2_333_333)).toBe(2_330_000);
    expect(round3(999)).toBe(999);
    expect(round3(0)).toBe(0);
    expect(approxYen(20_150_000)).toBe(20_200_000);
    // 1坪 = 400/121 ㎡。㎡の価格から計算した目安なので「約」。どの桁でも上から3けた以上（確かめ直し 7 の HIGH-2）
    expect(tsuboText(190_000)).toBe("坪 約62.8万円");
    expect(tsuboText(53_100)).toBe("坪 約17.6万円");
    expect(tsuboText(300_000)).toBe("坪 約99.2万円");
    expect(tsuboText(25_000)).toBe("坪 約8.26万円");
    expect(tsuboText(3_140_000)).toBe("坪 約1,038万円");
    expect(tsuboText(331_000)).toBe("坪 約109万円");
    expect(tsuboText(67_100_000)).toBe("坪 約2.22億円");
    expect(tsuboText(50_000_000)).toBe("坪 約1.65億円");
    expect(tsuboText(51_425_000)).toBe("坪 約1.70億円");
    expect(tsuboText(400_000_000)).toBe("坪 約13.2億円");
    expect(tsuboText(30_240_000)).toBe("坪 約9,997万円");
    expect(tsuboText(30_250_000)).toBe("坪 約1.00億円");
    expect(tsuboText(2_000)).toBe("坪 約6,610円");
    expect(changeText(11.4)).toBe("+11.4%");
    expect(changeText(-1)).toBe("-1.0%");
    expect(changeText(0)).toBe("±0%");
    expect(changeText(undefined)).toBe("新規");
    expect(distanceText(3)).toBe("約10m");
    expect(distanceText(324)).toBe("約320m");
    expect(distanceText(1249)).toBe("約1.2km");
    expect(asOfText({ kind: "公示", year: 2026 })).toBe("2026年1月1日時点");
    expect(asOfText({ kind: "調査", year: 2026 })).toBe("2026年7月1日時点");
  });

  it("公表された値はどんな整数でも丸めない（取引の単価の欄のような端数のある値も）。計算で出した値は上から3けたで「約」", () => {
    // 1 円から 3 億円までの、端数の出方が違う値（1けたずつ違う値・ばらばらの値）
    const values = [1, 9, 10, 99, 9_999, 10_000, 10_001, 12_345, 99_999, 100_001, 1_060_000, 1_234_567, 9_999_999, 10_000_001, 123_456_789, 300_000_000];
    for (let v = 1; v < 3e8; v = Math.floor(v * 1.37) + 7) values.push(v);
    for (const v of values) {
      expect(readBack(priceText(v)), `${v}`).toBe(v);
      const a = priceText(v, true);
      expect(a.startsWith("約"), a).toBe(true);
      // 上から3けた：「約」と区切り・小数点を除いた数字が、1万以上なら少なくとも3けた
      if (v >= 10_000) expect(a.replace(/[^\d]/g, "").replace(/^0+/, "").length, a).toBeGreaterThanOrEqual(3);
      expect(readBack(a.slice(1)), a).toBe(approxYen(v));
    }
  });

  it("要約と詳しい行", () => {
    const p = pt(139.7, 35.7, {
      no: "千代田-1",
      price: 4_410_000,
      change: 11.4,
      address: "東京都 千代田区三番町6番25",
      area: 969,
      use: "共同住宅",
      structure: "SRC",
      above: 10,
      roadType: "区道",
      roadDir: "南",
      roadWidth: 11,
      station: "半蔵門",
      stationM: 500,
      zone: "2住居",
      bcr: 60,
      far: 400,
      fire: "防火",
      plan: "市街化",
      history: [
        { year: 2025, price: 3_960_000 },
        { year: 2026, price: 4_410_000 },
      ],
    });
    expect(landPriceSummary(p)).toBe("地価公示 千代田-1（住宅地）441万円/㎡（+11.4%）");
    expect(landPriceRows(p).map((r) => `${r.label}：${r.value}`)).toEqual([
      "所在及び地番：東京都 千代田区三番町6番25",
      "地積：969㎡",
      "利用の現況：共同住宅（鉄骨鉄筋コンクリート造 地上10階）",
      "前面道路：南側・幅員11m・区道",
      "最寄り駅：半蔵門（約500m）",
      "法令上の制限：第二種住居地域・建蔽率60%・容積率400%・防火地域",
      "価格の推移：2025年 396万円→2026年 441万円",
    ]);
  });
});

describe("駅のすぐ近くの地点・地価調査の番号（国と府の公式の書き方）", () => {
  // 国土数値情報の説明：地価調査の「最寄り駅迄の道路距離」は「駅接面の場合は 0・駅近接の場合は 1」。地価公示は「交通施設との近接状況」
  // （近接・接面・駅前広場接面）。1 を距離として「約1m」と出していた（140地点）
  it("駅の区分があれば、距離ではなく区分で出す", () => {
    expect(stationText({ station: "京橋", stationNear: "近接" })).toBe("京橋（近接）");
    expect(stationText({ station: "高円寺", stationNear: "接面" })).toBe("高円寺（接面）");
    expect(stationText({ station: "東京", stationNear: "駅前広場接面" })).toBe("東京（駅前広場接面）");
    // 最寄りが駅ではない地点（鉄道の無い所のバス停・国道）もあるので、「駅に」とは書かない
    expect(stationText({ station: "清水バス停", stationNear: "近接" })).toBe("清水バス停（近接）");
    expect(stationText({ station: "国道13号", stationNear: "接面" })).toBe("国道13号（接面）");
    expect(stationText({ station: "半蔵門", stationM: 500 })).toBe("半蔵門（約500m）");
    expect(stationText({ station: "半蔵門", stationM: 1500 })).toBe("半蔵門（約1,500m）");
    // 一覧の1行
    // 一覧の1行は何の距離か分かるように（前は「京橋 近接」「半蔵門 500m」。COPY-21）。駅ではない所もあるので「駅」は足さない。
    // 距離は計算の値なので、詳しい行と同じく「約」を付ける（確かめ直し 7）
    // 「川越市まで540m」は市までの距離に読めた（駅の名前が市・町・村で終わる所がある。確かめ直し 7）ので、「最寄り：」を前に付ける
    expect(stationText({ station: "京橋", stationNear: "近接" }, true)).toBe("最寄り：京橋・近接");
    expect(stationText({ station: "高円寺", stationNear: "接面" }, true)).toBe("最寄り：高円寺・接面");
    expect(stationText({ station: "東京", stationNear: "駅前広場接面" }, true)).toBe("最寄り：東京・駅前広場に接面");
    expect(stationText({ station: "国道13号", stationNear: "接面" }, true)).toBe("最寄り：国道13号・接面");
    expect(stationText({ station: "半蔵門", stationM: 500 }, true)).toBe("最寄り：半蔵門・約500m");
    expect(stationText({ station: "半蔵門", stationM: 1500 }, true)).toBe("最寄り：半蔵門・約1,500m");
    expect(stationText({ station: "川越市", stationM: 540 }, true)).toBe("最寄り：川越市・約540m");
    // 区分の入っていない前の版のタイルの、距離 0 の地価公示
    expect(stationText({ station: "東京", stationM: 0 })).toBe("東京（すぐ近く）");
    expect(stationText({ station: "東京", stationM: 0 }, true)).toBe("最寄り：東京・すぐ近く");
    expect(stationText({})).toBe("");
  });

  it("詳しい行の見出し：バス停・港・インターチェンジ・国道は「最寄り駅」でなく「交通施設」（確かめ直し 7）", () => {
    for (const n of ["清水バス停", "本町停", "宮交バス綾待合所停留所", "新島港", "宮島桟橋", "大島港フェリーターミナル", "東松山IC", "国道13号", "県道山形天童線", "BRT大船渡", "淡路交通都志", "多良間空港"])
      expect(stationLabel(n)).toBe("交通施設");
    for (const n of ["半蔵門", "川越市", "港南台", "港北", "空港通り", "阪急伊丹", "大手町"]) expect(stationLabel(n)).toBe("最寄り駅");
    const bus = { kind: "調査", no: "テスト(県)-1", point: [140, 36], price: 30_000, usage: "住宅地", year: 2026, history: [], station: "本町停", stationM: 200 } as LandPricePoint;
    expect(landPriceRows(bus).find((r) => r.value.startsWith("本町停"))?.label).toBe("交通施設");
  });

  it("タイルの読み込み：新しいタイルは sn、前の版のタイルは地価調査の距離の印（0・1）から区分を読む", () => {
    const at: [number, number] = [139.7, 35.7];
    // 新しいタイル（sn があり、距離は入っていない）
    expect(decodeLandPrice({ k: 0, no: "千代田5-2", sta: "東京", sn: "駅前広場接面", y: 2026 }, at)).toMatchObject({ stationNear: "駅前広場接面", stationM: undefined });
    expect(decodeLandPrice({ k: 1, no: "中央(都)5-1", sta: "馬喰町", sn: "近接", y: 2026 }, at)).toMatchObject({ stationNear: "近接", stationM: undefined });
    // 前の版のタイル：地価調査の 1 は「近接」、0 は「接面」。距離としては出さない
    expect(decodeLandPrice({ k: 1, no: "中央(都)5-1", sta: "馬喰町", sd: 1, y: 2026 }, at)).toMatchObject({ stationNear: "近接", stationM: undefined });
    expect(decodeLandPrice({ k: 1, no: "杉並(都)5-1", sta: "高円寺", sd: 0, y: 2026 }, at)).toMatchObject({ stationNear: "接面", stationM: undefined });
    expect(decodeLandPrice({ k: 1, no: "杉並(都)-3", sta: "荻窪", sd: 350, y: 2026 }, at)).toMatchObject({ stationNear: undefined, stationM: 350 });
    // 地価公示は、前の版のタイルでは区分が分からない（距離 0 のまま）。1m は本当の距離ではありえないが、印ではないので変えない
    expect(decodeLandPrice({ k: 0, no: "千代田5-2", sta: "東京", sd: 0, y: 2026 }, at)).toMatchObject({ stationNear: undefined, stationM: 0 });
    // 駅名の無い地点、知らない区分
    expect(decodeLandPrice({ k: 1, no: "檜原(都)-1", sd: 0, y: 2026 }, at).stationNear).toBeUndefined();
    expect(decodeLandPrice({ k: 0, no: "千代田-1", sta: "半蔵門", sn: "？", sd: 500, y: 2026 }, at)).toMatchObject({ stationNear: undefined, stationM: 500 });
  });

  it("地価調査の番号は、大阪府・京都府では「(府)」（前の版のタイルの「(県)」を読み替える）", () => {
    const at: [number, number] = [135.5, 34.7];
    expect(decodeLandPrice({ k: 1, no: "都島(県)-1", a: "大阪府 大阪市都島区友渕町1丁目4番", y: 2026 }, at).no).toBe("都島(府)-1");
    expect(decodeLandPrice({ k: 1, no: "上京(県)-3", a: "京都府 京都市上京区室町通", y: 2026 }, at).no).toBe("上京(府)-3");
    expect(decodeLandPrice({ k: 1, no: "岸和田(府)-8", a: "大阪府 岸和田市", y: 2026 }, at).no).toBe("岸和田(府)-8");
    // ほかの県・東京都はそのまま。地価公示には付かない
    expect(decodeLandPrice({ k: 1, no: "神戸中央(県)5-1", a: "兵庫県 神戸市中央区", y: 2026 }, at).no).toBe("神戸中央(県)5-1");
    expect(decodeLandPrice({ k: 1, no: "千代田(都)5-1", a: "東京都 千代田区", y: 2026 }, at).no).toBe("千代田(都)5-1");
    expect(decodeLandPrice({ k: 0, no: "大阪北5-1", a: "大阪府 大阪市北区", y: 2026 }, at).no).toBe("大阪北5-1");
  });
});

describe("物件の近くの地点", () => {
  it("まわりのタイルも読み、近い順に。遠すぎる地点は外す", async () => {
    const LAT = 35.7;
    const LNG = 139.7;
    const [tx, ty] = tileOf(LAT, LNG, LAND_PRICE_ZOOM);
    const near = pt(LNG + 0.003, LAT, { no: "近い" }); // 東へ約270m
    const north = pt(LNG, LAT + 0.009, { no: "北", kind: "調査" }); // 北へ約1km（上のタイルかもしれない）
    const far = pt(LNG + 0.05, LAT, { no: "遠い" }); // 約4.5km
    const tiles = new Map<string, LandPricePoint[]>();
    for (const p of [near, north, far]) {
      const [x, y] = tileOf(p.point[1], p.point[0], LAND_PRICE_ZOOM);
      tiles.set(`${x}/${y}`, [...(tiles.get(`${x}/${y}`) ?? []), p]);
    }
    const src: LandPriceSource = { tile: async (x, y) => (Math.abs(x - tx) <= 1 && Math.abs(y - ty) <= 1 ? (tiles.get(`${x}/${y}`) ?? []) : null) };
    // タイルの縁の余白で、同じ地点が隣のタイルにも入っていることがある
    const twice: LandPriceSource = { tile: async (x, y) => [...((await src.tile(x, y)) ?? []), ...(x === tx + 1 && y === ty ? [near] : [])] };
    const r = await nearestLandPrices(LAT, LNG, twice);
    expect(r.map((h) => h.no)).toEqual(["近い", "北"]);
    expect(r[0].bearing).toBe("東");
    expect(r[0].distance).toBeCloseTo(271, -1);
    expect(r[1].bearing).toBe("北");
    expect(await nearestLandPrices(LAT, LNG, { tile: async () => null })).toEqual([]);
  });
});

// アプリに入っている地価のタイル（public/data/）を実際に読む
const PATH = `public${SRC.url}`;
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

describe("アプリに入っている地価のタイル", () => {
  const src = landPriceTileSource(fileSource(PATH));

  it("全部の地点の価格（推移も）：画面の書き方から読み戻すと、元の円の値とぴったり同じ（丸めない。確かめ直し 7 の HIGH-1）", async () => {
    const file = fileSource(PATH);
    const pm = new PMTiles(file);
    const header = await pm.getHeader();
    // 目次をたどって、地点を全部持つズーム（z13）のタイルを全部挙げる
    const tiles: [number, number][] = [];
    const walk = async (offset: number, length: number): Promise<void> => {
      for (const e of await pm.cache.getDirectory(file, offset, length, header)) {
        if (e.runLength === 0) await walk(header.leafDirectoryOffset + e.offset, e.length);
        else
          for (let i = 0; i < e.runLength; i++) {
            const [z, x, y] = tileIdToZxy(e.tileId + i);
            if (z === LAND_PRICE_ZOOM) tiles.push([x, y]);
          }
      }
    };
    await walk(header.rootDirectoryOffset, header.rootDirectoryLength);
    const seen = new Set<string>();
    let values = 0;
    const bad: string[] = [];
    for (const [x, y] of tiles)
      for (const p of (await src.tile(x, y)) ?? []) {
        if (seen.has(`${p.kind}|${p.no}`)) continue;
        seen.add(`${p.kind}|${p.no}`);
        for (const yen of [p.price, ...p.history.map((h) => h.price)]) {
          values++;
          const text = priceText(yen);
          if (readBack(text) !== yen || text.includes("約")) bad.push(`${p.no} ${yen} → ${text}`);
        }
      }
    expect(seen.size).toBeGreaterThan(40_000);
    expect(values).toBeGreaterThan(200_000);
    expect(bad.slice(0, 5)).toEqual([]);
  }, 120_000);

  it("land-price-source.json のファイルがあり、関東1都6県の地点が入っている（中部9県・東北6県も入る）", async () => {
    expect(SRC.url).toMatch(/^\/data\/land-price-\d{4}-\d{4}\.pmtiles$/);
    expect(SRC.edition).toMatch(/^地価公示 令和\d+年（\d{4}年1月1日時点）・地価調査 令和\d+年（\d{4}年7月1日時点）$/);
    expect((await stat(PATH)).size).toBeGreaterThan(1_000_000);
    const points = SRC.points as Record<string, number>;
    for (const k of ["L01", "L02"]) for (const p of ["08", "09", "10", "11", "12", "13", "14"]) expect(points[`${k}-${p}`]).toBeGreaterThan(200);
    // 入っている都道府県は regions.json の都道府県（準備中の地方も、データは作る）だけで、どれも地点がある。対応している都道府県は全部入っている
    for (const [key, n] of Object.entries(points)) {
      expect(/^L0[12]-\d{2}$/.test(key) && key.slice(4) in ALL_PREF_NAMES, key).toBe(true);
      expect(n, key).toBeGreaterThan(0);
    }
    for (const k of ["L01", "L02"]) for (const p of Object.keys(PREF_NAMES)) expect(points[`${k}-${p}`], `${k}-${p}`).toBeGreaterThan(0);
  });

  it("千代田区三番町：近くに地価公示の標準地があり、価格・前年比・駅・用途地域が読める", async () => {
    const r = await nearestLandPrices(35.69014, 139.744815, src, { count: 10 });
    expect(r.length).toBe(10);
    const k = r.find((h) => h.kind === "公示");
    expect(k?.no).toMatch(/^千代田\d*-\d+$/);
    expect(k?.price).toBeGreaterThan(1_000_000);
    expect(k?.station).toBeTruthy();
    expect(k?.zone).toBeTruthy();
    expect(k?.history.length).toBeGreaterThanOrEqual(2);
    expect(r.some((h) => h.kind === "調査" && /^千代田\(都\)\d*-\d+$/.test(h.no))).toBe(true);
    // 同じ地点は1回だけ
    expect(new Set(r.map((h) => `${h.kind}|${h.no}`)).size).toBe(r.length);
  });

  it("実物のタイル：大阪府・京都府の地価調査は「(府)」、駅の区分（近接・駅前広場接面）は距離ではなく区分で読める", async () => {
    const points = SRC.points as Record<string, number>;
    if (points["L02-27"]) {
      // 大阪市都島区都島中通（府の一覧表では「都島(府)-1」）、京都市上京区（「上京(府)-3」）
      const osaka = await nearestLandPrices(34.7040116, 135.5329549, src, { count: 10 });
      expect(osaka.filter((h) => h.kind === "調査").length).toBeGreaterThan(0);
      expect(osaka.some((h) => h.no === "都島(府)-1")).toBe(true);
      const kyoto = await nearestLandPrices(35.0208152, 135.757885, src, { count: 10 });
      expect(kyoto.some((h) => h.no === "上京(府)-3")).toBe(true);
      for (const h of [...osaka, ...kyoto]) expect(h.no).not.toContain("(県)");
    }
    // 千代田区大手町（地価調査「千代田(都)5-24」・国のデータの距離の欄は「1」＝駅近接）
    const ote = (await nearestLandPrices(35.6877664, 139.7643971, src, { count: 10 })).find((h) => h.no === "千代田(都)5-24");
    expect(ote?.station).toBe("大手町");
    expect(ote?.stationNear).toBe("近接");
    expect(ote?.stationM).toBeUndefined();
    expect(landPriceRows(ote!).find((r) => r.label === "最寄り駅")?.value).toBe("大手町（近接）");
    // 丸の内（地価公示「千代田5-2」・国のデータは「駅前広場接面」）。区分の入ったタイルなら区分で、前の版なら「（すぐ近く）」
    const maru = (await nearestLandPrices(35.6810911, 139.7639358, src, { count: 10 })).find((h) => h.no === "千代田5-2");
    expect(maru?.station).toBe("東京");
    expect(landPriceRows(maru!).find((r) => r.label === "最寄り駅")?.value).toMatch(/^東京（(駅前広場接面|すぐ近く)）$/);
    // 「約1m」「約0m」とは出ない
    for (const h of [ote!, maru!]) expect(stationText(h)).not.toMatch(/約[01]m/);
  });

  it("横浜市・千葉市・さいたま市でも見つかり、データの無い所（地方を足す前の県・海の上）は空", async () => {
    // 地価調査の基準地番号は、県の中で重ならない地名（千葉市中央区は「中央(県)」）
    for (const [lat, lng, city] of [
      [35.4437, 139.638, "横浜市"],
      [35.6074, 140.1065, "千葉市"],
      [35.8617, 139.6455, "さいたま市"],
    ] as const) {
      const r = await nearestLandPrices(lat, lng, src);
      expect(r.length).toBeGreaterThan(0);
      expect(r[0].address).toContain(city);
    }
    // 静岡市（中部）は、中部込みで作り直したデータなら見つかり、関東だけのデータなら空
    const shizuoka = await nearestLandPrices(34.9756, 138.3828, src);
    if ((SRC.points as Record<string, number>)["L01-22"]) {
      expect(shizuoka.length).toBeGreaterThan(0);
      expect(shizuoka[0].address).toContain("静岡市");
    } else {
      expect(shizuoka).toEqual([]);
    }
    // 広島市（中国地方）も同じ：中国地方込みで作り直したデータなら見つかり、その前のデータなら空（準備中の地方も、データは先に作る）
    const hiroshima = await nearestLandPrices(34.3853, 132.4553, src);
    if ((SRC.points as Record<string, number>)["L01-34"]) {
      expect(hiroshima.length).toBeGreaterThan(0);
      expect(hiroshima[0].address).toContain("広島市");
    } else {
      expect(hiroshima).toEqual([]);
    }
    // 陸から遠い海の上（八丈島の東の太平洋）は、どのデータでも空
    expect(await nearestLandPrices(33.0, 143.5, src)).toEqual([]);
  });
});
