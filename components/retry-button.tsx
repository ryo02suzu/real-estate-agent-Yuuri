"use client";

// 読めなかったデータの「読み直す」（その項目だけを、この場で読み直す。lib/app/reload.ts）。形は今ある小さなボタンのもの：
// paper は白いカード・シートの中（ハザードの表の「地図」と同じ形。PC・スマホ）、desk は PC の調査デスクの小さなボタン（app/desk.css の
// .btn.small）、glass はスマホの暗いすりガラスの上（「隣の土地」の「すべて選ぶ」と同じ形）
import { useSyncExternalStore } from "react";
import { failText } from "@/lib/app/load-words";
import { reloadKeepingSearch } from "@/lib/app/pending-search";
import { rereadable, rereadableListed, retry, retryFailed, useFailingCount, useGoneCount } from "@/lib/app/reload";
import { siteProblem, siteProblemText, subscribeSiteProblem, type SiteProblem } from "@/lib/diag";
import type { NetError } from "@/lib/net";
import { useOffline } from "./use-offline";

/** 読み直すデータの種類 → 「〈何〉を読み込めませんでした」の〈何〉 */
export const READ_WHAT: Record<string, string> = {
  zoning: "都市計画のデータ",
  parcels: "地番の地図データ",
  roads: "道路の地図のデータ",
  hazard: "ハザードマップのデータ",
  building: "建物のデータ",
  landPrice: "地価のデータ",
  stations: "最寄り駅",
  schools: "学区のデータ",
  around: "施設のデータ",
  evac: "避難場所のデータ",
  deals: "取引事例",
  liq: "液状化の発生傾向",
  zousei: "大規模盛土造成地",
  rireki: "災害履歴",
};

/** 一括の読み直しの名前（「読めなかった 3 件を読み直す」） */
export const bulkRetryLabel = (n: number) => `読めなかった ${n} 件を読み直す`;

const PAPER = "inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-1 text-[11.5px] text-brand lg:hover:bg-mint";
const GLASS = "press h-[32px] shrink-0 rounded-full px-[11px] font-semibold";
const GLASS_STYLE = { fontSize: 12, color: "#fff", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.16)" } as const;

type Tone = "paper" | "desk" | "glass";

function Button({ tone, label, title, onClick, className = "", children }: { tone: Tone; label?: string; title?: string; onClick: () => void; className?: string; children: string }) {
  return (
    <button
      type="button"
      className={`${tone === "desk" ? "btn small" : tone === "glass" ? GLASS : PAPER} ${className}`}
      style={tone === "glass" ? GLASS_STYLE : undefined}
      aria-label={label}
      title={title}
      // 行そのもの（押すと開く）より先に受ける
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

/**
 * 1つの項目の「読み直す」。what は読み上げの名前（「都市計画を読み直す」）。新しい版が出た・ログインが切れたと分かっていれば、
 * 読み直しでは直らないので「ページを読み込み直す」になる（useReloadNeeded）。error（読めなかったわけ）が「公開データの場所が
 * 変わった」（gone）ときは、何度読んでも同じなので出さない（RES-07。効かないボタンを出さない）
 */
export function RetryButton({ source, what, tone = "paper", className, error }: { source: string | readonly string[]; what?: string; tone?: Tone; className?: string; error?: NetError }) {
  const reload = useReloadNeeded();
  const sources = typeof source === "string" ? [source] : [...source];
  if (reload) return <ReloadPageButton tone={tone} className={className} />;
  if (!rereadable(error)) return null;
  return (
    <Button tone={tone} label={what ? `${what}を読み直す` : undefined} onClick={() => retry(...sources)} className={className}>
      読み直す
    </Button>
  );
}

/**
 * 白いカード・シートの「〈何〉を読み込めませんでした。〈わけ〉。〈確かめる先〉。」と「読み直す」（PC のカード・スマホの白いシート）。
 * error は読めなかったわけ（lib/net.ts の NetError。lib/app/load-words.ts の言い方）、where は公式に確かめる先（「都市計画図で確認できます」）
 */
export function FailNote({ what, source, error, where = WHERE[typeof source === "string" ? source : source[0]], className = "text-[12px] leading-[1.6] text-muted" }: { what: string; source: string | readonly string[]; error?: NetError; where?: string; className?: string }) {
  return (
    <p className={className}>
      {failText(what, error)}
      {where ? `${where}。` : ""}
      <RetryButton source={source} what={what} error={error} className="ml-1 align-middle" />
    </p>
  );
}

/** 読めなかったときに公式に確かめる先（データの種類ごと。無いものは読み直すだけ） */
export const WHERE: Record<string, string> = {
  zoning: "市区町村の都市計画図で確認できます",
  parcels: "法務局の公図で確認できます",
  hazard: "市区町村のハザードマップで確認できます",
  building: "建築計画概要書・登記で確認できます",
  schools: "市区町村の教育委員会で確認できます",
  evac: "市区町村のハザードマップで確認できます",
  liq: "市区町村のハザードマップで確認できます",
  zousei: "市区町村の資料で確認できます",
  rireki: "市区町村の資料で確認できます",
};

/**
 * 読み直しでは直らず、ページを読み込み直せば直るわけ（新しい版が出て古いタブの画面の部品が置き場から消えた・保護されたプレビューの
 * ログインが切れた）。遅れて読む画面の部品を読めなかったときに lib/diag.ts の checkBuild が見つける。見つかるまでは null
 */
export const useSiteProblem = (): SiteProblem | null => useSyncExternalStore(subscribeSiteProblem, siteProblem, () => null);

/**
 * 読み直しでは直らず、ページを読み込み直せば直るときの文（「新しい版が出ています。ページを読み込み直してください」・ログインの切れ）。
 * そのときは「読み直す」「読めなかった N 件を読み直す」を「ページを読み込み直す」にする（前は一括の読み直しが、押すたびに読めない
 * 部品を何度も読みに行くだけだった）。オフラインの間は読み込み直すと何も出なくなるので、つながるまでは今までどおり（null）
 */
export function useReloadNeeded(): string | null {
  const problem = useSiteProblem();
  const offline = useOffline();
  return problem && !offline ? siteProblemText(problem) : null;
}

/** 「ページを読み込み直す」（読み直しでは直らないとき。調べていた住所・地点は URL に入れてから読み込み直す。形は「読み直す」と同じ） */
export function ReloadPageButton({ tone = "paper", className }: { tone?: Tone; className?: string }) {
  return (
    <Button tone={tone} onClick={reloadKeepingSearch} className={className}>
      ページを読み込み直す
    </Button>
  );
}

/**
 * 読めなかったものだけを読み直す（「読めなかった N 件を読み直す」）。新しい版が出た・ログインが切れたと分かっていれば「ページを読み込み直す」。
 * 読めなかったものが、公開データの場所が変わったもの（読み直しても読めない）だけのときは出さない
 */
export function RetryAllButton({ count, tone = "paper", className }: { count: number; tone?: Tone; className?: string }) {
  const reload = useReloadNeeded();
  const rereadableCount = useFailingCount();
  // 数えるのは読み直せるものだけ（場所が変わったものは読み直さないので引く。前は「2 件」と言って 1 件だけ読み直していた）
  const n = rereadableListed(count, useGoneCount());
  if (count <= 0) return null;
  if (reload) return <ReloadPageButton tone={tone} className={className} />;
  if (!rereadableCount || !n) return null;
  return (
    <Button tone={tone} title="読めなかったデータだけを、もう一度読みます" onClick={() => void retryFailed()} className={className}>
      {bulkRetryLabel(n)}
    </Button>
  );
}
