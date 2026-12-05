import { describe, expect, it } from "vitest";
import { buildDraft } from "../draft";
import { buildLinks, findMunicipality } from "../roadmap";
import { HAZARDS } from "../roadmap/hazard";
import type { Zoning, ZoningStatus } from "../roadmap/zoning";
import { compactParcels, docText, half, jaDate, type Doc } from "./doc";
import { draftDoc, uniqueSentences } from "./draft-doc";
import { formalChiban, inquiryLetter, letterText } from "./inquiry-letter";
import { parcelDoc } from "./parcel-doc";
import { buildReport, todoDoc } from "./report";
import type { Triage } from "./triage";

const m = findMunicipality("13101")!;
const result = {
  status: "ok" as const,
  lat: 35.6895,
  lng: 139.7441,
  matchedAddress: "東京都千代田区三番町２－１",
  town: "三番町",
  approximate: false,
  municipality: m,
  links: buildLinks(m, 35.6895, 139.7441),
  parcel: { kuiki: "千代田区_三番町___", chiban: "2-1", chibanRaw: "2-1", pieces: [], point: { lat: 35.6895, lng: 139.7441 } },
};
const zoning: Zoning = {
  youto: [{ name: "第一種住居地域", code: 5, bcr: 60, far: 400 }],
  youtoNear: [],
  senbiki: "市街化区域",
  tokei: true,
  jyuntoshi: false,
  bouka: "準防火地域",
  koudoti: true,
  others: [],
};
const st: ZoningStatus = { city: "千代田区", asOf: "2024年", layers: { senbiki: 1, youto: 1, bouka: 1, koudoti: 1, chikukei: 1, tokei: 1 } };
const flood = HAZARDS.flood.layers[0];
const triage: Triage = {
  issues: [
    { id: "flood", level: "warn", topic: "hazard", title: "洪水の浸水想定区域（0.5〜3m）", detail: "", confirm: "市区町村のハザードマップで" },
    { id: "bcr", level: "check", topic: "zoning", title: "地区計画の内容", detail: "", confirm: "区の都市計画の担当で" },
  ],
  actions: [
    { id: "road", priority: 1, title: "前面道路の種別と幅員を確かめる", where: "千代田区 建築課", phone: "03-0000-0000", what: ["前面道路の建築基準法上の種別"] },
    { id: "legal", priority: 1, title: "謄本・公図を取る", where: "法務局", what: ["隣地の地番：千代田区三番町 2-2、千代田区三番町 3"] },
  ],
  pending: [],
  failed: [],
  headline: "要注意 1件・要確認 1件",
};
const input = {
  zoning: { zoning, st },
  parcels: { target: "千代田区三番町 ２－１", neighbors: ["千代田区三番町 2-2", "千代田区三番町 3", "千代田区一番町 5"], reference: false },
  hazard: {
    report: { flood: { status: "ok" as const, hits: [{ layer: flood, at: flood.classes.find((c) => c.label === "0.5〜3m") }] }, dosha: { status: "ok" as const, hits: [] } },
    elevation: { value: 25.3, source: "5mメッシュ" },
    maps: { flood: "https://example.jp/hm.html" },
    muniCd: "13101",
  },
  triage,
  done: new Set(["legal"]),
};
const day = new Date(2026, 10, 3, 10, 0);

