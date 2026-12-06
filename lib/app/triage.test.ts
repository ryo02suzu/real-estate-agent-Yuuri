import { describe, expect, it } from "vitest";
import { buildLinks, findMunicipality, MUNICIPALITIES, resolveContact } from "../roadmap";
import type { HazardReport } from "../roadmap/hazard";
import { HAZARDS } from "../roadmap/hazard";
import type { Parcel } from "../roadmap/parcel";
import type { Zoning, ZoningStatus } from "../roadmap/zoning";
import { ASK, ASK_LEDGER } from "../inquiry";
import { triageLines, triageOf, warnCountText, type TriageInput } from "./triage";

const m = findMunicipality("13113")!; // 渋谷区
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
const zoning: Zoning = { youto: [{ name: "商業地域", code: 9, bcr: 80, far: 500 }], youtoNear: [], senbiki: "市街化区域", tokei: true, jyuntoshi: false, bouka: "防火地域", koudoti: true, others: [{ layer: "chikukei", label: "地区計画", name: "神南地区地区計画" }] };
const st: ZoningStatus = { city: "渋谷区", asOf: "2024年", layers: { senbiki: 1, youto: 1, bouka: 1, koudoti: 1, chikukei: 1, tokei: 1 } };
const parcel: Parcel = { kuiki: "渋谷区_神南_１丁目__", chiban: "51-3", chibanRaw: "51-3", pieces: [], point: { lat: 35.6629, lng: 139.6994 } };

const flood = HAZARDS.flood.layers[0];
const depth = (rank: number) => flood.classes.find((c) => c.rank === rank)!;
const report: HazardReport = {
  flood: { status: "ok", hits: [{ layer: flood, at: depth(4) }] },
  naisui: { status: "ok", hits: [], noData: true },
  takashio: { status: "ok", hits: [] },
  tsunami: { status: "ok", hits: [{ layer: HAZARDS.tsunami.layers[0], near: { cls: depth(2), distance: 6 } }] },
  dosha: { status: "ok", hits: [] },
  kaoku: { status: "ok", hits: [] },
  keizoku: { status: "ok", hits: [] },
};

const loaded = (over: Partial<TriageInput> = {}): TriageInput => ({
  result: base,
  zoning: { status: "ok", zoning, st },
  parcels: { status: "ok", parcel, kind: "chiban", neighbors: ["渋谷区神南１丁目 51-2", "渋谷区神南１丁目 52"] },
  roads: { status: "ok", roads: [{ label: "法第42条第2項道路", short: "2項道路", distance: 3, direction: "南", width: "3.6〜4.0m" }] },
  hazard: { status: "ok", report, maps: { flood: "https://example.com/flood" }, muniCd: "13113" },
  building: { status: "ok", result: { hit: { building: { year: 1975, usage: "事務所", above: 5 }, distance: 0 }, others: [] } as never },
  liq: { status: "ok", value: { level: 2, label: "液状化しやすい", tone: "high", landform: "三角州・海岸低地", landformCode: 15, mesh: "5339" } },
  zousei: { status: "ok", value: { inside: false, areas: [] } },
  rireki: { status: "ok", value: [] },
  ...over,
});

