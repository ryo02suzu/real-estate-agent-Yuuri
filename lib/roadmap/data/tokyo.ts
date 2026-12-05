// 東京都 全62区市町村（2026-09 調査）。出典は docs/tokyo-research.md。
// 23区: 各区が特定行政庁。多摩: 特定行政庁の11市は各市、それ以外の15市2町・檜原村・奥多摩町は都の多摩建築指導事務所。島しょは都（各支庁の土木課が窓口）。
import type { Contact, MapLink, Municipality } from "../municipalities";
import type { RoadRead } from "../road-read";
import type { SheetIndex } from "../sheets";
import MINATO_SHEETS from "./sheets/minato.json";
import KITA_SHEETS from "./sheets/kita.json";
import BUNKYO_SHEETS from "./sheets/bunkyo.json";
import NISHITOKYO_SHEETS from "./sheets/nishitokyo.json";
import { alandis, arcgisExperience, arcgisMapViewer, arcgisWebApp, chuoMap, geocloud, geocloudMp, machiInfoMap, sonicweb, wagmap } from "../vendors";

const pref = "東京都" as const;

// --- 23区（各区が特定行政庁） ------------------------------------------------

/** 窓口のみで電話では道路種別を答えない区の注意書き */
const COUNTER_ONLY = "道路種別は電話・FAX・メールでは答えてもらえない。窓口で確認";

// --- 道路種別を読める区市の公開レイヤ（物件のまわりの道路・MICHILU の地図の道路種別。色は各区市の地図の凡例） ---

const CHIYODA_ROADS_URL = "https://tokei-gis2.chiyodatoshikei.jp/server/rest/services/Map_services/dourosyubetsu/MapServer";
/** 千代田区：種別ごとのレイヤ（Web マップ 50d1206e… の描き方の色） */
const CHIYODA_ROADS: RoadRead = {
  layers: [
    { url: `${CHIYODA_ROADS_URL}/0`, label: "42条1項1号", color: "#2ca40b" },
    { url: `${CHIYODA_ROADS_URL}/1`, label: "42条1項2号", color: "#98c000" },
    { url: `${CHIYODA_ROADS_URL}/2`, label: "42条1項3号", color: "#4dff7b" },
    { url: `${CHIYODA_ROADS_URL}/3`, label: "42条1項4号", color: "#ff7100" },
    { url: `${CHIYODA_ROADS_URL}/4`, label: "42条1項5号", color: "#fdb000" },
    { url: `${CHIYODA_ROADS_URL}/5`, label: "42条2項", color: "#61dcff" },
    { url: `${CHIYODA_ROADS_URL}/6`, label: "42条3項", color: "#005ff3" },
  ],
};

const TOSHIMA_ROADS_URL = "https://services2.arcgis.com/2wbHtbUHUqXgDY7E/arcgis/rest/services";
/**
 * 豊島区：指定道路（2〜5号・2項・通路・水路・廃止部分の線。種別は CODE1 のコードを凡例で名前にする）、
 * 公道・都道国道・4号（未完了）・区有通路の面、告示建築線（Web マップ 3a97a4b2… から）
 */
const TOSHIMA_ROADS: RoadRead = {
  layers: [
    { url: `${TOSHIMA_ROADS_URL}/公開用道路種別２/FeatureServer/1`, field: "CODE1" },
    { url: `${TOSHIMA_ROADS_URL}/公開用道路種別２/FeatureServer/3`, label: "42条1項1号(4m以上の公道)", color: "#ccedff" },
    { url: `${TOSHIMA_ROADS_URL}/都道国道/FeatureServer/0`, field: "コード2" },
    { url: `${TOSHIMA_ROADS_URL}/公開用道路種別２/FeatureServer/2`, label: "42条1項4号(未完了)", color: "#d3ffbe" },
    { url: `${TOSHIMA_ROADS_URL}/告示建築線/FeatureServer/0`, label: "42条1項5号(告示建築線)", color: "#73004c" },
    { url: `${TOSHIMA_ROADS_URL}/公開用道路種別２/FeatureServer/4`, label: "区有通路", color: "#fbc4bb" },
  ],
};

