// 法令・規制の画面の「一般的なルールの目安」。用途地域などから、斜線制限・日影規制の扱いと、建てるときの注意点を文にする。
// どれも建築基準法・都市計画法の一般的な決まりを書いたもので、この土地に建てられるかの判断ではない（画面に「目安」と
// 「役所・建築士で確認」を添える）。数値（日影の時間・高度地区の高さなど）は条例・都市計画で決まるので、確認先を書く
import { houreiGroups, type Hourei } from "../roadmap/hourei";
import { moridoRule, type Morido } from "../roadmap/morido";
import type { Tochi } from "../roadmap/tochi";
import { chikuNoData, noneLabel, PLAN_ROAD_RULE, planRoadNoData, youtoBorder, type Zoning, type ZoningStatus } from "../roadmap/zoning";

export type ZoneGroup = "low" | "midHigh" | "res" | "nearCom" | "com" | "semiInd" | "ind" | "indOnly" | "none";

/** 用途地域の名前 → 規制の考え方のまとまり */
export function zoneGroup(name?: string): ZoneGroup {
  if (!name) return "none";
  const n = name.normalize("NFKC").replace(/第1種/, "第一種").replace(/第2種/, "第二種");
  if (/低層住居専用|田園住居/.test(n)) return "low";
  if (/中高層住居専用/.test(n)) return "midHigh";
  if (/^(第一種|第二種)住居地域$|準住居/.test(n)) return "res";
  if (/近隣商業/.test(n)) return "nearCom";
  if (/商業地域/.test(n)) return "com";
  if (/準工業/.test(n)) return "semiInd";
  if (/工業専用/.test(n)) return "indOnly";
  if (/工業地域/.test(n)) return "ind";
  return "none";
}

/** 住居系（前面道路による容積率の係数が原則 0.4。建築基準法52条2項1号・2号） */
const RESIDENTIAL: ZoneGroup[] = ["low", "midHigh", "res"];

export type Rule = { value: string; sub: string };

/** 斜線制限（建築基準法56条）の一般的な扱い */
export function slopeRule(g: ZoneGroup, koudoti: boolean): Rule {
  const extra = koudoti ? "。高度地区の高さの制限も加わります" : "";
  if (g === "low") return { value: "道路斜線・北側斜線", sub: `隣地斜線はかからず、高さは10mか12mまで（都市計画で決定）${extra}` };
  if (g === "midHigh") return { value: "道路・隣地・北側斜線", sub: `北側斜線は、日影規制の区域ではかかりません${extra}` };
  if (g === "none") return { value: "道路斜線・隣地斜線", sub: `用途地域の無い区域。勾配などは特定行政庁が決めます${extra}` };
  return { value: "道路斜線・隣地斜線", sub: `北側斜線はかかりません${extra}` };
}

/** 日影規制（建築基準法56条の2・別表第4）の一般的な扱い */
export function shadeRule(g: ZoneGroup): Rule {
  if (g === "com" || g === "ind" || g === "indOnly")
    return { value: "対象外", sub: "対象区域の外。ただし、まわりの規制区域に影を落とす高さ10m超の建物は対象" };
  if (g === "low") return { value: "条例で指定", sub: "軒の高さ7m超か3階以上の建物が対象。時間は市区町村の条例で確認" };
  if (g === "none") return { value: "条例で指定", sub: "用途地域の無い区域は、条例で決めた区域だけが対象" };
  return { value: "条例で指定", sub: "高さ10m超の建物が対象。測定面（4mか6.5m）・時間は市区町村の条例で確認" };
}

/** 道路の幅（「4.0〜4.5m」「6m」）→ 小さい方の数値（m） */
export function roadWidthOf(width?: string): number | undefined {
  const m = width?.normalize("NFKC").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : undefined;
}

/**
 * データの幅員が 4m より狭いと言えるか（幅の区分の上限で見る）。「3.5m」「4m未満」「2.5〜3.5m」は狭い。
 * 「3.0m以上5.5m未満」「4.0〜4.5m」「5.5m以上」のように 4m 以上の幅を含む区分は、狭いとは言わない
 */
