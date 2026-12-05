import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LookupResult, Municipality } from "../roadmap";
import { clearPlaces, exportPlaces, FIX_RADIUS_M, fixBaseOf, forgetPlace, keepablePoint, mergePlaces, needsPick, PICKED_KEY, PICKED_MAX, pickFix, placeDate, placeFix, placeKey, placeOf, plainPoint, plausiblePlace, recallOrSeed, recallPlace, rememberPlace, UNMOVED_M, unmovedPlace } from "./picked-places";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

// 市区町村（場所の直しは同じ市区町村の地点だけ）
const muni = (pref: string, name: string) => ({ pref, name, codes: [], coverage: "full", maps: [] }) as unknown as Municipality;
const CHIYODA = muni("東京都", "千代田区");
const SHIBUYA = muni("東京都", "渋谷区");

// テストの住所は公の施設（東京駅・桐生市役所）
const ok = (extra: Partial<Extract<LookupResult, { status: "ok" }>>) =>
  ({ status: "ok", lat: 35.68, lng: 139.76, matchedAddress: "東京都千代田区丸の内一丁目9番", town: "丸の内一丁目", approximate: false, municipality: CHIYODA, ...extra }) as LookupResult;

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
  const full = ok({ ...HERE, matchedAddress: "東京都渋谷区神南一丁目１９番１１号", municipality: SHIBUYA });
  const Q = "渋谷区神南1-19-11";
  // 地図で選んだ地点（町と市区町村は逆ジオコーダ）
  const at = (p: { lat: number; lng: number; town: string }, m: Municipality = SHIBUYA) => ({ ...p, muni: m });
  const S = { pref: "東京都", name: "渋谷区" };

  it("場所の直しの元：住所で調べた結果は元になる。地番で見つけた筆・ふつうに地図で選んだ地点・候補を選ぶ画面は元にならない", () => {
    expect(fixBaseOf(Q, full)).toEqual({ q: Q, loose: false, address: "東京都渋谷区神南一丁目１９番１１号", at: HERE, muni: S });
    expect(fixBaseOf(Q, { status: "not_found" })).toEqual({ q: Q, loose: true });
    // 入力が足りない（数字だけ・都道府県だけ・市区町村だけ）なら覚えない（COPY-14）
    expect(fixBaseOf("1-2-3", { status: "not_found", reason: "numbers" })).toBeUndefined();
    expect(fixBaseOf("渋谷区", { status: "not_found", reason: "muni", area: { lat: 35.66, lng: 139.7, name: "渋谷区", zoom: 13 } })).toBeUndefined();
    expect(fixBaseOf("地番 渋谷区神南1丁目34-1", ok({ parcel: { chibanRaw: "34-1" } as never }))).toBeUndefined();
    expect(fixBaseOf("東京都渋谷区神南一丁目", ok({ picked: true }))).toBeUndefined();
    expect(fixBaseOf("新宿3-1-1", { status: "choose", candidates: [] })).toBeUndefined();
    expect(fixBaseOf(" ", { status: "not_found" })).toBeUndefined();
    // 街区の代表点（号が無い）：場所は確かでないが、見つかった「9番」までは住所として残せる
    expect(fixBaseOf("千代田区丸の内1-9-1", ok({}))).toMatchObject({ loose: true, address: "東京都千代田区丸の内一丁目9番", muni: { pref: "東京都", name: "千代田区" } });
    // 町の中心・入れた町が見つからず別の町を出しているときは、住所として残さない
    expect(fixBaseOf("千代田区丸の内1-9-1", ok({ approximate: true, matchedAddress: "東京都千代田区丸の内一丁目" }))?.address).toBeUndefined();
    expect(fixBaseOf(Q, ok({ ...HERE, matchedAddress: "東京都渋谷区神南一丁目１９番１１号", miss: { kind: "town", typed: "神何", found: "神南一丁目" } as never }))?.address).toBeUndefined();
    // 覚えた場所で出しているとき（地図で選んだ地点＋覚えた住所・地番）：もう一度直せる
    expect(fixBaseOf(Q, ok({ ...NEAR, picked: true, municipality: SHIBUYA }), { q: Q, address: "東京都渋谷区神南一丁目１９番１１号" })).toEqual({ q: Q, loose: false, address: "東京都渋谷区神南一丁目１９番１１号", at: NEAR, muni: S });
  });

  it(`場所の確かな住所は、場所を直す操作で、同じ町の ${FIX_RADIUS_M}m 以内を選んだときだけ直しとし、住所を残す`, () => {
    const base = fixBaseOf(Q, full);
    expect(placeFix(base, at(NEAR), true)).toEqual({ q: Q, address: "東京都渋谷区神南一丁目１９番１１号" });
    // 地図のほかの所をクリックして調べただけ（直す操作でない）：隣の物件のことがあるので、前の住所を付けない
    expect(placeFix(base, at(NEAR), false)).toBeUndefined();
    // 遠い・町が違う・市区町村が違う（境の向こうの同じ名前の町）：別の場所
    expect(placeFix(base, at(FAR), true)).toBeUndefined();
    expect(placeFix(base, at({ ...NEAR, town: "宇田川町" }), true)).toBeUndefined();
    expect(placeFix(base, at(NEAR, muni("東京都", "港区")), true)).toBeUndefined();
    expect(placeFix(undefined, at(NEAR), true)).toBeUndefined();
  });

  it(`街区・番地の代表点からは、同じ町の ${FIX_RADIUS_M}m 以内だけを直しとする（遠く・別の町は別の地点。覚えない）`, () => {
    const block = fixBaseOf("千代田区丸の内1-9-1", ok({ lat: 35.68, lng: 139.76 }));
    const near = { lat: 35.6805, lng: 139.76, town: "丸の内一丁目" };
    expect(placeFix(block, at(near, CHIYODA), true)).toEqual({ q: "千代田区丸の内1-9-1", address: "東京都千代田区丸の内一丁目9番" });
    // 直す操作でなく地図をクリックして選んだ：覚えるが、見出しは選んだ地点の町名のまま（別の街区を「9番」と書かない）
    expect(placeFix(block, at(near, CHIYODA), false)).toEqual({ q: "千代田区丸の内1-9-1" });
    // 代表点から遠い（約 1.1km）・町が違う：直しではない（前は「覚えるだけ」で、次に同じ住所を入れるとその地点が出ていた）
    expect(placeFix(block, at({ lat: 35.69, lng: 139.76, town: "丸の内一丁目" }, CHIYODA), true)).toBeUndefined();
    expect(placeFix(block, at({ lat: 35.6805, lng: 139.76, town: "大手町一丁目" }, CHIYODA), true)).toBeUndefined();
    expect(placeFix(block, at({ lat: 35.69, lng: 139.76, town: "丸の内一丁目" }, CHIYODA), false)).toBeUndefined();
    // 番地の点が出ている地番（筆は見つからない）も代表点と同じ
    const kiryu = muni("群馬県", "桐生市");
    const lot = fixBaseOf("桐生市織姫町1番1", ok({ town: "織姫町", matchedAddress: "群馬県桐生市織姫町1番", parcelMiss: { near: [] } as never, municipality: kiryu }));
    expect(placeFix(lot, at({ lat: 35.7, lng: 139.8, town: "織姫町" }, kiryu), true)).toBeUndefined();
    expect(placeFix(lot, at({ lat: 35.6805, lng: 139.76, town: "織姫町" }, kiryu), false)).toEqual({ q: "桐生市織姫町1番1" });
    expect(placeFix(lot, at({ lat: 35.6805, lng: 139.76, town: "織姫町" }, kiryu), true)).toEqual({ q: "桐生市織姫町1番1", address: "群馬県桐生市織姫町1番" });
    // 場所の確かな住所（号まで）は、今までどおり：遠くは直しでない
    expect(placeFix(fixBaseOf(Q, full), at({ lat: 35.7, lng: 139.8, town: "神南一丁目" }), true)).toBeUndefined();
  });

  it("手がかりの無い結果（町の中心・別の町を出している・町の中心を出した地番）からは、同じ市区町村ならどこを選んでも直し。別の市区町村は直しでない", () => {
    const far = { lat: 35.7, lng: 139.8, town: "大手町一丁目" };
    const centre = fixBaseOf("千代田区丸の内1-9-1", ok({ approximate: true, matchedAddress: "東京都千代田区丸の内一丁目" }));
    expect(centre).toMatchObject({ loose: true, vague: true });
    expect(placeFix(centre, at(far, CHIYODA), false)).toEqual({ q: "千代田区丸の内1-9-1" }); // 町の広い所もあるので、距離では切らない
    expect(placeFix(centre, at(far, SHIBUYA), false)).toBeUndefined();
    const wrongTown = fixBaseOf(Q, ok({ ...HERE, approximate: true, matchedAddress: "東京都渋谷区神南一丁目", miss: { kind: "town", typed: "神何", found: "神南一丁目" } as never, municipality: SHIBUYA }));
    expect(placeFix(wrongTown, at({ ...far, town: "宇田川町" }), false)).toEqual({ q: Q });
    expect(placeFix(wrongTown, at(far, CHIYODA), false)).toBeUndefined();
    const lotMiss = fixBaseOf("桐生市織姫町1番1", ok({ approximate: true, parcelMiss: { near: [] } as never, municipality: muni("群馬県", "桐生市") }));
    expect(placeFix(lotMiss, at(far, muni("群馬県", "桐生市")), true)).toEqual({ q: "桐生市織姫町1番1" });
    expect(placeFix(lotMiss, at(far, muni("群馬県", "みどり市")), true)).toBeUndefined();
    // 都道府県が違う同じ名前の市
    expect(placeFix(lotMiss, at(far, muni("栃木県", "桐生市")), true)).toBeUndefined();
  });

  it("住所が見つからない：入れた住所・地番に書いた市区町村の地点だけを直しとする（都道府県と郡のあとの名前で比べる）", () => {
    const nf = (q: string) => fixBaseOf(q, { status: "not_found" });
    const p = { lat: 35.7, lng: 139.8, town: "どこか" };
    expect(placeFix(nf(Q), at(p, SHIBUYA), false)).toEqual({ q: Q });
    expect(placeFix(nf(Q), at(p, CHIYODA), false)).toBeUndefined();
    expect(placeFix(nf("東京都渋谷区神南1-19-11"), at(p, SHIBUYA), false)).toEqual({ q: "東京都渋谷区神南1-19-11" });
    expect(placeFix(nf("神奈川県渋谷区神南1-19-11"), at(p, SHIBUYA), false)).toBeUndefined(); // 書いた都道府県が違う
    expect(placeFix(nf("地番 渋谷区神南1丁目34-1"), at(p, SHIBUYA), false)).toEqual({ q: "地番 渋谷区神南1丁目34-1" });
    // 政令市の区の名前は、東京都の区の名前と同じことがある（「千葉市中央区」の地点ではなく、東京都中央区の地点）
    expect(placeFix(nf("千葉市中央区千葉港1-1"), at(p, muni("東京都", "中央区")), false)).toBeUndefined();
    expect(placeFix(nf("千葉市中央区千葉港1-1"), at(p, muni("千葉県", "千葉市")), false)).toEqual({ q: "千葉市中央区千葉港1-1" });
    // 郡を書いた町村・名前に「郡」のある市・「ヶ」と「ケ」
    expect(placeFix(nf("埼玉県比企郡小川町大塚1-1"), at(p, muni("埼玉県", "小川町")), false)).toEqual({ q: "埼玉県比企郡小川町大塚1-1" });
    expect(placeFix(nf("大和郡山市北郡山町248-4"), at(p, muni("奈良県", "大和郡山市")), false)).toEqual({ q: "大和郡山市北郡山町248-4" });
    expect(placeFix(nf("茅ケ崎市茶屋町1-1"), at(p, muni("神奈川県", "茅ヶ崎市")), false)).toEqual({ q: "茅ケ崎市茶屋町1-1" });
  });

  describe("pickFix（地図で選んだ地点が、出していた結果の入れた住所・地番の直しか。app/page.tsx の run）", () => {
    // 川越市役所（川越市元町1-3-1。国土地理院の住所は「元町一丁目3番」まで＝街区の代表点）のまわり
    const KAWAGOE = muni("埼玉県", "川越市");
    const typed = { query: "川越市元町1-3-1", result: ok({ lat: 35.9248, lng: 139.4855, town: "元町一丁目", matchedAddress: "埼玉県川越市元町一丁目3番", municipality: KAWAGOE }) };
    const pick = (lat: number, lng: number, town: string, m: Municipality) => ok({ lat, lng, town, matchedAddress: `埼玉県${m.name}${town}`, picked: true, municipality: m });
    const LOT_3_8 = pick(35.92483, 139.48596, "元町一丁目", KAWAGOE); // 約 40m 先の筆
    const SHINMEI = pick(35.93026, 139.47867, "神明町", KAWAGOE); // 約 900m 先の別の町
    const KATSUSHIKA = pick(35.7448, 139.8571, "白鳥一丁目", muni("東京都", "葛飾区")); // 約 40km 先の別の区

    it("代表点から同じ町の近くを選んだら直し（覚える）。900m 先の別の町・40km 先の別の区は別の地点（覚えない・入れた住所の行にしない）", () => {
      expect(pickFix(typed, LOT_3_8, false)).toEqual({ q: "川越市元町1-3-1" });
      expect(pickFix(typed, LOT_3_8, true)).toEqual({ q: "川越市元町1-3-1", address: "埼玉県川越市元町一丁目3番" });
      expect(pickFix(typed, SHINMEI, false)).toBeUndefined();
      expect(pickFix(typed, SHINMEI, true)).toBeUndefined();
      expect(pickFix(typed, KATSUSHIKA, true)).toBeUndefined();
    });

    it("町の中心（川越市元町1-99-99）からは、同じ市区町村なら遠くも直し。別の区は別の地点", () => {
      const centre = { query: "川越市元町1-99-99", result: ok({ lat: 35.9255, lng: 139.4852, town: "元町一丁目", matchedAddress: "埼玉県川越市元町一丁目", approximate: true, municipality: KAWAGOE }) };
      expect(pickFix(centre, SHINMEI, false)).toEqual({ q: "川越市元町1-99-99" });
      expect(pickFix(centre, KATSUSHIKA, false)).toBeUndefined();
    });

    it("住所が見つからないときは、入れた住所に書いた市区町村の地点だけ", () => {
      const missing = { query: "川越市元町9-9-9", result: { status: "not_found" } as LookupResult };
      expect(pickFix(missing, SHINMEI, false)).toEqual({ q: "川越市元町9-9-9" });
      expect(pickFix(missing, KATSUSHIKA, false)).toBeUndefined();
    });

    it("場所の確かな住所（渋谷区神南1-19-11）は、場所を直す操作で近くを選んだときだけ（今までどおり）", () => {
      const shibuya = { query: Q, result: full };
      const lot35 = ok({ ...NEAR, matchedAddress: "東京都渋谷区神南一丁目", picked: true, municipality: SHIBUYA });
      expect(pickFix(shibuya, lot35, true)).toEqual({ q: Q, address: "東京都渋谷区神南一丁目１９番１１号" });
      expect(pickFix(shibuya, lot35, false)).toBeUndefined();
    });

    it("物件の画面にならない地点・出していた結果が無いときは直しでない", () => {
      expect(pickFix(typed, { status: "unsupported", lat: 35.9, lng: 139.4, muniCd: "", matchedAddress: "地図で選んだ地点" }, true)).toBeUndefined();
      expect(pickFix(null, LOT_3_8, true)).toBeUndefined();
      expect(pickFix(undefined, LOT_3_8, true)).toBeUndefined();
    });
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

  it("行には地図で選んだ日時も持たせ、行の場所で出すときはその日時。分からない行（前の版の行）は日時を付けない（行の日時を使わない）", () => {
    const kept = { picked: true as const, addressKept: true as const, matchedAddress: "東京都渋谷区神南一丁目１９番１１号", ...NEAR };
    expect(placeOf(Q, kept, 1234)).toEqual({ ll: [NEAR.lat, NEAR.lng], matched: "東京都渋谷区神南一丁目１９番１１号", at: 1234 });
    expect(placeOf(Q, kept, Number.NaN)).toEqual({ ll: [NEAR.lat, NEAR.lng], matched: "東京都渋谷区神南一丁目１９番１１号" });
    clearPlaces();
    expect(recallOrSeed(Q, { ll: [NEAR.lat, NEAR.lng], at: 1234 })?.at).toBe(1234);
    const old = recallOrSeed(Q, { ll: [NEAR.lat, NEAR.lng] });
    expect(old).toMatchObject({ q: Q, lat: NEAR.lat });
    expect(old && "at" in old).toBe(false);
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

describe("書き出したファイルからの読み込み（mergePlaces。確かめ 8 の L6）", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
  // テストの場所は公の施設（東京駅・那覇空港・稚内駅・南鳥島）
  const NOW = Date.UTC(2026, 11, 5);
  const DAY = 24 * 60 * 60 * 1000;

  it("日本の中で、ありえる時刻の場所は読み込む（範囲の端の島も）", () => {
    expect(
      mergePlaces(
        [
          { q: "千代田区丸の内1-9-1", lat: 35.6812, lng: 139.7671, at: NOW - DAY },
          { q: "那覇市鏡水150", lat: 26.2063, lng: 127.6466, at: Date.UTC(2020, 0, 1) },
          { q: "稚内市中央3-6-1", lat: 45.4169, lng: 141.6773, at: NOW + DAY - 1 },
          { q: "小笠原村南鳥島", lat: 24.2867, lng: 153.9807, at: NOW },
        ],
        NOW,
      ),
    ).toBe(4);
    expect(exportPlaces().map((p) => p.q)).toEqual(["稚内市中央3-6-1", "小笠原村南鳥島", "千代田区丸の内1-9-1", "那覇市鏡水150"]);
  });

  it("日本の外（だいたい北緯 20〜46 度・東経 122〜154 度の外）・2020 年より前・今から 1 日より先の場所は読み込まない", () => {
    const ok = { q: "千代田区丸の内1-9-1", lat: 35.6812, lng: 139.7671, at: NOW - DAY };
    expect(
      mergePlaces(
        [
          { ...ok, lat: 0, lng: 0 },
          { ...ok, lat: 51.5, lng: -0.12 },
          { ...ok, lat: 19.9 },
          { ...ok, lat: 46.1 },
          { ...ok, lng: 121.9 },
          { ...ok, lng: 154.1 },
          { ...ok, lat: 139.7671, lng: 35.6812 }, // 緯度と経度を取り違えた
          { ...ok, at: 1000 },
          { ...ok, at: Date.UTC(2019, 11, 31) },
          { ...ok, at: NOW + DAY + 1 },
          { ...ok, at: Date.UTC(2100, 0, 1) },
        ],
        NOW,
      ),
    ).toBe(0);
    expect(exportPlaces()).toEqual([]);
  });

  it("先の時刻の場所で、この端末の同じ住所の場所を置き換えない", () => {
    rememberPlace("千代田区丸の内1-9-1", 35.6812, 139.7671, NOW - DAY);
    expect(mergePlaces([{ q: "千代田区丸の内1-9-1", lat: 35.7, lng: 139.8, at: Date.UTC(2099, 0, 1) }], NOW)).toBe(0);
    expect(recallPlace("千代田区丸の内1-9-1")?.lat).toBe(35.6812);
    // ありえる新しい時刻なら、今までどおり新しい方を残す
    expect(mergePlaces([{ q: "千代田区丸の内1-9-1", lat: 35.6813, lng: 139.7672, at: NOW }], NOW)).toBe(1);
    expect(recallPlace("千代田区丸の内1-9-1")?.lat).toBe(35.6813);
  });

  it("plausiblePlace：範囲と時刻の境目", () => {
    expect(plausiblePlace(20, 122, Date.UTC(2020, 0, 1), NOW)).toBe(true);
    expect(plausiblePlace(46, 154, NOW + DAY, NOW)).toBe(true);
    expect(plausiblePlace(35, 139, NOW + DAY + 1, NOW)).toBe(false);
    expect(plausiblePlace(35, 139, Date.UTC(2020, 0, 1) - 1, NOW)).toBe(false);
  });
});
