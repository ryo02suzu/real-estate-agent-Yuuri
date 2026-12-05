// 実際の取引事例（国土交通省「不動産情報ライブラリ」の取引価格・成約価格）。scripts/deals/build.py が API で市区町村ごとの JSON を作り、
// R2 に置く（.github/workflows/deals.yml。API キーは GitHub の Secrets）。アプリは物件の市区町村のファイルだけを読み、
// 同じ町の事例を出す。事例には番地が無く、町（地区）までの場所なので、物件との距離は分からない
import { netJson, SOURCE as FROM } from "../net";
import { manExact } from "./land-price";
import SOURCE from "./data/deals-source.json";

/** 市区町村コードを5桁に（API は茨城県・栃木県の「08201」「09201」を、先頭の0の無い「8201」「9201」で返す） */
export const code5 = (code: string) => code.padStart(5, "0");

/** データの置き場の市区町村（ファイル名のコード → 「東京都渋谷区」。前のデータは茨城県・栃木県が先頭の0なし） */
const FILES = SOURCE.cities as Record<string, string>;

export const DEALS_DATA = {
  /** 市区町村ごとの JSON を置いた場所（空ならまだデータが無い。API キーの登録待ち） */
  url: process.env.NEXT_PUBLIC_DEALS_URL || SOURCE.url,
  /** データを取った日（「20261021」） */
  asOf: SOURCE.asOf,
  /** 事例の取引時点の範囲（「2024年第3四半期〜2026年第2四半期」） */
  periods: SOURCE.periods,
  /** データのある市区町村（5桁のコード → 「東京都渋谷区」） */
  cities: Object.fromEntries(Object.entries(FILES).map(([c, name]) => [code5(c), name])) as Record<string, string>,
};

/** 5桁のコードの市区町村のファイル名（「09201」→ 置き場にあるのが「9201.json」なら「9201」） */
export function dealFile(code: string, files: Record<string, string> = FILES): string {
  if (files[code]) return code;
  const short = code.replace(/^0/, "");
  return files[short] ? short : code;
}

/** API の利用約款で、サービスに表示するよう求められている文 */
export const DEALS_NOTE = "このサービスは、国土交通省不動産情報ライブラリのAPI機能を使用していますが、提供情報の最新性、正確性、完全性等が保証されたものではありません";
export const DEALS_CREDIT = "出典：国土交通省「不動産情報ライブラリ」（不動産取引価格情報・成約価格情報）を加工して作成";

/** 1件の事例（scripts/deals/build.py の短い形。空の項目は無い） */
export type DealRecord = {
  /** 取引価格（アンケートによる不動産取引価格情報）か成約価格（指定流通機構の成約価格情報）か */
  k: "取引" | "成約";
  /** 種類（「宅地(土地)」「宅地(土地と建物)」「中古マンション等」「農地」「林地」） */
  t: string;
  r?: string;
  /** 市区町村コード */
  c: string;
  m?: string;
  /** 地区名（町名。丁目は付かないことが多い） */
  d?: string;
  dc?: string;
  /** 取引価格（総額・円） */
  p: number;
  /** 面積（m²）。「2000㎡以上」などは as に文字のまま */
  a?: number;
  as?: string;
  /** m² 単価（土地の取引だけ入っていることが多い） */
  u?: number;
  fp?: string;
  /** 延床面積（m²） */
  fa?: number;
  /** 建築年（「1972年」「戦前」） */
  by?: string;
  s?: string;
  us?: string;
  pu?: string;
  dir?: string;
  /** 前面道路の種類・幅員 */
  rc?: string;
  br?: number;
  cp?: string;
  cr?: number;
  fr?: number;
  /** 取引時点（「2024年第3四半期」） */
  pe?: string;
  rn?: string;
  rm?: string;
  sh?: string;
  fg?: string;
};

export type DealFile = { asOf: string; records: DealRecord[] };

/** 物件の市区町村のコード（政令市は住所の区で選ぶ）。データの無い市区町村は undefined */
export function dealCity(codes: string[], address: string, cities = DEALS_DATA.cities): string | undefined {
  const a = address.normalize("NFKC").replace(/\s/g, "");
  const hits = codes.filter((c) => cities[c]);
  return hits.find((c) => a.startsWith(cities[c].normalize("NFKC").replace(/\s/g, ""))) ?? (hits.length === 1 ? hits[0] : undefined);
}

const KANJI: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10" };

/**
 * 「神南一丁目」「神南１丁目」→「神南」、「大字指扇」→「指扇」、「大津町字五浦」→「大津町五浦」（地区名と町名を比べる形）。
 * 不動産情報ライブラリの地区名は「大字」が付くことが多く、国土地理院の町名には付かない。ヶ・ヵは「ケ」にそろえる。
 * 丁目を外すと空になる町（「八丁目」）はそのまま
 */
export function townKey(name: string): string {
  const s = name
    .normalize("NFKC")
    .replace(/\s/g, "")
    .replace(/^大字/, "")
    .replace(/^字/, "")
    .replace(/([町村])字/, "$1")
    .replace(/[ヶヵ]/g, "ケ");
  const noChome = s.replace(/[0-9一二三四五六七八九十]+丁目$/, "");
  return (noChome || s).replace(/[一二三四五六七八九十]/g, (c) => KANJI[c] ?? c);
}

