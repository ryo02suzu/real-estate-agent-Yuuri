// 重要事項説明書・販売図面（物件概要）に書き写すための下書き。ミチルで調べた結果を、書類の欄の並びに並べ直す。
// どれも国・市区町村のデータによる参考で、法令上の判断（再建築の可否など）はしない。分からない欄は「要確認」とし、確かめる先を添える
import { deptLabel } from "./roadmap/dept";
import type { LookupResult } from "./roadmap";
import { buildingSummary, type BuildingResult } from "./roadmap/building";
import { BUILDING_CREDIT } from "./roadmap/building-data";
import { groundMaps, groupHazardMaps, HAZARD_CREDIT, HAZARD_MAP_LABELS, hazardRows, LOW_GROUND_NOTE, wagamachiUrl, type Elevation, type HazardMaps, type HazardReport } from "./roadmap/hazard";
import { parcelCreditLine } from "./roadmap/kozu-data";
import { rosenkaLinks } from "./roadmap/rosenka";
import { SANKO_NOTE } from "./roadmap/sanko-data";
import { distanceText, landPriceTitle, priceText, type LandPriceHit } from "./roadmap/land-price";
import { refLandPoint } from "./app/ratio-hint";
import { LAND_PRICE_CREDIT } from "./roadmap/land-price-data";
import { chibanLabel, estimatedNote, kuikiLabel, neighborList, parcelMark, PICKED_LOT_NOTE, pointName, type Estimated } from "./roadmap/parcel";
import { pickedWord, placeSuffix } from "./roadmap/geocode";
import type { NearbyRoad } from "./roadmap/road-read";
import { roadCreditText } from "./roadmap/road-read-permission";
import { schoolCredit, schoolGaps, schoolGapShort, schoolLine, type Schools } from "./roadmap/school";
import { POI_NOTE, poiCredit, poiWalkText, type PoiWalk } from "./roadmap/poi";
import { lineLabel, STATION_CREDIT, TO_LABEL, type StationWalk } from "./roadmap/walk";
import { CHIBANZU_NOTE, chibanzuFor } from "./roadmap/chibanzu";
import { HOUREI_CREDIT, HOUREI_LAWS, houreiAsOf, houreiCaution, houreiGroups, houreiNotesLine, houreiOffice, houreiOfficeAll, PREF_NAMES, type Hourei, type HoureiKind } from "./roadmap/hourei";
import { isekiFor } from "./roadmap/iseki";
import { suidoFor } from "./roadmap/suido";
import { contactName, NO_CITY_GAS, NO_SEWER, utilitiesFor, type UtilityContact } from "./roadmap/utilities";
import { TOCHI_CREDIT, tochiAgriText, tochiCheck, tochiForestText, tochiParkText, type Tochi } from "./roadmap/tochi";
import { MORIDO_CREDIT, moridoCaution, moridoDetail, moridoValue, type Morido } from "./roadmap/morido";
import { zoningRows, type Zoning, type ZoningStatus } from "./roadmap/zoning";
import { ZONING_CREDIT } from "./roadmap/zoning-data";
import type { ConfirmedItem } from "./app/confirmed";
import { lotUnread } from "./app/lot-reread";

/** 何のデータの欄か（出典の欄と、法令の区域・土砂災害の欄）。物件概要書の Excel（lib/overview-xlsx.ts）が、載せた欄の出典だけを残すのに使う */
export type DraftSrc = "parcel" | "zoning" | "hazard" | "building" | "ksj" | "poi" | "notes" | "morido" | "hourei" | "tochi" | "road";

/**
 * 下書きの1行。check：役所・法務局・現地で確かめる必要がある（データが無い・参考にとどまる）。confirmed：あなたが確かめた結果（確認の記録から）。
 * area：国のデータで区域に入る（in）・入らない（out）。分からない欄・確かめる先の欄には付けない。src：何のデータの欄か（画面には出さない）。
 * lot：所在（地番）の欄の筆の決まり方（地番で探した筆には付けない）。address：住所の地点の筆（参考）、picked：地図で選んだ地点の筆、
 * off：その筆が道路など物件の外の土地の可能性。画面には出さない（注の文に書いてある）。確認先の列の無い物件概要書の Excel が、内容を書き分けるのに使う
 */
export type DraftRow = { label: string; value: string; note?: string; check?: boolean; confirmed?: boolean; area?: "in" | "out"; src?: DraftSrc; lot?: "address" | "picked" | "off" };
export type DraftSection = { title: string; rows: DraftRow[] };

