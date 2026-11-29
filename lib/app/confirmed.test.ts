import { describe, expect, it } from "vitest";
import { buildDraft, draftText } from "../draft";
import type { PropertyRecords } from "../records";
import { buildLinks, findMunicipality } from "../roadmap";
import type { Zoning } from "../roadmap/zoning";
import { confirmedItems, recordSummary, recordSummaryText } from "./confirmed";

const at = new Date(2026, 10, 3, 10, 0).getTime();
const records: PropertyRecords = {
  key: "k",
  label: "",
  updatedAt: at,
  items: {
    road: {
      kind: { done: true, method: "窓口", source: "千代田区 建築指導課", note: "42条2項", at },
      width: { done: true, method: "窓口", source: "千代田区 建築指導課", note: "3.6m", at },
      setback: { done: false, note: "要", at },
    },
    zoning: { ratio: { done: true, method: "公式サイト", note: "60%・300%", at }, youto: { done: true, note: "第一種住居地域", at } },
    law: {
      kuiki: { done: true, method: "窓口", note: "盛土規制法の区域：区域外／砂防・急傾斜地などの区域：区域内", at },
      iseki: { done: true, method: "電話", source: "教育委員会", note: "包蔵地ではない", at },
    },
    around: { site: { done: true, method: "現地", note: "境界標あり", at } },
    parcel: { touki: { done: true, note: "2-1・宅地・120.50㎡", at } },
    hazard: { flood: { done: true, method: "公式サイト", note: "0.5m未満", at } },
  },
};

describe("確かめた結果を書類に入れる", () => {
  it("確認済みで答えのある記録だけを、見出しごとに取り出す（盛土・砂防のように1つに2つ書いたものは分ける）", () => {
    const items = confirmedItems(records);
    expect(items.map((i) => `${i.label}=${i.value}`)).toEqual([
      "道路種別=42条2項",
      "幅員=3.6m",
      "用途地域=第一種住居地域",
      "建ぺい率・容積率=60%・300%",
      "盛土規制法の区域=区域外",
      "砂防・急傾斜地などの区域=区域内",
      "埋蔵文化財=包蔵地ではない",
      "洪水・内水=0.5m未満",
      "現地で見たこと=境界標あり",
      "登記の地番・面積=2-1・宅地・120.50㎡",
    ]);
    expect(items[0].detail).toBe("確認済み 11/3・窓口・千代田区 建築指導課");
    expect(confirmedItems(undefined)).toEqual([]);
  });

  it("重説の下書き：同じことを書く欄は確認済みに書き換えて要確認を外し、無い欄は節の先頭に足す", () => {
    const m = findMunicipality("13101")!;
    const result = { status: "ok" as const, lat: 35.6895, lng: 139.7441, matchedAddress: "東京都千代田区三番町", town: "三番町", approximate: false, municipality: m, links: buildLinks(m, 35.6895, 139.7441) };
    const zoning: Zoning = { youto: [{ name: "第一種住居地域", code: 5 }], youtoNear: [], senbiki: "市街化区域", tokei: true, jyuntoshi: false, koudoti: false, others: [] };
    const plain = buildDraft(result, { zoning: { zoning } });
    const draft = buildDraft(result, { zoning: { zoning }, confirmed: confirmedItems(records) });
    const sec = (re: RegExp) => draft.find((s) => re.test(s.title))!;
    const row = (re: RegExp, label: string) => sec(re).rows.find((r) => r.label === label)!;
    // 建ぺい率・容積率はデータに無い（要確認）→ 確かめた値に
    expect(plain.find((s) => /^都市計画法/.test(s.title))!.rows.find((r) => r.label === "建ぺい率")!.check).toBe(true);
    expect(row(/^都市計画法/, "建ぺい率")).toMatchObject({ value: "60%", confirmed: true });
    expect(row(/^都市計画法/, "建ぺい率").check).toBeFalsy();
    expect(row(/^都市計画法/, "容積率")).toMatchObject({ value: "300%", confirmed: true });
    // 用途地域はデータの値を注に残す
    expect(row(/^都市計画法/, "用途地域").note).toBe("確認済み 11/3。データ：第一種住居地域");
    // 盛土規制法・埋蔵文化財は書き換え、砂防は足す
    expect(row(/^その他の法令/, "宅地造成及び特定盛土等規制法")).toMatchObject({ value: "区域外", confirmed: true });
    expect(row(/^その他の法令/, "文化財保護法（埋蔵文化財包蔵地）")).toMatchObject({ value: "包蔵地ではない", confirmed: true });
    expect(sec(/^その他の法令/).rows[0]).toMatchObject({ label: "砂防・急傾斜地などの区域", value: "区域内" });
    // 道路：データが無いときの「道路の種別・幅員（要確認）」の代わりに、道路種別・幅員を先頭に。済んでいないセットバックは入れない
    expect(sec(/^敷地と道路/).rows.slice(0, 2).map((r) => `${r.label}=${r.value}`)).toEqual(["道路種別=42条2項", "幅員=3.6m"]);
    expect(sec(/^敷地と道路/).rows.some((r) => r.label === "道路の種別・幅員")).toBe(false);
    expect(sec(/^敷地と道路/).rows.some((r) => r.label === "セットバックの要否")).toBe(false);
    // 物件の表示：地番が要確認なら登記の地番で書き換え（地番が分かっているときは所在の下に足す）。現地で確かめたことは出典の前の節
    expect(row(/^物件の表示/, "所在（地番）")).toMatchObject({ value: "2-1・宅地・120.50㎡", confirmed: true });
    const found = buildDraft(
      { ...result, parcel: { kuiki: "千代田区_三番町___", chiban: "2-1", chibanRaw: "2-1", pieces: [], point: { lat: 35.6895, lng: 139.7441 } } },
      { confirmed: confirmedItems(records) },
    ).find((s) => /^物件の表示/.test(s.title))!.rows.map((r) => r.label);
    expect(found.slice(0, 3)).toEqual(["所在（住所）", "所在（地番）", "登記の地番・面積"]);
    const titles = draft.map((s) => s.title);
    expect(titles.indexOf("現地で確かめたこと")).toBeGreaterThan(-1);
    expect(titles.indexOf("現地で確かめたこと")).toBeLessThan(titles.indexOf("出典"));
    expect(sec(/^ハザードマップ/).rows[0]).toMatchObject({ label: "洪水・内水", value: "0.5m未満" });
    // コピーした文にも確認済みが入る
    expect(draftText(draft)).toContain("建ぺい率：60%（確認済み 11/3・公式サイト）");
    expect(draftText(draft)).toContain("文化財保護法（埋蔵文化財包蔵地）：包蔵地ではない（確認済み 11/3・電話・教育委員会）");
  });
});

