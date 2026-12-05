"use client";

// 物件の画面の上の部分（街の模型の上に重ねる。components/app/property-scene.tsx）：戻る・お気に入り・共有のすりガラスの丸いボタン、
// 地番（住所で調べたときは住所）の大きな見出しと、住所（押すとコピー）・面積・推定の位置の札。上から順にふわっと浮き上がる。
// その下のシートの6つのタブの切り替え（概要・道路・法令・ハザード・周辺・相場。お気に入りの並べ方と同じ、すりガラスに白い札が滑る形）と、
// 場所の注意（番地まで一致しないなど）。押せる所は iPhone と同じ 36〜44pt
import { Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Info, Share2, SpellCheck, TriangleAlert } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";
import { changedMarks } from "@/lib/roadmap/address-fix";
import { HIT, LIGHT_GLASS, SHADOW } from "./home";
import { FavStar } from "./star";

export type TabKey = "basic" | "road" | "law" | "hazard" | "around" | "price";

export const TABS: { key: TabKey; label: string; long: string }[] = [
  { key: "basic", label: "概要", long: "概要" },
  { key: "road", label: "道路", long: "道路" },
  { key: "law", label: "法令", long: "法令・規制" },
  { key: "hazard", label: "ハザード", long: "ハザード" },
  { key: "around", label: "周辺", long: "周辺環境" },
  { key: "price", label: "相場", long: "相場・取引事例" },
];

/** 前と次のタブ（タブの終わりの「‹ 前：道路」「次：法令・規制 ›」。最初のタブは次だけ、最後のタブは前だけ） */
export function tabNeighbors(tab: TabKey): { prev?: (typeof TABS)[number]; next?: (typeof TABS)[number] } {
  const i = TABS.findIndex((t) => t.key === tab);
  return { ...(i > 0 ? { prev: TABS[i - 1] } : {}), ...(i >= 0 && i < TABS.length - 1 ? { next: TABS[i + 1] } : {}) };
}

/** 前に開いていたタブ（前の版の「基本」「取引」も読む） */
export function tabOf(key: string | undefined): TabKey | undefined {
  if (key === "deals") return "price";
  return TABS.some((t) => t.key === key) ? (key as TabKey) : undefined;
}

/** すりガラスの丸いボタン（ホーム・お気に入りの右上のメニューと同じ） */
function Round({ onClick, label, pressed, children }: { onClick: () => void; label: string; pressed?: boolean; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} aria-pressed={pressed} className="press flex shrink-0 items-center justify-center rounded-full" style={{ ...LIGHT_GLASS, width: 44, height: 44, minWidth: HIT, minHeight: HIT }}>
      {children}
    </button>
  );
}

