"use client";

// スマホのホーム（検索する前の画面）。届いたデザインのとおり、画面いっぱいの街の写真（時間帯で 朝・昼・夕方・夕方と夜のあいだ・夜 の
// 5 枚を切り替える。components/app/home-photo.ts。下のメニューの後ろまで敷くので、写真は components/app/mobile-app.tsx が
// HomeBackdrop で画面の一番奥に置く）の上に、上から：
// ロゴ（今までのマークと MICHILU の白い版）と右上のメニュー（≡。中身は components/app/app-menu.tsx）、
// 「不動産の現場に、／すぐ使える情報を。」、住所・地番の検索欄（すりガラス。キーボードの「検索」か、字を入れると出る → で調べる）、
// 写真の街並みを見せる空き、最近の検索（暗いすりガラスの一覧に3件。続きは履歴のページ）。
// まだ何も調べていないときは、最近の検索の代わりに「はじめての方へ」（住所と地番の例。押すとそのまま調べる）を出す。
// 写真の上の字は白（読みやすいよう薄い影）。寸法は幅393ptの値で、画面の幅に合わせて拡大・縮小する（components/app/zoom.ts）。
// 縦は画面の高さに合わせ、検索欄と最近の検索のあいだの空きで伸び縮みする（背の低い画面でもスクロールせずに収まる）
import { ArrowRight, ChevronRight, LoaderCircle, LocateFixed, MapPinned, Search, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from "react";
import { monthDay, placeParts } from "@/lib/app/scene";
import { homePart, type HomePart } from "@/lib/app/sun";
import { historyKey, type HistoryItem } from "@/lib/history";
import type { Resume } from "@/lib/resume";
import { SWAP_MS, useDayPart } from "./day-photo";
import { ScaledInput } from "./frame";
import { SuggestList, useAddressSuggest } from "./address-suggest";
import { clearEarlySearch, EARLY_WAIT_MS } from "./early-search";
import { suggestPickQuery } from "@/lib/roadmap/suggest";
import { HOME_PHOTO_EVENT, homePhoto } from "./home-photo";
import { BrandBar, HomeLead } from "./page-head";
import { TABS, tabOf } from "./result-head";
import { PAGE } from "./tokens";

/** 時刻・電池の帯の色（下のメニューのページで、空の変数 --sky-top が入る前の値。app/layout.tsx の themeColor と同じ） */
export const SKY = "#e6eff9";
export { PAGE };

/**
 * 写真の上の字に付ける、ごく薄い影（お気に入りのページも同じ。components/app/favorites.tsx）。
 * 濃い影は字が写真から切り抜いたように浮いて見えるので、輪郭が溶けない程度にとどめる（字の後ろは写真の下の暗さで読みやすくする）
 */
export const SHADOW = "0 1px 2px rgba(0,0,0,0.25)";
/** 写真の上の字が建物に重なっても読めるよう、にじませる（下のメニューのページの帯。昼は白、夜は紺。空の変数 --sky-halo） */
export const GLOW = "0 0 10px rgba(var(--sky-halo, 255,255,255),0.95), 0 0 3px rgba(var(--sky-halo, 255,255,255),0.95)";
/** 地の奥の淡い光（下のメニューのページで使う） */
export const AURORA =
  "radial-gradient(60% 42% at 0% 45%, rgba(110,140,255,0.13) 0%, rgba(110,140,255,0) 100%), radial-gradient(55% 38% at 100% 58%, rgba(40,190,255,0.12) 0%, rgba(40,190,255,0) 100%)";

/**
 * 明るいすりガラス（検索欄・右上のメニュー。お気に入りのページも同じ）。色は app/globals.css の --glass-light-bg：
 * ぼかしが使える端末では後ろの写真が透ける薄い白。ぼかしが使えない端末と「透明度を下げる」設定では、字が写真に埋もれない濃い下地
 */
export const LIGHT_GLASS: CSSProperties = {
  background: "var(--glass-light-bg)",
  border: "1px solid rgba(255,255,255,0.3)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.3), 0 8px 24px rgba(0,0,0,0.14)",
  backdropFilter: "blur(14px) saturate(170%)",
  WebkitBackdropFilter: "blur(14px) saturate(170%)",
};
/** 暗いすりガラス（最近の検索の一覧・注意。お気に入りのページも同じ）。色は --glass-dark-bg（透け方は明るいすりガラスと同じ考え方） */
export const DARK_GLASS: CSSProperties = {
  background: "var(--glass-dark-bg)",
  border: "1px solid rgba(255,255,255,0.18)",
  boxShadow: "0 14px 34px rgba(0,0,0,0.26), inset 0 1px 0 rgba(255,255,255,0.1)",
  backdropFilter: "blur(24px) saturate(160%)",
  WebkitBackdropFilter: "blur(24px) saturate(160%)",
};
/** 写真の上の2行目の字 */
export const SUB = "rgba(255,255,255,0.72)";
/** 393pt の絵が縮小されても、実際に押せる範囲は44px以上にする（お気に入りのページも同じ）。 */
export const HIT = "max(44px, calc(44px / var(--app-zoom, 1)))";

/** 最近の検索に出す数（履歴のページは、この先頭の3件を同じ行として受け取る） */
export const RECENT = 3;
/**
 * 最近の検索 ⇄ 履歴のつながる動き（View Transitions。components/app/mobile-app.tsx の morphTo）で、両方のページの同じものに付ける名前。
 * 一覧の板は最近の検索の暗いすりガラス ⇄ 履歴のいちばん上の白い板、行は最近の検索の何番目か（0〜2）、
 * 検索欄はホームの検索欄 ⇄ 履歴の絞り込みの欄。板が行を乗せたまま滑って、色を変える
 */
export const VT = { card: "vt-card", search: "vt-search", row: (i: number) => `vt-r${i}` };
/** まだ何も調べていないときの例（押すとそのまま調べる） */
const EXAMPLES: { Icon: typeof Search; title: string; sub: string; query: string }[] = [
  { Icon: Search, title: "住所で調べる", sub: "例：渋谷区神南1-19-11", query: "渋谷区神南1-19-11" },
  { Icon: MapPinned, title: "地番で調べる", sub: "例：松戸市古ヶ崎四丁目3556-1", query: "松戸市古ヶ崎四丁目3556-1" },
];

/** 検索欄の下に出す注意（空のまま調べた・通信できない） */
export type HomeMessage = { text: string } | null;

/**
 * 現れるときの動きの遅れ（上から順に）。起動の演出の間は、その分だけ全体が遅れて始まる（app/globals.css の --launch。
 * 開いた最初の1回だけ。components/app/launch.tsx）
 */
const rise = (ms: number): CSSProperties => ({ "--d": `${ms}ms` }) as CSSProperties;
/** 浮き上がる動きは開いた最初の1回だけ（下のメニューで戻ったときは、ひとことと最近の検索だけが現れ直す） */
let risen = false;
/** ホームの写真を一度出したか（2回目からは、戻ったときの動き） */
let backdropShown = false;

/**
 * 画面いっぱいの写真（下のメニューの後ろまで敷く）。時間帯で 5 枚を切り替える（components/app/home-photo.ts）。
 * いま出す写真は html の data-home で決まり、app/globals.css の .home-photo が背景として出す（写真ごとの暗いぼかしも一緒）。
 * 表示中に時間帯が変わったら、新しい写真を読み込んでから上にゆっくり重ね（.day-swap。動きを減らす設定ではすぐ）、重なりきったら
 * data-home を変えて外す（useHomeSwap）。縦長の画面では高さに合わせて左右を切るので、写真の幅は画面の高さの 56.3%（絵の縦横比）。
 * その上に、上と下を少し暗くして、白い字とメニューを読みやすくする
 */
export function HomeBackdrop({ drift = false }: { drift?: boolean }) {
  // 開いた最初の1回は起動の演出（写真が奥から手前へ落ち着く。app/globals.css の .home-cam-first）、
  // ほかのページから戻ったときは、写真が少し寄った所から落ち着く（.home-cam）
  const [cam] = useState(() => (backdropShown ? "home-cam" : "home-cam-first"));
  useEffect(() => {
    backdropShown = true;
  }, []);
  const swap = useHomeSwap();
  return (
    <div aria-hidden className={`home-backdrop ${cam} pointer-events-none absolute inset-0 overflow-hidden`}>
      {/* 写真（≡ の「動きの演出」がオンなら、ごくゆっくり寄って戻る。入れ替わりの写真も一緒に動く） */}
      <div className={`absolute inset-0 ${drift ? "home-drift" : ""}`}>
        <div className="home-photo" />
        {swap && <div key={swap} className="home-photo day-swap" data-part={swap} />}
      </div>
      {/* 上は少し暗く（ロゴと字）、下は最近の検索が乗るところを夜景に溶けるように暗く（板を置かずに字を読みやすくする） */}
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(8,18,40,0.30) 0%, rgba(8,18,40,0) 26%, rgba(6,10,20,0) 47%, rgba(6,10,20,0.4) 63%, rgba(6,10,20,0.62) 80%, rgba(6,10,20,0.72) 100%)" }} />
      {/* 検索欄に触れている間は、写真を少し暗くして検索欄を目立たせる（app/globals.css の .home-dim） */}
      <div className="home-dim absolute inset-0" style={{ background: "rgba(4,10,24,0.42)" }} />
      {/* 太陽・月の光（長い版のオープニングで、幕が上がるときだけ広がる。写真の太陽・月の位置に、写真と同じ切り方で置く。
          位置と、出すかどうか（太陽・月が写っていない昼・夕方と夜のあいだは出さない）は app/globals.css の data-home ごと） */}
      <div className="home-stage">
        <div className="home-sunflare">
          <span className="sf-core" />
          <span className="sf-streak" />
          <span className="sf-ghost sf-g1" />
          <span className="sf-ghost sf-g2" />
        </div>
      </div>
    </div>
  );
}

