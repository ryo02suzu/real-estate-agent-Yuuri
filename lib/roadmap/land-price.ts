// 物件の近くの地価公示（標準地・1月1日時点）と都道府県地価調査（基準地・7月1日時点）。
// 国土数値情報の地点をタイル（scripts/land-price/build.py。z13 で全地点）にしたものから、物件のまわりのタイルだけを読み、近い順に並べる。
// 標準地・基準地は「その地域で標準的な土地」の価格で、物件そのものの価格ではない（画面・共有の文面でもそう添える）
import type { LngLat } from "./parcel";

/** 地点を全部持つタイルのズーム */
export const LAND_PRICE_ZOOM = 13;

export type LandPriceKind = "公示" | "調査";
export type LandUsage = "住宅地" | "商業地" | "工業地" | "宅地見込地";

export type LandPricePoint = {
  /** 地価公示（標準地）か都道府県地価調査（基準地）か */
  kind: LandPriceKind;
  /** 標準地番号・基準地番号（「千代田5-1」「千代田(都)-3」） */
  no: string;
  point: LngLat;
  /** 円/㎡ */
  price: number;
  /** 対前年変動率（%）。新しく選ばれた地点などは無し */
  change?: number;
  usage: LandUsage;
  /** 価格の年（地価公示は1月1日、地価調査は7月1日の時点） */
  year: number;
  /** 所在及び地番 */
  address?: string;
  /** 住居表示（町名から） */
  jukyo?: string;
  /** 地積（m²） */
  area?: number;
  /** 利用の現況（「住宅」「店舗、事務所」） */
  use?: string;
  /** 建物の構造（SRC・RC・S・W など） */
  structure?: string;
  above?: number;
  below?: number;
  /** 前面道路（種類・方位・幅員 m） */
  roadType?: string;
  roadDir?: string;
  roadWidth?: number;
  /** 周辺の土地の利用の状況 */
  env?: string;
  station?: string;
  /** 最寄り駅までの道路距離（m）。駅のすぐ近くの地点は、距離ではなく stationNear の区分で入る */
  stationM?: number;
  /** 駅のすぐ近くの地点の区分（国のデータの書き方のまま。「近接」「接面」「駅前広場接面」） */
  stationNear?: StationNear;
  /** 用途地域（「1低専」「商業」）・防火・区域区分・建蔽率・容積率 */
  zone?: string;
  fire?: string;
  plan?: string;
  bcr?: number;
  far?: number;
  /** 価格の推移（古い順。調べていない年は無し） */
  history: { year: number; price: number }[];
};

/** 駅のすぐ近くの地点の区分（地価公示は「交通施設との近接状況」、地価調査は距離の欄の印：駅接面 0・駅近接 1） */
export type StationNear = "近接" | "接面" | "駅前広場接面";

/** タイル (x, y)（z13）の地点。タイルが無ければ null（関東の外） */
export type LandPriceSource = { tile(x: number, y: number): Promise<LandPricePoint[] | null> };

export type LandPriceHit = LandPricePoint & {
  /** 物件からの距離（m） */
  distance: number;
  /** 物件から見た向き（「北東」） */
  bearing: string;
};

const M_PER_DEG_LAT = 110_950;
const DIRS = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];

/** 地点 a から b への距離（m）と8方位 */
function offset(a: LngLat, b: LngLat): { distance: number; bearing: string } {
  const ex = (b[0] - a[0]) * M_PER_DEG_LAT * Math.cos((a[1] * Math.PI) / 180);
  const ny = (b[1] - a[1]) * M_PER_DEG_LAT;
  const deg = ((Math.atan2(ex, ny) * 180) / Math.PI + 360) % 360;
  return { distance: Math.hypot(ex, ny), bearing: DIRS[Math.round(deg / 45) % 8] };
}

function tileOf(lat: number, lng: number, z: number): [number, number] {
  const n = 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return [Math.floor(((lng + 180) / 360) * n), Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)];
}

/**
 * 物件の近くの地点を近い順に。物件のタイルとまわりの8枚（z13。1枚が約4km 四方）を読む。
 * 地価公示と地価調査が同じ地点（共通地点）は両方出す（時点が半年違う）。関東の外は空
 */
