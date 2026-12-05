// データの読み込み（ブラウザから公的な API・データの置き場を読む）は、すべてここを通す。
// - 応答が無いまま待ち続けない：応答（ヘッダー・本文の続き）が timeoutMs 来なければ打ち切る。全体の時間の上限ではないので、
//   遅くても届き続けている間は待つ（400kbps の回線でも全部読める）
// - 一時的な失敗（通信の失敗・応答なし・408・425・429・5xx）は、少し待って読み直す（約 0.6 秒・1.8 秒・5 秒。ばらつきを付ける。
//   Retry-After は 10 秒まで従う）。401・403・404 などは読み直さない（何度読んでも同じ）
// - ただし応答が無いまま時間切れになったときは、読み直すのは 1 回まで（返事が 1 つも無いときは、1 回の待ちが 30 秒以上の大きい
//   ファイルは読み直さない）。応答しないサーバーを、約 30 秒で「応答がありません」にする（前は 15 秒 × 4 回と待ちで約 70 秒）。
//   すぐ返ってくる失敗は 3 回まで
// - オフラインの間は読み直しの回数を使わず、つながるまで待つ（offline: "fail" ならすぐ失敗にする。住所検索のように人が待っている所）
// - 失敗は、種類（kind）と提供元（source）の付いた NetError にする。画面の言い方を種類で分けられるように
//   （docs/features.md の 200。言い方は words-res の決まり）。失敗に残すのは提供元の名前と HTTP の状態だけで、
//   URL（住所・座標・タイルの番号が入る）は残さない
// - 同じサイトの読み込みは転送（リダイレクト）を追わない。保護されたプレビューのログイン画面への転送を「ログインが切れている」と分けるため
// - 1 回読むごとに、結果を「通信の診断」（lib/diag.ts。このタブのメモリの中だけ）に残す。残すのはデータの名前と置き場・結果・時間で、URL は残さない
// 通信でない処理の読み直しは lib/retry.ts
import { checkBuild, diagRead, noteLoginWall, notePart } from "./diag";

/**
 * 失敗の種類。offline：オフライン、noanswer：応答なし（時間切れ・つながらない）、server：サーバーの失敗（status に HTTP の状態）、
 * blocked：ログインが切れている・断られた（401・403・ログイン画面への転送）、gone：置き場所に無い（404・410）、unreadable：データの形が読めない
 */
export type NetErrorKind = "offline" | "noanswer" | "server" | "blocked" | "gone" | "unreadable";

/** 提供元の呼び方（利用者の言葉で。画面の「〈提供元〉から応答がありません」に入る） */
export const SOURCE = {
  gsi: "国土地理院",
  hazard: "国土交通省（ハザードマップ）",
  /** R2 とサイトの /data のファイル */
  store: "MICHILU のデータ置き場",
  /** 道路種別のデータ（ArcGIS の公開レイヤ）。持ち主は市区町村のことも県のこともあるので「自治体」（確かめ直し 7） */
  city: "自治体のデータ",
} as const;

export class NetError extends Error {
  readonly kind: NetErrorKind;
  /** 提供元（SOURCE の呼び方） */
  readonly source: string;
  /** HTTP の状態（server・blocked・gone のとき。転送は 0） */
  readonly status?: number;
  /**
   * 同じサイトの 401・403・転送で断られた（保護されたプレビューのログインが切れた。ページを読み込み直すとログインできる）。
   * ほかの置き場・提供元（R2・国土地理院など）に断られたときは付かない（ページを読み込み直しても直らない）
   */
  readonly login?: true;
  constructor(kind: NetErrorKind, source: string, status?: number, login = false) {
    super(`${source}：${kind}${status !== undefined ? `（${status}）` : ""}`);
    this.name = "NetError";
    this.kind = kind;
    this.source = source;
    if (status !== undefined) this.status = status;
    if (login) this.login = true;
  }
}

/** 失敗が NetError なら、その種類と提供元（フックが画面の言い方を決めるのに使う）。ほかの失敗は undefined */
export const netErrorOf = (e: unknown): NetError | undefined => (e instanceof NetError ? e : undefined);

