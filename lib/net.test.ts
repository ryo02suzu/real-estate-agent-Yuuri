import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importRetry, isOffline, NetError, netErrorOf, netFetch, netJson, ONLINE_FLAG_EVENT, PROBE_EVERY_MS, PROBE_FIRST_MS, PROBE_URL, QUICK_WAITS, SOURCE } from "./net";

const URL_ = "https://example.test/data.json";
const res = (status: number, body = "", headers: Record<string, string> = {}) => new Response(NULL.has(status) ? null : body, { status, headers });
const NULL = new Set([204]);
const enc = (s: string) => new TextEncoder().encode(s);

beforeEach(() => {
  vi.useFakeTimers();
  // 読み直しの待ちのばらつきを 1 倍にする（0.6 秒・1.8 秒・5 秒ちょうど）
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** 失敗の中身（種類・提供元・状態）。止める合図などの失敗はそのまま */
const caught = (p: Promise<unknown>) => p.then(() => "resolved", (e: unknown) => (e instanceof NetError ? { kind: e.kind, source: e.source, status: e.status } : e));

describe("一時的な失敗は少し待って読み直す（約 0.6 秒・1.8 秒・5 秒）", () => {
  it("503 が 2 回続いても、3 回目で読めれば読めたことにする", async () => {
    const f = vi.fn().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(200, '{"a":1}'));
    vi.stubGlobal("fetch", f);
    const p = netJson(URL_, { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(599);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1800);
    expect(f).toHaveBeenCalledTimes(3);
    await expect(p).resolves.toEqual({ a: 1 });
  });

  it("読み直しても読めなければ、4 回目のあと「サーバーの失敗」（状態つき）。待ちは合わせて約 7.4 秒", async () => {
    const f = vi.fn(async () => res(503));
    vi.stubGlobal("fetch", f);
    const p = caught(netFetch(URL_, { source: SOURCE.store }));
    await vi.advanceTimersByTimeAsync(600 + 1800 + 5000);
    expect(f).toHaveBeenCalledTimes(4);
    expect(await p).toEqual({ kind: "server", source: "MICHILU のデータ置き場", status: 503 });
  });

  it("408・425・429・5xx と、つながらない（TypeError）は読み直す", async () => {
    for (const first of [() => res(408), () => res(425), () => res(429), () => res(500), () => Promise.reject(new TypeError("Failed to fetch"))]) {
      const f = vi.fn().mockImplementationOnce(first).mockResolvedValueOnce(res(200, "[]"));
      vi.stubGlobal("fetch", f);
      const p = netJson(URL_, { source: SOURCE.gsi });
      await vi.advanceTimersByTimeAsync(600);
      await expect(p).resolves.toEqual([]);
      expect(f).toHaveBeenCalledTimes(2);
    }
  });

  it("Retry-After に従う（10 秒まで）", async () => {
    const f = vi.fn().mockResolvedValueOnce(res(429, "", { "Retry-After": "2" })).mockResolvedValueOnce(res(503, "", { "Retry-After": "60" })).mockResolvedValueOnce(res(200));
    vi.stubGlobal("fetch", f);
    const p = netFetch(URL_, { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(1999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9999);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await p).status).toBe(200);
  });
});

describe("読み直さない失敗（何度読んでも同じ）", () => {
  it("401・403 は「ログインが切れている・断られた」、404・410 は「置き場所に無い」、400 は「サーバーの失敗」。1 回だけ読む", async () => {
    for (const [status, kind] of [
      [401, "blocked"],
      [403, "blocked"],
      [404, "gone"],
      [410, "gone"],
      [400, "server"],
    ] as const) {
      const f = vi.fn(async () => res(status));
      vi.stubGlobal("fetch", f);
      expect(await caught(netFetch(URL_, { source: SOURCE.store }))).toEqual({ kind, source: "MICHILU のデータ置き場", status });
      expect(f).toHaveBeenCalledTimes(1);
    }
  });

  it("accept の状態（404 を「この場所には無い」と読む所）は失敗にせず、netJson は null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => res(404)));
    await expect(netJson(URL_, { source: SOURCE.hazard, accept: [404] })).resolves.toBeNull();
    expect((await netFetch(URL_, { source: SOURCE.hazard, accept: [404] })).status).toBe(404);
  });

  it("JSON でない（ログイン画面の HTML など）は「データの形が読めない」", async () => {
    const f = vi.fn(async () => res(200, "<html>login</html>"));
    vi.stubGlobal("fetch", f);
    expect(await caught(netJson(URL_, { source: SOURCE.store }))).toEqual({ kind: "unreadable", source: "MICHILU のデータ置き場", status: undefined });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("401・403 は、同じサイトのときだけ「ログインの切れ」の印を付ける（R2・ほかの提供元は付けない。L1）", async () => {
    vi.stubGlobal("location", { href: "https://michilu.test/", origin: "https://michilu.test" });
    vi.stubGlobal("fetch", vi.fn(async () => res(401)));
    expect(await netJson("/data/school-2023.json", { source: SOURCE.store }).catch((e: NetError) => e)).toMatchObject({ kind: "blocked", status: 401, login: true });
    vi.stubGlobal("fetch", vi.fn(async () => res(403)));
    const r2 = (await netJson("https://pub-x.r2.dev/school.json", { source: SOURCE.store }).catch((e: NetError) => e)) as NetError;
    expect(r2).toMatchObject({ kind: "blocked", status: 403 });
    expect(r2.login).toBeUndefined();
  });

  it("同じサイトの読み込みは転送を追わず、転送されたら「ログインが切れている」（保護されたプレビュー）", async () => {
    vi.stubGlobal("location", { href: "https://michilu.test/", origin: "https://michilu.test" });
    const f = vi.fn(async () => ({ type: "opaqueredirect", ok: false, status: 0 }) as unknown as Response);
    vi.stubGlobal("fetch", f);
    // 同じサイトに断られたので「ログインの切れ」の印も付く（lib/app/load-words.ts がページの読み込み直しを頼む）
    expect(await netJson("/data/stations-2025.json", { source: SOURCE.store }).catch((e: NetError) => e)).toMatchObject({ kind: "blocked", source: "MICHILU のデータ置き場", status: 0, login: true });
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe("manual");
    f.mockResolvedValueOnce(res(200, "{}"));
    await netJson("https://other.test/x.json", { source: SOURCE.gsi });
    expect((f.mock.calls[1] as unknown as [string, RequestInit])[1].redirect).toBeUndefined();
  });
});

describe("応答の無い時間で打ち切る（全体の時間の上限ではない）", () => {
  it("応答が 15 秒来なければ「応答なし」で読み直し、それでも来なければ失敗", async () => {
    const f = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", f);
    const p = caught(netFetch(URL_, { source: SOURCE.gsi, retries: 1 }));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await p).toEqual({ kind: "noanswer", source: "国土地理院", status: undefined });
    // 打ち切った読み込みは止める
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].signal!.aborted).toBe(true);
  });

  it("応答しないサーバーは約 30 秒で「応答なし」：時間切れのあとは 1 回だけ読み直す（前は 4 回で約 70 秒）", async () => {
    const f = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", f);
    const p = caught(netFetch(URL_, { source: SOURCE.store }));
    await vi.advanceTimersByTimeAsync(15_000 + 600 + 15_000);
    expect(f).toHaveBeenCalledTimes(2);
    expect(await p).toEqual({ kind: "noanswer", source: "MICHILU のデータ置き場", status: undefined });
  });

  it("1 回の待ちが 30 秒以上の大きいファイルは、返事が無ければ読み直さない（約 30 秒で失敗）", async () => {
    const f = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", f);
    const p = caught(netJson(URL_, { source: SOURCE.store, timeoutMs: 30_000 }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await p).toEqual({ kind: "noanswer", source: "MICHILU のデータ置き場", status: undefined });
  });

  it("すぐ返ってくる通信の失敗（つながらない）は、今までどおり 3 回まで読み直す", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", f);
    const p = caught(netFetch(URL_, { source: SOURCE.gsi }));
    await vi.advanceTimersByTimeAsync(600 + 1800 + 5000);
    expect(f).toHaveBeenCalledTimes(4);
    expect(await p).toEqual({ kind: "noanswer", source: "国土地理院", status: undefined });
  });

  it("遅くても届き続けていれば待つ（10 秒ごとに少しずつ、合わせて 50 秒）", async () => {
    let n = 0;
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        await new Promise((r) => setTimeout(r, 10_000));
        if (++n < 5) c.enqueue(enc(n === 1 ? "[1" : ",1"));
        else {
          c.enqueue(enc("]"));
          c.close();
        }
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
    const p = netJson(URL_, { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(50_000);
    await expect(p).resolves.toEqual([1, 1, 1, 1]);
  });

  it("本文の途中で止まったら「応答なし」で、本文から読み直す", async () => {
    const stalled = new Response(new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(enc('{"a":')), pull: () => new Promise(() => {}) }), { status: 200 });
    const f = vi.fn().mockResolvedValueOnce(stalled).mockResolvedValueOnce(res(200, '{"a":2}'));
    vi.stubGlobal("fetch", f);
    const p = netJson(URL_, { source: SOURCE.store, timeoutMs: 45_000 });
    await vi.advanceTimersByTimeAsync(44_999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1 + 600);
    await expect(p).resolves.toEqual({ a: 2 });
  });
});

