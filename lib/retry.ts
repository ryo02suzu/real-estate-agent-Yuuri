// 通信でない処理を、少し待ってもう一度だけ試す。データの読み込み（通信）の読み直しは lib/net.ts がする（ここで重ねて読み直すと、
// 失敗を出すまでが倍に延びる）
export async function withRetry<T>(fn: () => Promise<T>, { retries = 1, delayMs = 1200 } = {}): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (retries <= 0) throw e;
    await new Promise((r) => setTimeout(r, delayMs));
    return withRetry(fn, { retries: retries - 1, delayMs: delayMs * 2 });
  }
}