export type DraftInput = {
  zoning?: { zoning: Zoning; st?: ZoningStatus; morido?: Morido; hourei?: Hourei; tochi?: Tochi };
  /**
   * offLot：地点から決めた筆（住所の地点の筆・地図で選んだ地点の筆）が、道路・水路（地番なし）か、隣地のとても多い筆
   * （地番の付いた公道など。物件の外の土地の可能性。lib/roadmap/parcel.ts の roadLikeLot）
   */
  parcels?: { target?: string; neighbors: string[]; reference: boolean; offLot?: boolean; estimated?: Estimated; sanko?: string; /** 道路などの可能性がある隣の筆（neighbors の一部。D14） */ roadLike?: string[] };
  roads?: NearbyRoad[];
  /** mapsUnread：市区町村のハザードマップのページの一覧を読み込めなかった */
  hazard?: { report: HazardReport; elevation: Elevation | null; maps: HazardMaps; muniCd: string; mapsUnread?: true };
  building?: BuildingResult;
  landPrice?: LandPriceHit[];
  /** 画面と同じ代表の地点（lib/app/ratio-hint.ts の refLandPoint。近い5地点の外のこともある）。無ければ landPrice から選ぶ */
  landRef?: LandPriceHit;
  schools?: Schools;
  stations?: StationWalk[];
  pois?: PoiWalk[];
  /** あなたが確かめた結果（スマホの「次にやること」・確認の記録で書いたもの。lib/app/confirmed.ts）。対応する欄を確認済みにする */
  confirmed?: ConfirmedItem[];
  /** 読めなかったデータ（lib/app/triage.ts の failed）。下書きの先頭の欄に出す（読めなかった欄を「無い」と読ませない） */
  failed?: string[];
  /** 作ったときにまだ読み込み中だった項目（lib/app/triage.ts の pending）。下書きの先頭の欄に出す */
  pending?: string[];
};

/** 読めなかったデータの欄の見出し（物件概要書の Excel も、この欄を先頭に載せる） */
export const FAILED_SECTION = "読めなかったデータ";
/** 読み込み中だった項目の欄の見出し（物件概要書の Excel も、この欄を先頭に載せる） */
export const PENDING_SECTION = "読み込み中だった項目";

const CHECK = "要確認";

/**
 * MICHILU が調べていない、重要事項説明の「法令に基づく制限」の主なもの（D22）。重説で説明する制限（宅地建物取引業法35条1項2号）の
 * うち政令で定めるものは、宅地建物取引業法施行令3条1項の各号（e-Gov 法令 API v2 で、令和8年4月1日施行の版を 2026-12-04 に確かめた：
 * 景観法 7号・生産緑地法 5号・土壌汚染対策法 57号・航空法 53号・国土利用計画法 54号・道路法 48号（91条1項の道路予定区域など）・
 * 建築基準法 2号（75条の建築協定））。MICHILU が国のデータで読む都市計画・盛土規制法・砂防などの区域・自然公園・農地・森林・文化財の
 * ほかにも、こういう法令があることを、書類の終わりに書く（全部は挙げない。「など」）。区域に入るかどうかは言わない
 */
export const OTHER_LAWS_UNCHECKED = ["景観法", "生産緑地法", "土壌汚染対策法", "航空法", "国土利用計画法", "道路法（道路予定区域など）", "建築協定"] as const;
/** 調べていない法令の並び（「景観法・生産緑地法・…・建築協定」） */
export const otherLawsText = (): string => OTHER_LAWS_UNCHECKED.join("・");
/** 重説で説明する法令の一覧の在りか（宅地建物取引業法施行令3条） */
export const OTHER_LAWS_LIST = "宅地建物取引業法施行令3条";
/** 道路種別を電話で答えない市区町村（データの noPhoneInquiry）の、アプリ自身の一言（結果の文面・下書きで同じ言い方にする） */
export const PHONE_NOTE = "道路種別は電話では答えてもらえません。窓口で確認してください";

