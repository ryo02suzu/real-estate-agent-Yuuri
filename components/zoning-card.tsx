"use client";

// 物件の地点の都市計画（用途地域・建ぺい率・容積率・防火・高度地区など）。国土交通省の都市計画決定GISデータを
// アプリと同じサイトに置いたタイルから読む（lib/roadmap/zoning.ts）。道路種別の結果を先に出し、こちらは後から読み込む。
// 重説の「その他の法令」の下調べ（盛土規制法の区域・砂防指定地や急傾斜地崩壊危険区域などの区域・自然公園と農業振興地域・
// 埋蔵文化財の遺跡地図。lib/roadmap/morido.ts・hourei.ts・tochi.ts・iseki.ts）と、上下水道の台帳の地図（suido.ts）・
// 水道・下水道・都市ガスの照会先（utilities.ts）も添える。
// スマホのシートは「都市計画」「その他の法令」「上下水道・ガス」のタブに分け（それぞれ1画面に収める）、PC のカードは続けて出す
import { useEffect, useState } from "react";
import { siteProblemText } from "@/lib/diag";
import { importRetry, netErrorOf, type NetError } from "@/lib/net";
import type { Municipality } from "@/lib/roadmap";
import { HOUREI_SHORT, houreiAt, houreiCautionAll, houreiChips, houreiGroups, houreiNotesLine, PREF_NAMES, type Hourei } from "@/lib/roadmap/hourei";
import { pmtilesHoureiSource } from "@/lib/roadmap/hourei-tiles";
import { isekiFor, isekiNote, type Iseki } from "@/lib/roadmap/iseki";
import { MORIDO_DATA, moridoAt, moridoDetail, moridoNote, moridoNotice, moridoValue, type Morido } from "@/lib/roadmap/morido";
import { pmtilesMoridoSource } from "@/lib/roadmap/morido-tiles";
import { suidoFor, type SuidoLink } from "@/lib/roadmap/suido";
import { TOCHI_YEAR, tochiAt, tochiCheck, tochiLine, type Tochi } from "@/lib/roadmap/tochi";
import { contactLinkText, contactName, noContactText, utilitiesFor, type UtilityContact, type UtilityKind, type Utilities } from "@/lib/roadmap/utilities";
import { tochiSourceFor } from "@/lib/roadmap/tochi-tiles";
import { statusFor, zoningAt, zoningChips, zoningRows, type Zoning, type ZoningStatus } from "@/lib/roadmap/zoning";
import { ZONING_DATA } from "@/lib/roadmap/zoning-data";
import { pmtilesZoningSource } from "@/lib/roadmap/zoning-tiles";
import { AlertIcon, ChevronRightIcon, ZoningIcon } from "./icons";
import { Fact } from "./fact";
import { Notes } from "./notes";
import { FailNote, ReloadPageButton, RetryButton, useSiteProblem } from "./retry-button";
import { Wait } from "./wait";
import { failText, itemList, LAW_PARTS, rowFailText } from "@/lib/app/load-words";
import { Sheet } from "./sheet";
import { LOADING } from "@/lib/app/load-state";
import { useReadKey, useReadState } from "@/lib/app/reload";

/**
 * morido：盛土規制法の区域、hourei：砂防指定地・急傾斜地崩壊危険区域などの区域、tochi：自然公園・農業振興地域（読めなければ無し）、
 * iseki：埋蔵文化財の確認先、suido：上下水道の台帳の地図、utilities：水道・下水道・都市ガスの照会先
 */
export type ZoningState =
  | { status: "loading" }
  | { status: "error"; error?: NetError }
  | {
      status: "ok";
      zoning: Zoning;
      st?: ZoningStatus;
      morido?: Morido;
      hourei?: Hourei;
      tochi?: Tochi;
      iseki?: Iseki;
      suido?: SuidoLink[];
      utilities?: Utilities;
      /** 読み込めなかった区域のデータ（無かったことにしない。画面に「読み込めませんでした」と出す） */
      failed?: string[];
      /** 市区町村ごとのデータの有無と時点（data/zoning-status.json）を読み込めなかった（都市計画は出す。注だけ「読み込めませんでした」） */
      stUnread?: true;
    };

