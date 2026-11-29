import { describe, expect, it } from "vitest";
import { findMunicipality, noCityPlanning } from "./municipalities";
import type { LngLat, Polygon } from "./parcel";
import STATUS from "./data/zoning-status.json";
import { ALL_PREF_NAMES, PREF_NAMES } from "./regions";
import {
  noneLabel,
  noYoutoSummary,
  ratioLabel,
  statusFor,
  youtoShort,
  zoningArea,
  zoningChips,
  zoningFrom,
  zoningRows,
  type Zoning,
  type ZoningFeature,
  type ZoningLayer,
  type ZoningStatus,
} from "./zoning";

// 地点のまわり（経度 139.5、緯度 35.9 付近）。1m ≒ 経度 0.0000111・緯度 0.000009
const X = 139.5;
const Y = 35.9;
const M = 0.000009;
const square = (w: number, s: number, e: number, n: number): Polygon => [
  [
    [X + w * M * 1.23, Y + s * M],
    [X + e * M * 1.23, Y + s * M],
    [X + e * M * 1.23, Y + n * M],
    [X + w * M * 1.23, Y + n * M],
    [X + w * M * 1.23, Y + s * M],
  ],
];
const area = (layer: ZoningLayer, poly: Polygon, props: ZoningFeature["props"] = {}): ZoningFeature => ({
  layer,
  props,
  geometry: () => ({ polygons: [poly], lines: [] }),
});
const line = (coords: LngLat[]): ZoningFeature => ({ layer: "douro", props: {}, geometry: () => ({ polygons: [], lines: [coords] }) });
const P: LngLat = [X, Y];
const BIG = square(-500, -500, 500, 500);

const STATUS_ALL: ZoningStatus = {
  city: "テスト市",
  asOf: "2024年3月29日",
  layers: { tokei: 1, senbiki: 1, youto: 1, bouka: 1, koudoti: 1, chikukei: 1, douro: 1 },
};