describe("書類の文の形（lib/app/doc.ts）", () => {
  const doc: Doc = {
    title: "テスト",
    head: ["物件：どこか"],
    sections: [
      {
        title: "章1",
        items: [
          { text: "注意する所", tone: "warn" },
          { label: "建ぺい率", text: "60%", tone: "check" },
          { label: "容積率", text: "要確認", tone: "check" },
          { text: "やること", box: "todo", note: "電話で", sub: ["細かい点"] },
          { text: "済んだこと", box: "done" },
          { text: "地図", link: { label: "道路の地図", url: "https://example.jp/a" } },
          { text: "同じ地図", link: { label: "道路の地図", url: "https://example.jp/a" } },
        ],
      },
      { title: "空の章", items: [] },
    ],
    foot: ["※参考です。"],
  };
  const text = docText(doc);
  it("見出しは■、章の間は1行あけ、注意は▲、やることは□と☑。▲があるときは題の下に記号の説明（2026-11-29。COPY-22）", () => {
    expect(text.startsWith("【テスト】\n物件：どこか\n記号：▲ 要注意・【要確認】 自分で確かめる所\n\n■ 章1\n")).toBe(true);
    expect(text).toContain("▲ 注意する所");
    expect(text).toContain("□ やること\n　※電話で\n　・細かい点");
    expect(text).toContain("☑ 済んだこと");
    // 中身の無い章は出さない
    expect(text).not.toContain("空の章");
  });
  it("▲の行が無い書類には、記号の説明を足さない", () => {
    const calm = docText({ title: "テスト", head: ["物件：どこか"], sections: [{ title: "章1", items: [{ label: "建ぺい率", text: "60%", tone: "check" }, { text: "やること", box: "todo" }] }] });
    expect(calm).not.toContain("記号：");
    expect(calm.startsWith("【テスト】\n物件：どこか\n\n■ 章1\n")).toBe(true);
  });
  it("要確認は札で付け、「要確認」と書いた行には重ねない", () => {
    expect(text).toContain("・建ぺい率：60%【要確認】");
    expect(text).toContain("・容積率：要確認\n");
  });
  it("URL は本文に混ぜず、最後に番号でまとめる（同じ URL は同じ番号）", () => {
    expect(text).toContain("・地図 → ［1］");
    expect(text).toContain("・同じ地図 → ［1］");
    expect(text).toContain("■ 確認先のリンク\n［1］道路の地図\n　https://example.jp/a");
    expect(text.split("https://example.jp/a").length).toBe(2);
    expect(text.trim().endsWith("※参考です。")).toBe(true);
  });
  it("筆の並びは同じ所在をまとめ、数字は半角にする", () => {
    expect(compactParcels(["松戸市古ケ崎４丁目 3555-1", "松戸市古ケ崎４丁目 3555-2", "松戸市栄町 9"])).toEqual(["松戸市古ケ崎4丁目 3555-1・3555-2", "松戸市栄町 9"]);
    expect(half("古ケ崎４丁目３５５６－１")).toBe("古ケ崎4丁目3556-1");
    // 日本語の約物は変えない
    expect(half("地番：（推定）、Ａ棟")).toBe("地番：（推定）、A棟");
    expect(jaDate(day)).toBe("2026年11月3日");
  });
});

