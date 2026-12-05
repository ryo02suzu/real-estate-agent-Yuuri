import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserName, checkBuild, chunkPathOf, clearDiag, connectionText, datasetOf, diagEntries, diagRead, diagRows, diagText, DIAG_MAX, entryLine, LOGIN_WALL, NEW_BUILD, noteEvent, noteLoginWall, notePart, outcomeText, runProbes, SITE, siteProblem, type DiagEnv } from "./diag";
import { importRetry, NetError, netJson, SOURCE } from "./net";
import { HAZARDS, hazardTileUrl, type HazardKind } from "./roadmap/hazard";

const SHIBUYA = "渋谷区神南1-19-11";
const ENV: DiagEnv = { online: true, browser: "Chrome 131（Windows）", standalone: false, layout: "PC", build: "abc1234", site: "michilu.test", openedMin: 3 };

beforeEach(() => clearDiag());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("URL からデータの名前（利用者の言葉）を決める。URL の中身（住所・座標・タイルの番号）は名前に入れない", () => {
  it("住所検索・逆ジオコーダ・タイル・データ置き場のファイル", () => {
    expect(datasetOf(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(SHIBUYA)}`, SOURCE.gsi)).toBe("住所検索");
    expect(datasetOf("https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=35.66&lon=139.70", SOURCE.gsi)).toBe("市区町村の判定");
    expect(datasetOf("https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/15/29102/12903.pbf", SOURCE.gsi)).toBe("最寄り駅（道のり）");
    expect(datasetOf("https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/16/58204/25806.pbf", SOURCE.gsi)).toBe("街の模型");
    expect(datasetOf("https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/15/29102/12903.png", SOURCE.gsi)).toBe("地面の高さ（標高）");
    expect(datasetOf("https://cyberjapandata.gsi.go.jp/xyz/skhb01/10/909/403.geojson", SOURCE.gsi)).toBe("避難場所");
    expect(datasetOf("https://pub-x.r2.dev/zoning/zoning-20261019.pmtiles", SOURCE.store)).toBe("都市計画");
    expect(datasetOf("https://pub-x.r2.dev/parcels/japan-2026.pmtiles", SOURCE.store)).toBe("地番");
    expect(datasetOf("https://pub-x.r2.dev/parcels/2026/index/13113.json", SOURCE.store)).toBe("地番（町ごとの一覧）");
    expect(datasetOf("https://pub-x.r2.dev/deals/20261115/13113.json", SOURCE.store)).toBe("取引事例");
    expect(datasetOf("https://pub-x.r2.dev/reinfolib/20261115/liq/533945.json", SOURCE.store)).toBe("液状化の発生傾向");
    expect(datasetOf("https://pub-x.r2.dev/reinfolib/20261115/zousei.pmtiles", SOURCE.store)).toBe("大規模盛土造成地");
    expect(datasetOf("/data/stations-2025.json", SOURCE.store)).toBe("最寄り駅");
    // 場所ごとの駅のファイル（PERF-02）も同じ名前（ますの番号は残さない）
    expect(datasetOf("/data/stations-2025/142_558.json", SOURCE.store)).toBe("最寄り駅");
    expect(datasetOf("/data/land-price-2026-2026.pmtiles", SOURCE.store)).toBe("地価");
    expect(datasetOf("/data/school-2023.pmtiles", SOURCE.store)).toBe("学区");
    expect(datasetOf("/data/poi-20261114.pmtiles", SOURCE.store)).toBe("周辺の施設");
  });

  it("市の道路種別の地図は、ホスト名（市が分かる）を使わず「道路種別」", () => {
    expect(datasetOf("https://services.arcgis.com/abc/arcgis/rest/services/road/FeatureServer/0/query?geometry=139.7,35.6", SOURCE.city)).toBe("道路種別");
  });

  it("ハザードの種類の名前は lib/roadmap/hazard.ts の HAZARDS の名前と同じ（食い違えば、ここで分かる）", () => {
    for (const k of Object.keys(HAZARDS) as HazardKind[])
      for (const l of HAZARDS[k].layers) expect(datasetOf(hazardTileUrl(l.id).replace("{z}/{x}/{y}", "15/29102/12903"), SOURCE.hazard)).toBe(`ハザード（${HAZARDS[k].name}）`);
  });

  it("分からないものは提供元の名前（このサイトなら「このサイトのファイル」）", () => {
    expect(datasetOf("https://example.test/x.json", SOURCE.gsi)).toBe("国土地理院");
    vi.stubGlobal("location", new URL("https://michilu.test/"));
    expect(datasetOf("/data/unknown.bin", SOURCE.store)).toBe("このサイトのファイル");
  });
});

describe("1 回読むごとに残す（lib/net.ts）", () => {
  it("読めた・無い所・失敗を、何回目か・状態つきで残す。URL は残さない", () => {
    const track = diagRead(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(SHIBUYA)}`, SOURCE.gsi);
    track(1).fail(new NetError("server", SOURCE.gsi, 503));
    track(2).ok(200);
    diagRead("https://disaportaldata.gsi.go.jp/raster/01_flood_l2_shinsuishin_data/17/116411/51612.png", SOURCE.hazard)(1).ok(404, false);
    const list = diagEntries();
    expect(list.map((e) => (e.kind === "read" ? [e.what, e.host, e.outcome, e.status, e.attempt] : e.event))).toEqual([
      ["住所検索", "国土地理院", "server", 503, 1],
      ["住所検索", "国土地理院", "ok", 200, 2],
      ["ハザード（洪水）", "国土交通省（ハザードマップ）", "none", 404, 1],
    ]);
    const all = JSON.stringify(list);
    for (const bad of ["msearch", "AddressSearch", "神南", encodeURIComponent(SHIBUYA), "116411", "51612", "/17/"]) expect(all).not.toContain(bad);
  });

  it("止める合図で止めた読み込みは残さない。読んでいる間は「読み込み中」の行", () => {
    const t = diagRead("https://pub-x.r2.dev/zoning/zoning-20261019.pmtiles", SOURCE.store)(1);
    expect(diagRows()).toEqual([{ what: "都市計画", host: "MICHILU のデータ置き場", state: "loading", text: "読み込み中" }]);
    t.fail(new DOMException("aborted", "AbortError"), true);
    t.ok(200);
    expect(diagEntries()).toEqual([]);
    expect(diagRows()).toEqual([]);
  });

  it("同じ結果が続いたら 1 行にまとめ（×N）、300 件を超えたら古いものから消す", () => {
    const t = diagRead("https://pub-x.r2.dev/parcels/japan-2026.pmtiles", SOURCE.store);
    for (let i = 0; i < 5; i++) t(1).ok(206);
    expect(diagEntries()).toHaveLength(1);
    expect(entryLine(diagEntries()[0])).toMatch(/地番　読めた ×5　MICHILU のデータ置き場/);
    for (let i = 0; i < DIAG_MAX + 20; i++) noteEvent(i % 2 ? "hidden" : "visible");
    expect(diagEntries()).toHaveLength(DIAG_MAX);
  });

  it("netJson の読み直しも 1 回ずつ残る（503 のあと読めた）", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(new Response("[]", { status: 200 })));
    const p = netJson("https://pub-x.r2.dev/deals/20261115/13113.json", { source: SOURCE.store });
    await vi.advanceTimersByTimeAsync(600);
    await expect(p).resolves.toEqual([]);
    expect(diagRows()).toMatchObject([{ what: "取引事例", state: "ok", text: "読めた", attempt: 2 }]);
    expect(diagEntries().map((e) => e.kind === "read" && `${e.outcome}${e.status}`)).toEqual(["server503", "ok200"]);
  });

  it("読めなかったもの・読み込み中を先に並べる", () => {
    diagRead("/data/school-2023.pmtiles", SOURCE.store)(1).ok(206);
    diagRead("/data/stations-2025.json", SOURCE.store)(1).fail(new NetError("blocked", SOURCE.store, 0));
    diagRead("https://pub-x.r2.dev/buildings/japan.pmtiles", SOURCE.store)(1);
    expect(diagRows().map((r) => [r.what, r.state, r.text])).toEqual([
      ["最寄り駅", "failed", "ログインが切れている"],
      ["建物", "loading", "読み込み中"],
      ["学区", "ok", "読めた"],
    ]);
  });

  it("画面の部品（遅れて読む JS の塊）を読めなかったことも残す", () => {
    notePart("地図の部品", 2, 340);
    expect(diagRows()).toMatchObject([{ what: "地図の部品", host: SITE, state: "failed", text: "画面の部品を読めない", attempt: 2, ms: 340 }]);
  });
});

