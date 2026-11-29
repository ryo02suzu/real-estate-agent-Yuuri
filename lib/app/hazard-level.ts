// ハザードの画面の「区分」と「国のデータのまとめ」。国の重ねるハザードマップから読んだ区分（lib/roadmap/hazard.ts）を、
// カードの印（区域外・区域の中の区分「0.5〜3m」・近くの区域までの距離「約9m先」）と一言にする。まとめは、区域にかかる種類・近くに
// 区域がある種類・読めなかった種類・データの無い種類を MICHILU がまとめた事実で、安全かどうかの評価ではない（「低い」「高い」の
// ような言い方をしない。色と針は区分の深さの目安。根拠の画面で読んだ値をすべて出す）
import { HAZARDS, hazardNames, hitChipTexts, nearZones, type HazardClass, type HazardKind, type HazardReport, type KindReport, type LayerHit } from "../roadmap/hazard";
import { FAILED_CHIP, failCause, WAIT_CHIP } from "./load-words";

/** 印の種類。tone は色（区域外=緑、浅い区分・近くに区域=淡い黄、0.5m以上・警戒区域=黄、3m以上・特別警戒区域=赤、データなし・読み込み中=灰、地図で確認=青） */
export type Tone = "out" | "caution" | "mid" | "high" | "none" | "map" | "near";

export type HazardCardInfo = {
  kind: HazardKind;
  /** 「洪水」 */
  title: string;
  /** 印の文字（「区域外」「0.5〜3m」「約9m先」「データなし」） */
  chip: string;
  tone: Tone;
  /** 地点の状態：in 区域の中、near 区域の外で近くに区域、out 区域の外、none 国のデータなし、failed 読み込めず、wait 読み込み中 */
  state: "in" | "near" | "out" | "none" | "failed" | "wait";
  /** カードの説明（2〜3行） */
  lines: string[];
};

const meters = (d: number) => `約${Math.max(1, Math.round(d))}m`;

/**
 * 読めなかった種類のカードの説明：わけ（失敗の種類。言えるときだけ）と、確かめ方。前は「通信のよい所で開き直してください」
 * （サーバーの混雑でも利用者の電波のせいにし、開き直しても読み直さなかった）
 */
function failLines(r: Extract<KindReport, { status: "error" }>): string[] {
  const cause = failCause(r.error);
  return [...(cause ? [`${cause}。`] : []), "読み直すか、市区町村のハザードマップで確かめてください。"];
}

/** 浸水深（ランク）→ 印の色。0.5m 未満は淡い黄、0.5〜3m は黄、3m 以上は赤（印の字は区分そのもの） */
function depthTone(rank: number): Tone {
  if (rank >= 5) return "high";
  if (rank >= 3) return "mid";
  return "caution";
}

const worstAt = (hits: LayerHit[]) => hits.filter((h) => h.at).sort((a, b) => b.at!.rank - a.at!.rank)[0];

/** 地点の区分（その種類でいちばん危ない区分。区域外・読めていなければ undefined）。街の模型の水の高さと目盛りに使う */
export function classAt(report: HazardReport, kind: HazardKind): HazardClass | undefined {
  const r = report[kind];
  return r?.status === "ok" ? worstAt(r.hits)?.at : undefined;
}
const nearestNear = (hits: LayerHit[]) => hits.filter((h) => h.near).sort((a, b) => a.near!.distance - b.near!.distance)[0];