export function roadNarrowerThan4(width?: string): boolean {
  const t = width?.normalize("NFKC");
  if (!t) return false;
  const nums = [...t.matchAll(/(\d+(?:\.\d+)?)\s*m?\s*(以上|未満|以下)?/g)].map((m) => ({ v: Number(m[1]), k: m[2] }));
  if (!nums.length) return false;
  const last = nums[nums.length - 1];
  if (last.k === "以上") return false; // 上限が無い
  return last.k === "未満" ? last.v <= 4 : last.v < 4;
}

export type NoteIcon = "fire" | "volume" | "sun" | "warn" | "plan" | "road" | "old";
export type Note = { icon: NoteIcon; title: string; body: string; /** 注意が要る（区域の指定・計画道路など） */ warn?: boolean };

export type NoteInput = {
  zoning: Zoning;
  /**
   * その市区町村の都市計画のデータの有無（statusFor）。「都市計画区域の外」と言えるのは、その市区町村の都市計画区域のデータがあるとき
   * （st.layers.tokei が 1）か、市区町村に都市計画区域が無いと分かっているとき（outside）だけ。どちらでもなければ言わない
   */
  st?: ZoningStatus;
  outside?: boolean;
  morido?: Morido;
  hourei?: Hourei;
  tochi?: Tochi;
  /** 建物の建築年（PLATEAU に入っている市区町村だけ） */
  buildingYear?: number;
};

const meters = (d: number) => `約${Math.max(1, Math.round(d))}m`;

/**
 * 建築時の注意点。区域の指定・計画道路などの注意を先に、防火・容積率・高さのルールをあとに並べる。warn（要注意の数に入る）は、
 * 要注意点（lib/app/triage.ts）と同じ分け方：防火地域・盛土規制法の区域は入れ、都市計画道路（計画線の中かはデータで決められない）と
 * 用途地域の境目（データの位置の誤差の内）は入れない
 */
