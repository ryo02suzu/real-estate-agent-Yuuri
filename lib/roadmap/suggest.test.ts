import { describe, expect, it } from "vitest";
import { suggestable, suggestLabel, suggestLevel, wantsSuggest, suggestPickQuery } from "./suggest";

describe("入力途中の住所の候補", () => {
  it("短い入力・地番で探す入力は聞かない", () => {
    expect(wantsSuggest("渋谷")).toBe(false);
    expect(wantsSuggest("地番 熊谷市下奈良391-3")).toBe(false);
    expect(wantsSuggest("渋谷区神南1")).toBe(true);
  });
  it("候補ごとに、入れた番号のどこまで当たったかを付ける（代表点はそう書く）", () => {
    expect(suggestLevel("千代田区丸の内1-9-1", "東京都千代田区丸の内一丁目９番")).toBe("block");
    expect(suggestLabel("block", "東京都千代田区丸の内一丁目９番")).toBe("番まで一致（街区の代表点）");
    expect(suggestLevel("渋谷区神南1-19-11", "東京都渋谷区神南一丁目１９番１１号")).toBe("full");
    expect(suggestLabel("full", "東京都渋谷区神南一丁目１９番１１号")).toBe("号まで一致");
    expect(suggestLevel("千代田区丸の内", "東京都千代田区丸の内")).toBe("town");
    expect(suggestLabel("town", "東京都千代田区丸の内")).toBe("町まで一致（町の中心）");
    expect(suggestLabel("block", "愛知県新城市新城山田５８７番地")).toBe("番地まで一致（番地の代表点）");
  });
});

describe("候補を選んだときに調べる字（suggestPickQuery。PC・スマホで同じ）", () => {
  it("号・枝番まで当たらない先頭の候補は、入れたとおりの住所。ほかは候補の住所", () => {
    const block = { title: "東京都千代田区丸の内一丁目9番", level: "block" as const, label: "番まで一致（街区の代表点）" };
    const full = { title: "東京都千代田区丸の内一丁目10番1号", level: "full" as const, label: "号まで一致" };
    expect(suggestPickQuery(block, 0, "千代田区丸の内1-9-1")).toBe("千代田区丸の内1-9-1");
    expect(suggestPickQuery(block, 1, "千代田区丸の内1-9-1")).toBe("東京都千代田区丸の内一丁目9番");
    expect(suggestPickQuery(full, 0, "千代田区丸の内1-10-1")).toBe("東京都千代田区丸の内一丁目10番1号");
  });
});

describe("候補に出せる住所（町名まであるものだけ。PC-11）", () => {
  const c = (matchedAddress: string) => ({ matchedAddress, lat: 35.66, lng: 139.7 });
  it("施設の名前・市区町村だけは出さない", () => {
    expect(suggestable(c("渋谷区役所"))).toBe(false);
    expect(suggestable(c("東京都渋谷区"))).toBe(false);
    expect(suggestable(c("東京都"))).toBe(false);
    expect(suggestable(c("東京都渋谷区宇田川町"))).toBe(true);
    expect(suggestable(c("東京都渋谷区神南一丁目１９番１１号"))).toBe(true);
    expect(suggestable(c("神奈川県横浜市中区本町六丁目５０番地"))).toBe(true);
  });
});
