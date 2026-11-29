"use client";

// 「通信の診断」のシート（PC・スマホ。中身は lib/diag.ts）。読み込めなかったときに、どこで止まったか（データごとの最後の結果・接続テスト・
// できごとの記録）を見せ、そのまま文にしてコピーできる（持ち主がサポートに貼って送れる）。PC は設定と、カルテの「読めなかった：…」の行から、
// スマホは ≡ のメニューの「このアプリ」と、調査の状況の「読めなかった N 件を読み直す」の横から開く（openDiag）。枠は今あるシート
// （components/sheet.tsx）、中の字と枠は要注意点のシート（components/triage-sheet.tsx）と同じ。出すのはデータの名前と置き場・結果だけで、
// 調べた住所・座標・タイルの番号は出さない（残してもいない）。開いたかどうかはメモリの中だけ
import { useEffect, useState, useSyncExternalStore } from "react";
import { announce } from "@/lib/app/announce";
import { clock, diagEntries, diagEnv, diagRows, diagText, diagVersion, entryLine, msText, rowDetail, runProbes, siteProblemText, subscribeDiag, type ProbeResult } from "@/lib/diag";
import { CopyIcon } from "./icons";
import { ReloadPageButton, useSiteProblem } from "./retry-button";
import { Sheet } from "./sheet";
import { useCopy } from "./use-copy";

let open = false;
const listeners = new Set<() => void>();
function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}
function setOpen(v: boolean): void {
  if (open === v) return;
  open = v;
  for (const l of listeners) l();
}

/** 通信の診断を開く（どこからでも。PC の設定・スマホのメニュー・読めなかったときの小さな字のボタン） */
export const openDiag = (): void => setOpen(true);
const closeDiag = () => setOpen(false);
/** 通信の診断が開いているか（スマホの ≡ のメニューは、開いている間 Esc をシートに任せる） */
export const useDiagOpen = (): boolean => useSyncExternalStore(subscribe, () => open, () => false);

/** 最後の接続テストの結果（閉じて開き直しても残す。このタブのメモリの中だけ） */
let lastProbes: { at: number; list: ProbeResult[] } | null = null;

/** 通信の診断のシート（PC・スマホに 1 つずつ置く。document.body に出す入れ物の中に） */
export function DiagSheet() {
  const shown = useDiagOpen();
  return (
    <Sheet title="通信の診断" open={shown} onClose={closeDiag}>
      <DiagBody />
    </Sheet>
  );
}

const FAIL = "text-[#8a4f3a]";

