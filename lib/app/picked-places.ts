// 地図で選び直した物件の場所を、端末に覚える。
// 住所・地番で調べて「町の中心」「街区の代表点」「地番が見つからない」「住所が見つからない」になったとき、営業の方が
// その画面から地図で場所を選んだら、入れた住所・地番とその場所を覚えておき、次に同じ住所・地番を入れたら、すぐその場所を出す
// （配達の記録と同じ考え方）。顧客物件の住所なので、MICHILU のサーバーには送らず、端末の localStorage にだけ置く。
// 使えない端末（プライベートブラウズなど）では、覚えずに今までどおり動く。
// 2026-11-28：住所が番地・号まで見つかっていて、地点だけが建物からずれているとき（前の道路の筆に乗る・街区の代表点）も、
// 「場所を直す」で近くを選び直したら覚える。そのときは見つかった住所も一緒に覚え、物件の住所として出し続ける
// （前は、選び直すと住所が町名までになり、同じ住所を調べるたびに道路の筆に戻っていた）。PC とスマホで同じ
import { matchedNumbers, placeSuffix } from "../roadmap/geocode";
import type { LookupResult } from "../roadmap";
import type { HistoryItem } from "../history";
import { roadLikeLot } from "../roadmap/parcel";

export type PickedPlace = {
  /** 入れた住所・地番（覚えたときの書き方。画面に出す） */
  q: string;
  lat: number;
  lng: number;
  /** 覚えた時刻（ミリ秒） */
  at: number;
  /**
   * 住所検索で見つかった住所（番地・号まで）。同じ町の近くを選び直したときだけ覚える（その場所を、この住所の物件として出す）。
   * 町の中心・見つからない住所から選んだ場所には無い（確かめられていない住所を、正確な住所のように見せない）
   */
  address?: string;
};

export const PICKED_KEY = "michilu:picked-places";
/** 覚えておく数（古いものから消える）。1件 100 バイトほど */
export const PICKED_MAX = 300;

/**
 * 同じ住所・地番かどうかを比べるための形。全角・半角、空白、ハイフンのような記号の違いをそろえる
 * （長音「ー」は町名にも使うのでそろえない）
 */
export function placeKey(q: string): string {
  return q
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[‐-―−﹣－]/g, "-")
    .trim();
}

