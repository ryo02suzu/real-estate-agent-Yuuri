"use client";

// PC の画面「調査デスク」（横幅 1024px 以上。スマホは components/app）。全面に「地図」（MapLibre ＋ 地理院タイル。components/live-map.tsx）か
// 「3D」（Google の実写 3D、出せなければ地理院のデータの街の模型。components/desk/stage-3d.tsx）を敷き、上の帯（ロゴ・検索欄・時間帯・
// 対応エリア・使い方・設定）、左の細い列（検索・いまの物件・お気に入り・履歴・書類・比較・使い方・表示）、右のカルテ（components/desk/property.tsx）、
// 真ん中に重ねて開く画面（お気に入り・履歴・書類・比較・使い方・対応エリア・設定・要注意点・取引事例）を置く。
// 規約：Google の 3D を出している間は、地理院の地図（タイル）を同じ画面に出さない（地図と 3D は切り替えで、同時に見えない。案内図など
// 地理院の地図のある画面を開くときは、Google の 3D を隠す）。住所はサーバーに送らない（データはブラウザから公的な API へ直接）
import { Box, Compass, LocateFixed, Map as MapIcon, MapPin, Maximize2, Minimize2, Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { addCompare, clearCompare, loadCompare, removeCompare, type CompareItem } from "@/lib/app/compare";
import type { AirIntro } from "@/lib/app/desk-air";
import { OPENING_PREF_KEY, OPENING_READY, OPENING_SESSION_KEY, shouldPlayOpening } from "@/lib/app/opening";
import { readUrlState } from "@/lib/app/url";
import { searchFailNow } from "@/lib/app/load-words";
import { loadPrefs, samePlaces, savePrefs, todOfSun, ZOOM_DIST, type DeskPrefs, type DeskTod, type GoogleFail } from "@/lib/app/desk";
import { placeLine, placeNumber, placeParts } from "@/lib/app/scene";
import { BASE, solar } from "@/lib/app/sun";
import { favoriteKey, toggleFavoriteChecked, type FavoriteItem } from "@/lib/favorites";
import { historyKey, type HistoryItem } from "@/lib/history";
import { setMapOverlay, showHazardOnMap, showLandPriceOnMap } from "@/lib/map-style";
import type { AddressFix, LookupResult } from "@/lib/roadmap";
import type { HazardKind } from "@/lib/roadmap/hazard";
import { motionSetting, setMotionSetting, useMotionSetting } from "./app/motion";
import { reducedMotion } from "./app/tokens";
import { MapIllustration } from "./illustrations";
import type { MapPlace } from "./live-map";
import { MapPanel } from "./map-panel";
import { MapPreview } from "./map-preview";
import { ResultView } from "./result-view";
import { Banner, isMac, Rail, Topbar, type RailKey } from "./desk/chrome";
import type { DocKind } from "./desk/docs";
import { googleFailed, GOOGLE_3D_CONFIGURED } from "./desk/google-3d";
import { AreaOverlay, CompareOverlay, FavoritesOverlay, GuideOverlay, HistoryOverlay, placeLabel, SettingsOverlay } from "./desk/overlays";
import { DeskProperty, itemOf, type Layers3D, type PropOverlay } from "./desk/property";
import type { MapLayer, SectionKey } from "./desk/sections";
import { modelCredit, type Engine, type StageControls } from "./desk/stage-3d";
import { DeskOpening } from "./desk/opening";
import { BodyPortal, ToastView, useToast } from "./desk/ui";
import { DiagSheet } from "./diag-sheet";
import { StorageSheet } from "./app/info";
import { useStandalone } from "./app/install";
import { LiveRegion } from "./live-region";
import { displayAddress } from "./app/r-ui";
import { announce, shownMessage } from "@/lib/app/announce";
import { OFFLINE_NOTE, useOffline } from "./use-offline";
import { composing } from "@/lib/app/ime";
import { hasModal } from "./modal-focus";
import { BackContext, useBackLayer } from "./app/back-layer";
import { backStack } from "@/lib/app/back-stack";

/** place：地図で選んだ場所を覚えた（saved）か、覚えた場所で出した（recalled）。lib/app/picked-places.ts */
type PickedPlaceNote = { q: string; at?: number; kind: "saved" | "recalled" };
type Shown = { query: string; result: LookupResult; literal?: AddressFix; place?: PickedPlaceNote };
type ShellOverlay = "favorites" | "history" | "compare" | "guide" | "area" | "settings";
type AnyOverlay = ShellOverlay | PropOverlay;

/** 上の帯・左の列・カルテの大きさ（app/desk.css と同じ値。地図と 3D の物件を、見えている所の真ん中に置くのに使う） */
const PAD_X = 16;
const PAD_Y = 12;
const GAP = 12;
const RAIL = 76;
const TOP = 56;
const karteWidth = (w: number) => (w < 1200 ? 420 : 456);

/** 画面の大きさ */
function useViewport(): { w: number; h: number } {
  const [v, setV] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  return v;
}

/** 端末の「視差効果を減らす」 */
function useReduced(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    reducedMotion,
    () => false,
  );
}