export type NetOptions = {
  /** 提供元（SOURCE の呼び方） */
  source: string;
  /** 応答が無いまま待つ時間（ミリ秒）。ヘッダー・本文の続きが届くたびに数え直す。既定 15 秒 */
  timeoutMs?: number;
  /** 失敗したときに読み直す回数（既定 3。最初の 1 回とは別に数える） */
  retries?: number;
  /** 止める合図（検索が新しい検索に置き換わったときなど） */
  signal?: AbortSignal;
  /** 失敗にしない HTTP の状態（404 を「この場所には無い」として読む所）。netRead・netJson は、この状態のとき null を返す */
  accept?: number[];
  /** オフラインのとき：wait は、つながるまで待つ（既定）。fail は、すぐ offline の失敗にする */
  offline?: "wait" | "fail";
  /** fetch に渡す設定（headers・cache・credentials など。signal は上の signal を使う） */
  init?: RequestInit;
};

/** 読み直すまでの待ち（ミリ秒。0.5〜1.5 倍のばらつきを掛ける） */
const WAITS = [600, 1800, 5000];
/**
 * 画面そのものの部品（PC の画面）を読み直すまでの待ち。読めないあいだ画面は「読み込み中…」のままなので、待ちを短くして、
 * 読めなければ約 10 秒までに「読み込めませんでした」を出す（前は 20〜30 秒かかっていた）。読み直すのは読めなかった（失敗した）
 * ときだけで、遅いだけなら読み終えるまで待つ
 */
export const QUICK_WAITS = [400, 1200, 2500];
/** 1 回の待ちがこれ以上なら、時間切れのあと読み直さない（大きいファイル。待ちがすでに長い） */
const LONG_WAIT_MS = 30_000;
/**
 * 応答が無いまま時間切れになった失敗（すぐ返ってくる通信の失敗と分けて、読み直しを 1 回までにする）。head は返事（ヘッダー）が
 * 1 つも無かった、body は本文の途中で止まった
 */
const timedOut = new WeakMap<NetError, "head" | "body">();
function timeoutError(source: string, phase: "head" | "body"): NetError {
  const e = new NetError("noanswer", source);
  timedOut.set(e, phase);
  return e;
}
/** Retry-After に従う上限 */
const MAX_RETRY_AFTER = 10_000;
/** 本文を持てない HTTP の状態 */
const NULL_BODY = new Set([101, 103, 204, 205, 304]);

const retryable = (status: number) => status === 408 || status === 425 || status === 429 || status >= 500;

/*
 * ブラウザの「オフライン」の印（navigator.onLine）が、つながっているのに false のままのことがある（VPN・一部の端末）。前はその間、
 * 読み込みが online の合図をいつまでも待ち、何も読めなかった。待っている間は、このサイトの小さいファイル（PROBE_URL。住所・座標は
 * 入らない）を 5 秒後と、そのあと 15 秒ごとに 1 回読んでみて、読めたら印が違うとみなす（isOffline は false。次の offline の合図・
 * 読んでみて読めなかった・通信の失敗で戻す）。人が待っている住所検索（offline: "fail"）は、失敗にする前に 1 回だけ読んでみる
 */
/** 読んでみるファイル（このサイトの小さいファイル） */
export const PROBE_URL = "/manifest.webmanifest";
/** 待ち始めてから最初に読んでみるまで・そのあとの間・1 回の待ちの上限 */
export const PROBE_FIRST_MS = 5_000;
export const PROBE_EVERY_MS = 15_000;
const PROBE_TIMEOUT_MS = 8_000;
/** 印が違うと分かった・戻した（useOffline が読み直す） */
export const ONLINE_FLAG_EVENT = "michilu:online-flag";
let flagWrong = false;
function setFlagWrong(v: boolean): void {
  if (flagWrong === v) return;
  flagWrong = v;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ONLINE_FLAG_EVENT));
}
const watched = new WeakSet<object>();
/** ブラウザの online・offline の合図が来たら、読んでみた結果は使わない（印がまた正しくなった） */
function watchFlag(): void {
  if (typeof window === "undefined" || watched.has(window)) return;
  watched.add(window);
  window.addEventListener("online", () => setFlagWrong(false));
  window.addEventListener("offline", () => setFlagWrong(false));
}

/** オフライン（端末がつながっていないと分かっている）か */
export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false && !flagWrong;