describe("あなたの確認の要約（調査の状況の行・確認の記録のシート・PC の道路の項目。R3）", () => {
  it("確認済みの答えを「名前 答え」で並べ（項目の間は「、」）、日付と方法を添える。確認済みでない記録は入れない", () => {
    const s = recordSummary(records, "road")!;
    expect(s.text).toBe("道路種別 42条2項、幅員 3.6m");
    expect(recordSummaryText(s)).toBe("あなたの確認：道路種別 42条2項、幅員 3.6m（11/3・窓口）");
    // 1 つに 2 つ書いた確認事項（盛土・砂防）は見出しごと。方法は重ならない順
    expect(recordSummaryText(recordSummary(records, "law")!)).toBe("あなたの確認：盛土規制法の区域 区域外、砂防・急傾斜地などの区域 区域内、埋蔵文化財 包蔵地ではない（11/3・窓口・電話）");
  });

  it("答えを書かずに確認済みにしたものは「名前 確認済み」。確認済みが無い・記録が無いときは要約しない", () => {
    const later = at + 86_400_000;
    const r: PropertyRecords = { ...records, items: { road: { kind: { done: true, at: later }, setback: { done: false, note: "要", at } } } };
    expect(recordSummaryText(recordSummary(r, "road")!)).toBe("あなたの確認：道路種別 確認済み（11/4）");
    expect(recordSummary({ ...records, items: { road: { setback: { done: false, note: "要", at } } } }, "road")).toBeUndefined();
    expect(recordSummary(undefined, "road")).toBeUndefined();
  });

  it("自由に書いた長いメモは、頭の 24 字だけにする（全部は確認の記録のシートで見る）", () => {
    const note = "市の指定道路図で42条2項。中心線から2m後退が要ると窓口で聞いた。";
    const r: PropertyRecords = { ...records, items: { road: { kind: { done: true, note, at } } } };
    expect(recordSummary(r, "road")!.text).toBe(`道路種別 ${note.slice(0, 24)}…`);
  });

  it("方角ごとの答えは道路ごとに切り、2本目・3本目の道路を隠さない。1 行の短い形は 1 本目と「ほか N 本」（R6）", () => {
    const kind = "北側 42条1項5号（位置指定）／東側 42条2項／南西側 42条1項1号";
    const r: PropertyRecords = { ...records, items: { road: { kind: { done: true, note: kind, at }, width: { done: true, note: "北側 4m／東側 3.6m", at } } } };
    const s = recordSummary(r, "road")!;
    // 前は全体を 24 字で切り「北側 42条1項5号（位置指定）／東側 42条…」となって 3 本目が出なかった
    expect(s.text).toBe(`道路種別 ${kind}、幅員 北側 4m／東側 3.6m`);
    expect(s.short).toBe("道路種別 北側 42条1項5号（位置指定） ほか2本、幅員 北側 4m ほか1本");
    // 方角の無い答えは前と同じ
    expect(recordSummary(records, "road")!.short).toBe("道路種別 42条2項、幅員 3.6m");
  });
});
