"use client";

// 物件の地点の災害リスク（洪水・内水・高潮・津波・土砂災害）と地面の高さ。国の重ねるハザードマップのタイルの色から読む
// （lib/roadmap/hazard.ts）。市区町村のハザードマップではなく重要事項説明には使えないので、参考として出し、
// 市区町村のハザードマップ（わがまちハザードマップの登録先）へ案内する
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Municipality } from "@/lib/roadmap";
import {
  elevationAt,
  failedHazardKinds,
  GROUND_NOTE,
  groundMaps,
  groupHazardMaps,
  HAZARD_KINDS,
  HAZARD_MAP_LABELS,
  hazardAt,
  hazardChips,
  hazardMapName,
  hazardMapsFor,
  hazardRows,
  HAZARD_TABLE_NOTE,
  WAGAMACHI_NAME,
  wagamachiUrl,
  type Elevation,
  type GroundMap,
  type HazardKind,
  type HazardMapIndex,
  type HazardMaps,
  type HazardReport,
  type KindReport,
} from "@/lib/roadmap/hazard";
import { browserTileFetcher } from "@/lib/roadmap/hazard-tiles";
import { Fact } from "./fact";
import { AlertIcon, ChevronRightIcon, ExternalIcon, HazardIcon, MapIcon } from "./icons";
import { Notes } from "./notes";
import { FailNote, ReloadPageButton, RetryButton, useSiteProblem } from "./retry-button";
import { Wait } from "./wait";
import { failCause, failText, rowFailText } from "@/lib/app/load-words";
import { Sheet } from "./sheet";
import { LOADING } from "@/lib/app/load-state";
import { siteProblemText } from "@/lib/diag";
import { importRetry, type NetError } from "@/lib/net";
import { SLOW_MS, useReadKey, useReadState } from "@/lib/app/reload";

export type HazardState =
  | { status: "loading" }
  | { status: "error"; error?: NetError }
  | {
      status: "ok";
      report: HazardReport;
      elevation: Elevation | null;
      /** 市区町村のハザードマップのページ */
      maps: HazardMaps;
      /** 市区町村のハザードマップのページの一覧（data/hazard-maps.json）を読み込めなかった（「登録が無い」とは言わない） */
      mapsUnread?: true;
      /** わがまちハザードマップ（国の一覧）を開く市区町村コード */
      muniCd: string;
      /** 重ねるハザードマップで物件の場所に開く、大規模盛土造成地・液状化の発生傾向の地図 */
      ground: GroundMap[];
      /** 一部だけ読めなかった種類を読み直している（報告には無い。画面の行は「読み込み中」） */
      reading?: HazardKind[];
      /** 市区町村のハザードマップのページの一覧を読み直している */
      mapsReading?: true;
    };


/** 一部だけ読めなかったのを読み直すとき、前に読めたものをそのまま使う */
const KEEP = "keep" as const;

/** 一部だけ読めなかった（読み直す）か：読めなかった種類か、市区町村のハザードマップのページの一覧 */
const partialOf = (v: HazardState) => v.status === "ok" && (failedHazardKinds(v.report).length > 0 || !!v.mapsUnread);

/** 読めなかった種類のわけ（「国土交通省（ハザードマップ）から応答がありません」など。言えなければ undefined） */
const failCauseOf = (r?: KindReport) => (r?.status === "error" ? failCause(r.error) : undefined);

/** 一緒に読む種類のまとまり（洪水は、洪水の区域で読む浸水継続時間・家屋倒壊等と一緒）。先頭の種類が画面の「読み込み中」の名前 */
function unitsOf(kinds: readonly HazardKind[]): HazardKind[][] {
  const flood = kinds.includes("flood");
  const out: HazardKind[][] = flood ? [["flood", "kaoku", "keizoku"]] : [];
  for (const k of new Set(kinds)) if (k !== "flood" && !(flood && (k === "kaoku" || k === "keizoku"))) out.push([k]);
  return out;
}