/** 重要事項説明書（法令上の制限・道路・災害）と販売図面（物件概要）の欄の並びの下書き */
export function buildDraft(result: Extract<LookupResult, { status: "ok" }>, { zoning, parcels, roads, hazard, building, landPrice, landRef, schools, stations, pois, confirmed, failed, pending }: DraftInput = {}): DraftSection[] {
  const m = result.municipality;
  const p = result.parcel;
  const found = p && !result.picked ? p : undefined;
  // 地点から決めた筆の呼び方（「住所の地点」「地図で選んだ地点」）
  const origin = pointName(result.picked);
  const sections: DraftSection[] = [];

  // 読めなかったデータ（先頭に。読めなかった欄は「要確認」や「無し」に見えるので、作り直す前に気づけるように）
  if (pending?.length) sections.push({ title: PENDING_SECTION, rows: pending.map((f) => ({ label: f, value: "読み込み中でした", note: "読み込みが終わってから、作り直してください", check: true })) });
  if (failed?.length) sections.push({ title: FAILED_SECTION, rows: failed.map((f) => ({ label: f, value: "読み込めませんでした", note: "読み直してから、作り直してください", check: true })) });

  // 物件の表示
  const place: DraftRow[] = [
    {
      label: "所在（住所）",
      // 住所の数字は半角にそろえる（国土地理院の住所は「１９番１１号」のように全角。地番は半角）
      // 「付近」とは書かない（町の中心・地図で選んだ地点のときは、下の注記にそう書く。地番が分からないことは「所在（地番）」の行に書く）
      value: result.matchedAddress.normalize("NFKC"),
      // 地番で探したが地番の地図データを読めなかったときは、見つからなかったとは書かない（lib/app/lot-reread.ts）
      note: result.picked
        ? pickedWord(result)
        : result.approximate
          ? lotUnread(result)
            ? "地番の地図データを読めず、町の中心の位置"
            : "番地まで見つからず、町の中心の位置"
          : !found && placeSuffix(result) === "（町の中心）"
            ? "番地の無い住所なので、町の中心の位置"
            : undefined,
      check: result.approximate || (!found && !result.picked && placeSuffix(result) === "（町の中心）"),
    },
  ];
  if (found)
    place.push({
      label: "所在（地番）",
      value: `${kuikiLabel(found.kuiki)} ${chibanLabel(found.chibanRaw).replace(/^地番 /, "")}${parcelMark(found)}`,
      note: found.estimated
        ? `公図から推定した位置（${estimatedNote(found.estimated, result.municipality.codes)}）`
        : found.sanko
          ? `${found.undetermined ? "登記所の地図では筆界未定地。" : ""}${SANKO_NOTE}`
          : undefined,
      check: !!(found.estimated || found.sanko),
      src: "parcel",
    });
  else if (parcels?.target)
    place.push({
      label: "所在（地番）",
      value: `${parcels.target}${parcels.estimated ? "（推定）" : parcels.sanko ? "（地番参考図）" : ""}`,
      note: parcels.offLot
        ? `${origin}にある筆（参考）。隣地がとても多く、道路など物件の外の土地の可能性があるので、公図で確認`
        : parcels.reference
          ? "住所の地点にある筆（参考）。住居表示と地番は別のもの"
          : result.picked
            ? PICKED_LOT_NOTE
            : undefined,
      check: true,
      src: "parcel",
      lot: parcels.offLot ? "off" : parcels.reference ? "address" : "picked",
    });
  else place.push({ label: "所在（地番）", value: CHECK, note: "登記・公図で確認", check: true });
  // 地点の筆が道路などの可能性があるときは、その筆の隣地（道沿いの筆）を物件の隣地として書かない
  if (parcels?.neighbors.length && parcels.offLot)
    place.push({ label: "隣地の地番", value: `省略（この筆に接する筆は${parcels.neighbors.length}筆）`, note: `${origin}の筆が道路など物件の外の土地の可能性があるので、公図で物件の筆を確かめてから隣地を調べる`, check: true });
  else if (parcels?.neighbors.length) {
    // 道路など細長い土地の可能性がある筆（30 筆以上の筆に接する筆）は分けて注に書く（D14。物件概要書の Excel に載せない行のまま）
    const road = new Set(parcels.roadLike ?? []);
    const lots = parcels.neighbors.filter((n) => !road.has(n));
    place.push({
      label: "隣地の地番",
      value: lots.length ? neighborList(lots) : "（道路などの可能性がある筆だけ）",
      // 分けたときは、残りを境界の確認・承諾の相手と書く（「境界が接している筆」は、地番のカードと同じく全部。確かめ直し 5・6 の 8）
      note: road.size
        ? `境界の確認・承諾の相手（境界が接している筆のうち、道路などの可能性がある筆を除く。地図データから）。道路などの可能性がある筆（前の道路が私道か調べるとき）：${neighborList([...road])}`
        : "境界が接している筆（地図データから）",
    });
  }
  const chibanzu = chibanzuFor(m, result.lat, result.lng);
  if (chibanzu) place.push({ label: "地番の参考図", value: `${chibanzu.name}（${chibanzu.url}）`, note: CHIBANZU_NOTE });
  place.push({ label: "緯度・経度", value: `${result.lat.toFixed(6)}, ${result.lng.toFixed(6)}` });
  sections.push({ title: "物件の表示", rows: place });

  // 都市計画法・建築基準法に基づく制限
  const law: DraftRow[] = [];
  if (zoning) {
    for (const r of zoningRows(zoning.zoning, zoning.st)) {
      if (r.label === "建ぺい率・容積率") {
        const [bcr, far] = r.value.split(" ・ ");
        law.push({ label: "建ぺい率", value: r.value === "データなし" ? CHECK : `${bcr}（指定）`, check: r.value === "データなし", src: "zoning" });
        law.push({ label: "容積率", value: r.value === "データなし" ? CHECK : `${far}（指定）`, note: "前面道路の幅による制限・角地の緩和は含まない", check: r.value === "データなし", src: "zoning" });
        continue;
      }
      const missing = r.value === "データなし";
      // 都市計画道路のデータなしは、国のデータに線が無いことも注に書く（lib/roadmap/zoning.ts の planRoadNoDataSub）
      law.push({ label: r.label === "区域" ? "区域区分" : r.label, value: missing ? CHECK : r.value, note: missing ? (r.label === "都市計画道路" ? r.sub : "市区町村の都市計画図で確認") : r.sub, check: missing || r.warn, src: "zoning" });
    }
    if (zoning.st?.asOf) law.push({ label: "データの時点", value: `${zoning.st.city}：${zoning.st.asOf}` });
  } else law.push({ label: "用途地域など", value: CHECK, note: "都市計画のデータを読み込めませんでした。市区町村の都市計画図で確認", check: true });
  // 砂防指定地・地すべり防止区域・急傾斜地崩壊危険区域・災害危険区域（国のデータ。概略の区域で、重要事項説明の根拠には使えない）
  const hr = zoning?.hourei;
  const houreiRow = (kind: HoureiKind): DraftRow => {
    const label = `${HOUREI_LAWS[kind].law}（${kind}）`;
    if (!hr) return { label, value: CHECK, note: "区域を指定した都道府県・市で確認", check: true, src: "hourei" };
    const pref = PREF_NAMES[hr.pref];
    const office = houreiOffice(kind, kind === "災害危険区域" ? `${pref}・${m.name}` : pref);
    if (hr.missing.includes(kind)) return { label, value: CHECK, note: `${pref}の${kind}は国のデータに無い。${office}で確認`, check: true, src: "hourei" };
    // 都県が求める特記事項は、出典の欄にまとめて書く
    const hits = hr.hits.filter((h) => h.kind === kind);
    if (hits.length) return { label, value: "区域内（国のデータ・参考）", note: `${houreiGroups(hits)[0].text}。${houreiCaution(hits[0])}`, check: true, area: "in", src: "hourei" };
    return { label, value: "区域外（国のデータ・参考）", note: `${houreiAsOf(kind, hr.pref)}の国のデータでは区域外。概略の区域で、重要事項説明には${office}で確認`, check: true, area: "out", src: "hourei" };
  };
  law.push(houreiRow("災害危険区域"));
  sections.push({ title: "都市計画法・建築基準法に基づく制限（参考）", rows: law });

  // それ以外の法令に基づく制限（重説の欄の分け方のとおり）
  const other: DraftRow[] = [];
  // 盛土規制法の区域（国のデータ。重要事項説明の根拠には使えないので、指定した都県・市の資料で確かめる）
  const md = zoning?.morido;
  if (md) {
    other.push({ label: "宅地造成及び特定盛土等規制法", value: `${moridoValue(md)}（国のデータ・参考）`, note: `${moridoDetail(md)}。${moridoCaution(md.authority)}`, check: true, area: md.area ? "in" : "out", src: "morido" });
    if (md.link) other.push({ label: "盛土規制法の確認先", value: md.link.label, note: md.link.url });
  } else other.push({ label: "宅地造成及び特定盛土等規制法", value: CHECK, note: "区域を指定した都道府県・市（盛土規制法の担当課）で確認", check: true });
  // 区域外の種類が2つ以上なら1つの欄にまとめる（スマホの1画面に収める。区域内の種類は1つずつ）
  const kinds = ["急傾斜地崩壊危険区域", "地すべり防止区域", "砂防指定地"] as const;
  const outside = hr ? kinds.filter((k) => !hr.missing.includes(k) && !hr.hits.some((h) => h.kind === k)) : [];
  for (const kind of kinds) if (outside.length < 2 || !outside.includes(kind)) other.push(houreiRow(kind));
  if (hr && outside.length >= 2) {
    const asOf = [...new Set(outside.map((k) => houreiAsOf(k, hr.pref)))].join("・");
    other.push({
      label: `${outside.map((k) => HOUREI_LAWS[k].law).join("・")}（${outside.join("・")}）`,
      value: "区域外（国のデータ・参考）",
      note: `${asOf}の国のデータではどれも区域外。概略の区域で、重要事項説明には${houreiOfficeAll([...outside], PREF_NAMES[hr.pref])}で確認`,
      check: true,
      area: "out",
      src: "hourei",
    });
  }
  // 自然公園法・農業振興地域の整備に関する法律・森林法（国のデータは2015年度・縮尺約1/5万の概略。区域外の法令が2つ以上なら1つの欄）
  const tc = zoning?.tochi;
  if (!tc)
    other.push({
      label: "自然公園法・農業振興地域の整備に関する法律・森林法",
      value: CHECK,
      note: "自然公園・保安林は都道府県、農用地区域は市町村の農業委員会、地域森林計画の森林は市町村の林務の担当で確認",
      check: true,
    });
  else {
    const laws = [
      { law: "自然公園法", area: "自然公園", inside: !!tc.park, text: tochiParkText(tc) },
      { law: "農業振興地域の整備に関する法律", area: "農業振興地域", inside: !!tc.agri, text: tochiAgriText(tc) },
      { law: "森林法", area: "森林地域", inside: !!tc.forest, text: tochiForestText(tc) },
    ];
    // 注は区域に入っている欄で1回（2015年度・縮尺約1/5万の概略と、確かめる先）
    const note = `${tc.year}年度・縮尺約1/5万の国のデータ。${tochiCheck(tc, m.name)}`;
    laws
      .filter((l) => l.inside)
      .forEach((l, i) => other.push({ label: l.law, value: `${l.text}（国のデータ・参考）`, note: i === 0 ? note : undefined, check: true, area: "in", src: "tochi" }));
    const out = laws.filter((l) => !l.inside);
    if (out.length >= 2)
      other.push({
        label: out.map((l) => l.law).join("・"),
        value: "区域外（国のデータ・参考）",
        note: `${tc.year}年度の国のデータ（縮尺約1/5万の概略）では${out.map((l) => l.area).join("・")}の外`,
        check: true,
        area: "out",
        src: "tochi",
      });
    else if (out.length) other.push({ label: out[0].law, value: `${out[0].text}（国のデータ・参考）`, check: true, area: "out", src: "tochi" });
  }
  // 文化財保護法：周知の埋蔵文化財包蔵地（遺跡）に入るかは教育委員会で確かめる。遺跡地図は概要を示すもので、証明にはならない
  const ik = isekiFor(m, result.lat, result.lng);
  other.push({ label: "文化財保護法（埋蔵文化財包蔵地）", value: CHECK, note: `包蔵地（遺跡）に入るかは${ik.office}で確認${ik.note ? `。${ik.note}` : ""}`, check: true });
  if (ik.map) other.push({ label: ik.map.ref ? "遺跡の位置（参考）" : "遺跡地図", value: `${ik.map.name}${ik.map.at ? "（物件の場所で開く）" : ""}`, note: ik.map.url });
  // MICHILU が調べていない法令（D22）。前はこの欄が文化財で終わり、ほかの法令は無いように読めた。区域に入るかは言わないので area は
  // 付けない（物件概要書の Excel には載せない。2026-11-22 の決め「無いところはいらない」）
  other.push({ label: "このほかの法令（MICHILU では調べていないもの）", value: CHECK, note: `${otherLawsText()}など。重要事項説明で説明する法令の一覧は${OTHER_LAWS_LIST}。役所で確認`, check: true });
  sections.push({ title: "その他の法令に基づく制限（参考）", rows: other });

  // 敷地と道路との関係
  const road: DraftRow[] = [];
  if (roads?.length)
    for (const r of roads)
      road.push({
        label: r.direction === "地点上" ? "地点の上の道路" : `${r.direction}の道路（約${Math.max(1, Math.round(r.distance))}m）`,
        value: `${r.label}${r.width ? `・幅員 ${r.width}` : ""}`,
        check: true,
      });
  else road.push({ label: "道路の種別・幅員", value: CHECK, note: "市区町村の道路種別の地図・窓口で確認", check: true });
  const map = result.links.find((l) => l.kind !== "public_road") ?? result.links[0];
  if (map) road.push({ label: "確認先の地図", value: `${map.label}`, note: map.url });
  const c = result.contact;
  if (c) {
    const dept = deptLabel(m.name, c.dept);
    road.push({ label: "窓口", value: `${dept}${c.phone ? ` ${c.phone}` : ""}`, note: c.noPhoneInquiry ? PHONE_NOTE : undefined });
  }
  sections.push({ title: "敷地と道路との関係（参考）", rows: road });

  // 飲用水・ガスの供給施設と排水施設：台帳の地図は下調べ。前面道路の本管・口径・引込みの有無は水道・下水道の担当で確かめる
  const supply: DraftRow[] = [];
  const ledgers = suidoFor(m, result.lat, result.lng);
  const water = ledgers.find((l) => l.kind === "上水道");
  const sewer = ledgers.find((l) => l.kind === "下水道");
  // 照会先（水道事業者・下水道の管理者・都市ガスの導管事業者）が分かる市区町村は、名前と確かめ方のページを添える
  const u = utilitiesFor(m);
  const names = (list: UtilityContact[] | undefined, other: string) => (list?.length ? list.map(contactName).join("・") : other);
  const contactRows = (label: string, list: UtilityContact[] | undefined) =>
    (list ?? []).forEach((c) => supply.push({ label, value: contactName(c), note: c.url }));
  supply.push({ label: "飲用水（上水道）", value: CHECK, note: `前面道路の配水管・口径・引込み管の有無は、${names(u?.water, "水道事業者（市区町村の水道局など）")}で確認`, check: true });
  contactRows("水道の照会先", u?.water);
  if (water) supply.push({ label: "水道の台帳", value: water.name, note: water.url });
  supply.push({
    label: "排水（下水道）",
    value: CHECK,
    note:
      u?.sewer && u.sewer.length === 0
        ? `${NO_SEWER}。浄化槽の要否・排水の方法は${m.name}の担当で確認`
        : `前面道路の下水道管（汚水・雨水）・公共ますの有無、浄化槽の要否は、${names(u?.sewer, "下水道の管理者（市区町村など）")}で確認`,
    check: true,
  });
  contactRows("下水道の照会先", u?.sewer);
  if (sewer) supply.push({ label: "下水道の台帳", value: sewer.name, note: sewer.url });
  const gasNote = !u?.gas
    ? "都市ガスかプロパンガスか、前面道路のガス管の有無はガス会社で確認"
    : u.gas.length
      ? `都市ガスかプロパンガスか、前面道路のガス管の有無は${names(u.gas, "")}（都市ガス）かプロパンガスの販売店で確認`
      : `${NO_CITY_GAS}。ガスの種類と設備は売主・ガスの販売店で確認`;
  supply.push({ label: "ガス", value: CHECK, note: gasNote, check: true });
  contactRows("ガスの照会先", u?.gas);
  sections.push({ title: "飲用水・ガス・排水施設（参考）", rows: supply });

  // 災害：重要事項説明で所在地を示す市区町村のハザードマップ（水防法）と、国のデータで読んだ地点の値（参考）
  const maps: DraftRow[] = [];
  if (hazard) {
    const groups = groupHazardMaps(hazard.maps);
    for (const g of groups) maps.push({ label: g.kinds.map((k) => HAZARD_MAP_LABELS[k]).join("・"), value: `${m.name}のハザードマップ`, note: g.url });
    // 一覧を読めなかったときは、市のページが無いようには書かない（要確認にして、読めなかったと添える）
    if (!groups.length)
      maps.push(
        hazard.mapsUnread
          ? { label: "ハザードマップ", value: `${m.name}（ページの一覧を読み込めませんでした。わがまちハザードマップから開く）`, note: wagamachiUrl(hazard.muniCd), check: true }
          : { label: "ハザードマップ", value: `${m.name}（わがまちハザードマップ）`, note: wagamachiUrl(hazard.muniCd) },
      );
  } else maps.push({ label: "ハザードマップ", value: CHECK, note: "市区町村のハザードマップで確認", check: true });
  sections.push({ title: "ハザードマップ（重要事項説明で所在地を示す市区町村の地図）", rows: maps });
  // 大規模盛土造成地・液状化の発生傾向は読み取らず、国の重ねるハザードマップを物件の場所で開く URL を添える。
  // 土砂災害警戒区域等は区域に入るか（area）を付ける（区域に入るときは色がある。物件概要書の Excel が、その他の法令の欄に載せる）
  if (hazard)
    sections.push({
      title: "災害リスク（国のデータ・参考）",
      rows: [
        ...hazardRows(hazard.report, hazard.elevation).map((r): DraftRow => ({
          label: r.label,
          value: r.value,
          // 読み込めなかった種類は要確認（区域の外とは書かない）
          check: r.warn || r.failed,
          ...(r.failed ? { note: "市区町村のハザードマップで確認" } : {}),
          // 海面より低い標高は、要確認のわけを添える（結果の文面と同じ）
          ...(r.kind === "elevation" && r.warn ? { note: LOW_GROUND_NOTE } : {}),
          ...(r.kind === "dosha" && (r.color || r.value === "区域外") ? { area: r.color ? ("in" as const) : ("out" as const), src: "hazard" as const } : {}),
        })),
        ...groundMaps(result.lat, result.lng).map((g) => ({ label: g.label, value: "国の重ねるハザードマップで確認", note: g.url })),
      ],
    });

  // 販売図面（物件概要）
  const outline: DraftRow[] = [];
  // 交通（広告の書き方：「東急東横線「菊名」駅 徒歩8分」。徒歩は道路距離 80m を1分の目安）
  for (const s of stations ?? [])
    outline.push({
      label: "交通",
      value: `${s.lines.map(lineLabel).join("・")}「${s.name}」駅 ${s.routed ? `徒歩約${s.minutes}分` : `直線約${(s.meters / 1000).toFixed(1)}km`}`,
      note: s.routed ? `道路距離 約${Math.round(s.meters / 10) * 10}m（${TO_LABEL[s.to ?? "platform"]}）・地図から出した目安` : "歩いて行ける範囲に駅なし・直線距離",
      check: true,
    });
  const y = zoning?.zoning.youto[0];
  if (y) outline.push({ label: "用途地域・建ぺい率・容積率", value: `${zoning!.zoning.youto.map((o) => o.name).join("／")}${y.bcr ? `／建ぺい率${y.bcr}%` : ""}${y.far ? `／容積率${y.far}%` : ""}` });
  if (zoning?.zoning.bouka) outline.push({ label: "防火指定", value: zoning.zoning.bouka });
  if (schools?.elementary) outline.push({ label: "小学校区", value: schoolLine(schools.elementary) });
  if (schools?.junior) outline.push({ label: "中学校区", value: schoolLine(schools.junior) });
  // 出せなかった学校区は、確かめる先を【要確認】で
  for (const g of schools ? schoolGaps(result.municipality.codes[0], schools) : [])
    outline.push({ label: g.label, value: `${result.municipality.name}の教育委員会で確認`, note: `データなし（${schoolGapShort(g.why, result.municipality.name)}）`, check: true });
  const hit = building?.hit;
  if (hit) outline.push({ label: "建物（PLATEAU）", value: `${buildingSummary(hit.building)}${hit.building.height ? `・高さ約${hit.building.height.toFixed(1)}m` : ""}`, note: "登記・建築確認の内容とは異なることがある", check: true });
  // 画面（PC の概要・相場、スマホ、3D の札）と同じ地点：物件の用途地域に合う用途の、いちばん近い地点。一番近い地点とは限らないので用途も書く
  const near = landRef ?? refLandPoint(landPrice ?? [], y?.name).top;
  if (near) outline.push({ label: "近くの地価", value: `${landPriceTitle(near)}（${near.bearing}へ${distanceText(near.distance)}）：${priceText(near.price)}`, note: "標準地・基準地の価格で、物件の価格ではない" });
  // 路線価（相続税・固定資産税）は全国地価マップを物件の場所で開く URL を添える
  for (const l of rosenkaLinks(result.lat, result.lng))
    outline.push({ label: l.kind === "souzoku" ? "相続税路線価" : "固定資産税路線価", value: `全国地価マップで確認（${l.name.match(/（(.+)）/)?.[1] ?? ""}）`, note: l.url });
  if (outline.length) sections.push({ title: "販売図面（物件概要）向け（参考）", rows: outline });

  // 周辺環境（販売図面の生活環境）。種類ごとにいちばん近い施設と徒歩の目安。広告には今もある施設を道路距離で書くので、確認を1行添える
  if (pois?.length)
    sections.push({
      title: "周辺環境（販売図面の生活環境・参考）",
      rows: [...pois.map((w) => ({ label: w.label, value: `${w.name} ${poiWalkText(w)}` })), { label: "注意", value: POI_NOTE, check: true }],
    });

  // 出典（それぞれの出典の文のまま。見出しは付けない。国土数値情報のデータは1つの文にまとめる）。src は何の出典か（画面には出さない）
  const credits: DraftRow[] = [];
  const credit = (value: string, src: DraftSrc) => credits.push({ label: "", value, src });
  // 筆の出典（登記所備付地図データ）と、公図から推定した筆の注意は1つの文に
  // 市町村の地番参考図の筆の出典（市町村ごと）も同じ文に
  if (p || parcels) credit(parcelCreditLine(!!(p?.estimated || parcels?.estimated), p?.sanko ?? parcels?.sanko), "parcel");
  if (zoning) credit(`都市計画の${ZONING_CREDIT}`, "zoning");
  // まわりの道路を読んだ市のデータ（柏崎市は CC BY 4.0 JP。ライセンスの全文の URL も。lib/roadmap/road-read-permission.ts）
  const roadCredit = roads?.length ? roadCreditText(result.links) : undefined;
  if (roadCredit) credit(`まわりの道路の${roadCredit}`, "road");
  if (hazard) credit(`災害リスクの${HAZARD_CREDIT}`, "hazard");
  if (hit) credit(`建物の${BUILDING_CREDIT}`, "building");
  const ksj: [string, string][] = [];
  if (md) ksj.push(LAW_CREDITS.morido);
  if (hr) ksj.push(LAW_CREDITS.hourei);
  if (near) ksj.push(["地価", LAND_PRICE_CREDIT]);
  if (schools?.elementary || schools?.junior) ksj.push(["学区", schoolCredit(schools)]);
  if (stations?.length) ksj.push(["駅", STATION_CREDIT]);
  if (zoning?.tochi) ksj.push(LAW_CREDITS.tochi);
  ksjCredits(ksj).forEach((c) => credit(c, "ksj"));
  // 周辺施設（OpenStreetMap）。道のりの出典は駅の出典にあれば繰り返さない
  if (pois?.length) credit(poiCredit(!stations?.length), "poi");
  // 都県が利用条件で求める特記事項（砂防指定地などの区域のデータ）
  const notes = hr && houreiNotesLine(hr.pref);
  if (notes) credit(notes, "notes");
  if (confirmed?.length) applyConfirmed(sections, confirmed);
  if (credits.length) sections.push({ title: "出典", rows: credits });
  return sections;
}

