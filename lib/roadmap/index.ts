import { followLot, type LotFollow } from "./lot-follow";
import { correctAddress, describeMatch, missChoices, missIsElsewhere, numbersOnly, onlyArea, placeNotFound, type AddressFix, type AddressMiss } from "./address-fix";
import { geocodeCandidates, geocoderAlive, GeocoderUnavailable, isApproximate, kyotoChoices, kyotoStreet, kyotoTown, matchedNumbers, needsChoice, numbersAgree, pastedAddress, spokenNumbers, reverseGeocode, streetSide, subAreaDropped, subAreaRequery, withoutNumbers, type GeocodeResult, type ReverseResult } from "./geocode";
import { MUNI_CODES, muniName } from "./muni-codes";
import { PREF_NAME_RE } from "./regions";
import { buildLinks, findMunicipality, resolveContact, type Contact, type Municipality, type ResolvedLink } from "./municipalities";
import { indexHasTown, indexHasTownless, kuikiAllows, kuikiHasSub, kuikiSubLabel, lotHead, normalizeChiban, parcelAt, searchParcel, splitChiban, splitLotHead, townFromAddress, townKey, type Parcel, type ParcelSource } from "./parcel";
import { addressSub, elsewhereLabel, sameTownName, typedChome, type AddressSub, type Elsewhere } from "./parcel-sub";
import { loadParcelIndex, type ParcelIndex } from "./parcel-index";
import { pmtilesParcelSource } from "./parcel-tiles";
import { netErrorOf, type NetError } from "../net";

export * from "./municipalities";
export { geocode, geocodeCandidates, GeocoderUnavailable, isApproximate, ReverseGeocoderUnavailable, needsChoice, pastedAddress, reverseGeocode, type GeocodeResult } from "./geocode";
export { toWebMercator } from "./vendors";
export { changedMarks, type AddressFix, type AddressMiss } from "./address-fix";

/**
 * 町名が見つからなかったとき、地図で場所を選ぶ画面を開く所（分かった市区町村の中心。物件の場所ではない）。
 * name は市区町村の名前（「渋谷区の地図で場所を選ぶ」）、zoom は開くズーム
 */
export type LookupArea = { lat: number; lng: number; name: string; zoom: number };

export type LookupResult =
  | {
      status: "not_found";
      /** 入れた町名が見つからず、市区町村の中心にしか当たらなかった（その中心を物件の場所として出さない） */
      miss?: AddressMiss;
      area?: LookupArea;
      /**
       * 入力が足りない（見つからないのではない）：numbers は番地・地番の数字だけ、pref は都道府県だけ、muni は市区町村だけ。
       * 足りない所を言う（COPY-14）。この結果から地図で選んだ地点は、入れた字の場所として覚えない（物件の名前になっていない）
       */
      reason?: "numbers" | "pref" | "muni";
    } // 住所が見つからない
  | {
      status: "choose";
      candidates: GeocodeResult[];
      /** 書き間違いを直そうとして、近い名前の町が2つ以上あった */
      near?: true;
      /** 市区町村を書かずに町名から入れた住所で、同じ町名が2つ以上の市区町村にあった（「東京都新宿3-1-1」は新宿区と葛飾区） */
      omitted?: true;
      /** 入れた町名が見つからず、名前のつながらない別の町に当たった（その町を物件の場所として出さず、同じ市区町村の町から選んでもらう） */
      miss?: AddressMiss;
      area?: LookupArea;
    } // 同名の場所が複数（都道府県から入れ直すか、候補から選ぶ）
  | { status: "unsupported"; lat: number; lng: number; muniCd: string; matchedAddress: string } // 未対応の市町村
  | {
      status: "ok";
      lat: number;
      lng: number;
      matchedAddress: string;
      town: string;
      /** 番地まで一致せず、町・大字の代表点で表示している */
      approximate: boolean;
      /** 入れた住所の書き間違いを直して出した（「南大道り」→「南大通り」。lib/roadmap/address-fix.ts） */
      fix?: AddressFix;
      /** 入れた町名が見つからず、別の町（または市区町村の中心）を出している */
      miss?: AddressMiss;
      /** 住所ではなく、地図で選んだ地点（matchedAddress は町・大字まで） */
      picked?: true;
      /**
       * 住所で調べた物件の場所を、地図で選び直した（picked と一緒に付く。app/page.tsx・lib/app/picked-places.ts）。
       * matchedAddress は住所検索で見つかった住所のまま（番地・号まで）で、lat・lng・town・parcel は選んだ地点のもの
       */
      addressKept?: true;
      /** 地番で探して見つかった筆（場所はこの筆の中。matchedAddress は町・大字まで）。地図で選んだ地点では、その地点の筆 */
      parcel?: Parcel;
      /** 同じ町に同じ地番の筆がほかにもあった数（小字違いなど） */
      parcelOthers?: number;
      /** ほかの候補（同じ地番の別の筆）。区分の名前（「字羽黒山」。地番区域に書かれていなければ空）と場所 */
      parcelAlts?: { label: string; lat: number; lng: number }[];
      /** 入力の小字・地割などを地図データで確かめられず、同じ地番の筆がほかにもある（どれが入力の土地かは決められない） */
      parcelUnsure?: true;
      /**
       * ついでに探した筆が約 2.5 秒で見つからず、住所の地点の結果を先に出した（筆はまだ探している。key で続きを聞く。lib/roadmap/lot-follow.ts）。
       * chiban は探している地番（入力の番地）
       */
      lotPending?: { chiban: string; key: string };
      /** 地番で探したが見つからなかったときの案内と、枝番違いなどの近い地番 */
      parcelMiss?: {
        chiban: string;
        reason: "not_found" | "no_map" | "error";
        similar: string[];
        /** reason が error のとき、読めなかったわけ（画面の「読み込めませんでした。〈わけ〉」。components/parcel-card.tsx） */
        error?: NetError;
        /** 同じ地番が、入れた小字・地割・丁目とは別の所にあった（その区分の画面での言い方と、その地番を探し直す住所）。別の土地なので当てていない */
        elsewhere?: Elsewhere[];
        /** 同じ地番の筆は見つかったが、入れた町から遠く（3km 超）離れた別の町にあった（地図データの置き間違いのおそれ。場所としては出していない） */
        away?: { lat: number; lng: number; km: number; town: string };
      };
      /**
       * 国土地理院は住居表示（「14番1号」「22番」）として当てたが、入力が登記の書き方（「14番1」）なので地番の筆を出した。
       * その住居表示の住所（別の場所のことがあるので、画面で住居表示として探し直せるようにする）
       */
      jukyoAlt?: string;
      municipality: Municipality;
      links: ResolvedLink[];
      /** その地点の問い合わせ先（政令市は区ごとの窓口） */
      contact?: Contact;
    };