/** はじめに読む種類（浸水継続時間・家屋倒壊等は、洪水の区域の中か近いときに洪水と一緒に読む） */
const FIRST: HazardKind[] = ["flood", "naisui", "takashio", "tsunami", "dosha"];

/**
 * 地点の災害リスクと地面の高さ、市区町村のハザードマップのページを読む。種類ごとに並べて読み、8 秒たっても読み終わらない種類が
 * あれば、届いた種類から出し、残りの種類だけを読み込み中にする（応答しない 1 枚のタイルで、災害リスク全体を待たせない。reading）。
 * 一部の種類だけ読めなかったのを読み直すときは、読めなかった種類だけを読み（読めた種類はもう一度ダウンロードしない）、その間も読めた
 * 種類は出したまま、読み直している種類だけを読み込み中にする（lib/app/reload.ts）
 */
export function useHazard(lat: number, lng: number, municipality: Municipality): HazardState {
  const codes = municipality.codes.join(",");
  const base = `${lat},${lng},${codes}`;
  const key = useReadKey("hazard", base);
  const [state, setState] = useState<{ key: string; base: string; value: HazardState }>();
  useEffect(() => {
    let alive = true;
    const list = codes.split(",");
    // 同じ地点で一部の種類だけ読めなかった・読み終わっていないときの前の結果（読むのは、読めなかった種類と読み終わっていない種類だけ）
    const prev = state?.base === base && state.value.status === "ok" && (partialOf(state.value) || !!state.value.reading?.length) ? state.value : undefined;
    const units = unitsOf(prev ? [...failedHazardKinds(prev.report), ...(prev.reading ?? [])] : FIRST);
    const report: HazardReport = prev ? withoutFailed(prev.report) : {};
    const done = new Set<HazardKind[]>();
    // 地面の高さ（undefined はまだ）と、市区町村のハザードマップのページの一覧（null はまだ、undefined は読めなかった）
    let elevation: Elevation | null | undefined = prev ? prev.elevation : undefined;
    let index: HazardMapIndex | typeof KEEP | null | undefined = prev && !prev.mapsUnread ? KEEP : null;
    // 届いた種類から出すか（読み直しのときはすぐ。はじめは 8 秒たっても読み終わらないとき）
    let early = !!prev;
    const shown = (final: boolean): HazardState => ({
      status: "ok",
      report: { ...report },
      elevation: elevation ?? null,
      maps: index === KEEP ? prev!.maps : index ? hazardMapsFor(list, index) : {},
      ...(index === undefined ? { mapsUnread: true as const } : index === null ? { mapsReading: true as const } : {}),
      muniCd: list[0],
      ground: groundMaps(lat, lng),
      ...(final ? {} : { reading: units.filter((u) => !done.has(u)).map((u) => u[0]) }),
    });
    const update = () => {
      if (!alive) return;
      if (done.size < units.length || elevation === undefined || index === null) {
        if (early && (done.size > 0 || prev)) setState({ key, base, value: shown(false) });
        return;
      }
      const read = HAZARD_KINDS.filter((k) => report[k]);
      // どの種類も読めなかったときは「読み込めませんでした」（わけは最初の種類の失敗）
      if (read.length > 0 && read.every((k) => report[k]?.status === "error")) {
        const first = report[read[0]];
        return setState({ key, base, value: { status: "error", ...(first?.status === "error" && first.error ? { error: first.error } : {}) } });
      }
      setState({ key, base, value: shown(true) });
    };
    // タイルごとの読み直しは lib/net.ts がする（応答なし・混雑のとき、少し待って読み直す）
    for (const u of units)
      hazardAt(lat, lng, browserTileFetcher, u)
        .catch((): HazardReport => ({ [u[0]]: { status: "error" } }))
        .then((r) => {
          Object.assign(report, r);
          done.add(u);
          update();
        });
    if (elevation === undefined)
      elevationAt(lat, lng, browserTileFetcher)
        .catch(() => null)
        .then((v) => {
          elevation = v;
          update();
        });
    // 市区町村のハザードマップのページの一覧（大きいので遅れて読む JS の塊）。読めなければ少し待って読み直す。それでも読めなくても
    // 災害リスクは出す（一覧の欄だけ「読み込めませんでした」）
    if (index === null)
      importRetry(() => import("@/lib/roadmap/data/hazard-maps.json"), 3, "ハザードマップのページの一覧")
        .then((m) => m.default as HazardMapIndex)
        .catch(() => undefined)
        .then((v) => {
          index = v;
          update();
        });
    else if (!units.length) queueMicrotask(update);
    const timer = prev
      ? undefined
      : setTimeout(() => {
          early = true;
          update();
        }, SLOW_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // key に lat・lng・codes と読み直しの回数が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // 一部の種類を読み直している間：読めた種類は出したまま、読み直している種類だけ読み込み中（報告から外し、reading に入れる）
  const reading = useMemo((): HazardState | undefined => {
    if (!state || state.key === key || state.base !== base || state.value.status !== "ok" || !(partialOf(state.value) || state.value.reading?.length)) return undefined;
    const v = state.value;
    return { ...v, report: withoutFailed(v.report), reading: [...new Set([...failedHazardKinds(v.report), ...(v.reading ?? [])])], ...(v.mapsUnread ? { mapsUnread: undefined, mapsReading: true as const } : {}) };
  }, [state, key, base]);
  const value = state?.key === key ? state.value : LOADING;
  return useReadState("hazard", key, value === LOADING && reading ? reading : value, partialOf(value));
}

/** 読めなかった種類を外した報告（読み直した種類と合わせる。洪水を外したら、洪水の区域で読む種類も外す） */
function withoutFailed(report: HazardReport): HazardReport {
  const failed = failedHazardKinds(report);
  const drop = new Set<HazardKind>(failed.includes("flood") ? [...failed, "kaoku", "keizoku"] : failed);
  return Object.fromEntries(Object.entries(report).filter(([k]) => !drop.has(k as HazardKind))) as HazardReport;
}

/**
 * 区域にかかるものを1行に並べる（「洪水3〜5m」「土砂 警戒」）。スマホは押すと詳しい一覧を下から出す。
 * PC は onOpen（パネルの中の災害リスクのカードまで動かす）を渡す。onShowMap があれば、一覧から地図に重ねて見られる
 */
export function HazardLine({
  state,
  city,
  onOpen,
  onShowMap,
  compact,
  tile,
}: {
  state: HazardState;
  city: string;
  onOpen?: () => void;
  onShowMap?: (kind: HazardKind) => void;
  /** 狭い所（背の低いスマホで、市の行の右）：見出しは出さず（読み上げだけ）、印に幅を回す */
  compact?: boolean;
  /** スマホの要点のマス（components/fact.tsx） */
  tile?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chips = state.status === "ok" ? hazardChips(state.report, state.reading) : [];
  // 印が 1 行に入らないときだけ、2 行目に折り返して全部見せる（入るときは今までどおり 1 行の高さ）。前は入らない印が隠れ、1024px の
  // iPad では「土砂災害 読み込めず」や約2m先の家屋倒壊等の区域・「内水はデータなし」が、押して開くまでどこにも見えなかった。
  // 印は大事な順（区域の中・読み込み中・読み込めず・近くの区域（近い順）・内水のデータなし）なので、1 行目には大事な印が残る
  const holder = useRef<HTMLSpanElement>(null);
  const [wrap, setWrap] = useState(false);
  const chipKey = chips.map((c) => c.text).join("|");
  useLayoutEffect(() => {
    const el = holder.current;
    if (!el) return;
    const check = () => {
      const tops = [...el.children].map((c) => c.getBoundingClientRect().top);
      setWrap(tops.some((t) => t > tops[0] + 1));
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chipKey]);
  return (
    <>
      {tile ? (
        <Fact
          icon={<HazardIcon className="h-3.5 w-3.5" />}
          label="災害リスク"
          onClick={() => setOpen(true)}
          disabled={state.status !== "ok"}
          value={
            state.status === "loading"
              ? "読み込み中…"
              : state.status === "error"
                ? "読み込めませんでした"
                : chips.map((c) => (
                    <span key={c.text} className={`flex shrink-0 items-center gap-1 whitespace-nowrap ${c.warn ? "text-[#8a4f3a]" : ""}`}>
                      {c.color && <span className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-black/10" style={{ background: c.color }} />}
                      {c.short ?? c.text}
                    </span>
                  ))
          }
        />
      ) : (
      <button
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        disabled={state.status !== "ok"}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line bg-[#fcfaf6] px-2 py-1 text-left text-[12px] leading-[1.5] lg:py-1.5 lg:text-[13px] text-ink lg:hover:border-brand-light/60"
      >
        <HazardIcon className="h-3.5 w-3.5 shrink-0 text-brand-light" />
        <span className={compact ? "sr-only" : "shrink-0 text-muted"}>災害リスク</span>
        {state.status === "loading" && (
          <span className="truncate text-muted">
            <Wait state={state} />
          </span>
        )}
        {state.status === "error" && (
          <span className="truncate text-muted" title={failText("ハザードマップのデータ", state.error)}>
            {rowFailText(state.error)}
          </span>
        )}
        {state.status === "ok" && (
          // 入るときは 1 行（今までどおり）。入らなければ折り返して全部見せる（上の wrap）
          <span ref={holder} className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-1 ${wrap ? "gap-y-1" : "h-[18px] overflow-hidden"}`}>
            {chips.map((c) => (
              <span
                key={c.text}
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1 ${c.warn ? "bg-[#f8ece6] text-[#8a4f3a]" : "bg-[#f3f1ed] text-ink"}`}
              >
                {c.color && <span className="h-2 w-2 shrink-0 rounded-[2px] border border-black/10" style={{ background: c.color }} />}
                {compact ? (c.short ?? c.text) : c.text}
              </span>
            ))}
          </span>
        )}
        {state.status === "ok" && <ChevronRightIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />}
      </button>
      )}
      {/* 読めなかった（一部の種類だけでも）ときは、その場で読み直せる（読み直すのは読めなかった種類だけ。lib/app/reload.ts） */}
      {!tile && (state.status === "error" || (state.status === "ok" && failedHazardKinds(state.report).length > 0)) && <RetryButton source="hazard" what="災害リスク" className="self-center" />}
      {state.status === "ok" && !onOpen && (
        <Sheet title="災害リスク（参考）" open={open} onClose={() => setOpen(false)}>
          <HazardDetail
            state={state}
            city={city}
            onShowMap={
              onShowMap &&
              ((k) => {
                setOpen(false);
                onShowMap(k);
              })
            }
          />
        </Sheet>
      )}
    </>
  );
}

/** PC：地図の左のパネルのカード */
export function HazardCard({ state, city, onShowMap, onMapOpen }: { state: HazardState; city: string; onShowMap?: (kind: HazardKind) => void; /** ハザードマップのリンクを押したとき（開いたことを覚える。lib/app/map-visit.ts） */ onMapOpen?: (link: { url: string; label: string }) => void }) {
  return (
    <section className="shadow-soft rounded-2xl border border-white bg-white p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
        <HazardIcon className="h-4 w-4 text-brand-light" />
        災害リスク（参考）
      </h3>
      {state.status === "loading" && (
        <p className="text-[12px] text-muted">
          <Wait state={state} text="国のハザードマップのデータを読み込んでいます…" />
        </p>
      )}
      {state.status === "error" && <FailNote what="ハザードマップのデータ" source="hazard" error={state.error} />}
      {state.status === "ok" && <HazardDetail state={state} city={city} onShowMap={onShowMap} onMapOpen={onMapOpen} />}
    </section>
  );
}

/** 「江戸川区の洪水・内水・高潮のハザードマップ」 */
const mapTitle = (city: string, kinds: (keyof typeof HAZARD_MAP_LABELS)[]) => `${city}の${kinds.map((k) => HAZARD_MAP_LABELS[k]).join("・")}のハザードマップ`;

export function HazardDetail({ state, city, onShowMap, onMapOpen }: { state: Extract<HazardState, { status: "ok" }>; city: string; onShowMap?: (kind: HazardKind) => void; /** ハザードマップのリンクを押したとき（開いたことを覚える。lib/app/map-visit.ts） */ onMapOpen?: (link: { url: string; label: string }) => void }) {
  const rows = hazardRows(state.report, state.elevation, state.reading);
  const groups = groupHazardMaps(state.maps);
  // 新しい版が出た・ログインが切れたと分かったら、一覧の「読み直す」を「ページを読み込み直す」に（lib/diag.ts の checkBuild）
  const problem = useSiteProblem();
  return (
    <div>
      <dl className="divide-y divide-line/70">
        {rows.map((r) => (
          // シートで画面に入りきらなければ、行の間 → 文字 → 行の高さの順に詰める（components/sheet.tsx の useDense）
          <div key={r.kind} className="flex items-start gap-3 py-2 dense:py-1.5 denser:py-1 densest:py-[3px]">
            <dt className="w-[6.6em] shrink-0 text-[12.5px] leading-[1.6] text-muted denser:text-[12px] densest:leading-[1.4]">{r.name}</dt>
            {/* ボタン（読み直す・地図）も <dd> の中に（<dl> の中は dt・dd だけの決まり。並びと幅は前と同じ。A11Y-11） */}
            <dd className="flex min-w-0 flex-1 items-start gap-3">
              <div className="min-w-0 flex-1">
                <span
                  className={`flex items-start gap-1.5 text-[14.5px] font-semibold leading-[1.5] denser:text-[13.5px] densest:leading-[1.35] ${r.warn ? "text-[#8a4f3a]" : "text-ink"}`}
                >
                  {r.color && <span className="mt-[6px] h-2.5 w-2.5 shrink-0 rounded-sm border border-black/10 densest:mt-[5px]" style={{ background: r.color }} />}
                  {r.warn && !r.color && <AlertIcon className="mt-[3px] h-4 w-4 shrink-0 densest:mt-[2px]" />}
                  <span>{r.value}</span>
                </span>
                {/* 読めなかった種類は、わけ（失敗の種類。lib/app/load-words.ts）を添える */}
                {(r.failed ? failCauseOf(state.report[r.kind as HazardKind]) : r.sub) && (
                  <span className="mt-0.5 block text-[11.5px] leading-[1.55] text-muted dense:mt-0 denser:text-[11px] densest:leading-[1.35]">{r.failed ? failCauseOf(state.report[r.kind as HazardKind]) : r.sub}</span>
                )}
              </div>
              {/* 読めなかった種類は、その場で読み直せる（読み直すのは読めなかった種類だけ） */}
              {r.failed && <RetryButton source="hazard" what={r.name} className="densest:py-0.5" />}
              {onShowMap && r.kind !== "elevation" && !r.failed && (
                <button
                  onClick={() => onShowMap(r.kind as HazardKind)}
                  aria-label={`${r.name}を地図に重ねる`}
                  title="地図に重ねる"
                  className="flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-1 text-[11.5px] text-brand lg:hover:bg-mint densest:py-0.5"
                >
                  <MapIcon className="h-3 w-3" />
                  地図
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {/* 重要事項説明（水害）は市区町村のハザードマップで。国の一覧の登録先へ */}
      <div className="mt-2.5 rounded-xl bg-[#f7f3ec] px-3 py-2 dense:mt-2 dense:py-1.5 densest:mt-1.5 densest:py-1">
        <p className="text-[12.5px] font-semibold text-ink">重要事項説明は{city}のハザードマップで</p>
        {/* 種類ごとのページは「洪水・内水」のように並べる（見出しに市の名前があるので、リンクは種類だけ） */}
        <ul className="hit24-row mt-1 flex flex-wrap gap-x-3 gap-y-0.5 dense:mt-0.5">
          {groups.map((g) => (
            <li key={g.url}>
              <a
                href={g.url}
                target="_blank"
                rel="noreferrer"
                onClick={onMapOpen && (() => onMapOpen({ url: g.url, label: hazardMapName(city, g.kinds) }))}
                aria-label={mapTitle(city, g.kinds)}
                className="hit24 flex items-center gap-1 text-[13px] leading-[1.6] text-brand underline-offset-2 hover:underline"
              >
                <ExternalIcon className="h-3 w-3 shrink-0" />
                {g.kinds.map((k) => HAZARD_MAP_LABELS[k]).join("・")}
              </a>
            </li>
          ))}
          <li>
            <a
              href={wagamachiUrl(state.muniCd)}
              target="_blank"
              rel="noreferrer"
              onClick={onMapOpen && (() => onMapOpen({ url: wagamachiUrl(state.muniCd), label: WAGAMACHI_NAME }))}
              aria-label={`わがまちハザードマップ（国の一覧で${city}を開く）`}
              className="hit24 flex items-center gap-1 text-[13px] leading-[1.6] text-brand underline-offset-2 hover:underline"
            >
              <ExternalIcon className="h-3 w-3 shrink-0" />
              わがまちハザードマップ（国の一覧）
            </a>
          </li>
        </ul>
        {groups.length === 0 &&
          (state.mapsUnread ? (
            // 一覧を読めなかった（登録が無いとは言わない）。新しい版が出た・ログインが切れたと分かったら「ページを読み込み直す」
            <p className="mt-1 text-[10.5px] text-muted">
              市区町村のハザードマップのページの一覧を読み込めませんでした。{problem ? `${siteProblemText(problem)}。` : ""}わがまちハザードマップ（国の一覧）から開いてください。
              {problem ? <ReloadPageButton className="ml-1 align-middle" /> : <RetryButton source="hazard" what="ハザードマップのページの一覧" className="ml-1 align-middle" />}
            </p>
          ) : state.mapsReading ? (
            <p className="mt-1 text-[10.5px] text-muted">市区町村のハザードマップのページの一覧を読み込み中…</p>
          ) : (
            <p className="mt-1 text-[10.5px] text-muted">国の一覧に{city}のページの登録がありません。{city}の防災の窓口で確認してください。</p>
          ))}
        {/* 地盤（大規模盛土造成地・液状化）は読み取らず、国の重ねるハザードマップを物件の場所で開く */}
        <p className="hit24-row mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-line/70 pt-1.5 text-[13px] leading-[1.6] dense:mt-1 dense:pt-1">
          <span className="text-[12px] text-muted" title={GROUND_NOTE}>
            地盤（国の地図）
          </span>
          {state.ground.map((g) => (
            <a key={g.kind} href={g.url} target="_blank" rel="noreferrer" className="hit24 flex items-center gap-1 text-brand underline-offset-2 hover:underline">
              <ExternalIcon className="h-3 w-3 shrink-0" />
              {g.label}
            </a>
          ))}
        </p>
      </div>

      <Notes
        lead="国のデータを地点の色から読んだ参考値です。重要事項説明には使えません。"
        source={
          <>
            <a href="https://disaportal.gsi.go.jp/" target="_blank" rel="noreferrer" className="underline">
              ハザードマップポータルサイト
            </a>
            （国土交通省・国土地理院）
          </>
        }
      >
        <p>
          {HAZARD_TABLE_NOTE}。国の「重ねるハザードマップ」のデータを、物件の地点の色から読み取ったものです。市区町村が作るハザードマップではないため、重要事項説明には使えません。国のデータに無い川・区域や、市区町村独自の想定は含みません。土砂災害警戒区域等のデータは、重要事項説明や土砂災害防止法の手続きの根拠に使えません（都道府県の公表図で確認）。{GROUND_NOTE}。
        </p>
        <p>
          出典：ハザードマップポータルサイト（国土交通省・国土地理院）を加工して作成。洪水・浸水継続時間・家屋倒壊等：国土交通省 各地方整備局等・都道府県／内水：市町村／高潮・津波：都道府県／土砂災害：「国土数値情報（土砂災害警戒区域）」をもとに国土地理院が加工。標高：地理院タイル。
        </p>
      </Notes>
    </div>
  );
}
