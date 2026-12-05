// 「要注意点と次にやること」（スマホ）の並べ方：次にやることを行き先ごと（法務局 → 市区町村の窓口 → ハザードマップ → 県などの担当 →
// 水道・ガス → 現地）にまとめ、問題になりそうな所（lib/app/triage.ts の issues）がどのやることで確かめられるかをつなぐ。
// やることごとに、確かめた結果を書き込む欄（lib/records.ts の確認事項）と、よく使う答えの札を持つ。
// 画面の見た目は持たない（components/app/todo-sheet.tsx が使う）。法令の判断はしない（答えの札は窓口で聞いた言葉を写すためのもの）
import type { Method, PropertyRecords, RecordTopic } from "../records";
import type { NearbyRoad } from "../roadmap/road-read";
import type { Zoning } from "../roadmap/zoning";
import type { Action, Issue, Triage } from "./triage";

export type TodoGroupKey = "houmu" | "city" | "map" | "pref" | "life" | "site";

/** 行き先のまとまり（並びは1日に回る順の目安：謄本・公図を先に取ると、役所で地番を言える） */
export const TODO_GROUPS: { key: TodoGroupKey; title: (city: string, pref: string) => string; sub: string }[] = [
  { key: "houmu", title: () => "法務局", sub: "謄本・公図（登記情報提供サービスでも）" },
  { key: "city", title: (city) => `${city}の窓口`, sub: "建築・道路・都市計画・文化財" },
  { key: "map", title: (city) => `${city}のハザードマップ`, sub: "ネットで見られます" },
  { key: "pref", title: (_, pref) => `${pref}などの担当`, sub: "盛土・砂防・農地・森林の区域" },
  { key: "life", title: () => "水道・下水道・ガス", sub: "引込み・本管・口径" },
  { key: "site", title: () => "現地", sub: "道路の幅・境界・擁壁・引込み" },
];

/** やることの行き先 */
export function groupOf(id: string): TodoGroupKey {
  switch (id) {
    case "touki":
      return "houmu";
    case "hazard":
      return "map";
    case "morido":
    case "hourei":
    case "tochi":
      return "pref";
    case "utility":
      return "life";
    case "site":
      return "site";
    case "road-ledger":
      // 道路台帳は市区町村の道路管理の担当課（D8）
      return "city";
    default:
      // road・chosei・toshi・iseki・building など
      return "city";
  }
}

/** 問題になりそうな所を、確かめるやることへ（どれにも当たらない法令の注意は、都市計画の窓口へ） */
export function actionOfIssue(issue: Issue): string {
  const id = issue.id;
  if (id === "senbiki") return "chosei";
  if (id === "morido") return "morido";
  if (/^hourei/.test(id)) return "hourei";
  if (/^(park|agri|forest)/.test(id)) return "tochi";
  if (id === "old-building") return "building";
  switch (issue.topic) {
    case "road":
      return "road";
    case "zoning":
      return "toshi";
    case "law":
      return "toshi";
    case "hazard":
      return "hazard";
    case "place":
      return "touki";
    case "building":
      return "building";
    case "utility":
      return "utility";
  }
}

export type TodoItem = { action: Action; issues: Issue[]; special: boolean };
export type TodoGroup = { key: TodoGroupKey; title: string; sub: string; items: TodoItem[] };

/**
 * 次にやることを行き先ごとにまとめる。つながる問題があるやることは「この物件で特に」（special）で、まとまりの中の先頭に。
 * 問題のうち、確かめるやることが無いものは、いちばん近いやること（法務局・市の窓口）へ寄せずに issues に残す（画面では問題の側に出る）
 */
export function buildTodo(t: Triage, city: string, pref: string): { groups: TodoGroup[]; linked: Map<string, string> } {
  const ids = new Set(t.actions.map((a) => a.id));
  const linked = new Map<string, string>();
  for (const i of t.issues) {
    const a = actionOfIssue(i);
    if (ids.has(a)) linked.set(i.id, a);
  }
  const groups: TodoGroup[] = [];
  for (const g of TODO_GROUPS) {
    const items: TodoItem[] = t.actions
      .filter((a) => groupOf(a.id) === g.key)
      .map((action) => {
        const issues = t.issues.filter((i) => linked.get(i.id) === action.id);
        return { action, issues, special: issues.length > 0 };
      })
      .sort((a, b) => Number(b.special) - Number(a.special) || a.action.priority - b.action.priority);
    if (items.length) groups.push({ key: g.key, title: g.title(city, pref), sub: g.sub, items });
  }
  return { groups, linked };
}