/** 浸水の種類（洪水・内水・高潮・津波）のカード */
function depthCard(kind: "flood" | "naisui" | "takashio" | "tsunami", r: KindReport | undefined): HazardCardInfo {
  const title = HAZARDS[kind].short;
  if (!r) return { kind, title, chip: WAIT_CHIP, tone: "none", state: "wait", lines: ["読み込んでいます"] };
  if (r.status === "error") return { kind, title, chip: FAILED_CHIP, tone: "none", state: "failed", lines: failLines(r) };
  const hit = worstAt(r.hits);
  const near = nearestNear(r.hits);
  const scale = kind === "naisui" ? "" : "想定最大規模で";
  if (hit?.at) return { kind, title, chip: hit.at.short, tone: depthTone(hit.at.rank), state: "in", lines: [`${scale}${hit.at.label}の浸水が想定されています。`] };
  if (kind === "naisui" && r.noData) return { kind, title, chip: "データなし", tone: "none", state: "none", lines: ["国のデータがありません。市区町村の内水ハザードマップで確認してください。"] };
  if (near?.near) return { kind, title, chip: `${meters(near.near.distance)}先`, tone: "caution", state: "near", lines: [`想定区域の外ですが、${meters(near.near.distance)}先に${near.near.cls.label}の区域があります。`] };
  return { kind, title, chip: "区域外", tone: "out", state: "out", lines: [`国のデータでは${title}の想定区域の外です。`] };
}

/** 土砂災害のカード（特別警戒区域は赤、警戒区域は黄。指定予定の区域は「(予定)」を付けて、指定済みの区域と見分ける） */
function doshaCard(r: KindReport | undefined): HazardCardInfo {
  const title = "土砂災害";
  if (!r) return { kind: "dosha", title, chip: WAIT_CHIP, tone: "none", state: "wait", lines: ["読み込んでいます"] };
  if (r.status === "error") return { kind: "dosha", title, chip: FAILED_CHIP, tone: "none", state: "failed", lines: failLines(r) };
  const hit = worstAt(r.hits);
  if (hit?.at) {
    const special = hit.at.rank >= 3;
    return {
      kind: "dosha",
      title,
      chip: hit.at.sub ? hit.at.short : special ? "特別警戒" : "警戒区域",
      tone: special ? "high" : "mid",
      state: "in",
      lines: [`${hit.layer.name}の${hit.at.label}に入っています。`],
    };
  }
  const near = nearestNear(r.hits);
  if (near?.near) return { kind: "dosha", title, chip: `${meters(near.near.distance)}先`, tone: "caution", state: "near", lines: [`区域の外ですが、${meters(near.near.distance)}先に${near.layer.name}の${near.near.cls.label}があります。`] };
  // 指定は都県が進めていて、国のデータに入るまで間があることがあるので、「指定されていない」とは言い切らない
  return { kind: "dosha", title, chip: "区域外", tone: "out", state: "out", lines: ["国のデータでは、土砂災害警戒区域・特別警戒区域の外です。"] };
}

/** 洪水・内水・高潮・津波・土砂災害のカード（画面の並び順） */
export function hazardCards(report: HazardReport): HazardCardInfo[] {
  return [
    depthCard("flood", report.flood),
    depthCard("naisui", report.naisui),
    depthCard("takashio", report.takashio),
    depthCard("tsunami", report.tsunami),
    doshaCard(report.dosha),
  ];
}

/** 選んだ種類の大きな字（区分・「想定区域の外」・「区域が約9m先」。スマホの読み取りの板と街の模型の札） */
export function cardText(c: HazardCardInfo | undefined, at?: HazardClass): string {
  if (at) return at.label;
  if (!c) return WAIT_CHIP;
  if (c.state === "out") return "想定区域の外";
  if (c.state === "near") return `区域が${c.chip}`;
  return c.chip;
}

export type HazardTotal = {
  /** まとめの字（「区域内」「区域の近く」「区域外」「区域外（一部データなし）」「出せず」）。安全かどうかの評価の言い方はしない */
  level: string;
  tone: Tone;
  /** メーターの針（0=左端、1=右端。区分の深さの目安）。読み込めない種類があってまとめを出せないときは無し（針を出さない） */
  needle: number | undefined;
  /**
   * 1行の事実（PC のハザードの節の見出し・比較の表）：「洪水0.5〜3m・高潮0.3m未満」「洪水3〜5m（土砂災害は読み込めず）」
   * 「洪水0.5〜3m ほか・内水はデータなし」「洪水 約9m先・内水はデータなし」「洪水 約9m先（土砂災害は読み込めず）・内水はデータなし」
   * 「区域外・内水はデータなし」「出せず（洪水は読み込めず）・内水はデータなし」
   */
  headline: string;
  /** 一言（区域にかかる種類・読めなかった種類・データの無い種類・近くの区域と、確かめる先） */
  comment: string;
  /** 一言から最後の確かめる先の文を除いたもの（スマホのまとめの行。すぐ下に市区町村のハザードマップの案内がある） */
  brief: string;
};

