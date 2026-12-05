// 通信の診断（docs/features.md の 200 の C）。持ち主の iPad で 4 つの項目が「読み込めませんでした」になったとき、手がかりは画面の
// 一言だけで、わけ（保護されたプレビューのログインが切れて、同じサイトのファイルと遅れて読む JS の塊を読めなかった）は、外の道具
// （Vercel の API・curl）でしか確かめられなかった。ここでは読み込みの結果を、このタブのメモリの中に新しい順に 300 件まで残し、
// 「通信の診断」のシート（components/diag-sheet.tsx）で見せ、そのまま文にしてコピーできるようにする。
// - 残すのは、データの名前（都市計画・地番・ハザード（洪水）など。URL からその場で決める）・置き場（このサイト・提供元）・結果（読めた・
//   失敗の種類と HTTP の状態）・かかった時間・何回目か・時刻だけ。URL（住所・座標・タイルの番号・検索の文字が入る）は残さない
// - ほかに、つながった・オフラインになった・タブを離れた・戻った、と、安全のための決まり（Content-Security-Policy）で止めた通信の
//   相手（ホスト名だけ）
// - どこにも送らない。端末にも残さない（タブを閉じると消える）
// - 「接続テスト」（runProbes）：置き場ごとに 1 回だけ小さく読んで、つながるかを確かめる。このサイトは転送を追わずに読み、保護された
//   プレビューのログインの切れを見分ける。データ置き場は 1 バイトだけの一部分の読み出し。国土地理院とハザードマップはタイル 1 枚の見出しだけ
// - 古いタブ（checkBuild）：遅れて読む JS の塊を読めなかったとき、その塊とこのサイトのページを 1 回ずつ読み直し、塊が 404 でサイトが
//   答えるなら「新しい版が出ています」とする
// lib/net.ts から読むので、ここからは lib/net.ts を（型のほかは）読まない（読み込みが輪にならないように）
import type { NetErrorKind } from "./net";
import { BUILDING_DATA } from "./roadmap/building-data";
import { PARCEL_DATA } from "./roadmap/parcel-data";
import { zoningUrl } from "./roadmap/zoning-data";

/** 1 回の読み込みの結果。ok：読めた、none：無い所（404 などを「この場所には無い」として読んだ）、part：画面の部品（JS の塊）を読めない、other：わけの分からない失敗 */
export type DiagOutcome = "ok" | "none" | NetErrorKind | "part" | "other";
/** できごと。blocked は安全のための決まりで止めた通信 */
export type DiagEvent = "online" | "offline" | "hidden" | "visible" | "blocked";

type ReadEntry = { kind: "read"; at: number; what: string; host: string; outcome: DiagOutcome; status?: number; ms?: number; attempt: number; n: number };
type EventEntry = { kind: "event"; at: number; event: DiagEvent; detail?: string; n: number };
export type DiagEntry = ReadEntry | EventEntry;

/** 残す数（古いものから消える） */
export const DIAG_MAX = 300;
/** 同じサイト（このアプリを配っているサイト）の置き場の名前 */
export const SITE = "このサイト";
/** 道路種別のデータ（市区町村か県の地図）の提供元（lib/net.ts の SOURCE.city と同じ字。lib/diag.test.ts が食い違いを見つける） */
const CITY = "自治体のデータ";

const entries: DiagEntry[] = [];
/** いま読んでいるもの（データの名前 → 置き場と数） */
const reading = new Map<string, { host: string; n: number }>();
let version = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** 変わったら、シートを描き直す（地図のタイルを続けて読む間に何度も描き直さないよう、0.3 秒まとめる） */
function changed(): void {
  version++;
  if (timer !== undefined || !listeners.size) return;
  timer = setTimeout(() => {
    timer = undefined;
    for (const l of listeners) l();
  }, 300);
}

export function subscribeDiag(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}
export const diagVersion = (): number => version;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const offlineNow = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** 続けて同じことが起きたら 1 行にまとめる（地図のタイルを続けて読めたときなど。失敗の記録が古いものとして押し出されないように） */
function sameAs(a: DiagEntry, b: DiagEntry): boolean {
  if (a.kind === "read" && b.kind === "read") return a.what === b.what && a.host === b.host && a.outcome === b.outcome && a.status === b.status && a.attempt === b.attempt;
  return a.kind === "event" && b.kind === "event" && a.event === b.event && a.detail === b.detail;
}

