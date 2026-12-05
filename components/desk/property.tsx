"use client";

// PC の「調査デスク」で、調べた物件の画面：データを読み（スマホと同じ components/app/use-property.ts）、右のカルテ（地番・面積・坪・
// 辺の数・隣地・調査の進み具合・要注意／要確認／次にやること・項目ごとの中身・書類／比較／結果をコピー）を出し、真ん中に重ねて開く
// 画面（要注意点と次にやること・書類・取引事例）と、3D（Google の実写か代わりの街の模型）を出す。物件ごとに作り直す（key）
import { ChevronRight, Copy, Info, Share2, Star, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { parcelAreaM2, tsuboNum } from "@/lib/app/area";
import type { CompareItem } from "@/lib/app/compare";
import { compareKey } from "@/lib/app/compare";
import { docText } from "@/lib/app/doc";
import type { DeskTod } from "@/lib/app/desk";
import { hazardTotal } from "@/lib/app/hazard-level";
import { lotCorners, lotShape } from "@/lib/app/lot-shape";
import { refLandPoint } from "@/lib/app/ratio-hint";
import { buildReport } from "@/lib/app/report";
import { labelPoint } from "@/lib/app/scene-lots";
import { directionOf, frontRoads, nearestOnLine, rankText } from "@/lib/app/town-model";
import type { HistoryItem } from "@/lib/history";
import type { MapPlace } from "../live-map";
import { propertyIdOf } from "@/lib/property-id";
import { loadRecords, RECORDS_EVENT, type PropertyRecords, type RecordTopic } from "@/lib/records";
import { branchUnmatched, partialMatch, placeSuffix } from "@/lib/roadmap/geocode";
import { lotOkKey, setLotOk } from "@/lib/app/lot-ok";
import { placeDate, placeOf, plainPoint } from "@/lib/app/picked-places";
import type { AddressFix } from "@/lib/roadmap";
import { distanceText, priceText } from "@/lib/roadmap/land-price";
import { chibanLabel, chibanQueryOf, estimatedBanner, isLotChiban, kuikiLabel, lotSearchOffer, registryChiban, type Neighbor } from "@/lib/roadmap/parcel";
import { PARCEL_DATA } from "@/lib/roadmap/parcel-data";
import { altsNote, awayLabel, awayNote, elsewhereNote } from "@/lib/roadmap/parcel-sub";
import { roadShort } from "@/lib/roadmap/road-read";
import { youtoShort } from "@/lib/roadmap/zoning";
import { lotNeighbors, pointOffLot, pickKey, registryNeighbors, type ParcelPick } from "../parcel-card";
import { PrintSheet } from "../print-sheet";
import { copyHasLot, copyText as addressCopyText, loaded } from "../result-view";
import { useChecklist } from "../triage-sheet";
import { NeighborPlanSkeleton, NeighborPlanView, useNeighborPlan } from "../app/neighbor-plan";
import type { SceneTab } from "../app/property-3d";
import { loadTown } from "../app/property-scene";
import { RecordSheet } from "../app/record-sheet";
import { dataHints, roadSides } from "@/lib/app/todo";
import { dropDeskSheet, loadDeskPlace, saveDeskPlace } from "@/lib/app/desk-resume";
import { dropResumeRecordSheet } from "@/lib/resume";
import { useSender } from "@/lib/sender";
import { useAutoRetry } from "@/lib/app/reload";
import { useLoadAnnouncer } from "@/lib/app/announce";
import { RetryAllButton, useReloadNeeded } from "../retry-button";
import { DiagLink } from "../diag-sheet";
import { Wait } from "../wait";
import { useOffline } from "../use-offline";
import { itemList, OFFLINE_WAIT } from "@/lib/app/load-words";
import { displayAddress } from "../app/r-ui";
import { lotFollowLine, useLotFollow } from "../app/use-lot-follow";
import { topicStatuses } from "../app/status";
import type { FrontRoad, HazardPick } from "../app/types";
import type { HazardKind } from "@/lib/roadmap/hazard";
import { useProperty, type Ok } from "../app/use-property";
import { DocsOverlay, UnreadCheck, type DocKind } from "./docs";
import type { Frame } from "./google-3d";
import { DealsBlock, SectionBody, sectionSummary, SECTIONS, type MapLayer, type SectionCtx, type SectionKey } from "./sections";
import { Stage3D, type Engine, type StageControls } from "./stage-3d";
import { TriageOverlay } from "./triage";
import { BodyPortal, copyText, Overlay, Ring, RingMini, type Toast } from "./ui";
import { composing } from "@/lib/app/ime";
import { walkMinText } from "@/lib/roadmap/walk";

export type PropOverlay = "triage" | "docs" | "deals" | "copy";
/** 3D の層のボタン（Google の 3D：筆・地番と駅・学校。代わりの 3D：見せ方） */
export type Layers3D = { parcels: boolean; zoning: boolean; hazard: boolean; places: boolean };

/** お気に入り・比較に残す形（検索履歴と同じ。地図で選んだ地点は座標で調べ直す） */
export function itemOf(query: string, r: Ok, pickedAt?: number): HistoryItem {
  // 入れた住所・地番の場所として出している地点（場所の直し・覚えた場所）は、入れた住所・地番の行のまま（開くと、覚えた場所で出る）
  const point = plainPoint(query, r);
  // 直した場所は行にも持たせる（覚えた場所が端末から消えても、お気に入り・比較から開けば直した場所が出る）
  const place = placeOf(query, r, pickedAt);
  return { address: point ? r.matchedAddress : query, city: r.municipality.name, coverage: r.municipality.coverage, at: Date.now(), ...(point ? { ll: [r.lat, r.lng] as [number, number] } : {}), ...(place ? { place } : {}) };
}

type Props = {
  query: string;
  result: Ok;
  /** 地図で選んだ場所を、入れた住所・地番 q の場所として覚えた（saved）か、覚えた場所で出した（recalled）。lib/app/picked-places.ts */
  place?: { q: string; at?: number; kind: "saved" | "recalled" };
  /** 覚えた場所を消す（recalled のときは、住所・地番で探し直す） */
  onForgetPlace: (place: { q: string; at?: number; kind: "saved" | "recalled" }) => void;
  mode: "map" | "3d";
  section: SectionKey | null;
  setSection: (k: SectionKey | null) => void;
  overlay: string | null;
  setOverlay: (o: PropOverlay | null) => void;
  docKind: DocKind;
  setDocKind: (k: DocKind) => void;
  layers3d: Layers3D;
  stageSlot: HTMLElement | null;
  centerEl: HTMLElement | null;
  creditSlot: HTMLElement | null;
  frame: Frame;
  tod: DeskTod;
  sun?: { az: number; alt: number };
  dist: number;
  motion: boolean;
  reduced: boolean;
  /** 地理院の地図のある画面を開いている（Google の 3D を隠す） */
  hide3d: boolean;
  favorite: boolean;
  onFavorite: (item: HistoryItem) => void;
  onCompare: (c: CompareItem) => void;
  onPick: (address: string) => void;
  /** 地図の地点（同じ地番の別の筆など）へ移る */
  onPickPoint?: (lat: number, lng: number) => void;
  onLiteral?: (fix: AddressFix) => void;
  /** 住所の地点を先に出したあとに見つかった筆で出し直す（「筆で表示する」。lib/roadmap/lot-follow.ts） */
  onShowLot?: (result: Ok) => void;
  onMap: (layer?: MapLayer, arg?: HazardKind | [number, number]) => void;
  onFix: () => void;
  onPlaces: (p: MapPlace[]) => void;
  onEngine: (e: Engine, note?: string) => void;
  onInfo: (info: { lot?: string; town: string }) => void;
  /** 地理院の地図のある画面（案内図）を開いた・閉じた */
  onGsiPane: (on: boolean) => void;
  controlsRef: React.MutableRefObject<StageControls | null>;
  /** 比較の画面の「今の物件を加える」から呼ぶ */
  addCurrentRef: React.MutableRefObject<(() => void) | null>;
  toast: (t: Toast | string) => void;
};

/** 土地に接する道（地理院の最適化ベクトルタイルの道路から。街の模型と同じ計算。建築基準法の道路かは分からない） */
function useFrontRoads(result: Ok, parcel: ReturnType<typeof lotParcelOf>): FrontRoad[] | null {
  const key = parcel ? `${result.lat},${result.lng}|${parcel.kuiki}|${parcel.chibanRaw}` : "";
  const [state, setState] = useState<{ key: string; roads: FrontRoad[] } | null>(null);
  useEffect(() => {
    if (!parcel) return;
    let alive = true;
    const origin = { lat: result.lat, lng: result.lng };
    loadTown(origin)
      .then((town) => {
        if (!alive || !town) return;
        const shape = lotShape(parcel, origin);
        const center = labelPoint(shape) ?? [0, 0];
        const seen = new Set<string>();
        const roads: FrontRoad[] = [];
        for (const i of new Set(shape.fills.flatMap((f) => frontRoads(town.roads, f.outer)))) {
          const r = town.roads[i];
          const p = nearestOnLine(center, r.line);
          const direction = directionOf(p[0] - center[0], p[1] - center[1]);
          if (seen.has(direction)) continue;
          seen.add(direction);
          roads.push({ direction, width: rankText(r.rank), major: r.major });
        }
        setState({ key, roads });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // parcel は key で見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state.roads : null;
}

/** 物件の土地として見てよい筆（地番の付いた筆で、住所の地点・地図で選んだ地点が道路などの大きな筆に乗っていない） */
function lotParcelOf(data: ReturnType<typeof useProperty>) {
  const p = data.parcels;
  return p.status === "ok" && isLotChiban(p.parcel.chibanRaw) && pointOffLot(p) === undefined ? p.parcel : undefined;
}

/** 出ているカルテの物件（物件の鍵ごとの数。閉じたのか、すぐ出し直したのかを見分ける） */
const openDesk = new Map<string, number>();

export function DeskProperty(props: Props) {
  const { query, result, mode, section, setSection, overlay, setOverlay, docKind, setDocKind, layers3d, stageSlot, centerEl, creditSlot, toast } = props;
  // 取引事例は「価格」の項目・取引事例の一覧を開いたときに読む（components/app/use-property.ts の useDeals。PERF-02）
  const data = useProperty(result, { deals: section === "price" || overlay === "deals" });
  // つながったとき・タブに戻ったときに、読めなかったものだけを読み直す（lib/app/reload.ts）
  useAutoRetry();
  // 読み込みが落ち着いたら、読めなかった項目の数・読み直した結果を画面読み上げに言う（lib/app/announce.ts）
  useLoadAnnouncer(data.triage.pending.length, data.triage.failed.length);
  // 読み直しでは直らないわけ（新しい版・ログインの切れ）。読めなかったの行で言う
  const reloadNeeded = useReloadNeeded();
  const sender = useSender();
  const m = result.municipality;
  const pid = propertyIdOf(query, result);
  const checklist = useChecklist(result);

  // あなたの確認の記録（端末の中だけ。スマホと同じ）
  const [records, setRecords] = useState<PropertyRecords>(() => loadRecords(pid));
  useEffect(() => {
    const reload = () => setRecords(loadRecords(pid));
    addEventListener(RECORDS_EVENT, reload);
    return () => removeEventListener(RECORDS_EVENT, reload);
  }, [pid]);
  // 読み込み直したとき（Safari がタブを開き直したときなど）、同じ物件で 30 分以内なら、開いていた項目と確認の記録のシートへ戻す
  // （R11。このタブの sessionStorage だけ。lib/app/desk-resume.ts）。新しいタブ・ほかの物件は今までどおり概要から
  const [place] = useState(() => loadDeskPlace(pid));
  const [recordTopic, setRecordTopic] = useState<RecordTopic | null>(() => place?.record ?? null);
  // オフラインの間は、読み込み中の行に「つながると自動で読み直します」と出す
  const offline = useOffline();
  const statuses = topicStatuses(result, data, records, offline);

  // 見出しの数字（スマホの物件の画面と同じ決まり）。住所で調べたときの筆は「住所の地点の筆（参考）」で、面積は出さない
  const shownParcel = data.parcels.status === "ok" ? data.parcels.parcel : undefined;
  const lotParcel = lotParcelOf(data);
  const lotIsProperty = data.parcels.status === "ok" && data.parcels.kind !== "address";
  const lotNumber = lotParcel && lotIsProperty ? registryChiban(lotParcel.chibanRaw) : undefined;
  const refLot = lotParcel && !lotIsProperty ? registryChiban(lotParcel.chibanRaw) : undefined;
  const lotArea = lotParcel && lotIsProperty ? parcelAreaM2(lotParcel) : undefined;
  const rough = !!(lotParcel?.estimated || lotParcel?.sanko);
  const corners = lotParcel && lotIsProperty ? lotCorners(lotParcel) : undefined;
  // 隣地の数は道路などの可能性がある筆を除く（書類の「隣地（境界の確認・承諾の相手）」・スマホと同じ。筆の項目の「境界が接している筆」は全部）
  const neighbors = data.parcels.status === "ok" && pointOffLot(data.parcels) === undefined ? lotNeighbors(data.parcels).length : undefined;
  const where = displayAddress(result.matchedAddress);
  const town = result.town || where;
  const areaText = lotArea ? (rough ? `約${Math.round(lotArea / 10) * 10}` : `約${lotArea.toFixed(0)}`) : undefined;
  const tsuboText = lotArea ? (rough ? `約${tsuboNum(lotArea, true)}` : tsuboNum(lotArea)) : undefined;
  const lotAreaLine = lotArea ? `約${rough ? Math.round(lotArea / 10) * 10 : lotArea.toFixed(2)}㎡（約${tsuboNum(lotArea, rough)}坪）` : undefined;

  // 左の列の「いまの物件」
  const { onInfo } = props;
  useEffect(() => onInfo({ lot: lotNumber, town }), [onInfo, lotNumber, town]);

  // 隣の土地：選んだ筆（謄本・公図の請求に貼る）と配置図（方角・接する長さ）
  const plan = useNeighborPlan(result.lat, result.lng, data.parcels);
  const [picked, setPicked] = useState<Neighbor[]>([]);
  const [flashed, setFlashed] = useState<{ key: string; n: number } | null>(null);
  const togglePick = useCallback((n: Neighbor) => {
    const k = pickKey(n);
    setPicked((cur) => (cur.some((x) => pickKey(x) === k) ? cur.filter((x) => pickKey(x) !== k) : [...cur, { kuiki: n.kuiki, chiban: registryChiban(n.chiban) }]));
  }, []);
  const pick: ParcelPick = {
    list: picked,
    toggle: togglePick,
    set: setPicked,
    onMap: () => props.onMap("parcels"),
    plan,
    flashed,
    flash: (n) => setFlashed((f) => ({ key: pickKey(n), n: (f?.n ?? 0) + 1 })),
    renderPlan: () =>
      plan.status === "ok" ? (
        <NeighborPlanView
          plan={plan}
          tone="light"
          picked={new Set(picked.map(pickKey))}
          flash={flashed}
          motion={props.motion}
          onTap={(l) => {
            togglePick({ kuiki: l.kuiki, chiban: l.chiban });
            setFlashed((f) => ({ key: l.key, n: (f?.n ?? 0) + 1 }));
          }}
        />
      ) : plan.status === "loading" ? (
        <NeighborPlanSkeleton tone="light" />
      ) : null,
  };

  // 土地に接する道（地理院の地図の道路）。代わりの 3D を出していれば模型の計算をそのまま使う
  const computedFront = useFrontRoads(result, lotParcel);
  const [modelFront, setModelFront] = useState<FrontRoad[] | null>(null);
  const front = modelFront ?? computedFront;

  // 地図の「駅・学校」の札（物件の画面が読んだ駅・学校・近くの施設）
  const { onPlaces } = props;
  const places = useMemo<MapPlace[]>(() => {
    const out: MapPlace[] = [];
    if (data.stations.status === "ok")
      for (const s of data.stations.stations.slice(0, 3)) if (s.at) out.push({ key: `st:${s.name}`, name: `${s.name}駅`, sub: s.routed ? `徒歩${s.minutes}分` : `直線${distanceText(s.straight)}`, kind: "station", lng: s.at[0], lat: s.at[1] });
    if (data.schools.status === "ok")
      for (const sc of [data.schools.schools.elementary, data.schools.schools.junior]) if (sc?.point) out.push({ key: `sc:${sc.name}`, name: sc.name, sub: sc.walk ? `徒歩${sc.walk.minutes}分` : undefined, kind: "school", lng: sc.point[0], lat: sc.point[1] });
    if (data.around.status === "ok")
      for (const p of data.around.nearest.filter((x) => x.straight <= 800).slice(0, 6)) out.push({ key: `poi:${p.kind}:${p.name}`, name: p.name, sub: p.routed && p.minutes !== undefined ? `徒歩${p.minutes}分` : undefined, kind: "poi", lng: p.at[0], lat: p.at[1] });
    return out;
  }, [data.stations, data.schools, data.around]);
  useEffect(() => onPlaces(places), [onPlaces, places]);

  // 3D の見せ方（代わりの 3D）：層のボタンが優先、無ければカルテで開いている項目
  const view: SceneTab = layers3d.zoning ? "law" : layers3d.hazard ? "hazard" : layers3d.places ? "around" : section === "road" ? "road" : section === "law" ? "law" : section === "hazard" ? "hazard" : section === "around" ? "around" : section === "price" ? "price" : "basic";
  const hazPick: HazardPick = "flood";

  // 書類・文面
  const loadedData = loaded(data);
  const summaryText = () => docText(buildReport(result, { ...loadedData, triage: data.triage, done: checklist.done }, { detail: "full", date: new Date(), area: lotAreaLine, records }));
  const copyResult = async () => {
    if (await copyText(summaryText())) toast("結果をコピーしました（メール・チャットに貼れます）");
  };
  // 読み込み中・読めなかったデータがあるときは、コピーの前に知らせる（スマホの調査メモの印刷と同じ。そのままコピーもできる）
  const askCopy = () => (data.triage.pending.length || data.triage.failed.length ? setOverlay("copy") : void copyResult());
  // 地番で探した筆は地番まで、ほかは住所だけ（スマホと同じ文。数字は見出しと同じ半角）。ボタンの名前は写すものに合わせる
  const copyAddressName = copyHasLot(result) ? "住所と地番をコピー" : "住所をコピー";
  const copyAddress = async () => {
    const t = addressCopyText(result);
    if (await copyText(t)) toast(`「${t}」をコピーしました`);
  };

  // 比較に加える（その時点の写し）
  const addCompare = () => {
    const y = data.zoning.status === "ok" ? data.zoning.zoning.youto[0] : undefined;
    const st = data.stations.status === "ok" ? data.stations.stations[0] : undefined;
    const top = data.landPrice.status === "ok" ? refLandPoint(data.landPrice.hits, y?.name).top : undefined;
    const total = data.hazard.status === "ok" ? hazardTotal(data.hazard.report) : null;
    const road =
      plan.status === "ok" && plan.roads[0]?.side
        ? plan.roads
            .filter((r) => r.side)
            .slice(0, 2)
            .map((r) => `${r.side!.dir} 約${r.side!.length.toFixed(1)}m`)
            .join("・")
        : data.roads.status === "ok" && data.roads.roads[0]
          ? `${data.roads.roads[0].direction}側 ${roadShort(data.roads.roads[0].label)}`
          : undefined;
    const item = itemOf(query, result, props.place?.at);
    props.onCompare({
      key: compareKey(item),
      item,
      title: lotNumber ?? (town || where),
      place: `${m.name} ${town}`.trim(),
      area: lotArea,
      rough,
      neighbors,
      corners,
      road,
      zoning: y ? `${youtoShort(y.name)}${y.bcr && y.far ? ` ${y.bcr}/${y.far}` : ""}` : undefined,
      station: st ? `${st.name}駅 ${st.routed ? walkMinText(st.minutes) : `直線${distanceText(st.straight)}`}` : undefined,
      price: top ? `${top.kind} ${priceText(top.price)}（${distanceText(top.distance)}）` : undefined,
      hazard: total?.headline,
      done: data.triage.actions.filter((a) => checklist.done.has(a.id)).length,
      total: data.triage.actions.length,
      at: Date.now(),
    });
  };

  const { addCurrentRef } = props;
  useEffect(() => {
    addCurrentRef.current = addCompare;
    return () => {
      addCurrentRef.current = null;
    };
  });

  const ctx: SectionCtx = {
    result,
    pid,
    data,
    statuses,
    records,
    pick,
    plan,
    front,
    onMap: props.onMap,
    go: (k) => {
      setSection(k);
      requestAnimationFrame(() => document.getElementById(`desk-sec-${k}`)?.scrollIntoView({ block: "start", behavior: props.reduced || !props.motion ? "auto" : "smooth" }));
    },
    openDocs: (k) => {
      setDocKind(k as DocKind);
      setOverlay("docs");
    },
    openTriage: () => setOverlay("triage"),
    openDeals: () => setOverlay("deals"),
    openRecord: setRecordTopic,
    onFix: props.onFix,
  };

  const warns = data.triage.issues.filter((i) => i.level === "warn").length;
  const checks = data.triage.issues.filter((i) => i.level === "check").length;
  const left = data.triage.actions.filter((a) => !checklist.done.has(a.id)).length;

  // 開いていた項目へ戻す（上の place。開いたときに 1 回だけ）。項目が開いてから、その先頭を帯の下へ送る（開く前に送ると、上の概要が
  // 閉じた分だけずれる）
  const restoring = useRef<SectionKey | null>(place?.section && place.section !== "basic" && SECTIONS.some((x) => x.key === place.section) ? (place.section as SectionKey) : null);
  useEffect(() => {
    if (place?.section === null) setSection(null);
    else if (restoring.current) setSection(restoring.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restoring.current || section !== restoring.current) return;
    restoring.current = null;
    requestAnimationFrame(() => document.getElementById(`desk-sec-${section}`)?.scrollIntoView({ block: "start", behavior: "auto" }));
  }, [section]);
  // 項目・記録のシートを変えたときと、タブを離れたとき（公式の地図のタブへ行ったときなど。30 分はそこから数える）に残す
  useEffect(() => {
    const keep = () => saveDeskPlace({ pid, section, record: recordTopic });
    keep();
    const hidden = () => {
      if (document.visibilityState === "hidden") keep();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [pid, section, recordTopic]);
  // 物件を閉じたら（戻る・ほかの物件）、残した記録のシートを消す（調べ直したときにひとりでに開かないように。読み込み直しでは消えない）
  // スマホの画面で開いていたシート（iPad を縦にして開き、横にして PC の画面になったもの。MF-11）も、PC の幅のまま閉じたら消す
  // （前は残っていて、縦に戻して同じ物件を開くと、閉じたはずのレポートがひとりでに開いた。縦に戻して閉じたときは消さない）。
  // 同じ物件がすぐ出し直されたとき（開発中の二重の出し入れなど）は閉じたのではないので、少し待って、出ていなければ消す
  useEffect(() => {
    openDesk.set(pid, (openDesk.get(pid) ?? 0) + 1);
    return () => {
      dropDeskSheet(pid);
      openDesk.set(pid, (openDesk.get(pid) ?? 1) - 1);
      window.setTimeout(() => {
        if (!openDesk.get(pid) && matchMedia("(min-width: 1024px)").matches) dropResumeRecordSheet(pid);
      }, 0);
    };
  }, [pid]);
  const doneN = data.triage.actions.length - left;

  // 書類で案内図（地理院の地図）を開いている間は、Google の 3D を隠す
  const { onGsiPane } = props;
  const gsiPane = overlay === "docs" && docKind === "guide";
  useEffect(() => {
    onGsiPane(gsiPane);
    return () => onGsiPane(false);
  }, [gsiPane, onGsiPane]);

  // カルテは上から下まで 1 つのスクロール（見出し・場所の注意・進み具合も一緒に流れる）。進み具合の行が上へ流れたら、
  // 上に細い帯（項目への近道・場所の注意の数・進み具合）だけを残す。帯は進み具合の行の下の端に重ねて置いてあり（app/desk.css の
  // .desk-pin）、出ても中身は動かない。キーボードの順番は「見出し → 進み具合 → 帯 → 項目」
  // 筆を探すのが遅い住所：住所の地点を先に出し、筆はまだ探している（スマホと同じ一言。components/app/use-lot-follow.ts）
  const lot = useLotFollow(result.lotPending);
  const notes = placeNotes({ query, result, data, onPick: props.onPick, onPickPoint: props.onPickPoint, onFix: props.onFix, onLiteral: props.onLiteral, lot, onShowLot: props.onShowLot });
  const notesWarn = notes.some((n) => n.warn);
  const scrollRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLButtonElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const noteBtnRef = useRef<HTMLButtonElement>(null);
  const [pinned, setPinned] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  useEffect(() => {
    const root = scrollRef.current;
    const status = statusRef.current;
    if (!root || !status || typeof IntersectionObserver === "undefined") return;
    // 進み具合の行が、帯の高さぶんを残して上へ出きったら帯を出す（下へ外れているときは出さない）
    const io = new IntersectionObserver(
      ([e]) => {
        const on = !e.isIntersecting && e.boundingClientRect.bottom <= (e.rootBounds?.top ?? root.getBoundingClientRect().top + PIN_H) + 1;
        setPinned(on);
        if (!on) setNotesOpen(false);
      },
      { root, rootMargin: `-${PIN_H}px 0px 0px 0px` },
    );
    io.observe(status);
    return () => io.disconnect();
  }, []);
  // 帯から開いた「場所の注意」は、外を押す・Esc・少しスクロールする、で閉じる
  useEffect(() => {
    if (!notesOpen) return;
    const root = scrollRef.current;
    const start = root?.scrollTop ?? 0;
    const onScroll = () => {
      if (root && Math.abs(root.scrollTop - start) > 32) setNotesOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!pinRef.current?.contains(e.target as Node)) setNotesOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || composing(e)) return;
      setNotesOpen(false);
      noteBtnRef.current?.focus();
    };
    root?.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      root?.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [notesOpen]);
  // 読み込み中・読めなかったデータがあるときは、要注意が 0 でも「0」と言い切らない（「要注意 —」と、読めなかった数）
  const unread = data.triage.pending.length + data.triage.failed.length > 0;
  const failedN = data.triage.failed.length;
  const statusLabel = `調査の進み具合 ${doneN}/${data.triage.actions.length}。要注意${!warns && unread ? "は未確定" : `${warns}件`}・要確認${checks}件${failedN ? `・読み込めず${failedN}件` : ""}・次にやること${left}件。押すと要注意点と次にやることを開く`;

  const karte = (
    // 物件のカルテがこの画面の主な中身（main。キーボード・画面読み上げで「本文へ」飛べる）
    <main className="desk-karte glass is-new" aria-label="物件のカルテ">
      <div className="desk-scroll" ref={scrollRef}>
        <div className="head">
          <div className="town">
            {/* 住所で調べた物件の場所を地図で選び直したとき（addressKept）は、見出しが地番になっても、調べた住所をここに出す（見出しが住所のときは今までどおり） */}
            <span title={result.matchedAddress}>{result.addressKept && lotNumber ? where : `${m.name} ${town}`}</span>
            {shownParcel && <span className="chip">{shownParcel.sanko ? "市の地番参考図" : shownParcel.estimated ? "公図から推定した位置" : "登記所備付地図データを加工"}</span>}
          </div>
          {props.place && (
            // 地図で選んだ場所を覚えた・覚えた場所で出した（この端末の中だけ）。見出しは選んだ地点の町名のまま（確かめられていない住所を
            // 正確な住所のように見せない）。住所が番地・号まで見つかっていて、近くを選び直したときだけ、その住所を上の行に出す（addressKept）
            <p className="picked-note">
              <span>
                {props.place.kind === "saved"
                  ? `「${props.place.q}」の場所として、この端末に覚えました。次からすぐこの場所を出します。`
                  : `「${props.place.q}」は、前に地図で選んだ場所${props.place.at !== undefined ? `（${placeDate(props.place.at)}）` : ""}で出しています。`}
              </span>
              <button type="button" className="link" onClick={() => props.onForgetPlace(props.place!)}>
                {props.place.kind === "saved" ? "取り消す" : "住所で探し直す"}
              </button>
            </p>
          )}
          <div className="big-num">
            {lotNumber ? (
              <>
                <span className="label">地番</span>
                {/* data-focus-home：キーボードで調べた・「物件のカルテへ」・重ねた画面を閉じたあとに、フォーカスを戻す所 */}
                <h2 className="num" tabIndex={-1} data-focus-home title={`${kuikiLabel(lotParcel!.kuiki)} ${chibanLabel(lotParcel!.chibanRaw)}`}>
                  {lotNumber}
                </h2>
              </>
            ) : (
              <h2 className="addr" tabIndex={-1} data-focus-home>
                {`${where}${placeSuffix(result, query)}`}
              </h2>
            )}
            <span className="acts">
              <button type="button" className="btn ghost icon" onClick={copyAddress} aria-label={copyAddressName} title={`${copyAddressName}（地図の住所検索に貼る）`}>
                <Copy size={17} />
              </button>
              <button type="button" className="btn ghost icon" aria-pressed={props.favorite} onClick={() => props.onFavorite(itemOf(query, result, props.place?.at))} aria-label={props.favorite ? "お気に入りから外す" : "お気に入りに保存"} title={props.favorite ? "お気に入りから外す" : "お気に入りに保存"}>
                <Star size={17} fill={props.favorite ? "currentColor" : "none"} />
              </button>
              <button type="button" className="btn ghost icon" onClick={askCopy} aria-label="結果をコピー" title="結果をコピー（メール・チャットに貼る）">
                <Share2 size={17} />
              </button>
            </span>
          </div>
          <div className="facts">
            {areaText && (
              <span>
                <b>{areaText}</b>㎡
              </span>
            )}
            {tsuboText && (
              <span>
                <b>{tsuboText}</b>坪
              </span>
            )}
            {corners && (
              <span title="地図データの筆の形から数えた目安（はっきり曲がる角の数）">
                辺の数 <b>{corners}</b>
              </span>
            )}
            {neighbors !== undefined && (
              <span>
                隣地 <b>{neighbors}</b>筆
              </span>
            )}
            {refLot && <span className="chip gold">住所の地点の筆 {refLot}（参考）</span>}
            {result.addressKept && lotNumber && <span className="chip gold">地図で選んだ筆</span>}
            {data.parcels.status === "loading" && (
              <span>
                <Wait state={data.parcels} text="筆を読み込んでいます…" />
              </span>
            )}
          </div>
          <PlaceNoteList notes={notes} />
        </div>
        {/* 名前は見えている字から（声で「調査の進み具合」と言って押せるよう。前は aria-label で字と違っていた。A11Y-11） */}
        <button ref={statusRef} type="button" className="desk-status" onClick={() => setOverlay("triage")}>
          <Ring done={doneN} total={data.triage.actions.length} />
          <span className="block min-w-0">
            <span className="block text-[13px]">
              調査の進み具合{" "}
              <b className="num">
                {doneN} / {data.triage.actions.length}
              </b>
              {/* 読み込み中の項目（オフラインで待っている間は、地図の上の帯と同じ一言。つながると続きを読む） */}
              {data.triage.pending.length > 0 && <span className="hint ml-2">{offline ? OFFLINE_WAIT : `読み込み中：${itemList(data.triage.pending.slice(0, 2))}`}</span>}
            </span>
            <span className="chips">
              <span className={`chip ${warns ? "warn" : unread ? "" : "ok"}`}>
                要注意 {!warns && unread ? "—" : warns}
                {!warns && unread && <span className="sr-only">（未確定）</span>}
              </span>
              <span className={`chip ${checks ? "gold" : unread ? "" : "ok"}`}>要確認 {checks}</span>
              {failedN > 0 && <span className="chip warn">読み込めず {failedN}</span>}
              <span className="chip info">次にやること {left}</span>
            </span>
            <span className="sr-only">。押すと要注意点と次にやることを開く</span>
          </span>
        </button>
        <div className="desk-pin" ref={pinRef} data-on={pinned ? "1" : undefined}>
          <div className="bar" inert={!pinned}>
            <nav className="tabs" aria-label="カルテの項目へ移る">
              {SECTIONS.map((s) => {
                const cur = section === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    className="tab"
                    aria-current={cur ? "true" : undefined}
                    title={s.name}
                    onClick={() => {
                      setNotesOpen(false);
                      ctx.go(s.key);
                    }}
                  >
                    <span className="ico" aria-hidden>
                      {s.ico}
                    </span>
                    {/* 名前は見えている字から（開いている項目は名前が見える。ほかはアイコンだけなので、読み上げの字だけ。A11Y-11） */}
                    {cur ? (
                      <>
                        <span className="name">{s.name}</span>
                        <span className="sr-only">（開いている項目）の先頭へ</span>
                      </>
                    ) : (
                      <span className="sr-only">{s.name}を開く</span>
                    )}
                  </button>
                );
              })}
            </nav>
            {notes.length > 0 && (
              <button
                ref={noteBtnRef}
                type="button"
                className={`chip ${notesWarn ? "warn" : "info"} note-chip`}
                aria-expanded={notesOpen}
                aria-controls="desk-pin-notes"
                aria-label={`物件の場所についての${notesWarn ? "注意" : "補足"} ${notes.length}件。押すとここで読める`}
                title={`物件の場所についての${notesWarn ? "注意" : "補足"}（押すとここで読める）`}
                onClick={() => setNotesOpen((v) => !v)}
              >
                {notesWarn ? <TriangleAlert size={13} aria-hidden /> : <Info size={13} aria-hidden />}
                <span className="word">{notesWarn ? "注意" : "補足"}</span>
                <span className="num">{notes.length}</span>
              </button>
            )}
            <button type="button" className="prog" onClick={() => setOverlay("triage")} aria-label={statusLabel} title="調査の進み具合（押すと要注意点と次にやることを開く）">
              <RingMini done={doneN} total={data.triage.actions.length} />
              <span className="num">
                {doneN}/{data.triage.actions.length}
              </span>
            </button>
          </div>
          {pinned && notesOpen && (
            <div
              id="desk-pin-notes"
              className="pin-notes"
              role="region"
              aria-label="物件の場所についての注意"
              onClick={(e) => {
                // 中のボタン（場所を直す・別の候補で探す など）を押したら閉じる
                if ((e.target as HTMLElement).closest("button")) setNotesOpen(false);
              }}
            >
              <PlaceNoteList notes={notes} />
            </div>
          )}
        </div>
        {/* 読めなかったデータ（コピー・書類の「読めなかったデータ」と同じ名前）と、それだけを読み直すボタン（進み具合の行の下） */}
        {data.triage.failed.length > 0 && (
          <div className="flex items-center gap-2 border-b border-[var(--line)] px-[18px] py-[7px] text-[12px] text-[var(--muted)]">
            {/* 新しい版が出た・ログインが切れたと分かったら、そう言う（ボタンは「ページを読み込み直す」になる） */}
            <span className="min-w-0 flex-1">
              読めなかった：{itemList(data.triage.failed)}
              {reloadNeeded && `。${reloadNeeded}`}
            </span>
            {/* どこで止まったかを見る（components/diag-sheet.tsx） */}
            <DiagLink tone="desk" />
            <RetryAllButton count={data.triage.failed.length} tone="desk" />
          </div>
        )}
        <div className="desk-sections" role="list">
          {SECTIONS.map((s) => {
            const open = section === s.key;
            return (
              <div key={s.key} id={`desk-sec-${s.key}`} className="desk-sec" data-open={open} role="listitem">
                <h3>
                  {/* 開くときは上の近道（ctx.go）と同じく、項目の先頭を帯の下へ送る（下の方で開くと金色の地図のボタンが画面の外に出ていた。R1）。閉じるときは動かさない */}
                  <button type="button" aria-expanded={open} aria-controls={`desk-secbody-${s.key}`} onClick={() => (open ? setSection(null) : ctx.go(s.key))}>
                    <span className="ico" aria-hidden>
                      {s.ico}
                    </span>
                    <span className="name">{s.name}</span>
                    <span className="sum">{sectionSummary(s.key, { result, data, statuses })}</span>
                    <ChevronRight size={16} className="arrow" aria-hidden />
                  </button>
                </h3>
                {open && (
                  <div id={`desk-secbody-${s.key}`} className="inner">
                    <SectionBody k={s.key} ctx={ctx} />
                  </div>
                )}
              </div>
            );
          })}
          <p className="desk-small px-1">表示される情報は参考です。建てられるか・接道を満たすかなどの判断はしません。重要事項説明などの最終確認は、必ず役所の窓口で行ってください。</p>
        </div>
      </div>
      <div className="foot">
        <button type="button" className="btn primary" onClick={() => ctx.openDocs(docKind)}>
          書類を作る
        </button>
        <button type="button" className="btn" onClick={addCompare}>
          比較に加える
        </button>
        <button type="button" className="btn" onClick={askCopy}>
          結果をコピー
        </button>
      </div>
    </main>
  );

  const title = `${where}${lotNumber ? ` ${lotNumber}` : ""}`;
  const overlays = (
    <>
      {overlay === "triage" && <TriageOverlay result={result} triage={data.triage} checklist={checklist} records={records} title={title} onClose={() => setOverlay(null)} onRecord={setRecordTopic} pid={pid} />}
      {overlay === "docs" && (
        <DocsOverlay
          kind={docKind}
          setKind={setDocKind}
          result={result}
          data={data}
          records={records}
          checklist={checklist}
          title={title}
          areaLine={lotAreaLine}
          onClose={() => setOverlay(null)}
          toast={toast}
        />
      )}
      {overlay === "copy" && (
        <Overlay narrow title="結果をコピー" hint={data.triage.pending.length || data.triage.failed.length ? "読み込み中・読めなかったデータがあります" : "データがそろいました"} onClose={() => setOverlay(null)}>
          <UnreadCheck triage={data.triage} doing="コピー" />
          <div className="desk-btnrow">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setOverlay(null);
                void copyResult();
              }}
            >
              {data.triage.pending.length || data.triage.failed.length ? "このままコピー" : "コピー"}
            </button>
            <button type="button" className="btn" onClick={() => setOverlay(null)}>
              やめる
            </button>
          </div>
        </Overlay>
      )}
      {overlay === "deals" && (
        <Overlay title="取引事例" hint={`${m.name}・実際に売買された価格（町まで）`} onClose={() => setOverlay(null)}>
          <DealsBlock data={data} />
        </Overlay>
      )}
    </>
  );

  return (
    <>
      {karte}
      {centerEl && createPortal(overlays, centerEl)}
      {stageSlot &&
        mode === "3d" &&
        createPortal(
          <Stage3D
            result={result}
            data={data}
            view={view}
            neighbors={layers3d.parcels || section === "parcel"}
            picked={picked}
            hazard={hazPick}
            layers={{ parcels: layers3d.parcels, places: layers3d.places }}
            tod={props.tod}
            sun={props.sun}
            dist={props.dist}
            frame={props.frame}
            hidden={props.hide3d}
            motion={props.motion}
            reduced={props.reduced}
            plan={plan}
            lot={lotNumber}
            town={town}
            onEngine={props.onEngine}
            onFront={setModelFront}
            onLot={() => ctx.go("parcel")}
            onNeighbor={(key) => {
              const [kuiki, chiban] = key.split("|");
              togglePick({ kuiki, chiban });
              ctx.go("parcel");
            }}
            controlsRef={props.controlsRef}
            creditSlot={creditSlot}
          />,
          stageSlot,
        )}
      {/* 調査メモ（画面には出ない。印刷・PDF 保存の対象。画面の地図・3D は印刷しない） */}
      <PrintSheet
        result={result}
        zoning={data.zoning}
        parcels={data.parcels}
        roads={data.roads}
        hazard={data.hazard}
        building={data.building}
        landPrice={data.landPrice5}
        schools={data.schools}
        stations={data.stations}
        pois={data.pois}
        triage={data.triage}
        records={records}
        sender={sender}
        area={lotAreaLine}
        form
      />
      <BodyPortal>
        <RecordSheet
          open={!!recordTopic}
          topic={recordTopic}
          pid={pid}
          label={title}
          records={records}
          status={statuses.find((s) => s.topic === recordTopic)}
          road={{ links: result.links, contact: result.contact, city: m.name, unpublished: m.coverage === "none" || m.coverage === "outside" || m.coverage === "unknown", desktop: true }}
          hints={dataHints(data.zoning.status === "ok" ? data.zoning.zoning : undefined, data.roads.status === "ok" ? data.roads.roads : undefined)}
          actions={data.triage.actions}
          checklist={checklist}
          sides={roadSides(front, plan.status === "ok" ? plan.roads : [])}
          onClose={() => setRecordTopic(null)}
          onChange={setRecords}
        />
      </BodyPortal>
    </>
  );
}

/** カルテをスクロールしたときに上に残す細い帯の高さ（app/desk.css の --pin-h と同じ） */
const PIN_H = 46;

type PlaceNote = { warn?: boolean; body: ReactNode };

/** 物件の場所の確かさで注意がいるとき（スマホの物件の画面の PlaceNote と同じ場合分け）。見出しの下と、スクロール中の細い帯から開く所の 2 か所に出す */
function placeNotes({ query, result, data, onPick, onPickPoint, onFix, onLiteral, lot, onShowLot }: { query: string; result: Ok; data: ReturnType<typeof useProperty>; onPick: (a: string) => void; onPickPoint?: (lat: number, lng: number) => void; onFix: () => void; onLiteral?: (fix: AddressFix) => void; lot?: ReturnType<typeof useLotFollow>; onShowLot?: (result: Ok) => void }): PlaceNote[] {
  const { approximate, picked, parcel, parcelMiss } = result;
  const notes: PlaceNote[] = [];
  const mini = (label: string, run: () => void) => (
    // tap44：iPad で押せる所を上下に広げる（app/desk.css。PC-07）
    <button key={label} type="button" className="mini tap44" onClick={run}>
      {label}
    </button>
  );
  if (result.fix)
    notes.push({
      body: (
        <>
          「{result.fix.from}」を「{result.fix.to}」として表示しています。
          {onLiteral && mini("入れたとおりに探す", () => onLiteral(result.fix!))}
        </>
      ),
    });
  // 筆を探すのが遅い住所（住所の地点を先に出した）：探している・見つかった（「筆で表示する」）・見つからなかった
  const line = result.lotPending && lot ? lotFollowLine(result.lotPending.chiban, lot) : null;
  if (line) {
    const found = lot && lot !== "searching" && lot.status === "found" ? lot.result : undefined;
    notes.push({ body: <>{line.text}{found && onShowLot ? mini("筆で表示する", () => onShowLot(found)) : mini("場所を直す", onFix)}</> });
    return notes;
  }
  const off = !picked && !parcel && !approximate ? pointOffLot(data.parcels) : undefined;
  // 地図で選んだ地点（動かしたピン）の筆が、道路・水路の筆か隣地のとても多い筆（数mずれると前の道路の筆に乗る）
  const pickedLot = picked && data.parcels.status === "ok" ? data.parcels : undefined;
  const pickedOff = pickedLot ? pointOffLot(pickedLot) : undefined;
  const chibanArea = !/号$/.test(result.matchedAddress);
  const asChiban = chibanArea ? chibanQueryOf(query, /丁目/.test(result.town)) : undefined;
  // 住居表示のように読める入力（「元町1-3-1」）で、「号」まで見つかっていないとき：番地が地番の地域なら、同じ番号を地番で探すと
  // 筆が出る。勝手には探さず、押して探す入口を「場所を直す」より先に出す（住所の地点の筆が入力と同じ地番なら、そのことも言う）
  const refLot = !picked && !parcel && data.parcels.status === "ok" ? data.parcels.parcel.chibanRaw : undefined;
  const lotOffer = !picked && !parcel && !approximate ? lotSearchOffer(query, result.matchedAddress, result.town, refLot) : undefined;
  const offerBody = lotOffer && (
    <>
      {lotOffer.same && refLot ? `住所の地点の筆（${chibanLabel(refLot)}）は、入力の番地と同じ地番です（住居表示でない地域では、番地が地番のことが多い）。` : "番地が地番の地域なら、地番で探すと土地（筆）が出ます。"}
      {mini(`「${lotOffer.query}」で探す`, () => onPick(lotOffer.query))}
    </>
  );
  if (parcel && result.jukyoAlt) {
    const alt = displayAddress(result.jukyoAlt);
    notes.push({ body: <>入力の番地を登記の地番として探しました。住居表示の「{alt}」とは別の場所のことがあります。{mini(`住居表示「${alt}」で探す`, () => onPick(result.jukyoAlt!))}</> });
  } else if (parcelMiss) {
    notes.push({
      warn: true,
      body: (
        <>
          {parcelMiss.away ? "" : parcelMiss.reason === "not_found" ? `地番 ${parcelMiss.chiban} は見つかりません（${PARCEL_DATA.edition}の地図）。` : parcelMiss.reason === "no_map" ? "この地域は地番の地図データがありません。" : "地番の地図データを読み込めませんでした。"}
          {approximate && "町の中心を表示しています。"}
          {parcelMiss.away && (
            <span className="block">
              {awayNote(parcelMiss.chiban, parcelMiss.away)}
              {onPickPoint && mini(`その筆を見る（${parcelMiss.away.town}）`, () => onPickPoint(parcelMiss.away!.lat, parcelMiss.away!.lng))}
            </span>
          )}
          {!!parcelMiss.elsewhere?.length && (
            <span className="block">
              {elsewhereNote(parcelMiss.elsewhere)}
              {parcelMiss.elsewhere.slice(0, 3).map((e) => mini(`${e.label}の ${parcelMiss.chiban} を見る`, () => onPick(`地番 ${e.query}`)))}
            </span>
          )}
          {parcelMiss.similar.length > 0 && <span className="block">近い地番：{parcelMiss.similar.slice(0, 4).map((c) => mini(c, () => onPick(`地番 ${result.matchedAddress}${c}`)))}</span>}
        </>
      ),
    });
  } else if (result.miss) {
    const mm = result.miss;
    notes.push({ warn: true, body: <>入れた町名「{mm.typed}」は国土地理院の住所にありませんでした。{mm.kind === "city" ? `${mm.found}の中心` : `名前の近い別の町「${mm.found}」`}を出しています。{mini("場所を直す", onFix)}</> });
  } else if (approximate) {
    notes.push({ warn: true, body: <>番地が見つからず、町の中心を表示しています。地図で物件の場所を選ぶと、地番・建物が出ます。{mini("場所を直す", onFix)}</> });
  } else if (off && (off === "large" || chibanArea)) {
    notes.push({
      warn: true,
      body: (
        <>
          {off === "large" && data.parcels.status === "ok" ? `住所の地点の筆（${chibanLabel(data.parcels.parcel.chibanRaw)}）は隣地が${registryNeighbors(data.parcels).length}筆あり、道路など物件の外の土地の可能性があります。` : `住所の地点が${off}の上です。`}
          {chibanArea ? "番地が地番の地域なら、地番で探すと土地（筆）が出ます。" : "地図のピンを建物の位置へ動かすと、物件の土地の地番が出ます。"}
          {asChiban && mini(`「${asChiban}」で探す`, () => onPick(asChiban))}
          {/* 住居表示（号まで）の住所：ピンを動かす入口を、この注意の中にも（前は押せる所が無かった。PC-19） */}
          {!chibanArea && mini("場所を直す", onFix)}
        </>
      ),
    });
  } else if (!picked && !parcel && partialMatch(query, result.matchedAddress)) {
    // 地番の枝番が合っていないとき（同じ番地でも枝番の違う土地は離れていることがある）は、はっきり知らせる
    if (branchUnmatched(query, result.matchedAddress))
      notes.push({ warn: true, body: <>入力の地番の枝番は国土地理院の住所のデータに無いため、「{displayAddress(result.matchedAddress)}」の代表の地点を出しています。同じ番地でも、枝番の違う土地は離れた所にあることがあります。公図などで場所を確かめてください。{offerBody}{mini("場所を直す", onFix)}</> });
    else notes.push({ body: <>入力の最後の番号（号など）は国土地理院の住所のデータに無いため、「{displayAddress(result.matchedAddress)}」の代表の地点を出しています。{offerBody}{mini("場所を直す", onFix)}</> });
  } else if (lotOffer?.same) {
    // 番地まで見つかっていて、住所の地点の筆が入力と同じ地番（番地が地番の地域らしい）：地番で探すと、物件の筆として面積・隣地も出る
    notes.push({ body: offerBody });
  } else if (pickedLot && pickedOff) {
    // 面積・隣地・地番の見出しは出していない（住所の地点の筆と同じ扱い）。本当に大きな土地のときは「この筆で進める」（この端末に覚える）
    notes.push({
      warn: true,
      body: (
        <>
          {pickedOff === "large"
            ? `選んだ地点の筆（${chibanLabel(pickedLot.parcel.chibanRaw)}）は隣地が${registryNeighbors(pickedLot).length}筆あり、道路など物件の外の土地の可能性があります。面積・隣地は出していません。建物の上を選び直してください。`
            : `選んだ地点は、地図データでは${pickedOff}の筆の上です。建物の上を選び直すと、物件の土地の地番が出ます。`}
          {mini("場所を直す", onFix)}
          {pickedOff === "large" && mini("この筆で進める", () => setLotOk(lotOkKey(pickedLot.parcel), true))}
        </>
      ),
    });
  } else if (pickedLot?.accepted) {
    notes.push({
      body: (
        <>
          選んだ地点の筆（{chibanLabel(pickedLot.parcel.chibanRaw)}）は隣地が{registryNeighbors(pickedLot).length}筆ありますが、物件の筆として進めています（この端末に覚えました）。
          {mini("取り消す", () => setLotOk(lotOkKey(pickedLot.parcel), false))}
        </>
      ),
    });
  } else if (picked && !parcel) {
    // 住所で調べた物件の場所を選び直したとき（addressKept）は、住所は調べたもののまま
    notes.push({ body: result.addressKept ? "住所で調べた物件の場所を、地図で選び直した地点です。" : "地図で選んだ地点です（番地は分からないので町名まで）。" });
  }
  const sp = data.parcels.status === "ok" ? data.parcels.parcel : undefined;
  if (sp?.estimated) notes.push({ warn: true, body: estimatedBanner(sp.estimated, result.municipality.codes) });
  if (sp?.sanko) notes.push({ warn: true, body: "この筆の形は、市町村の地番参考図から作ったものです。登記所の地図とは違うことがあります。" });
  if (result.parcelOthers)
    notes.push({
      warn: true,
      body: (
        <>
          {sp ? altsNote(registryChiban(sp.chibanRaw), result.parcelOthers, !!result.parcelUnsure) : `同じ地番の筆がほかに${result.parcelOthers}件あります（小字違いなど）。`}
          {onPickPoint && result.parcelAlts?.slice(0, 4).map((a) => mini(`${a.label ? `${a.label}の筆を見る` : "もう一方を見る"}（${awayLabel(result, a)}）`, () => onPickPoint(a.lat, a.lng)))}
        </>
      ),
    });
  if (sp?.overlaps?.length) notes.push({ warn: true, body: "要確認：地図データで筆が重なる所です。「筆・隣地」で候補の地番と確かめ方を見てください。" });
  return notes;
}

function PlaceNoteList({ notes }: { notes: PlaceNote[] }) {
  if (!notes.length) return null;
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {notes.map((n, i) => (
        <p key={i} className={`placenote${n.warn ? " warn" : ""}`}>
          {n.body}
        </p>
      ))}
    </div>
  );
}