function DiagBody() {
  // 読み込みの記録が増えたら描き直す（lib/diag.ts が 0.3 秒ずつまとめて知らせる）
  useSyncExternalStore(subscribeDiag, diagVersion, () => 0);
  const problem = useSiteProblem();
  const [probes, setProbes] = useState(lastProbes);
  const [busy, setBusy] = useState(false);
  const copy = useCopy();
  const env = diagEnv();
  const rows = diagRows();
  const entries = diagEntries();
  const test = async () => {
    setBusy(true);
    try {
      lastProbes = { at: Date.now(), list: await runProbes() };
      setProbes(lastProbes);
      // 画面読み上げに、終わったことと、つながらない所の数（lib/app/announce.ts）
      const bad = lastProbes.list.filter((p) => p.bad).length;
      announce(`接続テストが終わりました。${bad ? `つながらない所が ${bad} か所あります` : "どこもつながります"}`);
    } finally {
      setBusy(false);
    }
  };
  // コピーしたことも言う（ボタンの字が「コピーしました」に変わるだけでは、読み上げに伝わらない）
  useEffect(() => {
    if (copy.done) announce("診断の内容をコピーしました");
  }, [copy.done]);
  return (
    <div className="text-ink">
      <p className="text-[11px] leading-[1.6] text-muted">読み込めなかったときに、どこで止まったかを見る画面です。出すのはデータの名前と通信の結果だけで、調べた住所・場所は出しません。どこにも送らず、このタブを閉じると消えます。</p>
      {problem && (
        <p className={`mt-2.5 rounded-xl border border-line px-3 py-2 text-[12.5px] font-semibold leading-[1.6] ${FAIL}`}>
          {siteProblemText(problem)}。
          <ReloadPageButton className="ml-1 align-middle font-normal" />
        </p>
      )}

      <section className="mt-2.5 rounded-xl border border-line px-3 py-2">
        <h3 className="text-[12.5px] font-bold">この端末</h3>
        <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[12px] leading-[1.55]">
          <dt className="text-muted">つながり</dt>
          <dd className={env.online ? "" : FAIL}>{env.online ? "つながっています" : "オフライン"}</dd>
          <dt className="text-muted">回線</dt>
          <dd>{env.connection ?? "ブラウザが教えません"}</dd>
          <dt className="text-muted">ブラウザ</dt>
          <dd>
            {env.browser}・{env.standalone ? "ホーム画面のアプリ" : "ブラウザで開いている"}
          </dd>
          <dt className="text-muted">画面・版</dt>
          <dd>
            {env.layout}・{env.build}
          </dd>
          <dt className="text-muted">アドレス</dt>
          <dd className="[overflow-wrap:anywhere]">{env.site}</dd>
        </dl>
      </section>

      <section className="mt-2.5 rounded-xl border border-line px-3 py-2">
        <h3 className="flex items-baseline justify-between gap-2 text-[12.5px] font-bold">
          データごとの読み込み
          <span className="text-[11px] font-normal text-muted">最後の結果</span>
        </h3>
        {rows.length ? (
          <ul className="mt-1 divide-y divide-line/70">
            {rows.map((r) => (
              <li key={r.what} className="py-1.5">
                <p className="flex items-baseline justify-between gap-2 text-[12px] leading-[1.5]">
                  <span className="min-w-0 font-semibold">{r.what}</span>
                  <span className={`shrink-0 text-right ${r.state === "failed" ? `font-semibold ${FAIL}` : "text-muted"}`}>{r.state === "failed" ? `読み込めず：${r.text}` : r.text}</span>
                </p>
                {rowDetail(r) && <p className="text-[11px] leading-[1.5] text-muted">{rowDetail(r)}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[11.5px] leading-[1.6] text-muted">まだ何も読んでいません。物件を調べると、ここに出ます。</p>
        )}
      </section>

      <section className="mt-2.5 rounded-xl border border-line px-3 py-2">
        <h3 className="flex items-baseline justify-between gap-2 text-[12.5px] font-bold">
          接続テスト
          {probes && <span className="text-[11px] font-normal text-muted">{clock(probes.at)}</span>}
        </h3>
        {probes ? (
          <ul className="mt-1 divide-y divide-line/70">
            {probes.list.map((p) => (
              <li key={p.name} className="py-1.5 text-[12px] leading-[1.5]">
                <span className="font-semibold">{p.name}</span>
                <span className={p.bad ? `font-semibold ${FAIL}` : "text-muted"}>
                  ：{p.text}
                  {p.ms !== undefined ? `（${msText(p.ms)}）` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[11.5px] leading-[1.6] text-muted">押すと、データの置き場ごとに 1 回だけ小さく読んで、つながるかを確かめます（物件の住所・場所は使いません）。</p>
        )}
        <button type="button" onClick={() => void test()} disabled={busy} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-line py-2.5 text-[13px] font-bold text-brand disabled:opacity-60">
          {busy ? "接続テスト中…" : "接続テスト"}
        </button>
      </section>

      {entries.length > 0 && (
        <details className="mt-2.5 rounded-xl border border-line px-3 py-2">
          <summary className="cursor-pointer text-[12.5px] font-bold">記録（新しい順・{entries.length} 件）</summary>
          <ol className="mt-1 space-y-0.5 text-[11px] leading-[1.55] text-muted">
            {entries
              .map((e, i) => <li key={i}>{entryLine(e)}</li>)
              .reverse()}
          </ol>
        </details>
      )}

      <button
        type="button"
        onClick={() => void copy.copy(diagText(env, rows, probes))}
        className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light to-brand py-2.5 text-[14px] font-bold text-white shadow-soft"
      >
        <CopyIcon className="h-4 w-4" />
        {copy.done ? "コピーしました" : "コピー"}
      </button>
      <p className="mt-1.5 text-[11px] leading-[1.6] text-muted">コピーした文は、メール・チャットに貼って送れます。調べた住所・場所は入りません。</p>
    </div>
  );
}

/**
 * 読めなかったときの「通信の診断」（「読めなかった N 件を読み直す」の横の小さな字のボタン）。desk は PC のカルテ（字の色はカルテの金色の
 * 字。.desk の button は色を受け継ぐので、色はここで付ける）、glass はスマホの暗いすりガラスの上、paper は白いカード・シート
 */
export function DiagLink({ tone = "paper", className = "" }: { tone?: "paper" | "desk" | "glass"; className?: string }) {
  const style = tone === "desk" ? { color: "var(--gold-3)" } : tone === "glass" ? { fontSize: 12, color: "rgba(255,255,255,0.72)" } : undefined;
  return (
    <button
      type="button"
      // 行そのもの（押すと開く）より先に受ける
      onClick={(e) => {
        e.stopPropagation();
        openDiag();
      }}
      className={`shrink-0 underline underline-offset-2 ${tone === "paper" ? "text-[11.5px] text-brand" : ""} ${className}`}
      style={style}
    >
      通信の診断
    </button>
  );
}