let probing: Promise<boolean> | null = null;
/** このサイトのファイルを 1 回読んでみる（同時に呼んでも 1 回）。読めたのに印がオフラインなら、印が違うとみなす */
function probe(): Promise<boolean> {
  if (typeof fetch === "undefined" || typeof location === "undefined") return Promise.resolve(false);
  watchFlag();
  return (probing ??= (async () => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), PROBE_TIMEOUT_MS);
    let ok = false;
    try {
      // 返事が来れば（転送・失敗の状態でも）つながっている
      await fetch(PROBE_URL, { cache: "no-store", redirect: "manual", signal: ac.signal });
      ok = true;
    } catch {
      ok = false;
    } finally {
      clearTimeout(t);
      probing = null;
    }
    setFlagWrong(ok && typeof navigator !== "undefined" && navigator.onLine === false);
    return ok;
  })());
}
/** 印がオフラインなら、本当に切れているか 1 回読んでみる（開いたときの「オフラインです」の一言。components/use-offline.ts） */
export function checkOnline(): void {
  if (isOffline()) void probe();
}

/** つながるのを待っているもの。いる間だけ、間をあけて読んでみる */
const waiters = new Set<() => void>();
let probeTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleProbe(ms: number): void {
  if (probeTimer !== undefined || !waiters.size) return;
  const t = setTimeout(() => {
    void probe().then((ok) => {
      if (probeTimer !== t) return;
      probeTimer = undefined;
      if (!ok || isOffline()) scheduleProbe(PROBE_EVERY_MS);
    });
  }, ms);
  probeTimer = t;
}