function push(e: DiagEntry): void {
  const last = entries[entries.length - 1];
  if (last && sameAs(last, e)) {
    last.n++;
    last.at = e.at;
    if (last.kind === "read" && e.kind === "read") last.ms = e.ms;
  } else {
    entries.push(e);
    if (entries.length > DIAG_MAX) entries.splice(0, entries.length - DIAG_MAX);
  }
  changed();
}

/** 同じサイトの URL か（ブラウザの外では違うとする） */
function sameSite(url: string): boolean {
  if (typeof location === "undefined") return false;
  try {
    return new URL(url, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

/** URL（のホスト名とパス）→ 利用者の言葉のデータの名前。上から順に見る */
const NAMES: [RegExp, string][] = [
  [/^msearch\.gsi\.go\.jp\//, "住所検索"],
  [/^mreversegeocoder\.gsi\.go\.jp\//, "市区町村の判定"],
  // ハザード（重ねるハザードマップのタイル。名前は lib/roadmap/hazard.ts の HAZARDS の name。lib/diag.test.ts が食い違いを見つける）
  [/\/raster\/01_flood_l2_kaokutoukai/, "ハザード（家屋倒壊等）"],
  [/\/raster\/01_flood_l2_keizoku/, "ハザード（浸水継続時間）"],
  [/\/raster\/01_flood/, "ハザード（洪水）"],
  [/\/raster\/02_naisui/, "ハザード（内水（雨水出水））"],
  [/\/raster\/03_hightide/, "ハザード（高潮）"],
  [/\/raster\/04_tsunami/, "ハザード（津波）"],
  [/\/raster\/05_/, "ハザード（土砂災害）"],
  [/\/xyz\/dem/, "地面の高さ（標高）"],
  [/\/xyz\/skhb/, "避難場所"],
  // 道路中心線のタイル：z15 は最寄り駅・施設までの道のり（lib/roadmap/walk.ts）、ほかは街の模型（lib/app/town-model.ts）
  [/\/xyz\/optimal_bvmap[^/]*\/15\//, "最寄り駅（道のり）"],
  [/\/xyz\/optimal_bvmap/, "街の模型"],
  [/\/zoning[-/]/, "都市計画"],
  [/\/parcels\/.*\/index\//, "地番（町ごとの一覧）"],
  [/\/parcels\//, "地番"],
  [/\/kozu\//, "地番（公図）"],
  [/\/sanko\//, "地番（地番参考図）"],
  [/\/buildings\//, "建物"],
  [/\/deals\//, "取引事例"],
  [/\/liq\//, "液状化の発生傾向"],
  [/\/appraisal\//, "地価（鑑定評価書）"],
  [/\/ridership/, "駅の乗降客数"],
  [/\/pop\//, "将来の人口"],
  [/\/facilities\.pmtiles$/, "周辺の施設（医療・幼稚園）"],
  [/\/rireki\.pmtiles$/, "災害履歴"],
  [/\/zousei\.pmtiles$/, "大規模盛土造成地"],
  [/\/hourei-/, "法令の区域（砂防・急傾斜地など）"],
  [/\/land-price-/, "地価"],
  [/\/morido-/, "盛土規制法の区域"],
  [/\/poi-/, "周辺の施設"],
  [/\/school-/, "学区"],
  [/\/stations-/, "最寄り駅"],
  [/\/tochi-/, "土地利用基本計画の区域"],
  [/\/_next\//, "画面の部品"],
];

/** 読み込みの URL → データの名前（利用者の言葉）。source は提供元（lib/net.ts の SOURCE の呼び方） */
export function datasetOf(url: string, source = ""): string {
  if (source === CITY) return "道路種別";
  let at = url;
  try {
    const u = new URL(url, "https://site.invalid");
    at = u.hostname + u.pathname;
  } catch {
    // そのまま
  }
  for (const [re, name] of NAMES) if (re.test(at)) return name;
  return sameSite(url) ? "このサイトのファイル" : source || "そのほかのデータ";
}

/** 置き場の名前：同じサイトは「このサイト」、ほかは提供元（MICHILU のデータ置き場・国土地理院 など） */
export const hostOf = (url: string, source: string): string => (sameSite(url) ? SITE : source || "そのほか");

const KINDS = new Set<string>(["offline", "noanswer", "server", "blocked", "gone", "unreadable"]);
/** 失敗 → 結果の種類（lib/net.ts の NetError の kind。ほかの失敗は other） */
function outcomeOf(e: unknown): DiagOutcome {
  const k = (e as { kind?: unknown } | null)?.kind;
  return typeof k === "string" && KINDS.has(k) ? (k as NetErrorKind) : "other";
}
const statusOf = (e: unknown): number | undefined => {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : undefined;
};

/** 1 回の読み込み（読み直しのうちの 1 回）。ok か fail のどちらかを 1 回だけ呼ぶ（2 回目からは何もしない） */
export type DiagTry = { ok(status: number, found?: boolean): void; fail(e: unknown, aborted?: boolean): void };

/**
 * lib/net.ts の 1 つの読み込み。url は、ここでデータの名前と置き場にするだけで残さない。返す関数を、読み直しのたびに何回目かを渡して呼ぶ
 * （呼んだときから「読み込み中」。止める合図で止めたものは残さない）
 */
export function diagRead(url: string, source: string): (attempt: number) => DiagTry {
  const what = datasetOf(url, source);
  const host = hostOf(url, source);
  return (attempt) => {
    const t0 = now();
    const r = reading.get(what);
    reading.set(what, { host, n: (r?.n ?? 0) + 1 });
    changed();
    let open = true;
    const end = (outcome?: DiagOutcome, status?: number) => {
      if (!open) return;
      open = false;
      const c = reading.get(what);
      if (c && c.n > 1) c.n--;
      else reading.delete(what);
      if (outcome) push({ kind: "read", at: Date.now(), what, host, outcome, ...(status !== undefined ? { status } : {}), ms: Math.round(now() - t0), attempt, n: 1 });
      else changed();
    };
    return {
      ok: (status, found = true) => end(found ? "ok" : "none", status),
      // 応答が無かったときにオフラインなら、オフライン（lib/net.ts は、つながるのを待って読み直す）
      fail: (e, aborted = false) => end(aborted ? undefined : outcomeOf(e) === "noanswer" && offlineNow() ? "offline" : outcomeOf(e), statusOf(e)),
    };
  };
}

/** 画面の部品（遅れて読む JS の塊）を読めなかった（lib/net.ts の importRetry・スマホの地球の演出）。what は部品の名前 */
export function notePart(what: string, attempt = 1, ms?: number): void {
  push({ kind: "read", at: Date.now(), what, host: SITE, outcome: offlineNow() ? "offline" : "part", ...(ms !== undefined ? { ms: Math.round(ms) } : {}), attempt, n: 1 });
}

export function noteEvent(event: DiagEvent, detail?: string): void {
  push({ kind: "event", at: Date.now(), event, ...(detail ? { detail } : {}), n: 1 });
}

/** 止めた通信の種類（Content-Security-Policy の決まりの名前 → 利用者の言葉） */
function directiveName(d: string): string {
  if (d.startsWith("connect")) return "データの読み込み";
  if (d.startsWith("script")) return "画面の部品";
  if (d.startsWith("img")) return "画像";
  if (d.startsWith("style")) return "見た目の部品";
  if (d.startsWith("worker")) return "裏で動く部品";
  if (d.startsWith("frame") || d.startsWith("child")) return "枠";
  return "そのほか";
}

/** 止めた通信の相手：ホスト名だけ（パス・問い合わせの文字は残さない）と、何の通信か */
export function blockedDetail(blockedURI: string, directive: string): string {
  let host = "この画面の中のもの";
  try {
    const u = new URL(blockedURI);
    if (u.host) host = u.host;
  } catch {
    // inline・eval などの言葉のとき
  }
  return `${host}（${directiveName(directive)}）`;
}

// つながった・オフライン・タブを離れた・戻った、と、安全のための決まりで止めた通信を残す（このタブを開いてからずっと）
if (typeof window !== "undefined" && typeof document !== "undefined") {
  addEventListener("online", () => noteEvent("online"));
  addEventListener("offline", () => noteEvent("offline"));
  document.addEventListener("visibilitychange", () => noteEvent(document.visibilityState === "hidden" ? "hidden" : "visible"));
  document.addEventListener("securitypolicyviolation", (e) => noteEvent("blocked", blockedDetail(e.blockedURI, e.effectiveDirective || e.violatedDirective || "")));
}

/** 残っている記録（古い順） */
export const diagEntries = (): readonly DiagEntry[] => entries;

/** 試験のために空にする */
export function clearDiag(): void {
  entries.length = 0;
  reading.clear();
  problem = null;
  lastPart = undefined;
  changed();
}

/** 結果の言い方（画面・コピーで同じ。開発の言葉を使わない） */
export function outcomeText(o: DiagOutcome, status?: number, host?: string): string {
  const s = status ? `（${status}）` : "";
  switch (o) {
    case "ok":
      return "読めた";
    case "none":
      return "読めた（この場所のデータは無し）";
    case "offline":
      return "オフライン";
    case "noanswer":
      return "応答なし";
    case "server":
      return `サーバーが混んでいる${s}`;
    case "blocked":
      // 同じサイトの転送・401・403 は、保護されたプレビューのログインの切れ（lib/net.ts。画面の文 LOGIN_WALL と同じ言い方）
      return status === 0 || host === SITE ? "ログインが切れている" : `断られた${s}`;
    case "gone":
      return `置き場所に無い${s}`;
    case "unreadable":
      return "データの形が読めない";
    case "part":
      return "画面の部品を読めない";
    default:
      return "読めない（わけが分からない）";
  }
}

const EVENT_TEXT: Record<DiagEvent, string> = { online: "つながった", offline: "オフラインになった", hidden: "タブを離れた", visible: "タブに戻った", blocked: "安全のための決まりで止めた通信" };

/** かかった時間（「120 ミリ秒」「15.0 秒」） */
export const msText = (ms: number): string => (ms < 1000 ? `${Math.round(ms)} ミリ秒` : `${(ms / 1000).toFixed(1)} 秒`);
/** 時刻（「12:03:41」。端末の時計） */
export function clock(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** データごとの最後の読み込み（シートの行） */
export type DiagRow = { what: string; host: string; state: "loading" | "ok" | "failed"; text: string; ms?: number; attempt?: number; at?: number };

/** データごとに 1 行：最後の結果（読んでいる最中なら「読み込み中」）。読めなかったもの・読み込み中を先に、ほかは初めて読んだ順 */
export function diagRows(list: readonly DiagEntry[] = entries, now: ReadonlyMap<string, { host: string; n: number }> = reading): DiagRow[] {
  const rows = new Map<string, DiagRow>();
  for (const e of list) {
    if (e.kind !== "read") continue;
    const ok = e.outcome === "ok" || e.outcome === "none";
    rows.set(e.what, { what: e.what, host: e.host, state: ok ? "ok" : "failed", text: outcomeText(e.outcome, e.status, e.host), ms: e.ms, attempt: e.attempt, at: e.at });
  }
  for (const [what, r] of now) if (r.n > 0) rows.set(what, { what, host: r.host, state: "loading", text: "読み込み中" });
  const rank = { failed: 0, loading: 1, ok: 2 };
  return [...rows.values()].sort((a, b) => rank[a.state] - rank[b.state]);
}

/** 行の続き（置き場・時間・何回目か・時刻） */
export function rowDetail(r: DiagRow): string {
  return [r.host, r.ms !== undefined ? msText(r.ms) : "", r.attempt && r.attempt > 1 ? `${r.attempt} 回目` : "", r.at ? clock(r.at) : ""].filter(Boolean).join("・");
}

/** 記録の 1 行（新しい順の一覧・コピー） */
export function entryLine(e: DiagEntry): string {
  const n = e.n > 1 ? ` ×${e.n}` : "";
  if (e.kind === "event") return `${clock(e.at)} ${EVENT_TEXT[e.event]}${e.detail ? `：${e.detail}` : ""}${n}`;
  return [`${clock(e.at)} ${e.what}`, `${outcomeText(e.outcome, e.status, e.host)}${n}`, e.host, e.ms !== undefined ? msText(e.ms) : "", e.attempt > 1 ? `${e.attempt} 回目` : ""].filter(Boolean).join("　");
}

// ---- この端末（つながり・回線・ブラウザ・版）

type Connection = { type?: string; effectiveType?: string; saveData?: boolean };

/** 回線（ブラウザが教えるときだけ。Safari は教えない） */
export function connectionText(c: Connection | undefined): string | undefined {
  if (!c) return undefined;
  const type: Record<string, string> = { wifi: "Wi-Fi", cellular: "モバイル回線", ethernet: "有線", bluetooth: "Bluetooth", wimax: "WiMAX", none: "つながっていない" };
  const speed: Record<string, string> = { "4g": "4G 相当", "3g": "3G 相当", "2g": "2G 相当（とても遅い）", "slow-2g": "2G 相当（とても遅い）" };
  const parts = [c.type && type[c.type], c.effectiveType && speed[c.effectiveType] && `速さの目安 ${speed[c.effectiveType]}`, c.saveData && "データ節約がオン"].filter(Boolean);
  return parts.length ? parts.join("・") : undefined;
}

/** ブラウザの名前と端末（「Safari 17.5（iPad）」）。iPad の Safari はパソコンの Mac と名乗るので、指で触れるかで見分ける */
export function browserName(ua: string, touchPoints = 0): string {
  const device = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "";
  const v = (re: RegExp) => re.exec(ua)?.[1];
  const name = v(/Edg(?:iOS|A)?\/(\d+)/)
    ? `Edge ${v(/Edg(?:iOS|A)?\/(\d+)/)}`
    : v(/CriOS\/(\d+)/)
      ? `Chrome ${v(/CriOS\/(\d+)/)}`
      : v(/FxiOS\/(\d+)/)
        ? `Firefox ${v(/FxiOS\/(\d+)/)}`
        : v(/Firefox\/(\d+)/)
          ? `Firefox ${v(/Firefox\/(\d+)/)}`
          : v(/(?:Headless)?Chrome\/(\d+)/)
            ? `Chrome ${v(/(?:Headless)?Chrome\/(\d+)/)}`
            : v(/Version\/(\d+(?:\.\d+)?).*Safari/)
              ? `Safari ${v(/Version\/(\d+(?:\.\d+)?).*Safari/)}`
              : /AppleWebKit/.test(ua)
                ? "Safari"
                : "ブラウザ（不明）";
  return device ? `${name}（${device}）` : name;
}

/** この画面の版：Vercel で作ったときは元のコミット（先頭 7 字）。無ければ、この画面の JS の塊の名前（作り直すたびに変わる） */
export function buildId(): string {
  const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;
  if (sha) return sha.slice(0, 7);
  if (process.env.NODE_ENV === "development") return "開発用";
  const s = ownScripts()[0];
  return s ? s.replace(/^.*\//, "").replace(/\.js$/, "") : "不明";
}

export type DiagEnv = { online: boolean; connection?: string; browser: string; standalone: boolean; layout: "PC" | "スマホ"; build: string; site: string; openedMin: number };

/** この端末のようす（シートの上・コピーのはじめ） */
export function diagEnv(): DiagEnv {
  const nav = navigator as Navigator & { connection?: Connection; standalone?: boolean };
  const mq = (q: string) => typeof matchMedia !== "undefined" && matchMedia(q).matches;
  return {
    online: nav.onLine !== false,
    connection: connectionText(nav.connection),
    browser: browserName(nav.userAgent, nav.maxTouchPoints ?? 0),
    standalone: mq("(display-mode: standalone)") || nav.standalone === true,
    layout: mq("(min-width: 1024px)") ? "PC" : "スマホ",
    build: buildId(),
    // ホスト名だけ（パス・# の後ろ（物件の住所・地点が入る）は入れない）
    site: location.host,
    openedMin: Math.round(now() / 60_000),
  };
}

export function envLines(env: DiagEnv): string[] {
  return [
    `この端末：${env.online ? "つながっている" : "オフライン"}・回線 ${env.connection ?? "（ブラウザが教えない）"}`,
    `ブラウザ：${env.browser}・${env.standalone ? "ホーム画面のアプリで開いている" : "ブラウザで開いている"}`,
    `画面：${env.layout}・版 ${env.build}・このタブを開いてから ${env.openedMin} 分`,
    `アドレス：${env.site}`,
  ];
}

// ---- 新しい版・ログインの切れ（古いタブ）と接続テスト

/** 新しい版が出て、古いタブの部品が置き場から消えた */
export const NEW_BUILD = "新しい版が出ています。ページを読み込み直してください";
/**
 * 保護されたプレビューのアドレスで、ログインが切れた（画面の行・診断・接続テストで同じ文。lib/app/load-words.ts の failCause も
 * これを使う。前は診断だけ「このアドレスはログインが必要です（切れています）」で、同じ画面に 2 つの言い方が並んでいた）
 */
export const LOGIN_WALL = "ログインが切れています。ページを読み込み直してください";

/** 読み込み直せば直るわけ（new：新しい版が出た、login：ログインが切れた） */
export type SiteProblem = "new" | "login";
let problem: SiteProblem | null = null;
/** 最後に読めなかった画面の部品のパス（接続テストで読み直す。画面にもコピーにも出さない） */
let lastPart: string | undefined;

export const siteProblem = (): SiteProblem | null => problem;
export const siteProblemText = (p: SiteProblem): string => (p === "new" ? NEW_BUILD : LOGIN_WALL);

function setProblem(p: SiteProblem): SiteProblem {
  if (problem !== p) {
    problem = p;
    changed();
    for (const l of problemListeners) l();
  }
  return p;
}
const problemListeners = new Set<() => void>();

/**
 * データの読み込みで、同じサイトに断られた（401・403・ログインの画面への転送。lib/net.ts）。保護されたプレビューのログインが切れたので、
 * 画面の部品のとき（checkBuild）と同じに覚えて、「読み直す」を「ページを読み込み直す」にする（読み直しても同じ所で断られる）。
 * 先に分かったわけ（新しい版）があれば、そのまま
 */
export function noteLoginWall(): void {
  if (!problem) setProblem("login");
}

export function subscribeSiteProblem(onChange: () => void): () => void {
  problemListeners.add(onChange);
  return () => problemListeners.delete(onChange);
}

/** この画面の JS の塊（同じサイトの /_next/static/ の script。パスだけ） */
function ownScripts(): string[] {
  if (typeof document === "undefined") return [];
  const out: string[] = [];
  for (const s of document.querySelectorAll<HTMLScriptElement>("script[src]")) {
    try {
      const u = new URL(s.src, location.href);
      if (u.origin === location.origin && u.pathname.startsWith("/_next/static/")) out.push(u.pathname);
    } catch {
      // 読めない src は使わない
    }
  }
  return out;
}

/**
 * 読めなかった JS の塊のパス（エラーの文から。Turbopack は「Failed to load chunk /_next/static/chunks/…js from module …」。
 * webpack は「(error: https://…/_next/static/chunks/….js)」）。同じサイトの /_next/ のものだけ、パスだけ（? の後ろは外す）
 */
export function chunkPathOf(e: unknown): string | undefined {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  const m = /Failed to load chunk (\S+)/.exec(msg) ?? /\(error: (\S+?)\)/.exec(msg) ?? /(\/_next\/static\/\S+?\.(?:js|css))\b/.exec(msg);
  if (!m || typeof location === "undefined") return undefined;
  let p = m[1].replace(/[),.:]+$/, "");
  if (!/^(https?:)?\//.test(p)) p = `/_next/${p.replace(/^(_next\/)?/, "")}`;
  try {
    const u = new URL(p, location.href);
    return u.origin === location.origin && u.pathname.startsWith("/_next/") ? u.pathname : undefined;
  } catch {
    return undefined;
  }
}

/** 1 回だけ読んで答えを見る（端末の控えを使わない。同じサイトは転送を追わない）。中身は読まない */
type Answer = { status: number; login: boolean; ms: number; error?: "offline" | "noanswer" };
async function ask(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<Answer> {
  const t0 = now();
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  const same = sameSite(url);
  try {
    const res = await fetch(url, { cache: "no-store", ...(same ? { redirect: "manual" as const } : {}), ...init, signal: ac.signal });
    void res.body?.cancel().catch(() => {});
    // 同じサイトの転送（ログインの画面へ）・401・403 は、保護されたプレビューのログインの切れ
    const redirected = res.type === "opaqueredirect";
    return { status: redirected ? 0 : res.status, login: same && (redirected || res.status === 401 || res.status === 403), ms: Math.round(now() - t0) };
  } catch {
    return { status: -1, login: false, ms: Math.round(now() - t0), error: offlineNow() ? "offline" : "noanswer" };
  } finally {
    clearTimeout(t);
  }
}

const siteAnswers = (a: Answer) => !a.error && !a.login && a.status >= 200 && a.status < 400;

let checking: Promise<SiteProblem | null> | undefined;

/**
 * 遅れて読む JS の塊を読めなかったとき（lib/net.ts の importRetry が読み直してもだめだった・app/error.tsx・app/global-error.tsx）、
 * わけを確かめる。その塊（エラーの文から。分からなければ、この画面の最後の塊）と、このサイトのページを 1 回ずつ読み直す：
 * - 塊が 404 で、サイトは答える → 新しい版が出て、古い版の塊が置き場から消えた（書き出したサイトは、版ごとに塊の名前が変わる）
 * - どちらかがログインの画面へ転送された・401・403 → 保護されたプレビューのログインが切れた
 * - ほか（塊が読める・応答なし・オフライン・分からない）は何も言わない（たまたまの失敗。読み直しで直ることがある）
 * 分かったわけは覚えて（siteProblem）、画面の部品の「読み直す」を「ページを読み込み直す」に変える
 */
export function checkBuild(e?: unknown): Promise<SiteProblem | null> {
  if (problem) return Promise.resolve(problem);
  if (typeof location === "undefined" || offlineNow()) return Promise.resolve(null);
  const part = chunkPathOf(e);
  if (part) lastPart = part;
  checking ??= (async () => {
    const chunk = part ?? ownScripts().slice(-1)[0];
    const [site, got] = await Promise.all([ask(location.pathname, { method: "HEAD" }), chunk ? ask(chunk, { method: "HEAD" }) : Promise.resolve(undefined)]);
    if (site.login || got?.login) return setProblem("login");
    if (siteAnswers(site) && got?.status === 404) return setProblem("new");
    return null;
  })().finally(() => {
    checking = undefined;
  });
  return checking;
}

/** 接続テストの 1 行 */
export type ProbeResult = { name: string; text: string; ms?: number; bad: boolean };

/** 国土地理院・ハザードマップのタイル 1 枚（全国の小さな縮尺。物件の場所とは関係ない） */
const GSI_TILE = "https://cyberjapandata.gsi.go.jp/xyz/pale/5/28/12.png";
const HAZARD_TILE = "https://disaportaldata.gsi.go.jp/raster/01_flood_l2_shinsuishin_data/5/28/12.png";

function answerText(a: Answer): { text: string; bad: boolean } | undefined {
  if (a.error === "offline") return { text: "オフラインです", bad: true };
  if (a.error) return { text: "応答がありません", bad: true };
  if (a.login) return { text: LOGIN_WALL, bad: true };
  if (a.status === 429 || a.status >= 500) return { text: `サーバーが混んでいます（${a.status}）`, bad: true };
  if (a.status === 401 || a.status === 403) return { text: `断られました（${a.status}）`, bad: true };
  return undefined;
}

/**
 * 接続テスト：置き場ごとに 1 回だけ小さく読む（同時に）。このサイト（ページの見出しだけ。転送を追わない）・MICHILU のデータ置き場（1 バイトだけの
 * 一部分の読み出し）・国土地理院とハザードマップ（タイル 1 枚の見出しだけ）・画面の部品（読めなかった塊。無ければこの画面の塊の見出しだけ）。
 * 物件の住所・場所に関わるものは読まない
 */
export async function runProbes(): Promise<ProbeResult[]> {
  const store = [zoningUrl(), PARCEL_DATA.url, BUILDING_DATA.url].find((u) => /^https:/.test(u) && !sameSite(u));
  const part = lastPart ?? ownScripts().slice(-1)[0];
  const [site, data, gsi, hazard, chunk] = await Promise.all([
    ask(location.pathname, { method: "HEAD" }),
    store ? ask(store, { headers: { Range: "bytes=0-0" } }) : Promise.resolve(undefined),
    ask(GSI_TILE, { method: "HEAD" }),
    ask(HAZARD_TILE, { method: "HEAD" }),
    part ? ask(part, { method: "HEAD" }) : Promise.resolve(undefined),
  ]);
  const row = (name: string, a: Answer, ok: () => { text: string; bad: boolean }): ProbeResult => ({ name, ms: a.error ? undefined : a.ms, ...(answerText(a) ?? ok()) });
  const out: ProbeResult[] = [row(SITE, site, () => (site.status >= 200 && site.status < 400 ? { text: "つながります", bad: false } : { text: `つながりますが、思わぬ答えでした（${site.status}）`, bad: true }))];
  if (data)
    out.push(
      row("MICHILU のデータ置き場", data, () =>
        data.status === 206 ? { text: "つながります（一部分の読み出しもできます）", bad: false } : data.status === 200 ? { text: "つながりますが、一部分の読み出しができません", bad: true } : { text: `つながりますが、ファイルがありません（${data.status}）`, bad: true },
      ),
    );
  // タイルの 404 は「その所にタイルが無い」ので、つながっている
  const tile = (a: Answer) => () => (a.status < 400 || a.status === 404 ? { text: "つながります", bad: false } : { text: `つながりますが、思わぬ答えでした（${a.status}）`, bad: true });
  out.push(row("国土地理院", gsi, tile(gsi)), row("国土交通省（ハザードマップ）", hazard, tile(hazard)));
  if (chunk) {
    const r = row("画面の部品", chunk, () => (chunk.status >= 200 && chunk.status < 300 ? { text: "読めます", bad: false } : chunk.status === 404 && siteAnswers(site) ? { text: NEW_BUILD, bad: true } : { text: `読めません（${chunk.status}）`, bad: true }));
    out.push(r);
    if (r.text === NEW_BUILD) setProblem("new");
  }
  if (site.login) setProblem("login");
  return out;
}

/** 診断の内容を 1 つの文に（「コピー」。画面と同じ中身。住所・座標・タイルの番号・URL は入らない） */
export function diagText(env: DiagEnv, rows: DiagRow[], probes: { at: number; list: ProbeResult[] } | null, list: readonly DiagEntry[] = entries, at = Date.now()): string {
  const d = new Date(at);
  const day = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  const lines = [`MICHILU 通信の診断（${day} ${clock(at)}）`, ...envLines(env)];
  if (problem) lines.push(`※ ${siteProblemText(problem)}`);
  lines.push("", "【データごとの読み込み（最後の結果）】");
  if (!rows.length) lines.push("・まだ何も読んでいません");
  for (const r of rows) lines.push(`・${r.what}：${r.state === "failed" ? `読み込めず：${r.text}` : r.text}${rowDetail(r) ? `　${rowDetail(r)}` : ""}`);
  lines.push("", probes ? `【接続テスト（${clock(probes.at)}）】` : "【接続テスト】まだしていません");
  for (const p of probes?.list ?? []) lines.push(`・${p.name}：${p.text}${p.ms !== undefined ? `（${msText(p.ms)}）` : ""}`);
  lines.push("", `【記録（新しい順・${list.length} 件）】`);
  for (let i = list.length - 1; i >= 0; i--) lines.push(entryLine(list[i]));
  return lines.join("\n");
}