/**
 * スマホの概要の「次にやること」に出す n 件。「前面道路の種別と幅員を確かめる」（road）はいつも先頭に出し（下調べの中心。確かめ直し 5・6 の 2：
 * 渋谷区神南1-19-11 では、問題のある 4 件に押し出されて消えていた）、残りは、つながる問題（要注意・要確認）があるやることを先に選び、
 * 優先の順で足す（buildTodo のまとまりの中と同じ選び方）。並びは道路のあと、いつもの順。前は優先の順の先頭 4 件だけで、道路台帳と
 * 都市計画（必ず）が増えたあと、地番 34-1 では盛土（▲要注意）とハザードが外れていた（確かめ直し 6 の 4）
 */
export function topActions(t: Triage, n = 4): Action[] {
  const linked = new Set(t.issues.map(actionOfIssue));
  return t.actions
    .map((a, i) => ({ a, i, road: a.id === "road", special: linked.has(a.id) }))
    .sort((x, y) => Number(y.road) - Number(x.road) || Number(y.special) - Number(x.special) || x.a.priority - y.a.priority || x.i - y.i)
    .slice(0, n)
    .sort((x, y) => Number(y.road) - Number(x.road) || x.i - y.i)
    .map((x) => x.a);
}

/**
 * 確かめた結果を書き込む欄：確認の記録（topic・sub）と、よく使う答えの札。unit は数字の欄の単位（数字だけ書いたら付ける）。
 * short は書いた結果を札で見せるときの頭（無ければ値だけ）
 */
export type ResultField = { topic: RecordTopic; sub: string; label: string; short?: string; chips: string[]; unit?: string; placeholder?: string };

export const RESULT_FIELDS: Record<string, ResultField[]> = {
  road: [
    { topic: "road", sub: "kind", label: "道路種別", chips: ["42条1項1号", "42条1項2号", "42条1項3号", "42条1項5号（位置指定）", "42条2項", "43条2項", "建築基準法の道路ではない"] },
    { topic: "road", sub: "width", label: "幅員", short: "幅員", chips: ["4m未満", "4m", "6m"], unit: "m", placeholder: "例：4.5" },
    { topic: "road", sub: "setback", label: "セットバック", short: "セットバック", chips: ["不要", "要", "済み"] },
    { topic: "road", sub: "frontage", label: "接道の長さ", short: "接道", chips: [], unit: "m", placeholder: "例：6.2" },
  ],
  chosei: [{ topic: "zoning", sub: "chiku", label: "窓口の回答（調整区域での建築）", short: "調整区域", chips: ["許可を受けて建築できる", "建築できない", "要相談"] }],
  toshi: [
    { topic: "zoning", sub: "youto", label: "用途地域", chips: [] },
    { topic: "zoning", sub: "ratio", label: "建ぺい率・容積率", short: "建ぺい・容積", chips: [], placeholder: "例：60%・200%" },
    { topic: "zoning", sub: "koudo", label: "高度地区・防火", chips: ["指定なし"] },
    { topic: "zoning", sub: "chiku", label: "地区計画など", short: "地区計画", chips: ["なし", "あり"] },
  ],
  morido: [{ topic: "law", sub: "kuiki", label: "盛土規制法の区域", short: "盛土規制法", chips: ["区域外", "宅地造成等工事規制区域", "特定盛土等規制区域"] }],
  hourei: [{ topic: "law", sub: "kuiki", label: "砂防・急傾斜地などの区域", short: "砂防など", chips: ["区域外", "区域内"] }],
  tochi: [{ topic: "law", sub: "kuiki", label: "自然公園・農地・森林", short: "自然公園など", chips: ["該当なし", "該当あり"] }],
  iseki: [{ topic: "law", sub: "iseki", label: "埋蔵文化財包蔵地", short: "埋蔵文化財", chips: ["包蔵地ではない", "包蔵地（届出が要る）", "包蔵地の近く"] }],
  utility: [{ topic: "law", sub: "lifeline", label: "上下水道・ガス", chips: ["上水・下水・都市ガスあり", "浄化槽", "プロパンガス", "引込みが要る"] }],
  hazard: [
    { topic: "hazard", sub: "flood", label: "洪水・内水", short: "洪水", chips: ["区域外", "0.5m未満", "0.5〜3m", "3m以上"] },
    { topic: "hazard", sub: "dosha", label: "土砂災害", short: "土砂", chips: ["区域外", "警戒区域", "特別警戒区域"] },
    { topic: "hazard", sub: "tsunami", label: "津波・高潮", short: "津波・高潮", chips: ["区域外", "区域内"] },
  ],
  touki: [{ topic: "parcel", sub: "touki", label: "登記の地番・地目・地積", chips: [], placeholder: "例：123-4・宅地・150.25㎡" }],
  site: [
    { topic: "around", sub: "site", label: "現地で見たこと", chips: ["境界標あり", "境界標なし", "擁壁あり", "越境あり"] },
    { topic: "parcel", sub: "boundary", label: "境界", short: "境界", chips: ["確定", "未確定", "越境あり"] },
  ],
};

