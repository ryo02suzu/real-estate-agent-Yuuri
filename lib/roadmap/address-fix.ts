// 住所の書き間違いを直して、その土地を出す（Google の「次の検索結果を表示しています」と同じ考え方）。
// 国土地理院の住所検索は名前を文字どおりに照合するため、「宇都宮南大通り」（市が抜け）・「南大道り」（漢字の誤字）・
// 「髙田馬場」（旧字）・「横浜市中区みなとみらい」（区の違い）・「大宮市」（合併前の市の名前）・「宇津宮市」（市の名前の誤字）では、
// 町・市の中心や、別の県の似た名前に当たる。関東の市区町村の名前と、国土地理院が返した正式な町名に合わせて探し直し
// （最大4回）、入れた住所をより細かく説明できたときだけ使う。何をどう直したか（「南大道り」→「南大通り」）を返して画面に小さく出す。
// 直しきれずに別の町に当たったときも、そのことを返す（黙って別の町を出さない）。住所は国土地理院の API にだけ送る。
// 都道府県のあとに市区町村を書かずに町名から入れた住所（「東京都渋谷2-6-12」「東京都丸の内1-9-1」）も、同じ都道府県の中の
// その町を探して出す（fixOmittedMunicipality。同じ町名が2つ以上の市区町村にあれば選んでもらう）
import { MUNI_CODES } from "./muni-codes";
import { newForm } from "./old-kanji";
import { CHIWARI, JO, SEN, addressNumbers, chiwariDigits, geocodeCandidates, joDigits, senDigits, subAreaForm, subAreaMatched, type GeocodeResult } from "./geocode";

type Muni = { pref: string; name: string; city: string; ward?: string };

/** 国土地理院の住所を、都道府県・市区町村・町名・番地に分けたもの */
export type Official = { pref: string; muni: string; city: string; ward?: string; town: string; num: string };

/** 直して出したことの説明（「南大道り」→「南大通り」）。query は直して探した住所（無ければ国土地理院が自分で読み替えた） */
export type AddressFix = { input: string; query?: string; from: string; to: string };

/** 入れた町名が見つからず、別の町（kind: town）か市区町村の中心（kind: city）を出している */
export type AddressMiss = { typed: string; found: string; kind: "town" | "city" };

const PREF = /^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/;
/** 番地の始まり（数字か「一丁目」） */
const NUM = /[0-9]|[一二三四五六七八九十]+丁目/;
/**
 * 番地の始まりの位置。「第13地割」の番号（岩手県などの大字の区分け）と、北海道の「北1条西」「7条通」の条の番号・「士幌西2線」の線の番号は
 * 町名の一部なので飛ばす。
 * その部分を同じ長さの字に置き換えてから探すので、位置はもとの文字列のまま
 */
const numAt = (s: string) =>
  s
    .replace(CHIWARI, (m) => "地".repeat(m.length))
    .replace(JO, (m) => "条".repeat(m.length))
    .replace(SEN, (m) => "線".repeat(m.length))
    .search(NUM);

/** 対応している市区町村（政令市は「横浜市西区」と「横浜市」の両方）。長い名前から順に */
const MUNIS: Muni[] = (() => {
  const out: Muni[] = [];
  const cities = new Set<string>();
  for (const [pref, codes] of Object.entries(MUNI_CODES)) {
    for (const raw of Object.values(codes)) {
      const [city, ward] = raw.trim().split(/\s+/);
      out.push(ward ? { pref, name: city + ward, city, ward } : { pref, name: city, city });
      if (ward && !cities.has(pref + city)) {
        cities.add(pref + city);
        out.push({ pref, name: city, city });
      }
    }
  }
  return out.sort((a, b) => b.name.length - a.name.length);
})();

export { newForm };
/** 名前を比べるときの形：ヶ・ケ・ヵ・が、竜・龍を同じに（1字ずつの置き換えなので、長さは変わらない） */
const vary = (s: string) => newForm(s).replace(/[ヶヵケが]/g, "ケ").replace(/竜/g, "龍");
/**
 * 町名を比べるときの形：vary に加えて「大字」を外し、地割・条の番号を数字にそろえる（岩手県などの「大字南矢幅第13地割」は、
 * 国土地理院が「大字南矢幅第十三地割」と大字つき・漢数字で返す。北海道の「北1条西」は「北一条西」、「士幌西2線」は「士幌西二線」と返す）。
 * 長さが変わるので、比べるときだけに使う
 */