export async function nearestLandPrices(
  lat: number,
  lng: number,
  source: LandPriceSource,
  { count = 5, maxM = 3000 }: { count?: number; maxM?: number } = {},
): Promise<LandPriceHit[]> {
  const [x, y] = tileOf(lat, lng, LAND_PRICE_ZOOM);
  const jobs: Promise<LandPricePoint[] | null>[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) jobs.push(source.tile(x + dx, y + dy));
  // タイルの境目の近くの地点は、隣のタイルにも入っている（タイルの縁の余白）。同じ地点は1つに
  const points = new Map<string, LandPricePoint>();
  for (const p of (await Promise.all(jobs)).flatMap((t) => t ?? [])) points.set(`${p.kind}|${p.no}`, p);
  return [...points.values()]
    .map((p) => ({ ...p, ...offset([lng, lat], p.point) }))
    .filter((h) => h.distance <= maxM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count);
}

// ---- 画面に出す文字 ----

/** 上から3けたに丸める（取引の総額÷面積のように、元の値より細かい桁を出さないため）。「2,333,333」→「2,330,000」 */
export function round3(v: number): number {
  if (!(v > 0)) return v;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 2);
  return Math.round(v / step) * step;
}

/**
 * 1万以上を万で（区切り付き）。小数は要るだけ書き、終わりの 0 は書かない（丸めない）：39,600 →「3.96万」、1,235,000 →「123.5万」、3,140,000 →「314万」、8,350 →「8,350」。
 * 取引の総額の 1億以上は digits = 8・unit =「億」で同じに書く（lib/roadmap/deals.ts の totalText）
 */
export function manExact(v: number, digits = 4, unit = "万"): string {
  if (v < 10 ** digits) return v.toLocaleString("ja-JP");
  const s = String(v);
  const frac = s.slice(-digits).replace(/0+$/, "");
  return `${Number(s.slice(0, -digits)).toLocaleString("ja-JP")}${frac ? `.${frac}` : ""}${unit}`;
}

/** 計算で出した値の数：上から3けたに丸め、3けたを全部書く（終わりの 0 も書く。「約7.00万」「約70.0万」「約233万」「約2,020万」「約8,350」） */
function manApprox(yen: number): string {
  const v = round3(Math.round(yen));
  if (v < 10_000) return v.toLocaleString("ja-JP");
  const man = v / 10_000;
  const d = man < 10 ? 2 : man < 100 ? 1 : 0;
  return `${man.toLocaleString("ja-JP", { minimumFractionDigits: d, maximumFractionDigits: d })}万`;
}

/**
 * ㎡あたりの価格の数の部分（PC・スマホ・書類で同じ書き方。単位は付けない）。
 * 公表された値（地価公示・地価調査の価格、取引の単価の欄）は丸めない：「314万」「33.1万」「3.96万」「123.5万」「8,350」
 * （前は 1万〜100万 を小数1桁の万に丸め、39,600 円が「4万」になっていた。確かめ直し 7 の HIGH-1）。
 * approx（MICHILU が計算で出した値：総額÷面積・平均・中央値）は上から3けた（前の「約」は priceText か呼ぶ側が付ける）
 */
export function priceNum(yen: number, approx = false): string {
  return approx ? manApprox(yen) : manExact(Math.round(yen));
}

/** 計算で出した値を画面に出す数（上から3けた）。坪の目安は、この数から出す（横に並ぶ数と食い違わないように） */
export function approxYen(yen: number): number {
  return round3(Math.round(yen));
}

/** 「441万円/㎡」「45.5万円/㎡」「3.96万円/㎡」「8,350円/㎡」。approx（取引の総額÷面積など計算で出した値）は「約233万円/㎡」 */
export function priceText(yen: number, approx = false): string {
  return `${approx ? "約" : ""}${priceNum(yen, approx)}円/㎡`;
}

/**
 * 坪あたり（1坪 = 400/121 ㎡）。㎡の価格から計算した目安なので「約」を付け、どの桁でも上から3けた以上を書く：
 * 「坪 約62.8万円」「坪 約9.92万円」「坪 約1,038万円」「坪 約2.22億円」「坪 約6,610円」
 * （前は 10万〜100万 を整数の万、1億以上を小数1桁の億にしていて、2けたになっていた。確かめ直し 7 の HIGH-2）
 */
export function tsuboText(yen: number): string {
  const v = (yen * 400) / 121;
  const man = Math.round(v / 1e4);
  if (man >= 100 && man < 10_000) return `坪 約${man.toLocaleString("ja-JP")}万円`;
  if (man < 100) return `坪 約${manApprox(v)}円`;
  return `坪 約${okuApprox(v)}円`;
}