const HINO_ROADS_URL = "https://services5.arcgis.com/akSheMdmUZiKa4BM/arcgis/rest/services";
/** 日野市：種別ごとの面のレイヤ（Web マップ 8132b277… から。色は市の地図の凡例） */
const HINO_ROADS: RoadRead = {
  layers: [
    { url: `${HINO_ROADS_URL}/建築基準法道路第42条1項1号/FeatureServer/0`, label: "42条1項1号", color: "#8f3b03" },
    { url: `${HINO_ROADS_URL}/12/FeatureServer/0`, label: "42条1項2号", color: "#ed9209" },
    { url: `${HINO_ROADS_URL}/建築基準法道路第42条1項3号/FeatureServer/0`, label: "42条1項3号", color: "#0070ff" },
    { url: `${HINO_ROADS_URL}/建築基準法道路第42条1項4号/FeatureServer/0`, label: "42条1項4号", color: "#ffb5f5" },
    { url: `${HINO_ROADS_URL}/建築基準法道路第42条1項5号/FeatureServer/0`, label: "42条1項5号", color: "#ff0000" },
    { url: `${HINO_ROADS_URL}/建築基準法道路第42条2項/FeatureServer/0`, label: "42条2項", color: "#00ff00" },
  ],
};

const WARDS: Municipality[] = [
  {
    pref,
    name: "千代田区",
    codes: ["13101"],
    coverage: "full",
    maps: [
      {
        kind: "road_type",
        label: "建築基準法上の道路種別（千代田区都市計画情報提供ポータル・ArcGIS）",
        // 区のアプリ（Experience Builder 1.10、id=6ce28f9528e44850b850f0ce0f34eadc）は URL の位置指定を無視するため、
        // アプリが使う公開 Web マップを Map Viewer で開く（区役所でピンと中心が一致、幅員の注記も出る）
        build: arcgisMapViewer("https://tokei-gis2.chiyodatoshikei.jp/toshikei", "50d1206ec8bb4d43bf915ce299485351"),
        verified: true,
        tip: "青いピンが物件です。スマホでは最初に凡例が開くので、「×」で閉じると地図が広がります。",
        read: CHIYODA_ROADS,
      },
    ],
    contact: { dept: "環境まちづくり部 建築指導課 建築審査係", phone: "03-5211-4308", email: "kenchikushidou@city.chiyoda.lg.jp" },
  },
  {
    pref,
    name: "中央区",
    codes: ["13102"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "中央区都市計画情報等閲覧システム", build: chuoMap, verified: true, tip: "開いたら画面の「地図【A】用途地域等」を押し、「【L】建築基準法上の道路種別」に切り替えてください。" }],
    // 区のよくある質問・道路種別のページは、幅の狭い道・短い道は場所間違いのおそれがあるので窓口へ来るよう案内し、電話で答えないとは書いていない（確かめ直し 7。前は noPhoneInquiry）
    contact: { dept: "都市整備部 建築課 建築調整係（区役所5階）", phone: "03-3546-5453", note: "場所の取り違えを防ぐため、道路種別は窓口で案内" },
  },
  {
    pref,
    name: "港区",
    codes: ["13103"],
    coverage: "full",
    maps: [
      {
        kind: "road_type",
        label: "指定道路図（PDF）",
        build: null,
        url: "https://www.city.minato.tokyo.jp/kenchikushinsa/douroshubetsu/siteidourozu.html",
        verified: true,
        sheets: MINATO_SHEETS as SheetIndex,
      },
    ],
    contact: { dept: "街づくり支援部 建築課 建築審査係（区役所6階605）", phone: "03-3578-2286", note: COUNTER_ONLY, noPhoneInquiry: true },
  },
  {
    pref,
    name: "新宿区",
    codes: ["13104"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "建築基準法の道路種別情報（新宿区みんなのGIS）", build: sonicweb("shinjuku2", "th_1209"), verified: true },
      { kind: "public_road", label: "道路台帳平面図（区道）", build: sonicweb("shinjuku2", "douro"), verified: true },
    ],
    contact: { dept: "都市計画部 建築調整課 細街路拡幅整備担当（本庁舎8階）", phone: "03-5273-3733", note: COUNTER_ONLY, noPhoneInquiry: true },
  },
  {
    pref,
    name: "文京区",
    codes: ["13105"],
    coverage: "none",
    maps: [
      // 図は区独自の 500m×350m の格子（旧日本測地系の座標で区切られている）。物件の載っている図を直接開く（docs/pdf-sheets.md）
      {
        kind: "public_road",
        label: "道路台帳平面図（区道・1/500）",
        build: null,
        url: "https://www.city.bunkyo.lg.jp/b034/p004775/index.html",
        verified: true,
        sheets: BUNKYO_SHEETS as SheetIndex,
      },
    ],
    contact: {
      dept: "都市計画部 建築指導課 審査担当（シビックセンター18階）",
      phone: "03-5803-1263",
      note: "電話・メールでは答えてもらえない。窓口の閲覧端末で検索（8:30〜17:00）。来庁できなければFAX（03-5803-1358）に物件と路線を示したゼンリン地図と連絡先を送る",
      noPhoneInquiry: true,
    },
    note: "23区で唯一、指定道路図をネット公開していない。区役所の閲覧端末かFAXで確認。",
  },
  {
    pref,
    name: "台東区",
    codes: ["13106"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "建築基準法道路マップ（たいとうマップ）", build: wagmap("taito", 4), verified: true },
      { kind: "public_road", label: "認定道路・道路台帳図", build: wagmap("taito", 3), verified: true },
    ],
    contact: { dept: "都市づくり部 建築課 狭あい道路担当", phone: "03-5246-1337" },
  },
  {
    pref,
    name: "墨田区",
    codes: ["13107"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "指定道路図（建築基準法上の道路種別）", build: sonicweb("sumida", "th_8"), verified: true },
      { kind: "public_road", label: "道路台帳現況図（区道の幅員）", build: sonicweb("sumida", "th_9"), verified: true },
    ],
    contact: { dept: "都市計画部 建築指導課（区役所9階）", phone: "03-5608-6267", note: "後退方法や中心線などの詳細は電話・メール・FAXでは答えてもらえない。窓口で確認" },
  },
  {
    pref,
    name: "江東区",
    codes: ["13108"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路マップ（ことまっぷ）", build: geocloudMp("koto.geocloud.jp", 3), verified: true }],
    contact: { dept: "都市整備部 建築課 道路調査係（5階27番窓口）", phone: "03-3647-9736" },
  },
  {
    pref,
    name: "品川区",
    codes: ["13109"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路図（しながわMAP）", build: wagmap("shinagawa", 67), verified: true }],
    contact: { dept: "都市環境部 建築課（本庁舎6階）", phone: "03-5742-6769" },
  },
  {
    pref,
    name: "目黒区",
    codes: ["13110"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "目黒区指定道路図（めぐろ地図情報サービス）", build: sonicweb("meguro", "th_3"), verified: true },
      { kind: "public_road", label: "道路台帳現況平面図（区道）", build: sonicweb("meguro", "th_2"), verified: true },
    ],
    contact: { dept: "都市整備部 建築課 調査係（総合庁舎6階）", phone: "03-5722-9638", note: COUNTER_ONLY, noPhoneInquiry: true },
  },
  {
    pref,
    name: "大田区",
    codes: ["13111"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路情報（大田区わがまちガイド）", build: wagmap("ota", 1), verified: true }],
    contact: { dept: "まちづくり推進部 建築調整課 地域道路整備担当", phone: "03-5744-1308", note: "道路相談は窓口のみ（一般の道路相談は12:00〜13:00）", noPhoneInquiry: true },
  },
  {
    pref,
    name: "世田谷区",
    codes: ["13112"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "指定道路図（せたがやiMap）", build: sonicweb("setagaya", "shiteidouro"), verified: true, tip: "最初の利用規約の画面で、いちばん下の「同意する」を押してください。" },
      { kind: "public_road", label: "道路現況平面図（区道）", build: sonicweb("setagaya", "th_71"), verified: true },
    ],
    contact: { dept: "防災街づくり担当部 建築安全課（二子玉川分庁舎2階）", phone: "03-6432-7188", note: COUNTER_ONLY, noPhoneInquiry: true },
  },
  {
    pref,
    name: "渋谷区",
    codes: ["13113"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "建築基準法の道路（指定道路図）", build: wagmap("shibuya", 1008), verified: true }],
    contact: { dept: "都市整備部 建築課 調査係", phone: "03-3463-2734", note: COUNTER_ONLY, noPhoneInquiry: true },
  },
  {
    pref,
    name: "中野区",
    codes: ["13114"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "中野区建築基準法道路種別図（なかのデータマップ）", build: wagmap("nakanodatamap", 52), verified: true },
      { kind: "public_road", label: "認定路線網図・道路台帳現況平面図", build: wagmap("nakanodatamap", 61), verified: true },
    ],
    contact: { dept: "都市基盤部 建築課 道路判定係（区役所9階）", phone: "03-3228-5549", note: "間違いを防ぐため電話ではなく窓口で相談", noPhoneInquiry: true },
  },
  {
    pref,
    name: "杉並区",
    codes: ["13115"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "建築基準法の道路（すぎナビ）", build: geocloudMp("suginami.geocloud.jp", 402), verified: true }],
    contact: { dept: "都市整備部 狭あい道路整備課 狭あい道路係（西棟4階）", phone: "03-3312-2111（代表）", note: "誤りを防ぐため電話での問い合わせは不可。窓口で確認", noPhoneInquiry: true },
  },
  {
    pref,
    name: "豊島区",
    codes: ["13116"],
    coverage: "full",
    maps: [
      {
        kind: "road_type",
        label: "道路台帳現況平面図及び建築基準法上の道路種別等（ArcGIS）",
        build: arcgisWebApp("toshisei.maps.arcgis.com", "c4832f4fda79495fab7b83e2001817a5"),
        verified: true,
        tip: "最初は路線番号が出ます。右上のレイヤ一覧（重なった四角のボタン）で、道路種別のレイヤを表示してください。",
        read: TOSHIMA_ROADS,
      },
    ],
    contact: { dept: "都市整備部 建築課", phone: "03-3981-1111（代表）" },
  },
  {
    pref,
    name: "北区",
    codes: ["13117"],
    coverage: "full",
    maps: [
      {
        kind: "road_type",
        label: "指定道路図（PDF）",
        build: null,
        url: "https://www.city.kita.lg.jp/dev-environment/construction/1009298/1009491.html",
        verified: true,
        sheets: KITA_SHEETS as SheetIndex,
      },
    ],
    contact: { dept: "まちづくり部 建築課 細街路整備係（第一庁舎7階）", phone: "03-3908-9194", note: COUNTER_ONLY, noPhoneInquiry: true },
  },
  {
    pref,
    name: "荒川区",
    codes: ["13118"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "指定道路マップ（荒川区地図情報）", build: wagmap("arakawa", 2), verified: true },
      { kind: "public_road", label: "道路台帳・路線網図", build: wagmap("arakawa", 4), verified: true },
    ],
    contact: { dept: "防災都市づくり部 建築指導課 細街路整備係", phone: "03-3802-3111（代表）", note: "指定道路の詳細は電話不可。窓口で確認", noPhoneInquiry: true },
  },
  {
    pref,
    name: "板橋区",
    codes: ["13119"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路図（どこナビいたばし）", build: machiInfoMap("itabashi.machi-info.jp", 100034), verified: true }],
    contact: { dept: "都市整備部 建築指導課 意匠審査係", phone: "03-3579-2573", note: COUNTER_ONLY, noPhoneInquiry: true },
    note: "区の利用規約で「不動産取引等の資料として利用不可」。現地確認と窓口での確認が前提。",
  },
  {
    pref,
    name: "練馬区",
    codes: ["13120"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "建築基準法による道路等（ねりまっぷ・参考公開）", build: sonicweb("nerimap", "th_216"), verified: true },
      { kind: "public_road", label: "区道等の現況（参考公開）", build: sonicweb("nerimap", "th_217"), verified: true },
    ],
    contact: { dept: "建築・開発担当部 建築審査課 道路調査係（本庁舎15階）", phone: "03-5984-1984" },
    note: "参考公開。最終確認は建築審査課 道路調査係の窓口で。",
  },
  {
    pref,
    name: "足立区",
    codes: ["13121"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "建築基準法道路（指定道路）（あだち地図情報）", build: sonicweb("adachi2", "th_2"), verified: true },
      // 細街路の路線を、拡幅・築造すべき幅員（4m〜7m以上）ごとに色分けした図（緑の線は幅員4m以上ある路線）
      { kind: "road_type", label: "細街路路線図（拡幅すべき幅員）", build: sonicweb("adachi2", "th_3"), verified: true },
      { kind: "public_road", label: "道路台帳現況平面図（区道）", build: sonicweb("adachi2", "th_4"), verified: true },
    ],
    contact: { dept: "建築室 道路照会担当", phone: "03-3880-5463" },
  },
  {
    pref,
    name: "葛飾区",
    codes: ["13122"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "建築基準法道路種別（かつしかWEBマップ）", build: sonicweb("katsushika", "th_25"), verified: true },
      // 道路の面を、特別区道・区有通路・認定外道路・国道・都道・私道などに塗り分けた図
      { kind: "public_road", label: "道路情報（区道・私道などの区分）", build: sonicweb("katsushika", "th_37"), verified: true },
    ],
    contact: { dept: "都市整備部 住環境整備課 開発指導係", phone: "03-5654-8349" },
  },
  {
    pref,
    name: "江戸川区",
    codes: ["13123"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路情報（江戸川区）", build: wagmap("edogawa", 2), verified: true }],
    contact: { dept: "都市開発部 建築指導課 調査係", phone: "03-5662-1104" },
  },
];