/**
 * 表示中に時間帯が変わったときに、上に重ねる写真（重ねていないときは null）。置いたとき（開いたとき・ほかのページから戻ったとき）は、
 * <head> で決めた時間帯（html の data-home）と違っていれば、そのまま合わせる（重ねない）
 */
function useHomeSwap(): HomePart | null {
  const part = useDayPart(homePart);
  const [swap, setSwap] = useState<HomePart | null>(null);
  const placed = useRef(false);
  useEffect(() => {
    const html = document.documentElement;
    if (!placed.current) {
      placed.current = true;
      if (html.dataset.home !== part) {
        html.dataset.home = part;
        dispatchEvent(new Event(HOME_PHOTO_EVENT));
      }
      return;
    }
    if (html.dataset.home === part) return;
    // 新しい写真を読み込めてから重ねる（読めなかったときも重ねる。読み込むまでの地の色の上に出る）
    let gone = false;
    const img = new Image();
    img.src = homePhoto(part);
    img
      .decode()
      .catch(() => undefined)
      .then(() => {
        if (!gone) setSwap(part);
      });
    return () => {
      gone = true;
    };
  }, [part]);
  useEffect(() => {
    if (!swap) return;
    const t = window.setTimeout(() => {
      document.documentElement.dataset.home = swap;
      dispatchEvent(new Event(HOME_PHOTO_EVENT));
      setSwap(null);
    }, SWAP_MS + 80);
    return () => clearTimeout(t);
  }, [swap]);
  return swap;
}

