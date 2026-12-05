"use client";

// スマホの画面（紺の新しい見た目）。検索する前のホームは components/app/home.tsx。物件の画面は、いちばん奥に街の模型
// （components/app/property-scene.tsx・property-3d.ts）、その上に地番の見出しと、すりガラスのシート（6つのタブの切り替えと、
// タブごとの中身 components/app/r-*.tsx）。下のメニューのページ
// （履歴・お気に入り・書類・出力・その他）は components/app/tab-pages.tsx、見つからない・候補・未対応は components/app/pages.tsx。
// 幅393ptの絵の寸法で描き、画面の幅に合わせて拡大・縮小する（components/app/zoom.ts）。下から出す画面（シート）は拡大・縮小しない
import {
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Hand,
  Maximize2,
  FileText,
  Landmark,
  Info,
  LoaderCircle,
  Pencil,
  Phone,
  Receipt,
  Route,
  Share2,
  Store,
  TriangleAlert,
  Waves,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { createPortal, flushSync } from "react-dom";
import {
  favoriteKey,
  removeFavorite,
  restoreFavorite,
  toggleFavoriteChecked,
  type FavoriteItem,
} from "@/lib/favorites";
import { historyKey, type HistoryItem } from "@/lib/history";
import { webglAvailable } from "@/lib/map-style";
import { OFFLINE_NOTE, useOffline } from "../use-offline";
import { propertyIdOf } from "@/lib/property-id";
import {
  loadRecords,
  recordsDoneCount,
  RECORDS_EVENT,
  type PropertyRecords,
  type RecordTopic,
} from "@/lib/records";
import {
  latestResume,
  dropResumeRecordSheet,
  loadResume,
  saveResume,
  type Resume,
} from "@/lib/resume";
import type { AddressFix, LookupResult } from "@/lib/roadmap";
import { branchUnmatched, partialMatch } from "@/lib/roadmap/geocode";
import { groupHazardMaps, hazardMapName, KASANERU_NAME, WAGAMACHI_NAME, wagamachiUrl } from "@/lib/roadmap/hazard";
import {
  isLotChiban,
  chibanLabel,
  chibanQueryOf,
  lotSearchOffer,
  estimatedBanner,
  pointName,
  registryChiban,
  type Neighbor,
} from "@/lib/roadmap/parcel";
import { PARCEL_DATA } from "@/lib/roadmap/parcel-data";
import { altsNote, awayLabel, awayNote, elsewhereNote } from "@/lib/roadmap/parcel-sub";
import { buildReport, type ReportDetail } from "@/lib/app/report";
import { docText } from "@/lib/app/doc";
import { inquiryDeptOf, inquiryInputOf, inquiryLead } from "@/lib/app/inquiry-template";
import { lotOkKey, setLotOk } from "@/lib/app/lot-ok";
import { useAutoRetry } from "@/lib/app/reload";
import { itemList, searchFailNow } from "@/lib/app/load-words";
import { RetryAllButton, useReloadNeeded } from "../retry-button";
import { reloadKeepingSearch } from "@/lib/app/pending-search";
import { DiagSheet, useDiagOpen } from "../diag-sheet";
import { checkBuild, notePart } from "@/lib/diag";
import { announce, shownMessage, useLoadAnnouncer } from "@/lib/app/announce";
import { LiveRegion } from "../live-region";
import { placeDate, placeOf, plainPoint, unmovedPlace } from "@/lib/app/picked-places";
import { parcelDoc } from "@/lib/app/parcel-doc";
import { publishDocStatus } from "@/lib/app/doc-status";
import { dataHints, roadSides } from "@/lib/app/todo";
import { confirmedItems } from "@/lib/app/confirmed";
import { useSender } from "@/lib/sender";
import { buildDraft } from "@/lib/draft";
import { parcelAreaM2, tsuboNum } from "@/lib/app/area";
import { DraftSheet } from "../draft-sheet";
import { FullMap } from "../full-map";
import { GuideMapSheet } from "../guide-map";
import { LocationPicker } from "../location-picker";
import {
  pointOffLot,
  pickKey,
  registryNeighbors,
  type ParcelPick,
} from "../parcel-card";
import { PrintSheet } from "../print-sheet";
import { copyHasLot, copyText, loaded } from "../result-view";
import { useChecklist } from "../triage-sheet";
import { useCopy } from "../use-copy";
import { ActionBar, type BarAction } from "./action-bar";
import { hazardMapKind, noteMapOpen, roadMapKind, useMapOpened } from "@/lib/app/map-visit";
// 前回開いていたシートを戻す期限（公式道路図・電話から戻ったときのため。それより古ければタブとスクロール位置だけ）。確認の記録の
// シートも同じ書き方・同じ時間で戻す（lib/app/record-resume.ts。PC と同じ）
import { docSheetName, recordSheetName, REPORT_SHEET, RESUME_SHEET_MS, resumeRecordTopic, resumeSheetName, TODO_SHEET } from "@/lib/app/record-resume";
import {
  MapAppsSheet,
  pickSections,
  REPORT_SECTIONS,
  ReportSheet,
  type DocStatus,
  type SectionKey,
} from "./app-sheets";
import { DetailSheet } from "./detail-sheets";
import { ART_W, BottomNav, ZOOM, type NavKey } from "./frame";
import { type DocKind } from "./doc-kinds";
import { DocSheet, InquirySheet, MemoSheet } from "./doc-sheets";
import { DocsBackdrop, DocsPage, docsPhoto, docsTop } from "./docs";
import {
  FavoritesBackdrop,
  FavoritesPage,
  favoritesPhoto,
  favoritesTop,
  UndoToast,
} from "./favorites";
import { flightReady, prefetchFlight, SPACE_BACKGROUND } from "./flight-space";
import { afterFirst, afterLoadIdle, searchBusy, setSearchBusy, slowLink, stopOnSearch } from "@/lib/app/idle";
import { DESKTOP_QUERY } from "@/lib/use-desktop";
import { PREF_VIEW, prefOfLabel } from "./flight-wait";
import { isSeen, landAtOnce, seenBefore, shouldFly, type SeenBefore } from "./flight-plan";
import type { FlightTarget } from "./globe-flight";
import type GlobeFlightView from "./globe-flight";
import { HOME_PHOTO_EVENT, homeTop } from "./home-photo";
import { AppMenu, MENU_TOP, type MenuPage } from "./app-menu";
import {
  HomeBackdrop,
  HomeScreen,
  LIGHT_GLASS,
  PAGE,
  SKY,
  useScreenHeight,
  VT,
  type HomeMessage,
} from "./home";
import { setMotionSetting, useMotionSetting } from "./motion";
import {
  AppCitiesSheet,
  AppHelpSheet,
  AppSourcesSheet,
  StorageSheet,
} from "./info";
import { InstallSheet, useStandalone } from "./install";
import { useFixedScreen } from "./no-bounce";
import { RecordSheet } from "./record-sheet";
import { TodoSheet } from "./todo-sheet";
import { setLandingSource } from "./flight-handoff";
import { SenderInline, SenderSheet } from "./sender-editor";
import { TemplatesSheet } from "./template-editor";
import { SitePhotosSheet, useSitePhotos } from "./site-photos";
import { Expand } from "./research";
import { SKY_EVENT, skyTop, useShrink, useSkyClock } from "./sky";
import { FavStar } from "./star";
import { topicStatuses } from "./status";
import { markNewsSeen, NewsSheet, useUnreadNews } from "./news";
import { NotOkPage } from "./pages";
import { AroundTab } from "./r-around";
import { areaLabel, BasicTab } from "./r-basic";
import { HazardTab } from "./r-hazard";
import { LawTab } from "./r-law";
import { PriceTab } from "./r-price";
import { RoadTab } from "./r-road";
import { BAND_TOP, displayAddress, WARN } from "./r-ui";
import { sceneTop, type PropertyScene, type FreeLayers } from "./property-3d";
import { PropertyBackdrop, propertyPartNow } from "./property-scene";
import { NeighborPlanSkeleton, NeighborPlanView, useNeighborPlan } from "./neighbor-plan";
import { BigModel } from "./big-model";
import {
  FixNote,
  HeroChip,
  PlaceBanner,
  PropertyHero,
  tabNeighbors,
  tabOf,
  TABS,
  TabSegments,
  TAB_PANEL_ID,
  tabId,
  type TabKey,
} from "./result-head";
import { GPill, PILL_HIT } from "./g-ui";
import { AccountPage, TabBanner } from "./tab-pages";
import { HistoryBackdrop, HistoryPage, historyPhoto, historyTop, HistoryUndoToast, type HistorySnapshot } from "./history";
import { LaunchIntro } from "./launch";
import { FilmIntro } from "./film-intro";
import { propertyCount, removedText } from "@/lib/app/history-view";
import {
  SHEET_KINDS,
  type FrontRoad,
  type HazardPick,
  type MapOpen,
  type SheetKind,
  type TabProps,
} from "./types";
import { reducedMotion } from "./tokens";
import { useProperty, type Ok, type PropertyData } from "./use-property";
import { clearShell, fitNames, nameShell, scrollArea } from "./vt";
import { statusBarColor } from "@/lib/app/status-bar";
import { applyAppZoom } from "./zoom";
import { revealTarget } from "./road-reveal";
import { placeLine } from "@/lib/app/place-line";
import { lotFollowLine, useLotFollow } from "./use-lot-follow";
import { BackContext, useBackLayer } from "./back-layer";
import { backStack } from "@/lib/app/back-stack";

/** literal：書き間違いを直した住所を、入れたとおりに探し直した（そのときの直し） */
/** 地図で選んだ場所を、入れた住所・地番 q の場所として覚えた（saved）か、覚えた場所で出した（recalled）。lib/app/picked-places.ts */
type PlaceMemo = { q: string; at?: number; kind: "saved" | "recalled" };
type Shown = { query: string; result: LookupResult; literal?: AddressFix; place?: PlaceMemo };

const noop = () => () => {};
/** 下から出す画面は document.body に出す（拡大・縮小している枠の外に置く） */
function Portal({ children }: { children: ReactNode }) {
  const client = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return client
    ? createPortal(<div className="theme-navy">{children}</div>, document.body)
    : null;
}

export type MobileAppProps = {
  shown: Shown | null;
  input: string;
  setInput: (v: string) => void;
  loading: boolean;
  error: string | null;
  history: HistoryItem[];
  favorites: FavoriteItem[];
  setFavorites: (f: FavoriteItem[]) => void;
  onSearch: () => void;
  /** 字を渡して調べる（画面が動き出す前に「検索」を押したとき。検索欄の state を待たない） */
  onSearchText: (q: string) => void;
  onPickAddress: (address: string) => void;
  /** 書き間違いを直して出した住所を、直さずに入れたとおりに探す */
  onLiteral?: (fix: AddressFix) => void;
  /**
   * how：fix は場所を直す操作で地図から選んだ（「場所を直す」の地図・拡大した地図で物件のピンを動かした。いまの住所の場所の直しとして覚える）。
   * plain は地図で選んだのではない地点（「その筆を見る」など。覚えない）。無しは、地図をタップして選んだだけ
   */
  onPickPoint: (lat: number, lng: number, how?: "fix" | "plain") => void;
  /** 覚えた物件の場所を消す（覚えた場所で出していたときは、住所・地番で探し直す） */
  onForgetPlace: (place: PlaceMemo) => void;
  /** 住所の地点を先に出したあとに見つかった筆で出し直す（「筆で表示する」。lib/roadmap/lot-follow.ts） */
  onShowLot: (result: Ok) => void;
  onPickHistory: (h: HistoryItem) => void;
  /** 調べている途中の検索を止める（ページから開いた物件を調べている間に、「戻る」でそのページを離れたとき） */
  onCancelSearch: () => void;
  /** 履歴から消す（行・期間）。端末に保存できたかを返す */
  onRemoveHistory: (items: HistoryItem[]) => boolean;
  /** 消した履歴を元に戻す */
  onRestoreHistory: (items: HistoryItem[]) => void;
  /** 調査記録を読み込んだあと（履歴・お気に入りを端末から読み直す） */
  onReloadStores: () => void;
  onHome: () => void;
};

type AppSheet = "help" | "cities" | "sources" | "install" | "storage" | "sender" | "templates" | null;

/** ホームの最近の検索 ⇄ 履歴のつながる動き（morphTo）で、行・板・検索欄のほかに名前を付ける所（ロゴの帯・ページの名前） */
const MORPH_SHELL: ReadonlySet<string> = new Set(["app-brand", "page-title"]);

const NAV_KEYS: readonly NavKey[] = ["home", "history", "favorites", "docs", "account"];
/** 「戻る」の項目に書いたページの名前（無い・知らない名前はホーム＝検索の画面） */
const navOf = (p: string | undefined): NavKey => (NAV_KEYS as readonly string[]).includes(p ?? "") ? (p as NavKey) : "home";

export function MobileApp(props: MobileAppProps) {
  const {
    shown,
    input,
    setInput,
    loading,
    error,
    history,
    favorites,
    setFavorites,
    onSearch,
    onPickHistory,
    onPickPoint,
  } = props;
  const [page, setPage] = useState<NavKey>("home");
  const [sheet, setSheet] = useState<AppSheet>(null);
  // 通信の診断のシート（メニューの上に重ねて開く。開いている間、メニューは Esc をシートに任せる）
  const diagOpen = useDiagOpen();
  // 画面読み上げへのお知らせ（lib/app/announce.ts）：結果を出した・調べられなかった（スマホの一言の帯は読み上げの領域ではないので、ここで言う）
  useEffect(() => {
    if (shown) announce(shownMessage(displayAddress(shown.query), shown.query, shown.result, false));
  }, [shown]);
  // オフラインで調べられなかったあと、つながったら「オフラインです」と言わない（lib/app/load-words.ts の searchFailNow。確かめ 8 の L5）
  const offline = useOffline();
  const failNow = searchFailNow(error, offline);
  useEffect(() => {
    if (failNow) announce(failNow);
  }, [failNow]);
  const [picker, setPicker] = useState<{
    /** zoom・name：見つからなかった住所の市区町村・都道府県を出して開く（物件の場所ではない） */
    start?: { lat: number; lng: number; zoom?: number; name?: string };
    /** 現在地から開いたとき（青い点） */
    here?: { lat: number; lng: number; accuracy?: number };
    busy?: boolean;
  } | null>(null);
  // 現在地を取っている間（ホームの検索欄の「現在地」）
  const [locating, setLocating] = useState(false);
  // 現在地を取りに行った回（「戻る」でやめたあとに位置が届いても、地図を開かない）
  const locateId = useRef(0);
  // 地図で選んで読んでいる間（読み終わったら地図を閉じ、板が結果の帯につながる）
  const sawLoading = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  // 物件の「レポートを作成」（書類・出力）。下のメニューの「書類・出力」からも開く
  const [report, setReport] = useState(false);
  const [news, setNews] = useState(false);
  // ホームの右上のメニュー（≡）
  const [menu, setMenu] = useState(false);
  // 動きの演出（≡ の「動きの演出」。端末の「視差効果を減らす」がオンなら出さない）
  const motionOn = useMotionSetting();
  // 検索したときの「地球から土地までズーム」。flight は飛んでいる間だけ。降りる先は調べ終わった結果から（flightTarget）
  const [flight, setFlight] = useState<{ key: number; label: string } | null>(
    null,
  );
  const [flightTarget, setFlightTarget] = useState<FlightTarget>(null);
  const flightFrom = useRef<unknown>(undefined);
  // 飛び始めた時と、そのときの履歴（調べ終わったとき、前に調べた物件だった・調べるのに長くかかったら、降りずにすぐ物件へ。flight-plan.ts）
  const flightStart = useRef<{ at: number; before: SeenBefore }>({ at: 0, before: { pids: new Set(), keys: new Set() } });
  // 履歴のページから物件を開いたとき：物件の画面から戻る先を履歴にする（backTo）。開いたときの履歴の絞り込み・並べ方・位置（histSnap）は、
  // 戻ったときに HistoryPage へ渡して元に戻す（histRestore）。調べている間は、押した行に「調べています」を出す（opening）。
  // 下のメニューなどで、ほかのページへ自分で移ったら、戻る先は消す
  const backTo = useRef<"history" | null>(null);
  const [fromHistory, setFromHistory] = useState(false);
  const histSnap = useRef<HistorySnapshot | null>(null);
  const [histRestore, setHistRestore] = useState<HistorySnapshot | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  // 書類・出力などのページから、ほかの物件のレポートを開こうとして調べている物件（historyKey。その行に「調べています」）
  const [docsOpening, setDocsOpening] = useState<string | null>(null);
  /** 物件の画面の戻るボタンの読み上げの名前 */
  const backLabel = fromHistory ? "履歴に戻る" : "ホームに戻る";
  /** 戻る先（履歴）を消す */
  const forgetBack = () => {
    backTo.current = null;
    histSnap.current = null;
    setFromHistory(false);
  };
  // 地球の演出が消え始めた（宇宙の背景も一緒に消す）
  const [leaving, setLeaving] = useState(false);
  // 降りたあと、物件の画面がふわっと出る間
  const [arrive, setArrive] = useState(false);
  // 地球から降りずに調べた（前に調べた物件・通信が弱いとき）：結果が出たら、物件の画面をふわっと出す（動きの演出がオンのとき）
  const arriveNext = useRef(false);
  // お気に入りから外した物件（下に「元に戻す」を出す。index は外す前の位置、key は出し直すための印）
  const [undo, setUndo] = useState<{
    item: FavoriteItem;
    index: number;
    key: number;
  } | null>(null);
  // 履歴から消した物件（下に「元に戻す」を出す。続けて消したら足していき、まとめて戻す。key は出し直すための印）
  const [histUndo, setHistUndo] = useState<{
    items: HistoryItem[];
    key: number;
  } | null>(null);
  // お気に入りの「すべて見る」を開いているか（ほかのページへ行ったら閉じる。下のメニューのお気に入りをもう一度押しても閉じる）
  const [favAll, setFavAll] = useState(false);
  // 横向きのスマホ（画面の高さ 500px 未満）で、物件の画面を下へ読んでいる間は、下のメニューをしまう（上へ戻す・いちばん上で出す）。
  // 背の低い画面では、模型・タブ・下の帯・下のメニューで中身がほとんど見えなかった
  const [navAway, setNavAway] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el || page !== "home" || !shown) return;
    let last = el.scrollTop;
    const onScroll = () => {
      const y = el.scrollTop;
      if (window.innerHeight >= 500 || y <= 4) setNavAway(false);
      else if (y > last + 6) setNavAway(true);
      else if (y < last - 6) setNavAway(false);
      last = y;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [page, shown]);
  // 端末の「戻る」（lib/app/back-stack.ts）：開いたものを上から閉じる。指で触った・キーを押したことを伝える（触らずに積んだ項目は
  // Chrome が「戻る」で飛ばすので、触った直後に開いたものだけ積む）
  const back = backStack();
  useEffect(() => {
    const touched = () => back.gesture();
    document.addEventListener("pointerdown", touched, true);
    document.addEventListener("keydown", touched, true);
    return () => {
      document.removeEventListener("pointerdown", touched, true);
      document.removeEventListener("keydown", touched, true);
    };
  }, [back]);
  useBackLayer(favAll, () => setFavAll(false), back);
  // 下のメニューのページ（履歴・お気に入り・書類・出力・その他）も「戻る」の項目にする。戻った・進んだ先の項目のページを出し、
  // 読み込み直したら、その項目のページを出し直す
  useEffect(() => {
    const snap = back.bindPage((p) => setPage(navOf(p)));
    if (snap.page) queueMicrotask(() => setPage(navOf(snap.page)));
    return () => {
      back.bindPage(null);
    };
  }, [back]);
  useEffect(() => {
    back.pageChanged(page === "home" ? undefined : page);
  }, [back, page]);
  // ページから物件を開いて、調べ終わった（調べられなかったときも、ページの項目を残すのをやめる）
  useEffect(() => {
    if (!loading) back.release();
  }, [back, loading]);
  const unread = useUnreadNews();
  const standalone = useStandalone();
  // 中身が画面に収まっていても、スワイプで画面全体が動かないようにする
  useFixedScreen();
  // 時間連動の空（1分ごとに入れ直す）
  useSkyClock();
  // 書類・出力のタイルで選んだ書類（その物件の画面が出たら、すぐ開く）
  const [wanted, setWanted] = useState<{ kind: DocKind; key: string } | null>(
    null,
  );
  const wantedDone = useCallback(() => setWanted(null), []);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // 下部操作バーの置き場（物件の画面が中身を入れる。拡大・縮小する枠の外に置く）
  const [barSlot, setBarSlot] = useState<HTMLDivElement | null>(null);
  // 物件の画面の街の模型の置き場（中身の後ろ。物件の画面が中身を入れる）
  const [sceneSlot, setSceneSlot] = useState<HTMLDivElement | null>(null);
  // 開発中の再マウントで <html> の style が消えたときのため、拡大率をもう一度入れる
  useLayoutEffect(() => applyAppZoom(), []);
  // 自分で document.body に出す部品（重説の下書き・案内図）も紺の色にする（PC はこの画面を使わないので金色のまま）
  useEffect(() => {
    document.body.classList.add("theme-navy");
    return () => document.body.classList.remove("theme-navy");
  }, []);

  // 新しく調べたら、ホーム（物件の画面）のいちばん上へ
  const resultKey = shown
    ? `${shown.query}|${shown.result.status}|${"lat" in shown.result ? `${shown.result.lat},${shown.result.lng}` : ""}`
    : "";
  useEffect(() => {
    // 出すページは、いまの「戻る」の項目のもの（新しく調べた物件の項目はホーム。「戻る」で履歴などのページの項目へ戻ったときは、そのページ）
    const landed = navOf(back.current().page);
    // 履歴から開いた物件から戻った（物件の画面が閉じた・下にあった物件に替わって履歴の項目に戻った）ときは、出たときの履歴へ戻る
    // （絞り込み・位置は HistoryPage が戻す）。戻る先も消す（前は、下にあった物件に替わったときは消さず、その物件の戻るボタンが
    // 「履歴に戻る」のまま、押すとホームへ行っていた）。新しく調べた物件の項目はホームなので、ここには来ない
    if (backTo.current === "history" && (!resultKey || landed !== "home")) {
      const snap = histSnap.current;
      backTo.current = null;
      histSnap.current = null;
      queueMicrotask(() => {
        if (landed === "history") setHistRestore(snap);
        setFromHistory(false);
        setPage(landed);
      });
      return;
    }
    queueMicrotask(() => setPage(landed));
    scroller.current?.scrollTo(0, 0);
    if (resultKey && arriveNext.current) {
      arriveNext.current = false;
      queueMicrotask(() => setArrive(true));
      const t = window.setTimeout(() => setArrive(false), ARRIVE_MS);
      return () => clearTimeout(t);
    }
  }, [resultKey, back]);
  // 物件の画面の上にページを開いて「戻る」（検索のタブ）で物件へ戻ったら、開く前の位置へ（前はいちばん上へ戻っていた）
  const propTop = useRef({ key: "", top: 0 });
  useEffect(() => {
    const sc = scroller.current;
    if (!sc || page !== "home" || !resultKey) return;
    const save = () => {
      propTop.current = { key: resultKey, top: sc.scrollTop };
    };
    sc.addEventListener("scroll", save, { passive: true });
    return () => sc.removeEventListener("scroll", save);
  }, [page, resultKey]);
  useLayoutEffect(() => {
    const sc = scroller.current;
    const t = propTop.current;
    if (sc && page === "home" && resultKey && t.key === resultKey && t.top > 0) sc.scrollTo(0, t.top);
    // ページが変わったときだけ（resultKey は見ない。新しく調べた物件は、上の効果がいちばん上へ送る）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  // 物件を開けなかったら（見つからない等）、頼まれていたレポートも開かない
  const status = shown?.result.status;
  useEffect(() => {
    if (!status) return;
    queueMicrotask(() => {
      if (status !== "ok") {
        setReport(false);
        setWanted(null);
      }
    });
  }, [status, resultKey]);
  // 調べられなかった（通信の失敗など）ときも、頼まれていたレポートは開かない（次に調べた物件で急に開かないように）
  useEffect(() => {
    if (error)
      queueMicrotask(() => {
        setReport(false);
        setWanted(null);
      });
  }, [error]);

  const go = useCallback((p: NavKey) => {
    setPage(p);
    scroller.current?.scrollTo(0, 0);
  }, []);
  // ホームの最近の検索 ⇄ 履歴のつながる動きの間（両方のページの行・見出し・検索欄に同じ名前が付く。home.tsx の VT）
  const [morph, setMorph] = useState(false);
  /**
   * ホームの最近の検索 ⇄ 履歴を、つながる動きで行き来する（View Transitions）：最近の3件の行・見出し・検索欄は、
   * 相手のページの同じ物件の行・見出し・欄へ滑って形を変え、ほかはふわっと入れ替わる（app/globals.css の .vt-recent）。
   * 対応していない端末と、動きを減らす設定では、そのまま切り替える
   */
  const morphTo = (p: NavKey) => {
    if (typeof document.startViewTransition !== "function" || reducedMotion()) {
      go(p);
      return;
    }
    // 名前は動きの間だけ付ける（今の画面に付けてから、切り替える）。履歴は、いちばん上のいつもの形で開く
    setHistRestore(null);
    flushSync(() => setMorph(true));
    // 画面に収まっていない行・板・欄は名前を外す（スクロールで隠れていた所から飛んだり、下のメニューの上を通ったりしないように。
    // 今日の行が多くて縦に長い板は、見えている所で切って滑らせる。components/app/vt.ts）
    const sc = scroller.current;
    const unclip = sc ? fitNames(sc, scrollArea(sc), [VT.card]) : () => {};
    // ロゴの帯は止めたまま、ページの名前は入れ替える（ページの切り替えと同じ。tabTo）
    const shell = sc ? nameShell(sc, scrollArea(sc), MORPH_SHELL) : new Set<string>();
    let unclipNew = () => {};
    const html = document.documentElement;
    // 向き（履歴へは上へ、ホームへは下へ。行の動き出す順を変える）
    const dir = p === "history" ? "vt-up" : "vt-down";
    html.classList.add("vt-recent", dir);
    const t = document.startViewTransition(() => {
      flushSync(() => setPage(p));
      scroller.current?.scrollTo(0, 0);
      const next = scroller.current;
      if (next) {
        unclipNew = fitNames(next, scrollArea(next), [VT.card]);
        nameShell(next, scrollArea(next), shell);
      }
    });
    const done = () => {
      unclip();
      unclipNew();
      clearShell(scroller.current, shell);
      html.classList.remove("vt-recent", dir);
      setMorph(false);
    };
    // 動きが作れなかったときも、切り替えはそのまま（失敗を画面のエラーにしない）
    t.finished.then(done, done);
    t.ready.catch(() => {});
  };

  /** ページの上の帯・名前・検索欄のうち、そのページ（いまの開き方）にあるもの（tabTo で名前を付ける所） */
  const shellOf = (k: NavKey): Set<string> => {
    const home = k === "home" && !shown;
    const fav = k === "favorites" && !favAll;
    const s = new Set<string>();
    if (home || fav || k === "history" || k === "docs") {
      s.add("app-brand");
      s.add("page-title");
    }
    if (home || fav || k === "history") s.add("vt-search");
    return s;
  };
  /**
   * 下のメニューでページを切り替える（View Transitions）：ロゴの帯と下のメニューは止めたまま、ページの名前は前の名前が上へ抜けて
   * 次の名前が下から現れ、検索欄はすりガラスのまま字だけが入れ替わり、写真と中身はふわっと入れ替わる（中身はそれぞれのページの
   * 現れる動きで、上から順に浮き上がる。app/globals.css の .vt-tab）。下のメニューの線は、押した所へ滑る（.nav-mark）。
   * 同じページ・対応していない端末・動きを減らす設定では、そのまま切り替える（ページの現れる動きはそのまま）
   */
  const tabTo = (p: NavKey) => {
    const sc = scroller.current;
    if (p === page || typeof document.startViewTransition !== "function" || reducedMotion() || !sc) {
      go(p);
      return;
    }
    const html = document.documentElement;
    // 次のページにもあるものだけに名前を付ける（片方のページにしか無いものは、写真や中身と一緒にふわっと入れ替える。
    // 片方にしか無いものに名前を付けると、その絵が動きのあとまで残って見えることがある）
    const shell = nameShell(sc, scrollArea(sc), shellOf(p));
    html.classList.add("vt-tab");
    const t = document.startViewTransition(() => {
      flushSync(() => setPage(p));
      sc.scrollTo(0, 0);
      nameShell(sc, scrollArea(sc), shell);
    });
    const done = () => {
      clearShell(sc, shell);
      html.classList.remove("vt-tab");
    };
    t.finished.then(done, done);
    t.ready.catch(() => {});
  };

  const openMap = () => {
    const r = shown?.result;
    // 見つからない・候補から選ぶ画面：分かった市区町村（無ければ入れた都道府県）を出して開く（前は日本の全体から拡大していた）
    const pref = shown && r && (r.status === "not_found" || r.status === "choose") ? prefOfLabel(shown.query) : null;
    const view = pref ? PREF_VIEW[pref] : undefined;
    setPicker({
      start:
        r && (r.status === "ok" || r.status === "unsupported")
          ? { lat: r.lat, lng: r.lng }
          : r && (r.status === "not_found" || r.status === "choose") && r.area
            ? r.area
            : pref && view
              ? { lat: view[1], lng: view[0], zoom: 9, name: pref }
              : undefined,
    });
  };
  /**
   * 現在地で調べる：端末の位置（GPS）を取り、現在地のまわりの地図を開く（印を物件に合わせてから調べる。GPS は数十m ずれるので、
   * いきなり調べない）。位置は端末の中だけで使い、町名・地番は国土地理院の地図から読む（自前のサーバーには送らない）
   */
  const findHere = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNotice("この端末では現在地を使えません。住所か地図で調べてください。");
      return;
    }
    setNotice(null);
    setLocating(true);
    const id = ++locateId.current;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (id !== locateId.current) return;
        setLocating(false);
        const here = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        setPicker({ start: here, here });
      },
      (e) => {
        if (id !== locateId.current) return;
        setLocating(false);
        setNotice(
          e.code === e.PERMISSION_DENIED
            ? "位置情報の利用が許可されていません。端末の設定（Safari なら 設定 → プライバシー → 位置情報サービス）で、このサイトを許可してください。"
            : "現在地を取れませんでした。屋外や電波のよい所で、もう一度お試しください。",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };
  /**
   * 右上のメニュー（≡）から：住所・地番で調べる。検索する前のホームに戻って、検索欄に入れられるようにする（押した指のうちに
   * 欄を選ぶので、iPhone でもキーボードが出る。物件の画面を開いていたときは、ホームへ戻るだけ。戻り終わるのを待てないため）
   */
  const searchFromMenu = () => {
    forgetBack();
    setOpening(null);
    setDocsOpening(null);
    setHistRestore(null);
    setReport(false);
    if (shown) {
      setMenu(false);
      backHome();
      return;
    }
    flushSync(() => {
      setMenu(false);
      setPage("home");
    });
    inputRef.current?.focus();
  };
  /** メニューの「現在地」：位置が取れるまでメニューの上で待ち、取れたら（地図が開く）・取れなかったら（下に一言）メニューを閉じる */
  const hereFromMenu = useRef(false);
  useEffect(() => {
    if (locating || !hereFromMenu.current) return;
    hereFromMenu.current = false;
    queueMicrotask(() => setMenu(false));
  }, [locating]);
  const findHereFromMenu = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMenu(false);
      findHere();
      return;
    }
    hereFromMenu.current = true;
    findHere();
  };
  // 地図で場所を選ぶ画面（現在地を取っている間から。「戻る」で、取るのもやめる）
  useBackLayer(
    locating || !!picker,
    () => {
      locateId.current++;
      hereFromMenu.current = false;
      setLocating(false);
      setPicker(null);
    },
    back,
  );
  /** メニューからページへ（下のメニューで移るときと同じく、履歴へ戻る先・開いていたレポートは消す） */
  const pageFromMenu = (k: MenuPage) => {
    forgetBack();
    setOpening(null);
    setDocsOpening(null);
    setHistRestore(null);
    setReport(false);
    setMenu(false);
    go(k);
  };
  /** メニューの「開いている物件」：ほかのページを見ている間も残している物件の画面へ戻る（下のメニューの「検索」と同じ） */
  const currentFromMenu = () => {
    forgetBack();
    setOpening(null);
    setDocsOpening(null);
    setHistRestore(null);
    setMenu(false);
    go("home");
  };
  /**
   * メニューの「続きから」：直近に見ていた物件を、履歴の行から開き直す（前に見ていたタブから続く。lib/resume.ts）。
   * 動きの演出がオンなら、ホームから調べたときと同じく地球から降りる
   */
  /**
   * ページ（履歴・お気に入り・書類・出力・≡ の続きから）から開いた物件を調べている間に、「戻る」でそのページを離れたら、検索を止めて
   * 押す前に戻す（前は、遅い検索があとから終わって、戻った先の物件の上にその物件を積んで出していた。lib/app/back-stack.ts）。
   * 下のメニューなどで別のページへ移ったときも止める（前は、移った先のページから、あとで物件の画面へ引き戻していた）
   */
  const cancelOnLeave = (restore?: () => void) =>
    back.cancelOnLeave((how) => {
      props.onCancelSearch();
      setOpening(null);
      setDocsOpening(null);
      setReport(false);
      setWanted(null);
      // 下のメニューなどで別のページへ移ったとき（how が "page"）は、移った操作が戻る先を消しているので、押す前の戻る先に戻さない
      if (how === "back") restore?.();
    });
  const resumeFromMenu = (h: HistoryItem) => {
    forgetBack();
    setOpening(null);
    setDocsOpening(null);
    setHistRestore(null);
    setReport(false);
    setMenu(false);
    // 続きからは、前に見ていた物件なので地球から降りない（すぐ物件の画面。flight-plan.ts）
    if (page !== "home") back.hold();
    // ホームで押したときも、調べている間に下のメニューでページへ移ったら止める（前は、移った先のページから物件の画面へ引き戻していた。
    // 確かめ直し 5・6 の確かめ直しの LOW-1）
    cancelOnLeave();
    setPage("home");
    onPickHistory(h);
  };
  const pickRecent = (h: HistoryItem) => {
    forgetBack();
    // 最近の検索・お気に入りなどの行は、前に調べた物件なので地球から降りない（flight-plan.ts）
    // お気に入り・書類・出力などのページから開いた：結果はそのページの項目の上に積む（「戻る」でそのページへ）
    if (page !== "home") back.hold();
    // ホームの最近の検索の行からも、調べている間に下のメニューでページへ移ったら止める（≡ の「続きから」と同じ）
    cancelOnLeave();
    setPage("home");
    onPickHistory(h);
  };
  /**
   * 履歴のページで行を押した：地球から降りる（動きの演出がオンのとき。ホームから調べたときと同じ）。降りないときは、押した行に
   * 「調べています」を出して、調べ終わるまで履歴のまま（終わったら物件の画面へ。下の札にも「調べています」）。
   * 物件の画面から戻ると、出たときの履歴（絞り込み・並べ方・位置）へ戻る
   */
  const openFromHistory = (h: HistoryItem, snap: HistorySnapshot) => {
    const before = { to: backTo.current, snap: histSnap.current, from: fromHistory };
    cancelOnLeave(() => {
      backTo.current = before.to;
      histSnap.current = before.snap;
      setFromHistory(before.from);
    });
    backTo.current = "history";
    histSnap.current = snap;
    setFromHistory(true);
    setHistRestore(null);
    // 履歴のページは、結果を出すまでそのまま（結果の項目を履歴の項目の上に積む。「戻る」で履歴へ）。前に調べた物件なので、
    // 地球から降りず、押した行に「調べています」を出す（2026-11-21 の決まり。74 の「履歴の行も地球から降りる」はやめた）
    setOpening(historyKey(h));
    onPickHistory(h);
  };
  /** 物件の画面の「戻る」。検索する前のホームに戻る。履歴から開いた物件は、端末の「戻る」と同じく、ひとつ前の履歴の項目へ */
  const backHome = () => {
    if (fromHistory) {
      void back.go(-1);
      return;
    }
    setPage("home");
    props.onHome();
  };
  /**
   * ホームから新しく調べるとき、地球から飛ぶ（はじめて調べる物件を、動きの演出がオンで、演出の部品がそろっていて通信がよいときだけ。
   * components/app/flight-plan.ts）。飛んだかを返す
   */
  const takeOff = (label: string): boolean => {
    const conn = typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection : undefined;
    const prep = flightReady();
    // 前に調べた住所（都道府県の有無・丁目と「-」などの書き方の違いもそろえて比べる。flight-plan.ts の seenKey）
    const before = seenBefore(history);
    const seen = isSeen(before, { addresses: [label] });
    const fly = shouldFly({
      motion: motionOn,
      reduced: reducedMotion(),
      webgl: webglAvailable(),
      ready: prep.ready,
      prefetchMs: prep.ms,
      offline,
      slowLink: !!conn?.saveData || conn?.effectiveType === "2g" || conn?.effectiveType === "slow-2g",
      seen,
    });
    if (!fly) {
      // 飛ばないときも、物件の画面はふわっと出す（動きの演出がオンのとき）
      if (motionOn && !reducedMotion()) arriveNext.current = true;
      return false;
    }
    flightFrom.current = shown;
    flightStart.current = { at: performance.now(), before };
    setFlightTarget(null);
    setLeaving(false);
    setFlight({ key: Date.now(), label });
    return true;
  };
  /** ホームの検索。住所も地番も同じ欄（地番かどうかは調べるときに見分ける。lib/roadmap の splitChiban） */
  const submitHome = () => {
    if (!input.replace(/^\s*地番\s*/, "").trim()) {
      setNotice(EMPTY);
      inputRef.current?.focus();
      return;
    }
    setNotice(null);
    takeOff(input.trim());
    onSearch();
  };

  const ok = shown?.result.status === "ok" ? (shown.result as Ok) : undefined;
  // 検索する前のホーム（新しいUI）。調べている間もホームのまま（「調査を開始する」が回る）
  const showHome = page === "home" && !shown;
  // 出した物件のデータを読み終えた（その物件の resultKey。PropertyView が知らせる。読み込み中の項目が無くなったとき）
  const [settledFor, setSettledFor] = useState("");
  // 出している結果が落ち着いた：物件の画面ならデータを読み終えた。物件の画面にならない結果（住所が見つからない・対応していない
  // 市区町村など）は、読むものが無いので出したときから（前はこの画面の間ずっと「調べている」のままで、先読みが止まったままだった）
  const shownSettled = !!shown && (shown.result.status !== "ok" || (!!resultKey && settledFor === resultKey));
  // 手が空いた：調べていない、かつ、出している結果が無いか落ち着いた（どのページにいても）。lib/app/idle.ts の searchBusy を下ろす
  // （調べている途中に「戻る」・下のメニューで止めたときも、ここで下ろす）
  const idle = !loading && (!shown || shownSettled);
  // 急がない先読み（地球の演出・ほかのページの写真）を読む間：調べていない、かつ、ホームにいる（まだ調べていない・戻った）か、
  // 出している結果が落ち着いた（調べ始めたら止める。lib/app/idle.ts）
  const quiet = !loading && (showHome || shownSettled);
  // 下のメニューのページ（履歴・お気に入り・書類・出力・その他）は、大きな見出しのページにする
  const tabPage = page !== "home";
  // ホームの「続きから」：直近7日に見ていた物件（最近の検索のその行に印を付ける）
  const [resume, setResume] = useState<Resume | undefined>(undefined);
  useEffect(() => {
    if (showHome) queueMicrotask(() => setResume(latestResume()));
  }, [showHome, history]);
  // 時刻・電池の帯の色をページに合わせる（地球の演出の間は宇宙の色、ホームは写真のいちばん上の空の色、下のメニューのページは
  // 時間連動の空の上端の色、物件の画面は街の模型の空の上の色（時間帯で変わる）。PC の色は変えない）。空が変わるたびに合わせ直す
  const flying = !!flight;
  const okLat = ok?.lat;
  const okLng = ok?.lng;
  // 帯の色は3か所に入れる：theme-color（Android と iOS 18 までの Safari）、body の背景（iOS 26 の Safari は theme-color を使わず
  // body の背景色で帯を塗る。ホーム画面に追加したアプリは、帯の所が body の上の余白（app/globals.css）になる。そこでは帯の字が白
  // なので、明るい色は白い字が読める濃さまで暗くする。lib/app/status-bar.ts）
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"][media="(max-width: 1023px)"]',
    );
    const set = () => {
      const color = flying
        ? FLIGHT_TOP
        : menu
          ? MENU_TOP
          : showHome
          ? homeTop()
          : page === "favorites"
            ? favoritesTop()
            : page === "docs"
              ? docsTop()
              : page === "history"
                ? historyTop()
                : tabPage
                  ? (skyTop() ?? SKY)
                  : okLat !== undefined && okLng !== undefined
                    ? sceneTop(propertyPartNow(okLat, okLng))
                    : BAND_TOP;
      meta?.setAttribute("content", color);
      document.body.style.backgroundColor = standalone
        ? statusBarColor(color)
        : color;
    };
    set();
    addEventListener(SKY_EVENT, set);
    // ホームの写真が時間帯で入れ替わりきったら、帯もその写真の色に（components/app/home.tsx）
    addEventListener(HOME_PHOTO_EVENT, set);
    return () => {
      removeEventListener(SKY_EVENT, set);
      removeEventListener(HOME_PHOTO_EVENT, set);
    };
  }, [showHome, tabPage, flying, page, okLat, okLng, standalone, menu]);
  // PC の画面に切り替わったら、body の背景は元の色に戻す
  useEffect(
    () => () => {
      document.body.style.backgroundColor = "";
    },
    [],
  );
  // お気に入りのページを離れたら「元に戻す」はしまい、「すべて見る」も閉じる。履歴のページを離れたら、履歴の「元に戻す」もしまう
  useEffect(() => {
    if (page !== "favorites")
      queueMicrotask(() => {
        setUndo(null);
        setFavAll(false);
      });
    if (page !== "history")
      queueMicrotask(() => {
        setHistUndo(null);
        setHistRestore(null);
      });
  }, [page]);
  // 調べ終わったら、降りる先を地球の演出に渡す（見つからない・候補から選ぶ・調べられなかったときは降りない）
  useEffect(() => {
    if (!flight) return;
    if (shown && shown !== flightFrom.current) {
      const r = shown.result;
      // 前に調べた物件だった（物件の鍵・見つかった住所が押す前の履歴にある）・調べるのに 2.5 秒より長くかかった：降りずにすぐ物件へ
      // （前は字だけで比べ、押したときに飛ぶと決めたら、回線が弱くなっていても降り切るまで 4 秒ほど待たせていた）
      const found = r.status === "ok" || r.status === "unsupported";
      const land =
        found &&
        landAtOnce({
          lookupMs: performance.now() - flightStart.current.at,
          seen: isSeen(flightStart.current.before, { pid: r.status === "ok" ? propertyIdOf(shown.query, r) : undefined, addresses: [shown.query, r.matchedAddress] }),
        });
      queueMicrotask(() => setFlightTarget(!found ? "none" : land ? "land" : { lat: r.lat, lng: r.lng }));
    } else if (error && !loading) queueMicrotask(() => setFlightTarget("none"));
  }, [flight, shown, error, loading]);
  // 書類・出力などのページでほかの物件のレポートを押して調べ終わったら、その物件の画面のレポートへ。調べられなかったらページのまま
  useEffect(() => {
    if (!docsOpening || loading) return;
    queueMicrotask(() => {
      setDocsOpening(null);
      if (error) return;
      setPage("home");
      setReport(true);
      scroller.current?.scrollTo(0, 0);
    });
  }, [docsOpening, loading, error]);
  // 履歴から開いた物件（地球から降りないとき）を調べ終わったら、物件の画面へ。調べられなかったら履歴のまま（下の札にわけが出る）
  useEffect(() => {
    if (!opening || loading) return;
    queueMicrotask(() => {
      setOpening(null);
      if (error) {
        backTo.current = null;
        histSnap.current = null;
        setFromHistory(false);
        return;
      }
      setPage("home");
      scroller.current?.scrollTo(0, 0);
    });
  }, [opening, loading, error]);
  // 手が空いた（ホームに戻った・調べられなかった・止めた・出した結果が落ち着いた）：急がない先読みを、また読めるように
  // （lib/app/idle.ts の searchBusy。下の先読みより先に）
  useEffect(() => {
    if (idle) setSearchBusy(false);
  }, [idle]);
  // ホームを開いている間に、地球の演出の部品と、はじめに見える地球の絵を先に読んでおく（押してからの待ちを減らす）
  // （検索欄を押したら、待たずに読み始める）。ページを読み終えて手が空いてから（前は 2.5 秒後で、遅い端末ではまだ画面の
  // 部品を読んでいる間に読み始め、検索欄が使えるようになるのを遅らせていた。lib/app/idle.ts。PERF-05）。
  // 回線が遅い・データを節約する設定では読まない（prefetchFlight）。調べている間・出した物件のデータを読んでいる間は始めない
  // （飛ぶかは「検索」を押したときに決まるので、そのあとの先読みは今の検索の役に立たず、調べるデータと回線を取り合うだけ。
  // 読み終えたら・ホームに戻ったら、手が空いてから読む。次に調べるときに飛べるように）
  useEffect(() => {
    if (!quiet || !motionOn || reducedMotion()) return;
    const cancel = afterLoadIdle(prefetchFlight);
    let cancelFocus = () => {};
    const onFocus = (e: FocusEvent) => {
      // 調べる部品（app/page.tsx）を読み終えてから（回線を取り合って、最初の検索を遅くしない。PERF-01）
      if (e.target === inputRef.current) {
        cancelFocus();
        cancelFocus = afterFirst(prefetchFlight);
      }
    };
    document.addEventListener("focusin", onFocus);
    return () => {
      cancel();
      cancelFocus();
      document.removeEventListener("focusin", onFocus);
    };
  }, [quiet, motionOn]);
  // ほかの3ページの写真（いまの時間帯。合わせて約 0.6MB）を、手が空いて少ししてから先に読んでおく（初めてページを切り替えたとき、
  // 写真が遅れて出ないように）。調べる部品を読み終えてから（前は開いて 2.6 秒後に必ず読み、遅い回線では調べる部品と回線を取り合って、
  // 開いてすぐ調べると最初の結果が遅れていた。PERF-01）。回線が遅い・データを節約する設定、調べている間・出した物件のデータを読んでいる間、
  // PC の幅（PC の画面では使わない）では読まない（写真は、そのページを開いたときに読む）。読んでいる途中に調べ始めたら止めて、次に手が空いたら読み直す
  const photosRead = useRef(false);
  useEffect(() => {
    if (photosRead.current || !quiet) return;
    let cancelFirst = () => {};
    const t = window.setTimeout(() => {
      cancelFirst = afterFirst(() => {
        if (photosRead.current || slowLink() || searchBusy() || window.matchMedia(DESKTOP_QUERY).matches) return;
        photosRead.current = true;
        const imgs = [favoritesPhoto(), historyPhoto(), docsPhoto()].map((src) => {
          const img = new Image();
          img.decoding = "async";
          img.src = src;
          return img;
        });
        // 読んでいる途中の写真は止める（読み終えたものは端末に残るので、読み直しは軽い）
        const unstop = stopOnSearch(() => {
          photosRead.current = false;
          for (const img of imgs) if (!img.complete) img.src = "";
        });
        let left = imgs.length;
        const done = () => {
          if (--left === 0) unstop();
        };
        for (const img of imgs) {
          img.onload = done;
          img.onerror = done;
        }
      });
    }, 2600);
    return () => {
      clearTimeout(t);
      cancelFirst();
    };
  }, [quiet]);
  const failure = failNow ?? (offline ? OFFLINE : null);
  const homeMessage: HomeMessage = failure
    ? { text: failure }
    : notice
      ? { text: notice }
      : null;
  const isFav = (h: HistoryItem) =>
    favorites.some((f) => favoriteKey(f) === favoriteKey(h));
  /** 短いお知らせ（1.8秒で消える。コピー・保存の完了など、動きだけでなく文字でも伝える） */
  const flashTimer = useRef(0);
  const flash = (text: string) => {
    setNotice(text);
    clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setNotice(null), 1800);
  };
  /** ★を押した。保存できなかったら元のまま（見た目だけ保存済みにしない）で、その旨を知らせる */
  const toggleFav = (h: HistoryItem) => {
    const r = toggleFavoriteChecked(h);
    setFavorites(r.items);
    if (!r.saved)
      setNotice(
        "お気に入りを保存できませんでした。端末の空き容量と、プライベートブラウズでないことを確かめてください。",
      );
    else
      flash(r.added ? "お気に入りに保存しました" : "お気に入りから外しました");
  };
  // 地図で選んで読み終わったら地図を閉じる。対応している端末では、板が結果の帯へつながる動き（View Transitions）
  const pickerBusy = !!picker?.busy;
  useEffect(() => {
    if (!pickerBusy) return;
    if (loading) {
      sawLoading.current = true;
      return;
    }
    if (!sawLoading.current) return;
    sawLoading.current = false;
    const close = () => setPicker(null);
    if (
      typeof document.startViewTransition === "function" &&
      !reducedMotion()
    ) {
      // つながる動きが作れなかったときは、そのまま閉じる（失敗を画面のエラーにしない）
      const t = document.startViewTransition(() => flushSync(close));
      t.ready.catch(() => {});
      t.finished.catch(() => {});
    } else queueMicrotask(close);
  }, [pickerBusy, loading]);
  /** いま開いている物件（履歴・お気に入りと同じ形） */
  const current = ok ? itemOf(shown!.query, ok, shown!.place?.at) : undefined;
  /**
   * その物件のレポートの画面を開く（開いている物件ならそのまま、ほかの物件なら調べ直してから）。書類・出力・お気に入り・履歴の
   * ページでほかの物件を押したときは、調べ終わるまでそのページのまま、押した行に「調べています」を出し、調べ終わったらその物件の
   * レポート（前はすぐ物件の画面に移り、調べている間、前に開いていた物件のレポートを出していた。お気に入り・履歴の書類は、
   * 確かめ直し 5・6 の 3 で書類・出力と同じにした）。調べられなかったらページのまま（下の札にわけが出る）
   */
  const openDocsFor = (h: HistoryItem) => {
    // ほかの行を調べている途中は開かない（行の「調べています」と同じ。終わってから、その物件のレポートへ）
    if (docsOpening || opening) return;
    if (current && favoriteKey(current) === favoriteKey(h)) {
      setReport(true);
      setPage("home");
      return;
    }
    forgetBack();
    setReport(false);
    // 結果を書く前に「戻る」でこのページの項目から離れたら、検索を止める（fix-5 の cancelOnLeave。止めたら行の印も消す）
    cancelOnLeave();
    setDocsOpening(historyKey(h));
    onPickHistory(h);
  };
  /** 書類の種類を押した：開いている物件（無ければ最近の物件）で、その書類をすぐ開く */
  const makeDoc = (kind: DocKind) => {
    const target = current ?? history[0];
    if (!target) {
      setNotice("先にホームで物件を調べると、ここから書類を作れます。");
      return;
    }
    setWanted({ kind, key: favoriteKey(target) });
    if (current) setPage("home");
    else pickRecent(target);
  };

  const tabBanner = (
    <TabBanner
      loading={loading && !offline}
      error={failure}
      notice={notice}
      onDismiss={() => setNotice(null)}
    />
  );
  let body: ReactNode;
  if (page === "history")
    body = (
      <HistoryPage
        history={history}
        isFavorite={isFav}
        onToggleFavorite={toggleFav}
        onPick={openFromHistory}
        opening={opening ?? docsOpening}
        restore={histRestore}
        onDocs={openDocsFor}
        onRemove={(items) => {
          if (!props.onRemoveHistory(items))
            setNotice(
              "この端末に履歴を保存できないため、開き直すと戻ります。端末の空き容量と、プライベートブラウズでないことを確かめてください。",
            );
          setHistUndo((u) => ({
            items: [...(u?.items ?? []), ...items],
            key: Date.now(),
          }));
        }}
        onNotice={flash}
        onHome={() => go("home")}
        onMenu={() => setMenu(true)}
        unread={unread}
        morph={morph}
      />
    );
  else if (page === "favorites")
    body = (
      <FavoritesPage
        favorites={favorites}
        onPick={pickRecent}
        onDocs={openDocsFor}
        opening={docsOpening}
        onRemove={(f) => {
          const index = favorites.findIndex(
            (x) => favoriteKey(x) === favoriteKey(f),
          );
          setFavorites(removeFavorite(f));
          setUndo({ item: f, index, key: Date.now() });
        }}
        onHome={() => go("home")}
        onMenu={() => setMenu(true)}
        unread={unread}
        all={favAll}
        onAll={setFavAll}
        banner={
          <TabBanner
            glass
            loading={loading && !offline}
            error={failure}
            notice={notice}
            onDismiss={() => setNotice(null)}
          />
        }
      />
    );
  else if (page === "docs")
    body = (
      <DocsPage
        banner={
          <TabBanner
            glass
            loading={loading && !offline}
            error={failure}
            notice={notice}
            onDismiss={() => setNotice(null)}
          />
        }
        current={current}
        history={history}
        onMake={makeDoc}
        onReport={() => {
          setPage("home");
          setReport(true);
        }}
        onPick={openDocsFor}
        opening={docsOpening}
        onHistory={() => go("history")}
        onHome={() => go("home")}
        onMenu={() => setMenu(true)}
        unread={unread}
        motion={motionOn}
      />
    );
  else if (page === "account")
    body = (
      <AccountPage
        onHelp={() => setSheet("help")}
        onCities={() => setSheet("cities")}
        onHistory={() => go("history")}
        onFavorites={() => go("favorites")}
        onSources={() => setSheet("sources")}
        onNews={() => {
          setNews(true);
          markNewsSeen();
        }}
        unread={unread}
        onInstall={() => setSheet("install")}
        onStorage={() => setSheet("storage")}
        onSender={() => setSheet("sender")}
        standalone={standalone}
        historyCount={propertyCount(history)}
        favoriteCount={favorites.length}
        banner={tabBanner}
      />
    );
  else if (shown && shown.result.status !== "ok")
    body = (
      <NotOkPage
        query={shown.query}
        result={shown.result}
        onPick={props.onPickAddress}
        onMap={openMap}
        onBack={backHome}
        backLabel={backLabel}
        banner={
          <Banner
            loading={loading && !offline}
            error={failure}
            notice={notice}
            onDismiss={() => setNotice(null)}
          />
        }
      />
    );

  return (
    <BackContext.Provider value={back}>
    {/* data-phone-shell：PC の幅では、画面が動き出すまでこの画面を出さない（app/globals.css。PC-14） */}
    <div
      data-phone-shell=""
      className="theme-navy app-touch relative flex min-h-0 w-full flex-1 flex-col overflow-hidden"
      style={{
        fontFeatureSettings: "normal",
        letterSpacing: 0,
        background: PAGE,
      }}
    >
      {/* アプリを開いたときの演出（紺の幕とロゴ。終わったら外れる。components/app/launch.tsx） */}
      <LaunchIntro />
      {/* その日に最初に開いたときのオープニング「富士の目覚め」（映像。終わったら外れる。components/app/film-intro.tsx） */}
      <FilmIntro />
      {/* 画面読み上げへのお知らせ（見えない。結果を出した・読めなかった・読み直した。lib/app/announce.ts） */}
      <LiveRegion />
      {/* ホーム・お気に入り・書類・出力は画面いっぱいの写真（下のメニューの後ろまで） */}
      {showHome && <HomeBackdrop drift={motionOn} />}
      {page === "favorites" && (
        <FavoritesBackdrop scroller={scroller} motion={motionOn} />
      )}
      {page === "docs" && <DocsBackdrop motion={motionOn} />}
      {page === "history" && (
        <HistoryBackdrop scroller={scroller} motion={motionOn} />
      )}
      {/* 物件の画面の街の模型（ほかのページを見ている間は隠して描かない。戻ったときに作り直さない） */}
      {ok && (
        <div
          ref={setSceneSlot}
          className="absolute inset-0"
          style={{ visibility: page === "home" ? "visible" : "hidden" }}
        />
      )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scroller}
          data-scroller
          tabIndex={-1}
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain"
        >
          <div
            className="relative mx-auto"
            style={{ width: ART_W, zoom: ZOOM }}
          >
            {showHome && (
              <HomeScreen
                input={input}
                setInput={setInput}
                onSubmit={submitHome}
                onSubmitText={props.onSearchText}
                onPickSuggestion={(q) => {
                  setInput(q);
                  setNotice(null);
                  takeOff(q);
                  props.onSearchText(q);
                }}
                loading={loading}
                message={homeMessage}
                onDismiss={() => setNotice(null)}
                history={history}
                onPickRecent={pickRecent}
                onHistory={() => morphTo("history")}
                morph={morph}
                onTry={(a) => {
                  takeOff(a);
                  props.onPickAddress(a);
                }}
                onMenu={() => setMenu(true)}
                unread={unread}
                inputRef={inputRef}
                resume={resume}
                onHere={findHere}
                locating={locating}
              />
            )}
            {/* 物件の画面は、検索履歴などのページを見ているあいだも残す（戻ったときに読み直さない・タブもそのまま） */}
            {ok && (
              <div
                hidden={page !== "home"}
                className={arrive ? "flight-arrive" : undefined}
              >
                <PropertyView
                  key={`${ok.lat},${ok.lng},${ok.matchedAddress}`}
                  report={report}
                  setReport={setReport}
                  query={shown!.query}
                  result={ok}
                  literal={shown!.literal}
                  onLiteral={props.onLiteral}
                  loading={loading}
                  error={error}
                  offline={offline}
                  favorite={isFav(itemOf(shown!.query, ok))}
                  onFavorite={() => toggleFav(itemOf(shown!.query, ok, shown!.place?.at))}
                  notice={notice}
                  onDismiss={() => setNotice(null)}
                  named={!picker}
                  onPick={props.onPickAddress}
                  onPickPoint={onPickPoint}
                  place={shown!.place}
                  onForgetPlace={props.onForgetPlace}
                  onShowLot={props.onShowLot}
                  onFix={openMap}
                  onBack={backHome}
                  backLabel={backLabel}
                  wanted={wanted}
                  onWantedDone={wantedDone}
                  scroller={scroller}
                  barSlot={barSlot}
                  barHidden={page !== "home"}
                  sceneSlot={sceneSlot}
                  motion={motionOn}
                  hold={!!flight && !leaving}
                  settleKey={resultKey}
                  onSettled={setSettledFor}
                />
              </div>
            )}
            {/* お気に入り・書類・出力・履歴は自分で上から順に浮き上がる（外の箱を動かすと、すりガラスの後ろがぼけない） */}
            {tabPage && (
              <div
                key={page}
                className={
                  page === "favorites" ||
                  page === "docs" ||
                  page === "history" ||
                  morph
                    ? undefined
                    : "page-in"
                }
              >
                {body}
              </div>
            )}
            {!showHome && !tabPage && !ok && body}
          </div>
        </div>
        {/* 下部操作バーの置き場（物件の画面が中身を入れる） */}
        <div
          ref={setBarSlot}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30"
        />
        {/* 履歴のページのお知らせ（コピーしました など）と、消したあとの「元に戻す」（下のメニューのすぐ上に浮かせる。一覧はスクロールするので） */}
        {page === "history" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[12px] z-40 flex justify-center">
            <div
              className="flex flex-col items-center gap-[8px] px-[16px]"
              style={{ width: ART_W, zoom: ZOOM }}
            >
              <div className="pointer-events-auto w-full empty:hidden">
                <TabBanner
                  glass
                  loading={loading && !offline}
                  error={failure}
                  notice={notice}
                  onDismiss={() => setNotice(null)}
                />
              </div>
              {histUndo && (
                <HistoryUndoToast
                  key={histUndo.key}
                  text={removedText(histUndo.items)}
                  onUndo={() => {
                    props.onRestoreHistory(histUndo.items);
                    setHistUndo(null);
                  }}
                  onClose={() => setHistUndo(null)}
                />
              )}
            </div>
          </div>
        )}
        {/* お気に入りから外したあとの「元に戻す」（下のメニューのすぐ上） */}
        {undo && page === "favorites" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[12px] z-40 flex justify-center">
            <div
              className="flex justify-center px-[16px]"
              style={{ width: ART_W, zoom: ZOOM }}
            >
              <UndoToast
                key={undo.key}
                item={undo.item}
                onUndo={() => {
                  setFavorites(restoreFavorite(undo.item, undo.index));
                  setUndo(null);
                }}
                onClose={() => setUndo(null)}
              />
            </div>
          </div>
        )}
      </div>
      <BottomNav
        hidden={navAway && page === "home" && !!shown}
        dark={
          showHome ||
          page === "favorites" ||
          page === "docs" ||
          page === "history" ||
          (!!ok && page === "home")
        }
        active={page}
        onSelect={(k) => {
          // 履歴から開いた物件を見ているときに「履歴」を押したら、出たときの履歴（絞り込み・位置）へ戻る。ほかへ移ったら戻る先は消す
          const snap =
            k === "history" && backTo.current === "history"
              ? histSnap.current
              : null;
          forgetBack();
          setOpening(null);
          setDocsOpening(null);
          setHistRestore(snap);
          // 物件のレポートのシートが開いたままほかのページへ移らない
          if (k !== "home") setReport(false);
          if (k === "home" && page === "home") {
            if (shown) props.onHome();
            else scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
          } else if (k === "favorites" && page === "favorites") {
            // すべて見るを開いていたら、いつもの画面へ戻る
            setFavAll(false);
            scroller.current?.scrollTo(0, 0);
          } else if (k === "history" && page === "history") {
            // 履歴を見ているときにもう一度押したら、いちばん上へ滑って戻る
            scroller.current?.scrollTo({
              top: 0,
              behavior: reducedMotion() ? "auto" : "smooth",
            });
          } else if (
            // ホームの最近の検索 ⇄ 履歴は、行がつながる動きで行き来する
            (k === "history" && showHome) ||
            (k === "home" && page === "history" && !shown)
          )
            morphTo(k);
          else tabTo(k);
        }}
      />

      <Portal>
        <AppHelpSheet open={sheet === "help"} onClose={() => setSheet(null)} />
        <InstallSheet
          open={sheet === "install"}
          onClose={() => setSheet(null)}
        />
        <AppCitiesSheet
          open={sheet === "cities"}
          onClose={() => setSheet(null)}
        />
        <AppSourcesSheet
          open={sheet === "sources"}
          onClose={() => setSheet(null)}
        />
        <SenderSheet open={sheet === "sender"} onClose={() => setSheet(null)} />
        {/* 照会の文面（ひな形）。物件を開いていれば、その物件の値で下見する（無ければ見本） */}
        <TemplatesSheet open={sheet === "templates"} onClose={() => setSheet(null)} result={ok} />
        <StorageSheet
          open={sheet === "storage"}
          onClose={() => setSheet(null)}
          standalone={standalone}
          onImported={props.onReloadStores}
        />
        <NewsSheet open={news} onClose={() => setNews(false)} />
        {/* 通信の診断（≡ のメニューと、調査の状況の「読めなかった N 件を読み直す」の横から開く。components/diag-sheet.tsx） */}
        <DiagSheet />
        {/* 宇宙の背景は押した瞬間に出す（地球の地図の部品を読んでいる間も） */}
        {flight && (
          <div
            aria-hidden
            className={`fixed inset-0 z-[79] ${leaving ? "flight-out" : "flight-in"}`}
            style={{ backgroundImage: SPACE_BACKGROUND }}
            // 地球の部品を読んでいる間に触っても飛ばす（演出の画面と同じ。調べるのは続ける）
            onPointerDown={() => setFlight(null)}
          />
        )}
        {flight && (
          <GlobeFlight
            key={flight.key}
            label={flight.label}
            target={flightTarget}
            onLeave={(landed) => {
              setLeaving(true);
              // 地球の演出が消えていくのと同時に、物件の画面をふわっと出す（消えてから出すと、一度はっきり見えてから薄くなってちらつく）
              if (landed) {
                setArrive(true);
                window.setTimeout(() => setArrive(false), ARRIVE_MS);
              }
            }}
            onDone={() => {
              setFlight(null);
              // モーダルを閉じた後、調査内容へ戻す。住所欄に戻してキーボードを再表示しない。
              scroller.current?.focus({ preventScroll: true });
            }}
          />
        )}
        {/* 右上のメニュー（≡）。設定・案内のシートは、この上に重ねて開く（閉じるとメニューに戻る） */}
        <AppMenu
          open={menu}
          onClose={() => setMenu(false)}
          covered={sheet !== null || news || diagOpen}
          page={showHome ? "home" : page}
          current={page !== "home" ? current : undefined}
          onCurrent={currentFromMenu}
          history={history}
          onResume={resumeFromMenu}
          onSearch={searchFromMenu}
          onMap={() => {
            setMenu(false);
            openMap();
          }}
          onHere={findHereFromMenu}
          locating={locating}
          onNews={() => {
            setNews(true);
            markNewsSeen();
          }}
          unread={unread}
          onHelp={() => setSheet("help")}
          onCities={() => setSheet("cities")}
          onSources={() => setSheet("sources")}
          onStorage={() => setSheet("storage")}
          onSender={() => setSheet("sender")}
          onTemplates={() => setSheet("templates")}
          onInstall={() => setSheet("install")}
          standalone={standalone}
          onPage={pageFromMenu}
          historyCount={propertyCount(history)}
          favoriteCount={favorites.length}
          motion={motionOn}
          onMotion={setMotionSetting}
        />
        {picker && (
          <LocationPicker
            start={picker.start}
            here={picker.here}
            busy={picker.busy}
            onClose={() => setPicker(null)}
            onPick={(lat, lng) => {
              // 物件の画面の「場所を直す」から開いた地図を、動かさずに確定した：直しではないので、地図を閉じるだけ（前は、道路の筆の上の
              // ままの点を「直した場所」として覚え、次からは住所検索をせずにその点を出していた）
              // （市区町村・都道府県を出して開いたとき（zoom あり）は、物件の場所ではないので比べない）
              const prop = picker.start && !picker.start.zoom ? picker.start : undefined;
              if (prop && !picker.here && unmovedPlace(prop, { lat, lng })) {
                setPicker(null);
                flash("場所を動かしていないので、そのままにしました");
                return;
              }
              setPicker({ start: picker.start, here: picker.here, busy: true });
              setPage("home");
              // 物件の画面の「場所を直す」から開いた地図で選んだら、その物件の場所の直し（現在地から開いたときは違う）
              onPickPoint(lat, lng, prop && !picker.here ? "fix" : undefined);
            }}
          />
        )}
      </Portal>
    </div>
    </BackContext.Provider>
  );
}