// --- 多摩の特定行政庁11市（道路種別は各市が扱う） ------------------------------

const TAMA_CITIES: Municipality[] = [
  {
    pref,
    name: "八王子市",
    codes: ["13201"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路マップ（試行・ArcGIS）", build: arcgisExperience("98e34509695f4543b012c0b6f118b681", "widget_124"), verified: true }],
    contact: { dept: "まちなみ整備部 建築指導課", phone: "042-620-7263", note: "道路種別は電話・FAXでは答えてもらえない。窓口で確認", noPhoneInquiry: true },
    note: "地図（ArcGIS）は読み込みに時間がかかることがあります。試行中のため最新は窓口で確認。",
  },
  {
    pref,
    name: "立川市",
    codes: ["13202"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "道路種別図（立川市地理情報システム）", build: alandis("https://webgis.alandis.jp/tachikawa13/webgis", "kenchiku"), verified: true }],
    contact: { dept: "都市整備部 建築指導課 審査係", phone: "042-523-2111（代表・内線2342〜2344）" },
    note: "道路種別図は複製（スクリーンショットを含む）禁止。",
  },
  {
    pref,
    name: "武蔵野市",
    codes: ["13203"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "道路種別図（むさしのマップ）", build: geocloud("https://musashino.geocloud.jp/webgis/", "mp=3&op=90&ot=1&vlf=-1"), verified: true }],
    contact: { dept: "都市整備部 建築指導課 管理係", phone: "0422-60-1874", hours: "平日 8:30〜12:00・13:00〜17:00" },
  },
  {
    pref,
    name: "三鷹市",
    codes: ["13204"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "道路種別図（三鷹市わがまちマップ）", build: wagmap("mitakacity", 29), verified: true }],
    contact: { dept: "都市整備部 建築指導課 審査係", phone: "0422-29-9744", note: "道路種別図の内容は電話では答えてもらえない。窓口で確認", noPhoneInquiry: true },
  },
  {
    pref,
    name: "府中市",
    codes: ["13206"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "道路種別図（がいどまっぷ府中）", build: geocloudMp("fugis.city.fuchu.tokyo.jp", 35), verified: true }],
    contact: { dept: "都市整備部 建築指導課", phone: "042-335-4479" },
  },
  {
    pref,
    name: "調布市",
    codes: ["13208"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "道路種別図（調布まっぷ）", build: wagmap("chofu", 5), verified: true },
      { kind: "public_road", label: "路線認定図（市道）", build: wagmap("chofu", 6), verified: true },
    ],
    contact: { dept: "都市整備部 建築指導課", phone: "042-481-7515", note: "道路種別は電話・メール・FAX不可。窓口で確認", noPhoneInquiry: true },
  },
  {
    pref,
    name: "町田市",
    codes: ["13209"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "建築基準法道路種別（地図情報まちだ）", build: geocloud("https://machida.kukanjoho.jp/webgis/", "mp=66"), verified: true }],
    contact: { dept: "都市づくり部 建築開発審査課", phone: "042-724-4273" },
  },
  {
    pref,
    name: "小平市",
    codes: ["13211"],
    coverage: "full",
    maps: [
      { kind: "road_type", label: "道路種別図（こだいら地図情報システム）", build: sonicweb("kodaira", "th_24"), verified: true },
      { kind: "public_road", label: "認定路線網図（市道）", build: sonicweb("kodaira", "th_16"), verified: true },
      { kind: "public_road", label: "道路台帳平面図（市道）", build: sonicweb("kodaira", "th_17"), verified: true },
    ],
    contact: { dept: "都市開発部 建築指導課 管理担当", phone: "042-346-9851" },
  },
  {
    pref,
    name: "日野市",
    codes: ["13212"],
    coverage: "full",
    maps: [
      {
        kind: "road_type",
        label: "道路種別図（地図検索・試行・ArcGIS）",
        build: arcgisWebApp("hinocity.maps.arcgis.com", "08e3629b00114275925dbb849668e12c"),
        verified: true,
        read: HINO_ROADS,
      },
    ],
    contact: { dept: "まちづくり部 建築指導課", phone: "042-587-6211", note: "道路の扱いは電話・メールでは答えてもらえない。窓口で確認", noPhoneInquiry: true },
    note: "ネットの図は更新が年2回程度。最新は建築指導課の道路種別台帳で確認。",
  },
  {
    pref,
    name: "国分寺市",
    codes: ["13214"],
    coverage: "full",
    maps: [{ kind: "road_type", label: "指定道路図（わがまちマップ国分寺）", build: wagmap("kokubunji", 19), verified: true }],
    contact: { dept: "まちづくり部 建築指導課 審査担当", phone: "042-312-8669" },
  },
  {
    pref,
    name: "西東京市",
    codes: ["13229"],
    coverage: "full",
    maps: [
      {
        kind: "road_type",
        label: "西東京市道路種別図（PDF・約6.5MB）",
        build: null,
        url: "https://www.city.nishitokyo.lg.jp/siseizyoho/matidukuri/kentikusidou/dourosyubetu.html",
        verified: true,
        // 市全体の1枚（A0・約6.5MB）。図の中の町丁目名の位置から範囲を求め、物件が図のどのあたりかを出す。
        // 更新のたびにファイル名（日付）が変わるので、切れたら週次のリンク確認で分かる
        sheets: NISHITOKYO_SHEETS as SheetIndex,
      },
      { kind: "public_road", label: "道路網図（西東京市まちづくりマップ）", build: wagmap("nishitokyo", 2), verified: true },
    ],
    contact: { dept: "まちづくり部 建築指導課 審査係", phone: "042-438-4017" },
  },
];

