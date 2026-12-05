"use client";

// 物件の近くの地価公示（標準地）・都道府県地価調査（基準地）。近い順に、価格（円/㎡・坪あたり）・前年比・距離と向き・用途を出し、
// 押すと所在・地積・前面道路・最寄り駅・用途地域・価格の推移を開く。地点は国土数値情報（lib/roadmap/land-price.ts）。
// 路線価（相続税・固定資産税）は、全国地価マップを物件の場所で開くリンクを添える（lib/roadmap/rosenka.ts）
import { useEffect, useState } from "react";
import {
  asOfText,
  changeText,
  distanceText,
  kindText,
  landPriceRows,
  landPriceTitle,
  nearestLandPrices,
  priceText,
  tsuboText,
  LAND_USAGE_COLORS,
  type LandPriceHit,
} from "@/lib/roadmap/land-price";
import { LAND_PRICE_DATA } from "@/lib/roadmap/land-price-data";
import { pmtilesLandPriceSource } from "@/lib/roadmap/land-price-tiles";
import { ROSENKA_CHECK, ROSENKA_NOTE, rosenkaLinks, type RosenkaLink } from "@/lib/roadmap/rosenka";
import { Fact } from "./fact";
import { ChevronRightIcon, ExternalIcon, LandPriceIcon, MapIcon } from "./icons";
import { Notes } from "./notes";
import { FailNote, RetryButton } from "./retry-button";
import { Wait } from "./wait";
import { failText, rowFailText } from "@/lib/app/load-words";
import { Sheet } from "./sheet";
import { LOADING } from "@/lib/app/load-state";
import { refLandPoint } from "@/lib/app/ratio-hint";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

/** シート・カードに最初に出す地点の数（残りは「ほかの地点」で開く） */
const SHOWN = 3;

export type LandPriceState =
  | { status: "loading" }
  | { status: "error"; error?: NetError }
  | { status: "ok"; hits: LandPriceHit[]; /** 物件の場所で開く路線価の地図（全国地価マップ） */ rosenka: RosenkaLink[] };

