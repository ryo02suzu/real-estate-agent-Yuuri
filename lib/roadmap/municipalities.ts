// 市区町村ごとの「建築基準法上の道路」の調べ方。データ本体は data/ 以下、出典は docs/ 以下。
import { CHIBA } from "./data/chiba";
import { GUNMA } from "./data/gunma";
import { IBARAKI } from "./data/ibaraki";
import { KANAGAWA } from "./data/kanagawa";
import { SAITAMA } from "./data/saitama";
import { TOCHIGI } from "./data/tochigi";
import { TOKYO } from "./data/tokyo";
import { CHUBU_PENDING } from "./data/chubu";
import { TOHOKU_PENDING } from "./data/tohoku";
import { KINKI_PENDING } from "./data/kinki";
import { CHUGOKU_PENDING } from "./data/chugoku";
import { SHIKOKU_PENDING } from "./data/shikoku";
import { KYUSHU_PENDING } from "./data/kyushu";
import { HOKKAIDO_PENDING } from "./data/hokkaido";
import { HOKKAIDO_CITIES } from "./data/hokkaido-cities";
import { HOKKAIDO } from "./data/hokkaido-pref";
import { OKINAWA, OKINAWA_CITIES } from "./data/okinawa";
import { KAGOSHIMA, KAGOSHIMA_CITIES } from "./data/kagoshima";
import { MIYAZAKI, MIYAZAKI_CITIES } from "./data/miyazaki";
import { OITA, OITA_CITIES } from "./data/oita";
import { KUMAMOTO, KUMAMOTO_CITIES } from "./data/kumamoto";
import { NAGASAKI, NAGASAKI_CITIES } from "./data/nagasaki";
import { SAGA, SAGA_CITIES } from "./data/saga";
import { FUKUOKA, FUKUOKA_CITIES } from "./data/fukuoka";
import { KOCHI, KOCHI_CITIES } from "./data/kochi";
import { TOKUSHIMA, TOKUSHIMA_CITIES } from "./data/tokushima";
import { EHIME, EHIME_CITIES } from "./data/ehime";
import { KAGAWA, KAGAWA_CITIES } from "./data/kagawa";
import { SHIMANE, SHIMANE_CITIES } from "./data/shimane";
import { TOTTORI, TOTTORI_CITIES } from "./data/tottori";
import { YAMAGUCHI, YAMAGUCHI_CITIES } from "./data/yamaguchi";
import { OKAYAMA, OKAYAMA_CITIES } from "./data/okayama";
import { HIROSHIMA, HIROSHIMA_CITIES } from "./data/hiroshima";
import { HYOGO, HYOGO_CITIES } from "./data/hyogo";
import { KYOTO, KYOTO_CITIES } from "./data/kyoto";
import { MIE, MIE_CITIES } from "./data/mie";
import { NARA, NARA_CITIES } from "./data/nara";
import { OSAKA, OSAKA_CITIES } from "./data/osaka";
import { SHIGA, SHIGA_CITIES } from "./data/shiga";
import { WAKAYAMA, WAKAYAMA_CITIES } from "./data/wakayama";
import { MIYAGI } from "./data/miyagi";
import { AOMORI } from "./data/aomori";
import { YAMAGATA } from "./data/yamagata";
import { FUKUSHIMA } from "./data/fukushima";
import { IWATE } from "./data/iwate";
import { AKITA } from "./data/akita";
import { SHIZUOKA } from "./data/shizuoka";
import { YAMANASHI } from "./data/yamanashi";
import { NAGANO } from "./data/nagano";
import { AICHI } from "./data/aichi";
import { FUKUI } from "./data/fukui";
import { GIFU } from "./data/gifu";
import { ISHIKAWA } from "./data/ishikawa";
import { NIIGATA } from "./data/niigata";
import { TOYAMA } from "./data/toyama";
import { legendFor, type LegendEntry } from "./legends";
import { isOpenRegion, type RegionKey } from "./regions";
import type { RoadRead } from "./road-read";
import { roadReadPermission } from "./road-read-permission";
import { findSheet, type SheetHit, type SheetIndex } from "./sheets";