const townForm = (s: string) => senDigits(joDigits(chiwariDigits(vary(s.normalize("NFKC"))))).replace(/大字/g, "");
/** 町名の書き方の揺れ（送り仮名の「り」、「ノ」「ヶ」「ッ」など）を除いた形。「南大通」と「南大通り」を同じと見る */
const loose = (s: string) => townForm(s).replace(/[りリのノケ之ッツ]/g, "");

/** 2つの文字列の違いの数（1字の足す・消す・置き換えを1と数える） */
export function editDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length];
}

/** 町名の違いをいくつまで「書き間違い」と見るか（2字の町は同じでないとだめ。3〜5字は1字、6字以上は2字まで） */
function allowance(a: string, b: string): number {
  const n = Math.min([...loose(a)].length, [...loose(b)].length);
  return n >= 6 ? 2 : n >= 3 ? 1 : 0;
}

/** 地割の番号が違う（「第13地割」と「第12地割」は1字違いでも別の場所なので、書き間違いと見ない）。loose の形どうしで比べる */
const otherChiwari = (a: string, b: string) => {
  const no = (s: string) => s.match(/(\d+)地割/)?.[1];
  return !!no(a) && !!no(b) && no(a) !== no(b);
};

/**
 * 条・丁目の町名（北海道の「北1条西」「7条通」「宮の森1条」）か。条の番号と向き（東西南北）の1字違いは別の町
 * （「北1条西」と「北2条西」「北1条東」「南1条西」）なので、書き間違いと見ない。loose の形で見る
 */
const hasJo = (s: string) => /\d+条/.test(s);

/** 入れた町名と正式な町名が、書き間違い・書き方違いの範囲で同じか（途中まで入れた「南大」→「南大通り」も同じと見る） */
export function similarTown(typed: string, official: string): boolean {
  const a = loose(typed);
  const b = loose(official);
  if (a === b) return true;
  if (otherChiwari(a, b)) return false;
  if (hasJo(a) && hasJo(b)) return false;
  if ([...a].length >= 2 && b.startsWith(a)) return true;
  return editDistance(a, b) <= allowance(typed, official);
}

/** 入れた住所を、都道府県・場所（市区町村と町名。空白・郡・大字を除く）・番地に分ける */
export function typedParts(input: string): { pref: string; place: string; num: string } {
  let s = input.normalize("NFKC").replace(/^〒?\s*\d{3}-?\d{4}\s*/, "").trim();
  const pref = s.match(PREF)?.[1] ?? "";
  s = s.slice(pref.length);
  const at = numAt(s);
  let place = (at < 0 ? s : s.slice(0, at)).replace(/\s+/g, "").replace(/大字/g, "");
  // 「西多摩郡瑞穂町」の郡（国土地理院の住所に郡は無い）
  const county = place.match(/^(.{1,4}?郡)(.+)$/);
  if (county && MUNIS.some((m) => county[2].startsWith(m.name))) place = county[2];
  return { pref, place, num: at < 0 ? "" : s.slice(at).trim() };
}

/** 国土地理院の住所（「栃木県宇都宮市南大通り一丁目２番３号」）を分ける。都道府県で始まらない（施設の名前など）なら null */
export function splitOfficial(address: string): Official | null {
  const s = address.normalize("NFKC").replace(/\s+/g, "");
  const pref = s.match(PREF)?.[1];
  if (!pref) return null;
  const rest = s.slice(pref.length);
  const m = MUNIS.find((x) => x.pref === pref && rest.startsWith(x.name));
  // 関東の外は名前の表が無いので、最初の「市・区・町・村」まで
  const muni = m?.name ?? rest.match(/^.+?[市区町村]/)?.[0] ?? "";
  const after = rest.slice(muni.length);
  const at = numAt(after);
  return { pref, muni, city: m?.city ?? muni, ward: m?.ward, town: at < 0 ? after : after.slice(0, at), num: at < 0 ? "" : after.slice(at) };
}

/** head で始まるなら、その後ろ（ヶ・ケ、旧字の違いは同じと見る） */
const after = (s: string, head: string) => (head && vary(s).startsWith(vary(head)) ? s.slice(head.length) : null);