const fieldKey = (f: Pick<ResultField, "topic" | "sub">) => `${f.topic}.${f.sub}`;

/** 2つ以上のやることが書く確認事項（盛土・砂防・自然公園は「宅造・盛土・土砂などの区域」に、調整区域と地区計画は「地区計画・その他の規制」に） */
const SHARED: ReadonlySet<string> = (() => {
  const n = new Map<string, number>();
  for (const fields of Object.values(RESULT_FIELDS)) for (const f of fields) n.set(fieldKey(f), (n.get(fieldKey(f)) ?? 0) + 1);
  return new Set([...n].filter(([, c]) => c > 1).map(([k]) => k));
})();

/** 2つ以上のやることが書くメモの区切り（「盛土規制法の区域：区域外／砂防・急傾斜地などの区域：区域内」） */
const SEP = "／";

/** 欄の今の値（確認の記録のメモから）。2つ以上のやることが書く確認事項は、自分の見出しの付いた所だけ */
export function fieldValue(note: string | undefined, f: ResultField): string {
  if (!note) return "";
  if (!SHARED.has(fieldKey(f))) return note;
  const head = `${f.label}：`;
  return note.split(SEP).find((s) => s.startsWith(head))?.slice(head.length) ?? "";
}

/** 欄の値を書いたあとのメモ。2つ以上のやることが書く確認事項は、ほかの見出しの所を残して自分の所だけ入れ替える（空なら消す） */
export function mergeNote(note: string | undefined, f: ResultField, value: string): string | undefined {
  const v = value.trim();
  if (!SHARED.has(fieldKey(f))) return v || undefined;
  const head = `${f.label}：`;
  const rest = (note ?? "").split(SEP).filter((s) => s && !s.startsWith(head));
  const next = [...rest, ...(v ? [head + v] : [])].join(SEP);
  return next || undefined;
}

/** 方角（北から時計回り。lib/app/neighbor-plan.ts の DIRS と同じ並び） */
const SIDE_ORDER = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];
/** 方角の付いた答えの頭（「北側 」） */
export const SIDE_HEAD = /^(北東|北西|南東|南西|北|南|東|西)側 /;

/**
 * 物件が接する道路の方角（R6）：地理院の地図で土地に接する道路（front）と、地番の地図で接する道路の筆の向き（水路は入れない）。
 * 重ならないよう北から時計回りに並べ、「北側」のように書く。道路が 2 本以上かを見て、方角ごとに答えを書く札を出すのに使う
 * （地図のデータからの候補で、どれが法の前面道路かは判断しない。選ぶのは利用者）
 */
export function roadSides(front: readonly { direction: string }[] | null | undefined, plan: readonly { kind: string; side: { dir: string } | null }[] = []): string[] {
  const dirs = new Set([...(front ?? []).map((f) => f.direction), ...plan.filter((r) => r.kind === "road" && r.side).map((r) => r.side!.dir)]);
  return SIDE_ORDER.filter((d) => dirs.has(d)).map((d) => `${d}側`);
}

/** 方角の答えか（side が null なら、方角の付いていない答え＝「1本だけ」の答え） */
const ofSide = (side: string | null) => (x: string) => (side ? x.startsWith(`${side} `) : !SIDE_HEAD.test(x));