/** 地図に何が載っているか */
export type MapKind =
  | "road_type" // 建築基準法上の道路種別（42条1項1号〜2項まで全種別）
  | "designated_only" // 位置指定道路（42条1項5号）だけ
  | "public_road"; // 道路台帳・認定路線（市道かどうか＝公道かの目安）

export type MapLink = {
  kind: MapKind;
  label: string;
  /** 座標付きURLを作る。null なら入口ページしか開けない（url を使う） */
  build: ((lat: number, lng: number) => string) | null;
  /** build が null のときに開く入口ページ */
  url?: string;
  /** 実機で「その地点が中心に開く」ことを確認済みか */
  verified: boolean;
  /** 開いたあとに必要な操作（レイヤの切り替えなど）。ボタンの下に出す */
  tip?: string;
  /** PDFの分割図で公開している市：どの図かを座標から求める索引（無ければ url の一覧ページを開く） */
  sheets?: SheetIndex;
  /** 地図のデータ（公開の ArcGIS レイヤ）を読んで、物件のまわりの道路の種別を文字で出せる地図（lib/roadmap/road-read.ts） */
  read?: RoadRead;
};

export type Contact = {
  dept: string;
  phone?: string;
  /** FAX 番号（公式のページに載っているものだけ。照会を送る画面の FAX の宛先に入る） */
  fax?: string;
  email?: string;
  hours?: string;
  /** 電話で答えてくれるか等、問い合わせ時の注意 */
  note?: string;
  /** 道路種別を電話では答えてくれない（窓口・メールのみ）。UIでは発信ボタンを控えめにし「窓口の確認用」と添える */
  noPhoneInquiry?: boolean;
};

export type Prefecture =
  | "埼玉県"
  | "千葉県"
  | "神奈川県"
  | "東京都"
  | "群馬県"
  | "栃木県"
  | "茨城県"
  | "新潟県"
  | "富山県"
  | "石川県"
  | "福井県"
  | "山梨県"
  | "長野県"
  | "岐阜県"
  | "静岡県"
  | "愛知県"
  | "青森県"
  | "岩手県"
  | "宮城県"
  | "秋田県"
  | "山形県"
  | "福島県"
  | "三重県"
  | "滋賀県"
  | "京都府"
  | "大阪府"
  | "兵庫県"
  | "奈良県"
  | "和歌山県"
  | "鳥取県"
  | "島根県"
  | "岡山県"
  | "広島県"
  | "山口県"
  | "徳島県"
  | "香川県"
  | "愛媛県"
  | "高知県"
  | "福岡県"
  | "佐賀県"
  | "長崎県"
  | "熊本県"
  | "大分県"
  | "宮崎県"
  | "鹿児島県"
  | "沖縄県"
  | "北海道";

export type Municipality = {
  pref: Prefecture;
  name: string;
  /** 国土地理院の逆ジオコーダが返す muniCd。政令市は区ごとのコード */
  codes: string[];
  /**
   * ネットで道路種別がどこまで分かるか。
   * outside = 市町村内に都市計画区域が無い（建築基準法の第3章（接道義務＝43条・用途地域の制限など）は都市計画区域・準都市計画区域の中だけにかかる（41条の2）が、区域の外でも、知事が指定した区域では条例で接道などを決められる（68条の9。e-Gov で確認）。画面では言い切らず窓口へ）
   * unknown = 公開の有無をまだ調べていない（登録したばかりの地方。国のデータは出すが、道路図は都道府県か市町村の建築指導課へ）
   */
  coverage: "full" | "partial" | "none" | "outside" | "unknown";
  maps: MapLink[];
  contact?: Contact;
  /** 区によって窓口が違う政令市用。muniCd → 窓口 */
  contactByCode?: Record<string, Contact>;
  note?: string;
};

