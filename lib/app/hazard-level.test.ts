import { describe, expect, it } from "vitest";
import { HAZARDS, type HazardReport, type KindReport } from "../roadmap/hazard";
import { cardText, hazardCards, hazardTotal } from "./hazard-level";

const layer = (k: keyof typeof HAZARDS, i = 0) => HAZARDS[k].layers[i];
const at = (k: keyof typeof HAZARDS, label: string): KindReport => {
  const l = layer(k);
  return { status: "ok", hits: [{ layer: l, at: l.classes.find((c) => c.label === label)! }] };
};
const out = (k: keyof typeof HAZARDS): KindReport => ({ status: "ok", hits: HAZARDS[k].layers.map((l) => ({ layer: l })) });
/** 地点は区域の外で、distance m 先に label の区域 */
const near = (k: keyof typeof HAZARDS, label: string, distance: number): KindReport => {
  const l = layer(k);
  return { status: "ok", hits: [{ layer: l, near: { cls: l.classes.find((c) => c.label === label)!, distance } }] };
};
/** 内水：この辺りに国のデータが無い */
const noNaisui: KindReport = { status: "ok", hits: [{ layer: layer("naisui") }], noData: true };
const allOut: HazardReport = { flood: out("flood"), naisui: out("naisui"), takashio: out("takashio"), tsunami: out("tsunami"), dosha: out("dosha") };
const fail: KindReport = { status: "error" };