/**
 * 確かめた結果を入れる欄：節（見出しの頭。title は無ければ作る節）・置き換える欄（同じことを書く欄。onlyCheck は要確認のときだけ）・
 * 外す欄（データが無いときの「要確認」の欄で、確かめた結果の欄がその代わりになるもの）
 */
type Spot = { section: RegExp; title?: string; replace?: RegExp; onlyCheck?: boolean; drop?: RegExp };
const SPOTS: Record<string, Spot> = {
  "road.kind": { section: /^敷地と道路/, drop: /^道路の種別・幅員$/ },
  "road.width": { section: /^敷地と道路/ },
  "road.frontage": { section: /^敷地と道路/ },
  "road.setback": { section: /^敷地と道路/ },
  "zoning.youto": { section: /^都市計画法/, replace: /^用途地域$/ },
  "zoning.ratio": { section: /^都市計画法/ },
  "zoning.koudo": { section: /^都市計画法/ },
  "zoning.chiku": { section: /^都市計画法/ },
  "law.kuiki": { section: /^その他の法令/ },
  "law.iseki": { section: /^その他の法令/, replace: /^文化財保護法/ },
  "law.lifeline": { section: /^飲用水/ },
  "hazard.flood": { section: /^ハザードマップ/ },
  "hazard.dosha": { section: /^ハザードマップ/ },
  "hazard.tsunami": { section: /^ハザードマップ/ },
  "hazard.ekijo": { section: /^ハザードマップ/ },
  "parcel.touki": { section: /^物件の表示/, replace: /^所在（地番）$/, onlyCheck: true },
  "parcel.boundary": { section: /^物件の表示/ },
  "around.site": { section: /^現地で確かめたこと/, title: "現地で確かめたこと" },
};