/**
 * 住所を1つ渡すと、その場所の道路図URLと問い合わせ先をまとめて返す。
 * 番地まで見つからない住所（「熊谷市下奈良391番地3」のように地番で書く土地）や、「地番」と書いた入力は、
 * 登記所備付地図の筆を探して、その筆の場所を使う
 */
/**
 * 国土地理院の住所に無い細かい区分（岩手の「第16地割」・小字など）を、地番の地図の区分で確かめて筆を見つけたときは、
 * 「入れた町名が見つからず、名前の近い別の町を出しています」とは言わない（出す場所はその筆で、町の代表点ではない）。
 * 入れた町名が見つかった町の名前の続き（「石鳥谷町好地」＋「第16地割」）で、筆の地番区域にその区分が書かれていて合うときだけ
 */
function withoutVerifiedMiss<T extends { miss?: AddressMiss }>(notes: T, sub: AddressSub | null, kuiki: string, town: string | null): T {
  const m = notes.miss;
  if (!m || m.kind !== "town" || !sub || !town) return notes;
  if (!townKey(m.typed).startsWith(townKey(m.found)) || !kuikiHasSub(kuiki, sub) || !kuikiAllows(kuiki, sub, town)) return notes;
  const rest = { ...notes };
  delete rest.miss;
  return rest;
}

/** 番地まで見つかった住所で、ついでに探す筆を待つ長さ（これを過ぎたら住所の地点を先に出す。MF-09） */
export const LOT_BUDGET_MS = 2500;

/**
 * 町名が見つからなかった住所の、市区町村の中心（地図で場所を選ぶ画面を開く所）。市区町村の中心に当たった（city）ならその点、
 * 別の町に当たった（town）なら、その住所の市区町村までをもう一度聞く（国土地理院へ送るのは、入れた住所に含まれていた市区町村の名前だけ）。
 * 聞けなければ、当たった町の点を少し引いて出す
 */
async function missArea(miss: AddressMiss, geo: GeocodeResult, name: string, search: (q: string) => Promise<GeocodeResult[]>): Promise<LookupArea | null> {
  if (miss.kind === "city") return { lat: geo.lat, lng: geo.lng, name, zoom: 14 };
  const full = geo.matchedAddress.normalize("NFKC");
  const i = full.indexOf(name);
  if (i >= 0) {
    const muni = full.slice(0, i + name.length);
    const hit = (await search(muni).catch(() => []))[0];
    if (hit && hit.matchedAddress.normalize("NFKC") === muni) return { lat: hit.lat, lng: hit.lng, name, zoom: 14 };
  }
  return { lat: geo.lat, lng: geo.lng, name, zoom: 13 };
}

