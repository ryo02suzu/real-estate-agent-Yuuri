import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LookupResult } from "../roadmap";
import { clearPlaces, FIX_RADIUS_M, fixBaseOf, forgetPlace, keepablePoint, needsPick, PICKED_KEY, PICKED_MAX, placeDate, placeFix, placeKey, placeOf, plainPoint, recallOrSeed, recallPlace, rememberPlace, UNMOVED_M, unmovedPlace } from "./picked-places";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

// テストの住所は公の施設（東京駅・桐生市役所）
const ok = (extra: Partial<Extract<LookupResult, { status: "ok" }>>) =>
  ({ status: "ok", lat: 35.68, lng: 139.76, matchedAddress: "東京都千代田区丸の内一丁目9番", town: "丸の内一丁目", approximate: false, ...extra }) as LookupResult;

describe("地図で選んだ物件の場所を、端末に覚える", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));

  it("覚えた場所を、同じ住所で（全角・半角・空白・ハイフンの違いがあっても）思い出す", () => {
    rememberPlace("千代田区丸の内1-9-1", 35.6812, 139.7671, 1000);
    expect(recallPlace("千代田区丸の内１−９−１")).toEqual({ q: "千代田区丸の内1-9-1", lat: 35.6812, lng: 139.7671, at: 1000 });
    expect(recallPlace(" 千代田区丸の内1ー9ー1")).toBeUndefined(); // 長音はそろえない（町名に使う）
    expect(recallPlace("千代田区丸の内1-9-2")).toBeUndefined();
  });

  it("同じ住所は新しい場所に置き換え、新しい順に最大 PICKED_MAX 件", () => {
    rememberPlace("桐生市織姫町1-1", 36.4, 139.3, 1);
    rememberPlace("桐生市織姫町1-1", 36.41, 139.31, 2);
    expect(recallPlace("桐生市織姫町1-1")?.lat).toBe(36.41);
    for (let i = 0; i < PICKED_MAX + 5; i++) rememberPlace(`住所${i}`, 35, 139, 10 + i);
    const list = JSON.parse(localStorage.getItem(PICKED_KEY) ?? "[]") as { q: string }[];
    expect(list).toHaveLength(PICKED_MAX);
    expect(list[0].q).toBe(`住所${PICKED_MAX + 4}`);
    expect(recallPlace("桐生市織姫町1-1")).toBeUndefined(); // いちばん古いものから消える
  });

  it("消せる。最後の1件を消すと保存の場所ごと消す", () => {
    rememberPlace("千代田区丸の内1-9-1", 35.68, 139.76);
    forgetPlace("千代田区丸の内１－９－１");
    expect(recallPlace("千代田区丸の内1-9-1")).toBeUndefined();
    expect(localStorage.getItem(PICKED_KEY)).toBeNull();
  });

  it("保存できない端末・壊れたデータでも止まらない", () => {
    localStorage.setItem(PICKED_KEY, "{壊れた");
    expect(recallPlace("千代田区丸の内1-9-1")).toBeUndefined();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("使えない");
      },
      setItem: () => {
        throw new Error("使えない");
      },
      removeItem: () => {
        throw new Error("使えない");
      },
    });
    expect(() => rememberPlace("千代田区丸の内1-9-1", 35.68, 139.76)).not.toThrow();
    expect(recallPlace("千代田区丸の内1-9-1")).toBeUndefined();
  });

  it("空の住所・数でない座標は覚えない", () => {
    expect(rememberPlace("  ", 35, 139)).toBeUndefined();
    expect(rememberPlace("桐生市織姫町1-1", Number.NaN, 139)).toBeUndefined();
    expect(placeKey(" ")).toBe("");
  });

  it("場所が確かでない結果（見つからない・町の中心・街区の代表点・地番の筆が無い）のときだけ、地図で選んだら覚える", () => {
    expect(needsPick({ status: "not_found" }, "千代田区丸の内1-9-1")).toBe(true);
    expect(needsPick(ok({}), "千代田区丸の内1-9-1")).toBe(true); // 号が無く、9番の代表点
    expect(needsPick(ok({ approximate: true, matchedAddress: "東京都千代田区丸の内一丁目" }), "千代田区丸の内1-9-1")).toBe(true); // 町の中心
    expect(needsPick(ok({ matchedAddress: "東京都千代田区丸の内一丁目9番1号" }), "千代田区丸の内1-9-1")).toBe(false); // 号まで
    expect(needsPick(ok({ parcelMiss: { near: [] } as never }), "桐生市織姫町1番1")).toBe(true);
    expect(needsPick(ok({ picked: true }), "")).toBe(false); // 地図で選んだ地点そのもの
    expect(needsPick({ status: "choose", candidates: [] }, "新宿3-1-1")).toBe(false); // 候補から選ぶ
  });

  it("見つかった住所も一緒に覚える（その場所を、この住所の物件として出し続ける）。前の版で覚えたものは住所なしのまま", () => {
    rememberPlace("渋谷区神南1-19-11", 35.6625, 139.7005, 5, "東京都渋谷区神南一丁目１９番１１号");
    expect(recallPlace("渋谷区神南１−１９−１１")).toEqual({ q: "渋谷区神南1-19-11", lat: 35.6625, lng: 139.7005, at: 5, address: "東京都渋谷区神南一丁目１９番１１号" });
    localStorage.setItem(PICKED_KEY, JSON.stringify([{ q: "千代田区丸の内1-9-1", lat: 35.68, lng: 139.76, at: 1 }, { q: "桐生市織姫町1-1", lat: 36.4, lng: 139.3, at: 2, address: 123 }]));
    expect(recallPlace("千代田区丸の内1-9-1")).toEqual({ q: "千代田区丸の内1-9-1", lat: 35.68, lng: 139.76, at: 1 });
    expect(recallPlace("桐生市織姫町1-1")).toEqual({ q: "桐生市織姫町1-1", lat: 36.4, lng: 139.3, at: 2 }); // 文字でない住所は捨てる
  });

  it("端末に保存できなかったときは、覚えたと言わない（undefined）", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("いっぱい");
      },
      removeItem: () => {},
    });
    expect(rememberPlace("千代田区丸の内1-9-1", 35.68, 139.76, 1)).toBeUndefined();
  });

  // 公の施設の辺り（渋谷区神南一丁目）。住所の地点から北へ約 55m・約 440m の点
  const HERE = { lat: 35.6625, lng: 139.7005, town: "神南一丁目" };
  const NEAR = { lat: 35.663, lng: 139.7005, town: "神南一丁目" };
  const FAR = { lat: 35.6665, lng: 139.7005, town: "神南一丁目" };
  const full = ok({ ...HERE, matchedAddress: "東京都渋谷区神南一丁目１９番１１号" });
  const Q = "渋谷区神南1-19-11";

  it("場所の直しの元：住所で調べた結果は元になる。地番で見つけた筆・ふつうに地図で選んだ地点・候補を選ぶ画面は元にならない", () => {
    expect(fixBaseOf(Q, full)).toEqual({ q: Q, loose: false, address: "東京都渋谷区神南一丁目１９番１１号", at: HERE });
    expect(fixBaseOf(Q, { status: "not_found" })).toEqual({ q: Q, loose: true });
    expect(fixBaseOf("地番 渋谷区神南1丁目34-1", ok({ parcel: { chibanRaw: "34-1" } as never }))).toBeUndefined();
    expect(fixBaseOf("東京都渋谷区神南一丁目", ok({ picked: true }))).toBeUndefined();
    expect(fixBaseOf("新宿3-1-1", { status: "choose", candidates: [] })).toBeUndefined();
    expect(fixBaseOf(" ", { status: "not_found" })).toBeUndefined();
    // 街区の代表点（号が無い）：場所は確かでないが、見つかった「9番」までは住所として残せる
    expect(fixBaseOf("千代田区丸の内1-9-1", ok({}))).toMatchObject({ loose: true, address: "東京都千代田区丸の内一丁目9番" });
    // 町の中心・入れた町が見つからず別の町を出しているときは、住所として残さない
    expect(fixBaseOf("千代田区丸の内1-9-1", ok({ approximate: true, matchedAddress: "東京都千代田区丸の内一丁目" }))?.address).toBeUndefined();
    expect(fixBaseOf(Q, ok({ ...HERE, matchedAddress: "東京都渋谷区神南一丁目１９番１１号", miss: { kind: "town", typed: "神何", found: "神南一丁目" } as never }))?.address).toBeUndefined();
    // 覚えた場所で出しているとき（地図で選んだ地点＋覚えた住所・地番）：もう一度直せる
    expect(fixBaseOf(Q, ok({ ...NEAR, picked: true }), { q: Q, address: "東京都渋谷区神南一丁目１９番１１号" })).toEqual({ q: Q, loose: false, address: "東京都渋谷区神南一丁目１９番１１号", at: NEAR });
  });

  it(`場所の確かな住所は、場所を直す操作で、同じ町の ${FIX_RADIUS_M}m 以内を選んだときだけ直しとし、住所を残す`, () => {
    const base = fixBaseOf(Q, full);
    expect(placeFix(base, NEAR, true)).toEqual({ q: Q, address: "東京都渋谷区神南一丁目１９番１１号" });
    // 地図のほかの所をクリックして調べただけ（直す操作でない）：隣の物件のことがあるので、前の住所を付けない
    expect(placeFix(base, NEAR, false)).toBeUndefined();
    // 遠い・町が違う：別の場所
    expect(placeFix(base, FAR, true)).toBeUndefined();
    expect(placeFix(base, { ...NEAR, town: "宇田川町" }, true)).toBeUndefined();
    expect(placeFix(undefined, NEAR, true)).toBeUndefined();
  });

  it("場所が確かでない結果からは、どこを選んでも覚える（今までどおり）。住所を残すのは、場所を直す操作で同じ町の近くを選んだときだけ", () => {
    const block = fixBaseOf("千代田区丸の内1-9-1", ok({ lat: 35.68, lng: 139.76 }));
    expect(placeFix(block, { lat: 35.6805, lng: 139.76, town: "丸の内一丁目" }, true)).toEqual({ q: "千代田区丸の内1-9-1", address: "東京都千代田区丸の内一丁目9番" });
    // 直す操作でなく地図をクリックして選んだ：覚えるが、見出しは選んだ地点の町名のまま（別の街区を「9番」と書かない）
    expect(placeFix(block, { lat: 35.6805, lng: 139.76, town: "丸の内一丁目" }, false)).toEqual({ q: "千代田区丸の内1-9-1" });
    // 代表点から遠い（約 1.1km）・町が違う：覚えるだけ（apart。入れた住所の物件としては出さない。検索欄・履歴・URL は選んだ地点のもの）
    expect(placeFix(block, { lat: 35.69, lng: 139.76, town: "丸の内一丁目" }, true)).toEqual({ q: "千代田区丸の内1-9-1", apart: true });
    expect(placeFix(block, { lat: 35.6805, lng: 139.76, town: "大手町一丁目" }, true)).toEqual({ q: "千代田区丸の内1-9-1", apart: true });
    expect(placeFix(block, { lat: 35.69, lng: 139.76, town: "丸の内一丁目" }, false)).toEqual({ q: "千代田区丸の内1-9-1", apart: true });
    // 住所が見つからなかった：地点が無いので住所は残さない
    expect(placeFix(fixBaseOf(Q, { status: "not_found" }), NEAR, false)).toEqual({ q: Q });
  });

  it("手がかりの無い結果（見つからない・町の中心・別の町を出している・町の中心を出した地番）からは、遠くを選んでも入れた住所・地番の物件として出す", () => {
    const far = { lat: 35.7, lng: 139.8, town: "大手町一丁目" };
    expect(placeFix(fixBaseOf(Q, { status: "not_found" }), far, false)).toEqual({ q: Q });
    const centre = fixBaseOf("千代田区丸の内1-9-1", ok({ approximate: true, matchedAddress: "東京都千代田区丸の内一丁目" }));
    expect(centre).toMatchObject({ loose: true, vague: true });
    expect(placeFix(centre, far, false)).toEqual({ q: "千代田区丸の内1-9-1" });
    const wrongTown = fixBaseOf(Q, ok({ ...HERE, approximate: true, matchedAddress: "東京都渋谷区神南一丁目", miss: { kind: "town", typed: "神何", found: "神南一丁目" } as never }));
    expect(placeFix(wrongTown, far, false)).toEqual({ q: Q });
    const lotMiss = fixBaseOf("桐生市織姫町1番1", ok({ approximate: true, parcelMiss: { near: [] } as never }));
    expect(placeFix(lotMiss, far, true)).toEqual({ q: "桐生市織姫町1番1" });
    // 番地の点が出ている地番（筆は見つからない）は代表点と同じ：遠くは覚えるだけ
    expect(placeFix(fixBaseOf("桐生市織姫町1番1", ok({ parcelMiss: { near: [] } as never })), far, true)).toEqual({ q: "桐生市織姫町1番1", apart: true });
    // 場所の確かな住所（号まで）は、今までどおり：遠くは直しでも覚えもしない
    expect(fixBaseOf(Q, full)?.vague).toBeUndefined();
    expect(placeFix(fixBaseOf(Q, full), far, true)).toBeUndefined();
  });

  it("履歴・お気に入りに座標で残すのは、ふつうに地図で選んだ地点だけ（入れた住所の場所として出している地点は、その住所で残す）", () => {
    expect(plainPoint("東京都渋谷区神南一丁目", { picked: true, matchedAddress: "東京都渋谷区神南一丁目" })).toBe(true);
    expect(plainPoint("渋谷区神南1-19-11", { picked: true, matchedAddress: "東京都渋谷区神南一丁目" })).toBe(false); // 覚えた場所（見出しは町名）
    expect(plainPoint("渋谷区神南1-19-11", { picked: true, addressKept: true, matchedAddress: "東京都渋谷区神南一丁目１９番１１号" })).toBe(false);
    expect(plainPoint("東京都渋谷区神南一丁目１９番１１号", { picked: true, addressKept: true, matchedAddress: "東京都渋谷区神南一丁目１９番１１号" })).toBe(false);
    expect(plainPoint("渋谷区神南1-19-11", { matchedAddress: "東京都渋谷区神南一丁目１９番１１号" })).toBe(false); // 住所で調べた
  });

  it("直した場所は、履歴・お気に入りの行にも持たせる（ふつうに地図で選んだ地点・住所で調べた結果には付けない）", () => {
    const kept = { picked: true as const, addressKept: true as const, matchedAddress: "東京都渋谷区神南一丁目１９番１１号", ...NEAR };
    expect(placeOf(Q, kept)).toEqual({ ll: [NEAR.lat, NEAR.lng], matched: "東京都渋谷区神南一丁目１９番１１号" });
    // 覚えた場所（見出しは町名。住所は残していない）
    expect(placeOf("千代田区丸の内1-9-1", { picked: true, matchedAddress: "東京都千代田区丸の内一丁目", lat: 35.68, lng: 139.76 })).toEqual({ ll: [35.68, 139.76] });
    expect(placeOf("東京都渋谷区神南一丁目", { picked: true, matchedAddress: "東京都渋谷区神南一丁目", ...NEAR })).toBeUndefined();
    expect(placeOf(Q, { matchedAddress: "東京都渋谷区神南一丁目１９番１１号", ...HERE })).toBeUndefined();
  });

  it("覚えた場所が端末から消えていたら（履歴を全部消した・別の端末で読み込んだ・取り消した）、開いた行の場所で出す。覚えた場所があれば、そちらが勝つ", () => {
    const seed = { ll: [NEAR.lat, NEAR.lng] as [number, number], matched: "東京都渋谷区神南一丁目１９番１１号", at: 7 };
    rememberPlace(Q, 35.6628, 139.7001, 9, "東京都渋谷区神南一丁目１９番１１号");
    expect(recallOrSeed(Q, seed)).toMatchObject({ lat: 35.6628, at: 9 }); // あとから直した場所
    clearPlaces();
    expect(recallOrSeed(Q)).toBeUndefined(); // 入れて調べただけ（行の場所なし）
    expect(recallOrSeed(Q, seed)).toEqual({ q: Q, lat: NEAR.lat, lng: NEAR.lng, at: 7, address: "東京都渋谷区神南一丁目１９番１１号" });
    // 行の場所は端末に覚えない：渋谷区神南1-19-11 を地図で 35-3 に直す → ★ →「取り消す」→ お気に入りを開く → 住所を入れて調べる、で
    // 前は、取り消した 35-3 が「前に地図で選んだ場所」として戻ってきた
    expect(recallPlace(Q)).toBeUndefined();
    expect(recallOrSeed(Q)).toBeUndefined();
    expect(localStorage.getItem(PICKED_KEY)).toBeNull();
    // 壊れた行（読み込んだファイルなど）は使わない
    expect(recallOrSeed(Q, { ll: ["x", 1] as never, at: 1 })).toBeUndefined();
    expect(recallOrSeed(Q, { ll: undefined as never, at: 1 })).toBeUndefined();
    expect(recallOrSeed(Q, { ll: [NEAR.lat, NEAR.lng], matched: 5 as never, at: Number.NaN })).toMatchObject({ q: Q, lat: NEAR.lat });
    expect(recallOrSeed(Q, { ll: [NEAR.lat, NEAR.lng], matched: 5 as never, at: 1 })?.address).toBeUndefined();
    // 保存できない端末でも、行の場所で出せる
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("いっぱい");
      },
      removeItem: () => {},
    });
    expect(recallOrSeed(Q, seed)).toEqual({ q: Q, lat: NEAR.lat, lng: NEAR.lng, at: 7, address: "東京都渋谷区神南一丁目１９番１１号" });
  });

  it(`場所を直す地図を動かさずに確定した（${UNMOVED_M}m 以内）は、直しとしない`, () => {
    expect(unmovedPlace(HERE, HERE)).toBe(true);
    expect(unmovedPlace(HERE, { lat: HERE.lat + 0.00001, lng: HERE.lng })).toBe(true); // 約 1.1m（指が触れた程度）
    expect(unmovedPlace(HERE, { lat: HERE.lat + 0.00003, lng: HERE.lng })).toBe(false); // 約 3.3m
    expect(unmovedPlace(HERE, NEAR)).toBe(false);
  });

  it("道路・水路（地番の無い筆）の上の地点は、物件の場所として覚えない。地番の付いた筆・筆の無い地点は覚える", () => {
    expect(keepablePoint({ parcel: { chibanRaw: "道" } })).toBe(false);
    expect(keepablePoint({ parcel: { chibanRaw: "道-1" } })).toBe(false);
    expect(keepablePoint({ parcel: { chibanRaw: "水" } })).toBe(false);
    expect(keepablePoint({ parcel: { chibanRaw: "51-3W2" } })).toBe(true); // 地番の付いた筆（隣地の多い筆は、結果の画面で注意を出す）
    expect(keepablePoint({})).toBe(true); // 筆のデータが無い地域
  });

  it("画面の日付", () => {
    expect(placeDate(new Date(2026, 10, 21, 9, 0).getTime())).toBe("11月21日");
  });
});