/** 検索したときの「地球から土地までズーム」（地図の部品と一緒に、使うときだけ読む。components/app/globe-flight.tsx） */
/** 結果の文面の長さ（要点・詳しく）を覚える鍵 */
const DETAIL_KEY = "michilu:report-detail";
type FlightProps = ComponentProps<typeof GlobeFlightView>;
/**
 * 地球の演出の部品を読めなかったとき（オフラインで最初に調べた・503・古いタブで新しい版の部品が無い）。演出は飾りなので、もう一度だけ
 * 読んでみて、読めなければ演出を飛ばして（onDone）、調べた結果をそのまま出す。次に調べるときも、まず読んでみる（通信が戻れば演出が出る）。
 * 前は、読めないと画面全体が英語の「This page couldn't load」に変わっていた
 */
function FlightRetry(props: FlightProps) {
  const [Loaded, setLoaded] = useState<ComponentType<FlightProps> | null>(null);
  const skip = useRef(props.onDone);
  useEffect(() => {
    skip.current = props.onDone;
  });
  useEffect(() => {
    let alive = true;
    import("./globe-flight").then(
      (m) => alive && setLoaded(() => m.default),
      (e: unknown) => {
        // 2 回目も読めなかった：通信の診断に残し、新しい版が出た・ログインが切れたのかを確かめる（演出は飛ばす。lib/diag.ts）
        notePart("地球の演出", 2);
        void checkBuild(e);
        if (alive) skip.current();
      },
    );
    return () => {
      alive = false;
    };
  }, []);
  return Loaded ? <Loaded {...props} /> : null;
}
const GlobeFlight = dynamic<FlightProps>(() => import("./globe-flight").then((m) => m.default, () => FlightRetry), { ssr: false });
/** 降りたあと、物件の画面がふわっと出る間（app/globals.css の .flight-arrive は 0.6 秒。少し長めに待ってから外す） */
const ARRIVE_MS = 700;
/** 地球の演出の間の、時刻・電池の帯の色（宇宙） */
const FLIGHT_TOP = "#03060f";

