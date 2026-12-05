import { describe, expect, it } from "vitest";
import { actionOfIssue, actionRecorded, answerPatch, buildTodo, counterBlocks, topActions, dataHints, defaultMethod, fieldsOf, fieldValue, firstSide, groupOf, mergeNote, RESULT_FIELDS, resultChip, resultChips, roadSides, rowConflict, rowConflictText, rowNote, rowSides, rowValue, sideConflict, sideNote, sideValue, sourceFor, sourceOnMethod, tickChange, withUnit } from "./todo";
import type { Action, Issue, Triage } from "./triage";
import { RECORD_ITEMS, type PropertyRecords } from "../records";

const act = (id: string, priority: 1 | 2 | 3 = 1): Action => ({ id, priority, title: id, where: "w", what: [] });
const iss = (id: string, topic: Issue["topic"], level: Issue["level"] = "warn"): Issue => ({ id, level, topic, title: id, detail: "" });

describe("スマホの概要の次にやること（先頭 4 件。確かめ直し 6 の 4・確かめ直し 5・6 の 2）", () => {
  it("つながる問題があるやることを先に選び、残りを優先の順で足す。並びはいつもの順（地番 34-1：盛土・ハザードが入り、道路台帳・謄本が外れる）", () => {
    const t: Triage = {
      issues: [iss("road-check", "road", "check"), iss("morido", "law"), iss("hazard-flood", "hazard", "check")],
      actions: [act("road"), act("road-ledger"), act("touki"), act("toshi"), act("morido"), act("hazard"), act("utility", 2), act("site", 2), act("iseki", 2), act("building", 3)],
      pending: [],
      failed: [],
      headline: "",
    };
    expect(topActions(t).map((a) => a.id)).toEqual(["road", "road-ledger", "morido", "hazard"]);
    // 問題のあるやることが 4 つ以上でも、道路はいつも先頭（下調べの中心。確かめ直し 5・6 の 2：渋谷区神南1-19-11 で消えていた）。
    // 残りの 3 件は問題のあるやることを優先の順で
    const many = { ...t, issues: [iss("plan-road", "zoning"), iss("morido", "law"), iss("hazard-flood", "hazard"), iss("off-lot", "place", "check")] };
    expect(topActions(many).map((a) => a.id)).toEqual(["road", "touki", "toshi", "morido"]);
    // 道路が並びの先頭でなくても先頭に出す。道路のやることが無ければ（読み込み前など）ほかで埋める
    expect(topActions({ ...many, actions: [...many.actions.slice(1), act("road")] }).map((a) => a.id)).toEqual(["road", "touki", "toshi", "morido"]);
    expect(topActions({ ...many, actions: many.actions.filter((a) => a.id !== "road") }).map((a) => a.id)).toEqual(["touki", "toshi", "morido", "hazard"]);
    // 問題が無ければ優先の順のまま
    expect(topActions({ ...t, issues: [] }).map((a) => a.id)).toEqual(["road", "road-ledger", "touki", "toshi"]);
    expect(topActions(t, 10)).toHaveLength(10);
  });
});

describe("次にやることの行き先", () => {
  it("法務局・市区町村の窓口・ハザードマップ・県などの担当・水道ガス・現地に分ける", () => {
    expect(groupOf("touki")).toBe("houmu");
    expect(groupOf("road")).toBe("city");
    expect(groupOf("toshi")).toBe("city");
    expect(groupOf("iseki")).toBe("city");
    expect(groupOf("hazard")).toBe("map");
    expect(groupOf("morido")).toBe("pref");
    expect(groupOf("hourei")).toBe("pref");
    expect(groupOf("utility")).toBe("life");
    expect(groupOf("site")).toBe("site");
  });

  it("問題になりそうな所を、確かめるやることへつなぐ", () => {
    expect(actionOfIssue(iss("road-2kou", "road"))).toBe("road");
    expect(actionOfIssue(iss("senbiki", "zoning"))).toBe("chosei");
    expect(actionOfIssue(iss("plan-road", "zoning"))).toBe("toshi");
    expect(actionOfIssue(iss("morido", "law"))).toBe("morido");
    expect(actionOfIssue(iss("hourei-missing", "law", "check"))).toBe("hourei");
    expect(actionOfIssue(iss("park", "law"))).toBe("tochi");
    expect(actionOfIssue(iss("hazard-dosha", "hazard"))).toBe("hazard");
    expect(actionOfIssue(iss("off-lot", "place", "check"))).toBe("touki");
  });

  it("まとまりは回る順（法務局が先・現地が最後）。つながる問題のあるやることは「この物件で特に」で先頭", () => {
    const t: Triage = {
      issues: [iss("plan-road", "zoning"), iss("morido", "law"), iss("hourei-missing", "law", "check")],
      actions: [act("road"), act("touki"), act("morido"), act("hazard"), act("utility"), act("site"), act("toshi", 2), act("hourei", 2), act("iseki", 2)],
      pending: [],
      failed: [],
      headline: "",
    };
    const { groups, linked } = buildTodo(t, "桐生市", "群馬県");
    expect(groups.map((g) => g.title)).toEqual(["法務局", "桐生市の窓口", "桐生市のハザードマップ", "群馬県などの担当", "水道・下水道・ガス", "現地"]);
    const city = groups[1];
    expect(city.items.map((i) => i.action.id)).toEqual(["toshi", "road", "iseki"]);
    expect(city.items[0].special).toBe(true);
    expect(city.items[0].issues.map((i) => i.id)).toEqual(["plan-road"]);
    expect(groups[3].items.map((i) => i.action.id)).toEqual(["morido", "hourei"]);
    expect(linked.get("hourei-missing")).toBe("hourei");
  });

  it("確かめた結果の欄は、確認の記録の確認事項に入る（無い確認事項は使わない）", () => {
    for (const fields of Object.values(RESULT_FIELDS))
      for (const f of fields) expect(RECORD_ITEMS[f.topic].subs.some((s) => s.id === f.sub)).toBe(true);
    expect(defaultMethod("site")).toBe("現地");
  });
});