/** 先頭の n 個を「・」でつなぎ、残りがあれば「 ほか」 */
const firstOf = (list: string[], n: number) => `${list.slice(0, n).join("・")}${list.length > n ? " ほか" : ""}`;

/**
 * 見出し（1行）に添える、分からない種類（「（土砂災害は読み込めず）」「・内水はデータなし」。2 種類以上読めなければ「（3種は読み込めず）」）。
 * 区域の中・近くの種類があるときも、読めなかった種類とデータの無い種類を見出しから落とさない（前は「洪水3〜5m」だけで、
 * 読めなかった土砂災害も、内水のデータが無いことも、PC の見出しと比較の表に出なかった）。読めなかった種類を先に書く（幅の狭い所で
 * 終わりが切れても、読めなかったことは見える。前は「洪水 約9m先・内水はデータなし（土砂災害は読み込めず）」が 1024px の幅で切れて、
 * 読めなかったことが隠れた）
 */
function unknownTail(none: string[], failed: string[]): string {
  return `${failed.length ? `（${failed.length === 1 ? failed[0] : `${failed.length}種`}は読み込めず）` : ""}${none.length ? `・${none.join("・")}はデータなし` : ""}`;
}

/** 一言の中の区域の呼び方（「洪水の想定区域（0.5〜3m）」「土砂災害の特別警戒区域」「家屋倒壊等氾濫想定区域」） */
function zoneName(kind: HazardKind, cls: HazardClass, withClass: boolean): string {
  if (kind === "kaoku") return "家屋倒壊等氾濫想定区域";
  if (kind === "dosha") return `土砂災害の${cls.label}`;
  return `${HAZARDS[kind].short}の想定区域${withClass ? `（${cls.label}）` : ""}`;
}

/**
 * 国のデータのまとめ（MICHILU の目安）。地点が区域の中の種類があれば「区域内」、無くて近くに区域があれば「区域の近く」、
 * どちらも無ければ「区域外」（内水の国のデータが無ければ「区域外（一部データなし）」）。読み込めなかった種類があって、
 * ほかの種類が区域にかからず近くにも無ければ「出せず」（「区域外」と言わない）。色と針は、区域にかかる種類のうちいちばん深い・
 * 強い区分（家屋倒壊等氾濫想定区域は赤）。
 * 一言は、区域の事実・読めなかった種類・データの無い種類・ほかの種類の近くの区域・確かめる先の順（分からない種類を先に言う。前は
 * 近くの区域と確かめる先のあとで、スマホの 2 行で切れて「…内水は国のデータがあ…」と逆に読めた）
 */
