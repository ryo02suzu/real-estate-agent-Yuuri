// 物件の公式の地図（道路種別図・指定道路図など・ハザードマップ）を、MICHILU から開いたこと。このタブのメモリの中だけに置く
// （端末にも残さない・どこにも送らない。ページを閉じる・読み込み直すと消える）。
// 地図から戻ってきたときに、その場で確かめたことを残せるようにするために使う：PC の道路の項目の「地図で確かめたら」と記録の近道（R3）、
// スマホの下の帯の「種別・幅員を記録」（R12）、記録の欄の確かめた方法の初めの値「公式サイト」（R5）。
// 地図の種類（kind）を一緒に覚える：道路の地図を開いても、ハザードの記録の方法・出典にはしない（前は種類を見ず、道路の地図を開いた
// あとのハザードの記録に「公式サイト・さいたま市 指定道路図」と残っていた）。
// 地図を開いたことは、地図を読んだ・確かめた証拠ではない（方法は選び直せる。判定にも使わない）
import { useSyncExternalStore } from "react";

/**
 * 開いた地図の種類：road＝道路種別の図、reference＝公道かどうかの参考の地図（市道の地図や、道路種別の図がネットに無い市町村の地図。
 * 種別は載っていないので、記録の方法を「公式サイト」にしない）、hazard＝市区町村のハザードマップ、hazard_reference＝国の参考の
 * ハザードマップ（わがまちハザードマップの一覧・重ねるハザードマップ。hazardMapKind）
 */
export type MapKind = "road" | "reference" | "hazard" | "hazard_reference";

/**
 * 道路の地図の種類。市道（公道かどうか）の地図と、道路種別の図がネットに無い市町村（非公開・区域外・調査中。offline）の地図は参考の地図
 * （前は参考の地図を開いても「公式サイト・戸田市 いいとだマップ（道路路線図・認定幅員）」と残り、種別をネットで見たように読めた）
 */
export const roadMapKind = (link: { kind?: string }, offline: boolean): MapKind => (offline || link.kind === "public_road" ? "reference" : "road");

/**
 * ハザードマップの種類。国のハザードマップポータル（disaportal.gsi.go.jp）の、わがまちハザードマップ（市区町村の地図の一覧）と
 * 重ねるハザードマップは参考の地図：重説で所在地を示す市区町村のハザードマップそのものではないので、ハザードの記録の方法を
 * 「公式サイト」にせず、出典にもしない（前は一覧や重ねるを開いただけで「公式サイト・さいたま市のハザードマップ（水防法の浸水想定区域図）」
 * と残った）。道路の記録の近道（reference）にも数えない。市区町村の地図の一覧（lib/roadmap/data/hazard-maps.json）にこの場所の URL は無い
 */
export const hazardMapKind = (link: { url: string }): MapKind => (/^https:\/\/disaportal\.gsi\.go\.jp\//.test(link.url) ? "hazard_reference" : "hazard");

/**
 * 次にやることの行のリンク（PC の要注意点と次にやること・スマホのやることのシート）で開いた地図の種類。道路のやることは roadMapKind、
 * ハザードマップのやることは hazardMapKind、ほかのやることのリンクは覚えない（undefined）。前はやることの印で決め、道路種別の図が
 * ネットに無い市町村（offline）の地図も道路種別の図、国のわがまちハザードマップも市区町村のハザードマップとして覚えていた
 */
export function actionMapKind(action: string, link: { url: string; kind?: string }, offline: boolean): MapKind | undefined {
  if (action === "road") return roadMapKind(link, offline);
  if (action === "hazard") return hazardMapKind(link);
  return undefined;
}

/** 開いた地図（物件の鍵ごと。lib/property-id.ts） */
export type MapVisit = { pid: string; url: string; label: string; kind: MapKind; at: number };

/** 開いてからこの時間が過ぎたら、もう「戻ってきた」とは見なさない（3 時間） */
export const MAP_VISIT_MS = 3 * 60 * 60 * 1000;
/** 覚えておく数（古いものから捨てる） */
const MAX = 50;

let visits: MapVisit[] = [];
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** 物件 pid の公式の地図 link（種類 kind）を開いた（地図のボタン・リンクを押したとき） */
export function noteMapOpen(pid: string, link: { url: string; label: string }, kind: MapKind, now = Date.now()): void {
  if (!pid) return;
  visits = [...visits.filter((v) => !(v.pid === pid && v.url === link.url)), { pid, url: link.url, label: link.label, kind, at: now }].slice(-MAX);
  for (const l of listeners) l();
}

/** 物件 pid の、種類が kinds のどれかの公式の地図を、within の間に開いたか（いちばん新しいもの。無ければ undefined） */
export function mapOpenedFor(pid: string, kinds: readonly MapKind[], now = Date.now(), within = MAP_VISIT_MS): MapVisit | undefined {
  for (let i = visits.length - 1; i >= 0; i--) {
    const v = visits[i];
    if (v.pid === pid && kinds.includes(v.kind) && now - v.at <= within) return v;
  }
  return undefined;
}

/** 試験用：覚えたものを消す */
export function clearMapVisits(): void {
  visits = [];
  for (const l of listeners) l();
}

const snapshot = () => visits;

/** 画面用：物件 pid の、種類が kinds のどれかの公式の地図をこのタブで開いたか（地図を開いたら描き直す。時間が過ぎたかは描くときに見る） */
export function useMapOpened(pid: string, kinds: readonly MapKind[]): MapVisit | undefined {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return mapOpenedFor(pid, kinds);
}