/**
 * 入れた場所から、市区町村を外した町名。市区町村の書き方が分からなければ null。
 * 「宇都宮市南大通り」「宇都宮南大通り」（市が抜け）「横浜市中区みなとみらい」（政令市の別の区）「大宮区桜木町」（市を省いた）
 * 「日野本町」（市を書かずに町名だけ。町名が市の名前で始まる）。読み方が2つ以上あれば、正式な町名にいちばん近い読み方
 */
function townOf(place: string, off: Official): string | null {
  const wards = MUNIS.filter((m) => m.pref === off.pref && m.city === off.city && m.ward).map((m) => m.ward!);
  const dropWard = (r: string) => {
    const w = wards.find((x) => after(r, x) !== null);
    return w ? r.slice(w.length) : r;
  };
  const options: string[] = [];
  const full = after(place, off.muni);
  if (full !== null) options.push(full);
  if (off.ward) {
    const city = after(place, off.city);
    if (city !== null) options.push(dropWard(city));
    const ward = after(place, off.ward);
    if (ward !== null) options.push(ward);
  }
  const stem = off.city.slice(0, -1);
  if ([...stem].length >= 2) {
    const r = after(place, stem);
    if (r && !/^[市区町村]/.test(r)) options.push(dropWard(r));
  }
  // 市区町村を書かずに町名から（「市」「区」が無い）
  if (!/[市区]/.test(place)) options.push(place);
  if (!options.length) return null;
  if (!off.town) return options[0];
  const gap = (x: string) => editDistance(loose(x), loose(off.town));
  return options.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}

/** 入れた市区町村（関東の名前で、はっきり書いてあるとき）。分からなければ空 */
function typedMunis(query: string): Muni[] {
  const t = typedParts(query);
  const hit = MUNIS.filter((m) => (!t.pref || m.pref === t.pref) && t.place.startsWith(m.name));
  return hit.length ? hit.filter((m) => m.name.length === hit[0].name.length) : [];
}

/**
 * 市区町村の名前の書き間違いを直した住所（直す所が無ければ null）：
 * 「市・区」が抜けた（宇都宮南大通り → 宇都宮市南大通り、横浜西区 → 横浜市西区）、合併前の市の名前（大宮市 → さいたま市大宮区）、
 * 1字違い（宇津宮市 → 宇都宮市）。どれも対応している市区町村の名前で1つに決まるときだけ
 */
export function fixMunicipality(query: string): string | null {
  const t = typedParts(query);
  if (!t.place) return null;
  const pool = t.pref ? MUNIS.filter((m) => m.pref === t.pref) : MUNIS;
  if (pool.some((m) => t.place.startsWith(m.name))) return null;
  const out = new Set<string>();
  for (const m of pool) {
    const stem = m.city.slice(0, -1);
    if (!stem || !t.place.startsWith(stem)) continue;
    const rest = t.place.slice(stem.length);
    // 1字の名前（堺市・津市）は、続きがその市の区の名前（「堺堺区南瓦町」）のときだけ（「堺町」「津田」などの町名と区別できないので）
    if ([...stem].length < 2 && !(m.ward && rest.startsWith(m.ward))) continue;
    // 「中央区」と「中央市」のように、続く字が別の名前の終わりなら別の市区町村
    if (rest && !/^[市区町村郡]/.test(rest)) out.add(m.city + rest);
  }
  const old = t.place.match(/^(.{2,4}?)市(.+)$/);
  if (!out.size && old) for (const m of pool) if (m.ward && m.ward.slice(0, -1) === old[1]) out.add(m.name + old[2]);
  const tok = t.place.match(/^(.{2,5}?[市区町村])(.+)$/);
  if (!out.size && tok && [...tok[1]].length >= 3) {
    for (const m of pool) if (!m.ward && m.city.length === tok[1].length && editDistance(newForm(tok[1]), m.city) === 1) out.add(m.city + tok[2]);
  }
  // 同じ頭の市町村が2つ以上（横浜市と青森県の横浜町）なら、続きが区の名前まで合うもの（横浜市西区）を選ぶ
  const ward = [...out].filter((c) => MUNIS.some((m) => m.ward && c.startsWith(m.name)));
  const pick = out.size === 1 ? [...out] : ward.length === 1 ? ward : [];
  return pick.length === 1 ? `${t.pref}${pick[0]}${t.num}` : null;
}