/** 画面の高さ（pt。拡大・縮小の前の値）。スクロールする箱の高さを拡大率で割る */
export function useScreenHeight(root: RefObject<HTMLElement | null>): number | undefined {
  const [h, setH] = useState<number>();
  useEffect(() => {
    const box = root.current?.closest<HTMLElement>("[data-scroller]");
    if (!box) return;
    const measure = () => {
      const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-zoom")) || 1;
      setH(box.clientHeight / zoom);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [root]);
  return h;
}

/** 最近の検索の2行目（「地番：3556-1」「番地：1-19-11」）。番地や地番が無いものは調べた日 */
function secondLine(h: HistoryItem): string {
  const { city, town, full, chiban } = placeParts(h);
  if (h.ll) return `地図で選んだ場所・${monthDay(h.at)}`;
  const tail = city && full.startsWith(city) ? full.slice(city.length).trim() : full;
  const num = town && tail.startsWith(town) ? tail.slice(town.length).trim() : "";
  if (num) return `${chiban ? "地番" : "番地"}：${num}`;
  return `${monthDay(h.at)}に調べました`;
}

/** 幅 700px 以上でマウスの画面（PC の狭いウィンドウ。スマホ・iPad の縦は当てはまらない）。サーバーでは出さない */
const WIDE_POINTER = "(min-width: 700px) and (pointer: fine)";
function useNarrowPcWindow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia(WIDE_POINTER);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => matchMedia(WIDE_POINTER).matches,
    () => false,
  );
}