describe("ハザードのカードと国のデータのまとめ", () => {
  it("区域外は緑の「区域外」、内水のデータが無ければ「データなし」。まとめは「区域外（一部データなし）」で、内水を名指しする", () => {
    const r: HazardReport = { ...allOut, naisui: noNaisui };
    const cards = hazardCards(r);
    expect(cards.map((c) => c.chip)).toEqual(["区域外", "データなし", "区域外", "区域外", "区域外"]);
    expect(cards.map((c) => c.state)).toEqual(["out", "none", "out", "out", "out"]);
    const t = hazardTotal(r)!;
    expect(t).toMatchObject({ level: "区域外（一部データなし）", tone: "out", headline: "区域外・内水はデータなし" });
    expect(t.comment).toBe("国のデータでは、洪水・高潮・津波・土砂災害の想定区域の外です。内水は国のデータが無いため、市区町村のハザードマップで確認してください。");
  });

  it("5つとも読めて区域の外なら「区域外」", () => {
    expect(hazardTotal(allOut)).toMatchObject({ level: "区域外", headline: "区域外", tone: "out", needle: 0.15 });
  });

  it("区域の中：印は区分そのもの（0.5〜3m・3〜5m）、色は深さで今までどおり。まとめは「区域内」で、種類と区分を書く", () => {
    const r: HazardReport = { flood: at("flood", "0.5〜3m"), naisui: at("naisui", "0.1〜0.5m"), takashio: out("takashio"), tsunami: out("tsunami"), dosha: out("dosha") };
    const cards = hazardCards(r);
    expect(cards[0]).toMatchObject({ chip: "0.5〜3m", tone: "mid", state: "in" });
    expect(cards[0].lines[0]).toBe("想定最大規模で0.5〜3mの浸水が想定されています。");
    expect(cards[1]).toMatchObject({ chip: "0.1〜0.5m", tone: "caution", state: "in" });
    expect(hazardCards({ ...r, flood: at("flood", "3〜5m") })[0]).toMatchObject({ chip: "3〜5m", tone: "high" });
    expect(hazardCards({ ...r, flood: at("flood", "0.5m未満") })[0]).toMatchObject({ chip: "0.5m未満", tone: "caution" });
    const t = hazardTotal(r)!;
    expect(t).toMatchObject({ level: "区域内", tone: "mid", headline: "洪水0.5〜3m・内水0.1〜0.5m" });
    expect(t.comment).toBe("国のデータでは、洪水の想定区域（0.5〜3m）・内水の想定区域（0.1〜0.5m）の中です。市区町村のハザードマップで確かめてください。");
    // 選んだ種類の大きな字は区分
    expect(cardText(cards[0], HAZARDS.flood.layers[0].classes.find((c) => c.label === "0.5〜3m"))).toBe("0.5〜3m");
  });

  it("洪水・高潮の区域の中で内水のデータが無い（久留米市のような所）：内水は国のデータがないと書く。見出しは 2 つまでで、残りは「ほか」", () => {
    const r: HazardReport = { flood: at("flood", "0.5〜3m"), naisui: noNaisui, takashio: at("takashio", "0.3m未満"), tsunami: out("tsunami"), dosha: out("dosha") };
    const t = hazardTotal(r)!;
    expect(t).toMatchObject({ level: "区域内", headline: "洪水0.5〜3m・高潮0.3m未満" });
    expect(t.comment).toBe("国のデータでは、洪水の想定区域（0.5〜3m）・高潮の想定区域（0.3m未満）の中です。内水は国のデータがありません。市区町村のハザードマップで確かめてください。");
    expect(hazardTotal({ ...r, tsunami: at("tsunami", "0.3m未満") })!.headline).toBe("洪水0.5〜3m・高潮0.3m未満 ほか");
  });

  it("土砂災害：特別警戒区域は赤、警戒区域は黄。指定予定の区域は「(予定)」を残す。家屋倒壊等氾濫想定区域にかかると赤", () => {
    expect(hazardCards({ dosha: at("dosha", "特別警戒区域") })[4]).toMatchObject({ chip: "特別警戒", tone: "high", state: "in" });
    expect(hazardCards({ dosha: at("dosha", "警戒区域") })[4]).toMatchObject({ chip: "警戒区域", tone: "mid" });
    expect(hazardCards({ dosha: at("dosha", "特別警戒区域（指定予定）") })[4]).toMatchObject({ chip: "特別警戒(予定)", tone: "high" });
    expect(hazardCards({ dosha: at("dosha", "警戒区域（指定予定）") })[4]).toMatchObject({ chip: "警戒(予定)", tone: "mid" });
    // 選んだときの大きな字は区域の名前
    expect(cardText(hazardCards({ dosha: at("dosha", "警戒区域（指定予定）") })[4], HAZARDS.dosha.layers[0].classes.find((c) => c.label === "警戒区域（指定予定）"))).toBe("警戒区域（指定予定）");
    const r: HazardReport = { flood: at("flood", "0.5m未満"), naisui: out("naisui"), takashio: out("takashio"), tsunami: out("tsunami"), dosha: out("dosha"), kaoku: at("kaoku", "氾濫流") };
    const t = hazardTotal(r)!;
    expect(t).toMatchObject({ level: "区域内", tone: "high", headline: "洪水0.5m未満・家屋倒壊" });
    expect(t.comment).toContain("洪水の想定区域（0.5m未満）・家屋倒壊等氾濫想定区域の中です");
    expect(hazardTotal({ ...allOut, dosha: at("dosha", "警戒区域") })!.comment).toContain("土砂災害の警戒区域の中です");
  });

  it("区域の外で近くに区域があるだけ（地番 神南1丁目34-1 のような所）：「区域の近く」と距離。区域に入っているとは言わない", () => {
    const r: HazardReport = { ...allOut, flood: near("flood", "0.5m未満", 9.2), naisui: noNaisui };
    const cards = hazardCards(r);
    expect(cards[0]).toMatchObject({ chip: "約9m先", tone: "caution", state: "near", lines: ["想定区域の外ですが、約9m先に0.5m未満の区域があります。"] });
    expect(cardText(cards[0])).toBe("区域が約9m先");
    const t = hazardTotal(r)!;
    expect(t).toMatchObject({ level: "区域の近く", tone: "caution", needle: 0.42, headline: "洪水の区域が約9m先" });
    expect(t.comment).toBe("洪水の想定区域が約9m先にあります（地点は区域の外）。内水は国のデータがありません。市区町村のハザードマップで確かめてください。");
    // 土砂災害は区域の種類で
    const d = hazardTotal({ ...allOut, dosha: near("dosha", "警戒区域", 6.4) })!;
    expect(d.comment).toBe("土砂災害の警戒区域が約6m先にあります（地点は区域の外）。市区町村のハザードマップで確かめてください。");
    expect(hazardCards({ ...allOut, dosha: near("dosha", "警戒区域", 6.4) })[4]).toMatchObject({ chip: "約6m先", state: "near" });
  });

  it("区域の中の種類と、近くに区域がある別の種類：両方書く", () => {
    const t = hazardTotal({ ...allOut, flood: at("flood", "0.5〜3m"), dosha: near("dosha", "警戒区域", 6.4) })!;
    expect(t.level).toBe("区域内");
    expect(t.comment).toBe("国のデータでは、洪水の想定区域（0.5〜3m）の中です。土砂災害の警戒区域が約6m先にあります。市区町村のハザードマップで確かめてください。");
  });

  it("読み込み中の種類があれば、まとめは出さない", () => {
    expect(hazardTotal({ flood: near("flood", "0.5〜3m", 6.2) })).toBeNull();
    expect(hazardCards({}).map((c) => c.state)).toEqual(["wait", "wait", "wait", "wait", "wait"]);
  });
});