/**
 * 町名の書き間違いを直した住所。国土地理院が町までしか一致しなかったとき、返した町名の候補（入れた町名と頭がそろう町）から、
 * 書き間違いの範囲で近いものを選ぶ。近さが同じ町が2つ以上なら、選んでもらう（choices）
 */
export function fixTown(query: string, cands: GeocodeResult[]): { query: string } | { choices: GeocodeResult[] } | null {
  const off = cands[0] && splitOfficial(cands[0].matchedAddress);
  if (!off || !off.town || off.num) return null;
  const t = typedParts(query);
  const typed = townOf(t.place, off);
  if (!typed || typed === off.town) return null;
  const towns = new Map<string, GeocodeResult>();
  for (const c of cands) {
    const o = splitOfficial(c.matchedAddress);
    if (o && o.pref === off.pref && o.muni === off.muni && o.town && !o.num && !towns.has(o.town)) towns.set(o.town, c);
  }
  const near = [...towns.keys()]
    .map((town) => ({ town, d: editDistance(loose(typed), loose(town)) }))
    .filter((x) => x.d <= allowance(typed, x.town) && !otherChiwari(loose(typed), loose(x.town)));
  if (!near.length) return null;
  const best = Math.min(...near.map((x) => x.d));
  const top = near.filter((x) => x.d === best);
  const q = (town: string) => `${off.pref}${off.muni}${town}${t.num}`;
  if (top.length > 1) return { choices: top.map((x) => ({ ...towns.get(x.town)!, matchedAddress: q(x.town) })) };
  return { query: q(top[0].town) };
}

/**
 * 政令市で、入れた区に町が無く区（市）までしか一致しなかったとき、町名だけで探して同じ市の中の区を選ぶ
 * （「横浜市中区みなとみらい」→ 西区。区が2つ以上に分かれるなら直さない）
 */
async function fixWard(query: string, cands: GeocodeResult[], search: (q: string) => Promise<GeocodeResult[]>) {
  const off = cands[0] && splitOfficial(cands[0].matchedAddress);
  if (!off || off.town || !MUNIS.some((m) => m.pref === off.pref && m.city === off.city && m.ward)) return null;
  const t = typedParts(query);
  const town = townOf(t.place, off);
  if (!town) return null;
  const got = (await search(`${town}${t.num}`)).filter((g) => {
    const o = splitOfficial(g.matchedAddress);
    return !!o && o.pref === off.pref && o.city === off.city && !!o.ward && !!o.town;
  });
  const wards = new Set(got.map((g) => splitOfficial(g.matchedAddress)!.muni));
  if (wards.size !== 1) return null;
  const o = splitOfficial(got[0].matchedAddress)!;
  return { query: `${o.pref}${o.muni}${town}${t.num}`, candidates: got };
}

/** 町名が同じか（書き方の揺れと、終わりの「町」の有り無しだけを同じと見る。1字違いの別の町は同じと見ない） */
const sameNameTown = (typed: string, official: string) => {
  const a = loose(typed);
  const b = loose(official);
  return a === b || a === `${b}町` || b === `${a}町`;
};

/**
 * 都道府県のあとに、市区町村を書かずに町名から入れた（「東京都渋谷2-6-12」「東京都丸の内1-9-1」「千葉県柏1-1-1」）とき。
 * 国土地理院の住所検索は、名前の頭が合う市区町村（渋谷区・柏市）か都道府県にしか当たらず、その中心（区役所・県庁のあたり）を返す。
 * (1) 当たった市区町村に同じ名前の町があるか（「渋谷区渋谷」「柏市柏」「港区港南」）と、(2) 都道府県を外した町名と番地で
 * 見つかる同じ都道府県の町（「北区豊島」）を探す。(2) は番地・号までぴったり持つ町しか返らないので、まだ全部の番号が
 * 合っていなければ、(3) 最後の番号（号・枝番）を外してもう一度探す（「丸の内1-9」→「千代田区丸の内一丁目９番」）。
 * 番号のいちばん合う町を使い、同じだけ合う町が2つ以上の市区町村にある（「新宿3-1-1」は新宿区と葛飾区）なら選んでもらう（choices）。
 * 番号の食い違う町・名前の違う町は使わない。国土地理院への問い合わせは3回まで（search が回数を数える）
 */