describe("確かめた方法と出典を黙って決めない（R5）", () => {
  const road = { road: { label: "指定道路図（位置指定道路のみ）" } };
  const hazard = { hazard: { label: "さいたま市のハザードマップ（洪水・内水）" } };

  it("道路・ハザードは、この物件のその地図を開いたときだけ「公式サイト」。ほかは選ばない（前は道路が「窓口」、ハザードがいつも「公式サイト」）", () => {
    expect(defaultMethod("road")).toBeUndefined();
    expect(defaultMethod("road", road)).toBe("公式サイト");
    expect(defaultMethod("hazard")).toBeUndefined();
    expect(defaultMethod("hazard", hazard)).toBe("公式サイト");
    // 開いた地図の種類が違えば、公式サイトにしない（道路の地図を開いてもハザードの答えは地図で見たものではない。逆も同じ）
    expect(defaultMethod("hazard", road)).toBeUndefined();
    expect(defaultMethod("road", hazard)).toBeUndefined();
    // 都市計画・文化財などは、どの地図を開いても公式サイトにしない（その地図で確かめたものではない）
    expect(defaultMethod("toshi", { ...road, ...hazard })).toBeUndefined();
    expect(defaultMethod("iseki")).toBeUndefined();
    expect(defaultMethod("site", road)).toBe("現地");
  });

  it("出典は方法から：公式サイトは開いた道路の地図の名前（市の名前つき）・ハザードマップの確かめる先、窓口・電話はやることの窓口、ほかは書かない", () => {
    const where = "さいたま市 南部建設事務所 建築指導課";
    expect(sourceFor("公式サイト", { action: "road", where, visits: road, city: "さいたま市" })).toBe("さいたま市 指定道路図（位置指定道路のみ）");
    expect(sourceFor("公式サイト", { action: "road", where: "x", visits: { road: { label: "まちナビ柏崎市 指定道路図" } }, city: "柏崎市" })).toBe("まちナビ柏崎市 指定道路図");
    // 地図を開いていないのに公式サイトを選んだときは、どの地図かを決めつけない
    expect(sourceFor("公式サイト", { action: "road", where: "x", city: "さいたま市" })).toBeUndefined();
    expect(sourceFor("窓口", { action: "road", where })).toBe(where);
    expect(sourceFor("電話", { action: "road", where: "建築指導課" })).toBe("建築指導課");
    expect(sourceFor("現地", { action: "road", where: "建築指導課" })).toBeUndefined();
    expect(sourceFor(undefined, { action: "road", where: "建築指導課" })).toBeUndefined();
  });

  it("道路の地図を開いても、ほかのやることの出典にしない。ハザードの公式サイトは、開いた市区町村のハザードマップの名前（確かめ直し 4 の B）", () => {
    const hazardWhere = "さいたま市のハザードマップ（水防法の浸水想定区域図）";
    // 前は道路の地図を開いたあと、ハザードの記録の出典が「さいたま市 指定道路図（位置指定道路のみ）」になっていた
    expect(sourceFor("公式サイト", { action: "hazard", where: hazardWhere, visits: road, city: "さいたま市" })).toBeUndefined();
    // 前はどの地図を開いても「さいたま市のハザードマップ（水防法の浸水想定区域図）」だった
    expect(sourceFor("公式サイト", { action: "hazard", where: hazardWhere, visits: hazard, city: "さいたま市" })).toBe("さいたま市のハザードマップ（洪水・内水）");
    expect(sourceFor("公式サイト", { action: "hazard", where: hazardWhere, visits: { hazard: { label: "さいたま市のハザードマップ（土砂災害）" } }, city: "さいたま市" })).toBe("さいたま市のハザードマップ（土砂災害）");
    // 地図を開いていないのに公式サイトを選んだときは、どの地図かを決めつけない。窓口・電話はやることの確かめる先のまま
    expect(sourceFor("公式サイト", { action: "hazard", where: hazardWhere, city: "さいたま市" })).toBeUndefined();
    expect(sourceFor("窓口", { action: "hazard", where: hazardWhere, visits: hazard, city: "さいたま市" })).toBe(hazardWhere);
    expect(sourceFor("公式サイト", { action: "toshi", where: "さいたま市 都市計画課", visits: { ...road, ...hazard }, city: "さいたま市" })).toBeUndefined();
    expect(sourceFor("公式サイト", { action: "road", where: "x", visits: hazard, city: "さいたま市" })).toBeUndefined();
  });
});