/** オープニング映像を流すか（ページを開いたときに一度だけ決める。lib/app/opening.ts の shouldPlayOpening） */
function openingAtStart(): boolean {
  if (!OPENING_READY) return false;
  let played = false;
  let off = false;
  try {
    played = sessionStorage.getItem(OPENING_SESSION_KEY) === "1";
  } catch {
    // 読めなければ、流したことは無いとみなす
  }
  try {
    off = localStorage.getItem(OPENING_PREF_KEY) === "off";
  } catch {
    // 読めなければ、流す設定
  }
  const url = readUrlState(window.location);
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return shouldPlayOpening({
    reduced: reducedMotion(),
    motion: motionSetting(),
    deepLink: !!(url.q || url.ll),
    played,
    off,
    saveData: !!conn?.saveData,
    hidden: document.visibilityState === "hidden",
  });
}

/** 時計に合わせた時間帯と太陽（物件の場所の太陽。5 分ごとに見直す） */
/** 検索欄へ（入っている住所を選んだ状態。⌘K・Ctrl+K・「/」と、キーボードで最初に止まる「検索欄へ」） */
function focusAddress(): void {
  const field = document.getElementById("address") as HTMLInputElement | null;
  field?.focus();
  field?.select();
}

function useClockSun(lat: number, lng: number): { tod: DeskTod; az: number; alt: number } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  return useMemo(() => {
    const s = solar(new Date(now), { lat, lng, utcOffset: 540 });
    return { tod: todOfSun(s.altitude, s.rising), az: Math.round(s.azimuth), alt: Math.round(s.altitude) };
  }, [now, lat, lng]);
}

