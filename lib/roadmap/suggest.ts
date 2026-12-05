// 入力途中の住所の候補（PC の検索欄）。入力が止まってから、今と同じ国土地理院の住所検索に聞く（住所は MICHILU のサーバーには送らない）。
// 候補ごとに、入れた番号のどこまで国のデータで当たったかを付ける。番・町までしか当たらない候補は「代表点」と書き、正確な位置のように見せない。
// 2026-11-20 に確かめたこと：国土地理院の住所検索は、住居表示住所（基礎番号の位置）が無い街区では号を返さない
// （「千代田区丸の内1-9-1」→「丸の内一丁目９番」。住居表示住所の千代田区のデータに、丸の内一丁目は7番と10番の号しか無い）
import { splitOfficial } from "./address-fix";
import { geocodeCandidates, matchedNumbers, partialMatch, spokenNumbers, type GeocodeResult } from "./geocode";

export type SuggestLevel = "full" | "block" | "town";
export type Suggestion = { title: string; level: SuggestLevel; label: string };

/** 候補を聞く入力か（短すぎる・地番で探す入力は聞かない。地番は地番の地図データで探す） */
export function wantsSuggest(input: string): boolean {
  const q = input.trim();
  return q.length >= 4 && /[぀-ヿ㐀-鿿]/.test(q) && !/^地番/.test(q);
}

/** 候補1つの当たり方（号・番地まで／番まで／町まで） */
export function suggestLevel(input: string, matchedAddress: string): SuggestLevel {
  if (!matchedNumbers(matchedAddress).length) return "town";
  return partialMatch(input, matchedAddress) ? "block" : "full";
}

export function suggestLabel(level: SuggestLevel, matchedAddress: string): string {
  // 何まで一致したかと、出す地点（物件の画面の「（町の中心）」「（街区の代表点）」と同じ言葉。lib/roadmap/geocode.ts の placeSuffix）
  if (level === "town") return "町まで一致（町の中心）";
  if (level === "block") return /番地$/.test(matchedAddress.normalize("NFKC")) ? "番地まで一致（番地の代表点）" : "番まで一致（街区の代表点）";
  return /号$/.test(matchedAddress.normalize("NFKC")) ? "号まで一致" : "番地まで一致";
}

/**
 * 候補を選んだときに調べる字。号・枝番まで当たらない先頭の候補は、入れたとおりの住所で調べる（国の返した住所に置き換えると、
 * 入れた号が消えて「街区の代表点」と分からなくなる。先頭の候補は、入れたとおりに調べたときと同じ場所）。PC・スマホで同じ
 */
export function suggestPickQuery(s: Suggestion, i: number, input: string): string {
  return s.level !== "full" && i === 0 ? input : s.title;
}

/**
 * 候補に出せる住所か：町名まである住所だけ（施設の名前「渋谷区役所」・市区町村だけ「東京都渋谷区」は、選んでも物件の場所が決まらない。
 * 前は「渋谷区役所」と入れると、この 2 つが「町まで一致」で出て、選ぶと「町名「役所」が見つかりませんでした」になった。PC-11）
 */
export function suggestable(c: GeocodeResult): boolean {
  return !!splitOfficial(c.matchedAddress)?.town;
}

export async function suggestAddresses(input: string): Promise<Suggestion[]> {
  if (!wantsSuggest(input)) return [];
  input = spokenNumbers(input);
  const list = (await geocodeCandidates(input.trim())).filter(suggestable);
  return list.slice(0, 6).map((c) => {
    const level = suggestLevel(input, c.matchedAddress);
    return { title: c.matchedAddress.normalize("NFKC"), level, label: suggestLabel(level, c.matchedAddress) };
  });
}