/** 見出しの下の小さな札（面積・推定の位置など） */
export function HeroChip({ children, onClick, tone = "plain", icon }: { children: ReactNode; onClick?: () => void; tone?: "plain" | "gold" | "warn"; icon?: ReactNode }) {
  const color = tone === "gold" ? "#ffe2a3" : tone === "warn" ? "#ffc27a" : "#fff";
  const cls = "press inline-flex h-[30px] max-w-full items-center gap-[5px] rounded-full px-[11px] leading-none";
  const style = { ...LIGHT_GLASS, fontSize: 12.5, color, textShadow: "none" };
  return onClick ? (
    <button onClick={onClick} className={cls} style={style}>
      {icon}
      <span className="truncate">{children}</span>
    </button>
  ) : (
    <span className={cls} style={style}>
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
}

/**
 * 見出し：上のボタンと、地番（または住所）・住所・札。topRef は上のボタンの列、textRef は字の箱（模型の札を重ねない所）。
 * named は地図の板からつながる名前を持つか（地図を開いている間は板の方が持つので false）
 */
export function PropertyHero({
  eyebrow,
  lot,
  title,
  address,
  copyName = "住所",
  onCopy,
  copied,
  chips,
  more,
  note,
  onBack,
  backLabel = "ホームに戻る",
  favorite,
  onFavorite,
  onShare,
  photos,
  onPhotos,
  named,
  topRef,
  textRef,
}: {
  eyebrow: string;
  /** 地番（地番で調べた・筆が分かったとき） */
  lot?: string;
  /** 地番が無いときの大きな見出し（住所） */
  title: string;
  /** 住所の行（押すとコピー） */
  address: string;
  /** コピーするものの名前（地番で調べた筆は地番まで写すので「住所と地番」）。ボタンの名前と「コピーしました」に使う */
  copyName?: string;
  onCopy: () => void;
  copied: boolean;
  chips?: ReactNode;
  /** 札を押したときの説明（推定の位置など） */
  more?: ReactNode;
  /** 見出しのすぐ下の小さな一言（住所の書き間違いを直して出した：FixNote） */
  note?: ReactNode;
  onBack: () => void;
  /** 戻るボタンの読み上げの名前（履歴から開いたときは「履歴に戻る」） */
  backLabel?: string;
  favorite: boolean;
  onFavorite: () => void;
  onShare: () => void;
  /** 現地の写真の枚数と、その画面を開く（MF-15。無ければボタンを出さない） */
  photos?: number;
  onPhotos?: () => void;
  named: boolean;
  topRef: RefObject<HTMLDivElement | null>;
  textRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      <div ref={topRef} className="pv-top relative z-[2] flex items-center gap-[10px] px-[14px] pt-[8px]">
        <Round onClick={onBack} label={backLabel}>
          <ChevronLeft size={24} strokeWidth={2} absoluteStrokeWidth color="#fff" />
        </Round>
        <span className="flex-1" />
        {/* 現地の写真（撮る・選ぶ・見る）。枚数は数の印の形が無いので、読み上げの名前にだけ入れる（画面の中の「3/12枚」でも分かる） */}
        {onPhotos && (
          <Round onClick={onPhotos} label={photos ? `現地の写真（${photos}枚）` : "現地の写真"}>
            <Camera size={20} strokeWidth={1.9} absoluteStrokeWidth color="#fff" />
          </Round>
        )}
        <Round onClick={onFavorite} label={favorite ? "お気に入りから外す" : "お気に入りに保存"} pressed={favorite}>
          <FavStar on={favorite} size={21} off="#fff" />
        </Round>
        <Round onClick={onShare} label="共有">
          <Share2 size={19} strokeWidth={1.9} absoluteStrokeWidth color="#fff" />
        </Round>
      </div>
      <div ref={textRef} className="pv-title relative z-[2] mx-[20px] mt-[10px] w-fit max-w-[calc(100%-40px)] text-white" style={{ textShadow: SHADOW, viewTransitionName: named ? "place-panel" : undefined }}>
        <p className="pv-rise flex items-center gap-[8px] leading-none" style={{ fontSize: 12.5, letterSpacing: 0.8, color: "rgba(255,255,255,0.8)" }}>
          <span aria-hidden className="pv-ping relative inline-block shrink-0 rounded-full" style={{ width: 7, height: 7, background: "#f4c25a" }} />
          {eyebrow}
        </p>
        {lot ? (
          // data-focus-home：重ねて開いたものを閉じたとき、開いた所が無ければここへフォーカスを戻す（components/modal-focus.ts）
          <h1 tabIndex={-1} data-focus-home data-copyable className="pv-rise mt-[8px] flex items-baseline gap-[10px] leading-none" style={{ viewTransitionName: named ? "place-title" : undefined }}>
            <span className="font-semibold" style={{ fontSize: 14, letterSpacing: 2, color: "#ffe2a3" }}>
              地番
            </span>
            <span className="truncate font-semibold" style={{ fontSize: lot.length > 9 ? 34 : 42, letterSpacing: 0.4, fontVariantNumeric: "tabular-nums" }}>
              {lot}
            </span>
          </h1>
        ) : (
          <h1 tabIndex={-1} data-focus-home data-copyable className="pv-rise mt-[8px] font-bold leading-[1.2]" style={{ fontSize: title.length > 14 ? 22 : 26, letterSpacing: 0.4, viewTransitionName: named ? "place-title" : undefined }}>
            {title}
          </h1>
        )}
        {note}
        {/* 地番の見出しのときは住所の行、住所が見出しのときは同じ住所を繰り返さず「住所をコピー」だけ */}
        <button onClick={onCopy} aria-label={`${copyName}をコピー`} className="pv-rise mt-[8px] flex max-w-full items-center gap-[6px] text-left leading-[1.3]" style={{ fontSize: 14, color: copied ? "#a6f0c6" : "rgba(255,255,255,0.92)", minHeight: `calc(${HIT} + 2px)` }}>
          <span className="truncate font-medium">{copied ? `${copyName}をコピーしました` : lot ? address : "住所をコピー"}</span>
          {copied ? <Check size={14} strokeWidth={2.4} absoluteStrokeWidth className="shrink-0" /> : <Copy size={13} strokeWidth={1.9} absoluteStrokeWidth className="shrink-0 opacity-80" />}
        </button>
        {chips && <div className="pv-rise mt-[8px] flex flex-wrap gap-[6px]">{chips}</div>}
        {more}
      </div>
    </>
  );
}

/** 直した字を金色で（「南大通り」の「通」） */
function Marked({ from, to }: { from: string; to: string }) {
  const marks = changedMarks(from, to);
  return (
    <>
      {[...to].map((c, i) =>
        marks[i] ? (
          <b key={i} className="font-bold" style={{ color: "#ffd98a" }}>
            {c}
          </b>
        ) : (
          c
        ),
      )}
    </>
  );
}

/**
 * 住所の書き間違いを直して出したことの小さな一言（Google の「次の検索結果を表示しています」と同じ）。
 * 「南大道り」→「南大通り」で表示しています（直した字は金色）と、入れたとおりに探すボタン（直さずに探す）。
 * literal：入れたとおりに探したあと（「入れたとおりに表示しています」と、直した住所に戻すボタン）
 */
export function FixNote({ from, to, onSwitch, literal = false }: { from: string; to: string; onSwitch?: () => void; literal?: boolean }) {
  const say = literal ? `入れたとおりの「${from}」で表示しています` : `「${from}」を「${to}」に直して表示しています`;
  return (
    <p role="note" aria-label={say} className="pv-rise mt-[7px] flex max-w-full flex-wrap items-center gap-x-[8px] gap-y-[1px] leading-[1.45]" style={{ fontSize: 12.5, color: "rgba(255,255,255,0.86)" }}>
      <span aria-hidden className="inline-flex min-w-0 items-center gap-[5px]">
        <SpellCheck size={14} strokeWidth={2} absoluteStrokeWidth className="shrink-0" color="#ffd98a" />
        {literal ? (
          <span className="min-w-0">
            入れたとおり（<span className="font-semibold text-white">{from}</span>）で表示
          </span>
        ) : (
          <span className="min-w-0">
            <span style={{ color: "rgba(255,255,255,0.76)" }}>{from}</span>
            <span className="mx-[4px] opacity-70">→</span>
            <span className="font-semibold text-white">
              <Marked from={from} to={to} />
            </span>
            <span className="ml-[2px]">で表示</span>
          </span>
        )}
      </span>
      {onSwitch && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSwitch();
          }}
          aria-label={literal ? `直した「${to}」で探す` : `直さずに、入れたとおりの「${from}」で探す`}
          className="press inline-flex min-h-[28px] items-center gap-[1px] font-semibold underline decoration-white/40 underline-offset-[3px]"
          style={{ color: "#fff" }}
        >
          {literal ? `「${to}」で探す` : "入れたとおりに探す"}
          <ChevronRight size={13} strokeWidth={2.2} absoluteStrokeWidth className="opacity-70" />
        </button>
      )}
    </p>
  );
}