/**
 * 計算で出した 1億以上の値の数：上から3けたの億（「2.22億」「12.3億」「123億」「1,230億」）。桁は丸めたあとの数で決める
 * （999,999,999 は「10.0億」。「10.00億」と 1 けた多くしない）。坪の目安と「地価×地図の面積」（components/app/r-price.tsx の okuText）で同じ
 */
export function okuApprox(yen: number): string {
  const oku = approxYen(yen) / 1e8;
  const d = oku < 10 ? 2 : oku < 100 ? 1 : 0;
  return `${oku.toLocaleString("ja-JP", { minimumFractionDigits: d, maximumFractionDigits: d })}億`;
}

/** 「+3.2%」「-1.0%」「±0%」。前年の価格が無い地点は「新規」 */
export function changeText(change?: number): string {
  if (change === undefined) return "新規";
  if (change === 0) return "±0%";
  return `${change > 0 ? "+" : "-"}${Math.abs(change).toFixed(1)}%`;
}

/** 「地価公示」「地価調査」 */
export function kindText(kind: LandPriceKind): string {
  return kind === "公示" ? "地価公示" : "地価調査";
}

/** 価格の時点（「2026年1月1日時点」） */
export function asOfText(p: Pick<LandPricePoint, "kind" | "year">): string {
  return `${p.year}年${p.kind === "公示" ? 1 : 7}月1日時点`;
}

/** 「約320m」「約1.2km」 */
export function distanceText(m: number): string {
  if (m < 1000) return `約${Math.max(10, Math.round(m / 10) * 10)}m`;
  return `約${(Math.round(m / 100) / 10).toFixed(1)}km`;
}

const STRUCTURES: Record<string, string> = { SRC: "鉄骨鉄筋コンクリート造", RC: "鉄筋コンクリート造", S: "鉄骨造", W: "木造", LS: "軽量鉄骨造", B: "ブロック造" };
const ZONES: Record<string, string> = {
  "1低専": "第一種低層住居専用地域",
  "2低専": "第二種低層住居専用地域",
  "1中専": "第一種中高層住居専用地域",
  "2中専": "第二種中高層住居専用地域",
  "1住居": "第一種住居地域",
  "2住居": "第二種住居地域",
  準住居: "準住居地域",
  田園住: "田園住居地域",
  近商: "近隣商業地域",
  商業: "商業地域",
  準工: "準工業地域",
  工業: "工業地域",
  工専: "工業専用地域",
};
const PLANS: Record<string, string> = { 市街化: "市街化区域", 調区: "市街化調整区域", 非線引: "非線引き都市計画区域", 都計外: "都市計画区域外", 準都計: "準都市計画区域" };

/** 地点の用途地域の略称（「1低専」）→ 正式な名前（「第一種低層住居専用地域」） */
export function zoneName(short?: string): string | undefined {
  return short ? (ZONES[short] ?? short) : undefined;
}

/** 一覧の見出しの1行（「地価公示 千代田-1・住宅地」） */
export function landPriceTitle(p: Pick<LandPricePoint, "kind" | "no" | "usage">): string {
  return `${kindText(p.kind)} ${p.no}・${p.usage}`;
}

/** 1行の要約（共有の文面・地図の吹き出し）。「地価公示 千代田-1（住宅地）441万円/㎡（+11.4%）」 */
export function landPriceSummary(p: Pick<LandPricePoint, "kind" | "no" | "usage" | "price" | "change">): string {
  return `${kindText(p.kind)} ${p.no}（${p.usage}）${priceText(p.price)}（${changeText(p.change)}）`;
}

export type LandPriceRow = { label: string; value: string };

/** 最寄り駅と距離の書き方。「半蔵門（約500m）」「京橋（近接）」。short は一覧の1行用（「最寄り：半蔵門・約500m」「最寄り：京橋・近接」。
 *  前は「半蔵門 500m」で何の距離か分からず（COPY-21）、次の「川越市まで540m」は、駅の名前が市・町・村で終わる所（川越市駅など）で
 *  市までの距離に読めた。確かめ直し 7）。
 *  国のデータでは、すぐ近くの地点は距離ではなく区分（近接・接面・駅前広場接面）で入っているので、その言い方のまま出す。
 *  最寄りが駅ではない地点（鉄道の無い所のバス停・港・国道）もあるので、「駅に近接」とは書かない */