function load(): PickedPlace[] {
  try {
    const raw = localStorage.getItem(PICKED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? list
          .filter((p): p is PickedPlace => !!p && typeof p.q === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Number.isFinite(p.at))
          .map((p) => ({ q: p.q, lat: p.lat, lng: p.lng, at: p.at, ...(typeof p.address === "string" && p.address ? { address: p.address } : {}) }))
      : [];
  } catch {
    return [];
  }
}

function save(list: PickedPlace[]): void {
  try {
    if (list.length) localStorage.setItem(PICKED_KEY, JSON.stringify(list.slice(0, PICKED_MAX)));
    else localStorage.removeItem(PICKED_KEY);
  } catch {
    // 保存できない端末では覚えない
  }
}

/** 前に地図で選んだ場所（無ければ undefined） */
export function recallPlace(q: string): PickedPlace | undefined {
  const k = placeKey(q);
  return k ? load().find((p) => placeKey(p.q) === k) : undefined;
}

/**
 * 入れた住所・地番の場所として覚える（同じ住所・地番は新しい場所に置き換え、先頭に置く）。
 * address：住所検索で見つかった住所（その場所を、この住所の物件として出し続けるとき）。
 * 端末に保存できなかったとき（プライベートブラウズなど）は undefined（画面で「覚えました」と言わないように）
 */
export function rememberPlace(q: string, lat: number, lng: number, at: number = Date.now(), address?: string): PickedPlace | undefined {
  const k = placeKey(q);
  if (!k || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  const item: PickedPlace = { q, lat, lng, at, ...(address ? { address } : {}) };
  save([item, ...load().filter((p) => placeKey(p.q) !== k)]);
  const stored = recallPlace(q);
  return stored && stored.at === at && stored.lat === lat && stored.lng === lng ? item : undefined;
}

/** 覚えた場所を消す */
export function forgetPlace(q: string): void {
  const k = placeKey(q);
  save(load().filter((p) => placeKey(p.q) !== k));
}

/**
 * 調べた結果が、物件の場所としては確かでないか（ここから地図で選んだら覚える）：
 * 住所が見つからない・町の中心・番や番地の代表点・地番で探して筆が見つからない
 */
export function needsPick(result: LookupResult, query: string): boolean {
  if (result.status === "not_found") return true;
  if (result.status !== "ok" || result.picked) return false;
  if (result.parcel) return false;
  if (result.parcelMiss) return true;
  return placeSuffix(result, query) !== "";
}

/** 地図で選び直した地点を「同じ物件の場所の直し」とみなす距離（m）。これより遠くは、別の場所として調べる */
export const FIX_RADIUS_M = 300;

/** 「場所の直し」の元：いま出している、入れた住所・地番 q の結果。ここから地図で選んだ地点を、q の場所として覚えるかを決める */
export type FixBase = {
  q: string;
  /** 場所が確かでない結果（needsPick）：どこを選んでも q の場所として覚える（181 のとおり） */
  loose: boolean;
  /** 見つかった住所（番地・号まで見つかったときだけ）。同じ町の近くを選んだら、物件の住所として残す */
  address?: string;
  /** 結果の地点と町（近さと、同じ町かを見る）。住所が見つからなかったときは無い */
  at?: { lat: number; lng: number; town: string };
  /** 結果の地点が、物件の場所の手がかりにならない（町の中心・入れた町が見つからず別の町を出している）。遠くを選んでも q の物件として出す */
  vague?: true;
};

/**
 * いま出している結果から、「場所の直し」の元を作る。place：覚えた場所（で出している・として覚えた）ときの、その住所・地番。
 * 地番で探して見つかった筆・ふつうに地図で選んだ地点・未対応の市町村は、元にならない（そこから選んだ地点は別の場所）
 */
export function fixBaseOf(query: string, result: LookupResult, place?: { q: string; address?: string }): FixBase | undefined {
  if (result.status === "not_found") return placeKey(query) ? { q: query, loose: true } : undefined;
  if (result.status !== "ok") return undefined;
  const at = { lat: result.lat, lng: result.lng, town: result.town };
  // 前に選び直した場所を出しているとき：もう一度直せば、同じ住所・地番の場所として覚え直す
  if (result.picked) return place ? { q: place.q, loose: false, ...(place.address ? { address: place.address } : {}), at } : undefined;
  if (result.parcel || !placeKey(query)) return undefined;
  // 入れた町が見つからず別の町を出しているとき・町の中心のときは、住所として残さない
  const address = !result.miss && !result.approximate && matchedNumbers(result.matchedAddress).length > 0 ? result.matchedAddress : undefined;
  return { q: query, loose: needsPick(result, query), ...(address ? { address } : {}), at, ...(result.miss || result.approximate ? { vague: true as const } : {}) };
}

/** 2 地点の距離（m。近い 2 点なので平面で足りる） */
function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  return Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));
}

/**
 * 地図で選んだ地点を、入れた住所・地番の場所として覚えてよいか。道路・水路（地番の無い筆）の上の地点は、物件の土地になることが
 * 無いので覚えない（画面は直しとして出し、注意と「場所を直す」が出る。読み込み直すと、住所・地番の結果に戻る）。
 * 地番の付いた大きな筆（隣地が多い）は、学校・団地など本当に物件のことがあるので、ここでは止めない（結果の画面に注意と「この筆で進める」）
 */
export const keepablePoint = (r: { parcel?: { chibanRaw: string } }): boolean => !(r.parcel && roadLikeLot({ kind: "picked", chibanRaw: r.parcel.chibanRaw, neighbors: 0 }));

/** 「場所を直す」の地図を、動かさずに確定したとみなす距離（m）。指が触れた程度のずれは、動かしたことにしない */
export const UNMOVED_M = 2;

/**
 * 場所を直す地図で、元の地点から動かさずに確定したか。直しではないので、調べ直さず、覚えない
 * （住所の地点が道路の筆の上のとき、そのままの点が「直した場所」になり、次からは住所検索をせずにその点が出ていた）
 */
export const unmovedPlace = (from: { lat: number; lng: number }, to: { lat: number; lng: number }): boolean => metersBetween(from, to) <= UNMOVED_M;