describe("確かめた方法を変えたときの出典（11）", () => {
  const visits = { road: { label: "指定道路図（位置指定道路のみ）" } };
  const o = { action: "road", where: "さいたま市 南部建設事務所 建築指導課", visits, city: "さいたま市" };
  it("MICHILU が入れた出典（地図の名前）なら、新しい方法の出典に入れ替える（前は窓口に変えても地図の名前が残った）", () => {
    expect(sourceOnMethod("さいたま市 指定道路図（位置指定道路のみ）", "公式サイト", "窓口", o)).toBe("さいたま市 南部建設事務所 建築指導課");
    expect(sourceOnMethod("さいたま市 南部建設事務所 建築指導課", "窓口", "公式サイト", o)).toBe("さいたま市 指定道路図（位置指定道路のみ）");
    expect(sourceOnMethod("さいたま市 指定道路図（位置指定道路のみ）", "公式サイト", "現地", o)).toBeUndefined();
    expect(sourceOnMethod("さいたま市 指定道路図（位置指定道路のみ）", "公式サイト", undefined, o)).toBeUndefined();
    // 空なら新しい方法の初めの値
    expect(sourceOnMethod(undefined, undefined, "窓口", o)).toBe("さいたま市 南部建設事務所 建築指導課");
  });
  it("あなたが書き換えた出典はそのまま", () => {
    expect(sourceOnMethod("建築指導課の〇〇さん", "公式サイト", "窓口", o)).toBe("建築指導課の〇〇さん");
    expect(sourceOnMethod("市の指定道路図（紙）", "窓口", "現地", o)).toBe("市の指定道路図（紙）");
  });
});

