// 「次にやること」の済んだ印。物件（地点）ごとに端末の localStorage にだけ置く（顧客物件なのでサーバーには送らない）。
// プライベートブラウズ等で localStorage が使えなければ、印は残らないが画面は動く
const KEY = "michilu:checklist";
/** 覚えておく物件の数（古いものから消す） */
const MAX = 100;

/**
 * 物件ごとの印。auto：済みのうち MICHILU が付けたもの（道路種別と幅員の答えがそろったとき。答えを全部消したら外す。人が付けた印は外さない）。
 * off：人が済みを外したもの（そのあとは、答えが空から入ったときだけ MICHILU が付け直す）。どちらも無い古い印は、人が付けたものとして扱う
 */
type Entry = { done: string[]; auto?: string[]; off?: string[]; at: number };
type Stored = Record<string, Entry>;

/** 済んだやることの印と、そのうち MICHILU が付けた印（auto）・人が外した印（off） */
export type Marks = { done: Set<string>; auto: Set<string>; off: Set<string> };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((d): d is string => typeof d === "string") : []);

/** 物件の鍵（地点。同じ物件を住所と地図で調べても同じになるよう、緯度・経度を5桁で） */
export const checklistKey = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;

function load(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Stored) : {};
  } catch {
    return {};
  }
}

function save(all: Stored): void {
  // 古い物件から消して、覚える数を抑える
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  const kept: Stored = {};
  for (const k of keys.slice(0, MAX)) kept[k] = all[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // 保存できなくても画面は続ける
  }
}

/** 書き出し用：全部 */
export function exportChecklist(): Stored {
  return load();
}

/** 読み込み（書き出したファイルから）：足すだけ。同じ物件は印を合わせる。足した物件の数を返す */
export function mergeChecklist(incoming: Stored): number {
  const all = load();
  let added = 0;
  for (const [k, v] of Object.entries(incoming ?? {})) {
    if (!v || !Array.isArray(v.done)) continue;
    const mine = all[k];
    const mineDone = new Set(mine?.done ?? []);
    const theirs = new Set(strings(v.done));
    const done = new Set([...mineDone, ...theirs]);
    if (!mine || done.size > mine.done.length) added++;
    // MICHILU が付けた印は、どちらでも MICHILU が付けたときだけそのまま（片方で人が付けていれば人の印。答えを消しても外さない）
    const mineAuto = new Set(mine?.auto ?? []);
    const theirAuto = new Set(strings(v.auto));
    const auto = [...done].filter((d) => (!mineDone.has(d) || mineAuto.has(d)) && (!theirs.has(d) || theirAuto.has(d)));
    const off = [...new Set([...(mine?.off ?? []), ...strings(v.off)])].filter((d) => !done.has(d));
    all[k] = { done: [...done], ...(auto.length ? { auto } : {}), ...(off.length ? { off } : {}), at: Math.max(mine?.at ?? 0, typeof v.at === "number" ? v.at : 0) };
  }
  save(all);
  return added;
}

/** 済んだやることの印（id の集まり） */
export function loadDone(key: string): Set<string> {
  return new Set(load()[key]?.done ?? []);
}

/** 済んだやることの印と、MICHILU が付けた印・人が外した印 */
export function loadMarks(key: string): Marks {
  const e = load()[key];
  return { done: new Set(e?.done ?? []), auto: new Set(strings(e?.auto)), off: new Set(strings(e?.off)) };
}

/** 印を変えて残し、変えたあとの印を返す（残せなくても、変えたあとの印は返す） */
function update(key: string, change: (m: Marks) => void): Marks {
  const all = load();
  const m: Marks = { done: new Set(all[key]?.done ?? []), auto: new Set(strings(all[key]?.auto)), off: new Set(strings(all[key]?.off)) };
  change(m);
  if (m.done.size || m.off.size) all[key] = { done: [...m.done], ...(m.auto.size ? { auto: [...m.auto] } : {}), ...(m.off.size ? { off: [...m.off] } : {}), at: Date.now() };
  else delete all[key];
  save(all);
  return m;
}

/** 人が済・未済を入れ替える（チェックの印・「済みにする」）。人の印になる（外したら、そのことも覚える） */
export function toggleMarks(key: string, id: string): Marks {
  return update(key, (m) => {
    if (m.done.has(id)) {
      m.done.delete(id);
      m.off.add(id);
    } else {
      m.done.add(id);
      m.off.delete(id);
    }
    m.auto.delete(id);
  });
}

/** 済・未済を入れ替えて、保存後の印を返す */
export function toggleDone(key: string, id: string): Set<string> {
  return toggleMarks(key, id).done;
}

/** MICHILU が済みにする（on）・MICHILU が付けた済みだけを外す（on でない。人が付けた済みは外さない） */
export function autoMark(key: string, id: string, on: boolean): Marks {
  return update(key, (m) => {
    if (on) {
      m.done.add(id);
      m.auto.add(id);
      m.off.delete(id);
    } else if (m.auto.has(id)) {
      m.done.delete(id);
      m.auto.delete(id);
    }
  });
}
