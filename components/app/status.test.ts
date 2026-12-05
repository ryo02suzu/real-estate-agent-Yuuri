import { describe, expect, it } from "vitest";
import { buildLinks, findMunicipality, resolveContact } from "@/lib/roadmap";
import type { Neighbor, Parcel } from "@/lib/roadmap/parcel";
import { pointOffLot, type ParcelInfo } from "../parcel-card";
import { COVERAGE } from "../coverage";
import { copyHasLot, copyText } from "../result-view";
import { hazardTotal } from "@/lib/app/hazard-level";
import { HAZARDS, type HazardReport } from "@/lib/roadmap/hazard";
import { NetError, SOURCE } from "@/lib/net";
import { parcelStatus, topicStatuses } from "./status";
import type { PropertyData } from "./use-property";

type OkParcel = Extract<ParcelInfo, { status: "ok" }>;

const K = "渋谷区_神南_１丁目__";
const parcel = (chibanRaw: string, more: Partial<Parcel> = {}): Parcel => ({ kuiki: K, chiban: chibanRaw, chibanRaw, pieces: [], point: { lat: 35.6629, lng: 139.6994 }, ...more });
const near = (n: number): Neighbor[] => Array.from({ length: n }, (_, i) => ({ kuiki: K, chiban: `${i + 100}-1` }));
const info = (chibanRaw: string, kind: OkParcel["kind"], n = 3): OkParcel => ({ status: "ok", parcel: parcel(chibanRaw), kind, neighbors: near(n) });

describe("調査の状況の「地番・土地」の行（2026-11-28）", () => {
  it("地図データの印の付いた地番（「51-3W2」）は出さず、登記の地番で書く", () => {
    const s = parcelStatus(info("51-3W2", "address"));
    expect(s.value).toBe("地番 51-3（住所の地点の筆・参考）");
    expect(s.value).not.toContain("W2");
    expect(parcelStatus(info("100V1", "chiban")).value).toBe("地番 100（地番で探した筆）");
  });

  it("「取得済み」は物件の筆（地番で探した筆・地図で選んだ地点の筆）だけ。住所の地点の筆は「参考・要確認」", () => {
    expect(parcelStatus(info("34-1", "chiban"))).toMatchObject({ status: "auto", chip: "取得済み", value: "地番 34-1（地番で探した筆）" });
    expect(parcelStatus(info("39-7", "picked"))).toMatchObject({ status: "auto", chip: "取得済み", value: "地番 39-7（地図で選んだ地点の筆）" });
    const ref = parcelStatus(info("51-3", "address"));
    expect(ref).toMatchObject({ status: "unconfirmed", chip: "参考・要確認" });
    expect(ref.hint).toContain("公図で物件の筆を確認");
  });

  it("公図から推定した位置の筆・地番参考図の筆は、そのことも添える（「確度」とは書かない）", () => {
    const est = (kind: OkParcel["kind"], more: Partial<Parcel>): OkParcel => ({ ...info("1-1", kind), parcel: parcel("1-1", more) });
    expect(parcelStatus(est("chiban", { estimated: "low" })).value).toBe("地番 1-1（地番で探した筆・公図から推定）");
    expect(parcelStatus(est("address", { estimated: "high" })).value).toBe("地番 1-1（住所の地点の筆・参考・公図から推定）");
    expect(parcelStatus(est("address", { sanko: "11201" })).value).toBe("地番 1-1（住所の地点の筆・参考・地番参考図）");
  });

  it("隣地のとても多い筆（道路など物件の外の土地の可能性）は「未確認」で、場所の直し方を案内する", () => {
    const s = parcelStatus(info("51-3W2", "address", 166));
    expect(s).toMatchObject({ status: "unconfirmed", chip: "未確認" });
    expect(s.value).toBe("住所の地点の筆は地番 51-3。隣地が166筆あり、道路など物件の外の土地の可能性");
    expect(s.hint).toContain("場所を直す");
  });

  it("地番の無い土地（道路・水路・筆界未定地）は地番のように書かず「未確認」", () => {
    const road = parcelStatus(info("道-5", "address"));
    expect(road).toMatchObject({ status: "unconfirmed", chip: "未確認", value: "住所の地点の筆は道路（地番なし）" });
    expect(road.hint).toContain("場所を直す");
    expect(parcelStatus(info("水-154", "picked")).value).toBe("地図で選んだ地点の筆は水路（地番なし）");
    const und = parcelStatus(info("筆界未定地-1", "picked"));
    expect(und).toMatchObject({ status: "unconfirmed", chip: "未確認", value: "地図で選んだ地点の筆は筆界未定地" });
    expect(und.hint).toContain("法務局の公図");
  });
});