describe("確認の記録のシートの答えの札（R4）", () => {
  const kind = RESULT_FIELDS.road.find((f) => f.sub === "kind")!;
  const width = RESULT_FIELDS.road.find((f) => f.sub === "width")!;
  const where = "さいたま市 南部建設事務所 建築指導課";

  it("押すと答えをメモに入れて確認済みにする。地図を開いていなければ方法・出典は空のまま（窓口と書かない）", () => {
    expect(answerPatch(undefined, kind, "42条2項", { action: "road", where, city: "さいたま市" })).toEqual({ done: true, method: undefined, source: undefined, note: "42条2項" });
  });

  it("この物件の地図を開いたあとは「公式サイト」と地図の名前。数字だけの幅員には m を付ける", () => {
    const visits = { road: { label: "指定道路図（位置指定道路のみ）" } };
    expect(answerPatch(undefined, width, "3.6", { action: "road", visits, where, city: "さいたま市" })).toEqual({ done: true, method: "公式サイト", source: "さいたま市 指定道路図（位置指定道路のみ）", note: "3.6m" });
  });

  it("ハザードの答えには、道路の地図を開いたことを使わない。ハザードマップを開いたあとは「公式サイト」と開いた市区町村のハザードマップ", () => {
    const flood = RESULT_FIELDS.hazard.find((f) => f.sub === "flood")!;
    const hazardWhere = "さいたま市のハザードマップ（水防法の浸水想定区域図）";
    const roadMap = { road: { label: "指定道路図（位置指定道路のみ）" } };
    expect(answerPatch(undefined, flood, "区域外", { action: "hazard", visits: roadMap, where: hazardWhere, city: "さいたま市" })).toEqual({ done: true, method: undefined, source: undefined, note: "区域外" });
    const visits = { ...roadMap, hazard: { label: "さいたま市のハザードマップ（洪水・内水）" } };
    expect(answerPatch(undefined, flood, "区域外", { action: "hazard", visits, where: hazardWhere, city: "さいたま市" })).toEqual({ done: true, method: "公式サイト", source: "さいたま市のハザードマップ（洪水・内水）", note: "区域外" });
  });

  it("前に選んだ方法・書いた出典はそのまま。空の答えはその答えだけ消し、答えが残らなければ確認済みも外す", () => {
    const prev = { done: true, method: "窓口" as const, source: "建築指導課 窓口", note: "42条2項" };
    expect(answerPatch(prev, kind, "42条1項5号（位置指定）", { action: "road", visits: { road: { label: "地図" } } })).toEqual({ done: true, method: "窓口", source: "建築指導課 窓口", note: "42条1項5号（位置指定）" });
    // 札をもう一度押して答えを消した：前は「確認済み」が残り「あなたの確認：道路種別 確認済み」と出ていた
    expect(answerPatch(prev, kind, "", { action: "road" })).toEqual({ done: false, method: "窓口", source: "建築指導課 窓口", note: undefined });
    // ほかの道路の答えが残るとき（方角ごとの答え）・ほかのやることの見出しの答えが残るときは確認済みのまま
    expect(answerPatch({ done: true, note: "北側 4m／東側 6m" }, width, "", { action: "road", side: "東側" })).toMatchObject({ done: true, note: "北側 4m" });
    const morido = fieldsOf("law", "kuiki")[0].field;
    expect(answerPatch({ done: true, note: "砂防・急傾斜地などの区域：区域内／盛土規制法の区域：区域外" }, morido, "", { action: "morido" })).toMatchObject({ done: true, note: "砂防・急傾斜地などの区域：区域内" });
  });

  it("盛土・砂防のように 1 つの確認事項に 2 つ以上書く所は、見出しごと。確認事項の欄の一覧", () => {
    expect(fieldsOf("law", "kuiki").map((x) => x.action)).toEqual(["morido", "hourei", "tochi"]);
    expect(fieldsOf("road", "kind").map((x) => x.field.label)).toEqual(["道路種別"]);
    const morido = fieldsOf("law", "kuiki")[0].field;
    expect(answerPatch({ note: "砂防・急傾斜地などの区域：区域内" }, morido, "区域外", { action: "morido" }).note).toBe("砂防・急傾斜地などの区域：区域内／盛土規制法の区域：区域外");
  });

  describe("次にやること「前面道路の種別と幅員を確かめる」の済みの印（tickChange）", () => {
    const at = 1;
    type Items = Record<string, { done: boolean; note?: string; at: number }>;
    const recs = (road: Items) => ({ key: "k", label: "", updatedAt: at, items: { road } });
    const none = { done: new Set<string>(), auto: new Set<string>(), off: new Set<string>() };
    const actions = [{ id: "road" }, { id: "touki" }];
    const kindOnly = recs({ kind: { done: true, note: "42条2項", at } });
    const both = recs({ kind: { done: true, note: "42条2項", at }, width: { done: true, note: "4m", at } });

    it("道路種別と幅員の答えがそろったときに済みにする（そろったのが書く前なら何もしない。やることが無い物件・ほかの項目も何もしない）", () => {
      expect(tickChange(kindOnly, both, "road", "width", none, actions)).toEqual([{ id: "road", on: true }]);
      expect(tickChange(both, both, "road", "width", none, actions)).toEqual([]);
      expect(tickChange(kindOnly, both, "road", "width", none, [{ id: "touki" }])).toEqual([]);
      expect(tickChange(kindOnly, both, "zoning", "width", none, actions)).toEqual([]);
      expect(tickChange(kindOnly, both, "road", "setback", none, actions)).toEqual([]);
      // 済みなら何もしない
      expect(tickChange(kindOnly, both, "road", "width", { ...none, done: new Set(["road"]) }, actions)).toEqual([]);
    });

    it("答えの無い丸だけでは済みにしない（前は幅員の丸を押しただけで済みになった）", () => {
      const circle = recs({ kind: { done: true, note: "42条2項", at }, width: { done: true, at } });
      expect(tickChange(kindOnly, circle, "road", "width", none, actions)).toEqual([]);
      // メモに先に書いてから丸を付けたとき（人が外していなければ）は済みにする
      const memo = recs({ kind: { done: true, note: "42条2項", at }, width: { done: false, note: "3.6m", at } });
      expect(tickChange(memo, both, "road", "width", none, actions)).toEqual([{ id: "road", on: true }]);
    });

    it("人が済みを外したあとは、答えが空から入ったときだけ付け直す（メモを書き足す・丸を付け直すだけでは付けない）", () => {
      const off = { ...none, off: new Set(["road"]) };
      // 前は外したあと、メモを 1 字書くと付け直していた
      expect(tickChange(both, recs({ kind: { done: true, note: "42条2項。", at }, width: { done: true, note: "4m", at } }), "road", "kind", off, actions)).toEqual([]);
      const unticked = recs({ kind: { done: false, note: "42条2項", at }, width: { done: true, note: "4m", at } });
      expect(tickChange(unticked, both, "road", "kind", off, actions)).toEqual([]);
      // 答えを消してから入れ直した（空 → 答え）ときは付け直す
      expect(tickChange(recs({ width: { done: true, note: "4m", at } }), both, "road", "kind", off, actions)).toEqual([{ id: "road", on: true }]);
    });

    it("答えを全部消したら、MICHILU が付けた済みだけを外す（人が付けた済みは外さない。答えが 1 つ残るうちは外さない）", () => {
      const auto = { done: new Set(["road"]), auto: new Set(["road"]), off: new Set<string>() };
      const hand = { done: new Set(["road"]), auto: new Set<string>(), off: new Set<string>() };
      const gone = recs({});
      expect(tickChange(kindOnly, gone, "road", "kind", auto, actions)).toEqual([{ id: "road", on: false }]);
      expect(tickChange(both, kindOnly, "road", "width", auto, actions)).toEqual([]);
      expect(tickChange(kindOnly, gone, "road", "kind", hand, actions)).toEqual([]);
      // 丸を外しても、答え（メモ）が残っていれば外さない
      expect(tickChange(kindOnly, recs({ kind: { done: false, note: "42条2項", at } }), "road", "kind", auto, actions)).toEqual([]);
    });
  });
});

