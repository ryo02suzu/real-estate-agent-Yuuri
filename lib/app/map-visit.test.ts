import { afterEach, describe, expect, it } from "vitest";
import { clearMapVisits, MAP_VISIT_MS, mapOpenedFor, noteMapOpen } from "./map-visit";

describe("公式の地図を開いたこと（lib/app/map-visit.ts。このタブのメモリの中だけ）", () => {
  afterEach(clearMapVisits);
  const A = "a:さいたま市浦和区常盤6-4-4";
  const B = "a:川越市元町1-3-1";
  const map = { url: "https://example.lg.jp/map?x=1", label: "指定道路図" };

  it("開いた物件の分だけ答える（同じ市の入口のページでも、別の物件には付かない）", () => {
    noteMapOpen(A, map, 1000);
    expect(mapOpenedFor(A, 2000)).toMatchObject({ pid: A, url: map.url, label: "指定道路図", at: 1000 });
    expect(mapOpenedFor(B, 2000)).toBeUndefined();
  });

  it("3 時間を過ぎたら、もう開いたとは見なさない。開き直すと時刻が新しくなる", () => {
    noteMapOpen(A, map, 0);
    expect(mapOpenedFor(A, MAP_VISIT_MS)).toBeDefined();
    expect(mapOpenedFor(A, MAP_VISIT_MS + 1)).toBeUndefined();
    noteMapOpen(A, map, MAP_VISIT_MS);
    expect(mapOpenedFor(A, MAP_VISIT_MS + 1)?.at).toBe(MAP_VISIT_MS);
  });

  it("物件の鍵が無いときは覚えない。いちばん新しく開いた地図を答える", () => {
    noteMapOpen("", map, 0);
    expect(mapOpenedFor("", 1)).toBeUndefined();
    noteMapOpen(A, map, 10);
    noteMapOpen(A, { url: "https://example.lg.jp/other", label: "市道の地図" }, 20);
    expect(mapOpenedFor(A, 30)?.label).toBe("市道の地図");
  });
});