describe("オフラインのとき", () => {
  const offline = () => {
    const nav = { onLine: false };
    vi.stubGlobal("navigator", nav);
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    return {
      online: () => {
        nav.onLine = true;
        win.dispatchEvent(new Event("online"));
      },
    };
  };

  it("つながるまで待ち、読み直しの回数を使わない（つながったら読む）", async () => {
    const net = offline();
    const f = vi.fn().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(200, "[]"));
    vi.stubGlobal("fetch", f);
    const p = netJson(URL_, { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(f).not.toHaveBeenCalled();
    net.online();
    await vi.advanceTimersByTimeAsync(600 + 1800 + 5000);
    await expect(p).resolves.toEqual([]);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it("読んでいる途中で切れたら、回数を使わずにつながるのを待つ", async () => {
    const nav = { onLine: true };
    vi.stubGlobal("navigator", nav);
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const f = vi.fn(async () => {
      if (f.mock.calls.length <= 5) {
        nav.onLine = false;
        throw new TypeError("Failed to fetch");
      }
      return res(200, "[]");
    });
    vi.stubGlobal("fetch", f);
    const p = netJson(URL_, { source: SOURCE.store, retries: 0 });
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      nav.onLine = true;
      win.dispatchEvent(new Event("online"));
    }
    await vi.advanceTimersByTimeAsync(1000);
    await expect(p).resolves.toEqual([]);
  });

  it("offline: fail（人が待っている住所検索）は、すぐ「オフライン」の失敗", async () => {
    offline();
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await caught(netJson(URL_, { source: SOURCE.gsi, offline: "fail" }))).toEqual({ kind: "offline", source: "国土地理院", status: undefined });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("ブラウザの印がオフラインのままでも、つながっていることがある（CMP-13）", () => {
  /** 印はオフライン。location があるとき（ブラウザ）は、このサイトのファイルを読んでみられる */
  const stuck = () => {
    const nav = { onLine: false };
    vi.stubGlobal("navigator", nav);
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    vi.stubGlobal("location", { href: "https://michilu.test/", origin: "https://michilu.test" });
    return { nav, win };
  };
  const probes = (f: ReturnType<typeof vi.fn>) => f.mock.calls.filter((c) => c[0] === PROBE_URL).length;

  it("待っている間、5 秒後にこのサイトを読んでみて、読めたら印が違うとみなして読む（5 秒ほどで直る）", async () => {
    const { win } = stuck();
    const flags: boolean[] = [];
    win.addEventListener(ONLINE_FLAG_EVENT, () => flags.push(isOffline()));
    const f = vi.fn(async () => res(200, "[1]"));
    vi.stubGlobal("fetch", f);
    const p = netJson(URL_, { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(PROBE_FIRST_MS - 1);
    expect(f).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toEqual([1]);
    expect(probes(f)).toBe(1);
    expect(isOffline()).toBe(false);
    expect(flags).toEqual([false]);
    // 次の offline の合図で戻す
    win.dispatchEvent(new Event("offline"));
    expect(isOffline()).toBe(true);
  });

  it("本当に切れている：最初は 5 秒後、そのあと 15 秒ごとに 1 回だけ読んでみる。つながったら読む", async () => {
    const { nav, win } = stuck();
    const f = vi.fn(async (u: string) => {
      if (!nav.onLine) throw new TypeError("Failed to fetch");
      return res(200, u === PROBE_URL ? "{}" : "[2]");
    });
    vi.stubGlobal("fetch", f);
    const p = netJson(URL_, { source: SOURCE.store });
    const q = netJson(URL_ + "?b", { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(PROBE_FIRST_MS + PROBE_EVERY_MS * 3);
    expect(probes(f)).toBe(4);
    expect(f.mock.calls.length).toBe(4);
    expect(isOffline()).toBe(true);
    nav.onLine = true;
    win.dispatchEvent(new Event("online"));
    await expect(p).resolves.toEqual([2]);
    await expect(q).resolves.toEqual([2]);
    // 待つものが無くなったら、もう読んでみない
    await vi.advanceTimersByTimeAsync(PROBE_EVERY_MS * 3);
    expect(probes(f)).toBe(4);
  });

  it("人が待っている住所検索（offline: fail）は、失敗にする前に 1 回読んでみる。読めたらそのまま調べる", async () => {
    stuck();
    const f = vi.fn(async () => res(200, '{"ok":1}'));
    vi.stubGlobal("fetch", f);
    await expect(netJson(URL_, { source: SOURCE.gsi, offline: "fail" })).resolves.toEqual({ ok: 1 });
    expect(probes(f)).toBe(1);
    // 本当に切れていれば、すぐ「オフライン」
    const g = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", g);
    expect(await caught(netJson(URL_, { source: SOURCE.gsi, offline: "fail" }))).toMatchObject({ kind: "offline" });
  });

  it("待っている間に止めたら、待つのをやめ、読んでみるのもやめる", async () => {
    stuck();
    const f = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", f);
    const ac = new AbortController();
    const p = caught(netJson(URL_, { source: SOURCE.store, signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(PROBE_FIRST_MS);
    ac.abort();
    expect(((await p) as Error).name).toBe("AbortError");
    await vi.advanceTimersByTimeAsync(PROBE_EVERY_MS * 2);
    expect(probes(f)).toBe(1);
  });
});

describe("止める合図（新しい検索に置き換わったとき）", () => {
  it("待っている間に止めたら、もう読まない", async () => {
    const f = vi.fn(async () => res(503));
    vi.stubGlobal("fetch", f);
    const ac = new AbortController();
    const p = caught(netFetch(URL_, { source: SOURCE.gsi, signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(100);
    ac.abort();
    const e = await p;
    expect((e as Error).name).toBe("AbortError");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("応答を待っている間に止めたら、すぐ止まる（通信も止める）", async () => {
    const f = vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_r, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason))));
    vi.stubGlobal("fetch", f);
    const ac = new AbortController();
    const p = caught(netFetch(URL_, { source: SOURCE.gsi, signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(100);
    ac.abort();
    expect(((await p) as Error).name).toBe("AbortError");
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("遅れて読む JS の塊（import()）", () => {
  it("読めなければ同じ間をあけて読み直す（Next.js は失敗した塊を覚えない）。それでも読めなければ失敗", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("ChunkLoadError")).mockRejectedValueOnce(new Error("ChunkLoadError")).mockResolvedValueOnce({ default: 1 });
    const p = importRetry(load);
    await vi.advanceTimersByTimeAsync(600 + 1800);
    await expect(p).resolves.toEqual({ default: 1 });
    const never = vi.fn(async () => Promise.reject(new Error("ChunkLoadError")));
    const q = importRetry(never).catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(600 + 1800 + 5000);
    expect(await q).toBe("ChunkLoadError");
    expect(never).toHaveBeenCalledTimes(4);
  });

  it("画面そのものの部品（QUICK_WAITS）は、待ちを短くして早めに失敗にする（ばらつきの最大でも合わせて約 6 秒）", async () => {
    // ばらつきの最大（1.5 倍）
    const rnd = vi.spyOn(Math, "random").mockReturnValue(1);
    const never = vi.fn(async () => Promise.reject(new Error("ChunkLoadError")));
    let done = false;
    const q = importRetry(never, 3, "PC の画面", QUICK_WAITS)
      .catch((e: Error) => e.message)
      .finally(() => (done = true));
    await vi.advanceTimersByTimeAsync((400 + 1200 + 2500) * 1.5 - 50);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(50);
    expect(done).toBe(true);
    rnd.mockRestore();
    expect(await q).toBe("ChunkLoadError");
    expect(never).toHaveBeenCalledTimes(4);
  });

  it("オフラインの間は回数を使わずに、つながるのを待つ", async () => {
    const nav = { onLine: false };
    vi.stubGlobal("navigator", nav);
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const load = vi.fn(async () => (nav.onLine ? { default: 2 } : Promise.reject(new Error("ChunkLoadError"))));
    const p = importRetry(load, 0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load).toHaveBeenCalledTimes(1);
    nav.onLine = true;
    win.dispatchEvent(new Event("online"));
    await expect(p).resolves.toEqual({ default: 2 });
  });
});

it("netErrorOf：NetError なら種類と提供元、ほかは undefined", () => {
  expect(netErrorOf(new NetError("server", SOURCE.hazard, 503))).toMatchObject({ kind: "server", source: "国土交通省（ハザードマップ）", status: 503 });
  expect(netErrorOf(new Error("x"))).toBeUndefined();
  // 失敗の文には URL（住所・座標が入る）を入れない
  expect(new NetError("gone", SOURCE.store, 404).message).toBe("MICHILU のデータ置き場：gone（404）");
});