describe("調査メモの 2 枚目の窓口ごとの欄（counterBlocks。D21）", () => {
  const ids = ["road", "road-ledger", "touki", "toshi", "morido", "hazard", "utility", "site", "iseki", "building"];
  const t = (extra: Action[] = []): Triage => ({ issues: [], actions: [...ids.map((id) => act(id, id === "iseki" || id === "building" ? 2 : 1)), ...extra], pending: [], failed: [], headline: "" });
  it("窓口のあるやることだけ、行き先の順に（法務局・ハザードマップ・現地は出さない）", () => {
    expect(counterBlocks(t(), "渋谷区", "東京都").map((b) => b.id)).toEqual(["road", "road-ledger", "toshi", "iseki", "building", "morido", "utility"]);
    // 調整区域のときだけ、その窓口の欄（道路台帳のすぐ後）
    expect(counterBlocks(t([act("chosei")]), "渋谷区", "東京都").map((b) => b.id)).toEqual(["road", "road-ledger", "chosei", "toshi", "iseki", "building", "morido", "utility"]);
  });
  it("問題のあるやることがあっても、道路種別・道路台帳が先で続けて並ぶ（確かめ直し 6 の 6。前は渋谷で都市計画が道路の上、戸田で道路台帳が道路と離れていた）", () => {
    const withIssues = { ...t(), issues: [iss("bouka", "zoning"), iss("iseki-near", "law", "check")] };
    // 都市計画（防火地域）・文化財に問題があっても
    expect(counterBlocks(withIssues, "渋谷区", "東京都").map((b) => b.id)).toEqual(["road", "road-ledger", "toshi", "iseki", "building", "morido", "utility"]);
    // 道路に問題があって、道路台帳に無くても
    const road = { ...t(), issues: [iss("road-2kou", "road"), iss("bouka", "zoning")] };
    expect(counterBlocks(road, "戸田市", "埼玉県").map((b) => b.id).slice(0, 3)).toEqual(["road", "road-ledger", "toshi"]);
  });
  it("書き込む行：道路種別・道路台帳・建物は決まった行、ほかは確かめた結果の欄と同じ言葉と □ の答え", () => {
    const by = Object.fromEntries(counterBlocks(t(), "渋谷区", "東京都").map((b) => [b.id, b]));
    expect(by.road.rows.map((r) => r.label)).toEqual(["道路の種別", "セットバック", "位置指定道路", "現況幅員"]);
    expect(by["road-ledger"].rows.map((r) => r.label)).toEqual(["公道・私道", "認定幅員・境界"]);
    expect(by["road-ledger"].rows[0].lines[0]).toContain("□一部が私道");
    expect(by.toshi.rows.map((r) => r.label)).toEqual(RESULT_FIELDS.toshi.map((f) => f.label));
    // 札の無い欄は書き込む空の行、札が 1 つの欄は（　）も
    expect(by.toshi.rows[0].lines).toEqual([""]);
    expect(by.toshi.rows[2].lines[0]).toBe("□指定なし　（　　　　　　　　）");
    expect(by.iseki.rows[0].lines[0]).toBe("□包蔵地ではない　□包蔵地（届出が要る）　□包蔵地の近く");
    expect(by.utility.rows.map((r) => r.label)).toEqual(["上下水道・ガス", "配水管の口径"]);
    expect(by.road.what).toBe("道路種別");
    expect(by.road.where).toBe("w");
  });
});

