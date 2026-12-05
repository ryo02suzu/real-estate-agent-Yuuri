// 画面が動き出す前（最初の HTML のまま。遅い回線で JavaScript を読んでいる間）に、ホームの検索欄で「検索」を押したとき、押したことが
// すぐ分かるように、検索欄の右に「調べています」を出す（app/layout.tsx の <head> で、React の「動き出す前に送られたフォームを覚える」
// 仕組みより先に、submit を聞く）。React はその字を覚えておき、動き出してから調べる（components/app/home.tsx の form の action。MF-04）。
// 前は動き出すまで何も変わらず、0.77Mbit/s では 41 秒、押せたのか分からなかった（2026-11-21 の決まり「押したらすぐ反応」）。
// html に data-early-search を付けるだけ（見た目は app/globals.css の .early-busy・.early-idle。今の「調べています」と同じ形）。
// いつもの「調べています」を描いたら外す（app/page.tsx）。動き出しても調べ始めなかったとき（住所の字が無かった）も外す（home.tsx の EARLY_WAIT_MS）。
// 押してから動き出すまでに PC の幅になったとき（iPad を横に回した）は、PC の画面が外して、欄に残った字で調べる（app/page.tsx）
export const EARLY_ATTR = "data-early-search";

/** 動き出してから、これだけ待っても調べ始めなかったら「調べています」を外す */
export const EARLY_WAIT_MS = 3000;

/**
 * <head> で動く文字列。動き出したあとは React が submit を止める（defaultPrevented）ので何もしない。
 * React の仕組みが覚えるフォーム（action が javascript: の、検索のフォーム）で、欄に字があるときだけ。押したらキーボードを閉じる（動き出したあとと同じ）。
 * PC の幅では出さない（最初の HTML はスマホの検索欄だが、動き出すと PC の画面に替わり、覚えたフォームでは調べないので。字は PC の欄に残る）
 */
export const EARLY_SEARCH_SCRIPT = `(function(){addEventListener("submit",function(e){try{if(e.defaultPrevented||matchMedia("(min-width: 1024px)").matches)return;var f=e.target,q=f&&f.elements&&f.elements.q;if(!f||f.getAttribute("role")!=="search"||!/^javascript:/.test(f.getAttribute("action")||"")||!q||!String(q.value).replace(/^\\s*地番\\s*/,"").trim())return;document.documentElement.setAttribute("${EARLY_ATTR}","");q.blur()}catch(x){}})})();`;

/** 「調べています」を外す（React が調べ始めた・動き出しても調べ始めなかった） */
export function clearEarlySearch(): void {
  if (typeof document !== "undefined") document.documentElement.removeAttribute(EARLY_ATTR);
}
