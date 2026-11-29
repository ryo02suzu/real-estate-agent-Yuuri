import { describe, expect, it } from "vitest";
import { composing } from "./ime";

describe("日本語の変換中のキー（lib/app/ime.ts）", () => {
  it("変換中（isComposing）のキーは、画面の操作にしない", () => {
    expect(composing({ isComposing: true, keyCode: 13 })).toBe(true);
    // React のキーの合図
    expect(composing({ nativeEvent: { isComposing: true } })).toBe(true);
  });

  it("Safari は Enter の前に変換を終える（isComposing が false）ので、変換中のキーの番号 229 も見る", () => {
    expect(composing({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(composing({ nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true);
  });

  it("ふつうのキーは画面の操作にする", () => {
    expect(composing({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(composing({ nativeEvent: { isComposing: false, keyCode: 27 } })).toBe(false);
    expect(composing({})).toBe(false);
  });
});