/** はじめから対応している地方（関東・中部・東北・近畿）の市区町村 */
const BASE: Municipality[] = [...SAITAMA, ...CHIBA, ...KANAGAWA, ...TOKYO, ...GUNMA, ...TOCHIGI, ...IBARAKI, ...SHIZUOKA, ...YAMANASHI, ...NAGANO, ...AICHI, ...GIFU, ...NIIGATA, ...TOYAMA, ...ISHIKAWA, ...FUKUI, ...CHUBU_PENDING, ...AOMORI, ...IWATE, ...MIYAGI, ...AKITA, ...YAMAGATA, ...FUKUSHIMA, ...TOHOKU_PENDING, ...MIE, ...MIE_CITIES, ...SHIGA, ...SHIGA_CITIES, ...KYOTO, ...KYOTO_CITIES, ...OSAKA, ...OSAKA_CITIES, ...HYOGO, ...HYOGO_CITIES, ...NARA, ...NARA_CITIES, ...WAKAYAMA, ...WAKAYAMA_CITIES, ...KINKI_PENDING];

/**
 * 全国対応で足した地方（中国・四国・九州沖縄・北海道）の市町村。調べ終えて登録した道県（data/<道県>.ts）と、調査中の一覧（data/<地方>.ts）。
 * 2026-11-15 に4地方とも公開した。regions.json で preparing（準備中）にした地方は、対応エリア（MUNICIPALITIES）に入れない
 */
const ADDED: [RegionKey, Municipality[]][] = [
  ["chugoku", [...HIROSHIMA, ...OKAYAMA, ...YAMAGUCHI, ...TOTTORI, ...SHIMANE, ...HIROSHIMA_CITIES, ...OKAYAMA_CITIES, ...YAMAGUCHI_CITIES, ...TOTTORI_CITIES, ...SHIMANE_CITIES, ...CHUGOKU_PENDING]],
  ["shikoku", [...KAGAWA, ...EHIME, ...TOKUSHIMA, ...KOCHI, ...KAGAWA_CITIES, ...TOKUSHIMA_CITIES, ...EHIME_CITIES, ...KOCHI_CITIES, ...SHIKOKU_PENDING]],
  ["kyushu", [...FUKUOKA, ...SAGA, ...NAGASAKI, ...KUMAMOTO, ...OITA, ...MIYAZAKI, ...KAGOSHIMA, ...OKINAWA, ...FUKUOKA_CITIES, ...KAGOSHIMA_CITIES, ...OITA_CITIES, ...MIYAZAKI_CITIES, ...OKINAWA_CITIES, ...NAGASAKI_CITIES, ...SAGA_CITIES, ...KUMAMOTO_CITIES, ...KYUSHU_PENDING]],
  ["hokkaido", [...HOKKAIDO, ...HOKKAIDO_CITIES, ...HOKKAIDO_PENDING]],
];

/** 対応している市区町村（アプリが使う。準備中の地方の市町村は入っていない） */
export const MUNICIPALITIES: Municipality[] = [...BASE, ...ADDED.filter(([k]) => isOpenRegion(k)).flatMap(([, list]) => list)];

/** 準備中の地方も入れた全部の市区町村（登録したデータの形を確かめるテスト・点検の道具用。アプリは使わない） */
export const ALL_MUNICIPALITIES: Municipality[] = [...BASE, ...ADDED.flatMap(([, list]) => list)];

/**
 * 市区町村に都市計画区域が無い（全域が都市計画区域外）と分かっているか。coverage が outside か、注記にそう書いてある町村
 * （長瀞町・清川村・嬬恋村のように、県や村の条例で接道の決まりがあるので coverage は outside ではない所）。
 * 都市計画のデータ（国の GIS）に無い町村で「都市計画区域外」と言ってよいかに使う
 */
export function noCityPlanning(m: Municipality): boolean {
  return m.coverage === "outside" || /全域が都市計画区域外/.test(m.note ?? "");
}