export async function lookup(
  address: string,
  {
    parcels = pmtilesParcelSource,
    exact = false,
    loadIndex = loadParcelIndex,
    signal,
    lotBudgetMs = LOT_BUDGET_MS,
  }: {
    parcels?: ParcelSource;
    /** 書き間違いを直さず、入れたとおりに探す */
    exact?: boolean;
    /** 地番の索引の読み方（試験で差し替える） */
    loadIndex?: (code: string) => Promise<ParcelIndex | null>;
    /** 止める合図（新しい検索に置き換わったら、住所検索・逆ジオコーダの読み込みを止め、先へ進まない） */
    signal?: AbortSignal;
    /** ついでに探す筆を待つ長さ（ミリ秒。過ぎたら住所の地点の結果を先に返す。0 は待ち切る。試験で変える） */
    lotBudgetMs?: number;
  } = {},
): Promise<LookupResult> {
  // 住所検索（止める合図つき）
  const search = (q: string) => geocodeCandidates(q, { signal });
  // 貼り付けた住所の郵便番号・「日本、」・「住所：」などを外す（付いたままだと国土地理院が何も返さない）
  address = spokenNumbers(pastedAddress(address));
  // 番地・地番の数字だけ（「1-2-3」「地番 391-3」）は、国土地理院に聞かない（遠くの町に当たるだけ。COPY-14）
  if (numbersOnly(address)) return { status: "not_found", reason: "numbers" };
  // 「本通14北5-35」（丁目を書かない、通りの北・南に分かれた丁目）を「本通14丁目北5-35」に（南北の取り違えを防ぐ）
  // 京都市の通り名の住所（「上京区下長者町通七本松西入鳳瑞町233番10」）は、通り名を外して町名から探す（別の町に当たるのを防ぐ）。
  // 同じ区に同じ名前の町がある住所は、通り名から決めた町（kyoto）の位置と地番区域で探す
  const kyoto = kyotoTown(streetSide(address));
  // どちらの町か決められない（通り名が無い・括弧の中の通り名が住所に無い）ときは、地番区域の町名（「下丸屋町（河原町通二条）」）から選んでもらう
  const kyotoPick = kyotoChoices(streetSide(address));
  if (kyotoPick) return { status: "choose", candidates: kyotoPick };
  address = kyotoStreet(streetSide(address));
  const chiban = splitChiban(address);
  // 「地番」の語は外して調べる（国土地理院が番地まで持っていれば、その位置から筆を探せる）
  const query = chiban?.explicit ? `${chiban.body}${chiban.chiban}` : address;
  let candidates = await search(query);
  // 小字のあとに大字の区分の字を書いた地番（「八街市八街字北中道ほ224番12」）は、国土地理院の区分の町（「八街ほ」）の形で探し直す
  // （区分の兄弟の町「八街い」に当てない）
  const subArea = await subAreaRequery(query, candidates, search);
  signal?.throwIfAborted();
  if (subArea) candidates = subArea;
  // 書き間違い（市の抜け・町名の誤字・旧字・区の違い・合併前の市の名前）で町・市の中心や別の場所に当たったら、正式な名前で探し直す
  const fixed = exact ? null : await correctAddress(query, candidates, search);
  signal?.throwIfAborted();
  if (fixed && "choices" in fixed) return { status: "choose", candidates: fixed.choices.slice(0, 15), ...(fixed.omitted ? { omitted: true as const } : { near: true as const }) };
  if (fixed) candidates = fixed.candidates;
  if (candidates.length === 0) {
    // 住所検索がどの住所にも0件を返しているとき（障害など）は「見つからない」ではない
    if (!(await geocoderAlive({ signal }))) throw new GeocoderUnavailable("住所検索が応答していません");
    return { status: "not_found" };
  }
  if (!fixed && needsChoice(address, candidates)) return { status: "choose", candidates: candidates.slice(0, 15) };
  let geo = candidates[0];
  // 入れた市区町村・町名がどれも見つからず、都道府県（県庁のあたり）や名前の頭が似ているだけの別の町村に当たったときは、
  // そこを物件の場所として出さない
  if (placeNotFound(query, geo.matchedAddress)) return { status: "not_found" };
  // 見つかった番地が入れた番地と食い違う（国土地理院が小字の漢数字を番地と読んだ）ときは、同じ町で番地の合う所を探し直す。
  // 無ければ番地は当てず、町の代表点にする（別の番地を「その住所」として出さない）
  if (!numbersAgree(address, geo.matchedAddress)) geo = await rematchNumbers(address, chiban, geo, candidates, search);
  // 入力の番号の区分（「10字」「第16地割」）を飛ばして番地だけで当てたときも、別の区分の番地のおそれがあるので、町の代表点にする
  // （番号の区分ごとに地番が振り直される町では、区分の違う同じ番地は別の土地）
  if (subAreaDropped(address, geo.matchedAddress) && matchedNumbers(geo.matchedAddress).length) geo = await townPoint(geo, search);
  // 「地番」と明示したのに住居表示の街区（「217番」）に当たったら、地番と取り違えないよう町の代表点から探す
  if (chiban?.explicit && isJukyo(geo.matchedAddress)) geo = (await search(chiban.body))[0] ?? geo;
  // 京都市の同じ区の同じ名前の町（中京区の「下丸屋町」は2つ）：国土地理院はどちらも1つの点に当てるので、その点が通り名から決めた町から
  // 離れていれば（250m より遠い）、その町の位置から探す
  if (kyoto && sameNameMatched(geo.matchedAddress, kyoto.base) && distKm(geo, kyoto) > 0.25) geo = { ...geo, lat: kyoto.lat, lng: kyoto.lng };
  // 住居表示（「1番」「1番1号」）まで一致した住所は、ふつうは地番ではないので探さない。町・大字まで、または「354番地」までの一致なら、
  // 地番の筆を探して位置（枝番まで）と筆の形を出す。ただし入力が登記の書き方（「14番1」「150番地」。号が無い）か、
  // 住居表示が街区（「22番」）までしか合わず枝番が残るときは、地番の筆を先に探す（見つからなければ住居表示の地点のまま）
  const jukyo = isJukyo(geo.matchedAddress);
  const asRegistry = !!chiban && jukyo && (registryStyle(address) || (!/号$/.test(geo.matchedAddress.normalize("NFKC")) && chiban.chiban.includes("-")));
  const lotSearch = !!chiban && (chiban.explicit || !jukyo || asRegistry);
  // 筆を探す住所なら、地番の索引（市区町村ごと。数 KB〜数十 KB）を、逆ジオコーダの答えを待たずに読み始める（住所の名前から分かる
  // 市区町村。逆ジオコーダの市区町村が違えば、下でそちらを読む。読んだ索引は覚えるので、同じなら二度読まない。PERF-10）
  if (lotSearch && loadIndex === loadParcelIndex) {
    const guess = muniFromAddress(geo.matchedAddress)?.muniCd;
    if (guess) void loadParcelIndex(guess);
  }
  const rev = await reverseOrAddress(geo.lat, geo.lng, geo.matchedAddress, signal);
  const municipality = rev && findMunicipality(rev.muniCd);
  if (!rev || !municipality) {
    return { status: "unsupported", lat: geo.lat, lng: geo.lng, muniCd: rev?.muniCd ?? "", matchedAddress: geo.matchedAddress };
  }
  // 都道府県だけ・市区町村だけ（「東京都」「渋谷区」）：県庁・区役所のあたりを物件の場所として出さず、足りない所を言う。
  // 地図で選ぶ画面は、その都道府県・市区町村を出して開く（COPY-14。前は「（町の中心）」の物件の画面だった）。対応していない市町村は上で先に言う
  const only = onlyArea(query, geo.matchedAddress);
  if (only) return { status: "not_found", reason: only.reason, area: { lat: geo.lat, lng: geo.lng, name: only.name, zoom: only.reason === "pref" ? 9 : 13 } };
  const approximate = isApproximate(address, geo.matchedAddress);
  // 入れた住所と出す住所の違い（直した・別の町に当たった）。入れたとおりに探したときは「直した」とは言わない
  const said = describeMatch(query, geo.matchedAddress, fixed?.query);
  const notes = {
    ...(said?.fix && !exact ? { fix: { input: address, ...(fixed ? { query: fixed.query } : {}), ...said.fix } } : {}),
    ...(said?.miss ? { miss: said.miss } : {}),
  };
  // 入れた町名が見つからず、市区町村の中心や名前のつながらない別の町に当たったときは、そこを物件の場所として出さない
  // （地球から降りる演出がその場所へ寄り、別の場所の用途地域・ハザード・地番を出してしまう）。別の町なら、同じ市区町村の町から選んでもらう
  if (said?.miss && missIsElsewhere(said.miss)) {
    const choices = missChoices(address, said.miss, candidates);
    // 地図で場所を選ぶときは、分かった市区町村を出して開く（前は日本の全体から拡大していた）
    const area = await missArea(said.miss, geo, municipality.name, search);
    signal?.throwIfAborted();
    const at = area ? { area } : {};
    return choices.length ? { status: "choose", candidates: choices, near: true, miss: said.miss, ...at } : { status: "not_found", miss: said.miss, ...at };
  }
  let parcelMiss: Extract<LookupResult, { status: "ok" }>["parcelMiss"];
  let lotPending: { chiban: string; key: string } | undefined;
  if (chiban && lotSearch) {
    // 筆を探す（見つかったら筆の結果。見つからなければ、住所の地点の結果に添える案内）
    const findLot = async (): Promise<{ found?: Extract<LookupResult, { status: "ok" }>; miss?: typeof parcelMiss; status: "found" | "not_found" | "no_map" | "error" }> => {
      let miss: typeof parcelMiss;
      const city = muniCity(rev.muniCd) ?? municipality.name;
      let town = townFromAddress(geo.matchedAddress, city);
      // 探す地番と、町より細かい区分を読む入力（地番の頭の字と町名の境目を、町が分かってから決め直すことがある）
      let lot = chiban.chiban;
      let body = chiban.body;
      try {
        // 地番の索引（市区町村コードごと。あれば番号の入ったタイルを先に開く。無ければ null で今までの探し方）
        // （町の名前が無い住所でも読む：町村全体が1つの地番区域の所。indexHasTownless）
        const index = await loadIndex(rev.muniCd);
        // 国土地理院に無い町名を、似た名前の別の町に直していても（「朝倉字田島丙219番1」の朝倉 → 朝倉横町・「洲之内字森長甲289番」の洲之内 → 洲之内乙）、
        // 地番の地図に入力の町名の地番区域（高知市「朝倉」・西条市「洲之内」）があれば、入力の町名で探す（筆の地番は「丙219-1」「甲289」）
        const typedTown = !!town && notes.fix?.to === town && !!notes.fix.from && !indexHasTown(index, town) && indexHasTown(index, notes.fix.from);
        if (typedTown) town = notes.fix!.from;
        // 「大田町大田ロ818番4」（町名にロまで入って返る）・「中山町中山子4番6」（地番の頭の子が町名の側に残る）を、筆の地番区域と地番の形に直す
        const head = town ? lotHead(body, town, lot, index) : null;
        if (head) ({ town, chiban: lot, body } = head);
        // 町名の後ろの字（子・4号）を地番の頭にしたときは、町名は合っていたので「町名を直した」とは言わない
        if (head && notes.fix && lot.length >= chiban.chiban.length && notes.fix.from === `${town}${lot.slice(0, lot.length - chiban.chiban.length)}`) delete notes.fix;
        // 入れた住所に、見つかった町より細かい区分（丁目・地割・小字）があれば、筆の地番区域と照らし合わせる（同じ地番の別の土地を当てない）
        let sub = town ? addressSub(body, town, city) : null;
        // 町の名前のすぐ後ろに書かれた丁目（「上麻生1丁目5番3」）。丁目は地番区域の一部なので、丁目の無い地番区域・別の丁目の同じ地番は当てない
        let chome = town ? typedChome(body, town, city) : null;
        // 京都市の同じ区の同じ名前の町は、通り名から決めた町の地番区域（「下丸屋町（河原町通二条）」）だけで探す（もう1つの町の同じ地番を当てない）
        const searchTown = kyoto && town && townKey(town) === townKey(kyoto.base) ? kyoto.town : town;
        // 国土地理院の住所が町村まで（「高知県安芸郡奈半利町」）でも、町村全体が1つの地番区域なら、その地番区域で探す
        const townless = !town && indexHasTownless(index, city);
        let r: Awaited<ReturnType<typeof searchParcel>> =
          town || townless ? await searchParcel({ city, town: searchTown, chiban: lot, sub, chome }, geo, parcels, { index }) : { status: "no_map" };
        // 国土地理院の町で見つからなければ、入力に書いた町（小字の前まで）でも探す。国土地理院が小字まで町名にした所（「北勢町阿下喜字中川原」→
        // 「北勢町阿下喜中川原」。地番区域は「北勢町阿下喜」）や、入れた町を書き間違いとして別の町に直した所（「田野町」→「田野町あけぼの」）。
        // 地番の筆と同じ番号がその町の地番区域にあるときだけ当たる（2026-11-18 の全国の点検で、その地点に筆があるのに見つからなかった）
        let altTown: string | null = null;
        if (r.status !== "found" && index) {
          for (const alt of typedTowns(chiban.body, city, notes.fix?.from)) {
            if (townKey(alt) === townKey(town) || !indexHasTown(index, alt)) continue;
            let t = alt;
            let altLot = chiban.chiban;
            let altBody = chiban.body;
            const h = lotHead(altBody, t, altLot, index);
            if (h) ({ town: t, chiban: altLot, body: altBody } = h);
            const altSub = addressSub(altBody, t, city);
            const altChome = typedChome(altBody, t, city);
            const r2 = await searchParcel({ city, town: t, chiban: altLot, sub: altSub, chome: altChome }, geo, parcels, { index });
            if (r2.status !== "found") continue;
            r = r2;
            town = t;
            lot = altLot;
            body = altBody;
            sub = altSub;
            chome = altChome;
            altTown = t;
            break;
          }
        }
        // 見つけた筆が入れた町から遠く離れた別の町にあれば（図面ごと置き間違えた地図データのおそれ）、物件の場所としては出さない
        let away: ReturnType<typeof awayFrom> = null;
        if (r.status === "found") {
          const { lat, lng } = r.parcel.point;
          const prev = (await reverseGeocode(lat, lng, { signal }).catch(() => null)) ?? rev;
          signal?.throwIfAborted();
          away = awayFrom(r.parcel.point, geo, town, prev.town);
          const m = findMunicipality(prev.muniCd) ?? municipality;
          // 入力の町名で筆が見つかったら、「町名を直した」とは言わない（町名は合っていた）
          const foundNotes = { ...notes };
          if (typedTown) delete foundNotes.fix;
          // 入力に書いた町で筆が見つかったら、その町は合っていたので「町名を直した」とは言わない
          if (altTown && notes.fix?.from && townKey(notes.fix.from) === townKey(altTown)) delete foundNotes.fix;
          if (!away) return { status: "found", found: {
            status: "ok",
            lat,
            lng,
            matchedAddress: altTown ? withTown(geo.matchedAddress, city, altTown) : geo.matchedAddress.replace(/[0-9０-９][0-9０-９番地号の\-－]*$/, ""),
            town: prev.town,
            approximate: false,
            ...withoutVerifiedMiss(foundNotes, sub, r.parcel.kuiki, town),
            parcel: r.parcel,
            parcelOthers: r.others,
            ...(r.alts?.length ? { parcelAlts: r.alts.map((a) => ({ label: kuikiSubLabel(a.kuiki), lat: a.point.lat, lng: a.point.lng })) } : {}),
            ...(r.unverified ? { parcelUnsure: true as const } : {}),
            ...(jukyo && !chiban.explicit ? { jukyoAlt: geo.matchedAddress } : {}),
            municipality: m,
            links: buildLinks(m, lat, lng, prev.town),
            contact: resolveContact(m, prev.muniCd),
          } };
        }
        if (away) miss = { chiban: lot, reason: "not_found", similar: [], away };
        // 国土地理院が番地まで見つけた住所で、ついでに筆を探しただけなら、見つからなくても何も言わない
        else if (r.status !== "found" && (chiban.explicit || approximate))
          miss = {
            chiban: lot,
            reason: r.status,
            similar: r.status === "not_found" ? r.similar : [],
            ...(r.status === "not_found" && r.elsewhere?.length ? { elsewhere: elsewhereOf(r.elsewhere, geo.matchedAddress, lot, chome != null) } : {}),
          };
        return { miss, status: r.status === "found" ? "not_found" : r.status };
      } catch (e) {
        if (signal?.aborted) throw e;
        const error = netErrorOf(e);
        return { status: "error", ...(chiban.explicit || approximate ? { miss: { chiban: lot, reason: "error" as const, similar: [], ...(error ? { error } : {}) } } : {}) };
      }
    };
    // 番地まで見つかった住所で、ついでに筆を探すとき（地番と書いていない・町の代表点でない）は、住所の地点が分かってから
    // 約 2.5 秒だけ待つ。見つからなければ住所の地点の結果を先に出し、筆の探しは続ける（lib/roadmap/lot-follow.ts）
    const run = findLot();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = !chiban.explicit && !approximate && lotBudgetMs > 0 ? new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), lotBudgetMs))) : null;
    const res = late ? await Promise.race([run, late]) : await run;
    clearTimeout(timer);
    if (res === "late") {
      lotPending = {
        chiban: chiban.chiban,
        key: followLot(run.then((x): LotFollow => (x.found ? { status: "found", result: x.found } : { status: x.status === "found" ? "not_found" : x.status }))),
      };
    } else {
      if (res.found) return res.found;
      parcelMiss = res.miss;
    }
  }
  signal?.throwIfAborted();
  return {
    status: "ok",
    lat: geo.lat,
    lng: geo.lng,
    matchedAddress: geo.matchedAddress,
    town: rev.town,
    approximate,
    ...notes,
    ...(parcelMiss ? { parcelMiss } : {}),
    ...(lotPending ? { lotPending } : {}),
    municipality,
    links: buildLinks(municipality, geo.lat, geo.lng, rev.town),
    contact: resolveContact(municipality, rev.muniCd),
  };
}