export function HomeScreen({
  input,
  setInput,
  onSubmit,
  onSubmitText,
  onPickSuggestion,
  loading,
  message,
  onDismiss,
  history,
  onPickRecent,
  onHistory,
  onTry,
  onMenu,
  unread,
  inputRef,
  resume,
  morph = false,
  onHere,
  locating = false,
}: {
  input: string;
  setInput: (v: string) => void;
  /** 調べる（キーボードの「検索」か、検索欄の →） */
  onSubmit: () => void;
  /** 画面が動き出す前に「検索」を押した：そのとき欄にあった字で、動き出してから調べる */
  onSubmitText?: (q: string) => void;
  /** 入力途中の住所の候補を選んだ（その字で調べる） */
  onPickSuggestion?: (q: string) => void;
  loading: boolean;
  message: HomeMessage;
  onDismiss: () => void;
  history: HistoryItem[];
  onPickRecent: (h: HistoryItem) => void;
  onHistory: () => void;
  /** 「はじめての方へ」の例をそのまま調べる */
  onTry: (address: string) => void;
  /** 右上のメニュー（≡） */
  onMenu: () => void;
  /** まだ見ていないお知らせがある（≡ に印） */
  unread: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** 直近7日に見ていた物件（最近の検索のその行に「続きから」と、見ていたタブを添える。開くとそのタブから） */
  resume?: Resume;
  /** 履歴のページへつながる動きの間（一覧の板・行・検索欄に、履歴のページと同じ名前を付ける。VT） */
  morph?: boolean;
  /** 現在地で調べる（検索欄が空のとき、右の端に出す。位置は端末の中だけで使い、地図で物件を選んでから調べる） */
  onHere?: () => void;
  /** 現在地を取っている間 */
  locating?: boolean;
}) {
  const recent = history.slice(0, RECENT);
  // 動き出す前に「検索」を押したときの「調べています」（components/app/early-search.ts）は、調べ始めたら外れる（app/page.tsx）。
  // 動き出して EARLY_WAIT_MS たっても調べ始めなかったとき（住所の字が無かった）も外す（「調べています」のまま止めない）
  useEffect(() => {
    if (loading) return;
    const t = window.setTimeout(clearEarlySearch, EARLY_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [loading]);
  // 入力途中の住所の候補（欄を選んでいて、調べていないとき。components/app/address-suggest.tsx）
  const [focused, setFocused] = useState(false);
  const narrowPc = useNarrowPcWindow();
  const sugs = useAddressSuggest(input, focused && !loading && !!onPickSuggestion);
  const boxRef = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const screen = useScreenHeight(root);
  // 横向き・キーボード表示中は余白を詰める。内容は切らず、収まらない部分をスクロールで読めるようにする。
  const compact = screen !== undefined && screen < 520;
  // 最初の1回かは、このマウントの間は変えない（履歴の読み込みなどで描き直しても、動きの途中で切り替わらない）
  const [first] = useState(() => !risen);
  useEffect(() => {
    risen = true;
  }, []);
  // ほかのページから来たときの動きも、置いたときに決める（履歴からのつながる動きで来たときは付けない。
  // 動きが終わって morph が外れたときに付けると、ホームの中身が一瞬消えて出直して見えるので）
  const [pageIn] = useState(() => !first && !morph);
  // 戻ってきたときは、ひとことが1行ずつ現れ、最近の検索が上から順に浮き上がる（ロゴと検索欄はほかのページと同じ所なので動かさない）
  const enter = pageIn;
  const riseClass = first || enter ? "home-rise" : "";

  return (
    <div ref={root} className="home-page app-touch relative flex flex-col text-white" style={{ minHeight: screen }}>
      {/* ロゴと右上のメニュー（4ページで同じ。components/app/page-head.tsx）。起動の演出では、真ん中から飛んできたロゴと入れ替わる */}
      <BrandBar onMenu={onMenu} unread={unread} logoClass={first ? "home-logo-in" : ""} />

      {/* ひとこと（ほかのページの名前と同じ場所・高さ。開いたとき・戻ったときは1行ずつ下から現れる。履歴から行がつながって
          戻るときも、前のページの名前が上へ抜けるのと入れ替わりに現れる） */}
      <HomeLead intro />

      {/* 住所・地番の検索欄（すりガラス） */}
      {/* 浮き上がる動きは、すりガラスの箱そのものに付ける（外の箱が動くと、後ろがぼけない） */}
      <form
        role="search"
        className="home-search relative"
        style={{ margin: `${compact ? 20 : 74}px 19px 0` }}
        // 動き出す前（最初の HTML）に「検索」を押したときだけ、React がこの action を動き出してから呼ぶ（そのときの欄の字で調べる。
        // 前は動き出すまで欄が押せなかった）。動き出したあとは下の onSubmit が止めるので、呼ばれない
        action={(fd: FormData) => onSubmitText?.(String(fd.get("q") ?? ""))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmit={(e) => {
          e.preventDefault();
          // スマホは調べたらキーボードを閉じる（開いたままだと結果の下半分が隠れる）
          inputRef.current?.blur();
          onSubmit();
        }}
      >
        <div ref={boxRef} data-vt-tab="vt-search" className={`${first ? "home-rise" : ""} flex items-center rounded-full transition-[box-shadow] focus-within:shadow-[0_0_0_3px_rgba(255,255,255,0.28)]`} style={{ ...LIGHT_GLASS, height: "max(56px, 3.3em)", fontSize: 17, ...rise(110), viewTransitionName: morph ? VT.search : undefined }}>
          <Search size={22} strokeWidth={1.9} absoluteStrokeWidth color="#fff" className="ml-[20px] shrink-0" />
          <ScaledInput value={input} onChange={setInput} inputRef={inputRef} size={17} className="ml-[13px] mr-[4px]" label="住所・地番" autoComplete="off" placeholder="住所・地番で検索" onPhoto name="q" />
          {loading ? (
            <span className="mr-[16px] flex shrink-0 items-center gap-[6px]" style={{ fontSize: 13 }}>
              <LoaderCircle size={18} strokeWidth={2} absoluteStrokeWidth className="animate-spin" />
              調べています
            </span>
          ) : (
            <>
              {/* 画面が動き出す前に「検索」を押したときだけ見える、上と同じ「調べています」（components/app/early-search.ts。ふだんは出ない） */}
              <span className="early-busy mr-[16px] shrink-0 items-center gap-[6px]" style={{ fontSize: 13 }}>
                <LoaderCircle size={18} strokeWidth={2} absoluteStrokeWidth className="animate-spin" />
                調べています
              </span>
              {!input && onHere ? (
                // 現在地で調べる（現地に着いたとき。押すと現在地のまわりの地図が開き、物件を選んで調べる）
                <button type="button" onClick={onHere} disabled={locating} aria-label={locating ? "現在地を確かめています" : "現在地で調べる"} className="early-idle press mr-[8px] flex shrink-0 items-center gap-[6px] rounded-full bg-white/[0.16] pl-[10px] pr-[12px] font-semibold" style={{ height: `calc(${HIT} + 2px)`, fontSize: 13 }}>
                  {locating ? <LoaderCircle size={17} strokeWidth={2.2} absoluteStrokeWidth className="animate-spin" /> : <LocateFixed size={17} strokeWidth={2.2} absoluteStrokeWidth color="#fff" />}
                  現在地
                </button>
              ) : (
                input && (
                  <>
                    <button type="button" onClick={() => setInput("")} aria-label="入力を消す" className="early-idle flex shrink-0 items-center justify-center" style={{ width: HIT, height: HIT }}>
                      <span className="flex items-center justify-center rounded-full bg-white/25" style={{ width: 20, height: 20 }}>
                        <X size={12} strokeWidth={2.4} absoluteStrokeWidth color="#fff" />
                      </span>
                    </button>
                    <button type="submit" aria-label="調べる" className="early-idle press mr-[7px] flex shrink-0 items-center justify-center rounded-full bg-white" style={{ width: HIT, height: HIT }}>
                      <ArrowRight size={20} strokeWidth={2.2} absoluteStrokeWidth color="#1b3f73" />
                    </button>
                  </>
                )
              )}
            </>
          )}
        </div>
        <SuggestList
          list={sugs}
          glass={DARK_GLASS}
          anchor={boxRef}
          onPick={(s, i) => {
            const q = suggestPickQuery(s, i, input);
            inputRef.current?.blur();
            onPickSuggestion?.(q);
          }}
        />
        {message && (
          <button type="button" onClick={onDismiss} className="mt-[10px] flex w-full items-start gap-[8px] rounded-[16px] px-[14px] py-[10px] text-left leading-[1.55]" style={{ ...DARK_GLASS, fontSize: 13 }}>
            <TriangleAlert size={15} strokeWidth={1.9} absoluteStrokeWidth color="#ffcf8a" className="mt-[2px] shrink-0" />
            {message.text}
          </button>
        )}
      </form>
      {/* PC の狭いウィンドウ（幅 700〜1023px・マウス）だけ：広げると PC 用の画面になることを一言（切り替えのボタンは作らない。CMP-04） */}
      {narrowPc && (
        <p className="mx-[19px] mt-[10px] rounded-[16px] px-[14px] py-[9px] leading-[1.55]" style={{ ...DARK_GLASS, fontSize: 12.5, color: "rgba(255,255,255,0.88)" }}>
          ウィンドウを横に広げる（幅 1024px 以上）と、PC 用の画面（地図と 3D の調査デスク）になります
        </p>
      )}

      {/* 写真の街並みを見せる空き（画面の高さに合わせて伸び縮み） */}
      <div className="min-h-[28px] flex-1" />

      {/* 最近の検索（暗いすりガラスの一覧に3件）。まだ何も調べていないときは「はじめての方へ」 */}
      <section className="home-recent relative" style={{ padding: "0 19px 22px" }}>
        {recent.length ? (
          <>
            <SectionHead title="最近の検索" onMore={onHistory} className={riseClass} style={rise(enter ? 90 : 140)} />
            <ul style={{ viewTransitionName: morph ? VT.card : undefined }}>
              {recent.map((h, i) => {
                const { city, town, full } = placeParts(h);
                const resumed = resume && historyKey(h) === resume.historyKey;
                return (
                  <li key={historyKey(h)} className={`${riseClass} border-t border-white/[0.12] first:border-t-0`} style={morph ? { viewTransitionName: VT.row(i) } : rise((enter ? 130 : 170) + i * 55)}>
                    <Row
                      Icon={Search}
                      title={city && town ? `${city}${town}` : full}
                      sub={
                        <>
                          {secondLine(h)}
                          {resumed && <span className="ml-[6px] font-semibold text-[#8cc8ff]">続きから：{TABS.find((t) => t.key === tabOf(resume.tab))?.long ?? "概要"}</span>}
                        </>
                      }
                      label={`${full}を開く`}
                      onClick={() => onPickRecent(h)}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <SectionHead title="はじめての方へ" className={riseClass} style={rise(enter ? 90 : 140)} />
            <ul>
              {EXAMPLES.map((x, i) => (
                <li key={x.query} className={`${riseClass} border-t border-white/[0.12] first:border-t-0`} style={rise((enter ? 130 : 170) + i * 55)}>
                  <Row Icon={x.Icon} title={x.title} sub={x.sub} label={`${x.title}（${x.sub}）`} onClick={() => onTry(x.query)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

/** 一覧の1行（左に虫めがね、2行の字、右に ›） */
/**
 * 一覧の1行（左に虫めがね、2行の字、右に ›）。板は置かず、写真の下の暗いところに直接並べ、行の間に細い線（li の上の線）。
 * 白は3段（名前 95%・2行目 58%・記号 55〜60%）、名前は中くらいの太さ（太すぎると字が浮く）
 */
function Row({ Icon, title, sub, label, onClick }: { Icon: typeof Search; title: string; sub: ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={label} className="flex min-h-[57px] w-full items-center gap-[14px] rounded-[12px] py-[9px] pl-[4px] pr-[2px] text-left transition-colors active:bg-white/10">
      <Icon size={20} strokeWidth={1.8} absoluteStrokeWidth color="rgba(255,255,255,0.6)" className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium leading-[1.3]" style={{ fontSize: 16, color: "rgba(255,255,255,0.95)" }}>
          {title}
        </span>
        <span className="mt-[3px] block break-words leading-[1.3]" style={{ fontSize: 13.5, color: "rgba(255,255,255,0.58)" }}>
          {sub}
        </span>
      </span>
      <ChevronRight size={19} strokeWidth={2} absoluteStrokeWidth color="rgba(255,255,255,0.55)" className="shrink-0" />
    </button>
  );
}

/** 章の見出し（控えめな白の字。影なし）と「すべて見る ›」（押せる高さは44pt。押すと沈んで › が右へ動く） */
function SectionHead({ title, onMore, className = "", style }: { title: string; onMore?: () => void; className?: string; style?: CSSProperties }) {
  return (
    <div className={`${className} flex min-h-[36px] flex-wrap items-center justify-between gap-x-[8px]`} style={{ marginBottom: 6, ...style }}>
      <h2 className="max-w-full break-words font-semibold leading-[1.3]" style={{ fontSize: 15, letterSpacing: 1.5, color: "rgba(255,255,255,0.62)" }}>
        {title}
      </h2>
      {onMore && (
        <button onClick={onMore} className="press group -mr-[8px] flex shrink-0 items-center gap-[2px] rounded-full px-[8px] transition-[background-color,opacity] active:bg-white/15" style={{ minHeight: HIT, fontSize: 14, color: "rgba(255,255,255,0.78)" }}>
          すべて見る
          <ChevronRight size={15} strokeWidth={2} absoluteStrokeWidth className="transition-transform duration-200 group-active:translate-x-[3px]" />
        </button>
      )}
    </div>
  );
}