/**
 * 確かめた結果を下書きに入れる。同じことを書く欄があればその欄を確認済みに書き換えて「要確認」を外し（データの値は注に残す）、
 * 無ければ節の先頭（物件の表示は所在の欄の下）に足す。建ぺい率・容積率は「60%・200%」のように2つ書いてあれば2つの欄に分ける
 */
function applyConfirmed(sections: DraftSection[], items: ConfirmedItem[]): void {
  const added = new Map<DraftSection, DraftRow[]>();
  const sectionOf = (spot: Spot): DraftSection | undefined => {
    const found = sections.find((x) => spot.section.test(x.title));
    if (found || !spot.title) return found;
    const made: DraftSection = { title: spot.title, rows: [] };
    sections.push(made);
    return made;
  };
  const swap = (sec: DraftSection, re: RegExp, row: DraftRow, onlyCheck?: boolean): boolean => {
    const i = sec.rows.findIndex((r) => re.test(r.label) && (!onlyCheck || r.value === CHECK));
    if (i < 0) return false;
    const old = sec.rows[i];
    // データの値を注に残すので、何のデータの欄か（src）は残す。区域に入るか（area）は、確かめた結果が代わりになる
    sec.rows[i] = { ...row, label: old.label, note: old.value === CHECK ? row.note : `${row.note}。データ：${old.value}`, ...(old.src && old.value !== CHECK ? { src: old.src } : {}) };
    return true;
  };
  for (const c of items) {
    const key = `${c.topic}.${c.sub}`;
    const spot = SPOTS[key];
    const sec = spot && sectionOf(spot);
    if (!spot || !sec) continue;
    const row: DraftRow = { label: c.label, value: c.value, note: c.detail, confirmed: true };
    if (key === "zoning.ratio") {
      const m = c.value.normalize("NFKC").match(/^\s*(\d+(?:\.\d+)?)\s*%?\s*[・／/,、\s]\s*(\d+(?:\.\d+)?)\s*%?\s*$/);
      if (m && sec.rows.some((r) => r.label === "建ぺい率") && sec.rows.some((r) => r.label === "容積率")) {
        swap(sec, /^建ぺい率$/, { ...row, value: `${m[1]}%` });
        swap(sec, /^容積率$/, { ...row, value: `${m[2]}%` });
        continue;
      }
    }
    if (key === "law.kuiki" && c.label === "盛土規制法の区域" && swap(sec, /^宅地造成及び特定盛土等規制法$/, row)) continue;
    if (spot.replace && swap(sec, spot.replace, row, spot.onlyCheck)) continue;
    if (spot.drop) sec.rows = sec.rows.filter((r) => !(spot.drop!.test(r.label) && r.value === CHECK));
    added.set(sec, [...(added.get(sec) ?? []), row]);
  }
  for (const [sec, rows] of added) {
    // 物件の表示は所在の欄の下、ほかは節の先頭（現地で確かめたことの節は新しく作る。出典はこのあとに足すので、出典の前になる）
    const at = /^物件の表示/.test(sec.title) ? sec.rows.reduce((n, r, i) => (/^所在（/.test(r.label) ? i + 1 : n), 0) : 0;
    sec.rows.splice(at, 0, ...rows);
  }
}

