"use client";

// 検索で最初に読みに行く所へ、ページを開いたときから先につないでおく（<head> の preconnect と dns-prefetch。PERF-06）。
// 打ち始めるのが遅く、つないだ線が閉じていたら、検索欄に触れたときにつなぎ直す（lib/app/warm-hosts.ts の warmSearchHosts）
import { preconnect, prefetchDNS } from "react-dom";
import { SEARCH_ORIGINS } from "@/lib/app/warm-hosts";

export function ResourceHints() {
  for (const origin of SEARCH_ORIGINS) {
    // 読みに行くのは fetch（CORS・Cookie なし）なので、同じ種類のつなぎ方にする
    preconnect(origin, { crossOrigin: "anonymous" });
    prefetchDNS(origin);
  }
  return null;
}
