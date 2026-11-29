// 地図で場所を選ぶ前に、印（タップした地点）の下の筆を見せる。
// 住所で調べたあと「場所を直す」で地図の点を選ぶとき、数mずれると前の道路の筆に乗る。選んでから気付くのでは遅いので、
// 選ぶ前に「この地点の筆」を 1 行で出す（スマホの「地図で物件の場所を選ぶ」の板・地図の「ここで調べる」の吹き出し）。
// 道路らしい筆の見分け方は、結果の画面と同じ決まり（parcel-card.tsx の pointOffLot → lib/roadmap/parcel.ts の roadLikeLot）。
// 読んでいる途中・この地点に筆が無い・この辺りはデータが無い・読めなかった、を分けて言う。案内だけで、選ぶことは止めない。
// 筆のタイルは、結果の画面と同じ公開データをブラウザから直接読む（地点を MICHILU のサーバーには送らない）
import { areaLabel, parcelAreaM2 } from "@/lib/app/area";
import { lotOkIn, lotOkKey, lotOkSnapshot } from "@/lib/app/lot-ok";
import { adjacentParcels, chibanLabel, isLotChiban, kuikiLabel, parcelAt, parcelMark, registryChiban, tileOf, type Parcel, type ParcelSource } from "@/lib/roadmap/parcel";
import { pmtilesParcelSource } from "@/lib/roadmap/parcel-tiles";
import { pointOffLot } from "./parcel-card";

export type LotUnder =
  | { status: "loading" }
  /** 筆のデータを読めなかった（通信の失敗など） */
  | { status: "error" }
  /** この辺りは筆の地図データが無い（タイルが無い） */
  | { status: "no_data" }
  /** 地図データはあるが、この地点には筆が無い */
  | { status: "none" }
  /** off：道路・水路（地番なし）の筆か、隣地のとても多い筆（道路など物件の外の土地の可能性） */
  | { status: "lot"; parcel: Parcel; off?: "道路" | "水路" | "large" };

/**
 * 地点の筆を読む。失敗しても投げない（選ぶことを止めないよう、「読めなかった」として返す）。
 * 「この筆で進める」を押してある大きな筆（lib/app/lot-ok.ts）は、道路らしい筆としない
 */
export async function lotUnderAt(lat: number, lng: number, source: ParcelSource = pmtilesParcelSource): Promise<Exclude<LotUnder, { status: "loading" }>> {
  try {
    const parcel = await parcelAt(lat, lng, source);
    if (!parcel) {
      const [x, y] = tileOf(lat, lng);
      return { status: (await source.tile(x, y)) ? "none" : "no_data" };
    }
    const neighbors = await adjacentParcels(parcel, source);
    const off = pointOffLot({ status: "ok", parcel, kind: "picked", neighbors, accepted: lotOkIn(lotOkSnapshot(), lotOkKey(parcel)) });
    return { status: "lot", parcel, ...(off ? { off } : {}) };
  } catch {
    return { status: "error" };
  }
}

/**
 * 画面の 1 行。aim：道路らしい筆のときの直し方（スマホの選ぶ画面は「建物の上に合わせてください」、吹き出しは「建物の上を選んでください」）。
 * kuiki：地番区域の名前も書く（町名が横に出ていない吹き出し）。地番は登記の地番（地図データの印「51-3W2」は出さない）。
 * 道路らしい筆の地番・面積は書かない（物件の土地の数字に見えるので。結果の画面と同じ）
 */
export function lotUnderText(u: LotUnder, { aim, kuiki = false }: { aim: string; kuiki?: boolean }): string {
  if (u.status === "loading") return "この地点の筆：読み込み中…";
  if (u.status === "error") return "筆のデータを読み込めませんでした（このまま調べられます）";
  if (u.status === "no_data") return "この辺りは筆のデータなし（このまま調べられます）";
  if (u.status === "none") return "この地点は筆のデータなし（このまま調べられます）";
  if (u.off === "large") return `道路などの筆の可能性（${aim}）`;
  if (u.off) return `${u.off}の筆の上です。${aim}`;
  const p = u.parcel;
  // 筆界未定地・無地番の土地など、地番の無い筆は呼び方だけ
  if (!isLotChiban(p.chibanRaw)) return `この地点の筆：${chibanLabel(p.chibanRaw)}`;
  const area = parcelAreaM2(p);
  return `この地点の筆：${registryChiban(p.chibanRaw)}${parcelMark(p)}${kuiki ? `（${kuikiLabel(p.kuiki)}）` : ""}${area ? `・約${areaLabel(area, !!(p.estimated || p.sanko))}㎡` : ""}`;
}