/** 法令の区域の国のデータ（国土数値情報）の出典：何の区域か・出典の文（盛土規制法・砂防指定地など・自然公園など） */
export const LAW_CREDITS: Record<"morido" | "hourei" | "tochi", [what: string, credit: string]> = {
  morido: ["盛土規制法", MORIDO_CREDIT],
  hourei: ["砂防指定地など", HOUREI_CREDIT],
  tochi: ["自然公園・農振・森林", TOCHI_CREDIT],
};

const KSJ = /^出典：「国土数値情報（(.+?)）」（国土交通省、https:\/\/nlftp\.mlit\.go\.jp\/ksj\/）を加工して作成(.*)$/;

/**
 * 国土数値情報の出典を1つの文にする（「出典：「国土数値情報」（国土交通省、…）を加工して作成（盛土規制法の区域：…データ（時点）／駅：鉄道データ（2024年））。道のりは…」）。
 * 形の違う出典はそのまま
 */
export function ksjCredits(items: [what: string, credit: string][]): string[] {
  const parts: string[] = [];
  const after: string[] = [];
  const others: string[] = [];
  for (const [what, c] of items) {
    const m = c.match(KSJ);
    if (!m) {
      others.push(`${what}の${c}`);
      continue;
    }
    // 「（時点）」（入れ子のかっこもある）と、そのあとの文
    let edition = "";
    let rest = m[2];
    if (rest.startsWith("（")) {
      let depth = 0;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === "（") depth++;
        else if (rest[i] === "）" && --depth === 0) {
          edition = rest.slice(0, i + 1);
          rest = rest.slice(i + 1);
          break;
        }
      }
    }
    parts.push(`${what}：${m[1]}${edition}`);
    const sentence = rest.replace(/^。/, "");
    if (sentence && !after.includes(sentence)) after.push(sentence);
  }
  if (parts.length < 2) return items.map(([what, c]) => `${what}の${c}`);
  return [`国土数値情報の出典：「国土数値情報」（国土交通省、https://nlftp.mlit.go.jp/ksj/）を加工して作成（${parts.join("／")}）${after.map((x) => `。${x}`).join("")}`, ...others];
}

/** コピーする文字（「■見出し」と「項目：値（注）」の行） */
export function draftText(sections: DraftSection[], at: Date = new Date()): string {
  const lines = [`【重説・物件概要の下書き（MICHILU・${at.getFullYear()}年${at.getMonth() + 1}月${at.getDate()}日）】`];
  for (const s of sections) lines.push("", ...sectionLines(s));
  lines.push("", DRAFT_NOTE);
  return lines.join("\n");
}

/** 見出しごとにコピーする文字 */
export function sectionLines(s: DraftSection): string[] {
  return [`■${s.title}`, ...s.rows.map((r) => `${r.label ? `${r.label}：` : ""}${r.value}${r.note ? `（${r.note}）` : ""}${r.check && r.value !== CHECK ? "【要確認】" : ""}`)];
}

/** 下書きに必ず添える注意 */
export const DRAFT_NOTE =
  "※国・市区町村のデータをもとにした参考の下書きです。重要事項説明・広告に書く内容は、役所・法務局での調査と現地で確認してください。MICHILU は法令上の判断（再建築の可否など）はしません。";