describe("結果の文面（要点・詳しく）", () => {
  const short = docText(buildReport(result, input, { detail: "short", date: day, area: "約120㎡（約36.3坪）" }));
  const full = docText(buildReport(result, input, { detail: "full", date: day, area: "約120㎡（約36.3坪）" }));
  it("要点：結論（要注意点）を先に、物件の概要・災害・残りのやること。URL の章は出さない", () => {
    expect(short.startsWith("【物件調査の結果】\n物件：東京都千代田区三番町2-1")).toBe(true);
    expect(short).toContain("調べた日：2026年11月3日");
    expect(short.indexOf("■ 要点")).toBeLessThan(short.indexOf("■ 物件の概要"));
    expect(short).toContain("▲ 洪水の浸水想定区域（0.5〜3m）");
    expect(short).toContain("・地区計画の内容【要確認】");
    expect(short).toContain("・面積：約120㎡（約36.3坪）");
    expect(short).toContain("・用途地域：第一種住居地域（市街化区域）");
    // 名前を重ねず、値だけで読める字（前は「・防火・高度：防火 準防火地域／高度地区 指定あり」。2026-11-29。COPY-22）
    expect(short).toContain("・防火・高度地区：準防火地域／高度地区の指定あり");
    expect(short).toContain("■ 次にやること（残り 1件／2件）");
    expect(short).toContain("□ 前面道路の種別と幅員を確かめる：千代田区 建築課 03-0000-0000");
    expect(short).toContain("☑ 謄本・公図を取る：法務局");
    expect(short).not.toContain("■ 確認先のリンク");
    expect(short).toContain("※出典：");
  });
  it("詳しくの法令の章の終わりに、MICHILU が調べていない法令を書く。要点には出さない（D22）", () => {
    expect(full).toContain("・このほかの法令：景観法・生産緑地法・土壌汚染対策法・航空法・国土利用計画法・道路法（道路予定区域など）・建築協定などは調べていません【要確認】\n　※役所で確認（一覧は宅地建物取引業法施行令3条）");
    expect(short).not.toContain("このほかの法令");
  });
  it("詳しく：法令・地番（所在をまとめた隣地）・確認先のリンク・出典まで", () => {
    expect(full).toContain("■ 法令上の制限（参考）");
    expect(full).toContain("■ 謄本・公図用の地番");
    expect(full).toContain("隣の筆（3筆）：千代田区三番町 2-2・3／千代田区一番町 5");
    expect(full).toContain("・物件の筆：千代田区三番町 2-1");
    expect(full).toContain("■ 確認先のリンク");
    expect(full).toContain("■ 出典");
    // やることの細かい点の隣地も、所在をまとめる
    expect(full).toContain("　・隣地の地番：千代田区三番町 2-2・3");
    expect(full.length).toBeGreaterThan(short.length);
  });
  it("市区町村のハザードマップのページの一覧を読めなかったときは、市のページが無いようには書かず、読めなかったと書いて国の一覧へ", () => {
    const unread = docText(buildReport(result, { ...input, hazard: { ...input.hazard, maps: {}, mapsUnread: true } }, { detail: "full", date: day }));
    expect(unread).toContain("・千代田区のハザードマップ（ページの一覧を読み込めませんでした。国の一覧から開いてください）【要確認】");
    // 読めて、登録が無いだけのときは今までどおり
    const none = docText(buildReport(result, { ...input, hazard: { ...input.hazard, maps: {} } }, { detail: "full", date: day }));
    expect(none).toContain("・千代田区のハザードマップ → ");
    expect(none).not.toContain("ページの一覧を読み込めませんでした");
  });
  it("隣の筆のうち道路などの可能性がある筆（細長い筆）は分けて書く（謄本・公図用の地番・次にやること・下書きと同じ。確かめ直し 6 の 7）", () => {
    const road = docText(buildReport(result, { ...input, parcels: { ...input.parcels, roadLike: ["千代田区三番町 3"] } }, { detail: "full", date: day }));
    // 分けた残りは「隣地（境界の確認・承諾の相手）」（地番のカードの「境界が接している筆（3）」と同じ名前で 2 を出さない。確かめ直し 5・6 の 8）
    expect(road).toContain("・隣地（境界の確認・承諾の相手・2筆）：");
    expect(road).toContain("・道路などの可能性がある隣の筆（1筆）：");
    expect(road).not.toContain("隣の筆（3筆）");
    expect(road).not.toContain("隣の筆（2筆）");
  });
  it("道路など物件の外の土地らしい筆は「物件の筆」と書かず、どの地点の筆かを書く。隣の筆は省く（2026-11-28）", () => {
    const off = { ...input, parcels: { ...input.parcels, offLot: true } };
    const picked = docText(buildReport({ ...result, parcel: undefined, picked: true }, off, { detail: "full", date: day }));
    expect(picked).toContain("・地番：千代田区三番町 2-1（参考）【要確認】\n　※地図で選んだ地点にある筆。道路など物件の外の土地の可能性があるので公図で確認");
    expect(picked).toContain("・地図で選んだ地点の筆：千代田区三番町 2-1（参考）【要確認】");
    expect(picked).toContain("・隣の筆：省略（この筆に接する筆は3筆。公図で物件の筆を確かめてから）");
    expect(picked).not.toContain("・物件の筆：");
    expect(picked).not.toContain("・面積：");
    // ふつうの筆を地図で選んだとき：「住所の地点にある筆」と書かない（2026-11-28）
    const lot = docText(buildReport({ ...result, parcel: undefined, picked: true }, input, { detail: "full", date: day }));
    expect(lot).toContain("・地番：千代田区三番町 2-1（参考）【要確認】\n　※地図で選んだ地点の筆。公図で地番と形を確認");
    expect(lot).not.toContain("住所の地点にある筆");
    expect(lot).toContain("・物件の筆：千代田区三番町 2-1");
    // 住所で調べた物件の場所を地図で選び直したとき：物件の行は調べた住所のまま（位置を地図で選んだことを添える）
    const kept = docText(buildReport({ ...result, parcel: undefined, picked: true, addressKept: true, matchedAddress: "東京都千代田区三番町６番" }, input, { detail: "full", date: day }));
    expect(kept).toContain("物件：東京都千代田区三番町6番（位置は地図で選んだ地点）");
    expect(kept).toContain("　※地図で選んだ地点の筆。公図で地番と形を確認");
    const address = docText(buildReport({ ...result, parcel: undefined }, { ...off, parcels: { ...off.parcels, reference: true } }, { detail: "full", date: day }));
    expect(address).toContain("　※住所の地点にある筆。道路など物件の外の土地の可能性があるので公図で確認");
    expect(address).toContain("・住所の地点の筆：千代田区三番町 2-1（参考）【要確認】");
  });
  it("読み込み中だった項目・読めなかったデータは、要点のいちばん上に（その項目は文面に無い。前は地価・駅などが黙って消えていた）", () => {
    const t: Triage = { ...triage, pending: ["地価", "最寄り駅"], failed: ["学区"] };
    const lines = docText(buildReport(result, { ...input, triage: t }, { detail: "short", date: new Date(2026, 10, 29) })).split("\n");
    const i = lines.findIndex((l) => l.startsWith("■ 要点"));
    expect(lines[i + 1]).toContain("読み込み中だった項目：地価、最寄り駅（読み込みが終わってから、作り直してください）");
    expect(lines[i + 2]).toContain("読めなかったデータ：学区（読み直してから、作り直してください）");
    // そろっているときは何も足さない
    expect(docText(buildReport(result, input, { detail: "short", date: new Date(2026, 10, 29) }))).not.toMatch(/読み込み中だった項目|読めなかったデータ/);
  });

  it("下書き・物件概要書（Excel）：読み込み中だった項目の欄を先頭に（読めなかったデータの欄の前）", () => {
    const sections = buildDraft(result, { pending: ["最寄り駅"], failed: ["都市計画・法令"] });
    expect(sections.map((s) => s.title).slice(0, 2)).toEqual(["読み込み中だった項目", "読めなかったデータ"]);
    expect(sections[0].rows[0]).toMatchObject({ label: "最寄り駅", value: "読み込み中でした", check: true });
  });

  it("物件の概要の防火・高度地区：指定が無い・データが無いときも、何のことか分かる字にする（2026-11-29。COPY-22）", () => {
    const none = docText(buildReport(result, { ...input, zoning: { zoning: { ...zoning, bouka: undefined, koudoti: false }, st } }, { detail: "short", date: day }));
    expect(none).toContain("・防火・高度地区：防火・準防火地域の指定なし／高度地区の指定なし");
    const nodata = docText(buildReport(result, { ...input, zoning: { zoning: { ...zoning, bouka: undefined, koudoti: false }, st: { ...st, layers: { ...st.layers, bouka: 0, koudoti: 0 } } } }, { detail: "short", date: day }));
    expect(nodata).toContain("・防火・高度地区：防火・準防火地域はデータなし／高度地区はデータなし");
    expect(`${none}${nodata}`).not.toMatch(/防火 (防火|準防火)|防火・高度：/);
  });

  it("法令の行は要注意点と同じ分け方：用途地域の境目と計画道路は【要確認】（計画線のすぐそばでも）、盛土規制法の区域・市街化調整区域・地区計画は▲（44 の決め。2026-11-29 の見直し）", () => {
    const near: Zoning = { ...zoning, road: 23.6, youtoNear: [{ name: "商業地域", code: 9, bcr: 80, far: 500, distance: 8.2 }], others: [{ layer: "chikukei", label: "地区計画", name: "〇〇地区" }] };
    const morido = { area: { kind: "宅地造成等工事規制区域" as const, pref: "13" } as never, authority: "東京都" };
    for (const detail of ["short", "full"] as const) {
      const t = docText(buildReport(result, { ...input, zoning: { zoning: near, st, morido } }, { detail, date: day }));
      expect(t).toContain("・都市計画道路：計画線まで約24m【要確認】");
      expect(t).toContain("・用途地域の境目：約8m先は商業地域（80%・500%）【要確認】");
      expect(t).toContain("▲ 盛土規制法：宅地造成等工事規制区域（東京都が指定・参考）");
      expect(t).toContain("▲ 地区計画：〇〇地区");
      expect(t).not.toMatch(/▲ (都市計画道路|用途地域の境目)/);
      // 計画線のすぐそばでも▲にしない（データの線は計画線で、地点が計画線の中かは決められない。前は 6m 以内を▲にしていた）
      const close = docText(buildReport(result, { ...input, zoning: { zoning: { ...near, road: 1.2 }, st } }, { detail, date: day }));
      expect(close).toContain("・都市計画道路：計画線まで約1m【要確認】");
      expect(close).not.toMatch(/▲ 都市計画道路|中心線/);
      // 国のデータに線が無い市区町村は、詳しくに「データなし」の【要確認】（要点では要注意点の要確認が言う）
      const none = docText(buildReport(result, { ...input, zoning: { zoning, st: { ...st, layers: { ...st.layers, douro: 0 } } } }, { detail, date: day }));
      if (detail === "full") expect(none).toContain("・都市計画道路：データなし【要確認】");
      else expect(none).not.toContain("・都市計画道路：");
    }
    const chosei = docText(buildReport(result, { ...input, zoning: { zoning: { ...zoning, senbiki: "市街化調整区域" }, st } }, { detail: "full", date: day }));
    expect(chosei).toContain("▲ 区域：市街化調整区域");
    // 防火地域は要点の「▲ 防火地域」と同じく、詳しくの法令の行も▲（前は「・防火・準防火：防火地域」）。準防火地域は今までどおり
    const fire = (bouka: string) => docText(buildReport(result, { ...input, zoning: { zoning: { ...zoning, bouka }, st } }, { detail: "full", date: day }));
    expect(fire("防火地域")).toContain("▲ 防火・準防火：防火地域");
    expect(fire("準防火地域")).toContain("・防火・準防火：準防火地域");
    expect(fire("準防火地域")).not.toContain("▲ 防火・準防火");
  });

  it("▲は要注意点と同じ分け方：近くに区域があるだけの土砂災害・家屋倒壊等、自然公園の普通地域、海面より低い標高は【要確認】（見直しの 3）", () => {
    const dosha = HAZARDS.dosha.layers[0];
    const kaoku = HAZARDS.kaoku.layers[0];
    const hazard = {
      ...input.hazard,
      report: {
        flood: { status: "ok" as const, hits: [{ layer: flood, at: flood.classes.find((c) => c.label === "0.5m未満") }] },
        kaoku: { status: "ok" as const, hits: [{ layer: kaoku, near: { cls: kaoku.classes[0], distance: 2.2 } }] },
        dosha: { status: "ok" as const, hits: [{ layer: dosha, near: { cls: dosha.classes[2], distance: 3.1 } }] },
      },
      elevation: { value: -0.8, source: "5mメッシュ" },
    };
    const tochi = { park: "普通地域", year: 2015 } as never;
    const calm: Triage = { ...triage, issues: triage.issues.filter((i) => i.level === "check"), headline: "要注意 0件・要確認 1件" };
    for (const detail of ["short", "full"] as const) {
      const t = docText(buildReport(result, { ...input, triage: calm, hazard, zoning: { zoning, st, tochi } }, { detail, date: day }));
      expect(t).toContain("・土砂災害：区域外（約3m先に急傾斜地の崩壊の警戒区域）【要確認】");
      expect(t).toContain("・家屋倒壊等：区域外（約2m先に氾濫流の区域）【要確認】");
      expect(t).toContain("・自然公園・農振・森林：自然公園の普通地域（2015年度の国のデータ）【要確認】");
      // 【要確認】のわけを添える（前は「・標高：約-1.2m【要確認】」だけで、なぜ確かめるのかが無かった。江東区東陽）
      expect(t).toContain("・標高：約-0.8m【要確認】\n　※海面より低い土地です。浸水の想定は市区町村のハザードマップで確認");
      // 要注意が 0 件なら、▲も記号の説明も出ない（説明と中身が食い違わない）
      expect(t).not.toContain("▲");
      expect(t).not.toContain("記号：");
    }
    // 指定予定の区域は「特別警戒区域（指定予定）」のまま（「…（指定予定）の区域」と重ねない）
    const plan = docText(buildReport(result, { ...input, hazard: { ...hazard, report: { ...hazard.report, dosha: { status: "ok" as const, hits: [{ layer: dosha, near: { cls: dosha.classes[1], distance: 3.1 } }] } } } }, { detail: "short", date: day }));
    expect(plan).toContain("・土砂災害：区域外（約3m先に急傾斜地の崩壊の特別警戒区域（指定予定））【要確認】");
    // 自然公園の特別地域・農用地区域・保安林は▲のまま
    const strict = docText(buildReport(result, { ...input, zoning: { zoning, st, tochi: { park: "第2種特別地域", year: 2015 } as never } }, { detail: "short", date: day }));
    expect(strict).toContain("▲ 自然公園・農振・森林：");
  });

  it("砂防・急傾斜地など：国のデータに無い種類は「の外」に入れず【要確認】（久留米市のような所。前からの不具合）", () => {
    const hourei = { pref: "40", hits: [], missing: ["急傾斜地崩壊危険区域", "砂防指定地"] } as never;
    const t = docText(buildReport(result, { ...input, zoning: { zoning, st, hourei } }, { detail: "full", date: day }));
    expect(t).toContain("・砂防・急傾斜地など：地すべり防止区域・災害危険区域の外（国のデータ・参考）。急傾斜地崩壊危険区域・砂防指定地は国のデータに無い【要確認】");
    expect(t).not.toContain("砂防指定地・地すべり防止区域・急傾斜地崩壊危険区域・災害危険区域の外");
  });

  it("まわりの道路を柏崎市のデータで読んだときは、要点にも詳しくにも出典とライセンスの全文の URL（CC BY 4.0 JP。前はどちらにも無かった）", () => {
    const kz = findMunicipality("15205")!;
    const kr = { ...result, municipality: kz, links: buildLinks(kz, 37.3719, 138.5589), parcel: undefined };
    const roads = [{ label: "法第42条第2項道路（2026年11月26日時点）", short: "2項道路", direction: "北", distance: 6 } as never];
    const credit = "まわりの道路の出典：柏崎市「位置指定道路」「法第42条2項道路」（CC BY 4.0 JP）（MICHILU で加工して表示）（ライセンスの全文：https://creativecommons.org/licenses/by/4.0/deed.ja）";
    for (const detail of ["short", "full"] as const) expect(docText(buildReport(kr, { roads }, { detail, date: day }))).toContain(credit);
    // 道路を読まなかった（まわりの道路が文面に無い）ときと、読んで表示しない市では書かない
    expect(docText(buildReport(kr, {}, { detail: "full", date: day }))).not.toContain("柏崎市「位置指定道路」");
    expect(docText(buildReport(result, { roads }, { detail: "full", date: day }))).not.toContain("ライセンスの全文");
  });

  it("章の間は必ず1行あく（文の塊にしない）", () => {
    for (const t of [short, full]) for (const m of t.matchAll(/\n■ /g)) expect(t[m.index! - 1]).toBe("\n");
  });
});

