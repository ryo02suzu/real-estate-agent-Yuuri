import { afterEach, describe, expect, it, vi } from "vitest";
import { autoMark, checklistKey, exportChecklist, loadDone, loadMarks, mergeChecklist, toggleDone } from "./checklist";

function fakeStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), clear: () => map.clear(), key: () => null, length: 0 };
}

describe("やることの済んだ印", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("物件ごとに済・未済を入れ替えて端末に残す", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const k = checklistKey(35.662926, 139.699448);
    expect(k).toBe("35.66293,139.69945");
    expect(loadDone(k).size).toBe(0);
    expect([...toggleDone(k, "touki")]).toEqual(["touki"]);
    expect([...toggleDone(k, "road")]).toEqual(["touki", "road"]);
    expect([...toggleDone(k, "touki")]).toEqual(["road"]);
    expect([...loadDone(k)]).toEqual(["road"]);
    // 別の物件には影響しない
    expect(loadDone(checklistKey(35.5, 139.6)).size).toBe(0);
  });

  it("MICHILU が付けた印（auto）と人が外した印（off）を覚える。MICHILU は自分の付けた印だけを外す", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const k = "k";
    expect([...autoMark(k, "road", true).auto]).toEqual(["road"]);
    expect([...loadMarks(k).done]).toEqual(["road"]);
    expect([...autoMark(k, "road", false).done]).toEqual([]);
    // 人が付けた印は外さない
    toggleDone(k, "road");
    expect(loadMarks(k)).toEqual({ done: new Set(["road"]), auto: new Set(), off: new Set() });
    expect([...autoMark(k, "road", false).done]).toEqual(["road"]);
    // 人が外すと、外したことを覚える（印が 0 でも残す）。MICHILU が付け直すと MICHILU の印
    toggleDone(k, "road");
    expect(loadMarks(k)).toEqual({ done: new Set(), auto: new Set(), off: new Set(["road"]) });
    expect(autoMark(k, "road", true)).toEqual({ done: new Set(["road"]), auto: new Set(["road"]), off: new Set() });
  });

  it("書き出しから読み込むときは、どちらでも MICHILU が付けた印だけを MICHILU の印として残す", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    autoMark("a", "road", true);
    toggleDone("b", "road");
    mergeChecklist({ a: { done: ["road"], at: 1 }, b: { done: ["road"], auto: ["road"], at: 1 }, c: { done: ["road"], auto: ["road"], at: 1 }, d: { done: [], off: ["road"], at: 1 } });
    expect(loadMarks("a").auto.size).toBe(0);
    expect(loadMarks("b").auto.size).toBe(0);
    expect([...loadMarks("c").auto]).toEqual(["road"]);
    expect([...loadMarks("d").off]).toEqual(["road"]);
    expect(Object.keys(exportChecklist()).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("localStorage が使えなくても落ちない", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(loadDone("a").size).toBe(0);
    expect([...toggleDone("a", "site")]).toEqual(["site"]);
    expect([...autoMark("a", "road", true).done]).toEqual(["road"]);
  });
});