/** 空のまま調べようとしたときの一言 */
const EMPTY =
  "住所か地番を入れてください（例：渋谷区神南1-19-11、松戸市古ヶ崎四丁目3556-1）。";

/** 通信できないときの一言（読み込みは、つながるまで待って続きを読む。lib/net.ts） */
const OFFLINE = OFFLINE_NOTE;

/** お気に入りに保存する形（検索履歴と同じ。地図で選んだ地点は座標で調べ直す） */
/** ハザードの種類の短い名前（大きく見る画面の札） */
const HAZ_NAMES: Record<HazardPick, string> = { flood: "洪水", naisui: "内水", takashio: "高潮", tsunami: "津波", dosha: "土砂" };

function itemOf(query: string, r: Ok, pickedAt?: number): HistoryItem {
  return {
    // 入れた住所・地番の場所として出している地点（場所の直し・覚えた場所）は、入れた住所・地番の行のまま（開くと、覚えた場所で出る）
    address: plainPoint(query, r) ? r.matchedAddress : query,
    city: r.municipality.name,
    coverage: r.municipality.coverage,
    at: Date.now(),
    ...(plainPoint(query, r) ? { ll: [r.lat, r.lng] as [number, number] } : {}),
    // 直した場所は行にも持たせる（覚えた場所が端末から消えても、お気に入りから開けば直した場所が出る）
    ...(placeOf(query, r) ? { place: placeOf(query, r, pickedAt) } : {}),
  };
}