/**
 * 道路が 2 本以上のとき、方角ごとの答え（R6）：「北側 42条1項1号／東側 42条2項」。side の所だけ入れ替える（無ければ足す。value が
 * 空なら、その答えだけ消す）。side が null（1本だけ）なら、方角の付いていない 1 つの答え。答えを書くと、もう一方の書き方の答え（方角で
 * 書くときは 1本だけの答え、1本だけで書くときは方角ごとの答え）は消える（「42条2項／北側 42条1項1号」のように混ぜない）ので、
 * 消える答えがあるときは書く前に画面で確かめる（sideConflict）。書き方は文字のまま（書類にはそのまま載る。82）
 */
export function sideNote(note: string | undefined, side: string | null, value: string): string | undefined {
  const v = value.trim();
  const parts = (note ?? "").split(SEP).filter(Boolean);
  const next = !v ? parts.filter((x) => !ofSide(side)(x)) : side ? [...parts.filter((x) => SIDE_HEAD.test(x) && !ofSide(side)(x)), `${side} ${v}`] : [v];
  return next.join(SEP) || undefined;
}

/** side で答えを書くと消える、もう一方の書き方の答え（方角で書くときは 1本だけの答え、1本だけで書くときは方角ごとの答え）。無ければ空 */
export function sideConflict(note: string | undefined, side: string | null): string[] {
  const parts = (note ?? "").split(SEP).filter(Boolean);
  return side ? parts.filter((x) => !SIDE_HEAD.test(x)) : parts.filter((x) => SIDE_HEAD.test(x));
}

/** 記録のシートを開いたときの方角：方角ごとの答えのある最初の方角（sides の並び）。無ければ null（1本だけ） */
export function firstSide(notes: readonly (string | undefined)[], sides: readonly string[]): string | null {
  const parts = notes.flatMap((n) => (n ?? "").split(SEP));
  return sides.find((d) => parts.some((x) => x.startsWith(`${d} `))) ?? null;
}

/** 方角の答え（無ければ空）。side が無ければ、方角の付いていない答え */
export function sideValue(note: string | undefined, side: string | null): string {
  const parts = (note ?? "").split(SEP).filter(Boolean);
  if (side) return parts.find((x) => x.startsWith(`${side} `))?.slice(side.length + 1) ?? "";
  return parts.some((x) => SIDE_HEAD.test(x)) ? (parts.find((x) => !SIDE_HEAD.test(x)) ?? "") : (note ?? "");
}

/** 方角ごとに書ける確認事項（道路種別・幅員。記録のシートの「どの道路か」と同じ 2 つ） */
const sided = (f: Pick<ResultField, "topic" | "sub">) => f.topic === "road" && (f.sub === "kind" || f.sub === "width");

/**
 * 次にやることのシートの「確かめた結果」の欄の今の値。この欄は方角を選ばないので、道路種別・幅員は 1本だけの答え（方角ごとの答えは
 * 欄に入れず、記録のシートと同じく rowSides で別に見せる）。前はメモ全体（「北側 42条1項1号／東側 42条2項」）が欄に入り、札を押して
 * 「記録を直す」と方角ごとの答えが黙って消え、幅員の「東側 4m」だけが残って書き方が混ざっていた
 */
export function rowValue(note: string | undefined, f: ResultField): string {
  return sided(f) ? sideValue(note, null) : fieldValue(note, f);
}

/** 次にやることのシートの欄の、方角ごとの答え（道路種別・幅員だけ。無ければ空） */
export const rowSides = (note: string | undefined, f: ResultField): string[] => (sided(f) ? sideConflict(note, null) : []);

/**
 * 次にやることのシートで欄の値 value を書いたあとのメモ。値が今のままならメモもそのまま（方角ごとの答えは残る）。道路種別・幅員は
 * 1本だけの答えとして書く（sideNote）ので方角ごとの答えは消える：書く前に rowConflict で聞く
 */
export function rowNote(note: string | undefined, f: ResultField, value: string): string | undefined {
  const v = value.trim();
  if (v === rowValue(note, f)) return note;
  return sided(f) ? sideNote(note, null, v) : mergeNote(note, f, v);
}