/**
 * 入力に書いた町（小字の前まで。「北勢町阿下喜字中川原」→「北勢町阿下喜」、「大字小海字小坂下」→「大字小海」）と、書き間違いとして
 * 直す前の町（「田野町」）。地番を国土地理院の町で探して見つからないときに、この町でも探す
 */
export function typedTowns(body: string, city: string, fixFrom?: string): string[] {
  const typed = townFromAddress(body, city).replace(/(?<!大)字.*$/, "");
  return [...new Set([typed, fixFrom ?? ""].filter(Boolean))];
}

/** 国土地理院の住所（「宮崎県宮崎市田野町あけぼの」）の町を、筆を見つけた町（「田野町」）に置き換える。市区町村が読めなければ番地を外すだけ */
export function withTown(matched: string, city: string, town: string): string {
  const bare = withoutNumbers(matched);
  const i = city ? bare.indexOf(city) : -1;
  return i >= 0 ? `${bare.slice(0, i + city.length)}${town}` : bare;
}

/**
 * 住所（国土地理院の住所検索で見つかった「宮城県仙台市青葉区一番町二丁目」「埼玉県比企郡小川町大字大塚」）の市区町村コードと町名。
 * 対応エリアの外・市区町村が読めなければ null
 */
export function muniFromAddress(address: string): ReverseResult | null {
  const s = address.normalize("NFKC").replace(/\s/g, "");
  const pref = s.match(PREF_NAME_RE)?.[1];
  const codes = pref ? MUNI_CODES[pref] : undefined;
  if (!pref || !codes) return null;
  const names = Object.entries(codes)
    .map(([code, name]) => [code, name.replace(/\s/g, "")] as const)
    .sort((a, b) => b[1].length - a[1].length);
  let rest = s.slice(pref.length);
  let hit = names.find(([, n]) => rest.startsWith(n));
  // 郡の名前（「比企郡」）は市区町村の一覧に無いので外して探す（郡山市のように名前に郡の字がある市は、上でそのまま当たる）
  const gun = hit ? null : rest.match(/^[^市区町村]+?郡/)?.[0];
  if (gun) {
    rest = rest.slice(gun.length);
    hit = names.find(([, n]) => rest.startsWith(n));
  }
  if (!hit) return null;
  // 町名は逆ジオコーダの町名（「三ケ尻」）に合わせて、頭の「大字」を外す（市の図面の町名との照らし合わせに使う）
  return { muniCd: hit[0], town: withoutNumbers(rest.slice(hit[1].length)).replace(/^大字/, "") };
}