describe("道路種別の照会文（手紙の形）", () => {
  it("地番は書類の形（3556番1）にする", () => {
    expect(formalChiban("3556-1")).toBe("3556番1");
    expect(formalChiban("１２")).toBe("12番");
    expect(formalChiban("10-2-3")).toBe("10番2番3");
    expect(formalChiban("123番地")).toBe("123番地");
  });
  it("日付・宛先・記・以上・ご回答欄。差出人が無ければ記入欄", () => {
    const l = inquiryLetter({ address: "東京都千代田区三番町２－１", chiban: "2-1", dept: "千代田区 建築課", date: day });
    const t = letterText(l);
    expect(t.startsWith("道路種別のご照会\n\n2026年11月3日\n\n千代田区 建築課 御中")).toBe(true);
    expect(t).toContain("会社名：");
    expect(l.blankFrom).toBe(true);
    expect(t).toContain("\n記\n");
    expect(t).toContain("　東京都千代田区三番町2-1\n　地番：2番1");
    expect(t).toContain("(1) 前面道路の建築基準法上の種別");
    expect(t).toContain("\n以上\n");
    expect(t).toContain("ご回答欄");
    expect(t).toContain("道路の種別：□42条1項1号");
    expect(t).toContain("後退（セットバック）：□要");
  });
  it("差出人が入っていれば会社名・担当・連絡先を入れる。地番が分からなければ空欄", () => {
    const l = inquiryLetter({ address: "東京都千代田区三番町", dept: "千代田区 建築課", date: day, sender: { company: "株式会社テスト不動産", person: "山田", phone: "03-1111-2222", email: "" } });
    expect(l.from).toEqual(["株式会社テスト不動産", "担当：山田", "電話：03-1111-2222"]);
    expect(l.blankFrom).toBe(false);
    expect(letterText(l)).toContain("地番：（　　　　　　　）");
  });
});