describe("読み込めなかった種類があるとき（「区域外」「国のデータが無い」と言わない）", () => {
  it("どの種類も区域にかからず近くにも無ければ、まとめは「出せず」で、針を出さない（「確認」は人がすること）", () => {
    const r: HazardReport = { ...allOut, flood: fail };
    const cards = hazardCards(r);
    expect(cards[0]).toMatchObject({ chip: "読み込めず", state: "failed" });
    const t = hazardTotal(r)!;
    expect(t).toMatchObject({ level: "出せず", tone: "none", headline: "出せず（洪水は読み込めず）" });
    expect(t.needle).toBeUndefined();
    expect(t.comment).toContain("洪水は国のデータを読み込めませんでした");
    expect(t.comment).not.toContain("国のデータが無いため");
    // 内水のデータが無いときも、区域外とは言わない
    const n = hazardTotal({ ...r, naisui: noNaisui })!;
    expect(n.level).toBe("出せず");
    expect(`${n.headline}${n.comment}`).not.toContain("区域外");
  });
  it("区域にかかる種類があれば「区域内」に、読み込めなかった種類を書き添える", () => {
    const t = hazardTotal({ ...allOut, flood: fail, dosha: at("dosha", "警戒区域") })!;
    expect(t.level).toBe("区域内");
    expect(t.comment).toContain("土砂災害の警戒区域の中です");
    expect(t.comment).toContain("洪水は国のデータを読み込めませんでした");
  });
  it("近くに区域があるだけでも、読み込めなかった種類を書き添える", () => {
    const t = hazardTotal({ ...allOut, tsunami: fail, flood: near("flood", "0.5m未満", 9) })!;
    expect(t).toMatchObject({ level: "区域の近く", needle: 0.42 });
    expect(t.comment).toContain("津波は国のデータを読み込めませんでした");
  });
  it("洪水の区域で読む家屋倒壊等・浸水継続時間を読み込めなかったときも書き添える（カードは無い）", () => {
    const t = hazardTotal({ ...allOut, flood: at("flood", "3〜5m"), kaoku: fail, keizoku: fail })!;
    expect(t).toMatchObject({ level: "区域内", tone: "high" });
    expect(t.comment).toContain("家屋倒壊等・浸水継続時間は国のデータを読み込めませんでした");
  });
});

describe("安全かどうかの評価の言い方をしない（COPY-01・D5）", () => {
  const reports: HazardReport[] = [
    allOut,
    { ...allOut, naisui: noNaisui },
    { ...allOut, flood: at("flood", "0.5m未満") },
    { ...allOut, flood: at("flood", "0.5〜3m"), naisui: noNaisui },
    { ...allOut, flood: at("flood", "3〜5m"), kaoku: at("kaoku", "氾濫流") },
    { ...allOut, dosha: at("dosha", "特別警戒区域") },
    { ...allOut, dosha: near("dosha", "警戒区域", 5) },
    { ...allOut, flood: near("flood", "0.5〜3m", 9) },
    { ...allOut, flood: fail },
    { ...allOut, flood: fail, naisui: noNaisui, dosha: at("dosha", "警戒区域") },
  ];
  it("まとめの字・見出し・一言・カードの印に「低い・高い・注意・リスクがある」を使わない", () => {
    for (const r of reports) {
      const t = hazardTotal(r)!;
      const words = [t.level, t.headline, t.comment, ...hazardCards(r).flatMap((c) => [c.chip, cardText(c), ...c.lines])];
      for (const w of words) expect(w).not.toMatch(/低い|高い|注意|リスクがある/);
    }
  });
});