export function buildingNotes({ zoning: z, st, outside, morido, hourei, tochi, buildingYear }: NoteInput): Note[] {
  const y = z.youto[0];
  const g = zoneGroup(y?.name);
  const warn: Note[] = [];
  const base: Note[] = [];

  if (z.senbiki === "市街化調整区域")
    warn.push({ icon: "warn", title: "市街化調整区域", body: "市街化を抑える区域です。原則として、開発や建築に都道府県・市の許可が必要です（都市計画法）。", warn: true });
  // 建築基準法の第3章（接道義務＝43条・用途地域の制限など）は都市計画区域・準都市計画区域の中だけにかかる（41条の2）が、区域の外でも、知事が指定した区域では条例で接道などを決められる（68条の9。e-Gov で確認）
  const outsideArea = !z.tokei && !z.jyuntoshi && y === undefined && (outside || st?.layers.tokei === 1);
  if (outsideArea)
    warn.push({ icon: "plan", title: "都市計画区域の外", body: "都市計画区域・準都市計画区域の外では、接道義務（建築基準法43条）や用途地域の扱いが区域の中と違います。条例で決めている所もあるので（建築基準法68条の9）、この土地の扱いは市町村の建築の窓口で確認してください。" });
  // 計画線（都市計画施設の区域）の中に建てるには許可が要り（都市計画法53条1項）、許可される建物の決まりは 54条（e-Gov で確認）。
  // データの線は計画線（両側の線）で、地点が中かは決められないので、近さだけを言う（要注意の数に入れない。lib/roadmap/zoning.ts の ROAD_M）
  if (z.road !== undefined)
    warn.push({
      icon: "road",
      title: "都市計画道路が近い",
      body: `都市計画道路の計画線まで${meters(z.road)}（整備済みの道路も含む）。${PLAN_ROAD_RULE}計画線の位置と事業の段階は都市計画の担当で確認してください。`,
    });
  // 国のデータにこの市区町村の都市計画道路の線が無い（lib/roadmap/zoning.ts の planRoadNoData）ときは、黙らずにそう書く（黙ると
  // 「計画道路は無い」と読める）。データの有無の一覧を読めなかったときは言わない（要注意点の「データの時点を読めなかった」が言う）
  else if (st && planRoadNoData(z, st))
    warn.push({
      icon: "road",
      title: "都市計画道路のデータが無い",
      body: `国のデータにこの市区町村の都市計画道路の線がありません（近くに計画があるかは、データでは分かりません）。${PLAN_ROAD_RULE}計画の有無と計画線の位置は都市計画図で確認してください。`,
    });
  // 敷地が 2 つの地域にまたがると、建ぺい率・容積率は面積の割合で決まる（建築基準法52条7項・53条2項。e-Gov で確認）
  const near = z.youtoNear[0];
  if (near) {
    const b = youtoBorder(y, near);
    warn.push({ icon: "warn", title: b.title, body: `${b.text}敷地がまたがると、面積の割合で建ぺい率・容積率が決まります。` });
  }
  for (const p of z.others.filter((o) => o.layer === "chikukei"))
    warn.push({ icon: "plan", title: "地区計画の区域", body: `${p.name ? `「${p.name}」の` : ""}区域内です。用途・高さ・壁面の位置などに独自のルールがあることがあります（市区町村の地区計画の図書で確認）。`, warn: true });
  // 国のデータにこの市区町村の地区計画の区域が無い（lib/roadmap/zoning.ts の chikuNoData）ときは、黙らずにそう書く（要注意の数には入れない。
  // 要注意点の要確認「地区計画のデータが無い」と同じ。データの有無の一覧を読めなかったときは言わない）
  if (st && chikuNoData(z, st))
    warn.push({
      icon: "plan",
      title: "地区計画のデータが無い",
      body: "国のデータにこの市区町村の地区計画の区域がありません（物件が区域に入るかは、データでは分かりません）。区域の中では、用途・高さ・壁面の位置などに独自の決まりがあり、届出が要ることがあります。市区町村の都市計画図・窓口で確認してください。",
    });
  if (morido?.area) warn.push({ icon: "warn", title: morido.area.kind, body: `${moridoRule(morido.area.kind)}区域の指定は${morido.authority}が行います。`, warn: true });
  for (const h of hourei ? houreiGroups(hourei.hits) : []) warn.push({ icon: "warn", title: h.kind, body: `${h.text}。工事や建築に許可・制限があります。`, warn: true });
  if (tochi?.park && tochi.park !== "普通地域") warn.push({ icon: "warn", title: `自然公園の${tochi.park}`, body: "建物の新築・増築などに許可が必要です（自然公園法）。", warn: true });
  if (tochi?.agri === "農用地区域") warn.push({ icon: "warn", title: "農用地区域", body: "農地以外にすること（転用）は原則できません（農振法）。", warn: true });
  if (tochi?.forest === "保安林") warn.push({ icon: "warn", title: "保安林", body: "木を切ったり、土地の形を変えるのに許可が必要です（森林法）。", warn: true });

  // 防火（建築基準法61条・施行令136条の2）。防火地域は要注意点と同じく要注意の数に入れる（前は入れず、スマホの概要の要注意の数と
  // 法令のタブの「要注意」の数が食い違っていた）。並びは今までどおり
  if (z.bouka === "防火地域")
    base.push({ icon: "fire", title: "防火地域での建築制限", body: "階数3以上か延べ面積100㎡超は耐火建築物等、それ以外は準耐火建築物等にする必要があります（建築基準法61条）。", warn: true });
  else if (z.bouka === "準防火地域")
    base.push({ icon: "fire", title: "準防火地域での建築制限", body: "地上4階以上か延べ1,500㎡超は耐火建築物等、地上3階か延べ500㎡超は準耐火建築物等にする必要があります（建築基準法61条）。" });
  // 指定が無いときの題は「指定あり」と読まれないように、確かめることを題にする。防火・準防火のデータが国のデータに無い市区町村
  // （横浜市など。lib/roadmap/zoning.ts の noneLabel）では「指定はありません」と言わない（すぐ上の防火地域の札・PC の行の「データなし」と同じ）
  else if (z.tokei || z.jyuntoshi)
    base.push(
      noneLabel(st, "bouka") === "データなし"
        ? { icon: "fire", title: "防火地域・準防火地域の確認", body: `防火地域・準防火地域は${st ? "国のデータにありません" : "データがありません"}。指定と、屋根の不燃化などが要る法22条区域かは市区町村で確認してください。` }
        : { icon: "fire", title: "法22条区域かの確認", body: "防火地域・準防火地域の指定はありません（都市計画のデータ）。屋根の不燃化などが要る法22条区域かは市区町村で確認してください。" },
    );

  // 容積率の前面道路の幅による上限（建築基準法52条2項。e-Gov で確認）：前面道路（2 つ以上あれば幅の最大のもの）の幅が 12m 未満なら、
  // 幅（m）× 係数との小さい方。係数は 1号（低層住居専用・田園住居）0.4、2号（中高層住居専用・住居・準住居）0.4（特定行政庁が指定した
  // 区域では 0.6）、3号（そのほか）0.6（指定した区域では 0.4 か 0.8）。どの道路が前面道路か・その幅は分からないので、計算の例は出さない
  // （前は近くの道路の幅の区分の下限で計算した例を出していた）。建ぺい率の緩和は 53条
  if (y?.far) {
    const k = g === "low" ? "原則は幅（m）×0.4" : RESIDENTIAL.includes(g) ? "原則は幅（m）×0.4（特定行政庁が指定した区域では0.6）" : "原則は幅（m）×0.6（特定行政庁が指定した区域では0.4か0.8）";
    base.push({
      icon: "volume",
      title: "容積率の上限",
      body: `指定容積率は${y.far}%。前面道路の幅が12m未満なら、${k}との小さい方が上限です（建築基準法52条2項）。この土地の数値は窓口で確認してください。`,
    });
  }
  if (y?.bcr) {
    const fire = z.bouka === "防火地域" ? (y.bcr === 80 ? "防火地域内の耐火建築物等は建ぺい率の制限がかかりません" : "防火地域内の耐火建築物等は10%加わります") : z.bouka === "準防火地域" ? "準防火地域内の耐火・準耐火建築物等は10%加わります" : "";
    base.push({ icon: "volume", title: "建ぺい率の緩和", body: `指定建ぺい率は${y.bcr}%。${fire ? `${fire}。` : ""}角地は特定行政庁の指定で10%加わることがあります（建築基準法53条）。` });
  }

  // 高さ（斜線・日影・高度地区）。斜線制限（56条）・日影規制（56条の2）は建築基準法の第3章なので、都市計画区域・準都市計画区域の
  // 中だけにかかる（41条の2）。区域の外では書かず、高さなどを条例で決められること（68条の9）と確かめる先を書く（e-Gov で確認。
  // 前は檜原村のような区域の外でも、斜線制限・日影規制がかかるように書いていた）
  if (outsideArea)
    base.push({ icon: "sun", title: "高さの制限", body: "都市計画区域・準都市計画区域の外です。建物の高さなどの制限を条例で決めている所もあります（建築基準法68条の9）。この土地の扱いは市町村の建築の窓口で確認してください。" });
  else {
    const slope = slopeRule(g, z.koudoti);
    const shade = shadeRule(g);
    base.push({ icon: "sun", title: "高さの制限", body: `斜線制限：${slope.value}（${slope.sub}）。日影規制：${shade.value}（${shade.sub}）。` });
  }
  if (z.koudoti) base.push({ icon: "sun", title: "高度地区", body: "高度地区の指定があります。建物の高さの上限や北側の斜線が加わります（種類は市区町村の都市計画図で確認）。" });

  if (buildingYear !== undefined && buildingYear <= 1981)
    warn.push({ icon: "old", title: "建物の建築年", body: `データ上の建築年は${buildingYear}年です。1981年5月以前に確認を受けた建物は旧耐震基準の可能性があります。`, warn: true });

  return [...warn, ...base];
}

/**
 * 短い一覧（スマホの法令のタブの「建築時の注意点」の行の「N件：…・…・…」）に出す注意：要注意の数に入る注意（warn）を先に、ほかは
 * 今の並びのまま n 件。前は並びのまま先頭の 3 件で、「要注意 2」と数えた防火地域が一覧に出ず、数えない「都市計画道路のデータが無い」
 * などが先に出ていた
 */
export const notePreview = (notes: readonly Note[], n = 3): Note[] => [...notes.filter((x) => x.warn), ...notes.filter((x) => !x.warn)].slice(0, n);