describe("記録で済みにする、ほかのやること（D10）", () => {
  const at = 1;
  const recs = (items: Record<string, Record<string, { done: boolean; note?: string; at: number }>>) => ({ key: "k", label: "", updatedAt: at, items });
  const none = { done: new Set<string>(), auto: new Set<string>(), off: new Set<string>() };
  const actions = [{ id: "road" }, { id: "toshi" }, { id: "morido" }, { id: "hourei" }];
  const zoning3 = { youto: { done: true, note: "第一種住居地域", at }, ratio: { done: true, note: "60%・200%", at }, koudo: { done: true, note: "指定なし", at } };
  it("都市計画は 4 つの欄（用途地域・建ぺい率と容積率・高度と防火・地区計画）の答えがそろったら済みにする。1 つ欠けたらしない", () => {
    const three = recs({ zoning: zoning3 });
    // 地区計画は調整区域の回答と同じ確認事項に書くので、見出しの付いた答え（mergeNote の形）
    const four = recs({ zoning: { ...zoning3, chiku: { done: true, note: "地区計画など：なし", at } } });
    expect(actionRecorded("toshi", three)).toBe(false);
    expect(actionRecorded("toshi", four)).toBe(true);
    expect(tickChange(three, four, "zoning", "chiku", none, actions)).toEqual([{ id: "toshi", on: true }]);
    // 道路は道路種別と幅員だけ（セットバック・接道の長さは要らない）
    expect(actionRecorded("road", recs({ road: { kind: { done: true, note: "42条2項", at }, width: { done: true, note: "4m", at } } }))).toBe(true);
    // 書く欄の無いやること（道路台帳など）は記録では済みにならない
    expect(actionRecorded("road-ledger", four)).toBe(false);
  });
  it("盛土・砂防のように同じ確認事項に書く欄は、自分の見出しの答えで見る", () => {
    const empty = recs({});
    const morido = recs({ law: { kuiki: { done: true, note: "盛土規制法の区域：区域外", at } } });
    const both = recs({ law: { kuiki: { done: true, note: "盛土規制法の区域：区域外／砂防・急傾斜地などの区域：区域内", at } } });
    expect(tickChange(empty, morido, "law", "kuiki", none, actions)).toEqual([{ id: "morido", on: true }]);
    expect(actionRecorded("hourei", morido)).toBe(false);
    // 盛土は済み（MICHILU が付けた）なので、砂防の答えを足したら砂防を済みにする
    expect(tickChange(morido, both, "law", "kuiki", { ...none, done: new Set(["morido"]), auto: new Set(["morido"]) }, actions)).toEqual([{ id: "hourei", on: true }]);
    // やることが無い物件（砂防の区域が無い）では何もしない
    expect(tickChange(morido, both, "law", "kuiki", { ...none, done: new Set(["morido"]) }, [{ id: "morido" }])).toEqual([]);
    // 盛土の答えを消したら、MICHILU が付けた盛土の済みだけ外す
    expect(tickChange(both, recs({ law: { kuiki: { done: true, note: "砂防・急傾斜地などの区域：区域内", at } } }), "law", "kuiki", { done: new Set(["morido", "hourei"]), auto: new Set(["morido", "hourei"]), off: new Set<string>() }, actions)).toEqual([{ id: "morido", on: false }]);
    // 盛土と砂防の両方に答えがあって両方済み（MICHILU が付けた）のとき、記録ごと消したら両方の済みを外す（確かめ直し 6 の 3。前は盛土だけ外れた）
    const autoBoth = { done: new Set(["morido", "hourei"]), auto: new Set(["morido", "hourei"]), off: new Set<string>() };
    expect(tickChange(both, empty, "law", "kuiki", autoBoth, actions)).toEqual([
      { id: "morido", on: false },
      { id: "hourei", on: false },
    ]);
    // 人が付けた済み（砂防）は外さない
    expect(tickChange(both, empty, "law", "kuiki", { ...autoBoth, auto: new Set(["morido"]) }, actions)).toEqual([{ id: "morido", on: false }]);
  });
});

