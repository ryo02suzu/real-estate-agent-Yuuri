// 地番の索引の読み込み。市区町村コードごとの JSON（scripts/parcel-tiles/build_pref.py の write_index。R2 の parcels/<年>/index/<code>.json）に、
// 地番区域 → [z16 のタイル x, y, そのタイルの地番の番号（枝番の前）の最小, 最大] が入っている。地番検索は、まずこの索引で番号が入っている
// タイルを開く（広い大字で、国土地理院の町の代表点から遠い所にある筆も探せる）。読めなければ null（今までの探し方だけを使う）
import { netJson, SOURCE } from "../net";
import { PARCEL_DATA } from "./parcel-data";

export type ParcelIndex = {
  v: 1;
  z: number;
  /**
   * 1 なら、地番の頭（甲乙丙・イロハ・十二支・「◯号」など）ごとに範囲が分かれている（頭のある地番の範囲は5つ目に頭。2026-11-15 から）。
   * 無ければ前の形（頭を外した番号だけの範囲で、頭の違う地番もまとめて数えている）
   */
  h?: 1;
  /** 地番区域 → [x, y, 最小, 最大][]（頭ごとに分けた索引では、頭のある地番の範囲は [x, y, 最小, 最大, 頭]） */
  k: Record<string, ([number, number, number, number] | [number, number, number, number, string])[]>;
};

const cache = new Map<string, Promise<ParcelIndex | null>>();

/** 市区町村コード（5桁）の索引。置き場所が設定されていない・無い（404）・形が違うときは null */
export function loadParcelIndex(code: string, template: string = PARCEL_DATA.index): Promise<ParcelIndex | null> {
  if (!template || !/^\d{5}$/.test(code)) return Promise.resolve(null);
  const url = template.replace("{code}", code);
  let p = cache.get(url);
  if (!p) {
    // 索引は地番検索を速くするためのもの（無くても探せる）なので、人を待たせすぎないよう読み直しは 1 回だけ
    p = netJson<Partial<ParcelIndex>>(url, { source: SOURCE.store, accept: [404], retries: 1, timeoutMs: 10_000 })
      .then((j) => (j && j.v === 1 && j.z === 16 && j.k && typeof j.k === "object" ? (j as ParcelIndex) : null))
      .catch(() => {
        // 通信の失敗は覚えない（戻れば読み直す）
        cache.delete(url);
        return null;
      });
    cache.set(url, p);
  }
  return p;
}
