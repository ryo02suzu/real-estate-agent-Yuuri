// 開いていた確認の記録のシート（道路など）を、戻ってきたときに開き直すための書き方（R11）。PC（lib/app/desk-resume.ts）とスマホ
// （lib/resume.ts の sheet）で同じ書き方・同じ時間にする。重ねた画面の戻り方（端末の「戻る」）はあとでまとめて直すので、
// 記録のシートの状態はここだけで扱う（ブラウザの履歴の段は足さない）
import { RECORD_TOPICS, type RecordTopic } from "../records";

/** 開いていたシートを開き直すのは、離れてからこの時間まで（公式の地図・電話から戻ったとき。30 分） */
export const RESUME_SHEET_MS = 30 * 60e3;

const PREFIX = "record:";

/** 記録のシートの名前（「record:road」） */
export const recordSheetName = (topic: RecordTopic): string => `${PREFIX}${topic}`;

/** 名前から項目（記録のシートでなければ undefined） */
export function recordSheetTopic(sheet: string | undefined): RecordTopic | undefined {
  if (!sheet?.startsWith(PREFIX)) return undefined;
  const t = sheet.slice(PREFIX.length);
  return (RECORD_TOPICS as readonly string[]).includes(t) ? (t as RecordTopic) : undefined;
}

/**
 * スマホで開いていたレポート・書類・次にやることのシートの名前（iPad を回して PC の画面になり、戻したとき・タブが読み込み直されたときに
 * 開き直す。MF-11）。書類は「doc:inquiry」のように種類を付ける
 */
export const REPORT_SHEET = "report";
export const TODO_SHEET = "todo";
export const DOC_SHEETS = ["inquiry", "parcels", "memo", "draft", "guide"] as const;
export type DocSheet = (typeof DOC_SHEETS)[number];
export const docSheetName = (kind: DocSheet): string => `doc:${kind}`;

/** 開き直すシートの名前（残した時 at から RESUME_SHEET_MS の間だけ。無ければ undefined） */
export function resumeSheetName(sheet: string | undefined, at: number, now = Date.now()): string | undefined {
  return sheet && now - at < RESUME_SHEET_MS ? sheet : undefined;
}

/** 物件を閉じたら消すシート（記録・レポート・書類・次にやること。同じ物件を調べ直したときに、ひとりでに開かないように） */
export function closesWithProperty(sheet: string | undefined): boolean {
  return !!sheet && (sheet.startsWith(PREFIX) || sheet === REPORT_SHEET || sheet === TODO_SHEET || sheet.startsWith("doc:"));
}

/** 開き直す記録のシート（残した時 at から RESUME_SHEET_MS の間だけ。無ければ undefined） */
export function resumeRecordTopic(sheet: string | undefined, at: number, now = Date.now()): RecordTopic | undefined {
  return now - at < RESUME_SHEET_MS ? recordSheetTopic(sheet) : undefined;
}