async function fixOmittedMunicipality(
  query: string,
  cands: GeocodeResult[],
  search: (q: string) => Promise<GeocodeResult[]>,
): Promise<{ query: string; candidates: GeocodeResult[] } | { choices: GeocodeResult[]; omitted: true } | null> {
  const off = cands[0] && splitOfficial(cands[0].matchedAddress);
  // 旧字（「髙輪」）は今の字にして探す（国土地理院は名前を文字どおりに照合する）
  const t = typedParts(newForm(query));
  if (!off || !t.pref || !t.place || off.pref !== t.pref || typedMunis(query).length) return null;
  // 市区町村の中の町まで当たっているなら触らない（町名の書き間違いは fixTown）
  if (off.muni && off.town) return null;
  const want = addressNumbers(t.num).slice(0, 3);
  // 番地が無く、市区町村の名前だけを入れた（「東京都渋谷」は渋谷区、「東京都日の出」は日の出町）ときも触らない
  if (!want.length && (off.muni || sameNameTown(t.place, off.town))) return null;
  // 「市川」「区界」のように「市」「区」の字が入る町名は townOf で読めないので、入れた場所の名前をそのまま町名として探す
  const town = (off.muni ? townOf(t.place, off) : null) ?? t.place;
  // 市区町村＋町ごとに、番号のいちばん合う候補（k = 合った番号の数）
  const best = new Map<string, { c: GeocodeResult; o: Official; k: number }>();
  const add = (list: GeocodeResult[], least: number) => {
    for (const c of list) {
      const o = splitOfficial(c.matchedAddress);
      if (!o || o.pref !== t.pref || !o.muni || !o.town || !sameNameTown(town, o.town)) continue;
      const got = addressNumbers(o.num);
      if (got.length < least || got.length > want.length || got.some((n, i) => n !== want[i])) continue;
      const key = `${o.muni}|${o.town}`;
      const had = best.get(key);
      if (!had || had.k < got.length) best.set(key, { c, o, k: got.length });
    }
  };
  const top = () => Math.max(-1, ...[...best.values()].map((x) => x.k));
  const find = (q: string) => search(q).catch(() => []);
  // (1) は当たった市区町村の中なので、番地が無く町まででも使う（市区町村の中心よりは近い）。(2)(3) は番号が1つは合うこと
  if (off.muni) add(await find(`${off.pref}${off.muni}${town}${t.num}`), 0);
  add(await find(`${town}${want.join("-")}`), want.length ? 1 : 0);
  if (want.length >= 2 && top() < want.length) add(await find(`${town}${want.slice(0, -1).join("-")}`), 1);
  if (!best.size) return null;
  const hits = [...best.values()].filter((x) => x.k === top());
  const q = (o: Official) => `${o.pref}${o.muni}${o.town}${t.num}`;
  if (hits.length > 1) return { choices: hits.map((x) => ({ ...x.c, matchedAddress: q(x.o) })), omitted: true };
  return { query: q(hits[0].o), candidates: [hits[0].c] };
}

/**
 * 入れた場所が見つかっていない：都道府県のあとに入れた市区町村・町名がどれも見つからず、都道府県の代表の地点（県庁のあたり）や、
 * 名前の頭が似ているだけの別の町村（「東京都日本橋1-4-1」に、日の出町を指す「東京都日の出」）が返った。
 * そこを物件の場所として出さないために使う。「東京都」「東京都日の出」のように、入れたとおりの場所が返ったときは当てはまらない
 */
export function placeNotFound(input: string, matched: string): boolean {
  const off = splitOfficial(matched);
  const t = typedParts(input);
  if (!off || off.muni || !t.pref || !t.place) return false;
  return !(off.town && sameNameTown(t.place, off.town));
}

/**
 * 番地・地番の数字だけで、市区町村も町名も無い入力（「1-2-3」「２－３」「地番 391-3」）。国土地理院に聞くと、遠くの町に当てて
 * しまう（「1-2-3」が京都市伏見区の町の中心になった。COPY-14）ので、聞かずに「足りない」と返す
 */
