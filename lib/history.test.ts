import { beforeEach, describe, expect, it, vi } from "vitest";
import { addHistory, clearHistory, dropHistoryPlace, HISTORY_MAX, loadHistory, mergeHistory, removeHistory, restoreHistory } from "./history";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("history", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));

  it("新しい順に最大 HISTORY_MAX（200）件", () => {
    expect(HISTORY_MAX).toBe(200);
    for (let i = 1; i <= HISTORY_MAX + 2; i++) addHistory({ address: `住所${i}`, at: i });
    const got = loadHistory().map((h) => h.address);
    expect(got).toHaveLength(HISTORY_MAX);
    expect(got.slice(0, 3)).toEqual([`住所${HISTORY_MAX + 2}`, `住所${HISTORY_MAX + 1}`, `住所${HISTORY_MAX}`]);
    expect(got.at(-1)).toBe("住所3");
  });

  it("前の上限（30件）で保存された履歴も、そのまま読める", () => {
    localStorage.setItem("michilu:history", JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ address: `住所${30 - i}`, at: 30 - i }))));
    expect(loadHistory()).toHaveLength(30);
    addHistory({ address: "新しい住所", at: 31 });
    expect(loadHistory()).toHaveLength(31);
  });

  it("同じ住所は先頭に移動して重複しない", () => {
    addHistory({ address: "A", at: 1 });
    addHistory({ address: "B", at: 2 });
    addHistory({ address: "A", at: 3, city: "越谷市" });
    expect(loadHistory()).toEqual([
      { address: "A", at: 3, city: "越谷市" },
      { address: "B", at: 2 },
    ]);
  });

  it("地図で選んだ地点は座標で区別する（同じ町の別の地点は両方残る）", () => {
    addHistory({ address: "埼玉県熊谷市宮町二丁目", at: 1, ll: [36.1471, 139.3885] });
    addHistory({ address: "埼玉県熊谷市宮町二丁目", at: 2, ll: [36.1475, 139.389] });
    addHistory({ address: "埼玉県熊谷市宮町二丁目", at: 3 });
    addHistory({ address: "埼玉県熊谷市宮町二丁目", at: 4, ll: [36.1471, 139.3885] });
    expect(loadHistory().map((h) => h.at)).toEqual([4, 3, 2]);
  });

  it("全消去できる", () => {
    addHistory({ address: "A", at: 1 });
    clearHistory();
    expect(loadHistory()).toEqual([]);
  });

  it("localStorage が使えなくても落ちない", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });
    expect(loadHistory()).toEqual([]);
    expect(addHistory({ address: "A", at: 1 })).toEqual([{ address: "A", at: 1 }]);
    expect(() => clearHistory()).not.toThrow();
  });

  it("選んだものだけ消して、元に戻すと同じ位置に戻る", () => {
    addHistory({ address: "A", at: 1 });
    addHistory({ address: "B", at: 2 });
    addHistory({ address: "C", at: 3, ll: [35.1, 139.1] });
    const list = loadHistory();
    const gone = [list[1], list[0]];
    const r = removeHistory(list, gone);
    expect(r.saved).toBe(true);
    expect(r.items.map((h) => h.address)).toEqual(["A"]);
    expect(loadHistory().map((h) => h.address)).toEqual(["A"]);
    expect(restoreHistory(r.items, gone).map((h) => h.at)).toEqual([3, 2, 1]);
    expect(loadHistory().map((h) => h.at)).toEqual([3, 2, 1]);
  });

  it("元に戻す前に同じ検索をし直していたら、新しい方を残す", () => {
    addHistory({ address: "A", at: 1 });
    const gone = loadHistory();
    removeHistory(gone, gone);
    const again = addHistory({ address: "A", at: 5, city: "越谷市" });
    expect(restoreHistory(again, gone)).toEqual([{ address: "A", at: 5, city: "越谷市" }]);
  });

  it("端末に保存できなくても、画面の一覧からは消せる", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {},
    });
    const list = [
      { address: "B", at: 2 },
      { address: "A", at: 1 },
    ];
    const r = removeHistory(list, [list[0]]);
    expect(r).toEqual({ items: [{ address: "A", at: 1 }], saved: false });
    expect(restoreHistory(r.items, [list[0]]).map((h) => h.address)).toEqual(["B", "A"]);
  });

  // 公の施設の辺り（渋谷区神南一丁目）
  it("地図で直した場所は、入れた住所の行に持つ（行は 1 つのまま）。取り消したら場所だけ外す。書き出したファイルを読み込んでも付いてくる", () => {
    const place = { ll: [35.6627, 139.6996] as [number, number], matched: "東京都渋谷区神南一丁目１９番１１号" };
    addHistory({ address: "渋谷区神南1-19-11", at: 1 });
    addHistory({ address: "東京都渋谷区神南一丁目", at: 2, ll: [35.6645, 139.7005] });
    addHistory({ address: "渋谷区神南1-19-11", at: 3, place });
    expect(loadHistory().map((h) => [h.address, !!h.place])).toEqual([["渋谷区神南1-19-11", true], ["東京都渋谷区神南一丁目", false]]);
    const file = JSON.parse(JSON.stringify(loadHistory()));
    // 取り消す：その住所の行から場所だけ外す（行・地図で選んだ地点の行は残る）
    const dropped = dropHistoryPlace(loadHistory(), (a) => a === "渋谷区神南1-19-11");
    expect(dropped.map((h) => [h.address, h.at, !!h.place])).toEqual([["渋谷区神南1-19-11", 3, false], ["東京都渋谷区神南一丁目", 2, false]]);
    expect(loadHistory()).toEqual(dropped);
    // 当てはまる行が無ければ、何も変えない（同じ一覧を返す）
    const same = loadHistory();
    expect(dropHistoryPlace(same, (a) => a === "別の住所")).toEqual(same);
    // 別の端末で読み込む：直した場所が行に付いてくる
    clearHistory();
    mergeHistory(file);
    expect(loadHistory()[0]).toEqual({ address: "渋谷区神南1-19-11", at: 3, place });
  });

  it("壊れたデータは無視する", () => {
    localStorage.setItem("michilu:history", "{broken");
    expect(loadHistory()).toEqual([]);
  });
});