describe("確かめた結果の欄", () => {
  const road = RESULT_FIELDS.road;
  const width = road.find((f) => f.sub === "width")!;
  const morido = RESULT_FIELDS.morido[0];
  const hourei = RESULT_FIELDS.hourei[0];

  it("ほかのやることと分けない欄は、メモがそのまま値", () => {
    expect(fieldValue("42条2項", road[0])).toBe("42条2項");
    expect(mergeNote("42条2項", road[0], " 42条1項1号 ")).toBe("42条1項1号");
    expect(mergeNote("42条2項", road[0], "")).toBeUndefined();
  });

  it("盛土・砂防のように同じ確認事項に書く欄は、見出しの所だけ入れ替える（ほかの所・自由に書いたメモは残す）", () => {
    let note = mergeNote(undefined, morido, "区域外");
    expect(note).toBe("盛土規制法の区域：区域外");
    note = mergeNote(note, hourei, "区域内");
    expect(note).toBe("盛土規制法の区域：区域外／砂防・急傾斜地などの区域：区域内");
    expect(fieldValue(note, morido)).toBe("区域外");
    expect(fieldValue(note, hourei)).toBe("区域内");
    note = mergeNote(note, morido, "特定盛土等規制区域");
    expect(fieldValue(note, morido)).toBe("特定盛土等規制区域");
    expect(fieldValue(note, hourei)).toBe("区域内");
    expect(mergeNote("窓口で聞いた", morido, "区域外")).toBe("窓口で聞いた／盛土規制法の区域：区域外");
    expect(fieldValue("窓口で聞いた", morido)).toBe("");
    expect(mergeNote("盛土規制法の区域：区域外", morido, "")).toBeUndefined();
  });

  it("数字だけ書いたら単位を足す。札は頭を付けて見せる", () => {
    expect(withUnit(width, "4.5")).toBe("4.5m");
    expect(withUnit(width, "４．５")).toBe("4.5m");
    expect(withUnit(width, "4m未満")).toBe("4m未満");
    expect(resultChip(width, "4.5m")).toBe("幅員 4.5m");
    expect(resultChip(road[0], "42条2項")).toBe("42条2項");
  });

  it("書いた結果の札は、確認済みの記録だけ", () => {
    const records: PropertyRecords = {
      key: "k",
      label: "",
      updatedAt: 1,
      items: { road: { kind: { done: true, note: "42条2項", at: 1 }, width: { done: false, note: "3.6m", at: 1 }, setback: { done: true, note: "要", at: 1 } } },
    };
    expect(resultChips("road", records)).toEqual(["42条2項", "セットバック 要"]);
    expect(resultChips("site", records)).toEqual([]);
  });

  it("データで読んだ値は、用途地域・建ぺい率と容積率・防火と高度地区・いちばん近い道路の種別と幅員", () => {
    const zoning = { youto: [{ name: "第一種住居地域", code: 5, bcr: 60, far: 200 }], youtoNear: [], tokei: true, jyuntoshi: false, bouka: "準防火地域", koudoti: true, others: [] };
    const roads = [
      { label: "法第42条第1項第1号道路", short: "1項1号", distance: 12, direction: "北" },
      { label: "法第42条第2項道路", short: "2項道路", distance: 3, direction: "南", width: "2.7〜4.0m" },
    ];
    expect(dataHints(zoning, roads)).toEqual({ "zoning.youto": "第一種住居地域", "zoning.ratio": "60%・200%", "zoning.koudo": "準防火地域・高度地区", "road.kind": "42条2項", "road.width": "2.7〜4.0m" });
    expect(dataHints(undefined, [])).toEqual({});
  });
});

describe("道路が 2 本以上のときの方角ごとの答え（R6）", () => {
  it("接する道路の方角：地理院の地図の道路と地番の地図の道路の筆（水路は入れない）。重ならず北から時計回り", () => {
    expect(roadSides([{ direction: "東" }, { direction: "北" }], [{ kind: "road", side: { dir: "東" } }, { kind: "water", side: { dir: "南" } }, { kind: "road", side: { dir: "西" } }])).toEqual(["北側", "東側", "西側"]);
    expect(roadSides(null)).toEqual([]);
  });

  it("方角の所だけ入れ替え・足し・消す", () => {
    expect(sideNote(undefined, "北側", "42条1項1号")).toBe("北側 42条1項1号");
    expect(sideNote("北側 42条1項1号", "東側", "42条2項")).toBe("北側 42条1項1号／東側 42条2項");
    expect(sideNote("北側 42条1項1号／東側 42条2項", "北側", "42条1項5号（位置指定）")).toBe("東側 42条2項／北側 42条1項5号（位置指定）");
    expect(sideNote("北側 42条1項1号／東側 42条2項", "東側", "")).toBe("北側 42条1項1号");
    expect(sideNote("北側 42条1項1号", "北側", "")).toBeUndefined();
  });

  it("1本だけの答えと方角ごとの答えは混ぜない。書くと消える答えは sideConflict で先に分かる（画面で聞いてから書く）", () => {
    // 前は「42条2項／北側 42条1項1号」と混ざっていた
    expect(sideConflict("42条2項", "北側")).toEqual(["42条2項"]);
    expect(sideNote("42条2項", "北側", "42条1項1号")).toBe("北側 42条1項1号");
    // 前は「1本だけ」で札を押すと、方角ごとの答えが黙って消えていた（今は消える答えを見せて聞く）
    expect(sideConflict("北側 42条1項1号／東側 42条2項", null)).toEqual(["北側 42条1項1号", "東側 42条2項"]);
    expect(sideNote("北側 42条1項1号／東側 42条2項", null, "43条2項")).toBe("43条2項");
    // 消えるものが無ければ聞かない
    expect(sideConflict("北側 42条1項1号", "東側")).toEqual([]);
    expect(sideConflict("42条2項", null)).toEqual([]);
    expect(sideConflict(undefined, "北側")).toEqual([]);
    // 答えを消すだけのときは、その答えだけ（もう一方の書き方の答えは消さない）
    expect(sideNote("42条2項／北側 42条1項1号", null, "")).toBe("北側 42条1項1号");
    expect(sideNote("42条2項／北側 42条1項1号", "北側", "")).toBe("42条2項");
    // 1本だけの答えは 1 つ（前と同じ）
    expect(sideNote("42条2項", null, "42条1項1号")).toBe("42条1項1号");
  });

  it("記録のシートを開いたときの方角：方角ごとの答えのある最初の方角（道路種別・幅員のどちらでも）。無ければ 1本だけ", () => {
    expect(firstSide(["東側 42条2項／北側 42条1項1号", undefined], ["北側", "東側"])).toBe("北側");
    expect(firstSide([undefined, "東側 4m"], ["北側", "東側"])).toBe("東側");
    expect(firstSide(["42条2項", "4m"], ["北側", "東側"])).toBeNull();
    expect(firstSide(["北側 42条2項"], [])).toBeNull();
  });

  it("方角の答えを読む。方角を選んでいないとき（1本だけ）は方角の付いていない答え", () => {
    const n = "42条2項／北側 42条1項1号";
    expect(sideValue(n, "北側")).toBe("42条1項1号");
    expect(sideValue(n, "東側")).toBe("");
    expect(sideValue(n, null)).toBe("42条2項");
    expect(sideValue("42条2項", null)).toBe("42条2項");
    expect(sideValue("北側 4m", null)).toBe("");
  });

  it("方角を選んで札を押すと「北側 3.6m」のように書く（単位も）", () => {
    const width = RESULT_FIELDS.road.find((f) => f.sub === "width")!;
    expect(answerPatch({ note: "北側 6m" }, width, "3.6", { action: "road", side: "東側" }).note).toBe("北側 6m／東側 3.6m");
  });
});