/**
 * 地点の市区町村と町名（国土地理院の逆ジオコーダ）。逆ジオコーダが応答しない（障害・混雑・時間切れ）ときは、住所検索で見つかった住所の
 * 市区町村と町名にする（住所検索がその市区町村の中で見つけた地点なので、同じ市区町村。逆ジオコーダが止まっても調べられるように）
 */
async function reverseOrAddress(lat: number, lng: number, matchedAddress: string, signal?: AbortSignal): Promise<ReverseResult | null> {
  try {
    return await reverseGeocode(lat, lng, { signal });
  } catch (e) {
    // 新しい検索に置き換わったときは続けない
    if (signal?.aborted) throw e;
    const r = muniFromAddress(matchedAddress);
    if (r) return r;
    throw e;
  }
}

/** 2点の間の距離（km。近い所の目安） */
function distKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  return Math.hypot((a.lat - b.lat) * 111.32, (a.lng - b.lng) * 111.32 * Math.cos((a.lat * Math.PI) / 180));
}

/** 国土地理院の住所（「京都府京都市中京区下丸屋町」）の町が、その名前（「下丸屋町」）か */
export function sameNameMatched(matchedAddress: string, base: string): boolean {
  return withoutNumbers(matchedAddress).normalize("NFKC").endsWith(base.normalize("NFKC"));
}