describe("謄本・公図用の地番", () => {
  it("1筆ずつ□付き、請求するもの・請求のしかたを添える", () => {
    const t = docText(parcelDoc(result, { target: "千代田区三番町 2-1", neighbors: ["千代田区三番町 2-2", "千代田区三番町 3"], reference: false }, day));
    expect(t).toContain("■ 物件の筆\n□ 千代田区三番町 2-1");
    expect(t).toContain("■ 隣の筆（境界が接している筆・2筆）\n□ 千代田区三番町 2-2\n□ 千代田区三番町 3");
    expect(t).toContain("■ 請求するもの（目安）");
    expect(t).toContain("□ 登記事項証明書（土地・全部事項）");
    // 地番の書き方は、この物件の筆の地番で見せる
    expect(t).toContain("地番を「2-1」の形（枝番まで）で入れる");
    expect(t).toContain("地番は「2番1」の形で書く");
  });
  it("道路などの可能性がある隣の筆は、隣の筆と分けて出す（D14）。重説の下書きの隣地の地番も分けて注に書く", () => {
    const input = { target: "千代田区三番町 2-1", neighbors: ["千代田区三番町 2-2", "千代田区三番町 3", "千代田区三番町 51-3"], roadLike: ["千代田区三番町 51-3"], reference: false };
    const t = docText(parcelDoc(result, input, day));
    // 分けた残りは「隣地（境界の確認・承諾の相手）」（「境界が接している筆」は地番のカードと同じく全部の 3 筆。確かめ直し 5・6 の 8）
    expect(t).toContain("■ 隣地（境界の確認・承諾の相手・2筆）\n□ 千代田区三番町 2-2\n□ 千代田区三番町 3\n");
    expect(t).not.toContain("境界が接している筆・2筆");
    expect(t).toContain("■ 道路などの可能性がある隣の筆（1筆）\n地図データで30筆以上の筆に接する細長い筆です（公図で確認）。前の道路が私道か調べるときは、この筆の謄本も取ります。\n□ 千代田区三番町 51-3");
    const d = docText(draftDoc(buildDraft(result, { parcels: input }), day));
    expect(d).toContain("・隣地の地番：千代田区三番町 2-2・3\n　※境界の確認・承諾の相手（境界が接している筆のうち、道路などの可能性がある筆を除く。地図データから）。道路などの可能性がある筆（前の道路が私道か調べるとき）：千代田区三番町 51-3");
  });
  it("住所の地点の筆が道路などの可能性があるときは、隣地を並べない", () => {
    const t = docText(parcelDoc(result, { target: "千代田区三番町 9", neighbors: ["a 1", "a 2"], reference: true, offLot: true }, day));
    expect(t).toContain("省略（この筆に接する筆は2筆）");
    expect(t).not.toContain("□ a 1");
    expect(t).toContain("【要確認】");
    // 地番の形でない筆の名前なら、例の地番で書き方を見せる
    expect(docText(parcelDoc(result, { target: "千代田区三番町 9（参考）", neighbors: [], reference: true }, day))).toContain("「123-4」の形");
    // 「物件の筆」とは書かない（どの地点の筆かを書く）
    expect(t).toContain("■ 住所の地点の筆（物件の筆かは未確認）");
    expect(t).not.toContain("■ 物件の筆");
  });
  it("地図で選んだ地点の筆が道路などの可能性があるときも、物件の筆と書かず、隣地を並べない（2026-11-28）", () => {
    const t = docText(parcelDoc({ ...result, picked: true }, { target: "千代田区三番町 9", neighbors: ["a 1", "a 2"], reference: false, offLot: true }, day));
    expect(t).toContain("■ 地図で選んだ地点の筆（物件の筆かは未確認）");
    expect(t).toContain("地図で選んだ地点にある筆（参考）。隣地がとても多く、道路など物件の外の土地の可能性");
    expect(t).toContain("省略（この筆に接する筆は2筆）");
    expect(t).not.toContain("□ a 1");
    expect(t).toContain("■ 地番の確かめ方");
  });
  it("筆が見つからないときは確かめる先を書く", () => {
    const t = docText(parcelDoc(result, undefined, day));
    expect(t).toContain("見つかりませんでした");
  });
});

