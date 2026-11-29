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

/** 開き直す記録のシート（残した時 at から RESUME_SHEET_MS の間だけ。無ければ undefined） */
export function resumeRecordTopic(sheet: string | undefined, at: number, now = Date.now()): RecordTopic | undefined {
  return now - at < RESUME_SHEET_MS ? recordSheetTopic(sheet) : undefined;
}