/**
 * 地図の持ち主の名前。「埼玉県指定道路図」「三重県の指定道路図」のように都道府県の名前が付いた地図は都道府県、ほかは市区町村
 * （文の「まず〇〇の地図で」「〇〇の地図データ」に使う。前は県の地図を使う町でも「三芳町の地図で」と書いていた。確かめ直し 7 の MEDIUM-3）
 */
export function mapOwner(m: Pick<Municipality, "pref" | "name">, label: string): string {
  return label.includes(m.pref) ? m.pref : m.name;
}

/** 道路種別の地図（市道の図を除く）の持ち主。県の地図と市町村の地図があれば「埼玉県・〇〇町」。地図が無ければ市区町村 */
export function roadMapOwners(m: Pick<Municipality, "pref" | "name">, links: readonly { kind: MapKind; label: string }[]): string {
  const owners = [...new Set(links.filter((l) => l.kind !== "public_road").map((l) => mapOwner(m, l.label)))];
  return owners.length ? owners.join("・") : m.name;
}

/** 読んで出している道路のデータ（MapLink.read）の持ち主。読んでいる地図が無ければ市区町村 */
export function roadDataOwner(m: Pick<Municipality, "pref" | "name">, links: readonly { label: string; read?: unknown }[]): string {
  const l = links.find((x) => x.read);
  return l ? mapOwner(m, l.label) : m.name;
}

export function findMunicipality(muniCd: string): Municipality | undefined {
  return MUNICIPALITIES.find((m) => m.codes.includes(muniCd));
}

/** その地点（muniCd）の問い合わせ先。区ごとの窓口があればそちらを優先 */
export function resolveContact(m: Municipality, muniCd: string): Contact | undefined {
  return m.contactByCode?.[muniCd] ?? m.contact;
}

export type ResolvedLink = {
  kind: MapKind;
  label: string;
  url: string;
  pinpoint: boolean;
  verified: boolean;
  tip?: string;
  /** 分割図の市で、物件が載っている図 */
  sheet?: SheetHit;
  /** 物件のまわりの道路の種別を読めるとき、その読み方 */
  read?: RoadRead;
  /** 地図の線の色と種別（凡例を文字にしたもの。data/legends.json） */
  legend?: LegendEntry[];
};

/** 座標から、その市で開くべき地図のURL一覧を作る。town（逆ジオコーダの町名）は地区ごとの図を選ぶのに使う */
export function buildLinks(m: Municipality, lat: number, lng: number, town?: string): ResolvedLink[] {
  const permission = roadReadPermission(m.codes);
  return m.maps.map((link) => {
    const sheet = link.sheets && findSheet(link.sheets, lat, lng, town);
    const url = sheet ? sheet.url : link.build ? link.build(lat, lng) : link.url!;
    // PDF を図ごとに開く市は、図の URL ではなく案内ページの URL で凡例を引く（凡例はどの図も同じ）。凡例は道路種別の色なので、
    // 道路台帳・認定路線の地図には付けない（同じテーマの別のレイヤで開く市がある。狭山市の指定道路図と認定路線）
    const legend =
      link.kind === "public_road" ? undefined : (legendFor(url, m.name) ?? (sheet && link.url ? legendFor(link.url, m.name) : undefined));
    return {
      kind: link.kind,
      label: link.label,
      url,
      pinpoint: link.build !== null,
      verified: link.verified,
      // 分割図の市で、どの図にも入らない場所（図の無い地域）は、一覧から探しても見つからないことを伝える
      tip: link.sheets && !sheet ? "この場所を含む図は見つかりませんでした。一覧に無ければ、下の問い合わせ先で確認してください。" : link.tip,
      sheet,
      // 市のデータをアプリの中に表示するのは、利用規約・ライセンスで使ってよいと確かめた市だけ（road-read-permission.ts）
      ...(link.read && permission ? { read: { ...link.read, credit: permission.credit, ...(permission.licenseUrl ? { licenseUrl: permission.licenseUrl } : {}) } } : {}),
      ...(legend ? { legend } : {}),
    };
  });
}
