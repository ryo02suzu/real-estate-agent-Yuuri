// 地図で選び直した物件の場所を、端末に覚える。
// 住所・地番で調べて「町の中心」「街区の代表点」「地番が見つからない」「住所が見つからない」になったとき、営業の方が
// その画面から地図で場所を選んだら、入れた住所・地番とその場所を覚えておき、次に同じ住所・地番を入れたら、すぐその場所を出す
// （配達の記録と同じ考え方）。顧客物件の住所なので、MICHILU のサーバーには送らず、端末の localStorage にだけ置く。
// 使えない端末（プライベートブラウズなど）では、覚えずに今までどおり動く。
// 2026-11-28：住所が番地・号まで見つかっていて、地点だけが建物からずれているとき（前の道路の筆に乗る・街区の代表点）も、
// 「場所を直す」で近くを選び直したら覚える。そのときは見つかった住所も一緒に覚え、物件の住所として出し続ける
// （前は、選び直すと住所が町名までになり、同じ住所を調べるたびに道路の筆に戻っていた）。PC とスマホで同じ
// 2026-11-29：選んだ地点が別の市区町村のとき・街区や番地の代表点から別の町や遠くを選んだときは、入れた住所・地番の場所として
// 覚えない（別の物件のことがある。placeFix）。前に覚えたものは、そのまま
import { matchedNumbers, placeSuffix } from "../roadmap/geocode";
import type { LookupResult } from "../roadmap";
import type { HistoryItem } from "../history";
import { roadLikeLot } from "../roadmap/parcel";
import { PREF_HEAD } from "../roadmap/dept";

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

/** 書き出し：覚えた場所の全部（新しい順） */
export const exportPlaces = (): PickedPlace[] => load();

/** 読み込む場所の範囲（日本を広めに囲む。沖ノ鳥島・南鳥島・与那国島・択捉島も入る） */
export const PLACE_BOX = { latMin: 20, latMax: 46, lngMin: 122, lngMax: 154 } as const;
/** 読み込む場所の、覚えた時刻のいちばん前（これより前は MICHILU が無い） */
export const PLACE_SINCE = Date.UTC(2020, 0, 1);
/** 覚えた時刻が今より先でも読み込む幅（端末の時計のずれ） */
export const PLACE_AHEAD_MS = 24 * 60 * 60 * 1000;

/**
 * 読み込んでよい場所か：日本の範囲の中で、覚えた時刻が 2020 年より後・今から 1 日より先でない。手で書き換えたファイルで、
 * 覚えた場所が日本の外になったり、ありえない時刻で新しい方として残ったりしないように（確かめ 8 の L6）
 */
export function plausiblePlace(lat: number, lng: number, at: number, now: number): boolean {
  return lat >= PLACE_BOX.latMin && lat <= PLACE_BOX.latMax && lng >= PLACE_BOX.lngMin && lng <= PLACE_BOX.lngMax && at >= PLACE_SINCE && at <= now + PLACE_AHEAD_MS;
}

/**
 * 読み込むファイルの 1 件が、読み込める場所か（住所・地番と緯度・経度・時刻がそろい、plausiblePlace）。
 * 読み込む前の「地図で直した場所 N件」（lib/backup.ts の bundleSummary）も同じ決まりで数え、読み込まない分を数えない
 */
export function importablePlace(p: unknown, now: number): p is PickedPlace {
  const x = p as Partial<PickedPlace> | null;
  if (!x || typeof x.q !== "string" || !placeKey(x.q) || !Number.isFinite(x.lat) || !Number.isFinite(x.lng) || !Number.isFinite(x.at)) return false;
  return plausiblePlace(x.lat as number, x.lng as number, x.at as number, now);
}

/**
 * 読み込み：覚えていない住所・地番の場所を足す（同じ住所・地番は、新しく覚えた方を残す）。新しい順に並べ直し、上限まで。足した数を返す。
 * 日本の外・ありえない時刻の場所は読み込まない（importablePlace）
 */