describe("地図で選んだ地点の筆が道路らしいとき（2026-11-28）", () => {
  it("住所の地点の筆と同じ決まりで見分ける。「この筆で進める」を押した筆（accepted）は物件の筆", () => {
    expect(pointOffLot(info("52-2", "picked", 58))).toBe("large");
    expect(pointOffLot(info("道-5", "picked"))).toBe("道路");
    expect(pointOffLot(info("39-7", "picked", 6))).toBeUndefined();
    expect(pointOffLot({ ...info("52-2", "picked", 58), accepted: true })).toBeUndefined();
    expect(pointOffLot(info("52-2", "chiban", 58))).toBeUndefined();
    expect(pointOffLot({ status: "loading" })).toBeUndefined();
    // 隣の筆は登記の地番でまとめて数える（地図データで分かれた区画「100-1W1」「100-1W2」は 1 筆）
    const pieces: OkParcel = { status: "ok", parcel: parcel("52-2"), kind: "picked", neighbors: Array.from({ length: 40 }, (_, i) => ({ kuiki: K, chiban: `100-1W${i + 1}` })) };
    expect(pointOffLot(pieces)).toBeUndefined();
  });

  it("調査の状況の行：道路らしい筆は「未確認」、進めると決めた筆は「取得済み」", () => {
    const off = parcelStatus(info("52-2", "picked", 58));
    expect(off).toMatchObject({ status: "unconfirmed", chip: "未確認", value: "地図で選んだ地点の筆は地番 52-2。隣地が58筆あり、道路など物件の外の土地の可能性" });
    expect(off.hint).toContain("場所を直す");
    expect(parcelStatus({ ...info("52-2", "picked", 58), accepted: true })).toMatchObject({ status: "auto", chip: "取得済み", value: "地番 52-2（地図で選んだ地点の筆）" });
  });
});

describe("住所のコピー（2026-11-28）", () => {
  const m = findMunicipality("13113")!;
  const base = {
    status: "ok" as const,
    lat: 35.6629,
    lng: 139.6994,
    matchedAddress: "東京都渋谷区神南一丁目１９番１１号",
    town: "神南一丁目",
    approximate: false,
    municipality: m,
    links: buildLinks(m, 35.6629, 139.6994),
    contact: resolveContact(m, "13113"),
  };

  it("数字は見出しと同じ半角で写す。住所で調べたときは住所だけ（地番は付けない）", () => {
    expect(copyHasLot(base)).toBe(false);
    expect(copyText(base)).toBe("東京都渋谷区神南一丁目19番11号");
  });

  it("地番で探した筆は登記の地番まで写す。地図で選んだ地点は住所だけ", () => {
    const lot = { ...base, matchedAddress: "東京都渋谷区神南一丁目", parcel: parcel("51-3W2") };
    expect(copyHasLot(lot)).toBe(true);
    expect(copyText(lot)).toBe("東京都渋谷区神南一丁目51-3");
    const picked = { ...lot, picked: true as const };
    expect(copyHasLot(picked)).toBe(false);
    expect(copyText(picked)).toBe("東京都渋谷区神南一丁目");
    expect(copyHasLot({ ...base, parcel: parcel("道-5") })).toBe(false);
  });
});