/**
 * 見つけた筆の場所が、入れた町から 3km より遠く、その場所の町（国土地理院の逆ジオコーダ。there）が入れた町と違えば、その場所と距離・町。
 * 法務省の地図データには、図面ごと別の町の上に置かれたものがある（いわき市中央台高久1丁目の図面が約10km 北の平絹谷に。2026-11-13 の地価公示の所在での確かめ）。
 * 広い大字で町の代表点から遠い筆（同じ町）や、町の境のすぐ外（3km 以内）は当てはまらない
 */
export function awayFrom(point: { lat: number; lng: number }, geo: { lat: number; lng: number }, town: string, there: string): { lat: number; lng: number; km: number; town: string } | null {
  const km = Math.hypot((point.lat - geo.lat) * 111.32, (point.lng - geo.lng) * 111.32 * Math.cos((geo.lat * Math.PI) / 180));
  if (km <= 3 || !there || sameTownName(there, town)) return null;
  return { lat: point.lat, lng: point.lng, km: Math.round(km * 10) / 10, town: there };
}

/**
 * 同じ地番が別の区分（地番区域）にあったときの案内：区分の画面での言い方と、その地番を探し直す住所。
 * 区分の付かない地番区域（label が空）は、入れた丁目を外した町の住所で探し直す（「上麻生一丁目」→「上麻生」）
 */
