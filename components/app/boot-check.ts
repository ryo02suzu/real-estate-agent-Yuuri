// 画面が動き出せないときに、何も言わずに紺や読み込み中のまま止まらないようにする（app/layout.tsx の <head> で、ほかのスクリプトより先に実行）。
// 前は、古い Safari（iOS・iPadOS 16.3 以前。画面の部品の書き方を読めない）や、部品を読み込めなかったとき（回線が切れた・新しい版で古い部品が
// 消えた）に、紺の幕や押せない検索欄のまま、理由が何も出なかった。
//   A … このブラウザでは動かない（BOOT_PROBE を読めなかった）：DOMContentLoaded で案内を出す
//   B … 画面の部品（/_next/ のスクリプト）を読めなかった：ページを読み終えて 8 秒たっても動き出していなければ、読み込み直すボタンを出す
//   C … 40 秒たってもページを読み終えない：下に「読み込み中…（通信が遅いようです）」の一行だけ（動き出したら消す）
// 動き出したら markBooted() が html に data-booted を付ける（app/page.tsx・app/error.tsx・app/global-error.tsx・components/check/national-check.tsx）。
// 失敗の画面（error.tsx）が出たときも React は動いているので、案内は出さない。
// 調べ方は「書き方を読めるか」だけ（new Function・eval はこのサイトの CSP で止められ、全員に案内が出てしまうので使わない）。
// 文字は textContent で入れる（HTML として読まない）。住所・地点はどこにも送らない

/** 動き出したしるし（html の属性） */
export const BOOTED_ATTR = "data-booted";

/**
 * 読めるかを確かめる一行（わざと新しい書き方）。Next.js 16 が動くブラウザ（Safari 16.4 以降・Chrome/Edge/Firefox 111 以降）は読める。
 * class の static ブロックか、後ろ読みの正規表現を読めないブラウザでは、この一行がまるごと文法の誤りになり、__michiluOk が付かない
 */
export const BOOT_PROBE = "window.__michiluOk=(class{static{}},/(?<=a)b/,1)";

/** 案内の文（ES5 の文字列に埋め込む。テストでも使う） */
export const BOOT_TEXT = {
  oldTitle: "このブラウザでは MICHILU を使えません",
  oldBody: "iPhone・iPad は iOS・iPadOS 16.4 以降に更新した Safari で、PC は新しい版の Chrome・Edge・Safari・Firefox で開いてください。",
  oldHint: "道路の種別などは、市区町村の窓口・公式の道路の図でも確かめられます。",
  failTitle: "画面の部品を読み込めませんでした",
  failBody: "通信が途切れたか、MICHILU が新しい版になったため、画面の部品を読み込めませんでした。ページを読み込み直してください。",
  offline: "オフラインです。つながってから押してください。",
  reload: "ページを読み込み直す",
  slow: "読み込み中…（通信が遅いようです）",
  noscript: "MICHILU は JavaScript を使います。ブラウザの設定で JavaScript を有効にしてください。",
} as const;

/** ページを読み終えてから、動き出すのをこれだけ待つ（遅い端末で、動き出す途中に案内を出さないため） */
export const BOOT_AFTER_LOAD_MS = 8000;
/** ページを読み終えないまま、これだけたったら「通信が遅いようです」 */
export const BOOT_SLOW_MS = 40000;

const s = (v: string) => JSON.stringify(v);

/**
 * <head> で動く見張りの文字列（ES5 だけで書く。古いブラウザでも読めるように）。
 * 案内は html の一番上に重ねる（z-index 最大）。出すときは data-launch を外し、スマホの起動の演出・オープニングが画面を押さえたままにしない
 */
export const BOOT_CHECK_SCRIPT = `(function(){var d=document,h=d.documentElement,w=window,bad=0,shown=0,loaded=0,slow=null;
function booted(){return h.hasAttribute(${s(BOOTED_ATTR)})}
function box(id,css){var e=d.createElement("div");e.id=id;e.style.cssText=css;return e}
function p(t,css){var e=d.createElement("p");e.textContent=t;e.style.cssText="margin:8px 0 0;font-size:13px;line-height:1.7;"+css;return e}
function show(title,lines,button){if(shown||!d.body)return;shown=1;h.removeAttribute("data-launch");
var o=box("michilu-boot","position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:#fbfaf8;color:#242e37;font-family:system-ui,-apple-system,sans-serif");
o.setAttribute("role","alert");
var c=box("","width:100%;max-width:420px;box-sizing:border-box;padding:20px;border-radius:16px;border:1px solid #ebe4d8;background:#fff");
var t=d.createElement("h1");t.textContent=title;t.style.cssText="margin:0;font-size:16px;font-weight:600";c.appendChild(t);
for(var i=0;i<lines.length;i++)c.appendChild(p(lines[i][0],lines[i][1]));
if(button){var b=d.createElement("button");b.type="button";b.textContent=button;b.style.cssText="margin-top:16px;width:100%;padding:10px 0;border:0;border-radius:16px;background:linear-gradient(to right,#c49a5c,#8a6632);color:#fff;font-size:14px;font-weight:700";b.onclick=function(){location.reload()};c.appendChild(b)}
o.appendChild(c);d.body.appendChild(o)}
if(w.__michiluOk!==1){d.addEventListener("DOMContentLoaded",function(){show(${s(BOOT_TEXT.oldTitle)},[[${s(BOOT_TEXT.oldBody)},"color:#6c6f74"],[${s(BOOT_TEXT.oldHint)},"color:#6c6f74"]])});return}
function fromNext(u){return typeof u==="string"&&u.indexOf("/_next/")>=0}
w.addEventListener("error",function(e){var t=e&&e.target;if((t&&t!==w&&(fromNext(t.src)||fromNext(t.href)))||(e&&fromNext(e.filename)))bad=1},true);
function check(){if(booted()||!bad)return;var l=[[${s(BOOT_TEXT.failBody)},"color:#6c6f74"]];if(navigator.onLine===false)l.push([${s(BOOT_TEXT.offline)},"color:#8a4f3a"]);show(${s(BOOT_TEXT.failTitle)},l,${s(BOOT_TEXT.reload)})}
w.addEventListener("load",function(){loaded=1;if(slow&&slow.parentNode)slow.parentNode.removeChild(slow);setTimeout(check,${BOOT_AFTER_LOAD_MS})});
setTimeout(function(){if(loaded||booted()||shown||!d.body)return;slow=box("michilu-boot-slow","position:fixed;left:0;right:0;bottom:0;z-index:2147483647;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));text-align:center;font-size:13px;color:#8a7a62;background:rgba(251,250,248,.94);font-family:system-ui,-apple-system,sans-serif");slow.setAttribute("role","status");slow.textContent=${s(BOOT_TEXT.slow)};d.body.appendChild(slow)},${BOOT_SLOW_MS})})();`;

/** 動き出したしるしを付け、出ていた案内（遅れて動き出したとき）を消す。React が描いたあとに呼ぶ */
export function markBooted(): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute(BOOTED_ATTR, "");
  for (const id of ["michilu-boot", "michilu-boot-slow"]) document.getElementById(id)?.remove();
}