/** 物件の近くの地点（count まで・4km 以内。ふだんは5つ）。関東の外や近くに地点が無ければ hits が空 */
export function useLandPrices(lat: number, lng: number, count = 5): LandPriceState {
  const key = useReadKey("landPrice", `${lat},${lng},${count}`);
  const [state, setState] = useState<{ key: string; value: LandPriceState }>();
  useEffect(() => {
    let alive = true;
    nearestLandPrices(lat, lng, pmtilesLandPriceSource, { count, maxM: 4000 })
      .then((hits) => alive && setState({ key, value: { status: "ok", hits, rosenka: rosenkaLinks(lat, lng) } }))
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  return useReadState("landPrice", key, value);
}

/** 前年比の色（上がった・下がった。上がったのは良い悪いではないので、強い色にはしない） */
function changeClass(change?: number) {
  if (change === undefined) return "bg-[#f3f1ed] text-muted";
  return change > 0 ? "bg-[#f8ece6] text-[#8a4f3a]" : change < 0 ? "bg-[#e9f0f6] text-[#3a5f8a]" : "bg-[#f3f1ed] text-ink";
}

/**
 * 代表の地点（youto を渡したら物件の用途地域に合う用途の地点。lib/app/ratio-hint.ts の refLandPoint）の価格・前年比（PC は用途と距離も）の1行。
 * 押すとスマホは一覧が下から出る。PC は onOpen（パネルの中の地価のカードまで動かす）を渡す。
 * スマホは行を増やさないよう、災害リスクの行の右に小さく置く（compact：見出しは読み上げだけ）。近くに地点が無ければ出さない
 */
export function LandPriceLine({
  state,
  youto,
  onOpen,
  onShowMap,
  compact,
  tile,
  className,
}: {
  state: LandPriceState;
  /** 物件の用途地域の名前。PC の概要は、相場の見出し・スマホ・3D の札と同じ地点を出す（用途地域が読めるまでは一番近い地点） */
  youto?: string;
  onOpen?: () => void;
  onShowMap?: (point: [number, number]) => void;
  compact?: boolean;
  /** スマホの要点のマス（components/fact.tsx）。className はマスに付ける（入りきらないときに隠すなど） */
  tile?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (state.status === "ok" && state.hits.length === 0) return null;
  const top = state.status === "ok" ? refLandPoint(state.hits, youto).top : undefined;
  return (
    <>
      {tile ? (
        <Fact
          icon={<LandPriceIcon className="h-3.5 w-3.5" />}
          label="近くの地価"
          onClick={() => setOpen(true)}
          disabled={state.status !== "ok"}
          className={className}
          value={
            top ? (
              <>
                <span className="shrink-0 whitespace-nowrap">{priceText(top.price)}</span>
                <span className={`shrink-0 whitespace-nowrap rounded px-1 text-[11px] font-normal leading-[18px] ${changeClass(top.change)}`}>{changeText(top.change)}</span>
              </>
            ) : state.status === "error" ? (
              "読み込めませんでした"
            ) : (
              "読み込み中…"
            )
          }
        />
      ) : (
      <button
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        disabled={state.status !== "ok"}
        className={`flex items-center gap-1.5 rounded-lg border border-line bg-[#fcfaf6] px-2 py-1 text-left text-[12px] leading-[1.5] lg:py-1.5 lg:text-[13px] text-ink lg:hover:border-brand-light/60 ${compact ? "shrink-0 gap-1" : "min-w-0 flex-1"}`}
      >
        <LandPriceIcon className="h-3.5 w-3.5 shrink-0 text-brand-light" />
        <span className={compact ? "sr-only" : "shrink-0 text-muted"}>近くの地価</span>
        {state.status === "loading" && <span className="truncate text-muted">{compact ? "地価…" : <Wait state={state} />}</span>}
        {state.status === "error" && (
          <span className="truncate text-muted" title={failText("地価のデータ", state.error)}>
            {compact ? "地価" : rowFailText(state.error)}
          </span>
        )}
        {top && (
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap">
            {!compact && <span className="h-2 w-2 shrink-0 rounded-full border border-black/10" style={{ background: LAND_USAGE_COLORS[top.usage] }} />}
            <b className="font-semibold">{priceText(top.price)}</b>
            <span className={`shrink-0 rounded px-1 ${changeClass(top.change)}`}>{changeText(top.change)}</span>
            {!compact && (
              <span className="truncate text-muted">
                {top.usage}・{distanceText(top.distance)}
              </span>
            )}
          </span>
        )}
        {state.status === "ok" && <ChevronRightIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />}
      </button>
      )}
      {!tile && state.status === "error" && <RetryButton source="landPrice" what="地価" className="self-center" />}
      {state.status === "ok" && !onOpen && (
        <Sheet title="近くの地価（参考）" open={open} onClose={() => setOpen(false)}>
          <LandPriceDetail
            hits={state.hits}
            rosenka={state.rosenka}
            onShowMap={
              onShowMap &&
              ((p) => {
                setOpen(false);
                onShowMap(p);
              })
            }
          />
        </Sheet>
      )}
    </>
  );
}

/** 1地点（見出し・価格・前年比・距離。押すと詳しい行） */
function Item({ hit, onShowMap }: { hit: LandPriceHit; onShowMap?: (point: [number, number]) => void }) {
  const rows = landPriceRows(hit);
  return (
    <li className="py-2.5 dense:py-2 densest:py-1.5">
      <div className="flex items-start gap-2">
        <span className="mt-[6px] h-2.5 w-2.5 shrink-0 rounded-full border border-black/10" style={{ background: LAND_USAGE_COLORS[hit.usage] }} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] leading-[1.5] text-muted">
            {landPriceTitle(hit)}・{hit.bearing}へ{distanceText(hit.distance)}
          </p>
          <p className="flex flex-wrap items-baseline gap-x-2 text-ink">
            <b className="text-[18px] font-semibold densest:text-[16px]">{priceText(hit.price)}</b>
            <span className="text-[12.5px] text-muted">{tsuboText(hit.price)}</span>
            <span className={`rounded px-1 text-[12px] ${changeClass(hit.change)}`}>前年比 {changeText(hit.change)}</span>
          </p>
          <p className="text-[11.5px] text-muted">{asOfText(hit)}</p>
          {rows.length > 0 && (
            <details className="mt-1 text-[12.5px]">
              <summary className="hit24 cursor-pointer text-brand">所在・前面道路・駅・用途地域など</summary>
              <dl className="mt-1 divide-y divide-line/70">
                {rows.map((r) => (
                  <div key={r.label} className="flex gap-3 py-1">
                    <dt className="w-[6.5em] shrink-0 text-[12px] leading-[1.6] text-muted">{r.label}</dt>
                    <dd className="min-w-0 flex-1 text-[13px] leading-[1.55] text-ink">{r.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
        {onShowMap && (
          <button
            onClick={() => onShowMap(hit.point)}
            className="flex shrink-0 items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[12px] text-brand hover:bg-mint"
            aria-label={`${kindText(hit.kind)} ${hit.no} を地図で見る`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            地図
          </button>
        )}
      </div>
    </li>
  );
}

/** 地点の一覧（スマホのシート・PC のカード）。近い3地点を出し、残りは「ほかの地点」で開く */
export function LandPriceDetail({ hits, rosenka, onShowMap }: { hits: LandPriceHit[]; rosenka?: RosenkaLink[]; onShowMap?: (point: [number, number]) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? hits : hits.slice(0, SHOWN);
  return (
    <div>
      <ul className="divide-y divide-line/70">
        {shown.map((h) => (
          <Item key={`${h.kind}|${h.no}`} hit={h} onShowMap={onShowMap} />
        ))}
      </ul>
      {hits.length > SHOWN && (
        <button onClick={() => setAll((v) => !v)} aria-expanded={all} className="mt-0.5 flex items-center gap-1 py-1 text-[12.5px] text-brand">
          {all ? "近い3地点だけにする" : `ほかの地点（${hits.length - SHOWN}）も見る`}
          <ChevronRightIcon className={`h-3.5 w-3.5 ${all ? "-rotate-90" : "rotate-90"}`} />
        </button>
      )}
      {/* 路線価は全国地価マップを物件の場所で開く（相続税・固定資産税の最新の年分・年度） */}
      {rosenka && rosenka.length > 0 && (
        <div className="mt-2 rounded-xl bg-[#f7f3ec] px-3 py-2 dense:mt-1.5 dense:py-1.5 densest:py-1">
          <p className="text-[12.5px] font-semibold text-ink">路線価を地図で見る</p>
          <ul className="hit24-row mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
            {rosenka.map((l) => (
              <li key={l.kind}>
                <a href={l.url} target="_blank" rel="noreferrer" className="hit24 flex items-center gap-1 text-[13px] leading-[1.6] text-brand underline-offset-2 hover:underline">
                  <ExternalIcon className="h-3 w-3 shrink-0" />
                  {l.name.replace(/等（/, "（")}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Notes
        lead="その地域の標準的な土地の価格で、物件そのものの価格ではありません。"
        source={
          <a href="https://nlftp.mlit.go.jp/ksj/" target="_blank" rel="noreferrer" className="underline">
            国土数値情報（国土交通省）
          </a>
        }
      >
        <p>
          物件から近い順。標準地（地価公示・毎年1月1日時点）・基準地（都道府県地価調査・毎年7月1日時点）は、その地域の標準的な土地の価格です。前年比は、同じ地点の前年の価格との比べです。
        </p>
        {rosenka && rosenka.length > 0 && (
          <p>
            路線価：{ROSENKA_NOTE}。{ROSENKA_CHECK}。
          </p>
        )}
        <p>出典：「国土数値情報（地価公示データ・都道府県地価調査データ）」（国土交通省）を加工して作成（{LAND_PRICE_DATA.edition}）</p>
      </Notes>
    </div>
  );
}

/** PC：地図の左のパネルのカード（近くに地点が無ければ出さない） */
export function LandPriceCard({ state, onShowMap }: { state: LandPriceState; onShowMap?: (point: [number, number]) => void }) {
  if (state.status === "ok" && state.hits.length === 0) return null;
  return (
    <section className="shadow-soft rounded-2xl border border-white bg-white p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
        <LandPriceIcon className="h-4 w-4 text-brand-light" />
        近くの地価（参考）
      </h3>
      {state.status === "loading" && (
        <p className="text-[12px] text-muted">
          <Wait state={state} text="地価公示・地価調査の地点を読み込んでいます…" />
        </p>
      )}
      {state.status === "error" && <FailNote what="地価のデータ" source="landPrice" error={state.error} />}
      {state.status === "ok" && <LandPriceDetail hits={state.hits} rosenka={state.rosenka} onShowMap={onShowMap} />}
    </section>
  );
}
