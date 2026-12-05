"use client";

// スマホの「地図で場所を選ぶ」画面（全画面）。地図を動かして中央の印を物件に合わせ、「この場所で調べる」。
// 住所が番地まで見つからないときや、地番しか分からない土地で使う。ホームの「現在地で調べる」からは、現在地（青い点）のまわりで開く。
// 開くときに作り、閉じたら外す。
// 見た目はホームと同じ系統：地図の上に浮かぶガラスのバー（戻る・見出し）と、下のガラスの板（町名・地番・紺のボタン）。
// 町名は地図を止めて少し待ってから入れ替わる。板の中の町名は、結果の画面の見出しへつながる（view-transition）
// 選ぶ前に、印の下の筆が分かるようにする（数mずれると前の道路の筆に乗るので）：筆の線（「筆・地番」）を最初から出し、
// 印の下の筆を地図で強調して、町名の下に「この地点の筆：39-7・約201㎡」の 1 行を出す（components/lot-under.ts。案内だけで、選ぶことは止めない）
import { ArrowLeft, Crosshair, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LOADING } from "@/lib/app/load-state";
import { reverseGeocode } from "@/lib/roadmap/geocode";
import { muniName } from "@/lib/roadmap/muni-codes";
import { GLASS, HEAD, LIGHT, TEXT } from "./app/r-ui";
import { NAVY } from "./app/ui";
import { lotUnderAt, lotUnderText, type LotUnder } from "./lot-under";
import { MapPanel } from "./map-panel";
import { composing } from "@/lib/app/ime";
import { useModalFocus } from "./modal-focus";

/** 町名まで読める程度に拡大してから選んでもらう */
const MIN_ZOOM = 14;

type Center = { lat: number; lng: number; zoom: number };

/** 最初から「筆・地番」を出す（描くたびに同じ値を渡す） */
const WITH_PARCELS = { parcels: true } as const;