/**
 * 地図で選んだ地点（point。町は国土地理院の逆ジオコーダ）を、いま出している住所・地番（base）の「場所の直し」とするか。
 * 直しなら、覚える住所・地番 q と、物件の住所として残す住所（address）を返す。
 * gesture：場所を直す操作で選んだ（物件のピンを動かした・「場所を直す」を押してから選んだ・スマホの「場所を直す」の地図で選んだ）。
 * 住所の地点が道路らしい筆の上、というだけでは直しとしない（近くの別の建物を「ここで調べる」で見ただけで、その建物がこの住所の物件に
 * なってしまうため）。
 * 住所を残すのは、この操作で、同じ町の FIX_RADIUS_M 以内を選んだときだけ（地図のほかの所をクリックして調べるのは、隣の物件など
 * 別の土地のことがある。その土地に前の住所を付けない）。場所の確かな結果は、そのときだけ直しとする。
 * 場所が確かでない結果からは、どこを選んでも覚える（181 のとおり。住所は、上の条件のときだけ残す）。
 * apart：覚えるだけで、q の物件としては出さない（検索欄・履歴・URL は選んだ地点のもの）。街区・番地の代表点は、物件のおおよその
 * 場所は分かっているので、別の町や FIX_RADIUS_M より遠くを選んだら別の土地のことがある（900m 先の家が、入れた住所の行になっていた）。
 * 住所が見つからない・町の中心（手がかりが無い）から選んだ地点は、どこでも q の物件として出す
 */
export function placeFix(base: FixBase | undefined, point: { lat: number; lng: number; town: string }, gesture: boolean): { q: string; address?: string; apart?: true } | undefined {
  if (!base) return undefined;
  const near = !!base.at && base.at.town === point.town && metersBetween(base.at, point) <= FIX_RADIUS_M;
  if (!base.loose && !(gesture && near)) return undefined;
  const apart = !!base.at && !base.vague && !near;
  return { q: base.q, ...(base.address && near && gesture ? { address: base.address } : {}), ...(apart ? { apart: true as const } : {}) };
}

/**
 * ふつうに地図で選んだ地点か（履歴・お気に入り・比較に、座標で残す）。入れた住所・地番の場所として出している地点
 * （場所の直し・覚えた場所。query が入れた住所・地番のまま）は、その住所・地番で残す（開くと、覚えた場所で出る）
 */
export const plainPoint = (query: string, r: { picked?: true; addressKept?: true; matchedAddress: string }): boolean => !!r.picked && !r.addressKept && query === r.matchedAddress;

/**
 * 履歴・お気に入り・比較の行に持たせる、直した場所（入れた住所・地番の場所として出している地点のときだけ。ふつうに地図で選んだ地点は
 * 座標の行なので要らない）。覚えた場所が端末から消えても（履歴を全部消した・別の端末で読み込んだ）、行を開けば直した場所が出る
 */
export function placeOf(query: string, r: { picked?: true; addressKept?: true; matchedAddress: string; lat: number; lng: number }): HistoryItem["place"] {
  if (!r.picked || plainPoint(query, r)) return undefined;
  return { ll: [r.lat, r.lng], ...(r.addressKept ? { matched: r.matchedAddress } : {}) };
}

/**
 * 住所・地番 q の覚えた場所。無ければ、開いた行（履歴・お気に入り・比較）が持っている直した場所（seed）を覚え直して返す
 * （保存できない端末でも、その場所は返す）。覚えた場所があれば、そちらを使う（あとから直した場所が勝つ）。
 * 行の場所が壊れていれば undefined（住所・地番で探す）
 */
export function recallOrSeed(q: string, seed?: { ll: [number, number]; matched?: string; at: number }): PickedPlace | undefined {
  const saved = recallPlace(q);
  if (saved || !seed) return saved;
  const [lat, lng] = Array.isArray(seed.ll) ? seed.ll : [Number.NaN, Number.NaN];
  if (!placeKey(q) || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  const at = Number.isFinite(seed.at) ? seed.at : Date.now();
  const address = typeof seed.matched === "string" && seed.matched ? seed.matched : undefined;
  return rememberPlace(q, lat, lng, at, address) ?? { q, lat, lng, at, ...(address ? { address } : {}) };
}

/** 画面の短い日付（「11月21日」） */
export const placeDate = (at: number) => {
  const d = new Date(at);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

/** 覚えた場所を全部消す（「履歴を全部消す」で一緒に消す） */
export function clearPlaces(): void {
  try {
    localStorage.removeItem(PICKED_KEY);
  } catch {
    // 消せない端末では何もしない
  }
}