export function mergePlaces(list: unknown, now: number = Date.now()): number {
  if (!Array.isArray(list)) return 0;
  const mine = load();
  const byKey = new Map(mine.map((p) => [placeKey(p.q), p]));
  let added = 0;
  for (const p of list as Partial<PickedPlace>[]) {
    if (!importablePlace(p, now)) continue;
    const k = placeKey(p.q);
    const have = byKey.get(k);
    if (have && have.at >= p.at) continue;
    byKey.set(k, { q: p.q.slice(0, 200), lat: p.lat as number, lng: p.lng as number, at: p.at as number, ...(typeof p.address === "string" && p.address ? { address: p.address.slice(0, 200) } : {}) });
    added++;
  }
  if (added) save([...byKey.values()].sort((a, b) => b.at - a.at));
  return added;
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

/** 市区町村（都道府県と名前。政令市は市。lib/roadmap/municipalities.ts の Municipality） */
type Muni = { pref: string; name: string };

/** 「場所の直し」の元：いま出している、入れた住所・地番 q の結果。ここから地図で選んだ地点を、q の場所として覚えるかを決める */
export type FixBase = {
  q: string;
  /** 場所が確かでない結果（needsPick）：場所を直す操作でなくても、同じ市区町村の地点を q の場所として覚える（181 のとおり。代表点は近くだけ） */
  loose: boolean;
  /** 見つかった住所（番地・号まで見つかったときだけ）。同じ町の近くを選んだら、物件の住所として残す */
  address?: string;
  /** 結果の地点と町（近さと、同じ町かを見る）。住所が見つからなかったときは無い */
  at?: { lat: number; lng: number; town: string };
  /** 結果の市区町村。住所が見つからなかったときは無い（入れた住所・地番に書いた市区町村と比べる） */
  muni?: Muni;
  /** 結果の地点が、物件の場所の手がかりにならない（町の中心・入れた町が見つからず別の町を出している）。同じ市区町村なら、遠くを選んでも q の物件として出す */
  vague?: true;
};

/**
 * いま出している結果から、「場所の直し」の元を作る。place：覚えた場所（で出している・として覚えた）ときの、その住所・地番。
 * 地番で探して見つかった筆・ふつうに地図で選んだ地点・未対応の市町村は、元にならない（そこから選んだ地点は別の場所）
 */
export function fixBaseOf(query: string, result: LookupResult, place?: { q: string; address?: string }): FixBase | undefined {
  // 入力が足りない（数字だけ・都道府県だけ・市区町村だけ）ときは、選んだ地点をその字の場所として覚えない（物件の名前になっていない。COPY-14）
  if (result.status === "not_found") return placeKey(query) && !result.reason ? { q: query, loose: true } : undefined;
  if (result.status !== "ok") return undefined;
  const at = { lat: result.lat, lng: result.lng, town: result.town };
  const muni = { pref: result.municipality.pref, name: result.municipality.name };
  // 前に選び直した場所を出しているとき：もう一度直せば、同じ住所・地番の場所として覚え直す
  if (result.picked) return place ? { q: place.q, loose: false, ...(place.address ? { address: place.address } : {}), at, muni } : undefined;
  if (result.parcel || !placeKey(query)) return undefined;
  // 入れた町が見つからず別の町を出しているとき・町の中心のときは、住所として残さない
  const address = !result.miss && !result.approximate && matchedNumbers(result.matchedAddress).length > 0 ? result.matchedAddress : undefined;
  return { q: query, loose: needsPick(result, query), ...(address ? { address } : {}), at, muni, ...(result.miss || result.approximate ? { vague: true as const } : {}) };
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

const sameMuni = (a: Muni, b: Muni) => a.pref === b.pref && a.name === b.name;

/**
 * 入れた住所・地番 q が、その市区町村の住所か（住所が見つからなかったときに、選んだ地点が同じ市区町村かを見る）。
 * 都道府県（書いてあれば同じ都道府県）と郡のあとが、市区町村の名前で始まるとき（「千葉市中央区…」は東京都の「中央区」ではない）
 */
function namesMuni(q: string, m: Muni): boolean {
  const key = (s: string) => placeKey(s).replace(/[ヶヵ]/g, "ケ");
  let s = key(q).replace(/^地番:?/, "");
  const pref = s.match(PREF_HEAD)?.[1];
  if (pref) {
    if (pref !== m.pref) return false;
    s = s.slice(pref.length);
  }
  const name = key(m.name);
  return s.startsWith(name) || s.replace(/^[^郡]{1,5}郡/, "").startsWith(name);
}

/**
 * 地図で選んだ地点（point。町と市区町村は国土地理院の逆ジオコーダ）を、いま出している住所・地番（base）の「場所の直し」とするか。
 * 直しなら、覚える住所・地番 q と、物件の住所として残す住所（address）を返す。直しでなければ undefined（別の地点として調べる：
 * 検索欄・履歴・URL は選んだ地点のもの。入れた住所の場所として覚えない）。
 * gesture：場所を直す操作で選んだ（物件のピンを動かした・「場所を直す」を押してから選んだ・スマホの「場所を直す」の地図で選んだ）。
 * - 別の市区町村の地点は、直しとしない（別の物件。住所が見つからなかったときは、入れた住所・地番に書いた市区町村と比べる）
 * - 場所の確かな住所（覚えた場所で出しているときも）は、場所を直す操作で、同じ町の FIX_RADIUS_M 以内を選んだときだけ
 *   （住所の地点が道路らしい筆の上、というだけでは直しとしない。近くの別の建物を「ここで調べる」で見ただけで、その建物がこの住所の
 *   物件になってしまう）
 * - 街区・番地の代表点（番地の点が出ている、筆の見つからない地番も）は、同じ町の FIX_RADIUS_M 以内だけ（物件のおおよその場所は
 *   分かっている。別の町・遠くは別の土地のことがある：900m 先の家・40km 先の別の区が、入れた住所の場所として覚えられていた）
 * - 住所が見つからない・町の中心・別の町を出している結果（場所の手がかりが無い）からは、同じ市区町村ならどこを選んでも（181 のとおり。
 *   町の広い所もあるので、距離では切らない）
 * 住所を残すのは、場所を直す操作で、同じ町の FIX_RADIUS_M 以内を選んだときだけ（地図のほかの所をクリックして調べるのは、隣の物件など
 * 別の土地のことがある。その土地に前の住所を付けない）
 */
export function placeFix(base: FixBase | undefined, point: { lat: number; lng: number; town: string; muni: Muni }, gesture: boolean): { q: string; address?: string } | undefined {
  if (!base) return undefined;
  if (!(base.muni ? sameMuni(base.muni, point.muni) : namesMuni(base.q, point.muni))) return undefined;
  const near = !!base.at && base.at.town === point.town && metersBetween(base.at, point) <= FIX_RADIUS_M;
  if (base.loose ? !!base.at && !base.vague && !near : !(gesture && near)) return undefined;
  return { q: base.q, ...(base.address && near && gesture ? { address: base.address } : {}) };
}

/**
 * 地図で選んだ地点の結果（picked。lookupPoint の結果）が、選んだときに出していた結果（cur）の、入れた住所・地番の「場所の直し」か
 * （app/page.tsx の run。fixBaseOf と placeFix）。cur.fix：覚えた場所・直した場所で出しているときの、その住所・地番と残した住所。
 * 直しとするのは、物件の画面になる地点だけ（未対応の地点を、この住所・地番の場所として覚えない）
 */
export function pickFix(cur: { query: string; result: LookupResult; fix?: { q: string; address?: string } } | null | undefined, picked: LookupResult, gesture: boolean): { q: string; address?: string } | undefined {
  if (!cur || picked.status !== "ok") return undefined;
  return placeFix(fixBaseOf(cur.query, cur.result, cur.fix), { lat: picked.lat, lng: picked.lng, town: picked.town, muni: picked.municipality }, gesture);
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
export function placeOf(query: string, r: { picked?: true; addressKept?: true; matchedAddress: string; lat: number; lng: number }, at?: number): HistoryItem["place"] {
  if (!r.picked || plainPoint(query, r)) return undefined;
  // at：地図で選んだ日時（覚えた場所の日時。分かるときだけ。行から開いたときの「前に地図で選んだ場所（11月21日）」に出す）
  return { ll: [r.lat, r.lng], ...(r.addressKept ? { matched: r.matchedAddress } : {}), ...(typeof at === "number" && Number.isFinite(at) ? { at } : {}) };
}

/** 覚えた場所か、行が持っていた直した場所。行の場所で、選んだ日時が分からないときは at が無い */
export type RecalledPlace = Omit<PickedPlace, "at"> & { at?: number };

/**
 * 住所・地番 q の覚えた場所。無ければ、開いた行（履歴・お気に入り・比較）が持っている直した場所（seed）を返す。
 * 行の場所は端末に覚え直さない（その行で出すだけ）：取り消した直しが、お気に入りを開いただけで、入れて調べたときにも
 * 戻ってきていた。覚えた場所があれば、そちらを使う（あとから直した場所が勝つ）。行の場所が壊れていれば undefined（住所・地番で探す）
 */
export function recallOrSeed(q: string, seed?: { ll: [number, number]; matched?: string; at?: number }): RecalledPlace | undefined {
  const saved = recallPlace(q);
  if (saved || !seed) return saved;
  const [lat, lng] = Array.isArray(seed.ll) ? seed.ll : [Number.NaN, Number.NaN];
  if (!placeKey(q) || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  // 選んだ日時は、行に残っていれば。無ければ付けない（前は行の日時を使い、「前に地図で選んだ場所（…）」が行を開いた日・お気に入りに入れた日になっていた）
  const at = typeof seed.at === "number" && Number.isFinite(seed.at) ? seed.at : undefined;
  const address = typeof seed.matched === "string" && seed.matched ? seed.matched : undefined;
  return { q, lat, lng, ...(at !== undefined ? { at } : {}), ...(address ? { address } : {}) };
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