export function LocationPicker({
  start,
  here,
  busy = false,
  onClose,
  onPick,
}: {
  /** 最初に表示する地点（無ければ日本の全体）。zoom・name は、見つからなかった住所の市区町村・都道府県を出して開くとき（物件の場所ではない） */
  start?: { lat: number; lng: number; zoom?: number; name?: string };
  /** 現在地から開いたとき（ホームの「現在地で調べる」）。青い点と誤差の円を出し、見出しと案内を変える。位置は送らない（町名は国土地理院に聞く） */
  here?: { lat: number; lng: number; accuracy?: number };
  /** 「この場所で調べる」を押して読んでいる間（板に「調べています…」。読み終わると結果の帯につながる） */
  busy?: boolean;
  onClose: () => void;
  onPick: (lat: number, lng: number) => void;
}) {
  const [center, setCenter] = useState<Center | null>(null);
  const [place, setPlace] = useState("");
  // 開いたら「閉じる」へフォーカス・後ろの画面を inert・閉じたら戻す（components/modal-focus.ts）
  const root = useRef<HTMLDivElement>(null);
  const isTop = useModalFocus(true, root);

  // 中央の地点の市区町村・町名（地図を止めて少し待ってから聞く）
  const key = center && center.zoom >= MIN_ZOOM ? `${center.lat.toFixed(5)},${center.lng.toFixed(5)}` : "";
  useEffect(() => {
    if (!key) return;
    const [lat, lng] = key.split(",").map(Number);
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const rev = await reverseGeocode(lat, lng);
        if (alive) setPlace(rev ? `${muniName(rev.muniCd) ?? ""}${rev.town}` || "（町名なし）" : "（対応エリアの外か、海の上です）");
      } catch {
        if (alive) setPlace("");
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key]);

  // 印の下の筆（地図を止めて少し待ってから読む。読んでいる間も、読めなくても、選べる）
  const [lot, setLot] = useState<{ key: string; value: LotUnder }>();
  useEffect(() => {
    if (!key) return;
    const [lat, lng] = key.split(",").map(Number);
    let alive = true;
    const t = setTimeout(() => void lotUnderAt(lat, lng).then((value) => alive && setLot({ key, value })), 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key]);
  const under: LotUnder | undefined = !key ? undefined : lot?.key === key ? lot.value : LOADING;

  useEffect(() => {
    // 日本語の変換をやめる Esc では閉じない（lib/app/ime.ts）
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !composing(e) && isTop() && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, isTop]);

  const zoomedIn = !!center && center.zoom >= MIN_ZOOM;
  // 開いたあと地図を動かした（市区町村を出して開いたときの案内を、動かしたら外す）
  const moved = !!center && !!start && (Math.abs(center.lat - start.lat) > 1e-4 || Math.abs(center.lng - start.lng) > 1e-4 || (start.zoom !== undefined && Math.abs(center.zoom - start.zoom) > 0.05));
  return (
    <div ref={root} className="picker-map app-touch fixed inset-0 z-50 flex flex-col bg-[#e8eef5]" role="dialog" aria-modal="true" aria-label="地図で物件の場所を選ぶ">
      <div className="relative min-h-0 flex-1">
        <MapPanel
          mode="crosshair"
          point={start}
          startZoom={start?.zoom}
          me={here}
          initial={WITH_PARCELS}
          parcel={under?.status === "lot" ? under.parcel : undefined}
          onCenter={(lat, lng, zoom) => setCenter({ lat, lng, zoom })}
          fallback={<p className="p-6 text-center text-sm text-muted">この端末では地図を表示できません。住所で検索してください。</p>}
        />

        {/* ホーム画面に追加したアプリ：時刻・電池の帯（白い字）の後ろを少し暗くする（明るい地図の上でも読めるように。Safari・PC では高さ 0） */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0" style={{ height: "calc(env(safe-area-inset-top) * 1.6)", background: "linear-gradient(180deg, rgba(8,16,30,0.5) 0%, rgba(8,16,30,0.28) 55%, rgba(8,16,30,0) 100%)" }} />
        {/* 上のガラスのバー：戻る・見出し */}
        <div className="pointer-events-none absolute inset-x-0 top-0 px-[12px]" style={{ paddingTop: "max(10px, env(safe-area-inset-top))" }}>
          <div className="pointer-events-auto flex h-[46px] items-center gap-[6px] rounded-full pl-[3px] pr-[16px] shadow-[0_6px_18px_rgba(20,45,85,0.16)]" style={GLASS}>
            <button data-modal-title onClick={onClose} aria-label="閉じる" className="press flex size-[40px] shrink-0 items-center justify-center rounded-full">
              <ArrowLeft size={22} strokeWidth={2} absoluteStrokeWidth color={HEAD} />
            </button>
            <span className="min-w-0 flex-1 truncate font-semibold leading-none" style={{ fontSize: 15, color: HEAD }}>
              {here ? "現在地のまわりで物件を選ぶ" : "地図で物件の場所を選ぶ"}
            </span>
          </div>
        </div>

        {/* 下のガラスの板：案内・町名と地番・「この場所で調べる」 */}
        <div className="absolute inset-x-0 bottom-0 px-[12px]" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
          <div className="rounded-[22px] px-[14px] pb-[12px] pt-[12px] shadow-[0_14px_34px_rgba(20,48,95,0.18)]" style={{ ...GLASS, viewTransitionName: "place-panel" }}>
            <p className="leading-none" style={{ fontSize: 12, color: LIGHT }}>
              {here && zoomedIn
                ? `青い点が現在地${here.accuracy ? `（誤差 約${Math.max(5, Math.round(here.accuracy / 5) * 5)}m）` : ""}。印を物件に合わせて`
                : start?.name && !moved
                  ? `${start.name}の地図です。印を物件に合わせてください`
                  : zoomedIn
                    ? "地図を動かして、印の先を物件に合わせてください"
                    : "地図を拡大して、物件の場所に印を合わせてください"}
            </p>
            <p className="mt-[8px] flex h-[24px] items-center gap-[8px] font-semibold leading-none" style={{ fontSize: 16, color: TEXT, viewTransitionName: "place-title" }}>
              <span className="min-w-0 truncate">{zoomedIn ? place || "…" : "　"}</span>
            </p>
            {/* 印の下の筆（道路らしい筆のときは、建物の上に合わせる案内）。高さはいつも取っておく（出たり消えたりで板が動かないように） */}
            <p role="status" className="mt-[4px] h-[16px] truncate leading-[16px]" style={{ fontSize: 12, color: under?.status === "lot" ? TEXT : LIGHT, fontWeight: under?.status === "lot" ? 600 : 400 }}>
              {under ? lotUnderText(under, { aim: "建物の上に合わせてください" }) : "　"}
            </p>
            <button
              disabled={!zoomedIn || busy}
              onClick={() => center && onPick(center.lat, center.lng)}
              className="press mt-[10px] flex h-[48px] w-full items-center justify-center gap-[8px] rounded-[14px] font-semibold leading-none text-white shadow-[0_8px_20px_rgba(15,47,95,0.22)] disabled:shadow-none"
              style={{ fontSize: 16, background: `linear-gradient(135deg,#1b4280 0%,${NAVY} 60%,#0a2248 100%)`, opacity: busy ? 0.95 : zoomedIn ? 1 : 0.5 }}
            >
              {busy ? (
                <>
                  <LoaderCircle size={18} strokeWidth={2} absoluteStrokeWidth className="animate-spin" />
                  調べています…
                </>
              ) : (
                <>
                  <Crosshair size={18} strokeWidth={2} absoluteStrokeWidth />
                  この場所で調べる
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