// --- 都の多摩建築指導事務所が扱う15市2町と檜原村・奥多摩町 ------------------------

const TAMA_OFFICE: Record<string, Contact> = {
  first: { dept: "東京都 多摩建築指導事務所 建築指導第一課（立川合同庁舎2階）", phone: "042-548-2044", note: "道路の扱いは電話・FAXでは答えてもらえない。窓口で確認", noPhoneInquiry: true },
  second: { dept: "東京都 多摩建築指導事務所 建築指導第二課（東村山市本町）", phone: "042-313-3370", note: "道路の扱いは電話・FAXでは答えてもらえない。窓口で確認", noPhoneInquiry: true },
  third: { dept: "東京都 多摩建築指導事務所 建築指導第三課（青梅合同庁舎3階）", phone: "0428-23-3423", note: "道路の扱いは電話・FAXでは答えてもらえない。窓口で確認", noPhoneInquiry: true },
};

// 東京都の地図は 1/1000 だと表示されない（縮尺一覧に無い）ため 1/2500 で開く
const TAMA_ROAD_MAP: MapLink = { kind: "road_type", label: "建築基準法 多摩地域道路種別情報（東京都）", build: wagmap("tokyo_tokeizu", 2, { scale: 2500 }), verified: true };

const tamaArea = (name: string, code: string, office: keyof typeof TAMA_OFFICE): Municipality => ({
  pref,
  name,
  codes: [code],
  coverage: "full",
  maps: [TAMA_ROAD_MAP],
  contact: TAMA_OFFICE[office],
});