describe("要注意点（問題になりそうな所）", () => {
  it("データで見つかった制限・危険を要注意、確かめないと分からない所を要確認にして、要注意を先に並べる", () => {
    const t = triageOf(loaded());
    const ids = t.issues.map((i) => `${i.level}:${i.id}`);
    // 防火地域はデータで地点に見つかった建築の制限なので要注意（44 の決め。2026-11-29 の見直しで戻した）
    expect(ids).toEqual([
      "warn:road-2kou",
      "warn:chikukei",
      "warn:bouka",
      "warn:hazard-flood",
      "warn:liq",
      "warn:old-building",
      "check:koudoti",
      "check:hazard-naisui-nodata",
      "check:hazard-tsunami-near",
    ]);
    expect(t.headline).toBe("要注意 6件・要確認 3件");
    expect(t.pending).toEqual([]);
    expect(t.issues[0].detail).toContain("セットバック");
    expect(t.issues.find((i) => i.id === "hazard-flood")!.title).toBe("洪水の浸水想定区域（0.5〜3m）");
  });

  it("読んでいる途中は「読み込み中」と言い（「確認」は人がすること）、問題なしとは言わない", () => {
    const t = triageOf(loaded({ zoning: { status: "loading" }, hazard: { status: "loading" }, roads: { status: "loading" }, parcels: { status: "loading" }, building: { status: "loading" }, liq: { status: "loading" }, rireki: undefined, zousei: undefined }));
    expect(t.pending).toEqual(["都市計画・法令", "地番", "道路種別", "ハザード", "建物", "液状化"]);
    expect(t.issues).toEqual([]);
    expect(t.headline).toBe("読み込み中");
    // 次にやることでも、読み込み中を「読めなかった」と言わない（読めなかったときだけそう言う）
    expect(t.actions.find((a) => a.id === "toshi")!.what[0]).toBe("用途地域・建ぺい率・容積率・防火地域・高度地区（データを読み込み中なので一式）");
    expect(triageOf(loaded({ zoning: { status: "error" } })).actions.find((a) => a.id === "toshi")!.what[0]).toBe("用途地域・建ぺい率・容積率・防火地域・高度地区（データを読めなかったので一式）");
    // コピーの文では、見出しのすぐ下に「読み込み中だった項目」（そのデータの注意は下に無い）
    expect(triageLines(t)[1]).toBe("・読み込み中だった項目：都市計画・法令、地番、道路種別、ハザード、建物、液状化（読み込みが終わってから、作り直してください）");
  });

  it("読めなかったデータは要確認にし、読めなかったデータの一覧にも入れる", () => {
    const t = triageOf(loaded({ zoning: { status: "error" }, hazard: { status: "error" } }));
    expect(t.issues.map((i) => i.id)).toContain("zoning-error");
    expect(t.issues.map((i) => i.id)).toContain("hazard-error");
    expect(t.failed).toEqual(["都市計画・法令", "ハザード"]);
  });

  it("市区町村ごとのデータの有無と時点を読めなかったとき：「用途地域が国のデータに無い」と言わず、読めなかったことを要確認にする", () => {
    // 用途地域が見つからない地点（データの有無が分からない）
    const noYouto: Zoning = { ...zoning, youto: [] };
    const known = triageOf(loaded({ zoning: { status: "ok", zoning: noYouto, st: { ...st, layers: { ...st.layers, youto: 0 } } } }));
    expect(known.issues.some((i) => i.id === "youto-nodata")).toBe(true);
    const t = triageOf(loaded({ zoning: { status: "ok", zoning: noYouto, stUnread: true } }));
    expect(t.issues.some((i) => i.id === "youto-nodata")).toBe(false);
    expect(t.issues.find((i) => i.id === "zoning-status-unread")).toMatchObject({ level: "check", title: "都市計画のデータの時点を読めなかった" });
    expect(t.failed).toEqual(["都市計画（データの時点）"]);
  });

  it("都市計画は読めて、一緒に読む区域のデータ（盛土規制法・砂防指定地など・自然公園など）を読めなかったとき：区域の外とは言わず、要確認・読めなかったデータ・次にやることに残す", () => {
    const parts = ["盛土規制法の区域", "砂防指定地・急傾斜地などの区域", "自然公園・農業振興地域・森林"];
    const t = triageOf(loaded({ zoning: { status: "ok", zoning, st, failed: parts } }));
    const i = t.issues.find((x) => x.id === "law-partial")!;
    expect(i).toMatchObject({ level: "check", topic: "law", title: "法令の区域の一部（盛土規制法の区域、砂防指定地・急傾斜地などの区域、自然公園・農業振興地域・森林）を読めなかった" });
    expect(i.detail).toContain("区域の外とは限りません");
    // 読めなかったデータに入り、見出しにその数を添える（前は注意が黙って減り、「読み込めず」も出なかった）
    expect(t.failed).toEqual(["法令（盛土規制法の区域、砂防指定地・急傾斜地などの区域、自然公園・農業振興地域・森林）"]);
    expect(t.headline).toBe("要注意 6件・要確認 4件（読み込めず 1件）");
    // 次にやること：読めなかった区域ごとに、確かめる項目が残る（読めなかったと添える）
    const by = Object.fromEntries(t.actions.map((a) => [a.id, a]));
    expect(by.morido).toMatchObject({ title: "盛土規制法の区域を確かめる", what: ["宅地造成等工事規制区域・特定盛土等規制区域に入るか（データを読めなかった）"] });
    expect(by.hourei.what).toEqual(["砂防指定地・地すべり防止区域・急傾斜地崩壊危険区域・災害危険区域に入るか（データを読めなかった）"]);
    expect(by.hourei.where).toMatch(/^東京都・渋谷区（.+の担当）$/);
    expect(by.tochi.what[0]).toContain("（データを読めなかった）");
    // コピーの文：見出しのすぐ下に読めなかったデータ、要確認の行、確かめる項目
    const lines = triageLines(t);
    expect(lines[1]).toBe("・読めなかったデータ：法令（盛土規制法の区域、砂防指定地・急傾斜地などの区域、自然公園・農業振興地域・森林）（読み直してから、作り直してください）");
    expect(lines).toContain("・法令の区域の一部（盛土規制法の区域、砂防指定地・急傾斜地などの区域、自然公園・農業振興地域・森林）を読めなかった（都道府県・市の担当課で）");
    expect(lines.some((l) => l.startsWith("□盛土規制法の区域を確かめる："))).toBe(true);
    // 1つだけ読めなかったときは、その区域だけ（読めた区域の外の砂防などは、次にやることに足さない）
    const one = triageOf(loaded({ zoning: { status: "ok", zoning, st, failed: ["盛土規制法の区域"] } }));
    expect(one.failed).toEqual(["法令（盛土規制法の区域）"]);
    expect(one.actions.map((a) => a.id).filter((id) => ["morido", "hourei", "tochi"].includes(id))).toEqual(["morido"]);
    // データの時点も読めなかったときは、両方
    expect(triageOf(loaded({ zoning: { status: "ok", zoning, st, stUnread: true, failed: ["盛土規制法の区域"] } })).failed).toEqual(["都市計画（データの時点）", "法令（盛土規制法の区域）"]);
    // 全部読めたときは何も足さない（区域の外の盛土規制法・砂防などは、次にやることに出さない）
    const all = triageOf(loaded());
    expect(all.issues.some((x) => x.id === "law-partial")).toBe(false);
    expect(all.actions.some((a) => ["morido", "hourei", "tochi"].includes(a.id))).toBe(false);
  });

  it("ハザードの1つの種類だけ読めなかったとき：要注意から消えたことを「問題なし」にせず、要確認と読めなかったデータに入れる", () => {
    // 洪水の区域の中の地点で、洪水だけ読めなかった（浸水継続時間・家屋倒壊は洪水の区域で読むので読んでいない）
    const partial: HazardReport = { ...report, flood: { status: "error" }, kaoku: undefined, keizoku: undefined };
    const t = triageOf(loaded({ hazard: { status: "ok", report: partial, maps: {}, muniCd: "13113" } }));
    expect(t.issues.some((i) => i.id === "hazard-flood")).toBe(false);
    const i = t.issues.find((x) => x.id === "hazard-partial")!;
    expect(i).toMatchObject({ level: "check", topic: "hazard", title: "ハザードの一部（洪水）を読めなかった", confirm: "市区町村のハザードマップで" });
    expect(i.detail).toContain("区域の外とは限りません");
    expect(t.failed).toEqual(["ハザード（洪水）"]);
    // 要確認の数に入り、コピーの文にも読めなかったデータとして出る
    // 読めなかったデータがあるときは、その数を見出しに添える
    expect(t.headline).toBe("要注意 5件・要確認 4件（読み込めず 1件）");
    const lines = triageLines(t);
    expect(lines).toContain("・ハザードの一部（洪水）を読めなかった（市区町村のハザードマップで）");
    expect(lines).toContain("・読めなかったデータ：ハザード（洪水）（読み直してから、作り直してください）");
    // 見出しのすぐ下（注意の行より前）
    expect(lines[1]).toBe("・読めなかったデータ：ハザード（洪水）（読み直してから、作り直してください）");
    // ほかのデータも読めなかったときは、並びの順のまま
    expect(triageOf(loaded({ zoning: { status: "error" }, building: { status: "error" }, hazard: { status: "ok", report: { ...partial, dosha: { status: "error" } }, maps: {}, muniCd: "13113" } })).failed).toEqual(["都市計画・法令", "ハザード（洪水・土砂災害）", "建物"]);
    // 全部読めたときは何も足さない
    expect(triageOf(loaded()).failed).toEqual([]);
    expect(triageOf(loaded()).issues.some((x) => x.id === "hazard-partial")).toBe(false);
  });

  it("地価・最寄り駅・学区・周辺の施設・取引事例・避難場所も、読み込み中・読めなかったデータの一覧に入る（コピー・書類から黙って消えない）", () => {
    const t = triageOf(loaded({ landPrice: { status: "loading" }, stations: { status: "error" }, schools: { status: "error" }, around: { status: "loading" }, deals: { status: "error" }, evac: { status: "ok" } }));
    expect(t.pending).toEqual(["地価", "周辺の施設"]);
    expect(t.failed).toEqual(["最寄り駅", "学区", "取引事例"]);
    // 読めた・データの無い市区町村（none）は入れない
    expect(triageOf(loaded({ landPrice: { status: "ok" }, deals: { status: "none" } })).failed).toEqual([]);
  });

  it("読めていないものがあるときは、要注意が 0 でも「0」と言い切らない（「要注意 —」と読めなかった数）", () => {
    const calm: HazardReport = { flood: { status: "ok", hits: [] }, naisui: { status: "ok", hits: [] }, takashio: { status: "ok", hits: [] }, tsunami: { status: "ok", hits: [] }, dosha: { status: "error" } };
    const t = triageOf(loaded({ hazard: { status: "ok", report: calm, maps: {}, muniCd: "13113" }, building: { status: "none" }, zoning: { status: "error" }, roads: { status: "ok", roads: [] }, liq: undefined, zousei: undefined, rireki: undefined }));
    expect(t.issues.some((i) => i.level === "warn")).toBe(false);
    expect(t.headline).toMatch(/^要注意 —・要確認 \d+件（読み込めず 2件）$/);
    expect(triageLines(t)[0]).toContain("要注意 —");
    // 同じ字をスマホの要注意点と次にやることの画面の札にも使う（前は洪水を読めなくても「要注意 0件」）
    expect(warnCountText(0, true)).toBe("要注意 —");
    expect(warnCountText(2, true)).toBe("要注意 2件");
    expect(warnCountText(0, false)).toBe("要注意 0件");
  });

  it("注意が 1 つも無くても、読めなかったデータがあれば「データで見つかった注意はありません」と言わない（読めた分だけの話と書く。見直しの 2）", () => {
    const none = { issues: [], actions: [], pending: [], headline: "要注意 —・要確認 0件（読み込めず 1件）" };
    expect(triageLines({ ...none, failed: ["最寄り駅"] })).toContain("・読めたデータでは注意は見つかっていません（確かめる所は下の「次にやること」）");
    expect(triageLines({ ...none, failed: [], headline: "要注意 0件・要確認 0件" })).toContain("・データで見つかった注意はありません（確かめる所は下の「次にやること」）");
  });

  it("市区町村のハザードマップのページの一覧を読めなかったときも、読めなかったデータに入れる（コピー・書類で黙って国の一覧にしない）", () => {
    const t = triageOf(loaded({ hazard: { status: "ok", report, maps: {}, muniCd: "13113", mapsUnread: true } }));
    expect(t.failed).toEqual(["市区町村のハザードマップのページの一覧"]);
    expect(triageLines(t)[1]).toBe("・読めなかったデータ：市区町村のハザードマップのページの一覧（読み直してから、作り直してください）");
    // 種類も読めなかったときは両方
    expect(triageOf(loaded({ hazard: { status: "ok", report: { ...report, dosha: { status: "error" } }, maps: {}, muniCd: "13113", mapsUnread: true } })).failed).toEqual(["ハザード（土砂災害）", "市区町村のハザードマップのページの一覧"]);
  });

  it("液状化の題は国の区分の名前のまま（「液状化非常に液状化しやすい」と重ねない。夢の島のような所）", () => {
    const liq = (level: number, label: string, landform: string) => triageOf(loaded({ liq: { status: "ok", value: { level, label, tone: "high", landform, landformCode: 1, mesh: "5339" } } })).issues.find((i) => i.id.startsWith("liq"))!;
    expect(liq(1, "非常に液状化しやすい", "埋立地")).toMatchObject({ level: "warn", title: "非常に液状化しやすい（埋立地）" });
    expect(liq(2, "液状化しやすい", "三角州・海岸低地").title).toBe("液状化しやすい（三角州・海岸低地）");
    // 地形の名前が無いときは空のかっこを付けない
    expect(liq(2, "液状化しやすい", "").title).toBe("液状化しやすい");
    expect(liq(3, "やや液状化しやすい", "").title).toBe("液状化がやや起きやすい地形");
    expect(liq(3, "やや液状化しやすい", "後背湿地").title).toBe("液状化がやや起きやすい地形（後背湿地）");
  });

  it("家屋倒壊等氾濫想定区域が近く（ほかの種類と同じ約10m以内）にあれば要確認（皆野町のような所。前は要注意点に出なかった）", () => {
    const kaoku = HAZARDS.kaoku.layers[0];
    const near: HazardReport = { ...report, kaoku: { status: "ok", hits: [{ layer: kaoku, near: { cls: kaoku.classes[0], distance: 2.2 } }] } };
    const i = triageOf(loaded({ hazard: { status: "ok", report: near, maps: {}, muniCd: "13113" } })).issues.find((x) => x.id === "hazard-kaoku-near")!;
    expect(i).toMatchObject({ level: "check", topic: "hazard", title: "家屋倒壊等氾濫想定区域が約2m先", confirm: "市区町村のハザードマップで" });
    expect(i.detail).toBe("地点は区域の外ですが、約2m先に家屋倒壊等氾濫想定区域（氾濫流）があります。敷地の形や位置の誤差で区域に入ることがあります。");
    // 区域の中なら要注意だけ（近くの行は出さない）
    const inside: HazardReport = { ...report, kaoku: { status: "ok", hits: [{ layer: kaoku, at: kaoku.classes[0], near: { cls: kaoku.classes[0], distance: 2 } }] } };
    const ids = triageOf(loaded({ hazard: { status: "ok", report: inside, maps: {}, muniCd: "13113" } })).issues.map((x) => `${x.level}:${x.id}`);
    expect(ids).toContain("warn:hazard-kaoku");
    expect(ids).not.toContain("check:hazard-kaoku-near");
  });

  it("一部だけ読めなかったハザードの種類を読み直している間は、読み込み中に入れ、読めなかったとは言わない", () => {
    const rest: HazardReport = { ...report, flood: undefined, kaoku: undefined, keizoku: undefined };
    const t = triageOf(loaded({ hazard: { status: "ok", report: rest, maps: {}, muniCd: "13113", reading: ["flood"] } }));
    expect(t.pending).toEqual(["ハザード（洪水）"]);
    expect(t.failed).toEqual([]);
    expect(t.issues.some((i) => i.id === "hazard-partial")).toBe(false);
  });

  it("住所の地点の筆：道路の上・隣地の多い筆・ふつうの筆をそれぞれ要確認に", () => {
    const at = (chibanRaw: string, n = 2) => triageOf(loaded({ parcels: { status: "ok", parcel: { ...parcel, chibanRaw }, kind: "address", neighbors: Array.from({ length: n }, (_, i) => `渋谷区神南１丁目 ${i + 1}`) } })).issues.map((i) => i.id);
    expect(at("道-5")).toContain("on-road");
    expect(at("51-3", 40)).toContain("off-lot");
    expect(at("51-3")).toContain("address-parcel");
    // 見出しの地番。地番の無い土地（筆界未定地など）は「地番 筆界未定地-1」と書かない
    const title = (chibanRaw: string, n = 2) => triageOf(loaded({ parcels: { status: "ok", parcel: { ...parcel, chibanRaw }, kind: "address", neighbors: Array.from({ length: n }, (_, i) => `那覇市泉崎１丁目 ${i + 1}`) } })).issues.find((i) => i.id === "off-lot" || i.id === "address-parcel")?.title;
    expect(title("51-3", 40)).toBe("住所の地点の筆（地番 51-3）は隣地が40筆");
    expect(title("51-3")).toBe("住所の地点の筆は地番 51-3（参考）");
    expect(title("筆界未定地-1", 260)).toBe("住所の地点の筆（筆界未定地）は隣地が260筆");
    expect(title("筆界未定地-1")).toBe("住所の地点の筆は筆界未定地（参考）");
    // 地図で選んだ地点の筆にも同じ決まり（2026-11-28。数mずれると前の道路の筆に乗る）。「この筆で進める」を押した筆（accepted）は物件の筆として扱う
    const pick = (chibanRaw: string, n = 2, accepted = false) => triageOf(loaded({ parcels: { status: "ok", parcel: { ...parcel, chibanRaw }, kind: "picked", accepted, neighbors: Array.from({ length: n }, (_, i) => `渋谷区神南1丁目 ${i + 1}`) } }));
    const big = pick("52-2", 58);
    expect(big.issues.find((i) => i.id === "off-lot")).toMatchObject({ level: "check", title: "地図で選んだ地点の筆（地番 52-2）は隣地が58筆" });
    expect(big.issues.find((i) => i.id === "off-lot")!.confirm).toContain("場所を直す");
    expect(pick("道-5").issues.find((i) => i.id === "on-road")).toMatchObject({ title: "地図で選んだ地点が道路の筆の上" });
    expect(pick("52-2", 58, true).issues.some((i) => i.id === "off-lot")).toBe(false);
    expect(pick("39-7", 6).issues.some((i) => i.id === "off-lot" || i.id === "on-road")).toBe(false);
    // ふつうの筆を選んだとき：結果の文面が「要確認」と書くので、画面の要確認にも 1 行（住所の地点の筆とは言わない）
    expect(pick("39-7", 6).issues.find((i) => i.topic === "place")).toMatchObject({ id: "picked-parcel", level: "check", title: "地図で選んだ地点の筆は地番 39-7", confirm: "法務局の公図・登記で" });
    expect(pick("52-2", 58, true).issues.some((i) => i.id === "picked-parcel")).toBe(true);
    expect(pick("39-7", 6).issues.some((i) => i.id === "address-parcel")).toBe(false);
    // 次にやること（謄本・公図）：道路らしい筆は物件の筆と書かず、その隣地も並べない
    const touki = (t: ReturnType<typeof pick>) => t.actions.find((a) => a.id === "touki")!.what;
    expect(touki(big)[0]).toBe("登記事項証明書（土地）：地図で選んだ地点の筆 渋谷区神南1丁目 52-2（参考。物件の筆かを確認）。所有者・地目・地積・抵当権");
    expect(touki(big).some((w) => w.startsWith("隣地の地番"))).toBe(false);
    expect(touki(pick("52-2", 58, true))[0]).toBe("登記事項証明書（土地）：渋谷区神南1丁目 52-2。所有者・地目・地積・抵当権");
    expect(touki(pick("52-2", 58, true)).some((w) => w.startsWith("隣地の地番"))).toBe(true);
    // 地番で探した筆は、隣地が多くても物件の筆
    expect(triageOf(loaded({ parcels: { status: "ok", parcel, kind: "chiban", neighbors: Array.from({ length: 58 }, (_, i) => `渋谷区神南1丁目 ${i + 1}`) } })).issues.some((i) => i.id === "off-lot")).toBe(false);
    // 町の中心（筆を探していない）
    const town = triageOf(loaded({ result: { ...base, approximate: true }, parcels: { status: "none", approximate: true } }));
    expect(town.issues.map((i) => i.id)).toContain("approximate");
    expect(town.issues.map((i) => i.id)).not.toContain("no-parcel");
  });

  it("地番で探したが地番の地図データを読めずに町の中心を出しているときは、「見つからない」「番地が見つからず」と言わず、読めなかったと言う（E1）", () => {
    const miss = { chiban: "34-1", reason: "error" as const, similar: [] };
    const t = triageOf(loaded({ result: { ...base, approximate: true, parcelMiss: miss }, parcels: { status: "error" } }));
    const ids = t.issues.map((i) => i.id);
    expect(ids).toContain("parcel-error");
    expect(ids).not.toContain("parcel-miss");
    expect(ids).not.toContain("approximate");
    expect(t.issues.find((i) => i.id === "parcel-error")?.detail).toContain("町の中心を表示しています（筆が無いという意味ではありません）");
    expect(t.issues.map((i) => i.title).join()).not.toMatch(/見つから/);
    expect(t.failed).toContain("地番");
    // 番地まで見つかった住所で地番を探して読めなかったとき（筆の行は住所の地点の筆）は、探せなかったと言う
    const exact = triageOf(loaded({ result: { ...base, parcelMiss: miss } }));
    expect(exact.issues.find((i) => i.id === "parcel-miss")?.title).toBe("地番 34-1 を探せなかった（地図データを読めなかった）");
    // 本当に見つからないときは今までどおり
    const nf = triageOf(loaded({ result: { ...base, approximate: true, parcelMiss: { ...miss, reason: "not_found" } }, parcels: { status: "none", approximate: true } }));
    expect(nf.issues.find((i) => i.id === "parcel-miss")?.title).toBe("地番 34-1 が見つからない");
  });

  it("筆が無い地点で市の地番図があれば、その名前で案内する（市の名前を重ねない）", () => {
    const kumagaya = findMunicipality("11202")!; // 熊谷市
    const r = { ...base, municipality: kumagaya, links: buildLinks(kumagaya, 36.153221, 139.392611), contact: resolveContact(kumagaya, "11202") };
    const detail = triageOf(loaded({ result: r, parcels: { status: "none" } })).issues.find((i) => i.id === "no-parcel")?.detail;
    expect(detail).toContain("熊谷市の地番情報で地番を確かめられます。");
    expect(detail).not.toContain("熊谷市の熊谷市");
  });

  it("公図から推定した筆は、その地域で国の地価の地点を使って測った確かさで注意する（関東・大阪府は今までの言い方）", () => {
    const est = (estimated: "high" | "low", result = base) => triageOf(loaded({ result, parcels: { status: "ok", parcel: { ...parcel, estimated }, kind: "chiban", neighbors: [] } })).issues.find((i) => i.id === "estimated");
    const head = "この辺りの登記所の地図は、位置の情報が無い公図です。公図の形を道路の縁に合わせて置いた推定の位置なので、";
    expect(est("low")?.title).toBe("筆の位置は公図から推定（ずれ大きめ）");
    expect(est("low")?.detail).toBe(`${head}5m前後ずれて隣の筆の地番になることがあり、ずれが大きめの推定の1割弱は30m以上離れた別の場所に置かれています（国の地価の地点で確かめた結果）。`);
    expect(est("high")?.detail).toBe(`${head}数mずれて隣の筆の地番になることがあります。`);
    const sakai = findMunicipality("27141")!; // 堺市（大阪府は確度の高い推定だけ。測った 136地点に別の場所は無かった）
    expect(est("high", { ...base, municipality: sakai })?.detail).toBe(`${head}数mずれて隣の筆の地番になることがあります。`);
  });

  it("地図データで筆が重なる所は要確認にし、候補の地番と法務局で確かめる案内を添える", () => {
    const t = triageOf(loaded({ parcels: { status: "ok", parcel: { ...parcel, overlaps: [{ kuiki: "渋谷区_神南_１丁目__", chiban: "60-2" }, { kuiki: "渋谷区_宇田川町___", chiban: "7" }] }, kind: "chiban", neighbors: [] } }));
    const i = t.issues.find((x) => x.id === "overlap");
    expect(i?.level).toBe("check");
    expect(i?.title).toContain("候補 3筆");
    expect(i?.detail).toContain("60-2");
    expect(i?.detail).toContain("宇田川町 7");
    expect(i?.confirm).toContain("法務局");
    // 重なりが無ければ出ない
    expect(triageOf(loaded()).issues.find((x) => x.id === "overlap")).toBeUndefined();
  });

  it("市街化調整区域・農用地区域・盛土規制法の区域は要注意で、確かめる先を添える", () => {
    const t = triageOf(
      loaded({
        zoning: {
          status: "ok",
          zoning: { ...zoning, senbiki: "市街化調整区域", youto: [], bouka: undefined, koudoti: false, others: [] },
          st,
          morido: { area: { kind: "宅地造成等工事規制区域", pref: "13" } as never, authority: "東京都" },
          tochi: { agri: "農用地区域", year: 2015 },
        },
      }),
    );
    const by = Object.fromEntries(t.issues.map((i) => [i.id, i]));
    expect(by.senbiki.level).toBe("warn");
    expect(by.senbiki.confirm).toContain("開発許可");
    expect(by.morido.title).toBe("宅地造成等工事規制区域");
    expect(by.morido.level).toBe("warn");
    // 区域ごとの工事の決まり（宅地造成等工事規制区域は許可。盛土規制法12条）
    expect(by.morido.detail).toBe("盛土・切土などの工事には許可が要ることがあります（盛土規制法12条）。区域の指定は東京都。国のデータの概略の区域なので、指定した東京都の資料で確かめます。");
    expect(by.agri.level).toBe("warn");
    expect(by.agri.confirm).toBe("渋谷区の農業委員会で");
  });
});