describe("言い方（開発の言葉を使わない）", () => {
  it("失敗の種類ごと", () => {
    expect(outcomeText("server", 503)).toBe("サーバーが混んでいる（503）");
    expect(outcomeText("blocked", 0, "MICHILU のデータ置き場")).toBe("ログインが切れている");
    expect(outcomeText("blocked", 401, SITE)).toBe("ログインが切れている");
    expect(outcomeText("blocked", 403, "国土地理院")).toBe("断られた（403）");
    expect(outcomeText("gone", 404)).toBe("置き場所に無い（404）");
    expect(outcomeText("noanswer")).toBe("応答なし");
    expect(outcomeText("unreadable")).toBe("データの形が読めない");
  });

  it("ブラウザの名前（iPad の Safari はパソコンの Mac と名乗るので、指で触れるかで見分ける）", () => {
    const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
    expect(browserName(ipad, 5)).toBe("Safari 17.5（iPad）");
    expect(browserName(ipad, 0)).toBe("Safari 17.5（Mac）");
    expect(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")).toBe("Safari 18.1（iPhone）");
    expect(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1")).toBe("Chrome 131（iPhone）");
    expect(browserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toBe("Edge 131（Windows）");
    expect(browserName("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")).toBe("Chrome 131（Android）");
    expect(browserName("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36")).toBe("Chrome 131（Linux）");
  });

  it("回線（ブラウザが教えるときだけ）", () => {
    expect(connectionText({ type: "wifi", effectiveType: "4g" })).toBe("Wi-Fi・速さの目安 4G 相当");
    expect(connectionText({ effectiveType: "slow-2g", saveData: true })).toBe("速さの目安 2G 相当（とても遅い）・データ節約がオン");
    expect(connectionText(undefined)).toBeUndefined();
  });
});

describe("コピーする文には、住所・座標・タイルの番号・URL が入らない", () => {
  it("住所検索・逆ジオコーダ・タイルを読んだあとでも", () => {
    diagRead(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(SHIBUYA)}`, SOURCE.gsi)(1).ok(200);
    diagRead("https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=35.661234&lon=139.701234", SOURCE.gsi)(1).fail(new NetError("noanswer", SOURCE.gsi));
    diagRead("https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/15/29102/12903.pbf", SOURCE.gsi)(1).ok(200);
    diagRead("https://pub-x.r2.dev/reinfolib/20261115/appraisal/7276/3225.json", SOURCE.store)(1).ok(200);
    noteEvent("blocked", "vercel.com（データの読み込み）");
    const text = diagText(ENV, diagRows(), { at: Date.now(), list: [{ name: SITE, text: LOGIN_WALL, ms: 80, bad: true }] });
    expect(text).toContain("市区町村の判定：読み込めず：応答なし");
    expect(text).toContain(`・このサイト：${LOGIN_WALL}（80 ミリ秒）`);
    for (const bad of ["神南", "19-11", "35.66", "139.70", "29102", "12903", "7276", "3225", "/xyz/", "q=", "lat=", "http", ".pbf", ".png"]) expect(text).not.toContain(bad);
  });
});

describe("読めなかった JS の塊のパス（新しい版が出たかを確かめる）", () => {
  beforeEach(() => vi.stubGlobal("location", new URL("https://michilu.test/#q=x")));

  it("Turbopack・webpack の文から、同じサイトの /_next/ のパスだけ", () => {
    const e = Object.assign(new Error("Failed to load chunk /_next/static/chunks/0abc.js from module 123: Error"), { name: "ChunkLoadError" });
    expect(chunkPathOf(e)).toBe("/_next/static/chunks/0abc.js");
    expect(chunkPathOf(new Error("Loading chunk 77 failed.\n(error: https://michilu.test/_next/static/chunks/77.js?dpl=x)"))).toBe("/_next/static/chunks/77.js");
    expect(chunkPathOf(new Error("Failed to load chunk https://other.test/_next/static/chunks/0abc.js"))).toBeUndefined();
    expect(chunkPathOf(new Error("Importing a module script failed."))).toBeUndefined();
  });
});

describe("接続テスト", () => {
  /** 作り物の応答（転送は opaqueredirect） */
  const answer = (status: number, type: ResponseType = "basic") => ({ status, type, body: null }) as unknown as Response;

  it("このサイトがログインの画面へ転送したら、ログインが切れていると言う。データ置き場の 1 バイトの読み出し・タイル 1 枚", async () => {
    vi.stubGlobal("location", new URL("https://michilu-git-x.vercel.app/#q=x"));
    vi.stubGlobal("navigator", { onLine: true });
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/") {
        expect(init).toMatchObject({ method: "HEAD", redirect: "manual", cache: "no-store" });
        return answer(0, "opaqueredirect");
      }
      if (url.includes("r2.dev")) {
        expect((init?.headers as Record<string, string>).Range).toBe("bytes=0-0");
        return answer(206);
      }
      return answer(url.includes("disaportaldata") ? 404 : 200);
    });
    vi.stubGlobal("fetch", f);
    const list = await runProbes();
    expect(list.map((p) => [p.name, p.text, p.bad])).toEqual([
      [SITE, LOGIN_WALL, true],
      ["MICHILU のデータ置き場", "つながります（一部分の読み出しもできます）", false],
      ["国土地理院", "つながります", false],
      ["国土交通省（ハザードマップ）", "つながります", false],
    ]);
    // 物件の場所に関わるものは読まない（読むのは決まった所だけ）
    expect(f.mock.calls.map(([u]) => u)).toEqual(["/", expect.stringMatching(/r2\.dev\/zoning\//), "https://cyberjapandata.gsi.go.jp/xyz/pale/5/28/12.png", "https://disaportaldata.gsi.go.jp/raster/01_flood_l2_shinsuishin_data/5/28/12.png"]);
  });

  it("応答が無い・サーバーが混んでいる・一部分の読み出しができない", async () => {
    vi.stubGlobal("location", new URL("https://michilu.test/"));
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/") return answer(200);
        if (url.includes("r2.dev")) return answer(200);
        if (url.includes("cyberjapandata")) throw new TypeError("Failed to fetch");
        return answer(503);
      }),
    );
    expect((await runProbes()).map((p) => p.text)).toEqual(["つながります", "つながりますが、一部分の読み出しができません", "応答がありません", "サーバーが混んでいます（503）"]);
  });

  it("新しい版の言い方", () => {
    expect(NEW_BUILD).toBe("新しい版が出ています。ページを読み込み直してください");
  });
});

describe("古いタブ：遅れて読む JS の塊を読めなかったとき、新しい版が出たのか・ログインが切れたのかを確かめる", () => {
  const CHUNK = Object.assign(new Error("Failed to load chunk /_next/static/chunks/0old.js from module 42"), { name: "ChunkLoadError" });
  const answer = (status: number, type: ResponseType = "basic") => ({ status, type, body: null }) as unknown as Response;
  beforeEach(() => {
    vi.stubGlobal("location", new URL("https://michilu.test/#q=x"));
    vi.stubGlobal("navigator", { onLine: true });
  });

  it("塊が 404 で、サイトは答える → 新しい版（覚えて、次からは読まずに答える）", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      expect(init).toMatchObject({ method: "HEAD", cache: "no-store", redirect: "manual" });
      return answer(url === "/" ? 200 : 404);
    });
    vi.stubGlobal("fetch", f);
    expect(await checkBuild(CHUNK)).toBe("new");
    expect(f.mock.calls.map(([u]) => u).sort()).toEqual(["/", "/_next/static/chunks/0old.js"]);
    expect(siteProblem()).toBe("new");
    expect(await checkBuild(CHUNK)).toBe("new");
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("このサイトがログインの画面へ転送する・401 → ログインが切れた", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/" ? answer(0, "opaqueredirect") : answer(200))));
    expect(await checkBuild(CHUNK)).toBe("login");
    clearDiag();
    vi.stubGlobal("fetch", vi.fn(async () => answer(401)));
    expect(await checkBuild(new Error("Importing a module script failed."))).toBe("login");
  });

  it("塊が読める（たまたまの失敗）・サイトも答えない・オフラインのときは何も言わない", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(200)));
    expect(await checkBuild(CHUNK)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/" ? Promise.reject(new TypeError("Failed to fetch")) : answer(404))));
    expect(await checkBuild(CHUNK)).toBeNull();
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    vi.stubGlobal("navigator", { onLine: false });
    expect(await checkBuild(CHUNK)).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(siteProblem()).toBeNull();
  });

  it("データの読み込みで同じサイトに断られたら（lib/net.ts）、ログインの切れとして覚える。R2 などほかの置き場に断られたときは覚えない（M2）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(403)));
    await netJson("https://pub-x.r2.dev/zoning/z.json", { source: SOURCE.store }).catch(() => {});
    expect(siteProblem()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => answer(0, "opaqueredirect")));
    await netJson("/data/stations-2025.json", { source: SOURCE.store }).catch(() => {});
    expect(siteProblem()).toBe("login");
    // 新しい版が先に分かっていれば、そのまま
    clearDiag();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => answer(url === "/" ? 200 : 404)));
    expect(await checkBuild(CHUNK)).toBe("new");
    noteLoginWall();
    expect(siteProblem()).toBe("new");
  });

  it("importRetry が最後まで読めなかったら確かめる（読めなかった回は診断に残る）", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => answer(url === "/" ? 200 : 404)));
    await expect(importRetry(() => Promise.reject(CHUNK), 0, "地図の部品")).rejects.toBe(CHUNK);
    await vi.waitFor(() => expect(siteProblem()).toBe("new"));
    expect(diagRows()).toMatchObject([{ what: "地図の部品", state: "failed", text: "画面の部品を読めない" }]);
  });
});
