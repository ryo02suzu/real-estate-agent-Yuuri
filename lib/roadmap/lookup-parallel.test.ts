import { afterEach, describe, expect, it, vi } from "vitest";
import { lookup } from "./index";
import { loadParcelIndex } from "./parcel-index";

// 調べ始めの順番（PERF-10）：筆を探す住所は、地番の索引を逆ジオコーダの答えを待たずに読み始める。答えは前と同じ
// （別の試験と索引の覚えが混ざらないよう、ファイルを分けている）
describe("地番の索引を先に読む", () => {
  afterEach(() => vi.unstubAllGlobals());
  const noTiles = { tile: async () => null };

  /** 住所検索・逆ジオコーダ・索引の偽物。逆ジオコーダは、索引を聞かれるまで（または 300ms）答えない */
  function stub() {
    const events: string[] = [];
    let indexAsked = () => {};
    const indexSeen = new Promise<void>((r) => (indexAsked = r));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("AddressSearch")) {
          return { ok: true, status: 200, json: async () => [{ geometry: { coordinates: [139.35, 36.16] }, properties: { title: "埼玉県熊谷市大字下奈良" } }] };
        }
        if (url.includes("LonLatToAddress")) {
          events.push("逆ジオコーダ");
          await Promise.race([indexSeen, new Promise((r) => setTimeout(r, 300))]);
          events.push("逆ジオコーダの答え");
          return { ok: true, status: 200, json: async () => ({ results: { muniCd: "11202", lv01Nm: "下奈良" } }) };
        }
        if (url.includes("/index/")) {
          events.push(`索引 ${url.match(/index\/(\d+)\.json/)?.[1]}`);
          indexAsked();
          return { ok: false, status: 404, json: async () => null };
        }
        return { ok: false, status: 404, json: async () => null };
      }),
    );
    return events;
  }

  it("索引（住所の名前から分かる市区町村）は、逆ジオコーダが答える前に聞き、結果は待ってから読んだときと同じ", async () => {
    const events = stub();
    const early = await lookup("地番 熊谷市下奈良391-3", { parcels: noTiles });
    expect(events.indexOf("索引 11202")).toBeGreaterThanOrEqual(0);
    expect(events.indexOf("索引 11202")).toBeLessThan(events.indexOf("逆ジオコーダの答え"));
    // 索引の読み方を差し替えると先には読まない（前の順番）。結果は同じ
    stub();
    const serial = await lookup("地番 熊谷市下奈良391-3", { parcels: noTiles, loadIndex: (code) => loadParcelIndex(code) });
    expect(early).toEqual(serial);
    expect(early).toMatchObject({ status: "ok", municipality: { name: "熊谷市" } });
  });

  it("住居表示まで一致した住所（筆を探さない）は、索引を読まない", async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        asked.push(url);
        if (url.includes("AddressSearch")) return { ok: true, status: 200, json: async () => [{ geometry: { coordinates: [139.7, 35.66] }, properties: { title: "東京都渋谷区神南一丁目１９番１１号" } }] };
        return { ok: true, status: 200, json: async () => ({ results: { muniCd: "13113", lv01Nm: "神南一丁目" } }) };
      }),
    );
    expect(await lookup("渋谷区神南1-19-11", { parcels: noTiles })).toMatchObject({ status: "ok" });
    expect(asked.some((u) => u.includes("/index/"))).toBe(false);
  });
});