describe("要注意と要確認の分け方（44 の決め。2026-11-29 の見直し）", () => {
  const zoned = (over: Partial<Zoning>) => triageOf(loaded({ zoning: { status: "ok", zoning: { ...zoning, ...over }, st } }));
  it("都市計画道路：データの線は計画線なので「計画線まで約○m」と書いて要確認。整備済みの道路も含むと書き、53条・54条の決まりを書き、「収用」と言わない", () => {
    const i = zoned({ road: 23.6 }).issues.find((x) => x.id === "plan-road")!;
    expect(i).toMatchObject({ level: "check", title: "都市計画道路が近い", confirm: "計画線の位置と事業の予定を都市計画の担当で" });
    expect(i.detail).toBe("計画線まで約24m（整備済みの道路も含む）。計画線にかかる部分に建てるには許可が要り、建てられる建物にも決まりがあります（都市計画法53条・54条）。");
    expect(i.detail).not.toContain("収用");
    expect(i.detail).not.toContain("中心線");
    // 計画線のすぐそば（上尾市役所・静岡市役所・さいたま市浦和区常盤のような、広い道路の端の所）も要注意にしない：地点が計画線の中かは
    // 1 本の線までの距離では決められない（2026-11-29 の見直し。前は 6m 以内を「計画線の中の可能性」の要注意にしていた）
    for (const road of [0.4, 1.2, 6, 10.2]) {
      const near = zoned({ road }).issues.find((x) => x.id === "plan-road")!;
      expect(near).toMatchObject({ level: "check", title: "都市計画道路が近い" });
      expect(near.detail).not.toMatch(/中の可能性|中に入って/);
    }
    expect(zoned({ road: 1.2 }).issues.find((x) => x.id === "plan-road")!.detail).toMatch(/^計画線まで約1m（/);
    // 次にやることの都市計画の項目は、計画線の位置と事業の予定
    expect(zoned({ road: 1.2 }).actions.find((a) => a.id === "toshi")!.what).toContain("都市計画道路の計画線の位置と、事業の予定（建築の制限の範囲）");
  });
  it("都市計画道路の線が国のデータに無い市区町村（東京都の多くの区市町村）では、近くに線が無くても黙らず要確認にし、都の都市計画図も確かめる先に書く", () => {
    const douroSt = (douro: 1 | 0 | -1): ZoningStatus => ({ ...st, layers: { ...st.layers, douro } });
    const has = (input: TriageInput) => triageOf(input).issues.some((x) => x.id === "plan-road-nodata");
    const t = triageOf(loaded({ zoning: { status: "ok", zoning, st: douroSt(0) } }));
    const i = t.issues.find((x) => x.id === "plan-road-nodata")!;
    expect(i).toMatchObject({ level: "check", topic: "zoning", title: "都市計画道路のデータが無い", confirm: "渋谷区か東京都の都市計画図で" });
    expect(i.detail).toBe("国のデータに渋谷区の都市計画道路の線がありません（近くに計画があるかは、データでは分かりません）。計画線にかかる部分に建てるには許可が要り、建てられる建物にも決まりがあります（都市計画法53条・54条）。");
    expect(t.actions.find((a) => a.id === "toshi")!.what).toContain("都市計画道路の計画の有無と計画線の位置（国のデータに線が無い）");
    // 線がある（1）・決定の無い（－）市区町村、近くに線があるとき、区域の外、データの有無を読めなかったときは出さない
    expect(has(loaded({ zoning: { status: "ok", zoning, st: douroSt(1) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning, st: douroSt(-1) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning: { ...zoning, road: 12 }, st: douroSt(0) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning: { ...zoning, tokei: false, senbiki: undefined, youto: [] }, st: douroSt(0) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning, stUnread: true } }))).toBe(false);
    // 東京都の外は、その市区町村の都市計画図
    const kawaguchi = findMunicipality("11203")!;
    const other = triageOf(loaded({ result: { ...base, municipality: kawaguchi, contact: resolveContact(kawaguchi, "11203") }, zoning: { status: "ok", zoning, st: douroSt(0) } }));
    expect(other.issues.find((x) => x.id === "plan-road-nodata")!.confirm).toBe("川口市の都市計画図で");
  });
  it("地区計画の区域が国のデータに無い市区町村（東京都の 42 区市町村など）では、行の「データなし」だけで黙らず要確認にし、市区町村の都市計画図・窓口を確かめる先に書く", () => {
    const chikuSt = (chikukei: 1 | 0 | -1): ZoningStatus => ({ ...st, layers: { ...st.layers, chikukei } });
    const has = (input: TriageInput) => triageOf(input).issues.some((x) => x.id === "chikukei-nodata");
    // 地点に地区計画の区域が無い（区域の中なら要注意の「地区計画の区域」）
    const zoning2: Zoning = { ...zoning, others: [] };
    const t = triageOf(loaded({ zoning: { status: "ok", zoning: zoning2, st: chikuSt(0) } }));
    const i = t.issues.find((x) => x.id === "chikukei-nodata")!;
    expect(i).toMatchObject({ level: "check", topic: "zoning", title: "地区計画のデータが無い", confirm: "渋谷区の都市計画図・窓口で" });
    expect(i.detail).toBe("国のデータに渋谷区の地区計画の区域がありません（物件が地区計画の区域に入るかは、データでは分かりません）。区域の中では、用途・高さ・壁面の位置・最低敷地面積などに独自の決まりがあり、届出が要ることがあります。");
    expect(t.actions.find((a) => a.id === "toshi")!.what).toContain("地区計画の区域に入るかと、その内容（国のデータに区域が無い）");
    // データがある（1）・決定の無い（－）市区町村、地区計画の区域の中（要注意の「地区計画の区域」）、区域の外、データの有無を読めなかったときは出さない
    expect(has(loaded({ zoning: { status: "ok", zoning: zoning2, st: chikuSt(1) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning: zoning2, st: chikuSt(-1) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning, st: chikuSt(0) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning: { ...zoning2, tokei: false, senbiki: undefined, youto: [] }, st: chikuSt(0) } }))).toBe(false);
    expect(has(loaded({ zoning: { status: "ok", zoning: zoning2, stUnread: true } }))).toBe(false);
  });
  it("同じ用途地域で数値だけ違う境目は「建ぺい率・容積率の境目」と、両方の数値を書く（要確認）", () => {
    const i = zoned({ youto: [{ name: "商業地域", code: 9, bcr: 80, far: 400 }], youtoNear: [{ name: "商業地域", code: 9, bcr: 80, far: 500, distance: 8.2 }] }).issues.find((x) => x.id === "youto-near")!;
    expect(i).toMatchObject({ level: "check", title: "建ぺい率・容積率の境目が近い" });
    expect(i.detail).toBe("約8m先は商業地域（80%・500%）で、この地点（80%・400%）と数値が違います。敷地がまたがると、面積の割合で建ぺい率・容積率が決まります。");
    expect(i.detail).not.toContain("に変わります");
  });
  it("別の用途地域の境目は「用途地域の境目」と、相手の数値を書く（要確認）", () => {
    const i = zoned({ youto: [{ name: "近隣商業地域", code: 8, bcr: 80, far: 300 }], youtoNear: [{ name: "第１種住居地域", code: 5, bcr: 60, far: 200, distance: 3.1 }] }).issues.find((x) => x.id === "youto-near")!;
    expect(i).toMatchObject({ level: "check", title: "用途地域の境目が近い" });
    expect(i.detail).toBe("約3m先は第１種住居地域（60%・200%）です。敷地がまたがると、面積の割合で建ぺい率・容積率が決まります。");
  });
  it("防火地域は要注意。耐火・準耐火の決まりを書き、「建築費に効きます」と言わない", () => {
    const i = triageOf(loaded()).issues.find((x) => x.id === "bouka")!;
    expect(i).toMatchObject({ level: "warn", confirm: "渋谷区の都市計画図で" });
    expect(i.detail).toBe("階数3以上か延べ面積100㎡超の建物は耐火建築物等、それ以外は準耐火建築物等にする必要があります（建築基準法61条）。");
  });
  it("データで地点に見つかった制限・危険は要注意、近いだけの線・境目は要確認（市街化調整区域・2項道路・土砂災害の区域・浸水0.5m以上・防火地域・盛土規制法の区域）", () => {
    const dosha = HAZARDS.dosha.layers[0];
    const t = triageOf(
      loaded({
        zoning: { status: "ok", zoning: { ...zoning, senbiki: "市街化調整区域", road: 10, youtoNear: [{ name: "第１種住居地域", code: 5, distance: 3 }] }, st, morido: { area: { kind: "特定盛土等規制区域", pref: "13" } as never, authority: "東京都" } },
        hazard: { status: "ok", report: { ...report, dosha: { status: "ok", hits: [{ layer: dosha, at: dosha.classes[2] }] } }, maps: {}, muniCd: "13113" },
      }),
    );
    const level = (id: string) => t.issues.find((i) => i.id === id)?.level;
    expect(["senbiki", "road-2kou", "hazard-dosha", "hazard-flood", "bouka", "morido"].map(level)).toEqual(["warn", "warn", "warn", "warn", "warn", "warn"]);
    expect(["plan-road", "youto-near"].map(level)).toEqual(["check", "check"]);
    // 特定盛土等規制区域は届出か許可（盛土規制法27条・30条）
    expect(t.issues.find((i) => i.id === "morido")!.detail).toContain("盛土・切土などの工事には届出か許可が要ることがあります（盛土規制法27条・30条）。");
  });
});