/**
 * 地区名が町名より粗いか：「磯原町」と町「磯原町磯原」（町のあとに小字）、「下妻」と町「下妻乙」（甲乙丙丁・いろはの1字）。
 * 「本町」と「本町田」のような別の町は同じと見ない
 */
function coarserThan(district: string, town: string): boolean {
  if (district.length < 2 || district === town || !town.startsWith(district)) return false;
  const rest = town.slice(district.length);
  return /^[甲乙丙丁戊いろはにほへとイロハニホヘト]$/.test(rest) || (/[町村]$/.test(district) && rest.length >= 2);
}

/** 同じ町（地区）の事例。町名が無い・合わなければ空。ぴったりの地区名が無ければ、町名より粗い地区名（coarserThan）で */
export function dealsInTown(records: DealRecord[], town: string): DealRecord[] {
  const key = townKey(town);
  if (!key) return [];
  const exact = records.filter((r) => r.d && townKey(r.d) === key);
  if (exact.length) return exact;
  return records.filter((r) => r.d && coarserThan(townKey(r.d), key));
}

/**
 * 面積の欄の上限の印。不動産情報ライブラリは大きな土地の面積を数で出さず、宅地の「2,000㎡以上」を 9999、
 * 農地・林地の「5,000㎡以上」を 8888 で返す（延床面積の 9999 も「2,000㎡以上」、間口の 9999.9 は「50m以上」）。
 * 数のまま出すと「9,999㎡」の土地に見えるので、文字で出す
 */
export function areaCap(a: number | undefined): string | undefined {
  if (a === 9999) return "2,000㎡以上";
  if (a === 8888) return "5,000㎡以上";
  return undefined;
}

/** 数として使える面積（上限の印は除く） */
export const areaOf = (r: DealRecord): number | undefined => (r.a !== undefined && r.a > 0 && !areaCap(r.a) ? r.a : undefined);

/** m² 単価。土地は単価の欄、無ければ総額 ÷ 面積（中古マンションは専有面積あたり）。面積が上限の印なら出さない */
export function unitPrice(r: DealRecord): number | undefined {
  if (r.u) return r.u;
  const a = areaOf(r);
  if (a && (r.t.includes("土地") && !r.t.includes("建物") ? true : r.t.includes("マンション"))) return Math.round(r.p / a);
  return undefined;
}

export function median(v: number[]): number | undefined {
  if (!v.length) return undefined;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export type DealKind = "land" | "house" | "mansion" | "other";

/** 種類のまとまり（土地・土地と建物・マンション・そのほか） */
export function dealKind(t: string): DealKind {
  if (t.includes("マンション")) return "mansion";
  if (t.includes("土地と建物")) return "house";
  if (t.includes("土地")) return "land";
  return "other";
}

export const DEAL_KIND_LABEL: Record<DealKind, string> = { land: "土地", house: "土地と建物", mansion: "マンション", other: "そのほか" };

/** 件数と、土地・マンションの m² 単価の中央値 */
export function dealSummary(records: DealRecord[]): { count: number; land: DealMedian; mansion: DealMedian } {
  return { count: records.length, land: unitMedian(records.filter((r) => dealKind(r.t) === "land")), mansion: unitMedian(records.filter((r) => dealKind(r.t) === "mansion")) };
}

/** m² 単価の中央値と、それが1件の事例の単価の欄の値そのものか（exact。総額÷面積・2件の間の値なら false：画面では「約」と上から3けた） */
export type DealMedian = { v?: number; exact: boolean };

function unitMedian(records: DealRecord[]): DealMedian {
  const s = records.flatMap((r) => {
    const v = unitPrice(r);
    return v === undefined ? [] : [{ v, given: !!r.u }];
  });
  if (!s.length) return { exact: false };
  s.sort((a, b) => a.v - b.v);
  const m = Math.floor(s.length / 2);
  if (s.length % 2) return { v: s[m].v, exact: s[m].given };
  // 件数が偶数なら真ん中の2件の間。2件が同じ値で、どちらかが単価の欄の値なら、その値そのもの
  const [a, b] = [s[m - 1], s[m]];
  return a.v === b.v ? { v: a.v, exact: a.given || b.given } : { v: Math.round((a.v + b.v) / 2), exact: false };
}

/**
 * 取引の総額（公表された値なので丸めない。lib/roadmap/land-price.ts の manExact と同じ書き方）：
 * 「6,800万円」「7.6万円」「1.25億円」「1.2345億円」、1万未満は「3,000円」
 * （前は万に丸めていて、76,000 円が「8万円」、1万未満が「0万円」になっていた。確かめ直し 7 の MED-B）
 */
export function totalText(yen: number): string {
  const v = Math.round(yen);
  return `${v >= 1e8 ? manExact(v, 8, "億") : manExact(v)}円`;
}

/** ブラウザで市区町村のファイルを読む（無ければ null） */
export async function loadDeals(code: string, base = DEALS_DATA.url): Promise<DealFile | null> {
  if (!base) return null;
  // 市区町村のファイルは大きいことがあるので、応答の無い時間を長めに待つ（lib/net.ts）。無い（404）ときは null
  return netJson<DealFile>(`${base.replace(/\/$/, "")}/${dealFile(code)}.json`, { source: FROM.store, accept: [404], timeoutMs: 30_000 });
}
