import { describe, expect, it } from "vitest";
import { MUNICIPALITIES } from "@/lib/roadmap";
import { mapOwner, noCityPlanning, roadDataOwner, roadMapOwners } from "@/lib/roadmap/muni-owner";
import * as reg from "@/lib/roadmap/municipalities";
import { loadMunicipalities } from "./muni-list";

describe("市区町村の一覧を使うときに読む（PERF-01）", () => {
  it("読むと、今までと同じ一覧（同じ数・同じ並び）", async () => {
    const list = await loadMunicipalities();
    expect(list).toBe(MUNICIPALITIES);
    expect(list.length).toBeGreaterThan(1000);
  });
  it("何度呼んでも 1 回だけ読む（同じ一覧を返す）", async () => {
    const [a, b] = await Promise.all([loadMunicipalities(), loadMunicipalities()]);
    expect(a).toBe(b);
  });
  it("表を使わない言い方の部品は、今までの場所からも同じものを使える", () => {
    expect(reg.noCityPlanning).toBe(noCityPlanning);
    expect(reg.roadDataOwner).toBe(roadDataOwner);
    expect(reg.roadMapOwners).toBe(roadMapOwners);
    expect(reg.mapOwner).toBe(mapOwner);
  });
});
