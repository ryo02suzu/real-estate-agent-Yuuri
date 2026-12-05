import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHIBAN_LABEL } from "./map-style";
import { registryChiban } from "./roadmap/parcel";

// 地図の式は、maplibre-gl に付いてくる style-spec で実際に評価する（地図と同じ読み方）
describe("地図に書く地番", () => {
  it("登記の地番で書く（地図データの印 W・V・X を外す。画面・コピーの registryChiban と同じ）", () => {
    const made = createExpression(CHIBAN_LABEL, "layers[0].layout.text-field");
    expect(made.result).toBe("success");
    if (made.result !== "success") return;
    const label = (chiban: unknown) => made.value.evaluate({ zoom: 17 }, { type: 3, properties: { 地番: chiban } } as never);
    for (const raw of ["51-3W2", "52-2W3", "97-3W12", "100V1", "1000X(1/2)", "28-1", "3", "甲12-3", "イ5"]) expect(label(raw)).toBe(registryChiban(raw));
    expect(label("51-3W2")).toBe("51-3");
    // 数で入っている地番もそのまま書く
    expect(label(123)).toBe("123");
  });
});

// WebGL が使えるかの確かめ（PERF-07）：描く場所は一度だけ作って手放し、使えると分かったら作り直さない
describe("WebGL が使えるか", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  /** 作った描く場所の数と、手放した数を数える偽の document */
  function fakeDocument(canMake: () => boolean) {
    const n = { made: 0, lost: 0 };
    const doc = {
      createElement: () => ({
        getContext: () => {
          if (!canMake()) return null;
          n.made++;
          return { getExtension: (name: string) => (name === "WEBGL_lose_context" ? { loseContext: () => n.lost++ } : null) };
        },
      }),
    };
    vi.stubGlobal("document", doc);
    return n;
  }
  it("使えるときは 1 回だけ作り、すぐ手放す（何度呼んでも増えない）", async () => {
    const n = fakeDocument(() => true);
    const { webglAvailable } = await import("./map-style");
    for (let i = 0; i < 5; i++) expect(webglAvailable()).toBe(true);
    expect(n).toEqual({ made: 1, lost: 1 });
  });
  it("使えないときは覚えず、次に呼んだときにもう一度確かめる（一時的に作れなかっただけのことがある）", async () => {
    let can = false;
    const n = fakeDocument(() => can);
    const { webglAvailable } = await import("./map-style");
    expect(webglAvailable()).toBe(false);
    can = true;
    expect(webglAvailable()).toBe(true);
    expect(webglAvailable()).toBe(true);
    expect(n).toEqual({ made: 1, lost: 1 });
  });
  it("確かめる途中で失敗しても、使えないと答える", async () => {
    vi.stubGlobal("document", { createElement: () => { throw new Error("no canvas"); } });
    const { webglAvailable } = await import("./map-style");
    expect(webglAvailable()).toBe(false);
  });
});
