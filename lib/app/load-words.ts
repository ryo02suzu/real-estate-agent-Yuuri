// 読み込みの言い方（docs/features.md の 200 の B。PC・スマホ・コピー・書類で同じ言葉にする）。
// - 機械が読んでいる間は「読み込み中…」（「確認」は人がすること：確認済み・要確認・公式図を確認）。住所検索だけは「調べています…」
// - 8 秒たっても届かなければ「読み込み中…（通信が遅いようです）」、オフラインで待っている間は「オフラインです。つながると自動で読み直します」
// - 読めなかったときは「〈何〉を読み込めませんでした」と、失敗の種類（lib/net.ts の NetError）から言えるわけ。利用者の電波のせいにしない・
//   効かないことを頼まない
// - 3 つの状態の字は混ぜない：「該当なし」（読んで、何も無い）・「国のデータなし」（データが無い所。確かめる先を言う）・「読み込めず」（読めなかった）
import { LOGIN_WALL } from "../diag";
import { netErrorOf, type NetError } from "../net";
import { GeocoderUnavailable, ReverseGeocoderUnavailable } from "../roadmap/geocode";
import { isSlow } from "./load-state";

/** 読み込み中（行の一言） */
export const WAIT = "読み込み中…";
/** 読み込み中（札） */
export const WAIT_CHIP = "読み込み中";
/** 8 秒たっても届かないときに添える */
export const SLOW_NOTE = "（通信が遅いようです）";
/** オフラインで待っている間（つながると lib/net.ts が続きを読む） */
export const OFFLINE_WAIT = "オフラインです。つながると自動で読み直します";
/** 読めなかった（札） */
export const FAILED_CHIP = "読み込めず";

/** 読み込み中の行の一言。base は行の言い方（無ければ「読み込み中…」） */
export function waitText(state: { status: string }, offline: boolean, base = WAIT): string {
  if (offline) return OFFLINE_WAIT;
  return isSlow(state) ? `${base}${SLOW_NOTE}` : base;
}

/** 読めなかったわけ（失敗の種類から。言えないときは undefined） */
export function failCause(e?: NetError): string | undefined {
  switch (e?.kind) {
    case "offline":
      return OFFLINE_WAIT;
    case "noanswer":
      return `${e.source}から応答がありません`;
    case "server":
      return `${e.source}のサーバーが混んでいます${e.status ? `（${e.status}）` : ""}`;
    case "blocked":
      // ログインが切れたと言うのは、同じサイト（保護されたプレビュー）に断られたときだけ。データ置き場（R2）・ほかの提供元に断られた
      // ときは、ページを読み込み直しても直らないので、そうは頼まず、断られたことだけを言う（前は R2 の 401・403 もログインの切れと言っていた）
      return e.login ? LOGIN_WALL : `${e.source}に断られました${e.status ? `（${e.status}）` : ""}`;
    case "gone":
      return "公開データの場所が変わりました（MICHILU の更新待ち）";
    case "unreadable":
      return "データの形が読めませんでした";
    default:
      return undefined;
  }
}

/** 「〈何〉を読み込めませんでした。〈わけ〉。」（わけが言えなければ前だけ） */
export function failText(what: string, e?: NetError): string {
  const cause = failCause(e);
  return `${what}を読み込めませんでした。${cause ? `${cause}。` : ""}`;
}

/** オフラインで調べられなかったときの一言（searchFailText） */
export const OFFLINE_SEARCH = "オフラインです。つながってから、もう一度調べてください。";
/** その一言を出したあと、つながったときの一言（調べ直してはいないので、読めたとは言わない） */
export const ONLINE_AGAIN_SEARCH = "つながりました。もう一度調べてください。";

/**
 * 調べられなかった一言（error）を、いまの通信の状態に合わせる（PC・スマホの帯と読み上げ）。オフラインで調べられなかったあと
 * つながったら、「オフラインです」と言い続けない（前は次に調べるまで残っていた。確かめ 8 の L5）。物件の画面の読めなかったものは
 * つながると読み直す（lib/app/reload.ts の useAutoRetry）が、調べられなかった住所は自動では調べ直さないので、もう一度調べてと言う
 */
export function searchFailNow(error: string | null, offline: boolean): string | null {
  return error === OFFLINE_SEARCH && !offline ? ONLINE_AGAIN_SEARCH : error;
}

