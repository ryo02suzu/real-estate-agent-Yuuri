"use client";

// 読み込み中の行の一言（lib/app/load-words.ts の waitText）。8 秒たっても届かなければ「（通信が遅いようです）」を添え、オフラインで
// 待っている間は「オフラインです。つながると自動で読み直します」（PC・スマホ）
import { waitText } from "@/lib/app/load-words";
import { useOffline } from "./use-offline";

/** state は読み込み中のデータの状態（遅い・オフラインを見る）。text は行の言い方（無ければ「読み込み中…」） */
export function Wait({ state, text }: { state: { status: string }; text?: string }) {
  const offline = useOffline();
  return <>{waitText(state, offline, text)}</>;
}