export function numbersOnly(input: string): boolean {
  const s = input.normalize("NFKC").replace(/^〒?\s*\d{3}-?\d{4}/, "").replace(/^\s*地番\s*/, "");
  return /^[\d\s\-‐‑–—−―ー－の番地号丁目〇一二三四五六七八九十百千]*$/.test(s);
}

/**
 * 都道府県だけ・市区町村だけの入力（「東京都」「渋谷区」「横浜市中区」）で、国土地理院も都道府県・市区町村にしか当たらなかった。
 * そこ（県庁・区役所のあたり）を物件の場所として出さず、足りない所を言う（前は「（町の中心）」の物件の画面を出した。COPY-14）。
 * 返すのは、足りないもの（pref：市区町村から、muni：町名から）と、地図で選ぶ画面に出す名前
 */
export function onlyArea(input: string, matched: string): { reason: "pref" | "muni"; name: string } | null {
  const t = typedParts(input);
  if (t.num) return null;
  if (!t.place) return t.pref ? { reason: "pref", name: t.pref } : null;
  const off = splitOfficial(matched);
  if (!off || !off.muni || off.town || off.num) return null;
  // 「渋谷区」「横浜市中区」、市・区・町・村を書かない「川越」
  const p = vary(t.place);
  const same = [off.muni, off.city].some((n) => n && (p === vary(n) || (vary(n).startsWith(p) && vary(n).length === p.length + 1 && /[市区町村]$/.test(n))));
  return same ? { reason: "muni", name: off.muni } : null;
}

/**
 * 結果が入れた住所をどこまで説明できているか：0 = 別の市区町村・住所でない、1 = 市区町村まで（町が見つからない）、
 * 2 = 別の町、3 = 入れた町（書き方違いを含む）、そのあと番地の数が1つ合うごとに +2
 */
function quality(query: string, r: GeocodeResult | undefined, intended: Muni[]): number {
  const off = r && splitOfficial(r.matchedAddress);
  if (!off) return 0;
  if (intended.length && !intended.some((m) => off.muni === m.name || (!m.ward && off.city === m.city))) return 0;
  const t = typedParts(query);
  const town = townOf(t.place, off);
  if (!off.town) return town ? 1 : 3;
  if (town && !similarTown(town, off.town)) return 2;
  const want = addressNumbers(t.num).slice(0, 3);
  const got = addressNumbers(off.num);
  let k = 0;
  while (k < want.length && got[k] === want[k]) k++;
  return 3 + 2 * k;
}

/**
 * 書き間違いを直して探し直す。直さなくてよい（番地まで合っている・直す所が無い）なら null。
 * query：直して探した住所、candidates：その結果。choices：近い名前の町が2つ以上あって決められない（選んでもらう）
 */
export async function correctAddress(
  input: string,
  first: GeocodeResult[],
  search: (q: string) => Promise<GeocodeResult[]> = geocodeCandidates,
  maxCalls = 4,
): Promise<{ query: string; candidates: GeocodeResult[] } | { choices: GeocodeResult[]; omitted?: true } | null> {
  const q0 = input.normalize("NFKC").replace(/\s+/g, " ").trim();
  // 施設の名前などに当たった（住所の形でない）ときは触らない
  if (first[0] && !splitOfficial(first[0].matchedAddress)) return null;
  const muniFix = fixMunicipality(q0);
  const full = 3 + 2 * Math.min(addressNumbers(typedParts(q0).num).length, 3);
  let cur = { q: q0, cands: first, score: quality(q0, first[0], typedMunis(muniFix ?? q0)) };
  const tried = new Set([q0]);
  let calls = 0;
  const take = (q: string, cands: GeocodeResult[]) => {
    const score = quality(q, cands[0], typedMunis(q));
    // 入れた町まで説明できて、前より細かいときだけ使う（市区町村の中心だけ・別の町なら使わない）
    if (score >= 3 && score > cur.score) cur = { q, cands, score };
  };
  const attempt = async (q: string | null) => {
    if (!q || tried.has(q) || calls >= maxCalls || cur.score >= full) return;
    tried.add(q);
    calls++;
    // 探し直しが通信で失敗しても、最初の結果は出す（直せなかっただけ）
    take(q, await search(q).catch(() => []));
  };
  await attempt(muniFix);
  const old = newForm(cur.q);
  await attempt(old === cur.q ? null : old);
  // 市区町村を書かずに町名から入れた住所（市区町村・都道府県にしか当たっていないときだけ。問い合わせは残りの回数まで）
  if (cur.score < full && calls < maxCalls) {
    const o = await fixOmittedMunicipality(cur.q, cur.cands, (q) => (calls >= maxCalls ? Promise.resolve([]) : (calls++, search(q))));
    if (o && "choices" in o) return o;
    if (o) take(o.query, o.candidates);
  }
  if (cur.score < full) {
    const t = fixTown(cur.q, cur.cands);
    if (t && "choices" in t) return { choices: t.choices };
    await attempt(t?.query ?? null);
  }
  if (cur.score < full && calls < maxCalls) {
    calls++;
    const w = await fixWard(cur.q, cur.cands, search).catch(() => null);
    if (w) take(w.query, w.candidates);
  }
  return cur.q === q0 ? null : { query: cur.q, candidates: cur.cands };
}