/** 調べている・通信の失敗・お知らせ（物件の画面と見つからない画面の上） */
function Banner({
  loading,
  error,
  notice,
  onDismiss,
  dark = false,
  action,
}: {
  loading: boolean;
  error: string | null;
  notice?: string | null;
  onDismiss?: () => void;
  /** 物件の画面のすりガラスのシートの中（暗い地の色） */
  dark?: boolean;
  /** 一言の下に置く小さなボタン（オフラインの間の「読めなかった N 件を読み直す」） */
  action?: ReactNode;
}) {
  if (loading)
    return (
      <p
        className={`mx-[16px] mt-[8px] flex items-center gap-[6px] rounded-[12px] px-[12px] py-[9px] leading-none ${dark ? "" : "bg-[#eef4fb]"}`}
        style={{
          fontSize: 13,
          color: dark ? "#cfe5ff" : "#1c3a6a",
          ...(dark
            ? {
                background: "rgba(116,187,255,0.12)",
                border: "1px solid rgba(116,187,255,0.28)",
              }
            : {}),
        }}
      >
        <LoaderCircle
          size={15}
          strokeWidth={1.8}
          absoluteStrokeWidth
          className="animate-spin"
        />
        調べています…
      </p>
    );
  const text = error ?? notice;
  if (!text) return null;
  const warn = !!error;
  const box = (
    <button
      onClick={onDismiss}
      className="mx-[16px] mt-[8px] flex w-[calc(100%-32px)] items-start gap-[6px] rounded-[12px] px-[12px] py-[9px] text-left leading-[1.45]"
      style={
        dark
          ? {
              fontSize: 13,
              background: warn
                ? "rgba(255,183,94,0.12)"
                : "rgba(116,187,255,0.12)",
              border: `1px solid ${warn ? "rgba(255,183,94,0.3)" : "rgba(116,187,255,0.28)"}`,
              color: warn ? "#ffd3a0" : "#cfe5ff",
            }
          : {
              fontSize: 13,
              background: warn ? "#fdf1ec" : "#eef4fb",
              color: warn ? WARN : "#1c3a6a",
            }
      }
    >
      {warn ? (
        <TriangleAlert
          size={15}
          strokeWidth={1.8}
          absoluteStrokeWidth
          className="mt-[2px] shrink-0"
        />
      ) : (
        <Info
          size={15}
          strokeWidth={1.8}
          absoluteStrokeWidth
          className="mt-[2px] shrink-0"
        />
      )}
      {text}
    </button>
  );
  if (!error || !action) return box;
  return (
    <>
      {box}
      <div className="mx-[16px] mt-[6px] flex justify-end">{action}</div>
    </>
  );
}

/** 下部操作バーの分だけ、タブの中身の下を空ける */
const BAR_PAD = 76;

