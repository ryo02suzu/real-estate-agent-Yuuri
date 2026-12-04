import { describe, expect, it } from "vitest";
import { placeLine } from "./place-line";

describe("場所の 1 行（何を元に出しているか。MF-05）", () => {
  it("住所・地図で選んだ地点・地番・確かめている途中で言い分ける", () => {
    expect(placeLine({ picked: false, checking: false }).short).toBe("住所の地点で表示しています");
    expect(placeLine({ picked: true, checking: false }).short).toBe("地図で選んだ地点で表示しています");
    expect(placeLine({ picked: false, lot: "34-1", checking: false }).short).toBe("地番 34-1 で表示しています");
    expect(placeLine({ picked: false, checking: true }).short).toBe("この地点の土地（筆）を確かめています…");
  });
  it("判定に読める言い方をしない（「場所を直す」で直せることを添える）", () => {
    for (const b of [{ picked: false, checking: false }, { picked: true, checking: false }, { picked: false, lot: "1", checking: true }]) {
      const { text } = placeLine(b);
      expect(text).toContain("場所を直す");
      expect(text).not.toMatch(/正しい|確定|問題ありません/);
    }
  });
});