/** 6つのタブの切り替え（すりガラスの上を白い札が滑る。お気に入りの並べ方と同じ形） */
/** タブのボタンの id と、中身（tabpanel）の id。中身は 1 つで、選んだタブの中身に替わる（A11Y-10） */
export const tabId = (k: TabKey): string => `tab-${k}`;
export const TAB_PANEL_ID = "tab-panel";

/** 矢印・Home・End で移るタブ（端は止まる。ほかのキーは undefined） */
export function tabByKey(tab: TabKey, key: string): TabKey | undefined {
  const i = Math.max(
    0,
    TABS.findIndex((t) => t.key === tab),
  );
  const j = key === "ArrowRight" ? Math.min(TABS.length - 1, i + 1) : key === "ArrowLeft" ? Math.max(0, i - 1) : key === "Home" ? 0 : key === "End" ? TABS.length - 1 : -1;
  return j < 0 || j === i ? undefined : TABS[j].key;
}

/**
 * 物件の6つのタブ。キーボードでは、選んでいるタブだけが Tab で止まり、←→・Home・End で移って選ぶ（タブの決まりどおり。
 * 前は 6 つ全部が Tab で止まり、矢印では動かなかった。A11Y-10）
 */
export function TabSegments({ tab, onTab }: { tab: TabKey; onTab: (t: TabKey) => void }) {
  const idx = Math.max(
    0,
    TABS.findIndex((t) => t.key === tab),
  );
  return (
    <div
      role="tablist"
      aria-label="物件の情報"
      className="relative mx-[14px] flex rounded-full p-[3px]"
      style={{ minHeight: 52, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)" }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
        const next = tabByKey(tab, e.key);
        if (!next) return;
        e.preventDefault();
        onTab(next);
        document.getElementById(tabId(next))?.focus();
      }}
    >
      <span aria-hidden className="pv-thumb absolute rounded-full" style={{ top: 3, bottom: 3, left: 3, width: `calc((100% - 6px) / ${TABS.length})`, transform: `translateX(${idx * 100}%)` }} />
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <button key={t.key} id={tabId(t.key)} role="tab" aria-selected={on} aria-controls={TAB_PANEL_ID} tabIndex={on ? 0 : -1} aria-label={t.long} onClick={() => onTab(t.key)} className="relative z-[1] min-w-0 flex-1 break-words whitespace-normal rounded-full px-[3px] py-[8px] font-semibold leading-[1.3] transition-colors duration-300" style={{ minHeight: `calc(${HIT} + 2px)`, fontSize: 12.5, color: on ? "#1b3f73" : "rgba(255,255,255,0.86)" }}>
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * ボタンの押せる所を、見た目を変えずに上下へ広げる（透明な ::after）。少なくとも上下 10px、画面の拡大率（--app-zoom。幅 393 で 1）が
 * 1 より小さいときは、画面の上で 44px になるまで（前は上下 10px だけで、幅 375 では 42px、320 では 36px だった）
 */
const HIT_AFTER = "after:absolute after:inset-x-0 after:-inset-y-[max(10px,calc(22px/var(--app-zoom,1)_-_50%))] after:content-['']";

/**
 * 場所の注意（番地まで一致しない・地番が見つからない・地図で選んだ地点）と「場所を直す」。
 * ふだんは1行（short）で、押すと全文（children）。open で最初から全文（地番の候補のボタンがあるとき）
 */
export function PlaceBanner({ warn, short, children, onFix, fixLabel = "場所を直す", open: openFirst = false, extra }: { warn: boolean; short: ReactNode; children: ReactNode; onFix: () => void; /** 右のボタンの名前（覚えた場所の一言では「取り消す」「住所で探し直す」） */ fixLabel?: string; open?: boolean; /** 右のボタンの左に足すボタン（筆が見つかったときの「筆で表示する」。右のボタンはいつもの所に残す） */ extra?: { label: string; onClick: () => void } }) {
  const [open, setOpen] = useState(openFirst);
  return (
    <div className="mx-[14px] mt-[10px] flex items-start gap-[8px] rounded-[16px] px-[12px] py-[8px]" style={{ background: warn ? "rgba(255,183,94,0.12)" : "rgba(116,187,255,0.12)", border: `1px solid ${warn ? "rgba(255,183,94,0.3)" : "rgba(116,187,255,0.28)"}`, color: warn ? "#ffd3a0" : "#cfe5ff" }}>
      {warn ? <TriangleAlert size={15} strokeWidth={1.8} absoluteStrokeWidth className="mt-[6px] shrink-0" /> : <Info size={15} strokeWidth={1.8} absoluteStrokeWidth className="mt-[6px] shrink-0" />}
      {/* 押せる所は上下に広げる（見た目はそのまま。指で 44px：画面の拡大率が 1 より小さい幅の狭いスマホでも。HIT_AFTER） */}
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className={`relative min-w-0 flex-1 py-[4px] text-left leading-[1.45] ${HIT_AFTER}`} style={{ fontSize: 12.5 }}>
        {open ? (
          children
        ) : (
          <span className="flex items-center gap-[3px]">
            {/* 「筆で表示する」も並ぶときは字の幅が半分ほどになり、1 行では「地番 1082-1 の筆が…」で切れたので、2 行まで出す（確かめ直し 7） */}
            <span className={`min-w-0 ${extra ? "line-clamp-2" : "truncate"}`}>{short}</span>
            <ChevronDown size={13} strokeWidth={2} absoluteStrokeWidth className="shrink-0 opacity-70" />
          </span>
        )}
      </button>
      {extra && (
        <button onClick={extra.onClick} className={`press relative mt-[0px] shrink-0 rounded-full border border-current px-[10px] py-[6px] font-semibold leading-none ${HIT_AFTER}`} style={{ fontSize: 12 }}>
          {extra.label}
        </button>
      )}
      <button onClick={onFix} className={`press relative mt-[0px] shrink-0 rounded-full border border-current px-[10px] py-[6px] font-semibold leading-none ${HIT_AFTER}`} style={{ fontSize: 12 }}>
        {fixLabel}
      </button>
    </div>
  );
}
