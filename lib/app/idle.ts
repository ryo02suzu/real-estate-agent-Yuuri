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
  const go = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(() => fn(), { timeout: fallbackMs * 2 });
    else timer = window.setTimeout(fn, fallbackMs);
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