/** 物件の画面（6つのタブ）。データはここで読む。あなたの確認の記録と、前回見ていた所（再開）もここ */
function PropertyView({
  report,
  setReport,
  query,
  result,
  loading,
  error,
  offline,
  favorite,
  onFavorite,
  notice,
  onDismiss,
  named,
  onPick,
  onPickPoint,
  place,
  onForgetPlace,
  onFix,
  onBack,
  backLabel,
  wanted,
  onWantedDone,
  scroller,
  barSlot,
  barHidden,
  sceneSlot,
  motion,
  hold,
  literal,
  onLiteral,
  onShowLot,
  settleKey,
  onSettled,
}: {
  report: boolean;
  setReport: (open: boolean) => void;
  query: string;
  result: Ok;
  loading: boolean;
  error: string | null;
  offline: boolean;
  favorite: boolean;
  onFavorite: () => void;
  /** お知らせ（お気に入りを保存できなかった、など） */
  notice: string | null;
  onDismiss: () => void;
  /** 帯が地図の板からつながる名前を持つか（地図を開いている間は false） */
  named: boolean;
  onPick: (address: string) => void;
  onPickPoint: (lat: number, lng: number, how?: "fix" | "plain") => void;
  place?: PlaceMemo;
  onForgetPlace: (place: PlaceMemo) => void;
  onShowLot: (result: Ok) => void;
  onFix: () => void;
  onBack: () => void;
  /** 戻るボタンの読み上げの名前（履歴から開いたときは「履歴に戻る」） */
  backLabel: string;
  /** 書類・出力のタイルで選んだ書類（この物件のものならすぐ開く） */
  wanted: { kind: DocKind; key: string } | null;
  onWantedDone: () => void;
  scroller: React.RefObject<HTMLDivElement | null>;
  /** 下部操作バーの置き場（拡大・縮小する枠の外） */
  barSlot: HTMLElement | null;
  /** ほかのページを見ている間は下部操作バーを隠す（街の模型も描かない） */
  barHidden: boolean;
  /** 街の模型の置き場（中身の後ろ。拡大・縮小する枠の外） */
  sceneSlot: HTMLElement | null;
  /** 動きの演出がオンか（≡ の設定） */
  motion: boolean;
  /** 地球からのズームの演出が出ている間は、模型の着地を待つ（演出が消え始めたら降りる） */
  hold: boolean;
  /** 書き間違いを直した住所を、入れたとおりに探し直した（そのときの直し） */
  literal?: AddressFix;
  /** 直して出した住所を、入れたとおりに探す */
  onLiteral?: (fix: AddressFix) => void;
  /** いま出している物件の鍵（MobileApp の resultKey） */
  settleKey: string;
  /** データを読み終えた（読み込み中の項目が無くなった）ら、その物件の鍵を知らせる（また読み始めたら空）。急がない先読みを始める合図 */
  onSettled: (key: string) => void;
}) {
  // 物件の鍵（筆 → 地図の地点 → 住所。lib/property-id.ts）。確認の記録と再開はこの鍵で
  const pid = propertyIdOf(query, result);
  // 前回見ていた所（7日以内）：タブは戻す。シートは 30 分以内なら戻す（公式道路図・電話から戻ったとき）
  const [resume] = useState(() => loadResume(pid));
  const [tab, setTab] = useState<TabKey>(() => tabOf(resume?.tab) ?? "basic");
  // 取引事例は「相場」のタブを開いたときに読む（components/app/use-property.ts の useDeals。PERF-02）
  const data = useProperty(result, { deals: tab === "price" });
  // つながったとき・タブに戻ったときに、読めなかったものだけを読み直す（lib/app/reload.ts）
  useAutoRetry();
  // 読み込みが落ち着いたら、読めなかった項目の数・読み直した結果を画面読み上げに言う（lib/app/announce.ts）
  useLoadAnnouncer(data.triage.pending.length, data.triage.failed.length);
  // 読み込み中の項目が無くなったら知らせる（MobileApp の急がない先読みが、物件のデータと回線を取り合わないように）
  const settled = data.triage.pending.length === 0;
  useEffect(() => {
    onSettled(settled ? settleKey : "");
  }, [settled, settleKey, onSettled]);
  // この物件の公式の道路の地図を開いたか（このタブのメモリだけ。lib/app/map-visit.ts）。戻ってきたら下の帯を記録にする（R12）
  const roadVisit = useMapOpened(pid, ["road", "reference"]);
  const [detail, setDetail] = useState<{
    kind: SheetKind;
    arg?: number;
  } | null>(() => {
    const sheet = resume?.sheet;
    return sheet &&
      Date.now() - resume.at < RESUME_SHEET_MS &&
      (SHEET_KINDS as readonly string[]).includes(sheet)
      ? { kind: sheet as SheetKind }
      : null;
  });
  // あなたの確認の記録（端末の中だけ）。読み込み（その他）で変わったら読み直す
  const [records, setRecords] = useState<PropertyRecords>(() =>
    loadRecords(pid),
  );
  useEffect(() => {
    const reload = () => setRecords(loadRecords(pid));
    addEventListener(RECORDS_EVENT, reload);
    return () => removeEventListener(RECORDS_EVENT, reload);
  }, [pid]);
  // 確認の記録のシート（公式の地図・電話から戻って 30 分以内なら開き直す。R11）
  const [recordTopic, setRecordTopic] = useState<RecordTopic | null>(() => (resume ? (resumeRecordTopic(resume.sheet, resume.at) ?? null) : null));
  const statuses = topicStatuses(result, data, records, offline);
  const [mapApps, setMapApps] = useState(false);
  // レポート・書類・次にやることのシートも、30 分以内なら開き直す（iPad を回して PC の画面になって戻したとき・タブが読み込み直されたとき。
  // MF-11。lib/app/record-resume.ts）
  const reopen = resume ? resumeSheetName(resume.sheet, resume.at) : undefined;
  const [triage, setTriage] = useState(reopen === TODO_SHEET);
  // 開いたとき光らせるやること（概要の次にやることの字を押したとき。n は同じ行をもう一度押したときも光らせるため。D17）
  const [todoFocus, setTodoFocus] = useState<{ id: string; n: number } | null>(null);
  // レポートのシートを結果の文面の画面で開くか（書類・出力のページで「結果の文面」を選んだとき）
  const [reportText, setReportText] = useState(false);
  // 結果の文面の長さ（要点・詳しく。端末に覚える）
  const [reportLen, setReportLenState] = useState<ReportDetail>(() => {
    try {
      return localStorage.getItem(DETAIL_KEY) === "full" ? "full" : "short";
    } catch {
      return "short";
    }
  });
  const setReportLen = (d: ReportDetail) => {
    setReportLenState(d);
    try {
      localStorage.setItem(DETAIL_KEY, d);
    } catch {
      // 保存できない端末では、開いている間だけ覚える
    }
  };
  const [draft, setDraft] = useState(reopen === docSheetName("draft"));
  const [guide, setGuide] = useState(reopen === docSheetName("guide"));
  // 役所の照会文・謄本用の地番の一覧（文面のシート）・調査メモの印刷の確認（components/app/doc-sheets.tsx）
  const [inquiry, setInquiry] = useState(reopen === docSheetName("inquiry"));
  const [parcelsDoc, setParcelsDoc] = useState(reopen === docSheetName("parcels"));
  const [memo, setMemo] = useState(reopen === docSheetName("memo"));
  // レポートのシートは MobileApp が持つので、出てから開き直す
  useEffect(() => {
    if (reopen === REPORT_SHEET) queueMicrotask(() => setReport(true));
    // 開いたとき 1 回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [full, setFull] = useState<MapOpen | null>(null);
  // 見出しの「推定の位置」の説明を出しているか
  const [about, setAbout] = useState(false);
  // 街の模型：隣の土地を出すか、ハザードのタブで選んだ種類、模型が出せるか（出せなければ平らな地図）、土地に接する道路（地理院の地図）
  const [neighbors, setNeighbors] = useState(false);
  const [hazPick, setHazPick] = useState<HazardPick>("flood");
  const [has3d, setHas3d] = useState(true);
  // 3D の部品（JS の塊）を読めなかった（WebGL が無いのとは別）。右下に一言と「読み直す」（attempt で模型を作り直す）
  const [modelUnread, setModelUnread] = useState(false);
  const [modelAttempt, setModelAttempt] = useState(0);
  // 新しい版が出た・ログインが切れたと分かったら、「読み直す」を「ページを読み込み直す」に（オフラインの間は null）
  const reloadNeeded = useReloadNeeded();
  const [front, setFront] = useState<FrontRoad[] | null>(null);
  const scene = useRef<PropertyScene | null>(null);
  // 大きく見る画面に渡す模型（描くときに ref を読まないよう、できたときに覚えておく）
  const [sceneApi, setSceneApi] = useState<PropertyScene | null>(null);
  // 地球から降りる演出が、最後の見え方を模型の着地の見え方にそろえられるよう、模型の見え方を出す関数を置く
  useEffect(() => (sceneApi ? setLandingSource(() => sceneApi.introFrame()) : undefined), [sceneApi]);
  // 謄本・公図の請求に貼る地番：押して選んだ筆（概要の「隣の土地」・地番の詳しい画面・街の模型・拡大した地図で同じものを選ぶ）。
  // 地番は登記の地番。物件ごとに空から（この画面は物件ごとに作り直す）
  const [picked, setPicked] = useState<Neighbor[]>([]);
  const togglePick = (n: Neighbor) => {
    const k = pickKey(n);
    setPicked((cur) =>
      cur.some((x) => pickKey(x) === k)
        ? cur.filter((x) => pickKey(x) !== k)
        : [...cur, { kuiki: n.kuiki, chiban: registryChiban(n.chiban) }],
    );
  };
  // 隣の土地の配置図の材料（隣の筆の方角と接する長さ）と、押した筆を光らせる印（配置図と街の模型）
  const plan = useNeighborPlan(result.lat, result.lng, data.parcels);
  const [flashed, setFlashed] = useState<{ key: string; n: number } | null>(null);
  // 街の模型を大きく見る（全画面で自由に動かす。components/app/big-model.tsx）と、そのときの表示
  const [big, setBig] = useState(false);
  const [bigLayers, setBigLayers] = useState<FreeLayers>({ lots: true, nb: true, zone: false, haz: false, road: true });
  const pick: ParcelPick = {
    list: picked,
    toggle: togglePick,
    set: setPicked,
    onMap: () => {
      setDetail(null);
      setFull({ parcels: true });
    },
    plan,
    flashed,
    flash: (n) => {
      const key = pickKey(n);
      setFlashed((f) => ({ key, n: (f?.n ?? 0) + 1 }));
      scene.current?.flashNeighbor(key);
    },
    renderPlan: () =>
      plan.status === "ok" ? (
        <NeighborPlanView
          plan={plan}
          tone="light"
          picked={new Set(picked.map(pickKey))}
          flash={flashed}
          motion={motion}
          onTap={(l) => {
            const n = { kuiki: l.kuiki, chiban: l.chiban };
            togglePick(n);
            setFlashed((f) => ({ key: l.key, n: (f?.n ?? 0) + 1 }));
            scene.current?.flashNeighbor(l.key);
          }}
        />
      ) : plan.status === "loading" ? (
        <NeighborPlanSkeleton tone="light" />
      ) : null,
  };
  // レポートに入れない項目（レポートの画面で選ぶ）
  const [off, setOff] = useState<ReadonlySet<SectionKey>>(() => new Set());
  const addr = useCopy();
  const shareCopy = useCopy();
  const reportCopy = useCopy();
  const checklist = useChecklist(result);
  // 書類の差出人（照会文・調査メモ・案内図に入れる。端末の中だけ）
  const sender = useSender();
  // 現地の写真メモ（端末の中だけ。撮影場所などの情報は消して保存。調査メモに入れる）
  const photos = useSitePhotos(pid);
  // 物件の画面の上のカメラから開く「現地の写真」（MF-15）
  const [photosOpen, setPhotosOpen] = useState(false);
  // 読み込めたデータ（文面・下書き・地番の一覧の入力）。共有の文の先頭に、要注意点と次にやること（済んだ印も）を入れる。
  // レポートで外した項目は抜く（地番の一覧は外した項目に関係なく全部）
  const loadedData = loaded(data);
  const input = pickSections(
    { ...loadedData, triage: data.triage, done: checklist.done },
    off,
  );
  /** 結果の文面の中身（要点・詳しく。あなたの確認の記録も入る。lib/app/report.ts） */
  const reportDoc = () => buildReport(result, input, { detail: reportLen, date: new Date(), area: lotAreaText, records });
  /** 共有・コピーの文 */
  const summaryText = () => docText(reportDoc());
  /** 書類を開く（レポートのシート・書類・出力のページから。コピー・印刷は開いたシートの中の、押した操作で呼ぶ） */
  const openDoc = (kind: DocKind) => {
    setReport(kind === "copy");
    setReportText(kind === "copy");
    setTriage(kind === "triage");
    setTodoFocus(null);
    setDraft(kind === "draft");
    setGuide(kind === "guide");
    setMemo(kind === "memo");
    setInquiry(kind === "inquiry");
    setParcelsDoc(kind === "parcels");
  };
  /** 重説の下書きの入力（いつも全部の項目。あなたが確かめた結果を入れる） */
  const draftInput = () => ({ ...loadedData, confirmed: confirmedItems(records) });
  /**
   * 隣地の筆の数：道路などの可能性がある筆（roadLike）を除いた数。地番の書類の「隣地（境界の確認・承諾の相手・N筆）」と同じ数にする
   * （前は境界が接している筆の全部を数え、書類の隣地の数と合わなかった。確かめ直し 5・6 の確かめ直しの LOW-3）
   */
  const lotCount = (pl: { neighbors: string[]; roadLike?: string[] }) => {
    const road = new Set(pl.roadLike ?? []);
    return pl.neighbors.filter((n) => !road.has(n)).length;
  };
  /** レポートのシートの、書類ごとの状態の行（シートを開いているときだけ作る） */
  const reportStatus = (): Partial<Record<DocKind, DocStatus>> => {
    const pl = loadedData.parcels;
    const rows = buildDraft(result, draftInput()).flatMap((x) => x.rows);
    const checks = rows.filter((r) => r.check).length;
    const conf = rows.filter((r) => r.confirmed).length;
    const { pending, failed } = data.triage;
    return {
      inquiry: { text: `宛先：${inquiryDept}`, tone: "ok" },
      parcels:
        data.parcels.status === "loading"
          ? { text: "地番を読み込み中", tone: "busy" }
          : !pl?.target
            ? { text: "地番がわかりません", tone: "muted" }
            : pl.offLot
              ? { text: `${pointName(result.picked)}の筆（参考）`, tone: "warn" }
              : { text: lotCount(pl) ? `物件の筆＋隣地 ${lotCount(pl)}筆` : "物件の筆", tone: pl.reference ? "warn" : "ok" },
      guide: { text: "詳細図と広域図を A4 に", tone: "ok" },
      memo: pending.length
        ? { text: `${itemList(pending.slice(0, 2))}を読み込み中`, tone: "busy" }
        : failed.length
          ? { text: `読めないデータ ${failed.length}つ`, tone: "warn" }
          : { text: recordsDone ? `データそろった・記録${recordsDone}件` : "データがそろいました", tone: "ok" },
      draft: checks ? { text: `要確認 ${checks}${conf ? `・確認済み ${conf}` : "か所"}`, tone: "warn" } : { text: conf ? `確認済み ${conf}・要確認なし` : "要確認なし", tone: "ok" },
      copy: { text: `${REPORT_SECTIONS.length - off.size}項目を入れる`, tone: "ok" },
    };
  };
  // 書類・出力のタイルで選んだ書類を、この物件の画面が出たらすぐ開く
  const myKey = favoriteKey(itemOf(query, result));
  useEffect(() => {
    if (!wanted || wanted.key !== myKey) return;
    const { kind } = wanted;
    queueMicrotask(() => {
      openDoc(kind);
      onWantedDone();
    });
    // openDoc は状態を入れるだけ（毎回同じ）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, myKey, onWantedDone, setReport]);
  // 書類・出力のページに出す、この物件の調査の状態（lib/app/doc-status.ts）。数と文字だけを見て入れ直す
  const actionsLeft = data.triage.actions.filter((a) => !checklist.done.has(a.id)).length;
  const actionsTotal = data.triage.actions.length;
  // 名前の並びの鍵（名前に「・」が入るので、名前に無い改行でつなぐ。前は「・」で分け直して「都市計画・法令」が 2 つになっていた）
  const pendingKey = data.triage.pending.join("\n");
  const failedKey = data.triage.failed.join("\n");
  const recordsDone = recordsDoneCount(records);
  useEffect(() => {
    publishDocStatus({
      key: myKey,
      headline: data.triage.headline,
      pending: pendingKey ? pendingKey.split("\n") : [],
      failed: failedKey ? failedKey.split("\n") : [],
      actionsLeft,
      actionsTotal,
      records: recordsDone,
    });
  }, [myKey, data.triage.headline, pendingKey, failedKey, actionsLeft, actionsTotal, recordsDone]);
  useEffect(() => () => publishDocStatus(undefined), []);

  const m = result.municipality;
  const p = result.parcel;
  const found = p && !result.picked ? p : undefined;
  // 道路種別の照会文の宛先：分かっていれば道路種別の窓口（市区町村名を頭に）、無ければ建築の担当課（lib/app/inquiry-template.ts）
  const inquiryDept = inquiryDeptOf(result);
  const title = `${displayAddress(result.matchedAddress)}${found ? ` ${chibanLabel(found.chibanRaw)}` : ""}`;
  const longTab = TABS.find((t) => t.key === tab)?.long ?? "";

  // スクロールで見出しが流れたら、上に住所のバーを出す（タブの切り替えはその下に留まる）
  const root = useRef<HTMLDivElement>(null);
  useShrink(root, 140);
  const screenH = useScreenHeight(root);
  // 見出しの最小の高さ。文字が大きい・住所が長いときは内容に合わせて伸ばし、地図の操作や出典と重ねない。
  const heroH = Math.round(Math.max(330, (screenH ?? 760) * 0.6));
  const heroBox = useRef<HTMLDivElement>(null);
  /** 右下の「大きく見る」と出典（模型の札をここに重ねない） */
  const bigBtn = useRef<HTMLButtonElement>(null);
  const creditBox = useRef<HTMLParagraphElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropBox = useRef<HTMLDivElement>(null);
  // シートが模型を覆いきったら模型を描かない
  const [covered, setCovered] = useState(false);
  const [flatCenter, setFlatCenter] = useState(300);
  // 模型の割り付け：土地を見出しの字とシートのあいだに置き、スクロールではその半分の速さで上へ（奥にあるように見せる）。
  // 札は上のボタン・見出しの字・シートに重ねない。模型ができたときにも測る（placeScene）
  const placeScene = useRef<() => void>(() => {});
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const place = () => {
      const box = backdropBox.current?.getBoundingClientRect();
      const sheet = sheetRef.current?.getBoundingClientRect();
      const text = textRef.current?.getBoundingClientRect();
      const top = topRef.current?.getBoundingClientRect();
      if (!box || !sheet || !text || !top || !box.height) return;
      const y = Math.max(0, el.scrollTop);
      const zoom =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            "--app-zoom",
          ),
        ) || 1;
      const sheetTop = sheet.top - box.top;
      const textBottom = text.bottom - box.top;
      const centerY = (textBottom + sheetTop) / 2 + y * 0.5;
      const bar = 56 * zoom;
      const cover = Math.min(
        1,
        Math.max(0, y / Math.max(1, sheetTop + y - bar)),
      );
      scene.current?.setLayout({
        centerY,
        sheetTop,
        topLimit: Math.max(top.bottom - box.top, y > 4 ? bar : 0) + 4,
        // 見出しの字の行ごとの四角（字の右の空いた所には札を出せる）
        avoid: [
          ...(textRef.current?.children ?? []),
          ...[bigBtn.current, creditBox.current].filter(
            (c): c is HTMLButtonElement | HTMLParagraphElement => !!c,
          ),
        ].map((c) => {
          const r = c.getBoundingClientRect();
          return {
            l: r.left - box.left - 8,
            t: r.top - box.top - 6,
            r: r.right - box.left + 8,
            b: r.bottom - box.top + 6,
          };
        }),
        cover,
      });
      setCovered(cover > 0.985);
      if (y < 1) setFlatCenter(centerY);
    };
    placeScene.current = place;
    let frame = 0;
    const onScroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          place();
        });
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    if (sheetRef.current) ro.observe(sheetRef.current);
    if (textRef.current) ro.observe(textRef.current);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      cancelAnimationFrame(frame);
      placeScene.current = () => {};
    };
  }, [scroller]);
  // 初めて模型を見たときだけ「横になぞると回せます」（触るか、少し経ったら消す）
  const [rotHint, setRotHint] = useState(false);
  const seenRot = () => {
    setRotHint(false);
    try {
      localStorage.setItem("michilu:hint:rotate", "1");
    } catch {
      // 残せなくても続ける
    }
  };
  useEffect(() => {
    if (!has3d) return;
    let seen = true;
    try {
      seen = localStorage.getItem("michilu:hint:rotate") === "1";
    } catch {
      // 読めなければ出さない
    }
    if (seen) return;
    const a = window.setTimeout(() => setRotHint(true), 3400);
    const b = window.setTimeout(seenRot, 9400);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [has3d]);
  // 街の模型を大きく見る：シートは下へ、見出しは上へ消え、模型が画面いっぱいに広がって指で自由に動かせる
  const enterBig = () => {
    const s = scene.current;
    if (!s) return;
    seenRot();
    if ((scroller.current?.scrollTop ?? 0) > 0) scroller.current?.scrollTo({ top: 0 });
    setDetail(null);
    // 開いていたタブに合わせて、最初に出すものを決める（法令は用途地域、ハザードはハザードマップの色）
    const l: FreeLayers = { lots: true, nb: true, zone: tab === "law", haz: tab === "hazard", road: tab !== "hazard" };
    setBigLayers(l);
    s.setLayers(l);
    s.setFree(true, { top: 120, bottom: 170 });
    document.documentElement.dataset.pvBig = "1";
    setBig(true);
  };
  const exitBig = useCallback(() => {
    delete document.documentElement.dataset.pvBig;
    setBig(false);
    scene.current?.setFree(false);
    // シートが戻りきってから、模型の割り付けを測り直す
    window.setTimeout(() => placeScene.current(), 700);
  }, []);
  // ほかのページへ移ったら閉じる。物件の画面を離れるときも印を外す
  useEffect(() => {
    if (barHidden && big) queueMicrotask(exitBig);
  }, [barHidden, big, exitBig]);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.pvBig;
    },
    [],
  );
  // 見出しの上で指を横になぞると模型が回り、2本指で寄る（縦はいつものスクロール。ボタンの上は触らない）
  const onHeroPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = scene.current;
    if (!s) return;
    const ev = e.nativeEvent;
    if (e.type === "pointerdown") {
      if ((e.target as Element).closest("button, a")) return;
      if (rotHint) seenRot();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 押さえ続けられない端末でも、動きはそのまま渡す
      }
      s.pointerDown(ev);
    } else if (e.type === "pointermove") s.pointerMove(ev);
    else if (e.type === "pointerup") s.pointerUp(ev);
    else s.pointerCancel(ev);
  };
  // トラックパッドの2本指の広げ・すぼめ（ctrl＋ホイール）で寄る。ふつうのホイールはスクロール
  useEffect(() => {
    const el = heroBox.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || !scene.current) return;
      e.preventDefault();
      scene.current.wheel(e);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    // 2本指を置いている間は、画面をスクロールさせない（2本指の上下の動きを模型の移動に使う。1本指の縦はいつものスクロール）
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length >= 2 && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", onTouch, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onTouch);
    };
  }, []);
  // 再開のために、開いているタブ・シートと止まったときのスクロール位置を残す（この物件の鍵があるときだけ）
  // 開いているシート（確認の記録のシートは「record:road」。lib/app/record-resume.ts）
  // （レポート・書類・次にやることも。開いているのは 1 つ：書類はレポートから開くとレポートに代わる）
  const detailKind = recordTopic
    ? recordSheetName(recordTopic)
    : (detail?.kind ??
      (inquiry ? docSheetName("inquiry") : parcelsDoc ? docSheetName("parcels") : memo ? docSheetName("memo") : draft ? docSheetName("draft") : guide ? docSheetName("guide") : triage ? TODO_SHEET : report ? REPORT_SHEET : undefined));
  const ll = plainPoint(query, result) ? `${result.lat},${result.lng}` : "";
  useEffect(() => {
    if (!pid) return;
    saveResume({
      pid,
      label: title,
      historyKey: myKey,
      ll: ll ? (ll.split(",").map(Number) as [number, number]) : undefined,
      tab,
      sheet: detailKind,
      scroll: scroller.current?.scrollTop ?? 0,
    });
  }, [pid, title, myKey, ll, tab, detailKind, scroller]);
  // 物件を閉じたら（戻る・ほかの物件）、残した記録のシートを消す（PC と同じ。調べ直したときにひとりでに開かないように）
  // （iPad を回して PC の画面になったときは消さない。戻したときに開き直す。MF-11）
  useEffect(
    () => () => {
      if (!matchMedia("(min-width: 1024px)").matches) dropResumeRecordSheet(pid);
    },
    [pid],
  );
  // スクロール中は下部操作バーを薄くし、止まったら戻す（止まった位置を再開のために残す）
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let timer = 0;
    let on = false;
    const onScroll = () => {
      // 別のページ（履歴など）を見ている間のスクロールは、この物件のものではない
      if (!root.current || root.current.offsetParent === null) return;
      if (!on) {
        on = true;
        setScrolling(true);
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        on = false;
        setScrolling(false);
        if (pid)
          saveResume({
            pid,
            label: title,
            historyKey: myKey,
            ll: ll
              ? (ll.split(",").map(Number) as [number, number])
              : undefined,
            tab,
            sheet: detailKind,
            scroll: el.scrollTop,
          });
      }, 160);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, [scroller, pid, title, myKey, ll, tab, detailKind]);
  // 横向きのスマホ（画面の高さ 500px 未満）：物件を開いたら、模型ではなくタブから見せる（模型の場所が無い。地球の演出が消えてから。
  // 前回の位置へ戻すときはしない）
  useEffect(() => {
    const el = scroller.current;
    const panel = sheetRef.current;
    if (hold || !el || !panel) return;
    if (resume?.scroll || window.innerHeight >= 500) return;
    // 模型の高さが決まるまで少し動くので、数回合わせ直す（指で動かし始めたらやめる）
    let touched = false;
    const stop = () => {
      touched = true;
    };
    el.addEventListener("touchstart", stop, { passive: true });
    el.addEventListener("wheel", stop, { passive: true });
    const fit = () => {
      if (touched) return;
      const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-zoom")) || 1;
      const top = el.scrollTop + panel.getBoundingClientRect().top - el.getBoundingClientRect().top - 56 * zoom;
      if (top > 1) el.scrollTo(0, top);
    };
    const timers = [100, 400, 900].map((ms) => window.setTimeout(fit, ms));
    return () => {
      timers.forEach(clearTimeout);
      el.removeEventListener("touchstart", stop);
      el.removeEventListener("wheel", stop);
    };
  }, [hold, resume, scroller]);
  // 前回のスクロール位置へ。読み込みで中身が伸びるまで届かないことがあるので、3秒まで何度か試す（届いたら終わり）。
  // 指で動かし始めたらやめる
  const touched = useRef(false);
  useEffect(() => {
    const el = scroller.current;
    const y = resume?.scroll ?? 0;
    if (!el || !y) return;
    const stop = () => {
      touched.current = true;
    };
    el.addEventListener("touchstart", stop, { passive: true });
    el.addEventListener("wheel", stop, { passive: true });
    const timers: number[] = [];
    let done = false;
    const go = () => {
      if (done || touched.current) return;
      if (el.scrollHeight - el.clientHeight >= y) {
        el.scrollTo(0, y);
        done = true;
      }
    };
    const frame = requestAnimationFrame(go);
    for (const ms of [300, 700, 1500, 3000])
      timers.push(window.setTimeout(go, ms));
    return () => {
      cancelAnimationFrame(frame);
      for (const t of timers) clearTimeout(t);
      el.removeEventListener("touchstart", stop);
      el.removeEventListener("wheel", stop);
    };
    // 開いたときの1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 文字を入れている間（キーボードが出ている間）は下部操作バーを隠す
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const check = () => {
      const a = document.activeElement;
      setTyping(!!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA"));
    };
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", check);
    return () => {
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", check);
    };
  }, []);

  // 道路のタブへ切り替えたあとに送る位置の元（タブの中身が描けてから送る。8）
  const roadReveal = useRef<{ base: number } | null>(null);
  // タブの終わりの「‹ 前：…」「次：… ›」
  const adj = tabNeighbors(tab);
  const changeTab = (t: TabKey) => {
    if (t === tab) return;
    setTab(t);
    // 読んでいたパネル内で切り替える。先頭の模型へ戻すと、横向きではタブが画面外に隠れる。
    // 本文を深く読んでいた場合だけ、パネルの先頭まで戻して次の項目を見せる。
    const el = scroller.current;
    const panel = sheetRef.current;
    if (el && panel) {
      const zoom =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue("--app-zoom"),
        ) || 1;
      const panelTop = Math.max(
        0,
        el.scrollTop + panel.getBoundingClientRect().top - el.getBoundingClientRect().top - 56 * zoom,
      );
      // 道路のタブは、公式の地図のボタンと記録の行が下の帯より上に見える所まで送る（中身が描けてから。下の effect）。
      // 道路の種別を読める市（柏崎市）は、読んだ道路のカードが先（71）なので送らない（地図は下の帯から開ける）
      if (t === "road" && !result.links.some((l) => l.read)) {
        const lift = Math.min(panelTop, el.scrollTop + panel.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.4);
        roadReveal.current = { base: el.scrollTop > panelTop ? panelTop : Math.max(el.scrollTop, lift) };
        return;
      }
      if (el.scrollTop > panelTop) {
        el.scrollTo({
          top: panelTop,
          behavior: reducedMotion() ? "auto" : "smooth",
        });
      } else {
        // シートが画面の下の方にある（着いたばかり）ときは、タブが画面の上から約 4 割の所に来るまで持ち上げる（背の低い画面で、
        // 押したタブの中身がほとんど見えなかった。模型はシートの上に見えたまま）
        const lift = Math.min(panelTop, el.scrollTop + panel.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.4);
        if (lift > el.scrollTop + 8) el.scrollTo({ top: lift, behavior: reducedMotion() ? "auto" : "smooth" });
      }
    }
  };
  useEffect(() => {
    const r = roadReveal.current;
    roadReveal.current = null;
    const el = scroller.current;
    if (!r || tab !== "road" || !el) return;
    const id = requestAnimationFrame(() => {
      const main = el.querySelector("[data-road-tab] .docs-main")?.getBoundingClientRect();
      const record = el.querySelector("[data-road-tab] .road-record")?.getBoundingClientRect();
      const bar = document.querySelector(".action-bar .docs-main")?.parentElement?.getBoundingClientRect();
      const tabs = el.querySelector(".sticky-tabs")?.getBoundingClientRect();
      const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-zoom")) || 1;
      const top =
        main && record && bar && tabs
          ? revealTarget({ scrollTop: el.scrollTop, base: r.base, mainTop: main.top, recordBottom: record.bottom, barTop: bar.top, stickyBottom: el.getBoundingClientRect().top + 56 * zoom + tabs.height })
          : r.base;
      if (Math.abs(top - el.scrollTop) > 1) el.scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(id);
    // 切り替えたときだけ（roadReveal に元があるとき）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  // 共有の画面（LINE・メールなど）が出せる端末か（この画面は調べたあとにだけ描くので、サーバーの描画とは食い違わない）
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  // 共有・結果をコピー：読み込み中・読めなかったデータがあるときは、先に結果の文面の画面を開いて知らせる（そこからそのまま共有・コピーできる）
  const shareFirst = () => (data.triage.pending.length || data.triage.failed.length ? openDoc("copy") : void share());
  const share = async () => {
    const text = summaryText();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await shareCopy.copy(text);
  };
  const props: TabProps = {
    result,
    data,
    go: changeTab,
    open: (kind, arg) => setDetail({ kind, arg }),
    expand: (o) => setFull(o ?? {}),
    mapApps: () => setMapApps(true),
    report: () => setReport(true),
    triage: (focus) => {
      setTodoFocus((f) => (focus ? { id: focus, n: (f?.n ?? 0) + 1 } : null));
      setTriage(true);
    },
    checklist,
    pid,
    records,
    statuses,
    record: setRecordTopic,
    has3d,
    neighbors,
    setNeighbors,
    pick,
    hazard: hazPick,
    setHazard: setHazPick,
    front,
    motion,
  };

  // 下部操作バー：いま見ているタブの主役（概要＝レポート、道路＝市町村の道路種別の図か問い合わせ先、法令＝都市計画のくわしい話、
  // ハザード＝市区町村のハザードマップ、周辺＝施設の一覧、相場＝下の取引事例へ）と、脇役の★・共有
  const primary: BarAction = (() => {
    const icon = (I: typeof FileText) => (
      <I size={17} strokeWidth={1.9} absoluteStrokeWidth />
    );
    switch (tab) {
      case "around":
        return {
          label: "施設の一覧",
          icon: icon(Store),
          onClick: () => setDetail({ kind: "pois" }),
        };
      case "price":
        return {
          label: "取引事例を見る",
          icon: icon(Receipt),
          onClick: () =>
            document.getElementById("pv-deals")?.scrollIntoView({
              behavior: reducedMotion() ? "auto" : "smooth",
              block: "start",
            }),
        };
      case "road": {
        const link = result.links[0];
        const offline = m.coverage === "none" || m.coverage === "outside" || m.coverage === "unknown";
        // 物件の地図を開いて戻ってきて、道路種別をまだ記録していないときは、記録を主役にする（地図はタブの上のボタンから開ける。R12）
        if (roadVisit && !records.items.road?.kind?.done)
          return {
            label: "種別・幅員を記録",
            title: "種別・幅員を記録（道路の確認の記録を開く）",
            icon: icon(Pencil),
            onClick: () => setRecordTopic("road"),
          };
        // 字は帯に入る長さにする（前は「さいたま市の道路種別の図」が切れていた。COPY-05）。読み上げは市の名前まで
        return link && !offline
          ? {
              label: "道路種別の図",
              title: `道路種別の図を開く（${m.name}・新しいタブ）`,
              icon: icon(Route),
              href: link.url,
              onClick: () => noteMapOpen(pid, link, roadMapKind(link, offline)),
            }
          : {
              label: "問い合わせ先",
              icon: icon(Phone),
              onClick: () => setDetail({ kind: "contact" }),
            };
      }
      case "law":
        return data.zoning.status === "ok"
          ? {
              label: "都市計画の詳細",
              title: "都市計画の詳細を開く（都市計画のくわしい話）",
              icon: icon(Landmark),
              onClick: () => setDetail({ kind: "zoning" }),
            }
          : {
              label: "問い合わせ先",
              icon: icon(Phone),
              onClick: () => setDetail({ kind: "contact" }),
            };
      case "hazard": {
        const h = data.hazard;
        const g = h.status === "ok" ? groupHazardMaps(h.maps)[0] : undefined;
        const map =
          h.status === "ok"
            ? g
              ? { url: g.url, label: hazardMapName(m.name, g.kinds) }
              : { url: wagamachiUrl(h.muniCd), label: WAGAMACHI_NAME }
            : { url: `https://disaportal.gsi.go.jp/maps/?ll=${result.lat.toFixed(6)},${result.lng.toFixed(6)}&z=16&base=pale&vs=c1j0l0u0t0h0z0`, label: KASANERU_NAME };
        return {
          label: "ハザードマップ",
          title: `ハザードマップを開く（${m.name}・新しいタブ）`,
          icon: icon(Waves),
          href: map.url,
          // 開いたことを覚える（ハザードの記録の方法の初めの値「公式サイト」と出典。わがまち・重ねるは参考の地図。lib/app/map-visit.ts）
          onClick: () => noteMapOpen(pid, map, hazardMapKind(map)),
        };
      }
      default:
        return {
          label: "レポートを作成",
          icon: icon(FileText),
          onClick: () => setReport(true),
        };
    }
  })();
  const secondary: BarAction[] = [
    {
      label: "",
      title: favorite ? "お気に入りから外す" : "お気に入りに保存",
      icon: <FavStar on={favorite} size={20} off="#fff" />,
      onClick: onFavorite,
      pressed: favorite,
    },
    {
      label: "共有",
      icon: <Share2 size={16} strokeWidth={1.9} absoluteStrokeWidth />,
      onClick: shareFirst,
    },
  ];

  // 見出しの札：面積・坪、推定の位置・地番参考図（押すと説明）、同じ地番がほかにある
  const shownParcel =
    data.parcels.status === "ok" ? data.parcels.parcel : undefined;
  const lotParcel =
    shownParcel &&
    isLotChiban(shownParcel.chibanRaw) &&
    pointOffLot(data.parcels) === undefined
      ? shownParcel
      : undefined;
  // 住所で調べたときの筆は「住所の地点にある筆」で、物件の筆とは限らない（住居表示と地番は別もの。地点が隣の筆に
  // 乗ることもある）。大きな見出しは住所のままにして、地番は参考の札で出す（面積も見出しには出さない）
  const lotIsProperty = data.parcels.status === "ok" && data.parcels.kind !== "address";
  const lotNumber = lotParcel && lotIsProperty ? registryChiban(lotParcel.chibanRaw) : undefined;
  const refLot = lotParcel && !lotIsProperty ? registryChiban(lotParcel.chibanRaw) : undefined;
  const lotArea = lotParcel && lotIsProperty ? parcelAreaM2(lotParcel) : undefined;
  // 書類に入れる面積の目安（推定の位置・参考図の筆は丸める）
  const lotRough = !!(lotParcel?.estimated || lotParcel?.sanko);
  // 上の帯と見出しの「コピー」の名前：地番で調べた筆は地番まで写すので「住所と地番」（写すものと名前を合わせる）
  const copyName = copyHasLot(result) ? "住所と地番" : "住所";
  const lotAreaText = lotArea ? `約${areaLabel(lotArea, lotRough)}㎡（約${tsuboNum(lotArea, lotRough)}坪）` : undefined;
  const eyebrow = result.addressKept
    ? "住所で調べて、地図で場所を直した"
    : result.picked
    ? "地図で選んだ地点"
    : found
      ? "地番で調べた土地"
      : "住所で調べた場所";
  const where = displayAddress(result.matchedAddress);
  const chips = (
    <>
      {refLot && (
        <HeroChip onClick={() => setDetail({ kind: "parcel" })} icon={<Landmark size={13} strokeWidth={2} absoluteStrokeWidth />}>
          住所の地点の筆 {refLot}（参考）
        </HeroChip>
      )}
      {lotArea && (
        <HeroChip>
          約{areaLabel(lotArea, !!(lotParcel?.estimated || lotParcel?.sanko))}㎡
          <span className="opacity-60">・</span>
          {lotParcel?.estimated || lotParcel?.sanko
            ? `約${tsuboNum(lotArea, true)}坪（目安）`
            : `${tsuboNum(lotArea)}坪`}
        </HeroChip>
      )}
      {lotParcel && (lotParcel.estimated || lotParcel.sanko) && (
        <HeroChip
          tone="gold"
          onClick={() => setAbout((v) => !v)}
          icon={<CircleHelp size={13} strokeWidth={2} absoluteStrokeWidth />}
        >
          {lotParcel.sanko ? "市の地番参考図" : lotParcel.estimated === "low" ? "公図から推定（ずれ大きめ）" : "公図から推定した位置"}
        </HeroChip>
      )}
      {!!result.parcelOthers && (
        <HeroChip tone="warn" onClick={() => setDetail({ kind: "parcel" })}>
          同じ地番がほかに{result.parcelOthers}件
        </HeroChip>
      )}
      {/* 地図データで筆が重なる所（古い地図と新しい地図が両方ある所など）。押すと候補の地番と確かめ方 */}
      {!!shownParcel?.overlaps?.length && (
        <HeroChip tone="warn" onClick={() => setDetail({ kind: "parcel" })} icon={<CircleHelp size={13} strokeWidth={2} absoluteStrokeWidth />}>
          要確認：筆が重なる所
        </HeroChip>
      )}
    </>
  );
  // 出典（模型に使っているもの。タブで変わる）。どのタブの出典も同じ枠に重ねて、いちばん長いタブの高さを取っておく
  // （タブを変えても、上の「大きく見る」ボタンが動かず、出典の字とも重ならないように）
  const creditFor = (t: TabKey) =>
    [
      has3d
        ? "地図：国土地理院ベクトルタイル（建物の高さは目安）"
        : "地図：地理院タイル",
      lotParcel
        ? lotParcel.sanko
          ? "筆：市町村の地番参考図"
          : lotParcel.estimated
            ? "筆：登記所備付地図データ（法務省）から推定した位置"
            : "筆：登記所備付地図データ（法務省）を加工"
        : "",
      t === "law" ? "用途地域：国土交通省 都市計画決定GISデータ" : "",
      t === "hazard" ? "ハザード：重ねるハザードマップ（国土地理院）" : "",
      t === "around"
        ? "施設・駅の出入口：© OpenStreetMap contributors・駅・学区：国土数値情報"
        : "",
      t === "price" ? "地価：国土数値情報（地価公示・地価調査）" : "",
    ].filter(Boolean);

  return (
    <div ref={root} className="pv-page relative text-white">
      {/* いちばん奥：街の模型（拡大・縮小する枠の外の置き場に出す） */}
      {sceneSlot &&
        createPortal(
          <PropertyBackdrop
            key={modelAttempt}
            result={result}
            data={data}
            tab={tab}
            motion={motion}
            hold={hold}
            neighbors={neighbors}
            picked={picked}
            hazard={hazPick}
            visible={big || (!barHidden && !covered)}
            hazLayer={big && bigLayers.haz}
            onReady={(api) => {
              scene.current = api;
              setSceneApi(api);
              if (api) placeScene.current();
            }}
            onFlat={() => setHas3d(false)}
            onUnread={() => setModelUnread(true)}
            onFront={setFront}
            flatCenter={flatCenter}
            boxRef={backdropBox}
          />,
          sceneSlot,
        )}

      {/* スクロールしたら上に出る細いバー：戻る・地番か住所（押すとコピー）・見ているタブ・★ */}
      <div className="pointer-events-none sticky top-0 z-20 h-0">
        <div
          className="compact-bar pointer-events-auto flex items-center gap-[6px] px-[8px]"
          style={{
            height: 56,
            background:
              "linear-gradient(180deg, rgba(14,24,42,0.66) 0%, rgba(14,24,42,0.54) 100%)",
            borderBottom: "1px solid rgba(255,255,255,0.12)",
            backdropFilter: "blur(20px) saturate(140%)",
            WebkitBackdropFilter: "blur(20px) saturate(140%)",
          }}
        >
          <button
            onClick={onBack}
            aria-label={backLabel}
            className="press flex size-[44px] shrink-0 items-center justify-center rounded-full"
          >
            <ChevronLeft
              size={24}
              strokeWidth={2}
              absoluteStrokeWidth
              color="#fff"
            />
          </button>
          <button
            onClick={() => addr.copy(copyText(result))}
            aria-label={`${copyName}をコピー`}
            className="min-w-0 flex-1 text-left"
          >
            <span
              className="block truncate font-semibold leading-none"
              style={{ fontSize: 16 }}
            >
              {lotNumber ? (
                <>
                  <span
                    className="mr-[6px] font-medium"
                    style={{ fontSize: 12, color: "#ffe2a3", letterSpacing: 1 }}
                  >
                    地番
                  </span>
                  {lotNumber}
                </>
              ) : (
                where
              )}
            </span>
            <span
              className="mt-[4px] block truncate leading-none"
              style={{
                fontSize: 11,
                color: addr.done ? "#a6f0c6" : "rgba(255,255,255,0.66)",
              }}
            >
              {addr.done
                ? `${copyName}をコピーしました`
                : `${lotNumber ? `${where}・` : ""}${longTab}`}
            </span>
          </button>
          <button
            onClick={onFavorite}
            aria-label={favorite ? "お気に入りから外す" : "お気に入りに保存"}
            aria-pressed={favorite}
            className="press flex size-[44px] shrink-0 items-center justify-center rounded-full"
          >
            <FavStar on={favorite} size={21} off="#fff" />
          </button>
        </div>
      </div>

      {/* 見出し（街の模型が見える所）。指で横になぞると模型が回る */}
      <div
        ref={heroBox}
        className="pv-hero relative flex select-none flex-col"
        style={{ minHeight: heroH, touchAction: "pan-y" }}
        onPointerDown={onHeroPointer}
        onPointerMove={onHeroPointer}
        onPointerUp={onHeroPointer}
        onPointerCancel={onHeroPointer}
        onClick={() => {
          // 模型の土地をたたいたら、地番の詳しい画面。隣の土地を出しているときは、隣の筆をたたくと選ぶ・外す
          const s = scene.current;
          if (!s) return;
          if (s.takeLotTap()) {
            setDetail({ kind: "parcel" });
            return;
          }
          const nb = s.takeNeighborTap();
          if (nb) {
            const [kuiki, chiban] = nb.split("|");
            togglePick({ kuiki, chiban });
          }
        }}
      >
        <PropertyHero
          eyebrow={eyebrow}
          lot={lotNumber}
          title={where}
          address={copyText(result).normalize("NFKC")}
          copyName={copyName}
          onCopy={() => addr.copy(copyText(result))}
          copied={addr.done}
          chips={chips}
          note={
            // 住所の書き間違いを直して出した（「南大道り」→「南大通り」で表示）／入れたとおりに探したあと
            literal ? (
              <FixNote literal from={literal.from} to={literal.to} onSwitch={literal.query ? () => onPick(literal.query!) : undefined} />
            ) : result.fix ? (
              <FixNote from={result.fix.from} to={result.fix.to} onSwitch={result.fix.query && onLiteral ? () => onLiteral(result.fix!) : undefined} />
            ) : undefined
          }
          more={
            lotParcel && (lotParcel.estimated || lotParcel.sanko) ? (
              <Expand open={about}>
                <div>
                  <p
                    className="mt-[8px] max-w-[300px] rounded-[14px] px-[11px] py-[8px] leading-[1.55]"
                    style={{
                      fontSize: 12,
                      color: "rgba(255,255,255,0.88)",
                      background: "rgba(10,16,30,0.55)",
                      textShadow: "none",
                    }}
                  >
                    {lotParcel.sanko
                      ? "この筆の形は、市町村の地番参考図から作ったものです。登記所の地図とは違うことがあります。公図・地積測量図で確かめてください。"
                      : estimatedBanner(lotParcel.estimated ?? "high", result.municipality.codes)}
                  </p>
                </div>
              </Expand>
            ) : undefined
          }
          onBack={onBack}
          backLabel={backLabel}
          favorite={favorite}
          onFavorite={onFavorite}
          onShare={shareFirst}
          photos={photos.items.length}
          onPhotos={() => setPhotosOpen(true)}
          named={named}
          topRef={topRef}
          textRef={textRef}
        />
        {/* 右下：街の模型を大きく見る（模型が出せない端末は、平らな地図を大きく）と、その下に出典。ボタンは出典の枠の上に積むので重ならない */}
        <div className="pv-map-tools pointer-events-none relative z-[3] mt-auto flex flex-col items-end gap-[7px] px-[12px] pb-[10px] pt-[24px]">
          {/* 3D の部品を読めなかったとき：黙って平らな地図にせず、そう言って読み直せるように（PC の舞台と同じ。WebGL が無い端末は今までどおり平らな地図だけ） */}
          {modelUnread && (
            <div role="alert" className="pointer-events-auto flex items-center gap-[8px] rounded-full py-[4px] pl-[12px] pr-[4px] font-semibold text-white" style={{ ...LIGHT_GLASS, fontSize: 12, textShadow: "none" }}>
              街の模型を読み込めませんでした
              <button
                type="button"
                onClick={() => {
                  if (reloadNeeded) return reloadKeepingSearch();
                  setModelUnread(false);
                  setHas3d(true);
                  setModelAttempt((n) => n + 1);
                }}
                className="press relative h-[30px] rounded-full bg-white px-[11px] font-semibold after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']"
                style={{ fontSize: 12, color: "#1b3f73" }}
              >
                {reloadNeeded ? "ページを読み込み直す" : "読み直す"}
              </button>
            </div>
          )}
          <button
            ref={bigBtn}
            onClick={has3d ? enterBig : () => setFull({})}
            aria-label={has3d ? "街の模型を大きく見る（指で自由に動かせる）" : "地図を大きく見る"}
            // 押せる所は上へ 8px・下へ 3px（下の出典との間の半分）広げる（見た目はそのまま。A11Y-09）
            className="pv-bigbtn press pointer-events-auto relative flex h-[36px] items-center gap-[6px] rounded-full pl-[11px] pr-[13px] font-semibold text-white after:absolute after:inset-x-0 after:-bottom-[3px] after:-top-[8px] after:content-['']"
            style={{ ...LIGHT_GLASS, fontSize: 12.5, textShadow: "none" }}
          >
            <Maximize2 size={15} strokeWidth={2} absoluteStrokeWidth />
            {has3d ? "大きく見る" : "地図を大きく"}
          </button>
          <p
            ref={creditBox}
            className="pv-credit grid max-w-[300px] text-right leading-[1.35]"
            style={{
              fontSize: 9,
              color: "rgba(255,255,255,0.62)",
              textShadow: "0 1px 2px rgba(0,0,0,0.6)",
            }}
          >
            {TABS.map(({ key }) => (
              <span
                key={key}
                aria-hidden={key !== tab}
                className={`col-start-1 row-start-1 ${key === tab ? "" : "invisible"}`}
              >
                {creditFor(key).map((c) => (
                  <span key={c} className="block">
                    {c}
                  </span>
                ))}
              </span>
            ))}
          </p>
        </div>
        {/* ヒントの出入りで、読んでいるタブの位置を動かさない。非表示の間も場所を保つ */}
        <div aria-hidden={!rotHint} className={`pv-rothint pointer-events-none relative z-[3] mx-[14px] mb-[10px] flex ${rotHint ? "" : "invisible"}`}>
          <span className="flex items-center gap-[7px] rounded-full px-[14px] py-[8px] font-semibold text-white" style={{ background: "rgba(10,16,30,0.62)", border: "1px solid rgba(255,255,255,0.2)", fontSize: 12.5 }}>
            <Hand size={16} strokeWidth={2} absoluteStrokeWidth className="pv-rothand" />
            横になぞると回せます
          </span>
        </div>
      </div>

      {/* すりガラスのシート（タブの切り替えと中身） */}
      <div
        ref={sheetRef}
        className="pv-sheet relative"
        style={{ minHeight: Math.max(0, (screenH ?? 760) - 56) }}
      >
        <div aria-hidden className="flex h-[18px] items-center justify-center">
          <span className="h-[5px] w-[38px] rounded-full bg-white/30" />
        </div>
        {/* タブの切り替えは、見出しが流れても上のバーの下に留まる */}
        <div
          className="sticky-tabs pv-tabs sticky z-[15] pb-[4px]"
          style={{ top: 56 }}
        >
          <TabSegments tab={tab} onTab={changeTab} />
        </div>
        <Banner
          dark
          loading={loading && !offline}
          error={searchFailNow(error, offline) ?? (offline ? OFFLINE : null)}
          // オフラインの間も、読めなかったデータを数えて読み直せる（つながるまで待ち、つながると読む）
          action={offline && data.triage.failed.length > 0 ? <RetryAllButton count={data.triage.failed.length} tone="glass" /> : undefined}
          notice={
            notice ?? (shareCopy.done ? "共有の文をコピーしました" : null)
          }
          onDismiss={onDismiss}
        />
        <PlaceNote
          query={query}
          result={result}
          data={data}
          onPick={onPick}
          // 帯のボタン（「その筆を見る」「もう一方を見る」）で開く地点は、地図で選んだ場所ではないので覚えない
          onPickPoint={(lat, lng) => onPickPoint(lat, lng, "plain")}
          onFix={onFix}
          onHowto={() => setParcelsDoc(true)}
          place={place}
          onForgetPlace={onForgetPlace}
          onShowLot={onShowLot}
        />
        <div
          key={tab}
          role="tabpanel"
          id={TAB_PANEL_ID}
          aria-labelledby={tabId(tab)}
          // 中の字は長押しで選べる（ボタン・リンクは選ばない。app/globals.css。CMP-09）
          data-copyable
          className="pv-pane px-[14px] pt-[10px]"
          style={{ paddingBottom: BAR_PAD + 18 }}
        >
          {tab === "basic" && <BasicTab {...props} />}
          {tab === "road" && <RoadTab {...props} />}
          {tab === "law" && <LawTab {...props} />}
          {tab === "hazard" && <HazardTab {...props} />}
          {tab === "around" && <AroundTab {...props} />}
          {tab === "price" && <PriceTab {...props} />}
          {/* タブの終わりから、前・次のタブへ（上のタブまで指を伸ばさなくてよい。押せる所は上下に広げて 44px） */}
          <div className="mt-[18px] flex items-center justify-between gap-[8px]">
            {adj.prev ? (
              <GPill onClick={() => changeTab(adj.prev!.key)} label={`前のタブ（${adj.prev.long}）へ`} icon={<ChevronLeft size={15} strokeWidth={2} absoluteStrokeWidth />} className={PILL_HIT}>
                前：{adj.prev.long}
              </GPill>
            ) : (
              <span />
            )}
            {adj.next && (
              <GPill onClick={() => changeTab(adj.next!.key)} label={`次のタブ（${adj.next.long}）へ`} className={PILL_HIT}>
                次：{adj.next.long}
                <ChevronRight size={15} strokeWidth={2} absoluteStrokeWidth />
              </GPill>
            )}
          </div>
        </div>
      </div>
      {barSlot &&
        createPortal(
          <ActionBar
            primary={primary}
            secondary={secondary}
            hidden={barHidden || typing}
            dim={scrolling}
          />,
          barSlot,
        )}

      <Portal>
        <DetailSheet
          kind={detail?.kind ?? null}
          arg={detail?.arg}
          onClose={() => setDetail(null)}
          result={result}
          data={data}
          expand={(o) => setFull(o ?? {})}
          pick={pick}
          statuses={statuses}
          onRecord={(t) => {
            setDetail(null);
            setRecordTopic(t);
          }}
          onMemo={() => {
            setDetail(null);
            openDoc("memo");
          }}
          pid={pid}
        />
        <RecordSheet
          open={!!recordTopic}
          topic={recordTopic}
          pid={pid}
          label={title}
          records={records}
          status={statuses.find((s) => s.topic === recordTopic)}
          road={{ links: result.links, contact: result.contact, city: m.name, unpublished: m.coverage === "none" || m.coverage === "outside" || m.coverage === "unknown" }}
          hints={dataHints(data.zoning.status === "ok" ? data.zoning.zoning : undefined, data.roads.status === "ok" ? data.roads.roads : undefined)}
          actions={data.triage.actions}
          checklist={checklist}
          sides={roadSides(front, plan.status === "ok" ? plan.roads : [])}
          onClose={() => setRecordTopic(null)}
          onChange={setRecords}
        />
        <MapAppsSheet
          result={result}
          open={mapApps}
          onClose={() => setMapApps(false)}
          onMichilu={() => setFull({})}
          onFix={onFix}
        />
        <ReportSheet
          open={report}
          onClose={() => {
            setReport(false);
            setReportText(false);
          }}
          onDoc={openDoc}
          todo={{
            left: actionsLeft,
            total: actionsTotal,
            warns: data.triage.issues.filter((i) => i.level === "warn").length,
            checks: data.triage.issues.filter((i) => i.level === "check").length,
            pending: data.triage.pending.length > 0,
          }}
          status={report ? reportStatus() : {}}
          startText={reportText}
          motion={motion}
          onCopy={() => reportCopy.copy(summaryText())}
          copied={reportCopy.done}
          onShare={canShare ? () => void share() : undefined}
          unread={{ pending: data.triage.pending, failed: data.triage.failed }}
          doc={reportDoc()}
          detail={reportLen}
          onDetail={setReportLen}
          off={off}
          onToggle={(k) =>
            setOff((cur) => {
              const next = new Set(cur);
              if (next.has(k)) next.delete(k);
              else next.add(k);
              return next;
            })
          }
        />
        {full && (
          <FullMap
            result={result}
            withRoads={full.roads}
            hazard={full.hazard}
            landPrice={full.landPrice}
            parcels={full.parcels}
            pick={
              data.parcels.status === "ok"
                ? { ...pick, base: data.parcels.parcel.kuiki }
                : undefined
            }
            onClose={() => setFull(null)}
            // 物件のピンを動かしたときだけ、場所の直し。タップした地点の「ここで調べる」は、その地点を調べるだけ
            // （住所の地点が道路らしい筆の上でも、近くの別の建物を見ているだけのことがある。直すときは「場所を直す」の地図で選ぶ）
            onPick={(lat, lng, how) => onPickPoint(lat, lng, how === "drag" ? "fix" : undefined)}
          />
        )}
      </Portal>
      <BigModel
        open={big}
        scene={sceneApi}
        lot={lotNumber}
        where={where}
        area={lotArea ? `約${areaLabel(lotArea, !!(lotParcel?.estimated || lotParcel?.sanko))}㎡（目安）` : undefined}
        layers={bigLayers}
        onLayers={(l) => {
          setBigLayers(l);
          scene.current?.setLayers(l);
        }}
        hazardName={HAZ_NAMES[hazPick]}
        pick={pick}
        onClose={exitBig}
        onMap={() => setFull({})}
        onParcel={() => setDetail({ kind: "parcel" })}
        onSearch={(q) => {
          exitBig();
          onPick(q);
        }}
        motion={motion}
      />
      {/* 要注意点と次にやること（スマホ。行き先ごと・その場で結果を書く。PC は components/triage-sheet.tsx のまま） */}
      <TodoSheet
        open={triage}
        onClose={() => {
          setTriage(false);
          setTodoFocus(null);
        }}
        result={result}
        triage={data.triage}
        done={checklist.done}
        onToggle={checklist.toggle}
        pid={pid}
        label={title}
        records={records}
        onRecords={setRecords}
        hints={dataHints(
          data.zoning.status === "ok" ? data.zoning.zoning : undefined,
          data.roads.status === "ok" ? data.roads.roads : undefined,
        )}
        motion={motion}
        photos={photos}
        focus={todoFocus ?? undefined}
      />
      <SitePhotosSheet open={photosOpen} onClose={() => setPhotosOpen(false)} photos={photos} />
      {/* 役所の照会文：建築の担当課（分かっていれば窓口の名前）宛ての、日付・差出人・記・回答欄つきの依頼文（FAX は A4 で印刷）。
          物件の筆の地番が分かっていれば入れる。「送る」で、利用者のメール・FAX・電話のアプリを開く（自動では送らない） */}
      <InquirySheet
        open={inquiry}
        onClose={() => setInquiry(false)}
        // FAX・メールでは答えない窓口は、注記を引いて、調査メモを持って行けると言う（D7。lib/app/inquiry-template.ts の inquiryLead）
        lead={inquiryLead(inquiryDept, result.contact).text}
        onMemo={inquiryLead(inquiryDept, result.contact).memo ? () => openDoc("memo") : undefined}
        input={inquiryInputOf(result, sender, new Date())}
        pref={m.pref}
        contact={result.contact}
        extra={<SenderInline />}
        note="役所によって照会の受け方（窓口のみ・FAX・メール・決まった様式）が違います。先に電話か公式サイトで確かめてください。住宅地図・公図の写し（物件に印）を添えると早く答えてもらえます。"
      />
      {/* 謄本・公図を取るときの地番の一覧（1筆ずつ□付き。請求するもの・請求のしかたも） */}
      <DocSheet
        open={parcelsDoc}
        onClose={() => setParcelsDoc(false)}
        title="謄本・公図用の地番"
        lead="物件の筆と、境界が接している筆です（地図データから）。法務局の窓口・登記情報提供サービスで、所在と地番を1筆ずつ指定します。"
        doc={parcelDoc(result, loadedData.parcels, new Date())}
        note="筆の位置は地図データのもので、法務局の証明ではありません。住所で調べたときの筆は住所の地点にある筆（参考）なので、公図で物件の筆を確かめてください。"
      />
      <MemoSheet
        open={memo}
        onClose={() => setMemo(false)}
        pending={data.triage.pending}
        failed={data.triage.failed}
        records={recordsDone}
        photos={photos.items.length}
        onPrint={() => {
          setMemo(false);
          // 押した操作の中で印刷を呼ぶ（iPhone はプリントの画面から PDF にもできる）
          window.print();
        }}
      />
      {/* 重説の下書き：いつも全部の項目で。あなたが確かめた結果（確認の記録）を対応する欄に「確認済み」で入れる（PC は入れない） */}
      <DraftSheet
        result={result}
        input={draftInput()}
        open={draft}
        onClose={() => setDraft(false)}
        tidy
      />
      <GuideMapSheet
        result={result}
        sender={sender}
        open={guide}
        onClose={() => setGuide(false)}
      />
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
        photos={photos.items.map((x) => x.url)}
        area={lotAreaText}
        form
      />
    </div>
  );
}

/** 地番の候補などの小さなボタン（注意の中） */
function MiniButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="press rounded-full bg-white px-[9px] py-[5px] font-semibold leading-none shadow-[0_1px_3px_rgba(20,45,85,0.1)]"
      style={{ fontSize: 12.5, color: "#133664" }}
    >
      {children}
    </button>
  );
}

/**
 * 物件の場所の確かさで注意がいるとき（番地まで一致しない・地番が見つからない・住所の地点が道路の筆・地図で選んだ地点で筆が無い）
 * だけ出す。地番で探した筆・地図で選んだ地点の筆は、基本情報の「地番」の札に書く（1画面に収めるため）
 */
function PlaceNote({
  query,
  result,
  data,
  onPick,
  onPickPoint,
  onFix,
  onHowto,
  place,
  onForgetPlace,
  onShowLot,
}: {
  query: string;
  result: Ok;
  data: PropertyData;
  onPick: (address: string) => void;
  onPickPoint: (lat: number, lng: number) => void;
  onFix: () => void;
  /** 地番の確かめ方（「謄本・公図用の地番」の書類を開く。地番が確定しないときの公式の手段を並べている） */
  onHowto: () => void;
  /** 地図で選んだ場所を覚えた・覚えた場所で出した（この端末の中だけ。PC のカルテの一言と同じ） */
  place?: PlaceMemo;
  onForgetPlace: (place: PlaceMemo) => void;
  onShowLot: (result: Ok) => void;
}) {
  const { approximate, picked, parcel, parcelMiss } = result;
  let text: ReactNode = null;
  let short: ReactNode = null;
  let warn = false;
  // 住所の地点を先に出して、筆はまだ探している（見つかったら「筆で表示する」。勝手に動かさない。lib/roadmap/lot-follow.ts）
  const lot = useLotFollow(result.lotPending);
  let lotFound: Ok | undefined;
  // 住所で調べた地点が、道路・水路の筆か隣地のとても多い筆（地番の付いた公道など）の上。番地が地番の地域なら
  // （住居表示の「号」まで合った地点でなければ）地番で探し直せるようにする
  const off =
    !picked && !parcel && !approximate
      ? pointOffLot(data.parcels)
      : undefined;
  // 地図で選んだ地点（動かしたピン）の筆が、道路・水路の筆か隣地のとても多い筆（数mずれると前の道路の筆に乗る）
  const pickedLot = picked && data.parcels.status === "ok" ? data.parcels : undefined;
  const pickedOff = pickedLot ? pointOffLot(pickedLot) : undefined;
  // 帯の下に出すボタン：この筆で進める（true）・取り消す（false）
  let lotOk: boolean | undefined;
  const chibanArea = !/号$/.test(result.matchedAddress);
  const onRoad = !!off && (off === "large" || chibanArea);
  const asChiban = chibanArea
    ? chibanQueryOf(query, /丁目/.test(result.town))
    : undefined;
  // 住居表示のように読める入力（「元町1-3-1」）で、「号」まで見つかっていないとき：番地が地番の地域なら、同じ番号を地番で探すと
  // 筆が出る。勝手には探さず、押して探すボタンを帯のすぐ下に出す（住所の地点の筆が入力と同じ地番なら、そのことも言う。PC と同じ）
  const refLot = !picked && !parcel && data.parcels.status === "ok" ? data.parcels.parcel.chibanRaw : undefined;
  const lotOffer = !picked && !parcel && !approximate ? lotSearchOffer(query, result.matchedAddress, result.town, refLot) : undefined;
  const offerText = !lotOffer
    ? ""
    : lotOffer.same && refLot
      ? `住所の地点の筆（${chibanLabel(refLot)}）は、入力の番地と同じ地番です（住居表示でない地域では、番地が地番のことが多い）。下のボタンで地番として探すと、土地（筆）として出ます。`
      : "番地が地番の地域なら、下のボタンで地番として探すと、土地（筆）が出ます。";
  const sameShort = "入力の番地と同じ地番の筆があります（地番で探せます）";
  // 帯の下に「地番 … で探す」を出すか
  let offerRow = false;
  const lotLine = result.lotPending && lot ? lotFollowLine(result.lotPending.chiban, lot) : null;
  if (lotLine) {
    short = lotLine.short;
    text = lotLine.text;
    if (lot && lot !== "searching" && lot.status === "found") lotFound = lot.result;
  } else if (parcel && result.parcelAlts?.length) {
    // 同じ地番の筆がほかにもある（小字ちがいなど）。入れた小字を地図データで確かめられないときは、はっきり知らせる
    const alts = result.parcelAlts;
    warn = !!result.parcelUnsure;
    short = result.parcelUnsure
      ? `同じ地番の土地が${alts.length + 1}か所あります（どれかは決められません）`
      : `同じ地番の土地がほかに${alts.length}か所あります`;
    text = (
      <>
        {altsNote(registryChiban(parcel.chibanRaw), result.parcelOthers ?? alts.length, !!result.parcelUnsure)}
        <span className="mt-[5px] flex flex-wrap items-center gap-[5px]">
          {alts.slice(0, 4).map((a) => (
            <MiniButton key={`${a.lat},${a.lng}`} onClick={() => onPickPoint(a.lat, a.lng)}>
              {a.label ? `${a.label}の筆を見る` : "もう一方を見る"}（{awayLabel(result, a)}）
            </MiniButton>
          ))}
        </span>
      </>
    );
  } else if (parcel && result.jukyoAlt) {
    // 入力が登記の地番の書き方（「14番1」）なので地番の筆を出した。国土地理院は住居表示（「14番1号」）として当てていた
    const alt = displayAddress(result.jukyoAlt);
    short = `地番 ${registryChiban(parcel.chibanRaw)} として表示しています`;
    text = (
      <>
        {`入力の「${registryChiban(parcel.chibanRaw).replace(/-/g, "番")}」を登記の地番として探しました。住居表示の「${alt}」とは別の場所のことがあります。`}
        <span className="mt-[5px] flex">
          <MiniButton onClick={() => onPick(result.jukyoAlt!)}>住居表示「{alt}」で探す</MiniButton>
        </span>
      </>
    );
  } else if (parcelMiss) {
    warn = true;
    short = parcelMiss.away
      ? `地番 ${parcelMiss.chiban} は離れた町にあります（要確認）`
      : parcelMiss.reason === "not_found"
        ? `地番 ${parcelMiss.chiban} は見つかりません`
        : parcelMiss.reason === "no_map"
          ? "地番の地図データがない地域です"
          : "地番の地図を読み込めませんでした";
    text = (
      <>
        {parcelMiss.away
          ? ""
          : parcelMiss.reason === "not_found"
            ? `地番 ${parcelMiss.chiban} は見つかりません（${PARCEL_DATA.edition}の地図）。`
            : parcelMiss.reason === "no_map"
              ? "この地域は地番の地図データがありません。"
              : "地番の地図データを読み込めませんでした。"}
        {approximate && "町の中心を表示しています。"}
        {parcelMiss.away && (
          <span className="mt-[5px] flex flex-wrap items-center gap-[5px]">
            {awayNote(parcelMiss.chiban, parcelMiss.away)}
            <MiniButton onClick={() => onPickPoint(parcelMiss.away!.lat, parcelMiss.away!.lng)}>その筆を見る（{parcelMiss.away.town}）</MiniButton>
          </span>
        )}
        {!!parcelMiss.elsewhere?.length && (
          <span className="mt-[5px] flex flex-wrap items-center gap-[5px]">
            {elsewhereNote(parcelMiss.elsewhere)}
            {parcelMiss.elsewhere.slice(0, 3).map((e) => (
              <MiniButton
                key={e.query}
                onClick={() => onPick(`地番 ${e.query}`)}
              >
                {e.label}の {parcelMiss.chiban} を見る
              </MiniButton>
            ))}
          </span>
        )}
        {parcelMiss.similar.length > 0 && (
          <span className="mt-[5px] flex flex-wrap items-center gap-[5px]">
            近い地番：
            {parcelMiss.similar.slice(0, 4).map((c) => (
              <MiniButton
                key={c}
                onClick={() => onPick(`地番 ${result.matchedAddress}${c}`)}
              >
                {c}
              </MiniButton>
            ))}
          </span>
        )}
      </>
    );
  } else if (result.miss) {
    // 入れた町名が見つからず、別の町・市区町村の中心に当たった（黙って別の町を出さない）
    const m = result.miss;
    warn = true;
    short = m.kind === "city" ? `町名「${m.typed}」が見つからず、${m.found}の中心を表示` : `町名「${m.typed}」が見つからず、「${m.found}」を表示`;
    text = `入れた町名「${m.typed}」は、国土地理院の住所にありませんでした。${m.kind === "city" ? `${m.found}の中心` : `名前の近い別の町「${m.found}」${approximate ? "の中心" : ""}`}を出しています。町名を確かめて入れ直すか、「場所を直す」で物件の場所を選んでください。`;
  } else if (approximate) {
    warn = true;
    short = "番地が見つからず、町の中心を表示しています";
    text =
      "番地が見つからず、町の中心を表示しています。地番・建物は、場所を直すと出ます。";
  } else if (onRoad) {
    warn = true;
    short =
      off === "large" && data.parcels.status === "ok"
        ? // 閉じた帯は 1 行で切れるので、言いたいことを先に短く（前は「住所の地点が道路などの筆の可能性（地番 51-3）」で、幅 375px では地番が切れた。COPY-21）
          `道路などの可能性：${chibanLabel(data.parcels.parcel.chibanRaw)}`
        : `住所の地点が${off}の筆の上です`;
    text = (
      <>
        {off === "large" && data.parcels.status === "ok"
          ? `住所の地点の筆（${chibanLabel(data.parcels.parcel.chibanRaw)}）は隣地が${registryNeighbors(data.parcels).length}筆あり、道路など物件の外の土地の可能性があります。${chibanArea ? "番地が地番の地域なら、地番で探すと土地（筆）が出ます。" : "「場所を直す」で建物の位置を選ぶと、物件の土地の地番・面積が出ます。"}`
          : `住所の地点が${off}の上です。番地が地番の地域なら、地番で探すと土地（筆）が出ます。`}
        {asChiban && (
          <span className="mt-[5px] flex">
            <MiniButton onClick={() => onPick(asChiban)}>
              「{asChiban}」で探す
            </MiniButton>
          </span>
        )}
      </>
    );
  } else if (
    !picked &&
    !parcel &&
    partialMatch(query, result.matchedAddress)
  ) {
    // 号などが住所のデータに無く、その手前（番まで）の代表の地点を出しているとき
    const matched = displayAddress(result.matchedAddress);
    if (branchUnmatched(query, result.matchedAddress)) {
      // 地番の枝番が合っていない：同じ番地でも枝番の違う土地は離れていることがあるので、はっきり知らせる
      warn = true;
      short = `枝番は合っていません（「${matched}」までの一致）`;
      text = `入力した地番の枝番は国土地理院の住所のデータに無いため、「${matched}」の代表の地点を出しています。同じ番地でも、枝番の違う土地は離れた所にあることがあります。公図などで場所を確かめ、違うときは「場所を直す」で直してください。${offerText}`;
    } else {
      short = lotOffer?.same ? sameShort : `住所は「${matched}」までの一致です`;
      text = `入力した住所の最後の番号（号など）は国土地理院の住所のデータに無いため、「${matched}」の代表の地点を出しています。建物の位置と違うときは「場所を直す」で直してください。${offerText}`;
    }
    offerRow = !!lotOffer;
  } else if (lotOffer?.same) {
    // 番地まで見つかっていて、住所の地点の筆が入力と同じ地番（番地が地番の地域らしい）：地番で探すと、物件の筆として面積・隣地も出る
    short = sameShort;
    text = offerText;
    offerRow = true;
  } else if (pickedLot && pickedOff) {
    // 面積・隣地・地番の見出しは出していない（住所の地点の筆と同じ扱い）。本当に大きな土地のときは「この筆で進める」（この端末に覚える）
    const label = chibanLabel(pickedLot.parcel.chibanRaw);
    warn = true;
    // 閉じた帯は 1 行で切れるので、言いたいことを先に書く
    short = pickedOff === "large" ? `道路などの筆の可能性：選んだ地点の${label}` : `選んだ地点が${pickedOff}の筆の上です`;
    text =
      pickedOff === "large"
        ? `選んだ地点の筆（${label}）は隣地が${registryNeighbors(pickedLot).length}筆あり、道路など物件の外の土地の可能性があります。面積・隣地は出していません。「場所を直す」で建物の上を選び直してください。大きな土地を調べているときは「この筆で進める」を押します。`
        : `選んだ地点は、地図データでは${pickedOff}の筆の上です。「場所を直す」で建物の上を選び直すと、物件の土地の地番が出ます。`;
    if (pickedOff === "large") lotOk = true;
  } else if (pickedLot?.accepted) {
    const label = chibanLabel(pickedLot.parcel.chibanRaw);
    short = `この筆で進めています（${label}・隣地${registryNeighbors(pickedLot).length}筆）`;
    text = `選んだ地点の筆（${label}）は隣地が${registryNeighbors(pickedLot).length}筆ありますが、物件の筆として進めています（この端末に覚えました）。`;
    lotOk = false;
  } else if (picked && !parcel) {
    // 住所で調べた物件の場所を選び直したとき（addressKept）は、住所は調べたもののまま
    short = result.addressKept ? "場所を地図で選び直した地点です" : "地図で選んだ地点です（町名まで）";
    text = result.addressKept ? "住所で調べた物件の場所を、地図で選び直した地点です。" : "地図で選んだ地点です（番地は分からないので町名まで）。";
  }
  // 地図で選んだ場所を覚えた・覚えた場所で出している（右のボタンで消せる。PC のカルテと同じ言葉）
  const memo = place && (
    <PlaceBanner
      warn={false}
      // 閉じた帯は 1 行で切れるので、言いたいことを先に書く
      short={place.kind === "saved" ? `この場所を覚えました（「${place.q}」）` : `前に地図で選んだ場所です（「${place.q}」）`}
      onFix={() => onForgetPlace(place)}
      fixLabel={place.kind === "saved" ? "取り消す" : "住所で探し直す"}
    >
      {place.kind === "saved"
        ? `「${place.q}」の場所として、この端末に覚えました。次からすぐこの場所を出します。`
        : `「${place.q}」は、前に地図で選んだ場所${place.at !== undefined ? `（${placeDate(place.at)}）` : ""}で出しています。`}
    </PlaceBanner>
  );
  // 注意が無いときも、何を元に出しているかの 1 行と「場所を直す」を出す（あとから注意の帯が差し込まれて画面がずれない。
  // 注意が来たら、この行がその場で注意に変わる。lib/app/place-line.ts）。覚えた場所で出しているときは、その一言（memo）が代わり
  if (!text && !memo) {
    const line = placeLine({
      picked: !!picked,
      lot: parcel ? registryChiban(parcel.chibanRaw) : undefined,
      checking: !picked && !parcel && !approximate && data.parcels.status === "loading",
    });
    short = line.short;
    text = line.text;
  }
  if (!text) return memo || null;
  // 地番が見つからない・地番の地図データが無いときは、帯の下に「地番の確かめ方」（帯は開け閉めのボタンなので、その中には入れない）
  const howto = !!parcelMiss && !parcelMiss.away && parcelMiss.reason !== "error";
  return (
    <>
      {memo}
      <PlaceBanner
        warn={warn}
        short={short}
        onFix={onFix}
        // 筆が見つかったら「筆で表示する」を足す（「場所を直す」はいつもの右の端に残す。リーダーの決め 2）
        {...(lotFound ? { extra: { label: "筆で表示する", onClick: () => onShowLot(lotFound!) } } : {})}
        open={!!parcelMiss || !!result.parcelUnsure}
      >
        {text}
      </PlaceBanner>
      {howto && (
        <div className="mx-[14px] mt-[6px] flex justify-end">
          <MiniButton onClick={onHowto}>地番の確かめ方</MiniButton>
        </div>
      )}
      {offerRow && lotOffer && (
        <div className="mx-[14px] mt-[6px] flex justify-end">
          <MiniButton onClick={() => onPick(lotOffer.query)}>「{lotOffer.query}」で探す</MiniButton>
        </div>
      )}
      {/* 帯は開け閉めのボタンなので、その下に置く */}
      {lotOk !== undefined && pickedLot && (
        <div className="mx-[14px] mt-[6px] flex justify-end">
          <MiniButton onClick={() => setLotOk(lotOkKey(pickedLot.parcel), lotOk)}>{lotOk ? "この筆で進める" : "取り消す"}</MiniButton>
        </div>
      )}
    </>
  );
}
