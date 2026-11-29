// 確かめた結果（確認の記録のうち、確認済みで答えを書いたもの）を書類に入れるための形。重説の下書き（lib/draft.ts）が、
// 対応する欄を「確認済み」に書き換え、データだけの「要確認」を外す。記録は端末の中だけ（lib/records.ts）。MICHILU の判定ではない
import { RECORD_ITEMS, RECORD_TOPICS, type PropertyRecords, type RecordTopic } from "../records";
import { RESULT_FIELDS, SIDE_HEAD } from "./todo";

/** 確かめた結果の1つ。label は答えの見出し（盛土・砂防のように1つの確認事項に2つ以上書くときは、それぞれの見出し） */
export type ConfirmedItem = { topic: RecordTopic; sub: string; label: string; value: string; detail: string };

const md = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** 確認の記録から、確かめた結果を取り出す（確認済みで、答え・メモのあるものだけ。並びは確認の記録の項目の順） */
export function confirmedItems(records: PropertyRecords | undefined): ConfirmedItem[] {
  if (!records) return [];
  const fields = Object.values(RESULT_FIELDS).flat();
  const out: ConfirmedItem[] = [];
  for (const topic of RECORD_TOPICS)
    for (const s of RECORD_ITEMS[topic].subs) {
      const r = records.items[topic]?.[s.id];
      const note = r?.note?.trim();
      if (!r?.done || !note) continue;
      const detail = `確認済み ${md(r.at)}${r.method ? `・${r.method}` : ""}${r.source ? `・${r.source}` : ""}`;
      const mine = fields.filter((f) => f.topic === topic && f.sub === s.id);
      // 2つ以上のやることが書く確認事項は「見出し：答え」を「／」でつないである。見出しの無い所（自由に書いたメモ）は確認事項の名前で
      const labels = [...new Set(mine.map((f) => f.label))];
      if (labels.length > 1) {
        for (const seg of note.split("／").map((x) => x.trim()).filter(Boolean)) {
          const label = labels.find((l) => seg.startsWith(`${l}：`));
          out.push({ topic, sub: s.id, label: label ?? s.label, value: label ? seg.slice(label.length + 1) : seg, detail });
        }
      } else out.push({ topic, sub: s.id, label: s.label, value: note, detail });
    }
  return out;
}

/**
 * 項目の記録の要約（あなたが確かめた分。R3）。text：「道路種別 42条2項、幅員 3.6m」、short：1 行に出す短い形（PC の項目の見出し。方角ごとの
 * 答えは「北側 42条1項1号 ほか1本」）、at：最後に確かめた時、methods：確かめた方法（重ならない順）
 */
export type RecordSummary = { text: string; short: string; at: number; methods: string[] };

/** 要約に入れる答えの長さ（自由に書いた長いメモは頭だけ。全部は確認の記録のシートで見る） */
const SUMMARY_VALUE_MAX = 24;
const clip = (v: string) => (v.length > SUMMARY_VALUE_MAX ? `${v.slice(0, SUMMARY_VALUE_MAX)}…` : v);
/**
 * 答えの要約。方角ごとの答え（「北側 42条1項5号（位置指定）／東側 42条2項」）は道路ごとに頭を切る（前は全体を 24 字で切り、2本目・3本目の
 * 道路が隠れていた）。short は 1 本目と「ほか N 本」
 */
function clipValue(v: string): { text: string; short: string } {
  const segs = v.split("／").map((x) => x.trim()).filter(Boolean);
  if (!segs.some((x) => SIDE_HEAD.test(x))) return { text: clip(v), short: clip(v) };
  return { text: segs.map(clip).join("／"), short: `${clip(segs[0])}${segs.length > 1 ? ` ほか${segs.length - 1}本` : ""}` };
}

/**
 * 項目（道路など）の、確認済みの確認事項の要約。答え（メモ）があれば「名前 答え」、無ければ「名前 確認済み」。確認済みが無ければ undefined。
 * 項目の間は「、」（名前・答えの中に「・」があるので。「建ぺい率・容積率 60%・200%」）。MICHILU の判定ではなく、あなたの記録
 */
export function recordSummary(records: PropertyRecords | undefined, topic: RecordTopic): RecordSummary | undefined {
  if (!records) return undefined;
  const answers = confirmedItems(records).filter((c) => c.topic === topic);
  const parts: string[] = [];
  const shorts: string[] = [];
  const methods: string[] = [];
  let at = 0;
  for (const s of RECORD_ITEMS[topic].subs) {
    const r = records.items[topic]?.[s.id];
    if (!r?.done) continue;
    at = Math.max(at, r.at);
    if (r.method && !methods.includes(r.method)) methods.push(r.method);
    const mine = answers.filter((c) => c.sub === s.id);
    if (mine.length)
      for (const c of mine) {
        const v = clipValue(c.value);
        parts.push(`${c.label} ${v.text}`);
        shorts.push(`${c.label} ${v.short}`);
      }
    else {
      parts.push(`${s.label} 確認済み`);
      shorts.push(`${s.label} 確認済み`);
    }
  }
  return parts.length ? { text: parts.join("、"), short: shorts.join("、"), at, methods } : undefined;
}

/** 調査の状況・確認の記録のシートの行：「あなたの確認：道路種別 42条2項、幅員 3.6m（11/29・公式サイト）」 */
export const recordSummaryText = (s: RecordSummary): string => `あなたの確認：${s.text}（${[md(s.at), ...s.methods].join("・")}）`;