export function DesktopShell({
  shown,
  focus,
  input,
  setInput,
  loading,
  searching,
  error,
  history,
  favorites,
  setFavorites,
  onSearch,
  onPickAddress,
  onSuggest,
  onLiteral,
  onPickPoint,
  onPickHistory,
  onRemoveHistory,
  onClearHistory,
  onForgetPlace,
  onShowLot,
  onReloadStores,
  onHome,
}: {
  shown: Shown | null;
  /** 住所で調べた回数（変わると地図が物件の場所へ戻る） */
  focus: number;
  input: string;
  setInput: (v: string) => void;
  loading: boolean;
  /** いま調べている住所・地番（地図で選んだ地点は null） */
  searching?: string | null;
  error: string | null;
  history: HistoryItem[];
  favorites: FavoriteItem[];
  setFavorites: (f: FavoriteItem[]) => void;
  onSearch: () => void;
  onPickAddress: (address: string) => void;
  /** 検索欄の候補・例の住所を選んだ（Enter と同じく新しい検索。結果の画面からでも「戻る」で前の物件へ戻れるよう積む） */
  onSuggest: (address: string) => void;
  onLiteral?: (fix: AddressFix) => void;
  /**
   * how：fix は場所を直す操作で地図から選んだ（物件のピンを動かした・「場所を直す」を押してから選んだ。いまの住所の場所の直しとして覚える）。
   * plain は地図で選んだのではない地点（カルテの「その筆を見る」など。覚えない）。無しは、地図をクリックして選んだだけ
   */
  onPickPoint: (lat: number, lng: number, how?: "fix" | "plain") => void;
  onPickHistory: (item: HistoryItem) => void;
  onRemoveHistory: (items: HistoryItem[]) => void;
  onClearHistory: () => void;
  /** 覚えた物件の場所を消す（覚えた場所で出していたときは、住所・地番で探し直す） */
  onForgetPlace: (place: PickedPlaceNote) => void;
  /** 住所の地点を先に出したあとに見つかった筆で出し直す（lib/roadmap/lot-follow.ts） */
  onShowLot: (result: LookupResult) => void;
  /** 書き出したファイルを読み込んだあと、履歴・お気に入りを読み直す（CMP-03） */
  onReloadStores?: () => void;
  onHome?: () => void;
}) {
  const ok = shown?.result.status === "ok" ? shown.result : null;
  const point = shown && (shown.result.status === "ok" || shown.result.status === "unsupported") ? { lat: shown.result.lat, lng: shown.result.lng } : undefined;
  const vp = useViewport();
  // オフラインの間、読み込みはつながるまで待つ（lib/net.ts）ので、そのことを上の帯に出す（スマホと同じ一言）
  const offline = useOffline();
  // 結果を出したら、画面読み上げに「〈住所〉の結果を出しました」（見つからない・入力が足りない・候補から選ぶときは見出しの字。lib/app/announce.ts の shownMessage。調べた失敗は上の帯の role=alert が言うので、ここでは言わない）
  useEffect(() => {
    if (shown) announce(shownMessage(displayAddress(shown.query), shown.query, shown.result, true));
  }, [shown]);
  // キーボードで調べた（Enter・キーで選んだ候補）ときだけ、結果を出したらフォーカスをカルテの見出し（見つからない・選ぶときは
  // 真ん中のカード）へ移す（前は body に落ち、Tab で地図の部品から順にたどり直していた）。マウス・指で調べたときは動かさない
  const focusAfter = useRef(false);
  const viaKeys = (kb: boolean) => (focusAfter.current = kb);
  useEffect(() => {
    if (!shown || !focusAfter.current) return;
    focusAfter.current = false;
    const id = requestAnimationFrame(() => document.querySelector<HTMLElement>(".desk-karte [data-focus-home], .desk-card[tabindex]")?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [shown]);
  // 調べ終わっても結果が変わらなかった（読めなかった・止めた）ときは、あとで別の操作で結果が変わってもフォーカスを動かさない
  useEffect(() => {
    if (!loading) focusAfter.current = false;
  }, [loading]);
  const reduced = useReduced();
  const motion = useMotionSetting();
  const [mac] = useState(isMac);
  const [toast, showToast, hideToast] = useToast();
  // 調査記録の書き出し・読み込みのシート（設定の行から開く）
  const [storage, setStorage] = useState(false);
  const standalone = useStandalone();
  // オープニング映像（このタブで一度だけ。流し始めたら覚える：読み込み直しでは流さない）
  const [opening, setOpening] = useState(openingAtStart);
  // 設定の「オープニング映像」（端末の michilu:opening が "off" なら流さない。流すときは消す）
  const [openingOn, setOpeningOn] = useState(() => {
    try {
      return localStorage.getItem(OPENING_PREF_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const chooseOpening = useCallback(
    (on: boolean) => {
      setOpeningOn(on);
      try {
        if (on) localStorage.removeItem(OPENING_PREF_KEY);
        else localStorage.setItem(OPENING_PREF_KEY, "off");
      } catch {
        showToast("設定をこの端末に保存できませんでした（開いている間は使えます）");
      }
    },
    [showToast],
  );
  // 地図の空気の層とのつなぎ：流している間は白い雲で覆って待ち（hold）、最後の白い雲に溶けて終わったら、雲が晴れて日本が
  // 見えてくる（reveal）。飛ばしたとき・流さなかったときは、ふだんどおり（none。lib/app/desk-air.ts）
  const [intro, setIntro] = useState<AirIntro>(() => (opening ? "hold" : "none"));
  useEffect(() => {
    if (!opening) return;
    try {
      sessionStorage.setItem(OPENING_SESSION_KEY, "1");
    } catch {
      // 覚えられなくても流す（読み込み直すと、また流れる）
    }
  }, [opening]);

  // 設定（端末に保存）
  const [prefs, setPrefsState] = useState<DeskPrefs>(loadPrefs);
  const setPrefs = useCallback(
    (p: DeskPrefs) => {
      setPrefsState(p);
      if (!savePrefs(p)) showToast("設定をこの端末に保存できませんでした（開いている間は使えます）");
    },
    [showToast],
  );
  const clock = useClockSun(point?.lat ?? BASE.lat, point?.lng ?? BASE.lng);
  const tod: DeskTod = prefs.todMode === "clock" ? clock.tod : prefs.tod;
  const sun = prefs.todMode === "clock" ? { az: clock.az, alt: clock.alt } : undefined;

  // 地図 ⇄ 3D（ページを開くたびに地図から。3D は開いたときだけ読み込む）
  const [mode, setMode] = useState<"map" | "3d">("map");
  const view: "map" | "3d" = ok && mode === "3d" ? "3d" : "map";
  const [wide, setWide] = useState(false);
  // 端末の「戻る」（iPad の端からのスワイプ・マウスの戻るボタン）：重ねて開いたもの（真ん中の画面・シート・大きく見る）を上から閉じる
  // （スマホと同じ lib/app/back-stack.ts。前は物件ごと前の検索へ戻っていた。PC-12）。触った・キーを押した直後に開いたものだけ積む
  const back = backStack();
  useEffect(() => {
    const touched = () => back.gesture();
    document.addEventListener("pointerdown", touched, true);
    document.addEventListener("keydown", touched, true);
    // 重ねたものを開いたまま読み込み直した項目は外す（PC は開き直さない）
    back.sync();
    return () => {
      document.removeEventListener("pointerdown", touched, true);
      document.removeEventListener("keydown", touched, true);
    };
  }, [back]);
  useBackLayer(wide, () => setWide(false), back);
  const [layers3d, setLayers3d] = useState<Layers3D>({ parcels: true, zoning: false, hazard: false, places: false });

  // 重ねて開く画面・カルテで開いている項目は、物件が変わったら閉じる・最初に戻す（開いたときの物件を覚えて比べる）
  const [ov, setOv] = useState<{ name: AnyOverlay; at: Shown | null } | null>(null);
  const overlay = ov && (ov.at === shown || ["guide", "area", "settings"].includes(ov.name)) ? ov.name : null;
  const setOverlay = useCallback((name: AnyOverlay | null) => setOv(name ? { name, at: shown } : null), [shown]);
  const [sec, setSec] = useState<{ key: SectionKey | null; at: Shown | null }>({ key: "basic", at: null });
  const section = sec.at === shown ? sec.key : "basic";
  const setSection = useCallback((key: SectionKey | null) => setSec({ key, at: shown }), [shown]);
  const [docKind, setDocKind] = useState<DocKind>("draft");

  // 物件から届くもの（左の列の札・地図の駅と学校・いま出している 3D・案内図を開いているか）
  const [info, setInfo] = useState<{ lot?: string; town: string } | null>(null);
  const [places, setPlaces] = useState<MapPlace[]>([]);
  // 同じ札の並びが届いたときは前のまま（新しい配列で描き直しを起こさない。描き直しのたびに届くと更新が止まらなくなる）
  const onPlaces = useCallback((next: MapPlace[]) => setPlaces((cur) => (samePlaces(cur, next) ? cur : next)), []);
  const [engine, setEngine] = useState<{ e: Engine; note?: string } | null>(null);
  const [gsiPane, setGsiPane] = useState(false);
  const told = useRef(false);
  const onEngine = useCallback(
    (e: Engine, note?: string) => {
      setEngine({ e, note });
      // 上限・断られた・読めないときは、代わりの 3D に切り替えたことを一言だけ知らせる（鍵が無いのはいつものことなので知らせない）
      const f = googleFailed();
      if (e === "model" && note && f && f !== "nokey" && !told.current) {
        told.current = true;
        showToast(note);
      }
    },
    [showToast],
  );

  // 比較（端末に保存）
  const [compare, setCompare] = useState<CompareItem[]>(() => loadCompare());

  // 地図・3D の物件の置き場所（見えている所）
  const karteShown = !!ok && !wide && overlay !== "docs" && overlay !== "compare";
  const frame = {
    left: wide ? PAD_X : PAD_X + RAIL + GAP,
    right: karteShown ? PAD_X + karteWidth(vp.w) + GAP : PAD_X,
    top: PAD_Y + TOP + GAP,
    bottom: PAD_Y,
  };

  const [stageSlot, setStageSlot] = useState<HTMLDivElement | null>(null);
  const [centerEl, setCenterEl] = useState<HTMLElement | null>(null);
  const [creditSlot, setCreditSlot] = useState<HTMLDivElement | null>(null);
  // 3D の出典の高さ（重ねる画面をその上で止め、ロゴと出典をいつも見せる）
  const [creditBox, setCreditBox] = useState<HTMLDivElement | null>(null);
  const [creditH, setCreditH] = useState(0);
  useEffect(() => {
    if (!creditBox) return;
    const ro = new ResizeObserver(() => setCreditH(Math.ceil(creditBox.getBoundingClientRect().height)));
    ro.observe(creditBox);
    return () => ro.disconnect();
  }, [creditBox]);
  const controlsRef = useRef<StageControls | null>(null);
  // カルテの「比較に加える」と同じ（比較の画面の「今の物件を加える」から呼ぶ）
  const addCurrentRef = useRef<(() => void) | null>(null);
  const [recenter, setRecenter] = useState(0);

  // ⌘K・Ctrl+K・「/」で検索欄へ（入っている住所を選んだ状態）。Esc で大きく見るのをやめる
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      const k = e.key.toLowerCase();
      if ((k === "k" && (e.metaKey || e.ctrlKey) && !e.altKey) || (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        if (composing(e)) return;
        if (!document.getElementById("address")) return;
        e.preventDefault();
        focusAddress();
        return;
      }
      if (e.key === "Escape" && wide && !composing(e) && !document.querySelector("[role=dialog]")) setWide(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [wide]);

  const favItem = ok && shown ? itemOf(shown.query, ok, shown.place?.at) : null;
  const isFav = !!favItem && favorites.some((f) => favoriteKey(f) === favoriteKey(favItem));
  const toggleFav = (item: HistoryItem) => {
    const r = toggleFavoriteChecked(item);
    setFavorites(r.items);
    showToast(!r.saved ? "お気に入りを保存できませんでした（この端末の保存がいっぱいか、保存できない設定です）" : r.added ? "お気に入りに保存しました" : "お気に入りから外しました");
  };
  const addToCompare = (c: CompareItem) => {
    const r = addCompare(compare, c);
    setCompare(r.list);
    showToast({
      text: r.dropped ? `比較に加えました（いっぱいなので「${r.dropped.title}」を外しました）` : `比較に加えました（${r.list.length}件）`,
      action: r.list.length >= 2 ? { label: "並べて見る", run: () => setOverlay("compare") } : undefined,
    });
  };

  /** 地図に切り替えて、その種類を重ねる（カルテの「地図に重ねる」・3D の用途地域とハザード） */
  const toMap = useCallback((layer?: MapLayer, arg?: HazardKind | [number, number]) => {
    setMode("map");
    if (!layer) return;
    // 地図は隠れていても読み込んであるので、切り替えたあとすぐに重ねられる
    requestAnimationFrame(() => {
      if (layer === "hazard") showHazardOnMap(typeof arg === "string" ? arg : "flood");
      else if (layer === "landPrice" && Array.isArray(arg)) showLandPriceOnMap(arg);
      else setMapOverlay(layer, true);
    });
  }, []);
  // 「場所を直す」を押したときの物件。次に地図で選んだ地点は、この物件の場所の直しとして渡す（別の物件を出したら終わり）。
  // 直している間は、地図の左上に案内を出し続ける（前は 2.6 秒で消える一言だった。地図で選ぶ・別の物件・「やめる」・Esc で終わり。PC-19）
  const [fixFor, setFixFor] = useState<Shown | null>(null);
  const fixing = !!shown && fixFor === shown;
  const onFix = useCallback(() => {
    setFixFor(shown);
    setMode("map");
    setOverlay(null);
    // 選ぶ前にどの筆の上かが見えるよう、筆の線（「筆・地番」）を出しておく（数mずれると前の道路の筆に乗る。地図のボタンで外せる）
    requestAnimationFrame(() => setMapOverlay("parcels", true));
  }, [shown, setOverlay, setFixFor]);
  useEffect(() => {
    if (!fixing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || composing(e) || hasModal() || e.defaultPrevented) return;
      setFixFor(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fixing]);

  const onRail = (k: RailKey) => {
    if (k === "home") {
      setOverlay(null);
      const field = document.getElementById("address") as HTMLInputElement | null;
      field?.focus();
      field?.select();
      return;
    }
    if (k === "docs") {
      if (ok) setOverlay(overlay === "docs" ? null : "docs");
      else showToast("物件を調べると、書類を作れます");
      return;
    }
    setOverlay(overlay === k ? null : k);
  };
  const goHome = () => {
    setOverlay(null);
    setWide(false);
    onHome?.();
  };
  const pickTod = (t: DeskTod) => setPrefs({ ...prefs, todMode: "manual", tod: t });

  // Google の 3D の状態（設定の画面に出す）
  const gstate: GoogleFail | "ok" | "idle" = !GOOGLE_3D_CONFIGURED ? "nokey" : (googleFailed() ?? (engine?.e === "google" ? "ok" : "idle"));
  const motionOn = motion && !reduced;
  const showInfo = ok ? info : null;
  const propKey = ok && shown ? `${shown.query}|${ok.lat},${ok.lng}` : "";
  const curNumber = favItem ? placeNumber(favItem) : undefined;
  // タブの名前（読み上げの最初・タブの一覧・ブラウザの履歴に出る）：物件を出している間は「〈住所〉｜MICHILU」（URL の #q= と同じ中身）。
  // ほかは元の名前（app/layout.tsx。ホーム画面に追加したときの名前は apple-mobile-web-app-title の「MICHILU」のまま。A11Y-11）
  const docTitle = favItem ? `${placeLine(favItem)}｜MICHILU` : null;
  useEffect(() => {
    if (!docTitle) return;
    const before = document.title;
    document.title = docTitle;
    return () => {
      document.title = before;
    };
  }, [docTitle]);

  const deskStyle = {
    "--desk-left": `${frame.left}px`,
    "--desk-right": `${frame.right}px`,
    "--desk-top": `${frame.top}px`,
    "--desk-credit-h": `${view === "3d" ? creditH : 0}px`,
  } as React.CSSProperties;

  // 代わりの 3D（街の模型）の出典：使っているものだけ（見せ方で変わる。DeskProperty の見せ方の決め方と同じ）
  const modelView = layers3d.zoning ? "law" : layers3d.hazard ? "hazard" : layers3d.places ? "around" : section === "road" || section === "law" || section === "hazard" || section === "around" || section === "price" ? section : "basic";
  const credit3d = view === "3d" && engine?.e === "model" && ok ? modelCredit(modelView, true) : null;

  return (
    <BackContext.Provider value={back}>
    <div className="desk" data-theme={prefs.theme} data-home={ok ? undefined : "1"} data-karte={karteShown ? "1" : undefined} data-wide={wide ? "1" : undefined} data-ovwide={overlay === "docs" || overlay === "compare" ? "1" : undefined} data-ov={overlay ? "1" : undefined} data-view={view} data-motion={motionOn ? undefined : "off"} style={deskStyle}>
      {/* キーボードで最初に止まる所（ふだんは見えない。Tab で止まると左上に出る）。前は地図・ズーム・出典・地図の道具の
          17 番目にやっと検索欄だった。リンク（#…）にしないのは、URL の # を住所の受け渡しに使っているため */}
      <button type="button" className="btn desk-skip" onClick={() => focusAddress()}>
        検索欄へ
      </button>
      {ok && (
        <button type="button" className="btn desk-skip" onClick={() => document.querySelector<HTMLElement>(".desk-karte [data-focus-home]")?.focus()}>
          物件のカルテへ
        </button>
      )}
      {/* 全面：地図（いつも読み込んでおき、3D の間は見せない）と 3D */}
      {/* 名前は真ん中の操作の欄（desk-center の「地図と 3D」）と分ける（同じ名前の目印が 2 つにならないように。確かめ 8 の L1） */}
      <div className="desk-stage" role="region" aria-label="地図と 3D の表示">
        <div className="desk-layer" hidden={view !== "map"} aria-hidden={view !== "map"}>
          <MapPanel
            point={point}
            sheet={ok ? ok.links.find((l) => l.sheet)?.sheet : undefined}
            parcel={ok?.parcel}
            roads={ok ? (() => {
              const l = ok.links.find((x) => x.read);
              return l?.read ? { read: l.read, city: ok.municipality.name } : undefined;
            })() : undefined}
            focusKey={focus + recenter}
            // 町名が見つからない・入力が足りないときは、分かった市区町村・都道府県を地図に出す（PC-09。カードにもそう書く）
            view={shown && (shown.result.status === "not_found" || shown.result.status === "choose") ? shown.result.area : undefined}
            // 物件のピンを動かした・「場所を直す」を押してから選んだときだけ、場所の直し。ほかのクリックは、その地点を調べるだけ
            // （住所の地点が道路らしい筆の上でも、近くの別の建物を見ているだけのことがある。その建物に、いまの住所を付けない）
            onPick={(lat, lng, how) => onPickPoint(lat, lng, how === "drag" || fixing ? "fix" : undefined)}
            padding={{ left: frame.left + 8, top: frame.top + 8, right: frame.right + 8, bottom: frame.bottom + 8 }}
            toolsClassName="desk-map-tools"
            skin="desk"
            places={ok ? places : undefined}
            waitLabel={loading ? (searching ?? input) : undefined}
            deskTod={tod}
            deskMotion={motionOn}
            deskIntro={intro}
            fallback={
              <div className="absolute inset-0" style={{ paddingLeft: frame.left, paddingRight: frame.right, paddingTop: frame.top, paddingBottom: frame.bottom }}>
                {point ? <MapPreview lat={point.lat} lng={point.lng} className="h-full" large /> : <MapIllustration className="h-full w-full opacity-70" />}
              </div>
            }
          />
        </div>
        <div ref={setStageSlot} className="desk-layer" hidden={view !== "3d"} />
      </div>

      <div className="desk-ui">
        {/* 画面読み上げへのお知らせ（見えない。結果を出した・読めなかった・読み直した。lib/app/announce.ts） */}
        <LiveRegion />
        <Topbar input={input} setInput={setInput} loading={loading} searching={searching} onSearch={(kb) => (viaKeys(kb), onSearch())} onPick={(a, kb) => (viaKeys(kb), onSuggest(a))} onHome={goHome} tod={tod} todAuto={prefs.todMode === "clock"} onTod={pickTod} onOpen={(k) => setOverlay(overlay === k ? null : k)} open={overlay} mac={mac} recent={history} onPickHistory={(h, kb) => (viaKeys(kb), onPickHistory(h))} />
        <Rail
          open={overlay}
          onOpen={onRail}
          favorites={favorites.length}
          compare={compare.length}
          docsReady={!!ok}
          props={[
            ...(showInfo && ok
              ? [
                  {
                    key: propKey,
                    // 地番が無ければ番地（「1-19-11」）を大きく、町名を下に（前は町名と市区町村で、同じ丁目の物件が同じ札になった。PC-05）
                    title: showInfo.lot ?? curNumber ?? showInfo.town,
                    sub: showInfo.lot || curNumber ? showInfo.town : ok.municipality.name,
                    full: favItem ? placeLine(favItem) : undefined,
                    current: true,
                    onClick: () => {
                      setOverlay(null);
                      setWide(false);
                      setRecenter((n) => n + 1);
                      controlsRef.current?.recenter();
                      document.querySelector(".desk-scroll")?.scrollTo({ top: 0, behavior: motionOn ? "smooth" : "auto" });
                    },
                  },
                ]
              : []),
            // 最近調べた物件（履歴の新しい順。いまの物件は除く）
            ...history
              .filter((h) => !favItem || historyKey(h) !== historyKey(favItem))
              .slice(0, showInfo ? 2 : 3)
              .map((h) => {
                const t = placeLabel(h);
                const town = placeParts(h).town;
                // 地番・番地を大きく（同じ町の物件を見分ける。PC-05）。地図で選んだ地点・番地の無い住所は町名
                const title = placeNumber(h) ?? t.big;
                return {
                  key: historyKey(h),
                  title,
                  // 札は狭いので、地番・番地の下は町名だけ（いまの物件の札と同じ）
                  sub: (title !== town && town) || t.place,
                  full: placeLine(h),
                  current: false,
                  onClick: () => {
                    setOverlay(null);
                    onPickHistory(h);
                  },
                };
              }),
          ]}
        />

        <section ref={setCenterEl} className="desk-center" aria-label="地図と 3D">
          {/* 地図 ⇄ 3D・大きく見る */}
          {ok && (
            <div className="desk-modebar">
              <div className="seg" role="group" aria-label="地図と 3D の切り替え">
                <button type="button" aria-pressed={view === "map"} onClick={() => setMode("map")}>
                  <span className="inline-flex items-center gap-1">
                    <MapIcon size={14} aria-hidden />
                    地図
                  </span>
                </button>
                <button type="button" aria-pressed={view === "3d"} onClick={() => setMode("3d")} title={GOOGLE_3D_CONFIGURED ? "Google の実写 3D（出せないときは地理院のデータの街の模型）" : "地理院のデータで作った街の模型"}>
                  <span className="inline-flex items-center gap-1">
                    <Box size={14} aria-hidden />
                    3D
                  </span>
                </button>
              </div>
              <button type="button" className="btn small" aria-pressed={wide} onClick={() => setWide((v) => !v)} title={wide ? "元の画面に戻す（Esc）" : "左の列とカルテを隠して大きく見る"}>
                {wide ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
                {wide ? "元に戻す" : "大きく見る"}
              </button>
            </div>
          )}

          {/* 3D の層と操作 */}
          {view === "3d" && ok && (
            <>
              <div className="desk-layers" role="group" aria-label="3D に重ねるもの">
                <button type="button" className="btn" aria-pressed={layers3d.parcels} onClick={() => setLayers3d((l) => ({ ...l, parcels: !l.parcels }))}>
                  <i aria-hidden />
                  筆・地番
                </button>
                {(["zoning", "hazard", "places"] as const).map((k) => {
                  const label = k === "zoning" ? "用途地域" : k === "hazard" ? "ハザード" : "駅・学校";
                  // Google の 3D には地理院・国の地図の色（用途地域・ハザード）を重ねない。地図に切り替えて重ねる
                  const toMapOnly = engine?.e === "google" && k !== "places";
                  return (
                    <button
                      key={k}
                      type="button"
                      className="btn"
                      aria-pressed={!toMapOnly && layers3d[k]}
                      title={toMapOnly ? `地図に切り替えて${label}を重ねます（Google の 3D には重ねません）` : engine?.e === "model" && k !== "places" ? `街の模型の地面に${label}の色を敷きます` : undefined}
                      onClick={() => {
                        if (toMapOnly) return toMap(k === "zoning" ? "zoning" : "hazard");
                        // 街の模型の見せ方は1つずつ（用途地域・ハザード・駅と学校）
                        setLayers3d((l) => ({ ...l, zoning: k === "zoning" ? !l.zoning : false, hazard: k === "hazard" ? !l.hazard : false, places: k === "places" ? !l.places : engine?.e === "google" ? l.places : false }));
                      }}
                    >
                      <i aria-hidden />
                      {label}
                      {toMapOnly && <span className="text-[11px] text-[var(--muted)]">（地図で）</span>}
                    </button>
                  );
                })}
              </div>
              <div className="desk-ctl" role="group" aria-label="3D の操作">
                <button type="button" className="btn" onClick={() => controlsRef.current?.zoomIn()} aria-label="寄る" title="寄る（＋）">
                  <Plus size={18} />
                </button>
                <button type="button" className="btn" onClick={() => controlsRef.current?.zoomOut()} aria-label="引く" title="引く（−）">
                  <Minus size={18} />
                </button>
                <button type="button" className="btn" onClick={() => controlsRef.current?.rotate(1)} aria-label="左へ回す" title="左へ回す（←）">
                  <RotateCcw size={17} />
                </button>
                <button type="button" className="btn" onClick={() => controlsRef.current?.rotate(-1)} aria-label="右へ回す" title="右へ回す（→）">
                  <RotateCw size={17} />
                </button>
                <button type="button" className="btn" onClick={() => controlsRef.current?.northUp()} aria-label="北を上に" title="北を上に">
                  <Compass size={18} />
                </button>
                <button type="button" className="btn" onClick={() => controlsRef.current?.recenter()} aria-label="物件の場所へ" title="物件の場所へ（0）">
                  <LocateFixed size={18} />
                </button>
              </div>
              <div className="desk-foot">
                {/* マウスの言葉と指の言葉（主に指で使う画面＝iPad など。app/desk.css で片方だけ出す）。指の言葉は、その 3D で本当にできる操作だけ
                    （街の模型は 1本指で回す・2本指でずらす・広げて寄る・土地を押す。Google の 3D は 1本指で回すだけ。寄るのは右のボタン） */}
                <div className="desk-hints" aria-label="3D の操作のしかた">
                  <span className="hint-fine">ドラッグで回す</span>
                  <span className="hint-fine">Shift＋ドラッグで動かす</span>
                  <span className="hint-fine">ホイールで寄る</span>
                  {engine?.e === "model" && <span className="hint-fine">土地をクリックで地番</span>}
                  <span className="hint-coarse">1本指で回す</span>
                  {engine?.e === "model" ? (
                    <>
                      <span className="hint-coarse">2本指でずらす</span>
                      <span className="hint-coarse">2本指で広げて寄る</span>
                      <span className="hint-coarse">土地を押して地番</span>
                    </>
                  ) : (
                    <span className="hint-coarse">右の ＋ − で寄る</span>
                  )}
                </div>
                <div ref={setCreditBox} className="desk-credits">
                  {credit3d && <p className="desk-credit">{credit3d.join("・")}</p>}
                  <div ref={setCreditSlot} className="flex flex-col items-start gap-1.5" />
                </div>
              </div>
            </>
          )}

          <Banner loading={loading} error={searchFailNow(error, offline) ?? (offline ? OFFLINE_NOTE : null)} />
          {fixing && mode === "map" && !loading && !error && !overlay && (
            <p className="desk-banner is-fix" role="status">
              <MapPin size={16} className="shrink-0 text-[var(--gold-3)]" aria-hidden />
              <span>場所を直す：ピンを物件の建物の上へ動かすか、地図の上を押して「ここで調べる」を押してください</span>
              <button type="button" className="btn small shrink-0" onClick={() => setFixFor(null)}>
                やめる
              </button>
            </p>
          )}

          {shown && !ok && !overlay && (
            // tabIndex：キーボードで調べて見つからなかった・選ぶとき、ここへフォーカスを移す
            <div className="desk-card glass" tabIndex={-1}>
              <ResultView query={shown.query} result={shown.result} onPick={onPickAddress} desktop />
            </div>
          )}

          {overlay === "favorites" && (
            <FavoritesOverlay
              items={favorites}
              onOpen={(f) => {
                setOverlay(null);
                onPickHistory(f);
              }}
              onRemove={(f) => {
                const r = toggleFavoriteChecked(f);
                setFavorites(r.items);
                showToast(r.saved ? "お気に入りから外しました" : "保存できませんでした");
              }}
              onClose={() => setOverlay(null)}
            />
          )}
          {overlay === "history" && (
            <HistoryOverlay
              items={history}
              onOpen={(h) => {
                setOverlay(null);
                onPickHistory(h);
              }}
              onRemove={(items) => onRemoveHistory(items)}
              onClear={onClearHistory}
              onClose={() => setOverlay(null)}
            />
          )}
          {overlay === "compare" && (
            <CompareOverlay
              items={compare}
              current={!!ok}
              onAddCurrent={() => addCurrentRef.current?.()}
              onOpen={(c) => {
                setOverlay(null);
                onPickHistory(c.item);
              }}
              onRemove={(c) => setCompare(removeCompare(compare, c.key))}
              onClear={() => setCompare(clearCompare())}
              onClose={() => setOverlay(null)}
            />
          )}
          {overlay === "guide" && <GuideOverlay mac={mac} onClose={() => setOverlay(null)} />}
          {overlay === "area" && <AreaOverlay onClose={() => setOverlay(null)} />}
          {overlay === "settings" && (
            <SettingsOverlay
              prefs={prefs}
              setPrefs={setPrefs}
              motion={motion}
              setMotion={setMotionSetting}
              google={gstate}
              opening={openingOn}
              setOpening={chooseOpening}
              onClose={() => setOverlay(null)}
              items={history.length + favorites.length}
              onBackup={() => setStorage(true)}
              onClearCompare={() => {
                setCompare(clearCompare());
                showToast("比較を全部外しました");
              }}
            />
          )}
        </section>

        {ok && shown && (
          <DeskProperty
            key={propKey}
            query={shown.query}
            result={ok}
            place={shown.place}
            onForgetPlace={onForgetPlace}
            mode={view}
            section={section}
            setSection={setSection}
            overlay={overlay}
            setOverlay={setOverlay}
            docKind={docKind}
            setDocKind={setDocKind}
            layers3d={layers3d}
            stageSlot={stageSlot}
            centerEl={centerEl}
            creditSlot={creditSlot}
            frame={frame}
            tod={tod}
            sun={sun}
            dist={ZOOM_DIST[prefs.zoom]}
            motion={motionOn}
            reduced={reduced || !motion}
            hide3d={gsiPane}
            favorite={isFav}
            onFavorite={toggleFav}
            onCompare={addToCompare}
            onPick={onPickAddress}
            // カルテのボタン（「その筆を見る」「もう一方を見る」）で開く地点は、地図で選んだ場所ではないので覚えない
            onPickPoint={(lat, lng) => onPickPoint(lat, lng, "plain")}
            onLiteral={onLiteral}
            onShowLot={onShowLot}
            onMap={toMap}
            onFix={onFix}
            onPlaces={onPlaces}
            onEngine={onEngine}
            onInfo={setInfo}
            onGsiPane={setGsiPane}
            controlsRef={controlsRef}
            addCurrentRef={addCurrentRef}
            toast={showToast}
          />
        )}
      </div>
      <ToastView toast={toast} onHide={hideToast} />
      {/* 通信の診断（設定と、カルテの「読めなかった：…」の行から開く。components/diag-sheet.tsx） */}
      <BodyPortal>
        <DiagSheet />
        {/* 調査記録の書き出し・読み込み（設定から開く。スマホと同じシート。CMP-03） */}
        <StorageSheet open={storage} onClose={() => setStorage(false)} standalone={standalone} desk onImported={onReloadStores} />
      </BodyPortal>
      {opening && <DeskOpening onLeave={(how) => setIntro(how === "end" ? "reveal" : "none")} onDone={() => setOpening(false)} />}
    </div>
    </BackContext.Provider>
  );
}
