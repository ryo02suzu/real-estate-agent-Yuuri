// 市町村の注意書き・地図の開き方の文（data/<県>.ts の note・tip）を、スマホで先に読む部分（要点と道順）と、あとで読む部分に分ける
// （R8・COPY-04。前は長い文を 2〜3 行で途中から切っていた。出典や MICHILU が確かめたことの（）が道順の間に入っていた）。
// 文は書き換えない（並べ方だけ。全部は「地図の色と幅員のくわしい話」のシートにそのまま出す）。PC は今までどおり全文（あとで見直す）

/** 括弧の開き → 閉じ（入れ子を数える） */
const PAIRS: Record<string, string> = { "（": "）", "「": "」", "『": "』" };
const CLOSERS = new Set(Object.values(PAIRS));

/** 「。」で文に分ける（（）・「」の中の「。」では切らない）。文の「。」は文に残す。最後の「。」の無い部分も 1 文 */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    cur += ch;
    if (PAIRS[ch]) depth++;
    else if (CLOSERS.has(ch)) depth = Math.max(0, depth - 1);
    else if (ch === "。" && depth === 0) {
      out.push(cur);
      cur = "";
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/**
 * あとで読む（）か：出典（「国の令和7年都市計画現況調査の都市別一覧」・「県「建築基準法…」」のように、国・県・市の資料の名前で
 * 始まるもの）と、MICHILU 自身のこと（「MICHILU は同意の先を開いていない」など）
 */
const isNote = (inner: string) => /^国の令和\d+年/.test(inner) || /^[県市府都道町村区]「/.test(inner) || inner.includes("MICHILU");

/** 文の中の、いちばん外側の（…）の位置（入れ子・「」の中の（）は外側の（）の一部） */
function outerParens(text: string): [number, number][] {
  const out: [number, number][] = [];
  const stack: string[] = [];
  let start = -1;
  const chars = [...text];
  let pos = 0;
  for (const ch of chars) {
    if (PAIRS[ch]) {
      if (ch === "（" && stack.length === 0) start = pos;
      stack.push(PAIRS[ch]);
    } else if (CLOSERS.has(ch) && stack.length && stack[stack.length - 1] === ch) {
      stack.pop();
      if (ch === "）" && stack.length === 0 && start >= 0) {
        out.push([start, pos + ch.length]);
        start = -1;
      }
    }
    pos += ch.length;
  }
  return out;
}

export type ProseParts = {
  /** 先に読む部分（先頭の文。出典・MICHILU のことの（）は抜く） */
  lead: string;
  /** 残りの文（同じく（）は抜く） */
  rest: string;
  /** 抜いた（）（そのままの字。出典・MICHILU が確かめたこと） */
  notes: string[];
};

/**
 * 先頭の count 文を lead に、残りを rest にする。lead が minChars より短ければ、次の文も lead に入れる（「特定行政庁。」だけに
 * しない）。出典・MICHILU のことの（）は、どちらからも抜いて notes に入れる。lead・rest・notes を合わせると、元の字がすべてある
 */
export function proseParts(text: string, count: number, minChars = 0): ProseParts {
  const notes: string[] = [];
  let body = "";
  let last = 0;
  for (const [a, b] of outerParens(text)) {
    const inner = text.slice(a + 1, b - 1);
    if (!isNote(inner)) continue;
    body += text.slice(last, a);
    notes.push(text.slice(a, b));
    last = b;
  }
  body += text.slice(last);
  const list = sentences(body);
  let n = Math.min(count, list.length);
  while (n < list.length && list.slice(0, n).join("").length < minChars) n++;
  return { lead: list.slice(0, n).join(""), rest: list.slice(n).join(""), notes };
}

/**
 * スマホの道路のタブの注意書きの先に読む部分（2 行まで）。出典・MICHILU のことの（）を抜いた文が 2 行に入る長さ（NOTE_LEAD_MAX 字まで）なら
 * 全部、長ければ先頭の文（短すぎれば次の文も）。前は短い注意書きも先頭の文だけにしていて、さいたま市の「2項道路などは建設事務所で確認。」
 * （前は 2 行に入っていた）が隠れた
 */
export const NOTE_LEAD_MAX = 50;
export function noteLead(note: string): string {
  const p = proseParts(note, 1, 16);
  const whole = p.lead + p.rest;
  return whole.length <= NOTE_LEAD_MAX ? whole : p.lead;
}

/** 開き方の文の「サイト内検索で「〇〇」」の〇〇（地図のサイトで検索に貼る字。無ければ undefined） */
export function searchPhrase(tip: string | undefined): string | undefined {
  return tip?.match(/サイト内検索で「([^」]+)」/)?.[1];
}
