import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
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