const TAMA_AREAS: Municipality[] = [
  tamaArea("昭島市", "13207", "first"),
  tamaArea("国立市", "13215", "first"),
  tamaArea("狛江市", "13219", "first"),
  tamaArea("東大和市", "13220", "first"),
  tamaArea("武蔵村山市", "13223", "first"),
  // 市の地図の市道の路線網図も開く。道路台帳図（th_2）もあるが、都の窓口の欄が長く iPhone SE で結果の画面に入りきらないので載せない
  { ...tamaArea("多摩市", "13224", "first"), maps: [TAMA_ROAD_MAP, { kind: "public_road", label: "認定路線網図（市道）", build: sonicweb("tama", "th_19"), verified: true }] },
  tamaArea("稲城市", "13225", "first"),
  tamaArea("小金井市", "13210", "second"),
  tamaArea("東村山市", "13213", "second"),
  // 市の地図の「道路情報」（市道の路線網図に1級・2級・その他の路線番号と舗装の種別）。道路台帳図（th_30）は多摩市と同じ理由で載せない
  { ...tamaArea("清瀬市", "13221", "second"), maps: [TAMA_ROAD_MAP, { kind: "public_road", label: "道路情報（市道の路線網図）", build: sonicweb("kiyose", "th_60"), verified: true }] },
  tamaArea("東久留米市", "13222", "second"),
  tamaArea("青梅市", "13205", "third"),
  tamaArea("福生市", "13218", "third"),
  tamaArea("羽村市", "13227", "third"),
  tamaArea("あきる野市", "13228", "third"),
  tamaArea("瑞穂町", "13303", "third"),
  tamaArea("日の出町", "13305", "third"),
  // 檜原村・奥多摩町は都市計画区域が無い（都の地図も「15市2町」が対象で載っていない）
  { pref, name: "檜原村", codes: ["13307"], coverage: "outside", maps: [], contact: TAMA_OFFICE.third },
  { pref, name: "奥多摩町", codes: ["13308"], coverage: "outside", maps: [], contact: TAMA_OFFICE.third },
];