describe("地点の都市計画", () => {
  it("用途地域・建ぺい率・容積率・防火・高度地区・地区計画を拾う", () => {
    const z = zoningFrom(
      [
        area("tokei", BIG),
        area("senbiki", BIG, { name: "市街化区域" }),
        area("youto", square(-100, -100, 100, 100), { name: "第１種低層住居専用地域", code: 1, bcr: 50, far: 100 }),
        area("youto", square(100, -100, 300, 100), { name: "近隣商業地域", code: 9, bcr: 80, far: 200 }),
        area("bouka", BIG, { name: "準防火地域" }),
        area("koudoti", BIG),
        area("chikukei", square(-50, -50, 50, 50), { name: "○○地区地区計画" }),
        area("chikukei", square(-50, -50, 50, 50), { name: "○○地区地区計画" }),
      ],
      P,
    );
    expect(z.youto).toEqual([{ name: "第１種低層住居専用地域", code: 1, bcr: 50, far: 100 }]);
    expect(z.senbiki).toBe("市街化区域");
    expect(z.tokei).toBe(true);
    expect(z.bouka).toBe("準防火地域");
    expect(z.koudoti).toBe(true);
    expect(z.others).toEqual([{ layer: "chikukei", label: "地区計画", name: "○○地区地区計画" }]);
    // 隣の近隣商業は 100m 先なので「境目が近い」とは言わない
    expect(z.youtoNear).toEqual([]);
    expect(zoningChips(z)).toEqual(["1種低層 50/100", "準防火", "高度地区", "地区計画"]);
  });

  it("用途地域の境目が近いと、隣の用途地域を出す（同じ用途地域の隣の区画は出さない）", () => {
    const z = zoningFrom(
      [
        area("tokei", BIG),
        area("youto", square(-100, -100, 8, 100), { name: "第１種住居地域", code: 5, bcr: 60, far: 200 }),
        area("youto", square(-300, -100, -100, 100), { name: "第１種住居地域", code: 5, bcr: 60, far: 200 }),
        area("youto", square(8, -100, 300, 100), { name: "近隣商業地域", code: 9, bcr: 80, far: 300 }),
      ],
      P,
    );
    expect(z.youto.map((y) => y.name)).toEqual(["第１種住居地域"]);
    expect(z.youtoNear).toHaveLength(1);
    expect(z.youtoNear[0]).toMatchObject({ name: "近隣商業地域", far: 300 });
    expect(z.youtoNear[0].distance).toBeGreaterThan(6);
    expect(z.youtoNear[0].distance).toBeLessThan(10);
    const rows = zoningRows(z, STATUS_ALL);
    expect(rows.find((r) => r.label === "用途地域の境目")?.value).toMatch(/^約\dm先は近隣商業地域（80%・300%）$/);
  });

  it("都市計画道路の計画線（データの線。計画の道路の両側の線）が近ければ、いちばん近い線までの距離を出す", () => {
    const z = zoningFrom([area("tokei", BIG), line([[X - 0.01, Y + 12 * M], [X + 0.01, Y + 12 * M]]), line([[X - 0.01, Y + 200 * M], [X + 0.01, Y + 200 * M]])], P);
    expect(z.road).toBeGreaterThan(11);
    expect(z.road).toBeLessThan(13);
    expect(zoningRows(z, STATUS_ALL).find((r) => r.label === "都市計画道路")?.value).toBe("計画線まで約12m");
    // 地点が両側の線の間（計画の道路の中）でも、言うのは近い線までの距離だけ（中かどうかは決めない）
    const between = zoningFrom([area("tokei", BIG), line([[X - 0.01, Y + 9 * M], [X + 0.01, Y + 9 * M]]), line([[X - 0.01, Y - 11 * M], [X + 0.01, Y - 11 * M]])], P);
    expect(zoningRows(between, STATUS_ALL).find((r) => r.label === "都市計画道路")?.value).toBe("計画線まで約9m");
  });

  it("都市計画道路の線が国のデータに無い市区町村（東京都の多くの区市町村）では、近くに線が無くても「データなし」の行と確かめる先を出す", () => {
    const z = zoningFrom([area("tokei", BIG)], P);
    const st = (douro: 1 | 0 | -1): ZoningStatus => ({ ...STATUS_ALL, layers: { ...STATUS_ALL.layers, douro } });
    const row = (s: ZoningStatus | undefined, at: Zoning = z) => zoningRows(at, s).find((r) => r.label === "都市計画道路");
    expect(row(st(0))).toEqual({ label: "都市計画道路", value: "データなし", sub: "国のデータにこの市区町村の線がありません。計画の有無と計画線は市区町村の都市計画図で確認" });
    // データの有無の一覧を読めなかったときは、国のデータに無いとは言わず確かめる先だけ
    expect(row(undefined)).toEqual({ label: "都市計画道路", value: "データなし", sub: "計画の有無と計画線は市区町村の都市計画図で確認" });
    // 線がある市区町村（近くに無い）・決定の無い市区町村・都市計画区域の外は今までどおり出さない
    expect(row(st(1))).toBeUndefined();
    expect(row(st(-1))).toBeUndefined();
    expect(row(st(0), zoningFrom([], P))).toBeUndefined();
    // 近くに線があれば距離
    expect(row(st(0), zoningFrom([area("tokei", BIG), line([[X - 0.01, Y + 12 * M], [X + 0.01, Y + 12 * M]])], P))?.value).toBe("計画線まで約12m");
    expect(zoningFrom([area("tokei", BIG), line([[X - 0.01, Y + 60 * M], [X + 0.01, Y + 60 * M]])], P).road).toBeUndefined();
  });

  it("同じ種類の区域（立地適正化計画の居住誘導区域と都市機能誘導区域）は1行にまとめる", () => {
    const z = zoningFrom(
      [area("tokei", BIG), area("ritteki", BIG, { name: "居住誘導区域" }), area("ritteki", square(-50, -50, 50, 50), { name: "都市機能誘導区域" })],
      P,
    );
    const rows = zoningRows(z, STATUS_ALL).filter((r) => r.label === "立地適正化計画");
    expect(rows).toEqual([{ label: "立地適正化計画", value: "居住誘導区域・都市機能誘導区域" }]);
  });

  it("穴のある区域（穴の中は区域外）", () => {
    const withHole: Polygon = [square(-100, -100, 100, 100)[0], square(-10, -10, 10, 10)[0]];
    expect(zoningFrom([area("bouka", withHole, { name: "防火地域" })], P).bouka).toBeUndefined();
    expect(zoningFrom([area("bouka", withHole, { name: "防火地域" })], [X + 50 * M * 1.23, Y]).bouka).toBe("防火地域");
  });

  it("市街化調整区域・用途地域なし", () => {
    const z = zoningFrom([area("tokei", BIG), area("senbiki", BIG, { name: "市街化調整区域" })], P);
    const rows = zoningRows(z, STATUS_ALL);
    expect(rows[0]).toMatchObject({ label: "区域", value: "市街化調整区域", warn: true });
    expect(rows.find((r) => r.label === "用途地域")?.value).toBe("指定なし（市街化調整区域）");
    expect(rows.find((r) => r.label === "防火・準防火")?.value).toBe("指定なし");
    expect(zoningChips(z)[0]).toBe("調整区域");
  });

  it("データが無い都市計画は「指定なし」ではなく「データなし」", () => {
    const z = zoningFrom([area("tokei", BIG), area("youto", BIG, { name: "商業地域", code: 10 })], P);
    const st: ZoningStatus = { city: "テスト町", asOf: null, layers: { tokei: 1, senbiki: -1, youto: 1, bouka: 0, koudoti: -1, chikukei: 0 } };
    const rows = Object.fromEntries(zoningRows(z, st).map((r) => [r.label, r.value]));
    expect(rows["区域"]).toBe("都市計画区域（区域区分なし）");
    expect(rows["建ぺい率・容積率"]).toBe("データなし");
    expect(rows["防火・準防火"]).toBe("データなし");
    expect(rows["高度地区"]).toBe("指定なし");
    expect(rows["地区計画"]).toBe("データなし");
  });

  it("都市計画区域の外", () => {
    const z = zoningFrom([], P);
    expect(zoningRows(z, STATUS_ALL)).toEqual([{ label: "区域", value: "都市計画区域外", warn: false }]);
    expect(zoningRows(z, undefined)[0].value).toBe("データなし");
    expect(zoningChips(z, STATUS_ALL)).toEqual(["都市計画区域外"]);
    // その市の都市計画区域のデータが無ければ「区域外」と言わない
    expect(zoningChips(z)).toEqual(["区域のデータなし"]);
  });
});

