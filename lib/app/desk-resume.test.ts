import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropDeskSheet, loadDeskPlace, saveDeskPlace } from "./desk-resume";
import { recordSheetName, recordSheetTopic, resumeRecordTopic, RESUME_SHEET_MS } from "./record-resume";

describe("確認の記録のシートを開き直す書き方（lib/app/record-resume.ts。PC・スマホで同じ）", () => {
  it("「record:road」で書き、知らない項目・ほかのシートは記録のシートとして読まない", () => {
    expect(recordSheetName("road")).toBe("record:road");
    expect(recordSheetTopic("record:road")).toBe("road");
    expect(recordSheetTopic("record:xxx")).toBeUndefined();
    expect(recordSheetTopic("roads")).toBeUndefined();
    expect(recordSheetTopic(undefined)).toBeUndefined();
  });
  it("離れてから 30 分までだけ開き直す", () => {
    expect(resumeRecordTopic("record:road", 0, RESUME_SHEET_MS - 1)).toBe("road");
    expect(resumeRecordTopic("record:road", 0, RESUME_SHEET_MS)).toBeUndefined();
  });
});

describe("PC で開いていた項目と記録のシート（lib/app/desk-resume.ts。このタブの sessionStorage だけ）", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("同じ物件で 30 分以内なら、開いていた項目と記録のシートを返す", () => {
    saveDeskPlace({ pid: "a:さいたま市", section: "road", record: "road" }, 1000);
    expect(loadDeskPlace("a:さいたま市", 1000 + 60_000)).toEqual({ section: "road", record: "road" });
    saveDeskPlace({ pid: "a:さいたま市", section: "law", record: null }, 2000);
    expect(loadDeskPlace("a:さいたま市", 3000)).toEqual({ section: "law" });
  });

  it("ほかの物件・30 分より前・新しいタブ（何も無い）は戻さない（今までどおり概要から）", () => {
    saveDeskPlace({ pid: "a:さいたま市", section: "road" }, 0);
    expect(loadDeskPlace("a:川越市", 1)).toBeUndefined();
    expect(loadDeskPlace("a:さいたま市", 30 * 60e3)).toBeUndefined();
    store.clear();
    expect(loadDeskPlace("a:さいたま市", 1)).toBeUndefined();
  });

  it("保存できない・読めない端末（プライベートブラウズなど）でも止まらない", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(() => saveDeskPlace({ pid: "a:x", section: "road" })).not.toThrow();
    expect(loadDeskPlace("a:x")).toBeUndefined();
  });

  it("物件を閉じたら、残した記録のシートだけを消す（同じ物件を調べ直してもシートはひとりでに開かない。項目は戻る。10）", () => {
    saveDeskPlace({ pid: "a:さいたま市", section: "road", record: "road" }, Date.now());
    dropDeskSheet("a:川越市");
    expect(loadDeskPlace("a:さいたま市")).toEqual({ section: "road", record: "road" });
    dropDeskSheet("a:さいたま市");
    expect(loadDeskPlace("a:さいたま市")).toEqual({ section: "road" });
    store.set("michilu:desk-place", "{bad json");
    expect(() => dropDeskSheet("a:さいたま市")).not.toThrow();
  });

  it("壊れた値は読まない", () => {
    store.set("michilu:desk-place", "{bad json");
    expect(loadDeskPlace("a:x")).toBeUndefined();
    store.set("michilu:desk-place", JSON.stringify({ pid: "a:x", section: 5, at: Date.now() }));
    expect(loadDeskPlace("a:x")).toEqual({ section: null });
  });
});