describe("次にやること", () => {
  it("道路・謄本・ハザード・上下水道・現地は必ず入り、優先の順に並ぶ。物件の注意に合わせて聞くことが増える", () => {
    const t = triageOf(loaded());
    const ids = t.actions.map((a) => `${a.priority}:${a.id}`);
    // 道路台帳は道路のすぐ後。都市計画は注意（防火地域・高度地区・地区計画）があるので必ず（D8）
    expect(ids.slice(0, 8)).toEqual(["1:road", "1:road-ledger", "1:touki", "1:toshi", "1:hazard", "1:utility", "1:building", "1:site"]);
    const road = t.actions.find((a) => a.id === "road")!;
    expect(road.what[0]).toContain("セットバック");
    // 道路種別の窓口で聞くことは 3 つ（公道か私道か・認定幅員は道路台帳へ）
    expect(road.what.slice(-3)).toEqual([...ASK]);
    expect(road.what.join("")).not.toContain("私道");
    expect(road.where).toBe("渋谷区 都市整備部 建築課 調査係");
    expect(road.phone).toBe("03-3463-2734");
    expect(road.how).toContain("電話・FAX・メールでは答えてもらえない");
    expect(road.links?.length).toBeGreaterThan(0);
    const touki = t.actions.find((a) => a.id === "touki")!;
    expect(touki.what[0]).toBe("登記事項証明書（土地）：渋谷区神南1丁目 51-3。所有者・地目・地積・抵当権");
    expect(touki.what.at(-1)).toContain("隣地の地番");
    // 道路などの可能性がある隣の筆は、境界の確認・承諾の相手と分けて書く（D14）
    const split = triageOf(loaded({ parcels: { status: "ok", parcel, kind: "chiban", neighbors: ["渋谷区神南１丁目 51-2", "渋谷区神南１丁目 52"], roadLike: ["渋谷区神南１丁目 52"] } }));
    expect(split.actions.find((a) => a.id === "touki")!.what.slice(-2)).toEqual(["隣地の地番（境界の確認・承諾の相手）：渋谷区神南１丁目 51-2", "道路などの可能性がある隣の筆（前の道路が私道か調べるとき）：渋谷区神南１丁目 52"]);
    // 住所の地点が水路の筆なら、その隣は物件の隣地ではないので並べない
    const water = triageOf(loaded({ parcels: { status: "ok", parcel: { ...parcel, chibanRaw: "水-5", chiban: "水-5" }, kind: "address", neighbors: ["渋谷区神南１丁目 1"] } }));
    expect(water.actions.find((a) => a.id === "touki")!.what.some((w) => w.startsWith("隣地の地番"))).toBe(false);
    const toshi = t.actions.find((a) => a.id === "toshi")!;
    expect(toshi.what).toEqual(["高度地区の種類と高さの制限", "地区計画の内容（用途・高さ・壁面の位置・最低敷地面積・届出）"]);
    const hazard = t.actions.find((a) => a.id === "hazard")!;
    expect(hazard.links?.[0].url).toBe("https://example.com/flood");
    expect(hazard.what.at(-1)).toContain("洪水の浸水想定区域（0.5〜3m）");
    const b = t.actions.find((a) => a.id === "building")!;
    expect(b.what.at(-1)).toContain("耐震診断");
  });

  it("道路台帳のやること：いつも道路のすぐ後に必ず。道路管理の担当課・公道か私道か・認定幅員・道路台帳のリンクだけ（D8）", () => {
    for (const t of [triageOf(loaded()), triageOf(loaded({ zoning: { status: "loading" }, roads: { status: "error" } }))]) {
      const i = t.actions.findIndex((a) => a.id === "road-ledger");
      expect(t.actions[i - 1].id).toBe("road");
      const a = t.actions[i];
      expect(a).toMatchObject({ priority: 1, title: "道路台帳で公道・私道と認定幅員を確かめる", where: "渋谷区の道路管理の担当課", what: [...ASK_LEDGER] });
      expect(a.how).toContain("宅地建物取引業法35条1項3号");
      expect(a.links).toEqual(base.links.filter((l) => l.kind === "public_road").map((l) => ({ label: l.label, url: l.url })));
      // 道路種別の地図は道路のやることのまま（道路台帳の地図は入れない）
      expect(t.actions.find((x) => x.id === "road")!.links!.some((l) => a.links!.some((k) => k.url === l.url))).toBe(false);
    }
  });

  it("道路台帳のやること：「（下のリンク）」は道路台帳の地図のリンクがある市区町村だけ（確かめ直し 6 の 5）", () => {
    const how = (links: typeof base.links) => triageOf({ ...loaded(), result: { ...base, links } }).actions.find((a) => a.id === "road-ledger")!;
    const ledger = { kind: "public_road", label: "道路台帳", url: "https://example.com/ledger" } as (typeof base.links)[number];
    const withLink = how([...base.links.filter((l) => l.kind !== "public_road"), ledger]);
    expect(withLink.how).toContain("この市区町村は道路台帳・認定路線図をネットで見られます（下のリンク）。");
    expect(withLink.links).toEqual([{ label: "道路台帳", url: "https://example.com/ledger" }]);
    const none = how(base.links.filter((l) => l.kind !== "public_road"));
    expect(none.links).toEqual([]);
    expect(none.how).not.toContain("下のリンク");
    expect(none.how).toContain("道路台帳・認定路線図をネットで見られる市区町村もあります。");
  });

  it("都市計画のやることは、道路台帳と同じく、重説でいつも説明する事項（35条1項2号）なので注意が無くても必ず（D8。確かめ直し 6）", () => {
    const plain: Zoning = { youto: [{ name: "第一種住居地域", code: 5, bcr: 60, far: 200 }], youtoNear: [], senbiki: "市街化区域", tokei: true, jyuntoshi: false, koudoti: false, others: [] };
    const of = (over: Partial<TriageInput>) => triageOf(loaded(over)).actions.find((a) => a.id === "toshi")!;
    for (const over of [{ zoning: { status: "ok", zoning: plain, st } }, { zoning: { status: "ok", zoning: { ...plain, bouka: "防火地域" }, st } }, { zoning: { status: "loading" } }, { zoning: { status: "error" } }] as Partial<TriageInput>[]) {
      expect(of(over).priority).toBe(1);
      expect(of(over).how).toMatch(/^用途地域・建ぺい率・容積率などは、重要事項説明の「法令に基づく制限」（宅地建物取引業法35条1項2号）で説明します。/);
    }
  });

  it("市街化調整区域なら「建てられるか」を先に確かめる項目が入る", () => {
    const t = triageOf(loaded({ zoning: { status: "ok", zoning: { ...zoning, senbiki: "市街化調整区域" }, st } }));
    const a = t.actions.find((x) => x.id === "chosei")!;
    expect(a.priority).toBe(1);
    expect(a.where).toBe("渋谷区の開発許可（都市計画）の担当課");
  });

  it("都市計画区域の外・区域の無い市町村：接道義務を「原則かからない」と言い切らず、条例の所もあると言って確かめる先へ（2026-11-29。COPY-13）", () => {
    const outside = MUNICIPALITIES.find((x) => x.coverage === "outside")!;
    const r = { ...base, municipality: outside, links: buildLinks(outside, 35.7, 139.98), contact: resolveContact(outside, outside.codes[0]) };
    const t = triageOf(loaded({ result: r, roads: { status: "none" }, zoning: { status: "ok", zoning: { ...zoning, tokei: false, youto: [], senbiki: undefined, bouka: undefined, koudoti: false, others: [] }, st: { ...st, layers: { ...st.layers, tokei: 1 } } } }));
    const ids = t.issues.map((i) => i.id);
    expect(ids).toContain("coverage-outside");
    expect(ids).toContain("outside");
    const words = [...t.issues.map((i) => i.detail), ...t.actions.flatMap((a) => [a.how ?? "", ...a.what])].join("\n");
    expect(words).not.toMatch(/原則(かか|あり)/);
    expect(t.issues.find((i) => i.id === "coverage-outside")!.detail).toContain("条例");
    expect(t.actions.find((a) => a.id === "road")!.how).toBe("都市計画区域の外です。接道（条例で決めている所もあります）と建築確認の扱いを、市町村で確かめます。");
  });

  it("道路種別がネット非公開の市町村は、窓口で確かめる前提の案内になる", () => {
    const none = MUNICIPALITIES.find((x) => x.coverage === "none" && x.contact)!;
    const r = { ...base, municipality: none, links: buildLinks(none, 35.7, 139.98), contact: resolveContact(none, none.codes[0]) };
    const t = triageOf(loaded({ result: r, roads: { status: "none" } }));
    expect(t.issues.map((i) => i.id)).toContain("coverage-none");
    expect(t.actions.find((a) => a.id === "road")!.how).toContain("ネットでは非公開");
  });

  it("共有・印刷の行：要注意は▲、要確認は・、やることは済んだものに☑", () => {
    const t = triageOf(loaded());
    const lines = triageLines(t, new Set(["touki"]));
    // ▲の行があるときは、記号の説明を見出しに添える（コピーだけを受け取った人にも分かるように。2026-11-29。COPY-22）
    expect(lines[0]).toBe("【要注意点】要注意 6件・要確認 3件（▲ 要注意・「・」 要確認）");
    expect(lines[1]).toBe("▲前面道路が2項道路（幅4m未満）の可能性（セットバックの位置・距離と中心線の確定を窓口で）");
    expect(lines).toContain("□前面道路の種別と幅員を確かめる：渋谷区 都市整備部 建築課 調査係 03-3463-2734");
    expect(lines).toContain("☑謄本・公図を取る：法務局（登記情報提供サービスでも可）");
    // ▲の行が無いときは添えない
    const calm = triageOf(loaded({ roads: { status: "ok", roads: [] }, zoning: { status: "ok", zoning: { ...zoning, others: [], bouka: "準防火地域" }, st }, hazard: { status: "ok", report: { flood: { status: "ok", hits: [] }, naisui: { status: "ok", hits: [] }, takashio: { status: "ok", hits: [] }, tsunami: { status: "ok", hits: [] }, dosha: { status: "ok", hits: [] } }, maps: {}, muniCd: "13113" }, liq: undefined, building: { status: "none" } }));
    expect(calm.issues.some((i) => i.level === "warn")).toBe(false);
    expect(triageLines(calm)[0]).toBe(`【要注意点】${calm.headline}`);
  });
});
