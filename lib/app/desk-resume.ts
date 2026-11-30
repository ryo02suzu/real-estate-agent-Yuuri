// PC（iPad）で物件の画面を読み込み直したとき（公式の地図から戻ったら Safari がタブを開き直していた、など）に、開いていたカルテの
// 項目と確認の記録のシートへ戻す（R11。前は必ず「概要」に戻り、記録のシートも閉じていた）。
// このタブの sessionStorage にだけ置く（タブを閉じると消える。サーバーには送らない）。同じ物件で 30 分以内のときだけ戻す
// （ほかの物件・新しいタブは今までどおり概要から）。保存できない・読めないときは何もしない
import type { RecordTopic } from "../records";
import { recordSheetName, RESUME_SHEET_MS, resumeRecordTopic } from "./record-resume";

const KEY = "michilu:desk-place";

export type DeskPlace = {
  /** 物件の鍵（lib/property-id.ts） */
  pid: string;
  /** 開いていたカルテの項目（basic・road など。全部閉じていれば null） */
  section: string | null;
  /** 開いていた確認の記録のシート（lib/app/record-resume.ts の書き方） */
  sheet?: string;
  at: number;
};

/** 開いている項目・記録のシートを残す */
export function saveDeskPlace(p: { pid: string; section: string | null; record?: RecordTopic | null }, now = Date.now()): void {
  if (!p.pid) return;
  const v: DeskPlace = { pid: p.pid, section: p.section, ...(p.record ? { sheet: recordSheetName(p.record) } : {}), at: now };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // 保存できなくても画面は続ける
  }
}

/** 同じ物件で 30 分以内に残したものがあれば、開いていた項目と記録のシート（無ければ undefined） */
export function loadDeskPlace(pid: string, now = Date.now()): { section: string | null; record?: RecordTopic } | undefined {
  if (!pid) return undefined;
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as DeskPlace | null;
    if (!v || typeof v !== "object" || v.pid !== pid || typeof v.at !== "number") return undefined;
    // 項目も記録のシートも、離れてから 30 分まで（record-resume.ts と同じ時間）
    if (!(now - v.at < RESUME_SHEET_MS)) return undefined;
    const record = resumeRecordTopic(v.sheet, v.at, now);
    return { section: typeof v.section === "string" ? v.section : null, ...(record ? { record } : {}) };
  } catch {
    return undefined;
  }
}

/**
 * 物件を閉じたとき（戻る・ほかの物件を調べる）：残した記録のシートだけを消す（10。前は記録のシートを開いたまま戻ると、30 分以内に
 * 同じ物件を調べ直したときにシートがひとりでに開いた）。項目は残す（読み込み直したときと同じく、同じ物件なら開いていた項目へ戻る）
 */
export function dropDeskSheet(pid: string): void {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as DeskPlace | null;
    if (!v || typeof v !== "object" || v.pid !== pid || !v.sheet) return;
    const next: DeskPlace = { ...v };
    delete next.sheet;
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 消せなくても画面は続ける
  }
}