/** 次にやることのシートで value を書くと消える、方角ごとの答え（記録のシートの sideConflict と同じ決まり。書く前に聞く）。無ければ空 */
export function rowConflict(note: string | undefined, f: ResultField, value: string): string[] {
  const v = value.trim();
  return v && v !== rowValue(note, f) ? rowSides(note, f) : [];
}

/** 方角ごとの答えを消して書く前に聞く文（記録のシートと同じ言い方。欄が 2 つあるので欄の名前を付ける） */
export function rowConflictText(asks: readonly { f: ResultField; value: string; drop: readonly string[] }[]): string {
  const drop = asks.flatMap((a) => a.drop).join("／");
  return `${asks.map((a) => a.f.label).join("・")}の方角ごとの答え（${drop}）を消して、1本だけの答え${asks.map((a) => `「${a.value}」`).join("")}にしますか？`;
}

/** 書いた値に単位を足す（数字だけ書いたとき：「4.5」→「4.5m」） */
export function withUnit(f: ResultField, value: string): string {
  const v = value.trim().normalize("NFKC");
  return f.unit && /^\d+(\.\d+)?$/.test(v) ? `${v}${f.unit}` : value.trim();
}

/** 書いた結果の札（値。頭のある欄は「幅員 4m」） */
export function resultChip(f: ResultField, value: string): string {
  return f.short ? `${f.short} ${value}` : value;
}

/** やることの、書いた結果の札（確認済みの記録だけ）。無ければ空 */
export function resultChips(id: string, records: PropertyRecords | undefined): string[] {
  const out: string[] = [];
  for (const f of RESULT_FIELDS[id] ?? []) {
    const r = records?.items[f.topic]?.[f.sub];
    const v = r?.done ? fieldValue(r.note, f) : "";
    if (v) out.push(resultChip(f, v));
  }
  return out;
}