/** つながるまで待つ（止める合図が来たら、その理由で失敗） */
function waitOnline(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!isOffline() || typeof window === "undefined") return resolve();
    watchFlag();
    const done = () => {
      waiters.delete(on);
      // 誰も待たなくなったら、もう読んでみない
      if (!waiters.size) {
        clearTimeout(probeTimer);
        probeTimer = undefined;
      }
      window.removeEventListener("online", on);
      window.removeEventListener(ONLINE_FLAG_EVENT, onFlag);
      signal?.removeEventListener("abort", stop);
    };
    const on = () => {
      done();
      resolve();
    };
    const onFlag = () => {
      if (!isOffline()) on();
    };
    const stop = () => {
      done();
      reject(signal!.reason);
    };
    window.addEventListener("online", on);
    window.addEventListener(ONLINE_FLAG_EVENT, onFlag);
    signal?.addEventListener("abort", stop, { once: true });
    // 誰も待っていなかった：最初に読んでみるのは 5 秒後から数え直す
    if (!waiters.size) {
      clearTimeout(probeTimer);
      probeTimer = undefined;
    }
    waiters.add(on);
    scheduleProbe(PROBE_FIRST_MS);
  });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(t);
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** 同じサイトの URL か（ブラウザの外では違うとする） */
function sameOrigin(url: string): boolean {
  if (typeof location === "undefined") return false;
  try {
    return new URL(url, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

/** HTTP の状態（試験の作り物の応答には status が無いことがある） */
const statusOf = (res: Response) => (typeof res.status === "number" ? res.status : res.ok ? 200 : 0);

/** HTTP の状態 → 失敗。same：同じサイト（401・403 はログインの切れ） */
function statusError(status: number, source: string, same = false): NetError {
  if (status === 401 || status === 403) return new NetError("blocked", source, status, same);
  if (status === 404 || status === 410) return new NetError("gone", source, status);
  return new NetError("server", source, status);
}

/** Retry-After（秒か日時）→ 待つミリ秒 */
function retryAfter(res: Response): number | undefined {
  const v = res.headers?.get?.("Retry-After");
  if (!v) return undefined;
  const s = Number(v);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : Math.max(0, t - Date.now());
}

/** 読まない本文を捨てる（つないだままにしない） */
const drop = (res: Response) => void res.body?.cancel?.().catch(() => {});

/** 本文を読んでいる途中の失敗（Chromium は本文の失敗をただの TypeError に変えるので、ここに覚えておく） */
const bodyErrors = new WeakMap<Response, () => NetError | undefined>();

/** 1 回読む。応答が timeoutMs 来なければ打ち切る（本文は、続きを待っている間だけ数える） */
async function once(url: string, o: NetOptions, timeoutMs: number): Promise<Response> {
  const { signal, source } = o;
  const ac = new AbortController();
  const onAbort = () => ac.abort(signal!.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  const release = () => signal?.removeEventListener("abort", onAbort);
  /** p を待つ。応答が timeoutMs 来ない・止める合図が来たら、待つのをやめて通信も止める（通信が止まるのを待たない） */
  const wait = <T>(p: Promise<T>, phase: "head" | "body") =>
    new Promise<T>((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const done = () => {
        clearTimeout(t);
        signal?.removeEventListener("abort", stopped);
      };
      const stopped = () => {
        done();
        reject(signal!.reason);
      };
      const t = setTimeout(() => {
        done();
        ac.abort();
        reject(timeoutError(source, phase));
      }, timeoutMs);
      signal?.addEventListener("abort", stopped, { once: true });
      p.then(
        (v) => {
          done();
          resolve(v);
        },
        (e) => {
          done();
          reject(e);
        },
      );
    });
  let res: Response;
  try {
    res = await wait(fetch(url, { ...(sameOrigin(url) ? { redirect: "manual" as const } : {}), ...o.init, signal: ac.signal }), "head");
  } catch (e) {
    release();
    if (signal?.aborted) throw signal.reason ?? e;
    if (e instanceof NetError) throw e;
    // 印がオフラインのまま、読んでみて読めたので使っていた：通信の失敗なら、本当に切れたのかもしれない（また待って読んでみる）
    if (typeof navigator !== "undefined" && navigator.onLine === false) setFlagWrong(false);
    throw new NetError(isOffline() ? "offline" : "noanswer", source);
  }
  // 同じサイトの転送は、保護されたプレビューのログイン画面への転送（ページを読み込み直すとログインできる）
  if (res.type === "opaqueredirect") {
    release();
    throw new NetError("blocked", source, 0, true);
  }
  const body = res.body;
  if (!body || typeof body.getReader !== "function" || NULL_BODY.has(statusOf(res))) {
    release();
    return res;
  }
  const reader = body.getReader();
  let failed: NetError | undefined;
  const watched = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const r = await wait(reader.read(), "body");
        if (r.done) {
          release();
          ctrl.close();
        } else ctrl.enqueue(r.value);
      } catch (e) {
        release();
        void reader.cancel().catch(() => {});
        if (signal?.aborted) return ctrl.error(signal.reason ?? e);
        failed = e instanceof NetError ? e : new NetError(isOffline() ? "offline" : "noanswer", source);
        ctrl.error(failed);
      }
    },
    cancel(reason) {
      release();
      return reader.cancel(reason);
    },
  });
  const out = new Response(watched, { status: res.status, statusText: res.statusText, headers: res.headers });
  bodyErrors.set(out, () => failed);
  return out;
}