/**
 * 住所・地番・地図で選んだ地点を調べられなかったときの一言（app/page.tsx。PC・スマホで同じ）。byAddress：住所・地番で調べた
 * （地図で選べば調べられることがあるので勧める。地図で選んだ地点のときは勧めない）。offline：端末がオフライン。
 * 国土地理院が失敗を返した・応答しないときは、利用者の通信のせいにしない（前は応答が無いと「通信できませんでした。接続を確かめて」と
 * 言っていた。国土地理院の住所検索は、障害・混雑で応答しないことがある）。オフラインのときだけ、つながってからと言う
 */
/** 調べる部品（大きいので、検索欄に触れたとき・手が空いたときに読む。app/page.tsx）を、読み直しても読めなかったとき */
export const PART_FAIL_SEARCH = "調べるための画面の部品を読み込めませんでした。通信を確かめて、もう一度調べてください。";

export function searchFailText(e: unknown, byAddress: boolean, offline: boolean): string {
  if (e instanceof ReverseGeocoderUnavailable) return "市区町村の判定（国土地理院）が今つながりにくくなっています。少し時間をおいてもう一度お試しください。";
  if (e instanceof GeocoderUnavailable) return "住所検索（国土地理院）が今つながりにくくなっています。少し時間をおいてもう一度お試しください。地図で場所を選んで調べることはできます。";
  const ne = netErrorOf(e);
  if (ne?.kind === "offline" || offline) return OFFLINE_SEARCH;
  const what = ne ? (ne.kind === "noanswer" ? `${ne.source}から応答がありません` : (failCause(ne) ?? "調べられませんでした")) : "調べられませんでした";
  return `${what}。少し時間をおいてもう一度調べてください。${byAddress ? "地図で場所を選んで調べることもできます。" : ""}`;
}

/** 1 行の欄（PC の概要の行など）の言い方：「読み込めず：〈わけ〉」（わけが言えなければ「読み込めませんでした」） */
export function rowFailText(e?: NetError): string {
  const cause = failCause(e);
  return cause ? `${FAILED_CHIP}：${cause}` : "読み込めませんでした";
}

/**
 * 都市計画と一緒に読む区域のデータの呼び方（components/zoning-card.tsx の useZoning が、読めなかったものを failed に入れる）。
 * 画面の「読み込めず」の行・要注意点・読めなかったデータの一覧で同じ字にする
 */
export const LAW_PARTS = { morido: "盛土規制法の区域", hourei: "砂防指定地・急傾斜地などの区域", tochi: "自然公園・農業振興地域・森林" } as const;

/**
 * 読み込み中・読めなかった項目を並べる字（画面・コピー・印刷・書類で同じ）。項目の名前に「・」が入る（「都市計画・法令」
 * 「砂防指定地・急傾斜地などの区域」）ので、項目の間は「、」にする（前は「都市計画・法令・地価」が 3 件に見え、横の
 * 「読めなかった 2 件を読み直す」と数が合わなかった）
 */
export const itemList = (items: readonly string[]): string => items.join("、");

/** 読めなかったデータの一覧の名前（画面・コピー・印刷・書類で同じ） */
export const UNREAD_LABEL = "読めなかったデータ";
/** 読み込み中だった項目の一覧の名前（コピー・印刷・書類を作ったときに、まだ読み込み中だったもの） */
export const PENDING_LABEL = "読み込み中だった項目";
/** 画面の「読めなかったデータ」に添える一言（その場の「読み直す」で読み直せる） */
export const UNREAD_SCREEN_NOTE = "「読み直す」で読み直せます";
/** コピー・印刷・書類の「読めなかったデータ」に添える一言（作ったあとでは読み直せない） */
export const UNREAD_DOC_NOTE = "読み直してから、作り直してください";
/** コピー・印刷・書類の「読み込み中だった項目」に添える一言 */
export const PENDING_DOC_NOTE = "読み込みが終わってから、作り直してください";

/**
 * コピー・印刷・書類のいちばん上に出す行：読み込み中だった項目と、読めなかったデータ（無かったことにしない。前は地価・駅・学区・
 * 周辺・取引事例が、読み込み中・読めなかったときに何も書かれずに消えていた）
 */
export function unreadLines(t: { pending: readonly string[]; failed: readonly string[] }): string[] {
  return [
    ...(t.pending.length ? [`${PENDING_LABEL}：${itemList(t.pending)}（${PENDING_DOC_NOTE}）`] : []),
    ...(t.failed.length ? [`${UNREAD_LABEL}：${itemList(t.failed)}（${UNREAD_DOC_NOTE}）`] : []),
  ];
}