/** 直したことを短く：同じ市区町村の名前は外す（「宇都宮市南大道り」→「南大道り」と「南大通り」） */
function fixLabel(place: string, off: Official): { from: string; to: string } {
  const full = after(place, off.muni);
  if (full !== null) return { from: full, to: off.town };
  if (off.ward) {
    const city = after(place, off.city);
    if (city !== null) return { from: city, to: off.ward + off.town };
    const ward = after(place, off.ward);
    if (ward !== null) return { from: ward, to: off.town };
  }
  return { from: place, to: off.muni + off.town };
}

/**
 * 入れた住所と、出す住所の違いを説明する。直して出したなら fix（「南大道り」→「南大通り」）、
 * 入れた町名が見つからず別の町・市区町村の中心なら miss。同じ（都道府県・市を省いただけ、大字・小字の有り無し）なら null。
 * used は直して探した住所（このときは必ず fix を返す）
 */
export function describeMatch(input: string, matched: string, used?: string): { fix?: { from: string; to: string }; miss?: AddressMiss } | null {
  const off = splitOfficial(matched);
  if (!off) return null;
  // 小字のあとに大字の区分の字を書いた地番（「八街字北中道ほ224番12」）を、国土地理院の区分の町（「八街ほ」）に当てたのは、直したのではない
  const sub = subAreaForm(input);
  if (!used && sub && subAreaMatched(sub.town, matched)) return null;
  const t = typedParts(input);
  // 市区町村のすぐ後ろに書いた「字」（北海道・沖縄などの「士幌町字士幌西2線」「久米島町字比嘉」）は町名の印で、その後ろが町名（小字ではない）
  const ownAza = !off.town.includes("字") && (after(t.place, off.muni) ?? "").startsWith("字");
  // 小字（「下奈良字東原」の「字東原」、京都府などの「伊佐津小字ミゾクロ西」の「小字ミゾクロ西」）は国土地理院の住所に無いので外して比べる
  const place = off.town.includes("字") ? t.place : (ownAza ? off.muni + after(t.place, off.muni)!.slice(1) : t.place).replace(/(.)小?字[^字]+$/, "$1");
  if (!place) return null;
  const official = off.muni + off.town;
  // 国土地理院は小字の「字」を書かずに名前だけ残すことがある（「高善寺字大川鉢」→「高善寺大川鉢」）
  const plain = t.place.replace(/(.)字/g, "$1");
  if (!used && (townForm(official).endsWith(townForm(place)) || townForm(official).endsWith(townForm(plain)))) return null;
  // 京都府などは「大字植田小字堂ケ島」「字伊佐津」と書き、国土地理院は「大字植田堂ケ島」「伊佐津」と「小字」「字」を書かない。
  // 「字」「小字」の印の有り無しだけの違いは、同じ町（別の町に当たったとは言わない）
  const bare = (x: string) => townForm(x).replace(/小?字/g, "");
  if (!used && bare(official).endsWith(bare(place))) return null;
  if (used) return { fix: fixLabel(place, off) };
  const town = townOf(place, off);
  if (!off.town) return town ? { miss: { typed: town, found: off.muni, kind: "city" } } : null;
  if (town === null) return null;
  if (!similarTown(town, off.town)) {
    // 「南大通り○○マンション」のように、正式な町名のあとに建物名などが続くだけなら言わない
    if (townForm(town).startsWith(townForm(off.town)) && !t.num) return null;
    return { miss: { typed: town, found: off.town, kind: "town" } };
  }
  return { fix: fixLabel(place, off) };
}

