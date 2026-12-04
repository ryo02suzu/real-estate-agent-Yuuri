import { describe, expect, it } from "vitest";
import { tabNeighbors } from "./result-head";

describe("タブの終わりの前・次（MF-17）", () => {
  it("最初のタブは次だけ、最後のタブは前だけ、ほかは両方（名前は長い名前）", () => {
    expect(tabNeighbors("basic")).toEqual({ next: expect.objectContaining({ key: "road", long: "道路" }) });
    const law = tabNeighbors("law");
    expect([law.prev?.long, law.next?.long]).toEqual(["道路", "ハザード"]);
    expect(tabNeighbors("price")).toEqual({ prev: expect.objectContaining({ key: "around", long: "周辺環境" }) });
  });
});