export function elsewhereOf(labels: string[], matchedAddress: string, lot: string, chome: boolean): Elsewhere[] {
  const town = matchedAddress.replace(/[0-9０-９][0-9０-９番地号の\-－]*$/, "");
  const bare = chome ? town.replace(/[0-9０-９一二三四五六七八九十]+丁目$/, "") : town;
  return labels.map((l) => ({ label: elsewhereLabel(l, chome), query: l ? `${town}${l}${lot}` : `${bare}${lot}` }));
}

/**
 * 見つかった番地が入れた番地と食い違うときの探し直し（geocode.ts の numbersAgree）。
 * (1) ほかの候補に、同じ町で番地の合うものがあれば使う。(2) 地番の書き方の入力なら、小字を外して「町＋地番」で聞き直す
 * （「松戸字三丁目1791番1」→「松戸1791番1」）。(3) どちらも無ければ、その町の代表点（番地は当てない。町までの一致になる）
 */
async function rematchNumbers(
  input: string,
  chiban: ReturnType<typeof splitChiban>,
  geo: GeocodeResult,
  candidates: GeocodeResult[],
  search: (q: string) => Promise<GeocodeResult[]> = geocodeCandidates,
): Promise<GeocodeResult> {
  const town = withoutNumbers(geo.matchedAddress);
  const fits = (c: GeocodeResult) => withoutNumbers(c.matchedAddress) === town && matchedNumbers(c.matchedAddress).length > 0 && numbersAgree(input, c.matchedAddress);
  const other = candidates.find(fits);
  if (other) return other;
  // 番号の区分（「10字」「第16地割」）を書いた入力は、区分を外して聞き直すと別の区分の番地に当たるので聞き直さない
  if (chiban && !subAreaDropped(input, town)) {
    const [parent, branch] = splitLotHead(normalizeChiban(chiban.chiban))[1].split("-");
    const again = (await search(`${town}${parent}番${branch ?? ""}`)).find(fits);
    if (again) return again;
  }
  return townPoint(geo, search);
}