/** データで読んだ値（答えの札の先頭に「データ」として出し、押すとその値が入る）。確認事項（topic.sub）ごと */
export function dataHints(zoning: Zoning | undefined, roads: NearbyRoad[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const y = zoning?.youto ?? [];
  if (y.length) out["zoning.youto"] = [...new Set(y.map((v) => v.name))].join("・");
  if (y[0]?.bcr && y[0]?.far) out["zoning.ratio"] = `${y[0].bcr}%・${y[0].far}%`;
  const koudo = [zoning?.bouka, zoning?.koudoti ? "高度地区" : ""].filter(Boolean).join("・");
  if (koudo) out["zoning.koudo"] = koudo;
  const near = roads?.length ? [...roads].sort((a, b) => a.distance - b.distance)[0] : undefined;
  if (near) {
    const m = near.label.normalize("NFKC").match(/42条(?:第)?(\d)項(?:(?:第)?(\d)号)?/);
    out["road.kind"] = m ? (m[2] ? `42条${m[1]}項${m[2]}号` : `42条${m[1]}項`) : near.label.normalize("NFKC");
    if (near.width) out["road.width"] = near.width;
  }
  return out;
}

/**
 * この物件で MICHILU から開いた公式の地図（lib/app/map-visit.ts の種類ごと）。道路の地図は道路のやることにだけ、ハザードマップは
 * ハザードマップのやることにだけ使う（前は種類を見ず、道路の地図を開いたあとのハザードの記録の出典が道路の地図の名前になっていた）
 */
export type MapVisits = Partial<Record<"road" | "hazard", { label: string }>>;

/** やることに合う、開いた地図（道路 → 道路種別の図、ハザードマップ → ハザードマップ。ほかのやることは地図を使わない） */
const visitOf = (id: string, visits: MapVisits | undefined) => (id === "road" || id === "hazard" ? visits?.[id] : undefined);

/**
 * 確かめた方法の初めの値（R5）：現地のやることは現地。道路・ハザードマップは、この物件のその地図を MICHILU から開いたとき
 * （visits。lib/app/map-visit.ts）だけ公式サイト。ほかは選ばない（undefined）。前はほかを全部「窓口」に、ハザードはいつも
 * 「公式サイト」にしていたので、地図を見ずに書いた答えも「窓口で聞いた」「公式サイトで見た」と残っていた。地図を開いたことは
 * 読んだ証拠ではないので、選び直せる
 */
export function defaultMethod(id: string, visits?: MapVisits): Method | undefined {
  if (id === "site") return "現地";
  if (visitOf(id, visits)) return "公式サイト";
  return undefined;
}

/**
 * 確かめた方法から、出典の初めの値（R5）。公式サイト：開いた地図の名前（道路は道路種別の図、ハザードは市区町村のハザードマップ
 * 「さいたま市のハザードマップ（土砂災害）」。市の名前を前に。地図の名前に入っていれば付けない。開いていなければ決めつけない。前のハザードは
 * どの地図を開いても「さいたま市のハザードマップ（水防法の浸水想定区域図）」だった）。窓口・電話はやることの窓口（where）。ほかは書かない
 * （前は方法に関係なく窓口の名前を入れていた）
 */
export function sourceFor(method: Method | undefined, o: { action: string; where?: string; visits?: MapVisits; city?: string }): string | undefined {
  if (method === "公式サイト") {
    const map = visitOf(o.action, o.visits);
    return map ? (o.city && !map.label.includes(o.city) ? `${o.city} ${map.label}` : map.label) : undefined;
  }
  if (method === "窓口" || method === "電話") return o.where || undefined;
  return undefined;
}

/**
 * 確かめた方法を変えたときの出典（11）。今の出典が、前の方法で MICHILU が入れた初めの値（開いた地図の名前・やることの窓口）のままなら、
 * 新しい方法の初めの値に入れ替える（無ければ空にする）。あなたが書き換えた出典はそのまま。前は「公式サイト」から「窓口」に変えても、
 * 出典が地図の名前のまま残っていた
 */
export function sourceOnMethod(
  source: string | undefined,
  from: Method | undefined,
  to: Method | undefined,
  o: { action: string; where?: string; visits?: MapVisits; city?: string },
): string | undefined {
  if (source?.trim() && source !== sourceFor(from, o)) return source;
  return sourceFor(to, o);
}

/**
 * 記録で済みの印を MICHILU が付けるのに要る答え（やることごと。R4・D10）。道路は道路種別と幅員だけ（セットバック・接道の長さは
 * 要らない）、ほかは確かめた結果の欄の全部（盛土・砂防のように同じ確認事項に書く欄は、自分の見出しの所の答え）。前は道路だけで、
 * 都市計画などを記録しても次にやることが済みにならず、進み具合が 0 のままだった。付け外しの決まりは tickChange
 */
export function tickFields(action: string): ResultField[] {
  const fields = RESULT_FIELDS[action] ?? [];
  return action === "road" ? fields.filter((f) => f.sub === "kind" || f.sub === "width") : fields;
}

/** 確認事項（topic・sub）に答えを書く欄と、そのやること（盛土・砂防のように 2 つ以上のやることが書く確認事項は全部） */
export function fieldsOf(topic: RecordTopic, sub: string): { action: string; field: ResultField }[] {
  return Object.entries(RESULT_FIELDS).flatMap(([action, fields]) => fields.filter((f) => f.topic === topic && f.sub === sub).map((field) => ({ action, field })));
}

/**
 * 確認の記録のシートで答えの札を押したとき（数字の欄に書いて「記録」を押したとき）に残す記録（R4・R5）。答えをメモに入れて確認済みにする。
 * 方法・出典は、前に書いたものがあればそのまま。無ければ初めの値（defaultMethod・sourceFor）。value が空なら、その答えを消す（確認済みはそのまま）
 */
export function answerPatch(
  prev: { done?: boolean; method?: Method; source?: string; note?: string } | undefined,
  f: ResultField,
  value: string,
  o: { action: string; visits?: MapVisits; where?: string; city?: string; /** 道路種別・幅員の方角（null は 1本だけ。R6・sideNote）。ほかの欄は undefined */ side?: string | null },
): { done: boolean; method?: Method; source?: string; note?: string } {
  const v = withUnit(f, value);
  const note = o.side !== undefined ? sideNote(prev?.note, o.side, v) : mergeNote(prev?.note, f, v);
  // 答えを消したら、答えが残っているときだけ確認済みのまま（前は札をもう一度押して答えを消しても「確認済み」が残り、
  // 「あなたの確認：道路種別 確認済み」と出ていた。やることのシートの「確かめた結果」と同じ決まり）
  if (!v) return { done: !!prev?.done && !!note, method: prev?.method, source: prev?.source, note };
  const method = prev?.method ?? defaultMethod(o.action, o.visits);
  return { done: true, method, source: prev?.source || sourceFor(method, { action: o.action, where: o.where, visits: o.visits, city: o.city }), note };
}

/** 欄の答え（記録のメモから。盛土・砂防のように同じ確認事項に書く欄は、自分の見出しの所） */
const fieldAnswer = (recs: PropertyRecords, f: ResultField) => {
  const r = recs.items[f.topic]?.[f.sub];
  return { done: !!r?.done, value: fieldValue(r?.note, f).trim() };
};
/** 答えのある欄（メモに答え。札・数字・自由に書いた字） */
const hasAnswer = (recs: PropertyRecords, f: ResultField) => !!fieldAnswer(recs, f).value;
/** 答えのある確認済みの欄 */
const answered = (recs: PropertyRecords, f: ResultField) => {
  const a = fieldAnswer(recs, f);
  return a.done && !!a.value;
};

/** やることの答えがそろったか（tickFields の欄が全部「答えのある確認済み」。書く欄の無いやることは false） */
export function actionRecorded(action: string, records: PropertyRecords): boolean {
  const fields = tickFields(action);
  return fields.length > 0 && fields.every((f) => answered(records, f));
}

/**
 * 確認の記録を 1 つ書いた・消したあと、次にやることの済みの印をどう変えるか（R4・D10。無ければ undefined）。before・after は書く前と後の記録。
 * 書いた確認事項（topic・sub）を答えに使うやること（tickFields）ごとに見る：
 * - 済みにする：やることの答えが全部「答えのある確認済み」になったとき（書く前はそろっていなかった）。
 *   答えの無い丸を付けただけ・答えのそろったあとのメモの書き足しでは付けない。人が済みを外したあと（off）は、書いた欄の答えが
 *   空から入ったときだけ付け直す
 * - 済みを外す：やることの答えを全部消したとき。MICHILU が付けた済み（auto）だけで、人が付けた済みは外さない
 * 前は答えの無い丸だけで済みにし、人が外したあともメモを 1 字書くと付け直し、記録を消しても済みのままだった。道路だけを見ていた。
 * 1 つの確認事項を 2 つのやることで使う欄（盛土・砂防は law.kuiki）を記録ごと消すと、両方の答えが消えるので、変わるやることを全部返す
 * （前は最初の 1 つだけ返し、盛土の済みだけ外れて砂防は答えが無いのに済みのままだった。確かめ直し 6 の 3）。無ければ空
 */
export function tickChange(
  before: PropertyRecords,
  after: PropertyRecords,
  topic: RecordTopic,
  sub: string,
  list: { done: ReadonlySet<string>; auto: ReadonlySet<string>; off: ReadonlySet<string> },
  actions: readonly { id: string }[],
): { id: string; on: boolean }[] {
  const out: { id: string; on: boolean }[] = [];
  for (const { action } of fieldsOf(topic, sub)) {
    const fields = tickFields(action);
    const written = fields.filter((f) => f.topic === topic && f.sub === sub);
    if (!written.length || !actions.some((a) => a.id === action) || out.some((c) => c.id === action)) continue;
    if (!list.done.has(action)) {
      if (actionRecorded(action, before) || !actionRecorded(action, after)) continue;
      if (list.off.has(action) && written.some((f) => hasAnswer(before, f))) continue;
      out.push({ id: action, on: true });
      continue;
    }
    if (!list.auto.has(action)) continue;
    if (fields.some((f) => hasAnswer(before, f)) && !fields.some((f) => hasAnswer(after, f))) out.push({ id: action, on: false });
  }
  return out;
}

/** 調査メモの 2 枚目「窓口での確認メモ」の窓口ごとの欄（D21） */
export type CounterBlock = { id: string; where: string; what: string; phone?: string; rows: { label: string; lines: string[] }[] };

/** 窓口ごとの欄の見出しに添える、何を聞くか（短く） */
const COUNTER_WHAT: Record<string, string> = {
  road: "道路種別",
  "road-ledger": "道路台帳",
  chosei: "調整区域での建築",
  toshi: "都市計画図",
  iseki: "埋蔵文化財",
  building: "建築計画概要書",
  morido: "盛土規制法",
  hourei: "砂防・急傾斜地など",
  tochi: "自然公園・農地・森林",
  utility: "上下水道・ガス",
};

/** 紙に書く欄（確かめた結果の欄と同じ言葉）：札は □、数字の欄は単位の前を空ける。札だけで書けない欄は（　）を足す。札も単位も無い欄は空の行 */
function paperLines(f: ResultField): string[] {
  if (f.unit) return [`　　　　　${f.unit}`];
  if (!f.chips.length) return [""];
  return [f.chips.map((c) => `□${c}`).join("　") + (f.chips.length === 1 || f.placeholder ? "　（　　　　　　　　）" : "")];
}

/**
 * 調査メモの 2 枚目の欄の並び：道路種別 → 道路台帳（いつも続けて）→ 調整区域 → 都市計画図 → 埋蔵文化財 → 建築計画概要書 →
 * 盛土・砂防・自然公園など → 上下水道・ガス（docs/features.md の 205）。前は「要注意点と次にやること」の画面のまとまりの中の順
 * （問題のあるやることが先）のままで、渋谷などでは都市計画が道路種別の上に、戸田・川越では道路台帳が道路と離れていた（確かめ直し 6 の 6）
 */
const COUNTER_ORDER = ["road", "road-ledger", "chosei", "toshi", "iseki", "building", "morido", "hourei", "tochi", "utility"];

/**
 * 調査メモの 2 枚目「窓口での確認メモ」の欄：次にやることのある窓口ごと（COUNTER_ORDER の順）に、窓口の名前と、書き込む行。
 * 前は道路の窓口の行だけで、都市計画・文化財・建物・上下水道などの窓口で聞いたことを書く所が無かった（D21）。
 * ネットで見るハザードマップ・書類を取る法務局・現地は出さない（窓口で聞かない）。書き込む行の言葉と □ の答えは、確かめた結果の欄
 * （RESULT_FIELDS。スマホの札・PC の記録のシートと同じ言葉）から。道路種別（手で書く行が多い）・道路台帳・建物は決まった行
 */
export function counterBlocks(t: Triage, city: string, pref: string): CounterBlock[] {
  const out: CounterBlock[] = [];
  for (const g of buildTodo(t, city, pref).groups) {
    if (g.key === "houmu" || g.key === "map" || g.key === "site") continue;
    for (const { action: a } of g.items) {
      let rows: CounterBlock["rows"];
      if (a.id === "road")
        rows = [
          { label: "道路の種別", lines: ["□42条1項1号　□1項2号　□1項3号　□1項4号　□1項5号　□42条2項　□43条2項　□建築基準法上の道路ではない　□その他（　　　　　）"] },
          { label: "セットバック", lines: ["□要（道路中心線から　　　m・後退距離　　　m）　□不要　／　道路中心線　□確定　□未確定"] },
          { label: "位置指定道路", lines: ["指定番号　　　　　　　指定年月日　　　　　　　／　指定図面の写し　□もらった　□もらえない"] },
          { label: "現況幅員", lines: ["　　　　　m"] },
        ];
      else if (a.id === "road-ledger")
        rows = [
          { label: "公道・私道", lines: ["□公道（路線名・番号：　　　　　　　）　□私道（所有者：　　　　　　　）　□一部が私道"] },
          { label: "認定幅員・境界", lines: ["認定幅員　　　　　m　／　道路境界（官民境界）　□確定　□未確定"] },
        ];
      else if (a.id === "building") rows = [{ label: "建築計画概要書", lines: ["□閲覧できた　□無い　／　検査済証　□あり　□なし"] }];
      else {
        const fields = RESULT_FIELDS[a.id];
        if (!fields?.length) continue;
        rows = fields.map((f) => ({ label: f.label, lines: paperLines(f) }));
        if (a.id === "utility") rows.push({ label: "配水管の口径", lines: ["　　　　　mm"] });
      }
      out.push({ id: a.id, where: a.where, what: COUNTER_WHAT[a.id] ?? a.title, phone: a.phone, rows });
    }
  }
  // 決まった順に（並びに無いやることは後ろに、今の順のまま）
  const rank = (id: string) => (COUNTER_ORDER.includes(id) ? COUNTER_ORDER.indexOf(id) : COUNTER_ORDER.length);
  return out.map((b, i) => ({ b, i })).sort((x, y) => rank(x.b.id) - rank(y.b.id) || x.i - y.i).map((x) => x.b);
}
