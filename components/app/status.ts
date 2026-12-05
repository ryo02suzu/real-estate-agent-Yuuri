// 調査の状況（概要のタブのカード）：項目ごとに「自動取得済み・公式資料を参照可能・確認済み・一部確認済み・未確認・取得失敗」
// を決める。自動で取得した情報（データの読み込みの状態）と、あなたの確認の記録（lib/records.ts）は別で、記録があればそちらが勝つ
// （全部の確認事項が済むまで「確認済み」にはならない）。次にやることの案内は、確認の手順と公式資料への入口だけ（判定はしない）
import { recordSummary, recordSummaryText } from "@/lib/app/confirmed";
import { hazardTotal } from "@/lib/app/hazard-level";
import { FAILED_CHIP, failText, itemList, WAIT_CHIP, waitText } from "@/lib/app/load-words";
import { rereadable } from "@/lib/app/reload";
import type { NetError } from "@/lib/net";
import { failedHazardNames } from "@/lib/roadmap/hazard";
import { RECORD_ITEMS, topicProgress, type PropertyRecords, type RecordTopic } from "@/lib/records";
import { chibanLabel, isLotChiban } from "@/lib/roadmap/parcel";
import { roadShort } from "@/lib/roadmap/road-read";
import { noCityPlanning, roadDataOwner } from "@/lib/roadmap/municipalities";
import { noneLabel, zoningArea } from "@/lib/roadmap/zoning";
import { pointOffLot, registryNeighbors, type ParcelInfo } from "../parcel-card";
import type { StatusKey } from "./tokens";
import type { Ok, PropertyData } from "./use-property";
import { walkMinText } from "@/lib/roadmap/walk";

export type TopicStatus = {
  topic: RecordTopic;
  label: string;
  /** loading は読んでいる途中 */
  status: StatusKey | "loading";
  /** 札の字（「取得済み」「公式図を確認」「確認済み 10/24」「一部確認 1/4」「未確認」「読み込めず」「読み込み中」） */
  chip: string;
  /** 取れた情報の要点（「2項道路・幅員 約3.6m」など） */
  value: string;
  /** 次にやること（確認の手順・公式資料への入口。判定はしない） */
  hint: string;
  /** 読めなかったとき、「読み直す」で読み直すデータの種類（lib/app/reload.ts） */
  retry?: string[];
  /** あなたが確かめて記録した答えの短い要約（「道路種別 42条2項、幅員 3.6m」。方角ごとの答えは「北側 42条2項 ほか1本」。PC の項目の見出しの横に 1 行で出す。R3） */
  recorded?: string;
};

const md = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** 道路種別の図がネットに無い市町村の、無いわけ（調査の状況の道路の行。components/coverage.tsx の COVERAGE と同じ分け方） */
const UNPUBLISHED: Partial<Record<string, string>> = { none: "（ネット非公開の市町村）", unknown: "（道路図の公開の有無は調査中）", outside: "（都市計画区域外）" };

/**
 * 読めなかった行の次にやることと、読み直すデータの種類。公開データの場所が変わった（gone）ときは、読み直しても読めないので
 * 「読み直す」を出さず、確かめる先だけを言う（RES-07。前は柏崎市の道路で、効かない「読み直す」と「読み直すか、…」を出していた）
 */
const failNext = (error: NetError | undefined, where: string, retry: string[]): Pick<TopicStatus, "hint" | "retry"> =>
  rereadable(error) ? { hint: `読み直すか、${where}`, retry } : { hint: where };

/** あなたの記録があれば、その状態（無ければ null） */
function recorded(records: PropertyRecords | undefined, topic: RecordTopic): Pick<TopicStatus, "status" | "chip" | "hint"> | null {
  const p = topicProgress(records, topic);
  if (p.status === "all") return { status: "confirmed", chip: `確認済み ${p.latest ? md(p.latest) : ""}`.trim(), hint: "記録を見直す" };
  if (p.status === "partial") {
    const left = RECORD_ITEMS[topic].subs.filter((s) => !records?.items[topic]?.[s.id]?.done).map((s) => s.label);
    return { status: "partial", chip: `一部確認 ${p.done}/${p.total}`, hint: `残り：${left.join("・")}` };
  }
  return null;
}

/**
 * 6つの項目の状態。offline：端末がオフライン（読み込み中の行は、つながるまで待っていると言う）。読み込み中が 8 秒より長い行は
 * 「（通信が遅いようです）」を添える（lib/app/load-words.ts）
 */
