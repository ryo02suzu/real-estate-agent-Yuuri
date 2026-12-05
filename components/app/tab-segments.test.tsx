import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TAB_PANEL_ID, tabByKey, tabId, TabSegments } from "./result-head";

/** 物件の6つのタブのキーボード（A11Y-10） */
describe("物件のタブ：タブの決まりどおりのキーボード", () => {
  it("選んでいるタブだけが Tab で止まり、どのタブも中身（tabpanel）を指す", () => {
    const html = renderToStaticMarkup(<TabSegments tab="law" onTab={() => {}} />);
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((m) => m[0]);
    expect(tabs).toHaveLength(6);
    expect(tabs.filter((t) => t.includes('tabindex="0"'))).toEqual([expect.stringContaining(`id="${tabId("law")}"`)]);
    expect(tabs.filter((t) => t.includes('tabindex="-1"'))).toHaveLength(5);
    for (const t of tabs) expect(t).toContain(`aria-controls="${TAB_PANEL_ID}"`);
    expect(tabs.find((t) => t.includes('aria-selected="true"'))).toContain('aria-label="法令・規制"');
  });

  it("←→ で隣、Home・End で端へ。端より先へは動かない。ほかのキーは何もしない", () => {
    expect(tabByKey("law", "ArrowRight")).toBe("hazard");
    expect(tabByKey("law", "ArrowLeft")).toBe("road");
    expect(tabByKey("law", "Home")).toBe("basic");
    expect(tabByKey("law", "End")).toBe("price");
    expect(tabByKey("basic", "ArrowLeft")).toBeUndefined();
    expect(tabByKey("price", "ArrowRight")).toBeUndefined();
    expect(tabByKey("basic", "Home")).toBeUndefined();
    expect(tabByKey("law", "Enter")).toBeUndefined();
    expect(tabByKey("law", "a")).toBeUndefined();
  });
});