describe("表示の言い方", () => {
  it("用途地域の短い名前", () => {
    expect(youtoShort("第１種低層住居専用地域")).toBe("1種低層");
    expect(youtoShort("第二種中高層住居専用地域")).toBe("2種中高層");
    expect(youtoShort("第1種住居地域")).toBe("1種住居");
    expect(youtoShort("準住居地域")).toBe("準住居");
    expect(youtoShort("近隣商業地域")).toBe("近隣商業");
    expect(youtoShort("田園住居地域")).toBe("田園住居");
  });

  it("建ぺい率・容積率", () => {
    expect(ratioLabel({ name: "", code: 1, bcr: 50, far: 100 })).toBe("建ぺい率50%・容積率100%");
    expect(ratioLabel({ name: "", code: 1 })).toBeUndefined();
  });
});

describe("市区町村のデータの有無", () => {
  const all = STATUS as Record<string, ZoningStatus>;
  it("政令市は区のコードから市のデータを引く", () => {
    expect(statusFor(["11101"], all)?.city).toBe("さいたま市");
    expect(statusFor(["14118"], all)?.city).toBe("横浜市");
    expect(statusFor(["14131"], all)?.city).toBe("川崎市");
    expect(statusFor(["14153"], all)?.city).toBe("相模原市");
    expect(statusFor(["12106"], all)?.city).toBe("千葉市");
  });
  it("一般の市区町村と、一覧に無い市区町村", () => {
    expect(statusFor(["13101"], all)?.city).toBe("千代田区");
    expect(statusFor(["11201"], all)?.city).toBe("川越市");
    expect(statusFor(["99999"], all)).toBeUndefined();
  });
  it("対応エリアの市区町村の大半が載っていて、どれも regions.json の都道府県（準備中の地方も、データは作る）", () => {
    expect(Object.keys(all).length).toBeGreaterThan(280);
    expect(Object.keys(all).every((k) => /^\d{5}$/.test(k) && k.slice(0, 2) in ALL_PREF_NAMES)).toBe(true);
    // 対応している都道府県の分は、今までどおり入っている
    for (const pref of Object.keys(PREF_NAMES)) expect(Object.keys(all).some((k) => k.startsWith(pref)), pref).toBe(true);
  });
});