describe("調査の状況の、読めなかった行の「読み直す」（2026-11-29）", () => {
  const m = findMunicipality("13113")!;
  const result = { status: "ok", lat: 35.6629, lng: 139.6994, matchedAddress: "東京都渋谷区神南一丁目１９番１１号", town: "神南一丁目", approximate: false, municipality: m, links: buildLinks(m, 35.6629, 139.6994), contact: resolveContact(m, "13113") } as Parameters<typeof topicStatuses>[0];
  const failedAll = { roads: { status: "error" }, zoning: { status: "error" }, hazard: { status: "error" }, around: { status: "ok", nearest: [], all: [] }, stations: { status: "error" }, parcels: { status: "error" }, building: { status: "none" }, triage: { issues: [], actions: [], pending: [], failed: [], headline: "" } } as unknown as PropertyData;

  it("読めなかった行は、読み直すデータの種類を持つ（行の横・確認の記録の「読み直す」）", () => {
    const s = topicStatuses(result, failedAll, undefined);
    expect(Object.fromEntries(s.map((x) => [x.topic, x.retry]))).toEqual({ road: ["roads"], zoning: ["zoning"], law: ["zoning"], hazard: ["hazard"], around: ["stations"], parcel: ["parcels"] });
    expect(s.every((x) => x.status === "failed")).toBe(true);
  });

  it("ハザードの行は国のデータのまとめの一言だけ（「総合の目安：低い」と言わない。2026-11-29）", () => {
    const l = (k: keyof typeof HAZARDS) => HAZARDS[k].layers.map((layer) => ({ layer }));
    const report: HazardReport = { flood: { status: "ok", hits: l("flood") }, naisui: { status: "ok", hits: l("naisui"), noData: true }, takashio: { status: "ok", hits: l("takashio") }, tsunami: { status: "ok", hits: l("tsunami") }, dosha: { status: "ok", hits: l("dosha") } };
    const data = { ...failedAll, hazard: { status: "ok", report, maps: {}, muniCd: "13113", ground: [] } } as unknown as PropertyData;
    const s = topicStatuses(result, data, undefined).find((x) => x.topic === "hazard")!;
    expect(s).toMatchObject({ status: "auto", chip: "取得済み" });
    expect(s.value).toBe(hazardTotal(report)!.comment);
    expect(s.value).not.toMatch(/総合の目安|低い/);
    // 一部の種類を読めなかったとき
    const partial = { ...failedAll, hazard: { status: "ok", report: { ...report, flood: { status: "error" } }, maps: {}, muniCd: "13113", ground: [] } } as unknown as PropertyData;
    const p = topicStatuses(result, partial, undefined).find((x) => x.topic === "hazard")!;
    expect(p).toMatchObject({ status: "failed", chip: "一部読めず" });
    expect(p.value).toContain("洪水は国のデータを読み込めませんでした");
    expect(p.value).not.toMatch(/総合の目安|区域外/);
  });

  it("道路の行の読み込み中の一言は、端末のオフラインを見る（道路種別の地図がネットに無い市町村かどうかとは別。L6）", () => {
    const loading = { ...failedAll, roads: { status: "loading" } } as unknown as PropertyData;
    const road = (offline: boolean) => topicStatuses(result, loading, undefined, offline).find((x) => x.topic === "road")!;
    expect(road(true).value).toBe("オフラインです。つながると自動で読み直します");
    expect(road(false).value).toBe("市区町村の道路データを読み込んでいます…");
    // ネット非公開の市町村でも、端末がつながっていればオフラインとは言わない
    const none = findMunicipality("11224") ?? m;
    const closed = topicStatuses({ ...result, municipality: { ...none, coverage: "none" } }, loading, undefined, false).find((x) => x.topic === "road")!;
    expect(closed.value).toBe("市区町村の道路データを読み込んでいます…");
    expect(closed.hint).toContain("窓口で種別を確認");
  });

  it("公開データの場所が変わった失敗（gone。柏崎市の前のサービスの「Invalid URL」）は、わけを言い、「読み直す」を出さない（RES-07）", () => {
    const gone = { ...failedAll, roads: { status: "error", error: new NetError("gone", SOURCE.city, 400) }, parcels: { status: "error", error: new NetError("noanswer", SOURCE.store) } } as unknown as PropertyData;
    const s = topicStatuses(result, gone, undefined);
    const road = s.find((x) => x.topic === "road")!;
    expect(road).toMatchObject({ status: "failed", chip: "読み込めず", value: "市区町村の道路データを読み込めませんでした。公開データの場所が変わりました（MICHILU の更新待ち）。", hint: "公式図で確認" });
    expect(road.retry).toBeUndefined();
    // ほかの失敗（応答なし）は今までどおり読み直せる
    expect(s.find((x) => x.topic === "parcel")).toMatchObject({ hint: "読み直すか、公図で確認", retry: ["parcels"] });
  });

  it("確かめて記録した答えがあれば、行の字をあなたの記録にする（札は一部確認・確認済み。R3）", () => {
    const at = new Date(2026, 10, 29, 19, 26).getTime();
    const records = { key: "k", label: "", updatedAt: at, items: { road: { kind: { done: true, method: "公式サイト", note: "42条2項", at }, width: { done: true, method: "公式サイト", note: "3.6m", at } } } } as Parameters<typeof topicStatuses>[2];
    const road = topicStatuses(result, failedAll, records).find((x) => x.topic === "road")!;
    expect(road).toMatchObject({ status: "partial", chip: "一部確認 2/4", value: "あなたの確認：道路種別 42条2項、幅員 3.6m（11/29・公式サイト）", recorded: "道路種別 42条2項、幅員 3.6m", hint: "残り：接道の長さ・セットバックの要否" });
    // 記録の無い項目は今までどおり
    expect(topicStatuses(result, failedAll, records).find((x) => x.topic === "zoning")!.recorded).toBeUndefined();
  });

  it("道路種別の図がネットに無いわけを取り違えない：非公開・調査中・都市計画区域外（N1。前は 3 つとも「ネット非公開の市町村」）", () => {
    const none = { ...failedAll, roads: { status: "none" } } as unknown as PropertyData;
    const road = (coverage: "none" | "unknown" | "outside") => topicStatuses({ ...result, links: [], municipality: { ...m, coverage } }, none, undefined).find((x) => x.topic === "road")!;
    expect(road("none")).toMatchObject({ chip: "未確認", value: "道路種別：未確認（ネット非公開の市町村）", hint: "窓口で種別を確認（電話では答えてもらえません） → 幅員・接道" });
    // 電話で答えない市区町村（渋谷区）のときだけ、そう書く（前はどこでも「電話不可の市あり」。COPY-19）
    const phoneOk = topicStatuses({ ...result, links: [], municipality: { ...m, coverage: "none" }, contact: { dept: "建築指導課" } } as typeof result, none, undefined).find((x) => x.topic === "road")!;
    expect(phoneOk.hint).toBe("窓口で種別を確認 → 幅員・接道");
    expect(road("unknown")).toMatchObject({ chip: "未確認", value: "道路種別：未確認（道路図の公開の有無は調査中）" });
    expect(road("outside")).toMatchObject({ chip: "未確認", value: "道路種別：未確認（都市計画区域外）", hint: "建築の扱い（接道など）は窓口で確認" });
  });

  it("駅だけ読めなかったときも「近くに駅なし」と言わず、読めなかったと出す", () => {
    const s = topicStatuses(result, failedAll, undefined).find((x) => x.topic === "around")!;
    expect(s.chip).toBe("読み込めず");
    expect(s.value).not.toContain("近くに駅なし");
    expect(s.value).toContain("駅");
  });

  it("建築の注意点の行：一緒に読む区域・建物のデータを読めていないときは、要注意が 0 でも「要注意 0」と言わず「要注意 —」（見出しと同じ。戸田市役所で盛土規制法などを読めないとき）", () => {
    const check = { id: "law-partial", level: "check", topic: "law", title: "法令の区域の一部（盛土規制法の区域、砂防指定地など、自然公園・農振・森林）を読めなかった", detail: "" };
    const warn = { id: "morido", level: "warn", topic: "law", title: "宅地造成等工事規制区域", detail: "" };
    const law = (zoning: object, issues: object[], building: object = { status: "none" }) =>
      topicStatuses(result, { ...failedAll, zoning, building, triage: { ...failedAll.triage, issues } } as unknown as PropertyData, undefined).find((x) => x.topic === "law")!;
    const zoningOk = { status: "ok", zoning: { youto: [], youtoNear: [], tokei: true, jyuntoshi: false, koudoti: false, others: [] } };
    const partly = { ...zoningOk, failed: ["盛土規制法の区域", "砂防指定地など", "自然公園・農振・森林"] };
    expect(law(partly, [check]).value).toBe("盛土規制法の区域、砂防指定地など、自然公園・農振・森林のデータを読み込めませんでした。要注意 —・要確認 1");
    // 要注意が見つかっていれば数を出す
    expect(law(partly, [warn, check]).value).toContain("。要注意 1・要確認 1");
    // 建物（旧耐震の印）を読めない・読んでいる間も同じ。注意が 1 つも無ければ「見つかった注意はありません」と言い切らない
    expect(law(zoningOk, [check], { status: "error" }).value).toMatch(/^要注意 —・要確認 1：/);
    expect(law(zoningOk, [], { status: "loading" }).value).toBe("読めたデータでは注意は見つかっていません");
    // 全部読めていれば今までどおり
    expect(law(zoningOk, [check]).value).toMatch(/^要注意 0・要確認 1：/);
    expect(law(zoningOk, []).value).toBe("データで見つかった注意はありません");
  });
});

describe("都市計画区域の無い市町村の言い方（2026-11-29。COPY-13）", () => {
  it("接道義務を「原則かからない」と言い切らず、窓口で確かめてもらう", () => {
    expect(COVERAGE.outside.long).toBe("この市町村には都市計画区域がありません。接道など建築基準法の扱い（準都市計画区域・条例による決まり・開発の条件）は、下の窓口で確認してください。");
    expect(COVERAGE.outside.list).toBe("都市計画区域外（建築の扱いは窓口で確認）");
    for (const c of Object.values(COVERAGE)) expect(`${c.long}${c.list}`).not.toMatch(/原則(かか|あり)/);
  });
});
