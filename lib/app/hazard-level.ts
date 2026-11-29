// ハザードの画面の「区分」と「総合の目安」。国の重ねるハザードマップから読んだ区分（lib/roadmap/hazard.ts）を、
// カードの印（区域外・注意・やや高い・高い）と一言にする。総合の目安は区域にかかる種類と深さから MICHILU が出したもので、
// 公的な評価ではない（画面に「目安」と書き、根拠の画面で読んだ値をすべて出す）
import { HAZARDS, type HazardClass, type HazardKind, type HazardReport, type KindReport, type LayerHit } from "../roadmap/hazard";
import { failCause, WAIT_CHIP } from "./load-words";

/** 印の種類。tone は色（区域外=緑、注意=淡い黄、やや高い=黄、高い=赤、データなし・読み込み中=灰、地図で確認=青） */
export type Tone = "out" | "caution" | "mid" | "high" | "none" | "map" | "near";

export type HazardCardInfo = {
  kind: HazardKind;
  /** 「洪水」 */
  title: string;
  /** 印の文字（「区域外」「やや高い」） */
  chip: string;
  tone: Tone;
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

/** 浸水深（ランク）→ 印。0.5m 未満は注意、0.5〜3m はやや高い、3m 以上は高い */
function depthTone(rank: number): { chip: string; tone: Tone } {
  if (rank >= 5) return { chip: "高い", tone: "high" };
  if (rank >= 3) return { chip: "やや高い", tone: "mid" };
  return { chip: "注意", tone: "caution" };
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
  if (!r) return { kind, title, chip: WAIT_CHIP, tone: "none", lines: ["読み込んでいます"] };
  if (r.status === "error") return { kind, title, chip: "読み込めず", tone: "none", lines: failLines(r) };
  const hit = worstAt(r.hits);
  const near = nearestNear(r.hits);
  const scale = kind === "naisui" ? "" : "想定最大規模で";
  if (hit?.at) {
    const t = depthTone(hit.at.rank);
    return { kind, title, ...t, lines: [`${scale}${hit.at.label}の浸水が想定されています。`] };
  }
  if (kind === "naisui" && r.noData) return { kind, title, chip: "データなし", tone: "none", lines: ["国のデータがありません。市区町村の内水ハザードマップで確認してください。"] };
  if (near?.near) return { kind, title, chip: "注意", tone: "caution", lines: [`想定区域の外ですが、${meters(near.near.distance)}先に${near.near.cls.label}の区域があります。`] };
  return { kind, title, chip: "区域外", tone: "out", lines: [`国のデータでは${title}の想定区域の外です。`] };
}

/** 土砂災害のカード（特別警戒区域は高い、警戒区域はやや高い） */
function doshaCard(r: KindReport | undefined): HazardCardInfo {
  const title = "土砂災害";
  if (!r) return { kind: "dosha", title, chip: WAIT_CHIP, tone: "none", lines: ["読み込んでいます"] };
  if (r.status === "error") return { kind: "dosha", title, chip: "読み込めず", tone: "none", lines: failLines(r) };
  const hit = worstAt(r.hits);
  if (hit?.at) {
    const special = hit.at.rank >= 3;
    return {
      kind: "dosha",
      title,
      chip: special ? "特別警戒" : "警戒区域",
      tone: special ? "high" : "mid",
      lines: [`${hit.layer.name}の${hit.at.label}に入っています。`],
    };
  }
  const near = nearestNear(r.hits);
  if (near?.near) return { kind: "dosha", title, chip: "注意", tone: "caution", lines: [`区域の外ですが、${meters(near.near.distance)}先に${near.layer.name}の${near.near.cls.label}があります。`] };
  // 指定は都県が進めていて、国のデータに入るまで間があることがあるので、「指定されていない」とは言い切らない
  return { kind: "dosha", title, chip: "区域外", tone: "out", lines: ["国のデータでは、土砂災害警戒区域・特別警戒区域の外です。"] };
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

export type HazardTotal = {
  /** 「低い」「注意」「やや高い」「高い」 */
  level: string;
  tone: Tone;
  /** メーターの針（0=左端、1=右端）。読み込めない種類があって目安を出せないときは無し（針を出さない） */
  needle: number | undefined;
  /** 一言（区域にかかる種類） */
  comment: string;
};

/** 総合の目安（MICHILU の目安）。区域にかかる種類のうちいちばん強い印で決める。家屋倒壊等氾濫想定区域は高い */
export function hazardTotal(report: HazardReport): HazardTotal | null {
  const cards = hazardCards(report);
  if (cards.some((c) => c.chip === WAIT_CHIP)) return null;
  // 読み込めなかった種類があるときは、その種類を「区域の外」「国のデータが無い」とは言わない。どの種類も区域にかからなければ、
  // 総合の目安は出せない（「低い」と言わない）
  // 家屋倒壊等・浸水継続時間（洪水の区域で読む。カードは無い）を読めなかったときも、読めなかったと書く
  const failed = [...cards.filter((c) => c.chip === "読み込めず").map((c) => c.title), ...(["kaoku", "keizoku"] as const).filter((k) => report[k]?.status === "error").map((k) => HAZARDS[k].name)];
  const order: Tone[] = ["out", "caution", "mid", "high"];
  let worst: Tone = "out";
  for (const c of cards) if (order.indexOf(c.tone) > order.indexOf(worst)) worst = c.tone;
  const kaoku = report.kaoku?.status === "ok" && report.kaoku.hits.some((h) => h.at);
  if (kaoku) worst = "high";
  const hit = cards.filter((c) => c.tone === "caution" || c.tone === "mid" || c.tone === "high").map((c) => c.title);
  if (kaoku) hit.unshift("家屋倒壊等氾濫");
  const failedNote = failed.length ? `${failed.join("・")}は国のデータを読み込めませんでした（読み直すか、市区町村のハザードマップで確認してください）。` : "";
  // 「確認」は人がすることなので、目安を出せないときは「出せず」（読めなかった種類と確かめる先は comment に）
  if (failed.length && !hit.length) return { level: "出せず", tone: "none", needle: undefined, comment: failedNote };
  const level = { out: "低い", caution: "注意", mid: "やや高い", high: "高い" }[worst as "out" | "caution" | "mid" | "high"];
  const needle = { out: 0.15, caution: 0.42, mid: 0.66, high: 0.88 }[worst as "out" | "caution" | "mid" | "high"];
  // データの無い種類（内水など）は「区域外」と言わない。読み込めなかった種類は「データが無い」とも言わない
  const out = cards.filter((c) => c.tone === "out").map((c) => c.title);
  const none = cards.filter((c) => c.chip === "データなし").map((c) => c.title);
  const comment = hit.length
    ? `${hit.join("・")}のリスクがあるエリアです。市区町村のハザードマップで詳細を確認してください。${failedNote}`
    : `国のデータでは、${out.join("・")}の想定区域の外です。${none.length ? `${none.join("・")}は国のデータが無いため、市区町村のハザードマップで確認してください。` : ""}`;
  return { level, tone: worst, needle, comment };
}