describe("次にやることのシートの「確かめた結果」と方角ごとの答え（確かめ直し 4 の A）", () => {
  const kind = RESULT_FIELDS.road.find((f) => f.sub === "kind")!;
  const width = RESULT_FIELDS.road.find((f) => f.sub === "width")!;
  const setback = RESULT_FIELDS.road.find((f) => f.sub === "setback")!;
  const sided = "北側 42条1項1号／東側 42条2項";

  it("道路種別・幅員の欄は 1本だけの答え。方角ごとの答えは欄に入れず、別に見せる", () => {
    expect(rowValue(sided, kind)).toBe("");
    expect(rowSides(sided, kind)).toEqual(["北側 42条1項1号", "東側 42条2項"]);
    expect(rowValue("東側 4m", width)).toBe("");
    expect(rowSides("東側 4m", width)).toEqual(["東側 4m"]);
    expect(rowValue("42条2項", kind)).toBe("42条2項");
    expect(rowSides("42条2項", kind)).toEqual([]);
    // ほかの欄は今までどおり（方角を見ない）
    expect(rowValue("北側 要", setback)).toBe("北側 要");
    expect(rowSides("北側 要", setback)).toEqual([]);
  });

  it("書くと方角ごとの答えが消えるときは、消える答えが分かる（書く前に聞く）。値が今のままならメモもそのまま", () => {
    expect(rowConflict(sided, kind, "42条2項")).toEqual(["北側 42条1項1号", "東側 42条2項"]);
    expect(rowNote(sided, kind, "42条2項")).toBe("42条2項");
    // 欄が空のまま（方角ごとの答えだけ）なら何も消えない
    expect(rowConflict(sided, kind, "")).toEqual([]);
    expect(rowNote(sided, kind, "")).toBe(sided);
    expect(rowNote("東側 4m", width, "")).toBe("東側 4m");
    // 前に混ざって残っていた 1本だけの答えと同じ値なら、書き直さない（方角ごとの答えは残る）
    expect(rowConflict("42条2項／北側 4m", kind, "42条2項")).toEqual([]);
    expect(rowNote("42条2項／北側 4m", kind, "42条2項")).toBe("42条2項／北側 4m");
    // 方角ごとの答えが無ければ聞かない。1本だけの答えを消すと、その答えだけ消える
    expect(rowConflict("42条2項", kind, "43条2項")).toEqual([]);
    expect(rowNote("42条2項", kind, "43条2項")).toBe("43条2項");
    expect(rowNote("42条2項／北側 4m", kind, "")).toBe("北側 4m");
    expect(rowNote(undefined, kind, "42条2項")).toBe("42条2項");
  });

  it("聞く文は記録のシートと同じ言い方で、欄の名前を付ける", () => {
    expect(rowConflictText([{ f: kind, value: "42条2項", drop: ["北側 42条1項1号", "東側 42条2項"] }])).toBe(
      "道路種別の方角ごとの答え（北側 42条1項1号／東側 42条2項）を消して、1本だけの答え「42条2項」にしますか？",
    );
    expect(rowConflictText([{ f: kind, value: "42条2項", drop: ["北側 42条1項1号"] }, { f: width, value: "4m", drop: ["東側 4m"] }])).toBe(
      "道路種別・幅員の方角ごとの答え（北側 42条1項1号／東側 4m）を消して、1本だけの答え「42条2項」「4m」にしますか？",
    );
  });
});