/**
 * 入れた町名が見つからなかった（miss）とき、見つかった所が物件とは別の場所か。別の場所なら、物件の場所として出さない
 * （地球から降りる演出がそこへ寄り、別の場所の用途地域・ハザード・地番を出してしまう。2026-11-16 の総点検：南国市「大ソネ」→ 12.7km 先の
 * 「大改野」、つくば市「さくらの森」→ 5.1km 先の市の中心）。
 * - 市区町村の中心（kind: city）は別の場所
 * - 入れた町名が、見つかった町名の続き（小字「茂福字坪ノ内」→「茂福」、地割「上舘第15地割」→「上舘」、区分の字「貝田ソ」→「貝田」、
 *   字の印の無い小字「大島町馬場尻」→「大島町」）なら同じ町（町の代表点を、町までの一致として出す）。ただし続きが「◯◯町」「◯◯村」なら
 *   別の町の名前（「千住朝日町」→「千住」）
 * - 入れた町名が読み取れない（空）ときは、今までどおり出す
 */
export function missIsElsewhere(miss: AddressMiss): boolean {
  if (miss.kind === "city") return true;
  // 比べる形：字体・送り仮名の揺れをそろえ、「大字」と、頭の「字」「小字」を外す
  const form = (x: string) => loose(x).replace(/^小?字/, "");
  const a = form(miss.typed);
  const b = form(miss.found);
  if (!a || !b) return false;
  // 「字」「小字」の印と地割の番号を外して同じなら同じ町（「植田小字堂ケ島」と「植田堂ケ島」、地割の番号違いは地番の地図で確かめる）
  const core = (x: string) => x.replace(/小?字/g, "").replace(/第?\d+地割/g, "");
  if (core(a) === core(b)) return false;
  if (a.startsWith(b)) return /[町村]$/.test(a.slice(b.length)) && !/^小?字/.test(a.slice(b.length));
  // 入れた町名が見つかった町名の頭（「士幌西」→「士幌西二線」）
  if (b.startsWith(a)) return false;
  return true;
}

/**
 * 入れた町名が見つからず別の町に当たったときに、選んでもらう候補：国土地理院が返した同じ市区町村の町（番地までの一致は除く）ごとに、
 * 入れた住所の町名だけを置き換えた住所（「南国市大ソネ字永道甲1519番13」→「南国市大埆字永道甲1519番13」）。6つまで
 */
export function missChoices(input: string, miss: AddressMiss, candidates: GeocodeResult[]): GeocodeResult[] {
  const off = candidates[0] && splitOfficial(candidates[0].matchedAddress);
  if (!off || miss.kind !== "town") return [];
  const q = input.normalize("NFKC").replace(/\s+/g, "");
  const t = typedParts(q);
  // 入れた町名の場所：市区町村の名前の後ろから探す（「大島町大島123」の町名の「大島」を、市区町村の名前の中で見つけない）
  const mi = q.indexOf(off.muni);
  const at = q.indexOf(miss.typed, mi >= 0 ? mi + off.muni.length : 0);
  const out = new Map<string, GeocodeResult>();
  for (const c of candidates) {
    const o = splitOfficial(c.matchedAddress);
    if (!o || o.pref !== off.pref || o.muni !== off.muni || !o.town) continue;
    // 町名を置き換えられなければ、市区町村・町名・番地を並べ直す
    const address = at >= 0 ? `${q.slice(0, at)}${o.town}${q.slice(at + miss.typed.length)}` : `${o.pref}${o.muni}${o.town}${t.num}`;
    if (!out.has(o.town)) out.set(o.town, { ...c, matchedAddress: address });
  }
  return [...out.values()].slice(0, 6);
}

/** to の1字ずつが、from から変わった字か（直した字を目立たせる。共通の並び（LCS）に無い字が変わった字） */
export function changedMarks(from: string, to: string): boolean[] {
  const a = [...from];
  const b = [...to];
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const marks = new Array<boolean>(b.length).fill(true);
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      marks[j] = false;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return marks;
}