describe("データの無い種類を「指定なし」と言わない（スマホの札も PC の行も同じ）", () => {
  const all = STATUS as Record<string, ZoningStatus>;
  const base = { youto: [], youtoNear: [], tokei: true, jyuntoshi: false, others: [] } as unknown as Zoning;

  it("防火・高度地区のデータが無い市は「データなし」、ある市は「指定なし」", () => {
    // 中央区は高度地区のデータが国の GIS に無い。千代田区はある
    expect(noneLabel(statusFor(["13102"], all), "koudoti")).toBe("データなし");
    expect(noneLabel(statusFor(["13101"], all), "koudoti")).toBe("指定なし");
    // 君津市は防火・準防火のデータが無い
    expect(noneLabel(statusFor(["12225"], all), "bouka")).toBe("データなし");
    // 市のデータが一覧に無ければ「データなし」
    expect(noneLabel(undefined, "bouka")).toBe("データなし");
  });

  it("国の一覧で「〇」でも、留意事項で非公開の種類は「データなし」（横浜市は区域・区域区分・用途地域のみ公開）", () => {
    // 横浜市（区のコードから市のデータを引く）。防火・高度地区・地区計画のデータは配られていない
    const yokohama = statusFor(["14118"], all);
    expect(yokohama?.note).toContain("のみ公開");
    for (const l of ["bouka", "koudoti", "chikukei", "douro", "fuuchichiku"] as const) expect(noneLabel(yokohama, l), l).toBe("データなし");
    // 公開されている用途地域・区域は今までどおり
    expect(noneLabel(yokohama, "youto")).toBe("指定なし");
    expect(zoningArea({ ...base, tokei: false } as Zoning, yokohama)).toBe("都市計画区域外");
    // 川崎市は公開されているので「指定なし」と言える
    expect(noneLabel(statusFor(["14131"], all), "koudoti")).toBe("指定なし");
  });

  it("都市計画区域・用途地域が非公開の市（延岡市）は「都市計画区域外」「用途地域の指定なし」と言わない", () => {
    const nobeoka = statusFor(["45203"], all);
    expect(nobeoka?.note).toContain("非公開");
    const none = { ...base, tokei: false } as Zoning;
    expect(zoningArea(none, nobeoka)).toBe("データなし");
    expect(noYoutoSummary(none, nobeoka)).toBe("データなし");
    // データのある市で都市計画区域の外なら、今までどおり
    expect(noYoutoSummary(none, statusFor(["13101"], all))).toBe("用途地域の指定なし");
    expect(noYoutoSummary({ ...base, senbiki: "市街化調整区域" } as Zoning, nobeoka)).toBe("市街化調整区域");
    expect(noYoutoSummary(base, statusFor(["13101"], all))).toBe("用途地域の指定なし");
  });

  it("「都市計画区域外」は、都市計画区域のデータがあるか、市区町村に都市計画区域が無いと分かっているときだけ", () => {
    const out = { ...base, tokei: false } as Zoning;
    expect(zoningArea(out, statusFor(["13101"], all))).toBe("都市計画区域外");
    expect(zoningArea(out, undefined)).toBe("データなし");
    expect(zoningArea(out, undefined, true)).toBe("都市計画区域外");
    expect(zoningArea({ ...base, senbiki: "市街化調整区域" } as Zoning, undefined)).toBe("市街化調整区域");
    // 長瀞町（全域が都市計画区域外・県条例で接道）、檜原村（coverage: outside）、千代田区
    expect(noCityPlanning(findMunicipality("11363")!)).toBe(true);
    expect(noCityPlanning(findMunicipality("13307")!)).toBe(true);
    expect(noCityPlanning(findMunicipality("13101")!)).toBe(false);
  });
});