async function request<T>(url: string, o: NetOptions, read?: (res: Response) => Promise<T>): Promise<T | Response | null> {
  const { source, timeoutMs = 15_000, retries = 3, signal, accept = [], offline = "wait" } = o;
  let tries = 0;
  // 時間切れのあと読み直す回数（応答しないサーバーを待ち続けない）。返事が 1 つも無いとき、待ちの長い大きいファイルは読み直さない
  const left = { head: timeoutMs >= LONG_WAIT_MS ? 0 : 1, body: 1 };
  // 通信の診断に残す（データの名前と置き場は、ここで URL から決める。URL は残さない）
  const track = diagRead(url, source);
  for (;;) {
    signal?.throwIfAborted();
    if (isOffline()) {
      // 人が待っている所：失敗にする前に、本当に切れているか 1 回だけ読んでみる（印が違うだけなら、そのまま読む）
      if (offline === "fail" && !(await probe())) throw new NetError("offline", source);
      await waitOnline(signal);
    }
    let err: NetError;
    let wait: number | undefined;
    const diag = track(tries + 1);
    try {
      const res = await once(url, o, timeoutMs);
      const status = statusOf(res);
      if (res.ok || accept.includes(status)) {
        let out: T | Response | null;
        if (!read) out = res;
        else if (!res.ok) {
          drop(res);
          out = null;
        } else {
          try {
            out = await read(res);
          } catch (e) {
            // 本文の途中で切れた・止まった（読み直す）。ほかの失敗（形が違うなど）はそのまま
            throw bodyErrors.get(res)?.() ?? e;
          }
        }
        diag.ok(status, res.ok);
        return out;
      }
      drop(res);
      err = statusError(status, source, sameOrigin(url));
      if (!retryable(status)) throw err;
      wait = retryAfter(res);
      diag.fail(err);
    } catch (e) {
      diag.fail(e, !!signal?.aborted);
      if (signal?.aborted) throw signal.reason ?? e;
      if (!(e instanceof NetError)) throw e;
      // 同じサイトに断られた（保護されたプレビューのログインの切れ）：画面の「読み直す」を「ページを読み込み直す」にする（lib/diag.ts）
      if (e.login) noteLoginWall();
      // つながらなくなった：読み直しの回数を使わずに、つながるのを待つ
      if (e.kind === "offline" || (e.kind === "noanswer" && isOffline())) {
        if (offline === "fail") throw new NetError("offline", source);
        continue;
      }
      if (!(e.kind === "noanswer" || (e.kind === "server" && e.status !== undefined && retryable(e.status)))) throw e;
      const phase = timedOut.get(e);
      if (phase && left[phase]-- <= 0) throw e;
      err = e;
    }
    if (tries >= retries) throw err;
    const base = WAITS[Math.min(tries, WAITS.length - 1)] * (0.5 + Math.random());
    tries++;
    await sleep(Math.min(wait ?? base, MAX_RETRY_AFTER), signal);
  }
}

/**
 * 遅れて読む JS の塊（import()。補助のデータ・画面の部品）を読む。読めなければ、データの読み込みと同じ間（約 0.6 秒・1.8 秒・5 秒。
 * waits で変えられる。QUICK_WAITS）をあけて読み直し、オフラインの間は回数を使わずにつながるまで待つ（Next.js の読み込みは、失敗した塊を覚えないので、読み直せば読める）。
 * それでも読めなければ失敗（呼ぶ側で、その部分だけ「読めなかった」にする）。読めなかった回は通信の診断に残す（what は部品の名前）。
 * 最後まで読めなければ、新しい版が出た・ログインが切れたのかを確かめる（lib/diag.ts の checkBuild。分かれば、その部分の「読み直す」を
 * 「ページを読み込み直す」にする。読み直しても同じ塊は無いので）
 */
export async function importRetry<T>(load: () => Promise<T>, retries = 3, what = "画面の部品", waits: readonly number[] = WAITS): Promise<T> {
  for (let tries = 0; ; ) {
    const t0 = Date.now();
    try {
      return await load();
    } catch (e) {
      notePart(what, tries + 1, Date.now() - t0);
      if (isOffline()) {
        await waitOnline();
        continue;
      }
      if (tries >= retries) {
        void checkBuild(e);
        throw e;
      }
      await sleep(waits[Math.min(tries, waits.length - 1)] * (0.5 + Math.random()));
      tries++;
    }
  }
}

/** 読んだ応答（ok か accept の状態）。本文の途中の失敗は読み直さないので、本文まで読み直したいときは netRead を使う */
export function netFetch(url: string, o: NetOptions): Promise<Response> {
  return request(url, o) as Promise<Response>;
}

/**
 * 読んで read で中身にする（本文の途中で切れた・止まったときも読み直す）。accept の状態（404 など）のときは null。
 * read の中の失敗（形が違うなど）は、そのまま投げる（読み直さない）
 */
export function netRead<T>(url: string, o: NetOptions, read: (res: Response) => Promise<T>): Promise<T | null> {
  return request(url, o, read) as Promise<T | null>;
}

/** JSON を読む。accept の状態（404 など）のときは null。JSON でなければ unreadable の失敗 */
export function netJson<T = unknown>(url: string, o: NetOptions): Promise<T | null> {
  return netRead(url, o, async (res) => {
    try {
      return (await res.json()) as T;
    } catch (e) {
      // JSON でない（ログイン画面の HTML など）。本文の途中で切れたときは、netRead が読み直す
      if (e instanceof SyntaxError) throw new NetError("unreadable", o.source);
      throw e;
    }
  });
}
