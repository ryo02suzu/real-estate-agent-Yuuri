// 急がない読み込み（先読み）を始める時と、回線の様子（PERF-05・PERF-01）

type Connection = { saveData?: boolean; effectiveType?: string };

/**
 * 回線が遅い・データを節約する設定か（ブラウザの navigator.connection。Android の Chrome などだけにある。
 * iPhone の Safari には無いので、いつも false）。3g は「測った速さが 3G くらい」の意味（往復 0.27 秒以上・0.7Mbps 未満など）
 */
export function slowLink(): boolean {
  const c = typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: Connection }).connection : undefined;
  return !!c?.saveData || c?.effectiveType === "slow-2g" || c?.effectiveType === "2g" || c?.effectiveType === "3g";
}

/** 先に読み終えたいもの（loadFirst）。読めなくても、終われば次へ進む */
let first: Promise<unknown> = Promise.resolve();

/**
 * 先に読み終えたいもの（調べる部品。app/page.tsx）を知らせる。急がない先読み（afterLoadIdle・afterFirst。スマホのホームの地球の演出）は、
 * これが終わるまで始めない（遅い回線で、調べる部品と先読みが回線を取り合い、最初の検索が遅くならないように。PERF-01）
 */
export function loadFirst(p: Promise<unknown>): void {
  first = Promise.allSettled([first, p]);
}

/** 先に読み終えたいもの（loadFirst）が終わってから fn を呼ぶ（もう終わっていれば、すぐ）。戻り値で取り消せる */
export function afterFirst(fn: () => void): () => void {
  let cancelled = false;
  void first.then(() => !cancelled && fn());
  return () => {
    cancelled = true;
  };
}

/**
 * ページを読み終えて（load）、手が空いたら fn を呼ぶ（requestIdleCallback。無いブラウザ（Safari など）は、読み終えてから
 * fallbackMs 後）。画面の部品を読んでいる間に急がない物を読み始めて、使えるようになるのを遅らせないため。
 * 戻り値で取り消せる
 */
export function afterLoadIdle(fn: () => void, fallbackMs = 2500): () => void {
  if (typeof window === "undefined") return () => {};
  let idle = 0;
  let timer = 0;
  let cancelled = false;
  // 先に読み終えたいもの（loadFirst）があれば、それも待つ
  const run = () => void first.then(() => !cancelled && fn());
  const go = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: fallbackMs * 2 });
    else timer = window.setTimeout(run, fallbackMs);
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", go);
    if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
    if (timer) window.clearTimeout(timer);
  };
}
