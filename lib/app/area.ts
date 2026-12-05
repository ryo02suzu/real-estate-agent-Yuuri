// 筆の形から求める面積（地図データ上の面積）。登記所備付地図の筆は数mずれることがあり、公簿（登記簿）の地積とも違うので、
// 画面では「面積（地図データ上）」と書き、公簿の地積は登記事項証明書で確かめるよう添える
import { tileBounds, type LngLat, type Parcel, type ParcelPiece } from "../roadmap/parcel";

/** 1坪（m²）＝ 400/121 */
export const TSUBO_M2 = 400 / 121;

/** 輪を四角（経緯度 [西, 南, 東, 北]）で切り抜く（タイルののりしろで重なった部分を数えないため） */
export function clipRing(ring: LngLat[], [w, s, e, n]: [number, number, number, number]): LngLat[] {
  const edges: ((p: LngLat) => boolean)[] = [([x]) => x >= w, ([x]) => x <= e, ([, y]) => y >= s, ([, y]) => y <= n];
  const cross = (a: LngLat, b: LngLat, i: number): LngLat => {
    const v = [w, e, s, n][i];
    if (i < 2) {
      const t = (v - a[0]) / (b[0] - a[0]);
      return [v, a[1] + (b[1] - a[1]) * t];
    }
    const t = (v - a[1]) / (b[1] - a[1]);
    return [a[0] + (b[0] - a[0]) * t, v];
  };
  let out = ring;
  edges.forEach((inside, i) => {
    const src = out;
    out = [];
    for (let k = 0; k < src.length; k++) {
      const cur = src[k];
      const prev = src[(k + src.length - 1) % src.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur, i));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur, i));
    }
  });
  return out;
}

/** 輪の面積（m²）。最初の点からのずれ（m）で測る（大きな数どうしの引き算で桁が落ちないように） */
export function ringAreaM2(ring: LngLat[]): number {
  if (ring.length < 3) return 0;
  const [lng0, lat0] = ring[0];
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110_950;
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    s += (x1 - lng0) * kx * (y2 - lat0) * ky - (x2 - lng0) * kx * (y1 - lat0) * ky;
  }
  return Math.abs(s) / 2;
}

/** 筆の面積（m²）。タイルごとの部分をそのタイルの範囲で切り抜いて足す。穴（内側の輪）は引く */
export function parcelAreaM2(parcel: Parcel): number | undefined {
  let total = 0;
  for (const piece of parcel.pieces) {
    const bounds = tileBounds(piece.tile[0], piece.tile[1]);
    for (const poly of piece.polygons) poly.forEach((ring, i) => (total += (i === 0 ? 1 : -1) * ringAreaM2(clipRing(ring, bounds))));
  }
  return total > 0 ? total : undefined;
}

/**
 * 筆の平均の幅（m）＝ 2 × 面積 ÷ 周りの長さ。長さ L・幅 w の細長い土地ではおよそ w、正方形なら一辺の半分（道路の筆 51-3 は 12m ほど、
 * 川越市郭町1丁目1 のような大きな四角い土地は 50m 以上）。タイルごとの部分をタイルの範囲で切り抜いて足し、切り抜いてできた辺
 * （タイルの境目）は周りに入れない（タイルの切れ目で幅が変わらないように）。道路などの隣の筆を見分けるのに使う（lib/roadmap/parcel.ts）
 */
export function averageWidthM(pieces: readonly ParcelPiece[]): number | undefined {
  let area = 0;
  let perim = 0;
  for (const piece of pieces) {
    const b = tileBounds(piece.tile[0], piece.tile[1]);
    const [w, s, e, n] = b;
    const kx = 111_320 * Math.cos((((s + n) / 2) * Math.PI) / 180);
    // 切り抜いてできた辺：両端がタイルの同じ辺の上にある
    const cut = (p: LngLat, q: LngLat) => (p[0] === w && q[0] === w) || (p[0] === e && q[0] === e) || (p[1] === s && q[1] === s) || (p[1] === n && q[1] === n);
    for (const poly of piece.polygons)
      poly.forEach((ring, i) => {
        const c = clipRing(ring, b);
        area += (i === 0 ? 1 : -1) * ringAreaM2(c);
        for (let k = 0; k < c.length; k++) {
          const p = c[k];
          const q = c[(k + 1) % c.length];
          if (!cut(p, q)) perim += Math.hypot((q[0] - p[0]) * kx, (q[1] - p[1]) * 110_950);
        }
      });
  }
  return area > 0 && perim > 0 ? (2 * area) / perim : undefined;
}

/**
 * 坪の数（千の位の区切り付き）：「50.3」「1,234.5」。公図から推定した筆・市の地番参考図の筆（rough）は整数の目安「8,724」。
 * 「約」は呼ぶ側で付ける（㎡と並べる所は前の「約」1つで足りる）
 */
export function tsuboNum(m2: number, rough = false): string {
  const t = m2 / TSUBO_M2;
  return rough ? Math.round(t).toLocaleString("ja-JP") : Number(t.toFixed(1)).toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 「約123.45㎡（約37.34坪）」 */
export function areaText(m2: number): string {
  const f = (v: number) => v.toLocaleString("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `約${f(m2)}㎡（約${f(m2 / TSUBO_M2)}坪）`;
}

/**
 * 地図データ上の面積の数字（㎡）。登記所備付地図の筆は1㎡単位（地図の座標と面積の測り方の誤差より細かい桁は出さない）。
 * 公図から推定した筆・市の地番参考図の筆は10㎡単位の目安
 */
export function areaLabel(m2: number, rough: boolean): string {
  return (rough ? Math.round(m2 / 10) * 10 : Math.round(m2)).toLocaleString("ja-JP");
}