export function hazardTotal(report: HazardReport): HazardTotal | null {
  const cards = hazardCards(report);
  if (cards.some((c) => c.state === "wait")) return null;
  // 読み込めなかった種類があるときは、その種類を「区域の外」「国のデータが無い」とは言わない。どの種類も区域にかからず、近くにも
  // 無ければ、まとめは出せない（「区域外」と言わない）
  // 家屋倒壊等・浸水継続時間（洪水の区域で読む。カードは無い）を読めなかったときも、読めなかったと書く
  const failed = [...cards.filter((c) => c.state === "failed").map((c) => c.title), ...(["kaoku", "keizoku"] as const).filter((k) => report[k]?.status === "error").map((k) => HAZARDS[k].name)];
  const order: Tone[] = ["out", "caution", "mid", "high"];
  let worst: Tone = "out";
  for (const c of cards) if (order.indexOf(c.tone) > order.indexOf(worst)) worst = c.tone;
  const kaoku = report.kaoku?.status === "ok" && report.kaoku.hits.some((h) => h.at);
  if (kaoku) worst = "high";
  const needle = { out: 0.15, caution: 0.42, mid: 0.66, high: 0.88 }[worst as "out" | "caution" | "mid" | "high"];
  const failedNote = failed.length ? `${failed.join("・")}は国のデータを読み込めませんでした（読み直すか、市区町村のハザードマップで確認してください）。` : "";
  // データの無い種類（内水）は「区域外」と言わない。読み込めなかった種類は「データが無い」とも言わない
  const none = cards.filter((c) => c.state === "none").map((c) => c.title);
  const noneNote = none.length ? `${none.join("・")}は国のデータがありません。` : "";
  // 区域の中・近くの種類があるときは、読めなかった種類を区域の事実のすぐあとに短く言い、確かめる先は最後の一文にまとめる
  const failedFact = failed.length ? `${failed.join("・")}は国のデータを読み込めませんでした。` : "";
  const ask = failed.length ? "読み直すか、市区町村のハザードマップで確かめてください。" : "市区町村のハザードマップで確かめてください。";
  const say = (facts: string) => ({ comment: `${facts}${ask}`, brief: facts });
  const tail = unknownTail(none, failed);

  // 近くに区域がある種類（その種類では地点は区域の外。近い順）：「洪水の想定区域が約9m先」。見出しでは短く「洪水 約9m先」
  // （「洪水の区域が約9m先・内水はデータなし」は 1024px の見出しの幅に入らない）
  const zones = nearZones(report);
  const near = zones.map((z) => `${zoneName(z.kind, z.cls, false)}が${meters(z.distance)}先`);
  const nearShort = zones.map((z) => `${hazardNames([z.kind])[0]} ${meters(z.distance)}先`);

  // 地点が区域の中の種類がある（家屋倒壊等氾濫想定区域も）。ほかの種類の近くの区域も書き添える
  const inside = (["flood", "kaoku", "takashio", "tsunami", "naisui", "dosha"] as HazardKind[]).flatMap((k) => {
    const at = classAt(report, k);
    return at ? [zoneName(k, at, true)] : [];
  });
  if (inside.length) {
    // 見出しは、分からない種類を添えるときは区域の中の印を 1 つと「ほか」にして、1 行に入れる
    const hits = hitChipTexts(report);
    return {
      level: "区域内",
      tone: worst,
      needle,
      headline: `${tail && hits.length > 1 ? `${hits[0]} ほか` : firstOf(hits, 2)}${tail}`,
      ...say(`国のデータでは、${inside.join("・")}の中です。${failedFact}${noneNote}${near.length ? `${near.join("、")}にあります。` : ""}`),
    };
  }

  // 地点は区域の外で、近くに区域がある
  if (near.length) return { level: "区域の近く", tone: "caution", needle: 0.42, headline: `${firstOf(nearShort, 1)}${tail}`, ...say(`${near.join("、")}にあります（地点は区域の外）。${failedFact}${noneNote}`) };

  // 「確認」は人がすることなので、まとめを出せないときは「出せず」（読めなかった種類と確かめる先は comment に）。データの無い種類
  // （内水）も落とさない（前は「出せず（洪水は読み込めず）」だけで、内水のデータが無いことが消えていた）
  if (failed.length)
    return {
      level: "出せず",
      tone: "none",
      needle: undefined,
      headline: `出せず（${failed.join("・")}は読み込めず）${none.length ? `・${none.join("・")}はデータなし` : ""}`,
      comment: `${failedNote}${noneNote}`,
      brief: `${failedNote}${noneNote}`,
    };

  const out = cards.filter((c) => c.state === "out").map((c) => c.title);
  const outFact = `国のデータでは、${out.join("・")}の想定区域の外です。`;
  return {
    level: none.length ? "区域外（一部データなし）" : "区域外",
    tone: "out",
    needle,
    headline: none.length ? `区域外・${none.join("・")}はデータなし` : "区域外",
    comment: `${outFact}${none.length ? `${none.join("・")}は国のデータが無いため、市区町村のハザードマップで確認してください。` : ""}`,
    brief: `${outFact}${noneNote}`,
  };
}
