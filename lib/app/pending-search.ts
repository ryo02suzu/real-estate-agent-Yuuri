// 調べている途中の住所・地番・地点（メモリの中だけ。端末にも外にも残さない）。物件の URL（#q=…）は調べ終わってから入るので、
// 調べている途中に画面が描けなくなったとき（app/error.tsx・app/global-error.tsx）は、「ページを読み込み直す」でこれを URL に入れてから
// 読み込み直す（読み込み直すと、URL の住所・地点でもう一度調べる。app/page.tsx）
import { buildHash, pageUrl, type UrlState } from "./url";

let pending: UrlState | null = null;

/** 調べ始めたとき・終わったとき（null）に入れる（app/page.tsx の run） */
export function setPendingSearch(s: UrlState | null): void {
  pending = s;
}

/** ページを読み込み直す。調べている途中の住所・地点があれば URL に入れてから（無ければ、いまの URL の物件のまま） */
export function reloadKeepingSearch(): void {
  try {
    if (pending?.q || pending?.ll) window.history.replaceState(window.history.state, "", pageUrl(window.location, buildHash(pending, window.location.hash)));
  } catch {
    // URL を書き換えられなくても、読み込み直す
  }
  window.location.reload();
}