export function topicStatuses(result: Ok, data: PropertyData, records: PropertyRecords | undefined, offline = false): TopicStatus[] {
  const m = result.municipality;
  const out: TopicStatus[] = [];
  const push = (topic: RecordTopic, auto: Pick<TopicStatus, "status" | "chip" | "value" | "hint" | "retry">) => {
    const r = recorded(records, topic);
    // 確かめた答えがあれば、行の字もあなたの記録にする（前は札だけ「一部確認 2/4」になり、字は「道路種別：未確認」のままだった。R3）
    const sum = recordSummary(records, topic);
    out.push({ topic, label: RECORD_ITEMS[topic].label, ...auto, ...(r ?? {}), ...(sum ? { value: recordSummaryText(sum), recorded: sum.short } : {}) });
  };

  // 道路：市区町村の公開データで種別が読めれば取得済み。読めない所は公式図（リンク）か窓口
  {
    const { roads } = data;
    const link = result.links[0];
    // 読んでいる道路のデータの持ち主（県の地図を読む町では県の名前。確かめ直し 7 の MEDIUM-3）
    const owner = roadDataOwner(m, result.links);
    // 道路種別の地図がネットに無い市町村（端末のオフラインとは別。前は同じ名前で、読み込み中の一言が端末のオフラインを見ていなかった）
    const unpublished = m.coverage === "none" || m.coverage === "outside" || m.coverage === "unknown";
    // 都市計画区域の外は、種別より先に建築の扱いを窓口で（COVERAGE.outside と同じ考え）
    const hint = m.coverage === "outside" ? "建築の扱い（接道など）は窓口で確認" : unpublished ? `窓口で種別を確認${result.contact?.noPhoneInquiry ? "（電話では答えてもらえません）" : ""} → 幅員・接道` : m.coverage === "partial" ? "一部は公式図、ほかは窓口で確認 → 幅員・接道" : "公式道路図で種別を確認 → 幅員・接道";
    if (roads.status === "loading") push("road", { status: "loading", chip: WAIT_CHIP, value: waitText(roads, offline, `${owner}の道路データを読み込んでいます…`), hint });
    else if (roads.status === "error") push("road", { status: "failed", chip: FAILED_CHIP, value: failText(`${owner}の道路データ`, roads.error), ...failNext(roads.error, "公式図で確認", ["roads"]) });
    else if (roads.status === "ok" && roads.roads[0]) {
      const r = roads.roads[0];
      push("road", { status: "auto", chip: "取得済み", value: `${r.direction}側・${roadShort(r.label)}${r.width ? `・幅員 約${r.width}` : ""}（${owner}の地図データ）`, hint: "幅員・接道は現地と窓口で確認" });
    } else if (link && !unpublished) push("road", { status: "official", chip: "公式図を確認", value: `道路種別：未確認（${m.name}の公式道路図で）`, hint });
    // 図が無いわけを取り違えない（前は調査中・都市計画区域外の市町村も「ネット非公開の市町村」と言っていた。N1）
    else push("road", { status: "unconfirmed", chip: "未確認", value: `道路種別：未確認${UNPUBLISHED[m.coverage] ?? ""}`, hint });
  }
  // 都市計画
  {
    const { zoning } = data;
    const hint = "都市計画図・窓口で確認";
    if (zoning.status === "loading") push("zoning", { status: "loading", chip: WAIT_CHIP, value: waitText(zoning, offline, "都市計画のデータを読み込んでいます…"), hint });
    else if (zoning.status === "error") push("zoning", { status: "failed", chip: FAILED_CHIP, value: failText("都市計画のデータ", zoning.error), ...failNext(zoning.error, "都市計画図で確認", ["zoning"]) });
    else if (zoning.status === "ok") {
      const z = zoning.zoning;
      const y = z.youto[0];
      // 「指定なし」「都市計画区域外」と言えるのは、その市のデータがあるときだけ
      const value = y
        ? `${z.youto.map((o) => o.name).join("／")}${y.bcr && y.far ? `・建ぺい${y.bcr}%・容積${y.far}%` : ""}`
        : z.senbiki === "市街化調整区域"
          ? "市街化調整区域（用途地域の指定なし）"
          : !z.tokei && !z.jyuntoshi
            ? zoningArea(z, zoning.st, noCityPlanning(m))
            : `用途地域の${noneLabel(zoning.st, "youto")}`;
      push("zoning", { status: "auto", chip: "取得済み", value: `${value}（国のGISデータ・参考）`, hint: y && (!y.bcr || !y.far) ? "建ぺい率・容積率は都市計画図で確認" : "地区計画・高度地区の種類は都市計画図で確認" });
    } else push("zoning", { status: "unconfirmed", chip: "未確認", value: `${m.name}の用途地域は国のデータにありません`, hint });
  }
  // 建築の注意点（区域・埋蔵文化財・上下水道）
  {
    const { zoning, triage, building } = data;
    const issues = triage.issues.filter((i) => i.topic === "law" || i.topic === "building" || i.topic === "utility");
    const warn = issues.filter((i) => i.level === "warn").length;
    // 読めなかった・まだ読んでいるデータ（一緒に読む区域・建物）があるときは、要注意が 0 でも「0」と言わない（見出しの「要注意 —」と同じ。
    // 前は盛土規制法などの区域を読めなくても「要注意 0」と出ていた）
    const buildingUnread = building.status === "loading" || building.status === "error";
    const warnN = (unread: boolean) => (!warn && unread ? "—" : String(warn));
    const hint = "区域の該当を担当課で確認 → 上下水道・ガスは台帳で";
    if (zoning.status === "loading") push("law", { status: "loading", chip: WAIT_CHIP, value: waitText(zoning, offline, "区域のデータを読み込んでいます…"), hint });
    else if (zoning.status === "error") push("law", { status: "failed", chip: FAILED_CHIP, value: failText("区域のデータ", zoning.error), ...failNext(zoning.error, "担当課で確認", ["zoning"]) });
    else if (zoning.status === "ok" && zoning.failed?.length)
      push("law", { status: "failed", chip: "一部読めず", value: `${itemList(zoning.failed)}のデータを読み込めませんでした${issues.length ? `。要注意 ${warnN(true)}・要確認 ${issues.length - warn}` : ""}`, hint: "読み直すか、担当課で確認", retry: ["zoning"] });
    else
      push("law", {
        status: "auto",
        chip: "取得済み",
        value: issues.length ? `要注意 ${warnN(buildingUnread)}・要確認 ${issues.length - warn}：${issues.slice(0, 2).map((i) => i.title).join("・")}` : buildingUnread ? "読めたデータでは注意は見つかっていません" : "データで見つかった注意はありません",
        hint,
      });
  }
  // ハザード
  {
    const { hazard } = data;
    const hint = `${m.name}のハザードマップで確認（重要事項説明はこちらで）`;
    if (hazard.status === "loading") push("hazard", { status: "loading", chip: WAIT_CHIP, value: waitText(hazard, offline, "国のハザードマップを読み込んでいます…"), hint });
    else if (hazard.status === "error") push("hazard", { status: "failed", chip: FAILED_CHIP, value: failText("国のハザードマップ", hazard.error), ...failNext(hazard.error, `${m.name}のハザードマップで確認`, ["hazard"]) });
    else if (hazard.status === "ok") {
      // 種類のどれかがまだ読めていなければ、国のデータのまとめは出ない（読み込み中。一部の種類を読み直している間も）
      const t = hazardTotal(hazard.report);
      // 行の字はまとめの一言だけ（区域の中・近く・データの無い種類。前は「総合の目安：低い。」を前に付けていた）
      // 種類のどれかを読み込めなかったときは「取得済み」と言わない（区域にかかる種類があっても）
      if (t && (t.tone === "none" || failedHazardNames(hazard.report).length))
        push("hazard", { status: "failed", chip: "一部読めず", value: t.comment, hint: `読み直すか、${m.name}のハザードマップで確認`, retry: ["hazard"] });
      else if (t) push("hazard", { status: "auto", chip: "取得済み", value: t.comment, hint });
      else push("hazard", { status: "loading", chip: WAIT_CHIP, value: waitText({ status: "loading" }, offline, "国のハザードマップを読み込んでいます…"), hint });
    } else push("hazard", { status: "unconfirmed", chip: "未確認", value: "国のデータなし", hint });
  }
  // 周辺環境
  {
    const { around, stations } = data;
    const st = stations.status === "ok" ? stations.stations[0] : undefined;
    const hint = "現地で見たこと（騒音・日当たり・前面道路の様子）を記録";
    if (around.status === "loading" || stations.status === "loading")
      push("around", { status: "loading", chip: WAIT_CHIP, value: waitText(around.status === "loading" ? around : stations, offline, "駅・施設を読み込んでいます…"), hint });
    else if (around.status === "error" || stations.status === "error")
      // 駅だけ読めなかったときも「近くに駅なし」と言わない
      push("around", {
        status: "failed",
        chip: "読み込めず",
        value: failText(`${[stations.status === "error" && "駅", around.status === "error" && "施設"].filter(Boolean).join("・")}のデータ`, stations.status === "error" ? stations.error : around.status === "error" ? around.error : undefined),
        hint: "読み直すか、現地で確認",
        retry: [...(stations.status === "error" ? ["stations"] : []), ...(around.status === "error" ? ["around"] : [])],
      });
    else push("around", { status: "auto", chip: "取得済み", value: `${st ? `${st.name}駅${st.routed ? ` ${walkMinText(st.minutes)}` : ""}` : "近くに駅なし"}・施設 ${around.status === "ok" ? around.all.length : 0}件`, hint });
  }
  // 地番・土地
  {
    const { parcels } = data;
    const hint = "法務局の公図・登記で地番と面積を確認";
    if (parcels.status === "loading") push("parcel", { status: "loading", chip: WAIT_CHIP, value: waitText(parcels, offline, "登記所の地図データを読み込んでいます…"), hint });
    else if (parcels.status === "error") push("parcel", { status: "failed", chip: FAILED_CHIP, value: failText("地番の地図データ", parcels.error), ...failNext(parcels.error, "公図で確認", ["parcels"]) });
    else if (parcels.status === "ok") push("parcel", parcelStatus(parcels));
    else push("parcel", { status: "unconfirmed", chip: "未確認", value: parcels.approximate ? "場所を直すと筆が出ます" : "この地点の筆が地図データにありません", hint });
  }
  return out;
}