/** 見つかった住所の町（番地を外したもの）の代表点。国土地理院が町だけで探して見つからなければ、地点はそのままで住所だけ町まで */
async function townPoint(geo: GeocodeResult, search: (q: string) => Promise<GeocodeResult[]> = geocodeCandidates): Promise<GeocodeResult> {
  const town = withoutNumbers(geo.matchedAddress);
  const rep = (await search(town)).find((c) => c.matchedAddress === town);
  return rep ?? { ...geo, matchedAddress: town };
}

/** 国土地理院の住所が住居表示の街区・号（「1番」「1番1号」）まで一致しているか（「354番地」は地番による住所） */
const isJukyo = (matched: string) => /\d+番$|\d+号$/.test(matched.normalize("NFKC"));

/**
 * 入力の末尾が登記の地番の書き方か（「14番1」「22番39」「150番地」「391番地3」「1234番地の5」。住居表示は「14番1号」「14-1」と書く）。
 * 「地番」の語・甲乙・番外は splitChiban で外してから見る
 */
export function registryStyle(input: string): boolean {
  const s = input.normalize("NFKC").replace(/\s+/g, "").replace(/[(（]?地番[)）]?[:：]?/g, "");
  if (/号$/.test(s)) return false;
  return /\d+番地(?:の?\d+)?$/.test(s) || /\d+番の?\d+$/.test(s);
}

/** 逆ジオコーダの市区町村コード → 「さいたま市見沼区」「瑞穂町」（都県なし）。対応エリアの外は undefined */
export function muniCity(muniCd: string): string | undefined {
  for (const codes of Object.values(MUNI_CODES)) if (codes[muniCd]) return codes[muniCd].replace(/\s/g, "");
  return undefined;
}

// 逆ジオコーダの市区町村コード → 「埼玉県さいたま市西区」（muni-codes.ts。地図で選ぶ画面が、この大きな部品を読まずに使えるように）
export { muniName } from "./muni-codes";

/**
 * 地図で選んだ地点（緯度経度）の道路図と問い合わせ先。住所の代わりに、逆ジオコーダの市区町村と町名を使う。
 * 番地は分からないので、表示する住所は「埼玉県熊谷市宮町二丁目」まで
 */
export async function lookupPoint(
  lat: number,
  lng: number,
  { parcels = pmtilesParcelSource, signal }: { parcels?: ParcelSource; /** 止める合図（新しい検索に置き換わったとき） */ signal?: AbortSignal } = {},
): Promise<LookupResult> {
  // その地点の筆（地番）も一緒に調べる。読めなくても場所の結果は出す
  const [rev, parcel] = await Promise.all([reverseGeocode(lat, lng, { signal }), parcelAt(lat, lng, parcels).catch(() => null)]);
  signal?.throwIfAborted();
  const municipality = rev && findMunicipality(rev.muniCd);
  const place = rev ? `${muniName(rev.muniCd) ?? ""}${rev.town}` : "";
  if (!rev || !municipality) return { status: "unsupported", lat, lng, muniCd: rev?.muniCd ?? "", matchedAddress: place || "地図で選んだ地点" };
  return {
    status: "ok",
    lat,
    lng,
    matchedAddress: place,
    town: rev.town,
    approximate: false,
    picked: true,
    ...(parcel ? { parcel } : {}),
    municipality,
    links: buildLinks(municipality, lat, lng, rev.town),
    contact: resolveContact(municipality, rev.muniCd),
  };
}