export function stationText(p: Pick<LandPricePoint, "station" | "stationM" | "stationNear">, short = false): string {
  if (!p.station) return "";
  if (p.stationNear) return short ? `最寄り：${p.station}・${p.stationNear === "駅前広場接面" ? "駅前広場に接面" : p.stationNear}` : `${p.station}（${p.stationNear}）`;
  if (p.stationM) return short ? `最寄り：${p.station}・約${p.stationM.toLocaleString("ja-JP")}m` : `${p.station}（約${p.stationM.toLocaleString("ja-JP")}m）`;
  // 区分の入っていない前の版のタイルで、距離が 0 の地価公示の地点（近接か駅前広場接面のどちらか）
  return short ? `最寄り：${p.station}・すぐ近く` : `${p.station}（すぐ近く）`;
}

/**
 * 国のデータの「最寄り駅名」には、鉄道の無い所のバス停・港・インターチェンジ・国道も入っている（国土数値情報の説明は「最寄りの駅名やバス停名等」。
 * 全国 45,822 地点のうち、それらしい名前は 2,063 地点）。その名前の行は、地価公示の項目の名前「交通施設、距離」から「交通施設」と書き、駅と言わない
 * （前は全部「最寄り駅」。確かめ直し 7）。「門司港」「福岡空港」のように駅でもある名前も「交通施設」になるが、それは駅の言い方として誤りではない
 */
const NOT_STATION = /バス|停留所|停$|(港|桟橋)$|フェリー|IC|インター|国道|県道|都道|道道|空港$|BRT|ターミナル$|交通/;
export function stationLabel(name: string): string {
  return NOT_STATION.test(name) ? "交通施設" : "最寄り駅";
}

/** 地点の詳しい行（入っている項目だけ） */
export function landPriceRows(p: LandPricePoint): LandPriceRow[] {
  const rows: LandPriceRow[] = [];
  if (p.address) rows.push({ label: "所在及び地番", value: p.address });
  if (p.jukyo) rows.push({ label: "住居表示", value: p.jukyo });
  if (p.area) rows.push({ label: "地積", value: `${p.area.toLocaleString("ja-JP")}㎡` });
  const floors = [p.above ? `地上${p.above}階` : "", p.below ? `地下${p.below}階` : ""].filter(Boolean).join("・");
  const building = [p.structure && (STRUCTURES[p.structure] ?? p.structure), floors].filter(Boolean).join(" ");
  if (p.use) rows.push({ label: "利用の現況", value: building ? `${p.use}（${building}）` : p.use });
  if (p.roadType || p.roadWidth) rows.push({ label: "前面道路", value: [p.roadDir && `${p.roadDir}側`, p.roadWidth && `幅員${p.roadWidth}m`, p.roadType].filter(Boolean).join("・") });
  if (p.station) rows.push({ label: stationLabel(p.station), value: stationText(p) });
  const plan = [p.zone && (ZONES[p.zone] ?? p.zone), p.bcr && p.far ? `建蔽率${p.bcr}%・容積率${p.far}%` : "", p.fire && (p.fire === "準防" ? "準防火地域" : `${p.fire}地域`), p.plan && PLANS[p.plan] !== "市街化区域" ? (PLANS[p.plan] ?? p.plan) : ""]
    .filter(Boolean)
    .join("・");
  if (plan) rows.push({ label: "法令上の制限", value: plan });
  if (p.env) rows.push({ label: "周辺の状況", value: p.env });
  const hist = p.history.filter((h) => h.price > 0);
  if (hist.length >= 2) rows.push({ label: "価格の推移", value: hist.map((h) => `${h.year}年 ${priceNum(h.price)}円`).join("→") });
  return rows;
}

/** 用途ごとの地図の点の色（凡例と同じ） */
export const LAND_USAGE_COLORS: Record<LandUsage, string> = {
  住宅地: "#3f9b5f",
  商業地: "#d4553f",
  工業地: "#7d7466",
  宅地見込地: "#b08a3e",
};

/** タイルの用途の数字（標準地番号の数字。住宅地は 0）→ 用途 */
export function usageFromCode(u: string): LandUsage {
  return u === "5" ? "商業地" : u === "9" ? "工業地" : u === "3" ? "宅地見込地" : "住宅地";
}
