// 検索したときの「地球から土地までズーム」の、宇宙の背景と先読み（軽い部品だけ。地図の部品は components/app/globe-flight.tsx で、
// 使うときに読む）。宇宙の背景は components/app/mobile-app.tsx が押した瞬間に出し、その上に地球の地図が重なる

import { slowLink } from "@/lib/app/idle";
import { flightMood, LOOKS, NASA_DAY, NASA_NIGHT } from "./flight-look";

/** 遠くの地球の絵（NASA GIBS の Blue Marble。地形と海底の陰影つき。ズーム 8 まで） */
export const NASA_TILES = NASA_DAY;

/** 宇宙（中ほどが少し明るい紺から黒へ）と星（決まった並び。毎回同じ空） */
export const SPACE_BACKGROUND = (() => {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const dots: string[] = [];
  for (let i = 0; i < 70; i++) {
    const size = rnd() < 0.85 ? 1 : 1.6;
    const a = (0.35 + rnd() * 0.65).toFixed(2);
    dots.push(`radial-gradient(${size}px ${size}px at ${(rnd() * 100).toFixed(1)}% ${(rnd() * 100).toFixed(1)}%, rgba(255,255,255,${a}) 50%, transparent 51%)`);
  }
  dots.push("radial-gradient(130% 90% at 50% 45%, #0d1b3d 0%, #050a18 55%, #010207 100%)");
  return dots.join(",");
})();

/** はじめに見える地球の絵（ズーム 1〜2 のアジア・太平洋のあたり）。ホームを開いている間に読んでおく */
const FIRST_TILES: [number, number, number][] = [
  [1, 1, 0],
  [1, 1, 1],
  [1, 0, 0],
  [1, 0, 1],
  [2, 3, 1],
  [2, 3, 2],
  [2, 2, 1],
  [2, 2, 2],
];

/** 地図を描く裏方（ワーカー）のファイル。public/maplibre/<版>/ にある（scripts/copy-maplibre-worker.mjs）。版は package.json の maplibre-gl と同じ */
const WORKER_FILES = ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"];

/** 先読みで測った回線の速さを信じる長さ（これより前に測ったものは、測り直すまで「そろっていない」。回線は変わるので） */
export const READY_FOR_MS = 5 * 60_000;

let warmed = false;
/** 先読みの結果（演出を出すかに使う。components/app/flight-plan.ts）。ms は先読みにかかった長さ、at は測り終えた時 */
let prepared: { ready: boolean; ms: number | null; at: number } = { ready: false, ms: null, at: 0 };
/** 何回目の先読みか（測り直しを始めたら、前の先読みの結果は使わない） */
let round = 0;
let watching = false;

/** 測った速さを捨てて、測り直す（回線がつながり直した・アプリに戻ってきた・回線の種類が変わった・古くなった） */
function remeasure() {
  if (!warmed && !prepared.ready) return;
  warmed = false;
  prepared = { ready: false, ms: null, at: 0 };
  prefetchFlight();
}

/**
 * 演出の部品・裏方・最初の地球の絵がそろったか、そろうまでの長さ（まだ・失敗なら ready は false）。
 * 測ってから READY_FOR_MS を過ぎていたら、そろっていないことにして測り直す（前はページを開いたときに 1 回だけ測り、
 * そのあと回線が弱くなっても飛んで、結果を読めるまで 5 秒ほど長く待たせていた）
 */
export function flightReady(): { ready: boolean; ms: number | null } {
  if (prepared.ready && performance.now() - prepared.at > READY_FOR_MS) remeasure();
  return prepared;
}

/** 回線が変わったかもしれないとき（つながり直した・アプリに戻ってきた・回線の種類が変わった）に測り直す */
function watchLink() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener("online", remeasure);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") remeasure();
  });
  (navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener?.("change", remeasure);
}

/** 絵を 1 枚読む（届いたら true） */
function loadImage(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

/** 地球の演出の部品・地図の裏方のファイル（約 0.5MB。はじめて飛ぶときの待ちのいちばん大きいところ）・はじめに見える地球の絵
 *  （夕方のあと・夜は街明かりの絵も）を、先に読んでおく（端末に残るので、飛ぶときは読み直さずに済む）。そろったか・かかった長さを
 *  残す（遅い・そろわないときは飛ばない）。そろわなかったときは、次に呼ばれたときに読み直す */
export function prefetchFlight(): void {
  watchLink();
  // 回線が遅い・データを節約する設定では読まない（約 1.5MB。調べるデータの読み込みとぶつかって下調べを遅くする。演出も、
  // この先読みが WEAK_MS（2.5 秒）で終わらないので、前から出していなかった。PERF-05）。回線が変われば watchLink からまた来る
  if (warmed || slowLink()) return;
  warmed = true;
  const me = ++round;
  const t0 = performance.now();
  const parts = import("./globe-flight")
    .then(({ MAPLIBRE_VERSION }) => Promise.all(WORKER_FILES.map((f) => fetch(`/maplibre/${MAPLIBRE_VERSION}/${f}`).then((r) => r.ok))))
    .then((oks) => oks.every(Boolean))
    // 先に読めなくても（オフラインなど）、飛ばないだけ（飛ぶときに読めなければ演出を飛ばす。mobile-app.tsx の FlightRetry）
    .catch(() => false);
  const sets = LOOKS[flightMood()].lights > 0 ? [NASA_TILES, NASA_NIGHT] : [NASA_TILES];
  const tiles = sets.map((t) => Promise.all(FIRST_TILES.map(([z, x, y]) => loadImage(t.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y))))));
  void Promise.all([parts, tiles[0]]).then(([ok, day]) => {
    if (me !== round) return;
    const ready = ok && day.filter(Boolean).length >= 6;
    const now = performance.now();
    prepared = { ready, ms: Math.round(now - t0), at: now };
    if (!ready) warmed = false;
  });
}
