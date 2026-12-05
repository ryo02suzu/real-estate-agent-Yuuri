// 検索で最初に読みに行く所へ、先につないでおく（PERF-06）。
// 住所の検索（国土地理院）→ 市区町村の判定（国土地理院）→ 地図・データ（国土地理院の地図、ハザードマップの地図、
// データの置き場所 R2）の順に読むが、どれも初めてつなぐときに往復の待ちがかかり、電波の弱い所では 1 か所 1 秒近く遅れていた。
// つなぐだけで、住所・座標などは何も送らない（どれも検索で必ず読む所で、新しい送り先はない）。
import { ZONING_DATA } from "@/lib/roadmap/zoning-data";

/** データの置き場所（都市計画のタイルと同じ所。サイト内のパスなら、開いているサイトなので要らない） */
function dataOrigin(): string[] {
  try {
    return /^https?:/.test(ZONING_DATA.url) ? [new URL(ZONING_DATA.url).origin] : [];
  } catch {
    return [];
  }
}

/** 検索で最初の数秒に読みに行く所（lib/roadmap/geocode.ts・hazard.ts・地図のタイル・データの置き場所） */
export const SEARCH_ORIGINS: string[] = [
  "https://msearch.gsi.go.jp",
  "https://mreversegeocoder.gsi.go.jp",
  "https://cyberjapandata.gsi.go.jp",
  "https://disaportaldata.gsi.go.jp",
  ...dataOrigin(),
];

/** 先につないだ時刻（ブラウザはつないだまま使わない線を 10 秒ほどで閉じるので、それより間を空けてからつなぎ直す） */
let warmedAt = -Infinity;
const AGAIN_MS = 8000;

/**
 * 検索欄に触れた・打ったときに呼ぶ：検索で読みに行く所へつないでおく（打っている間につながり、「検索」を押したら
 * すぐ読める）。読み込み直後の <head> の preconnect（components/app/resource-hints.tsx）は、打ち始めるまでに閉じていることがある
 */
export function warmSearchHosts(now = Date.now()): boolean {
  if (typeof document === "undefined" || now - warmedAt < AGAIN_MS) return false;
  warmedAt = now;
  for (const href of SEARCH_ORIGINS) {
    document.head.querySelector(`link[data-warm="${href}"]`)?.remove();
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    // 読みに行くのは fetch（CORS・Cookie なし）なので、同じ種類のつなぎ方にする（違うと、つないだ線が使われない）
    link.crossOrigin = "anonymous";
    link.dataset.warm = href;
    document.head.appendChild(link);
  }
  return true;
}
