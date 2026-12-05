// 市区町村の表を使わない、小さな言い方の部品（都市計画区域が無いか・地図の持ち主の名前）。
// 結果の画面・書類が使う。表（municipalities.ts の MUNICIPALITIES。大きい）は、調べるとき・一覧を開くときに読む（PERF-01）
import type { MapKind, Municipality } from "./municipalities";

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