const PARCEL_KIND = { chiban: "地番で探した筆", picked: "地図で選んだ地点の筆", address: "住所の地点の筆" } as const;

/**
 * 「地番・土地」の行（筆が読めたとき）。「取得済み」と言うのは、物件の筆（地番で探した筆・地図で選んだ地点の筆）の地番が出たときだけ。
 * 住所の地点の筆は参考（住居表示と地番は別のもの）なので「参考・要確認」、道路・水路の上や、隣地のとても多い筆（道路など物件の外の
 * 土地の可能性）は「未確認」で、場所の直し方を案内する。地番は登記の地番で書く（地図データの印の付いた「51-3W2」は出さない）
 */
export function parcelStatus(parcels: Extract<ParcelInfo, { status: "ok" }>): Pick<TopicStatus, "status" | "chip" | "value" | "hint"> {
  const raw = parcels.parcel.chibanRaw;
  const kind = PARCEL_KIND[parcels.kind];
  const label = chibanLabel(raw);
  const fix = "「場所を直す」で建物の位置を選ぶと、物件の筆が出ます";
  const hint = "法務局の公図・登記で地番と面積を確認";
  // 地番の無い土地（道路・水路・筆界未定地など）：物件の地番は出ていない
  if (!isLotChiban(raw)) return { status: "unconfirmed", chip: "未確認", value: `${kind}は${label}`, hint: /道路|水路/.test(label) ? fix : hint };
  if (pointOffLot(parcels) === "large")
    return { status: "unconfirmed", chip: "未確認", value: `${kind}は${label}。隣地が${registryNeighbors(parcels).length}筆あり、道路など物件の外の土地の可能性`, hint: `${fix}（公図でも確認）` };
  // 公図から推定した位置の筆・地番参考図の筆は、そのことも添える（筆のカード・見出しの札と同じ言葉）
  const src = parcels.parcel.sanko ? "・地番参考図" : parcels.parcel.estimated ? "・公図から推定" : "";
  if (parcels.kind === "address") return { status: "unconfirmed", chip: "参考・要確認", value: `${label}（${kind}・参考${src}）`, hint: "住所と地番は別物。公図で物件の筆を確認" };
  return { status: "auto", chip: "取得済み", value: `${label}（${kind}${src}）`, hint };
}

/** 「確認済み 2・一部 1・未確認 3」のような要約 */
export function statusSummary(list: TopicStatus[]): string {
  const n = (k: TopicStatus["status"]) => list.filter((s) => s.status === k).length;
  const parts: string[] = [];
  if (n("confirmed")) parts.push(`確認済み ${n("confirmed")}`);
  if (n("partial")) parts.push(`一部 ${n("partial")}`);
  const auto = n("auto") + n("official");
  if (auto) parts.push(`取得済み ${auto}`);
  if (n("unconfirmed")) parts.push(`未確認 ${n("unconfirmed")}`);
  if (n("failed")) parts.push(`読み込めず ${n("failed")}`);
  if (n("loading")) parts.push(`${WAIT_CHIP} ${n("loading")}`);
  return parts.join("・");
}
