"use client";

// 物件のまわりの道路の種別（市の地図データを読んだもの）。地図の色を見比べなくても、種別・方角・距離が文字で分かる。
// 読めるのは公開の ArcGIS レイヤがある市町だけ（lib/roadmap/road-read.ts）。前面道路の判定や接道の判断はしない
import { useEffect, useState, type CSSProperties } from "react";
import type { ResolvedLink } from "@/lib/roadmap";
import { readRoads, ROAD_RADIUS_M, type NearbyRoad, type RoadRead } from "@/lib/roadmap/road-read";
import { ChevronRightIcon, MapIcon } from "./icons";
import { Notes } from "./notes";
import { RetryButton } from "./retry-button";
import { Wait } from "./wait";
import { Sheet } from "./sheet";
import { LOADING, NONE } from "@/lib/app/load-state";
import { failText } from "@/lib/app/load-words";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

export type RoadsState = { status: "none" } | { status: "loading" } | { status: "error"; error?: NetError } | { status: "ok"; roads: NearbyRoad[]; label: string; /** データの出典（ライセンスが求める書き方） */ credit?: string; /** ライセンスの全文の URL */ licenseUrl?: string };

/** 結果の地図のうち、道路の種別を読める地図があれば、物件のまわりの道路を読む */
export function useNearbyRoads(links: ResolvedLink[], lat: number, lng: number): RoadsState {
  const link = links.find((l) => l.read);
  const read: RoadRead | undefined = link?.read;
  const key = useReadKey("roads", read ? `${lat},${lng},${read.layers.map((l) => l.url).join(",")}` : "");
  const [state, setState] = useState<{ key: string; value: RoadsState }>();
  useEffect(() => {
    if (!read || !link) return;
    let alive = true;
    readRoads(read, lat, lng)
      .then((roads) => alive && setState({ key, value: { status: "ok", roads, label: link.label, ...(read.credit ? { credit: read.credit } : {}), ...(read.licenseUrl ? { licenseUrl: read.licenseUrl } : {}) } }))
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点とレイヤが入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  const shown = useReadState("roads", key, read ? value : NONE);
  if (!read) return NONE;
  return shown;
}

/** 「北 約6m」 */
const where = (r: NearbyRoad) => (r.direction === "地点上" ? "地点の上" : `${r.direction} 約${Math.max(1, Math.round(r.distance))}m`);

/** スマホ：地図ボタンの下の1行。押すと一覧が下から出る。onShowMap があれば、一覧から MICHILU の地図に道路種別を描いて見られる */
export function NearbyRoadsLine({ state, onShowMap }: { state: RoadsState; onShowMap?: () => void }) {
  const [open, setOpen] = useState(false);
  if (state.status === "none") return null;
  const first = state.status === "ok" ? state.roads[0] : undefined;
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={state.status !== "ok"}
        className="mt-1.5 flex w-full items-center gap-1.5 rounded-lg bg-[#f7f3ec] px-2 py-1 text-left text-[12px] leading-[1.5] lg:py-1.5 lg:text-[13px] text-ink"
      >
        <span className="shrink-0 text-muted">近くの道路</span>
        {state.status === "loading" && (
          <span className="truncate text-muted">
            <Wait state={state} text="地図のデータを読み込んでいます…" />
          </span>
        )}
        {state.status === "error" && <span className="truncate text-muted">地図のデータを読み込めませんでした</span>}
        {state.status === "ok" && !first && <span className="truncate text-muted">{ROAD_RADIUS_M}m以内に色の付いた道路はありません</span>}
        {first && (
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap">
            <Swatch color={first.color} />
            <b className="font-semibold">{first.short}</b>
            <span className="text-muted">{where(first)}</span>
            {state.status === "ok" && state.roads.length > 1 && <span className="text-muted">ほか{state.roads.length - 1}</span>}
          </span>
        )}
        {state.status === "ok" && <ChevronRightIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />}
      </button>
      {state.status === "ok" && (
        <Sheet title="物件のまわりの道路（地図データ）" open={open} onClose={() => setOpen(false)}>
          {onShowMap && (
            <button
              onClick={() => {
                setOpen(false);
                onShowMap();
              }}
              className="bg-gold mb-2 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[14px] font-semibold text-white shadow-[0_6px_16px_rgba(138,102,50,0.28)]"
            >
              <MapIcon className="h-4 w-4" />
              地図に道路種別の色を出して見る
            </button>
          )}
          <NearbyRoadsList state={state} />
        </Sheet>
      )}
    </>
  );
}

/** PC：地図ボタンの下に一覧をそのまま出す */
export function NearbyRoadsBlock({ state }: { state: RoadsState }) {
  if (state.status === "none") return null;
  return (
    <div className="mt-2 rounded-xl bg-[#f7f3ec] px-3 py-2">
      <p className="text-[11.5px] font-semibold text-ink">物件のまわりの道路（地図データ）</p>
      {state.status === "loading" && (
        <p className="mt-1 text-[11.5px] text-muted">
          <Wait state={state} text="地図のデータを読み込んでいます…" />
        </p>
      )}
      {state.status === "error" && (
        <p className="mt-1 text-[11.5px] text-muted">
          {/* わけ（「公開データの場所が変わりました（MICHILU の更新待ち）」など）を添える。場所が変わったときは「読み直す」を出さない（RES-07） */}
          {failText("地図のデータ", state.error)}上のボタンで地図を開いて確かめてください。
          <RetryButton source="roads" what="道路の地図のデータ" error={state.error} className="ml-1 align-middle" />
        </p>
      )}
      {state.status === "ok" && <NearbyRoadsList state={state} compact />}
    </div>
  );
}

function NearbyRoadsList({ state, compact }: { state: Extract<RoadsState, { status: "ok" }>; compact?: boolean }) {
  return (
    <div>
      {state.roads.length === 0 ? (
        <p className="mt-1 text-[13px] text-ink">物件から{ROAD_RADIUS_M}m以内に、地図で色の付いた道路はありません。色の無い道の種別は、市の案内（上の注意書き）か窓口で確かめてください。</p>
      ) : (
        <ul className={compact ? "mt-1 space-y-1" : "divide-y divide-line/70"}>
          {state.roads.map((r) => (
            <li key={`${r.label}|${r.direction}|${r.distance}`} className={`flex items-start gap-2 ${compact ? "" : "py-2"}`}>
              <Swatch color={r.color} className="mt-[5px]" />
              <span className="min-w-0 flex-1">
                <span className={`block font-semibold text-ink ${compact ? "text-[13px]" : "text-[14.5px]"}`}>{r.label}</span>
                <span className="block text-[12px] text-muted">
                  {where(r)}
                  {r.width && `・幅員 ${r.width}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* 出典とライセンスは、データを出す所でいつも見えるように（前は閉じた「くわしく」の中だけだった。CC BY 4.0 はライセンスの
          全文の URI かリンクを添えることを求めている。lib/roadmap/road-read-permission.ts） */}
      {state.credit && <RoadCredit credit={state.credit} licenseUrl={state.licenseUrl} className="mt-1 text-[11px] leading-[1.5] text-muted" />}
      <Notes lead="地図に色の無い道は載っていません。前面道路と幅員は、地図と現地で確かめてください。">
        <p>
          「{state.label}」のデータを読み、物件の地点から{ROAD_RADIUS_M}m以内にある道路を近い順に出しています。地図に色の無い道は載っていません。どれが前面道路か・幅員は地図と現地で確かめ、最終確認は窓口で行ってください。
        </p>
      </Notes>
    </div>
  );
}

/**
 * 読んだ道路のデータの出典と、ライセンスの全文へのリンク（柏崎市：「出典：柏崎市「位置指定道路」「法第42条2項道路」（CC BY 4.0 JP）
 * （MICHILU で加工して表示）（ライセンスの全文）」）。データを出す所（PC の近くの道路・スマホの道路のカード・くわしい話）で同じ書き方。
 * linkClass はリンクの字の形（スマホの暗いカードでは色を変えない）
 */
export function RoadCredit({ credit, licenseUrl, className, style, linkClass = "underline" }: { credit: string; licenseUrl?: string; className?: string; style?: CSSProperties; linkClass?: string }) {
  return (
    <p className={className} style={style}>
      {credit}
      {licenseUrl && (
        <>
          （
          <a href={licenseUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
            ライセンスの全文
          </a>
          ）
        </>
      )}
    </p>
  );
}

function Swatch({ color, className = "" }: { color?: string; className?: string }) {
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-black/10 ${className}`} style={{ background: color ?? "#bbb" }} />;
}