describe("重説の下書き（スマホの形）", () => {
  const sections = buildDraft(result, { zoning: { zoning, st }, parcels: { target: "千代田区三番町 2-1", neighbors: ["千代田区三番町 2-2", "千代田区三番町 3"], reference: false } });
  const t = docText(draftDoc(sections, day));
  it("欄の文の URL は最後のリンクにまとめ、隣地は所在をまとめる", () => {
    expect(t).toContain("・隣地の地番：千代田区三番町 2-2・3");
    expect(t).toContain("■ 確認先のリンク");
    // 本文の行に「（https://」が残らない
    expect(t.split("■ 確認先のリンク")[0]).not.toMatch(/（https?:\/\//);
    expect(t).toContain("要確認");
    expect(t.startsWith("【重説・物件概要の下書き】\n作成日：2026年11月3日")).toBe(true);
  });
});

describe("要注意点と次にやること（スマホの一覧のコピー）", () => {
  const t = docText(todoDoc(result, triage, new Set(["legal"]), day, (a) => (a.id === "road" ? ["42条2項", "幅員 3.6m"] : [])));
  it("注意が 1 つも無くても、読めなかったデータがあれば「見つかった注意はありません」と言い切らない（見直しの 2）", () => {
    const empty: Triage = { issues: [], actions: [], pending: [], failed: ["最寄り駅"], headline: "要注意 —・要確認 0件（読み込めず 1件）" };
    expect(docText(todoDoc(result, empty, new Set(), day))).toContain("・読めたデータでは注意は見つかっていません（下の「次にやること」は確かめてください）");
    expect(docText(todoDoc(result, { ...empty, failed: [], headline: "要注意 0件・要確認 0件" }, new Set(), day))).toContain("・データで見つかった注意はありません（下の「次にやること」は確かめてください）");
  });
  it("ほかの書類と同じ形：題・物件・作成日、■ 要注意点、■ 次にやること（☑ 済み）、確かめた結果、注意", () => {
    expect(t.startsWith("【要注意点と次にやること】\n物件：東京都千代田区三番町2-1 地番 2-1\n作成日：2026年11月3日")).toBe(true);
    expect(t).toContain("■ 要注意点（要注意 1件・要確認 1件）\n▲ 洪水の浸水想定区域（0.5〜3m）\n　※市区町村のハザードマップで確認");
    expect(t).toContain("■ 次にやること（残り 1件／2件）");
    expect(t).toContain("□ 前面道路の種別と幅員を確かめる：千代田区 建築課 03-0000-0000\n　・前面道路の建築基準法上の種別\n　・確かめた結果：42条2項・幅員 3.6m");
    expect(t).toContain("☑ 謄本・公図を取る：法務局\n　・隣地の地番：千代田区三番町 2-2・3");
    expect(t.trim().endsWith("重要事項説明は役所・法務局・現地で確かめてください。")).toBe(true);
    for (const m of t.matchAll(/\n■ /g)) expect(t[m.index! - 1]).toBe("\n");
  });
  it("PC の「一覧をコピー」も同じ文：地図で選んだ地点は地番を書かずにそう添え、作成日を入れる（D15）", () => {
    const picked = docText(todoDoc({ ...result, parcel: undefined, picked: true }, triage, new Set(), day));
    expect(picked.startsWith("【要注意点と次にやること】\n物件：東京都千代田区三番町2-1（地図で選んだ地点）\n作成日：2026年11月3日")).toBe(true);
  });
});

describe("出典の文の重なり", () => {
  it("前の行・同じ行にもう出ている文は外す", () => {
    expect(uniqueSentences(["A。B。C", "D。B。E。", "B。"])).toEqual(["A。B。C", "D。E。"]);
  });
});