/** 読み込めなかった（区域のデータ） */
const FAILED = "failed" as const;
/** 一部だけ読めなかったのを読み直すとき、前に読めたものをそのまま使う */
const KEEP = "keep" as const;
/** 読み込めなかった区域のデータの呼び方（画面の「読み込めず」の行・要注意点・読めなかったデータの一覧。lib/app/load-words.ts） */
const MORIDO_NAME: string = LAW_PARTS.morido;
const HOUREI_NAME: string = LAW_PARTS.hourei;
const TOCHI_NAME: string = LAW_PARTS.tochi;

/**
 * 地点の都市計画を読む（市区町村のデータの有無と時点も）。一部だけ読めなかった（区域のデータ・データの時点）のを読み直すときは、
 * 読めなかったものだけを読み、読めた都市計画のタイルなどは読み直さない（lib/app/reload.ts）
 */
export function useZoning(lat: number, lng: number, municipality: Municipality): ZoningState {
  const codes = municipality.codes.join(",");
  const base = `${lat},${lng},${codes}`;
  const key = useReadKey("zoning", base);
  const [state, setState] = useState<{ key: string; base: string; value: ZoningState }>();
  useEffect(() => {
    let alive = true;
    const code = codes.split(",")[0];
    // 同じ地点で一部だけ読めなかったときの前の結果（読み直すのは読めなかったものだけ）
    const prev = state?.base === base && state.value.status === "ok" && (state.value.failed?.length || state.value.stUnread) ? state.value : undefined;
    const again = (name: string) => !prev || !!prev.failed?.includes(name);
    Promise.all([
      prev ? prev.zoning : zoningAt(lat, lng, pmtilesZoningSource),
      // 市区町村ごとのデータの有無と時点（大きいので遅れて読む JS の塊）。読めなくても都市計画は出す（RES-06：塊が読めないだけで
      // 都市計画全体が「読み込めませんでした」になっていた）。読めなければ少し待って読み直す
      prev && !prev.stUnread
        ? KEEP
        : importRetry(() => import("@/lib/roadmap/data/zoning-status.json"), 3, "都市計画（データの時点）")
            .then((m) => m.default as Record<string, ZoningStatus>)
            .catch(() => FAILED),
      // 盛土規制法・砂防指定地などの区域は読めなくても都市計画は出す（読めなかったことは覚えて、画面に出す）
      again(MORIDO_NAME) ? moridoAt(lat, lng, code, pmtilesMoridoSource).catch(() => FAILED) : KEEP,
      again(HOUREI_NAME) ? houreiAt(lat, lng, code, pmtilesHoureiSource).catch(() => FAILED) : KEEP,
      again(TOCHI_NAME) ? (async () => { const src = tochiSourceFor(code); return src ? tochiAt(lat, lng, code, src) : null; })().catch(() => FAILED) : KEEP,
    ])
      .then(([zoning, statusR, moridoR, houreiR, tochiR]) => {
        if (!alive) return;
        const failed = [moridoR === FAILED && MORIDO_NAME, houreiR === FAILED && HOUREI_NAME, tochiR === FAILED && TOCHI_NAME].filter((x): x is string => !!x);
        const morido = moridoR === KEEP ? prev?.morido : moridoR === FAILED ? undefined : (moridoR ?? undefined);
        const hourei = houreiR === KEEP ? prev?.hourei : houreiR === FAILED ? undefined : (houreiR ?? undefined);
        const tochi = tochiR === KEEP ? prev?.tochi : tochiR === FAILED ? undefined : (tochiR ?? undefined);
        const st = statusR === KEEP ? prev?.st : statusR === FAILED ? undefined : statusFor(codes.split(","), statusR);
        const iseki = isekiFor(municipality, lat, lng);
        const suido = suidoFor(municipality, lat, lng);
        const utilities = utilitiesFor(municipality);
        setState({
          key,
          base,
          value: zoning
            ? {
                status: "ok",
                zoning,
                st,
                morido,
                hourei,
                tochi,
                iseki,
                suido,
                utilities,
                ...(failed.length ? { failed } : {}),
                ...(statusR === FAILED ? { stUnread: true as const } : {}),
              }
            : { status: "error" },
        });
      })
      .catch((e) => alive && setState({ key, base, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に lat・lng・codes と読み直しの回数が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  return useReadState("zoning", key, value, value.status === "ok" && (!!value.failed?.length || !!value.stUnread));
}

/** 注意の色にする印 */
const WARN_CHIP = new RegExp(`計画道路|境目|調整|自然公園|農用地|保安林|${Object.values(HOUREI_SHORT).join("|")}`);

/**
 * 自然公園の特別地域・特別保護地区と、農用地区域・保安林の印（普通地域・農用地区域の外の農業振興地域・保安林でない森林は、
 * 印にせず、その他の法令のタブの印だけにする）
 */
function tochiChips(t?: Tochi): string[] {
  return [t?.park && t.park !== "普通地域" && "自然公園", t?.agri === "農用地区域" && "農用地区域", t?.forest === "保安林" && "保安林"].filter(
    (c): c is string => !!c,
  );
}

/**
 * 用途地域などを1行に並べる。スマホは押すと詳しい一覧を下から出す。
 * PC は onOpen（パネルの中の都市計画のカードまで動かす）を渡す
 */
export function ZoningLine({ state, city, onOpen, tile }: { state: ZoningState; city: string; onOpen?: () => void; tile?: boolean }) {
  const [open, setOpen] = useState(false);
  // 砂防指定地・急傾斜地などの区域に入っていれば、用途地域の次に注意の印を出す
  const chips =
    state.status === "ok"
      ? [
          ...zoningChips(state.zoning, state.st).flatMap((c, i) => (i === 0 ? [c, ...houreiChips(state.hourei), ...tochiChips(state.tochi)] : [c])),
          ...(state.failed?.length ? ["区域の一部読めず"] : []),
        ]
      : [];
  return (
    <>
      {tile ? (
        // スマホの要点のマス：用途地域と建ぺい率・容積率を太字で、ほかは小さな印で
        <Fact
          icon={<ZoningIcon className="h-3.5 w-3.5" />}
          label="都市計画"
          onClick={() => setOpen(true)}
          disabled={state.status !== "ok"}
          value={
            state.status === "loading"
              ? "読み込み中…"
              : state.status === "error"
                ? "読み込めませんでした"
                : chips.map((c, i) => (
                    <span
                      key={c}
                      className={
                        i === 0
                          ? "shrink-0 whitespace-nowrap"
                          : `shrink-0 whitespace-nowrap rounded px-1 text-[11px] font-normal leading-[18px] ${WARN_CHIP.test(c) ? "bg-[#f8ece6] text-[#8a4f3a]" : "bg-[#f3f1ed] text-ink"}`
                      }
                    >
                      {c}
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
        <ZoningIcon className="h-3.5 w-3.5 shrink-0 text-brand-light" />
        <span className={`shrink-0 text-muted ${state.status === "ok" && !onOpen ? "short:hidden" : ""}`}>都市計画</span>
        {state.status === "loading" && (
          <span className="truncate text-muted">
            <Wait state={state} />
          </span>
        )}
        {state.status === "error" && (
          <span className="truncate text-muted" title={failText("都市計画のデータ", state.error)}>
            {rowFailText(state.error)}
          </span>
        )}
        {state.status === "ok" && (
          // 1行に収まる分だけ出す（入らない印は折り返して隠れる。全部は押して開く一覧で見る）
          <span className="flex h-[18px] min-w-0 flex-1 flex-wrap items-center gap-x-1 overflow-hidden">
            {chips.map((c, i) => (
              <span
                key={c}
                className={`shrink-0 whitespace-nowrap rounded px-1 ${i === 0 ? "bg-mint font-semibold text-brand" : WARN_CHIP.test(c) ? "bg-[#f8ece6] text-[#8a4f3a]" : "bg-[#f3f1ed] text-ink"}`}
              >
                {c}
              </span>
            ))}
          </span>
        )}
        {state.status === "ok" && <ChevronRightIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />}
      </button>
      )}
      {/* 読めなかった（一部だけでも）ときは、その場で読み直せる（lib/app/reload.ts） */}
      {!tile && (state.status === "error" || (state.status === "ok" && !!state.failed?.length)) && <RetryButton source="zoning" what="都市計画" className="self-center" />}
      {state.status === "ok" && !onOpen && (
        <Sheet title="法令に基づく制限（参考）" open={open} onClose={() => setOpen(false)}>
          <ZoningDetail state={state} city={city} tabs />
        </Sheet>
      )}
    </>
  );
}

/** PC：地図の左のパネルのカード */
export function ZoningCard({ state, city }: { state: ZoningState; city: string }) {
  return (
    <section className="shadow-soft rounded-2xl border border-white bg-white p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
        <ZoningIcon className="h-4 w-4 text-brand-light" />
        法令に基づく制限（参考）
      </h3>
      {state.status === "loading" && (
        <p className="text-[12px] text-muted">
          <Wait state={state} text="都市計画のデータを読み込んでいます…" />
        </p>
      )}
      {state.status === "error" && <FailNote what="都市計画のデータ" source="zoning" error={state.error} />}
      {state.status === "ok" && <ZoningDetail state={state} city={city} />}
    </section>
  );
}

// 一覧の行の形。シートで画面に入りきらなければ詰める（dense・denser・densest は components/sheet.tsx の useDense）
const ROW = "flex gap-3 py-2 dense:py-1.5 denser:py-1 densest:py-[3px]";
const LABEL = "w-[7.8em] shrink-0 text-[12.5px] leading-[1.65] text-muted denser:text-[12px]";
const VALUE = "text-[14.5px] font-semibold leading-[1.5] denser:text-[13.5px] denser:leading-[1.4] densest:leading-[1.3]";
const SUB = "mt-0.5 block text-[11.5px] leading-[1.55] text-muted dense:mt-0 dense:leading-[1.45] denser:text-[11px] densest:leading-[1.35]";
const TABS = ["都市計画", "その他の法令", "上下水道・ガス"];

/** 都市計画と、その他の法令の下調べ。tabs：スマホのシート（タブで分ける） */
export function ZoningDetail({ state, city, tabs, initial = 0 }: { state: Extract<ZoningState, { status: "ok" }>; city: string; tabs?: boolean; /** 最初に開くタブ（0 都市計画・1 その他の法令・2 上下水道・ガス） */ initial?: number }) {
  const [tab, setTab] = useState(initial);
  const warn = !!state.hourei?.hits.length || tochiChips(state.tochi).length > 0 || !!state.tochi?.forest;
  if (!tabs)
    return (
      <div>
        <ZoningPart state={state} city={city} />
        <h4 className="mb-0.5 mt-3 border-t border-line/70 pt-2.5 text-[13px] font-semibold text-ink">その他の法令（重説の下調べ）</h4>
        <OtherPart state={state} city={city} />
        <h4 className="mb-0.5 mt-3 border-t border-line/70 pt-2.5 text-[13px] font-semibold text-ink">上下水道・ガス</h4>
        <UtilityPart state={state} city={city} />
      </div>
    );
  return (
    <div>
      <div role="tablist" className="mb-2 flex gap-1.5 dense:mb-1.5 densest:mb-1">
        {TABS.map((t, i) => (
          <button
            key={t}
            role="tab"
            aria-selected={i === tab}
            onClick={() => setTab(i)}
            className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12.5px] dense:py-1 densest:py-0.5 ${i === tab ? "border-brand bg-brand text-white" : "border-line text-ink"}`}
          >
            {t}
            {i === 1 && warn && <AlertIcon className={`h-3 w-3 ${i === tab ? "text-white" : "text-[#8a4f3a]"}`} aria-label="区域内" />}
          </button>
        ))}
      </div>
      {tab === 0 && <ZoningPart state={state} city={city} />}
      {tab === 1 && <OtherPart state={state} city={city} />}
      {tab === 2 && <UtilityPart state={state} city={city} />}
    </div>
  );
}

/** 都市計画の一覧と、データの時点・出典 */
function ZoningPart({ state: { zoning, st, stUnread }, city }: { state: Extract<ZoningState, { status: "ok" }>; city: string }) {
  const rows = zoningRows(zoning, st);
  // 新しい版が出た・ログインが切れたと分かったら、読み直しでは直らないので「ページを読み込み直す」（lib/diag.ts の checkBuild）
  const problem = useSiteProblem();
  return (
    <div>
      <dl className="divide-y divide-line/70">
        {rows.map((r) => (
          <div key={r.label + r.value} className={ROW}>
            <dt className={LABEL}>{r.label}</dt>
            <dd className="min-w-0 flex-1">
              <span className={`flex items-start gap-1.5 ${VALUE} ${r.warn ? "text-[#8a4f3a]" : "text-ink"}`}>
                {r.color && <span className="mt-[5px] h-2.5 w-2.5 shrink-0 rounded-sm border border-black/10 denser:mt-[4px]" style={{ background: r.color }} />}
                {r.warn && !r.color && <AlertIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 denser:mt-[2px]" />}
                <span>{r.value}</span>
              </span>
              {r.sub && <span className={SUB}>{r.sub}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <Notes
        lead={
          st
            ? `${st.city}のデータ（${st.asOf ? `${st.asOf}時点` : "時点の記載なし"}）。区域は概ねの位置です。最終確認は${city}の都市計画図で。`
            : stUnread
              ? // 市区町村ごとのデータの有無と時点を読めなかった（「国のデータに載っていない」とは言わない）。その場で読み直せる
                <>
                  {`データの時点を読み込めませんでした（「データなし」の欄は、指定が無いとは限りません）。${problem ? `${siteProblemText(problem)}。` : ""}区域は概ねの位置です。最終確認は${city}の都市計画図で。`}
                  {problem ? <ReloadPageButton className="ml-1 align-middle" /> : <RetryButton source="zoning" what="データの時点" className="ml-1 align-middle" />}
                </>
              : `${city}は国のデータに載っていません。${city}の都市計画の窓口で確かめてください。`
        }
        source={
          <a href="https://www.mlit.go.jp/toshi/tosiko/toshi_tosiko_tk_000087.html" target="_blank" rel="noreferrer" className="underline">
            都市計画決定GISデータ（国土交通省）
          </a>
        }
      >
        {st?.note && <p>{st.note.replace(/。?$/, "。")}</p>}
        <p>地図上の区域は概ねの位置で、実際の範囲や最新の決定と異なることがあります。重要事項説明などの最終確認は、{city}の都市計画の窓口・都市計画図で行ってください。</p>
        <p>出典：都市計画決定GISデータ（国土交通省）を加工して作成（{ZONING_DATA.edition}）</p>
      </Notes>
    </div>
  );
}

/** その他の法令の下調べ：盛土規制法・砂防指定地や急傾斜地などの区域・自然公園と農業振興地域と森林・埋蔵文化財と、その出典・特記事項 */
function OtherPart({ state: { morido, hourei, tochi, iseki, failed }, city }: { state: Extract<ZoningState, { status: "ok" }>; city: string }) {
  const notes = hourei && houreiNotesLine(hourei.pref);
  return (
    <div>
      <dl className="divide-y divide-line/70">
        {failed?.length ? (
          <div className={ROW}>
            <dt className={LABEL}>読み込めず</dt>
            <dd className="min-w-0 flex-1">
              <span className={`block ${VALUE} text-ink`}>{itemList(failed)}</span>
              <span className={SUB}>
                国のデータを読み込めませんでした（区域に入っていないという意味ではありません）。区域を指定した都道府県・市の資料で確かめてください。
                <RetryButton source="zoning" what="区域のデータ" className="ml-1 align-middle" />
              </span>
            </dd>
          </div>
        ) : null}
        {morido && <MoridoRow morido={morido} />}
        {hourei && <HoureiRow hourei={hourei} />}
        {tochi && <TochiRow tochi={tochi} city={city} />}
        {iseki && <IsekiRow iseki={iseki} />}
      </dl>
      <Notes
        lead="国のデータの概略の区域です。重要事項説明は、区域を指定した都道府県・市の資料で確かめてください。"
        source={
          (morido || hourei || tochi) && (
            <a href="https://nlftp.mlit.go.jp/ksj/" target="_blank" rel="noreferrer" className="underline">
              国土数値情報（国土交通省）
            </a>
          )
        }
      >
        <p>国のデータの区域は概略の位置で、法的図書ではありません。重要事項説明には、区域を指定した都道府県・市の資料で確かめてください。</p>
        {(morido || hourei || tochi) && (
          <p>
            {/* 国土数値情報のデータは1つの文にまとめる（「国土数値情報（○○データ、△△データ）」） */}
            出典：国土数値情報（
            {[
              morido && `宅地造成等工事規制区域・特定盛土等規制区域データ（${MORIDO_DATA.asOf}時点）`,
              hourei && "砂防指定地・地すべり防止区域・急傾斜地崩壊危険区域・災害危険区域データ",
              tochi && `自然公園地域・農業地域・森林地域データ（${TOCHI_YEAR}年度）`,
            ]
              .filter(Boolean)
              .join("、")}
            ）（国土交通省）を加工して作成
          </p>
        )}
        {/* 都県が利用条件で求める特記事項（東京都は急傾斜地と地すべりで文が違うので、どちらの文かを添える） */}
        {notes && <p>{notes}</p>}
      </Notes>
    </div>
  );
}

/** 盛土規制法の区域の行（国のデータ・参考）。区域を指定した都県・市と、その地図・資料へのリンク */
function MoridoRow({ morido }: { morido: Morido }) {
  const a = morido.area;
  return (
    <div className={ROW}>
      <dt className={LABEL}>盛土規制法</dt>
      <dd className="min-w-0 flex-1">
        <span className={`block ${VALUE} text-ink`}>
          {moridoValue(morido)}
          {morido.link && (
            <a href={morido.link.url} target="_blank" rel="noreferrer" className="hit24 ml-2 whitespace-nowrap text-[12.5px] text-brand underline">
              {/^https:\/\/www2\.wagmap/.test(morido.link.url) ? "地図で見る" : "区域の資料"}
            </a>
          )}
        </span>
        <span className={SUB}>
          {a ? (a.notice ? moridoNotice(morido) : moridoDetail(morido)) : `区域の指定は${morido.authority}`}
          <br />
          {moridoNote(morido.authority)}
        </span>
      </dd>
    </div>
  );
}

/** 砂防指定地・地すべり防止区域・急傾斜地崩壊危険区域・災害危険区域の行（国のデータ・参考）。入っていれば区域ごとの名前・告示と確かめる先 */
function HoureiRow({ hourei }: { hourei: Hourei }) {
  const groups = houreiGroups(hourei.hits);
  const pref = PREF_NAMES[hourei.pref];
  return (
    <div className={ROW}>
      <dt className={LABEL}>土砂災害等の区域</dt>
      <dd className="min-w-0 flex-1">
        {groups.length > 0 ? (
          <>
            <span className={`flex items-start gap-1.5 ${VALUE} text-[#8a4f3a]`}>
              <AlertIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 denser:mt-[2px]" />
              <span>{groups.map((g) => g.kind).join("・")}（国のデータ）</span>
            </span>
            <span className={SUB}>
              {groups.map((g) => (
                <Clamp key={g.kind}>
                  {HOUREI_SHORT[g.kind]}：{g.text}
                </Clamp>
              ))}
              {houreiCautionAll(hourei)}
            </span>
          </>
        ) : (
          <>
            <span className={`block ${VALUE} text-ink`}>区域外（国のデータ）</span>
            <span className={SUB}>
              砂防指定地・地すべり防止区域・急傾斜地崩壊危険区域・災害危険区域
              {hourei.missing.length > 0 && `（${pref}の${hourei.missing.join("・")}は国のデータに無い）`}
            </span>
          </>
        )}
      </dd>
    </div>
  );
}

/** 区域の名前と告示の一覧。シートでいちばん詰めるときは2行までにして、押すと全部を出す（共有の文面・下書きには全部入る） */
function Clamp({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span onClick={() => setOpen((o) => !o)} className={`block ${open ? "" : "densest:line-clamp-2"}`}>
      {children}
    </span>
  );
}

/** 自然公園（自然公園法）・農業振興地域（農振法）・森林（森林法）の行（国のデータ・参考）。2015年度の土地利用基本計画図の概略の区域 */
function TochiRow({ tochi, city }: { tochi: Tochi; city: string }) {
  const check = tochiCheck(tochi, city);
  return (
    <div className={ROW}>
      <dt className={LABEL}>自然公園・農振・森林</dt>
      <dd className="min-w-0 flex-1">
        {check ? (
          <>
            <span className={`flex items-start gap-1.5 ${VALUE} text-[#8a4f3a]`}>
              <AlertIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 denser:mt-[2px]" />
              <span>{tochiLine(tochi)}（国のデータ）</span>
            </span>
            <span className={SUB}>
              {tochi.year}年度・縮尺約1/5万の概略。{check}
            </span>
          </>
        ) : (
          <>
            <span className={`block ${VALUE} text-ink`}>区域外（国のデータ）</span>
            <span className={SUB}>自然公園・農業振興地域・森林地域（{tochi.year}年度の国のデータ）</span>
          </>
        )}
      </dd>
    </div>
  );
}

/** 埋蔵文化財の行。包蔵地（遺跡）に入るかは教育委員会で確かめるもので、ここでは都県・市の遺跡地図（無ければ国の参考の地図）と窓口を出す */
function IsekiRow({ iseki }: { iseki: Iseki }) {
  const m = iseki.map;
  return (
    <div className={ROW}>
      <dt className={LABEL}>埋蔵文化財</dt>
      <dd className="min-w-0 flex-1">
        <span className={`block ${VALUE} text-ink`}>
          {m && !m.ref ? "遺跡地図で確認" : `${iseki.city}の教育委員会で確認`}
          {m && (
            <a href={m.url} target="_blank" rel="noreferrer" title={m.name} className="hit24 ml-2 whitespace-nowrap text-[12.5px] text-brand underline">
              {m.ref ? "参考の地図" : m.at ? "地図で見る" : "開く"}
            </a>
          )}
        </span>
        {(m || iseki.note) && <span className={SUB}>{isekiNote(iseki)}</span>}
      </dd>
    </div>
  );
}

/** 上下水道・ガス。照会先（水道・下水道）が分かる市区町村は照会先を出し、分からなければ市区町村の担当を出す。ガスはまだ照会先を
 * 調べていないので、確かめることだけを出す（タブの名前にガスがあるのに何も無いと、探してしまうため） */
function UtilityPart({ state, city }: { state: Extract<ZoningState, { status: "ok" }>; city: string }) {
  const u = state.utilities;
  const links = state.suido ?? [];
  return (
    <>
      {u && <p className="mb-0.5 text-[12px] leading-[1.6] text-muted densest:leading-[1.45]">前面道路の本管・口径・引込みの有無は、次の照会先で確認</p>}
      <dl>
        {(!u || links.length > 0) && <SuidoRow links={links} city={city} short={!!u} />}
        <UtilityRows u={u} />
        {!u?.gas && (
          <div className={ROW}>
            <dt className={LABEL}>ガス</dt>
            <dd className="min-w-0 flex-1">
              <span className={`block ${VALUE} text-ink`}>ガス会社で確認</span>
              <span className={SUB}>都市ガスかプロパンガスか、前面道路のガス管の有無</span>
            </dd>
          </div>
        )}
      </dl>
    </>
  );
}

/** 上下水道の行。台帳の地図を公開している市町村は、その地図を物件の場所で開く。short：照会先の行が続くので、地図だけを出す */
function SuidoRow({ links, city, short }: { links: SuidoLink[]; city: string; short?: boolean }) {
  return (
    <div className={ROW}>
      <dt className={LABEL}>{short ? "台帳の地図" : "上下水道"}</dt>
      <dd className="min-w-0 flex-1">
        <span className={`block ${VALUE} text-ink`}>
          {short ? "物件の場所で開く" : links.length ? "台帳の地図で確認" : `${city}の上下水道の担当で確認`}
          {links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer" title={l.name} className="hit24 ml-2 whitespace-nowrap text-[12.5px] text-brand underline">
              {l.kind === "下水道" ? "下水道" : "水道"}
            </a>
          ))}
        </span>
        {!short && <span className={SUB}>前面道路の本管・口径・引込みの有無は、水道事業者・下水道の担当で確認</span>}
      </dd>
    </div>
  );
}

/** 水道・下水道・都市ガスの照会先（事業者と、配管図・台帳・ガス管の埋設状況の確かめ方のページ）。調べていない市区町村は出さない */
function UtilityRows({ u }: { u?: Utilities }) {
  if (!u) return null;
  const rows: [string, UtilityKind, UtilityContact[] | undefined][] = [
    ["水道", "上水道", u.water],
    ["下水道", "下水道", u.sewer],
    ["都市ガス", "ガス", u.gas],
  ];
  return rows.map(
    ([label, kind, list]) =>
      list && (
        <div key={label} className={ROW}>
          <dt className={LABEL}>{label}</dt>
          <dd className="min-w-0 flex-1">
            {list.length === 0 && <span className={`block ${VALUE} text-ink`}>{noContactText(kind)}</span>}
            {list.map((c) => (
              <span key={c.name} className="block">
                <span className={`${VALUE} text-ink`}>{contactName(c)}</span>
                <a href={c.url} target="_blank" rel="noreferrer" className="hit24 ml-2 whitespace-nowrap text-[12.5px] text-brand underline">
                  {contactLinkText(c)}
                </a>
                {c.how && <span className={SUB}>{c.how}</span>}
              </span>
            ))}
          </dd>
        </div>
      ),
  );
}
