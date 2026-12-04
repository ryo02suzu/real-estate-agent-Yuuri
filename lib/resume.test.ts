import { beforeEach, describe, expect, it } from "vitest";
import { closesWithProperty, docSheetName, RESUME_SHEET_MS, resumeSheetName } from "./app/record-resume";
import { dropResumeRecordSheet, latestResume, loadResume, RESUME_DAYS, saveResume } from "./resume";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
});

describe("調査の再開", () => {
  it("物件ごとにタブ・シート・スクロール位置を残し、直近の物件を「続きから」に出す", () => {
    saveResume({ pid: "a:x", label: "渋谷区神南1-19-11", historyKey: "渋谷区神南1-19-11", tab: "law", sheet: "roads", scroll: 120 });
    const r = loadResume("a:x");
    expect(r).toMatchObject({ tab: "law", sheet: "roads", scroll: 120 });
    expect(latestResume()?.pid).toBe("a:x");
    // 7日を過ぎたら「続きから」にも、開いたときの復元にも使わない
    const later = Date.now() + (RESUME_DAYS + 1) * 86400e3;
    expect(latestResume(later)).toBeUndefined();
    expect(loadResume("a:x", later)).toBeUndefined();
  });
  it("物件を閉じたら、残した確認の記録のシートだけを消す（ほかのシート・タブ・スクロールは残す。10）", () => {
    saveResume({ pid: "a:x", label: "x", historyKey: "x", tab: "road", sheet: "record:road", scroll: 40 });
    dropResumeRecordSheet("a:x");
    expect(loadResume("a:x")).toMatchObject({ tab: "road", scroll: 40 });
    expect(loadResume("a:x")?.sheet).toBeUndefined();
    saveResume({ pid: "a:x", label: "x", historyKey: "x", tab: "road", sheet: "roads", scroll: 40 });
    dropResumeRecordSheet("a:x");
    expect(loadResume("a:x")?.sheet).toBe("roads");
    expect(() => dropResumeRecordSheet("a:none")).not.toThrow();
  });
  it("レポート・書類・次にやることのシートも、物件を閉じたら消す（回したときは消さずに開き直す。MF-11）", () => {
    for (const sheet of ["report", "doc:inquiry", "todo"]) {
      saveResume({ pid: "a:x", label: "x", historyKey: "x", tab: "basic", sheet, scroll: 0 });
      expect(resumeSheetName(loadResume("a:x")?.sheet, loadResume("a:x")!.at)).toBe(sheet);
      // 30 分を過ぎたら開き直さない
      expect(resumeSheetName(sheet, Date.now() - RESUME_SHEET_MS - 1)).toBeUndefined();
      dropResumeRecordSheet("a:x");
      expect(loadResume("a:x")?.sheet).toBeUndefined();
    }
    expect(closesWithProperty("roads")).toBe(false);
    expect(docSheetName("parcels")).toBe("doc:parcels");
  });
  it("鍵の無い物件は残さない", () => {
    saveResume({ pid: "", label: "", historyKey: "", tab: "basic", scroll: 0 });
    expect(latestResume()).toBeUndefined();
  });
});