// --- 島しょ（特定行政庁は東京都。窓口は各支庁の土木課） ------------------------

const ISLAND_OFFICE: Record<string, Contact> = {
  oshima: { dept: "東京都 大島支庁 土木課", phone: "04992-2-4441" },
  miyake: { dept: "東京都 三宅支庁 土木港湾課", phone: "04994-2-1311" },
  hachijo: { dept: "東京都 八丈支庁 土木課", phone: "04996-2-1114" },
  ogasawara: { dept: "東京都 小笠原支庁 土木課", phone: "04998-2-2123" },
};

/** 都市計画区域がある島（区域は島の一部だけのこともある） */
const island = (name: string, code: string, office: keyof typeof ISLAND_OFFICE): Municipality => ({
  pref,
  name,
  codes: [code],
  coverage: "none",
  maps: [],
  contact: ISLAND_OFFICE[office],
  note: "都市計画区域は島の一部だけのこともある。区域の内外と接道の扱いを支庁に確認。",
});

/** 都市計画区域が無い村（利島・御蔵島・青ヶ島） */
const outsideIsland = (name: string, code: string, office: keyof typeof ISLAND_OFFICE): Municipality => ({
  pref,
  name,
  codes: [code],
  coverage: "outside",
  maps: [],
  contact: ISLAND_OFFICE[office],
});

// 都市計画区域は「檜原村、奥多摩町、利島村、御蔵島村及び青ヶ島村を除く都内区市町村」（都の都市計画区域マスタープラン）
const ISLANDS: Municipality[] = [
  island("大島町", "13361", "oshima"),
  outsideIsland("利島村", "13362", "oshima"),
  island("新島村", "13363", "oshima"),
  island("神津島村", "13364", "oshima"),
  island("三宅村", "13381", "miyake"),
  outsideIsland("御蔵島村", "13382", "miyake"),
  island("八丈町", "13401", "hachijo"),
  outsideIsland("青ヶ島村", "13402", "hachijo"),
  island("小笠原村", "13421", "ogasawara"),
];

export const TOKYO: Municipality[] = [...WARDS, ...TAMA_CITIES, ...TAMA_AREAS, ...ISLANDS];
