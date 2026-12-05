import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LookupResult } from "@/lib/roadmap";
import { announce, announcementText, GAP_MS, resetAnnounce, resultMessage, settledMessage, shownMessage, unreadMessage } from "./announce";
import { vagueInput } from "./vague-input";

describe("読み込みが落ち着いたときに言うこと（A11Y-03）", () => {
  it("初めて落ち着いたとき：読めなかった項目があれば数を言い、全部読めたら何も言わない（読めた項目を 1 つずつは言わない）", () => {
    expect(settledMessage(undefined, 2, 0)).toEqual({ say: "読み込めなかった項目が 2 件あります", next: { gen: 0, failed: 2 } });
    expect(settledMessage(undefined, 0, 0)).toEqual({ next: { gen: 0, failed: 0 } });
  });

  it("読み直したあと：全部読めたら「読み直しました」、まだ読めなければその数も", () => {
    expect(settledMessage({ gen: 0, failed: 2 }, 0, 1).say).toBe("読み直しました");
    expect(settledMessage({ gen: 0, failed: 2 }, 1, 1).say).toBe("読み直しましたが、読み込めなかった項目が 1 件あります");
    expect(settledMessage({ gen: 3, failed: 1 }, 1, 4).next).toEqual({ gen: 4, failed: 1 });
  });

  it("読み直していないとき：読めなかった項目が増えたときだけ言う（同じ数・減った数は言わない）", () => {
    expect(settledMessage({ gen: 1, failed: 1 }, 2, 1).say).toBe(unreadMessage(2));
    expect(settledMessage({ gen: 1, failed: 2 }, 2, 1).say).toBeUndefined();
    expect(settledMessage({ gen: 1, failed: 2 }, 1, 1).say).toBeUndefined();
  });

  it("結果の一言（名前が無ければ「選んだ場所」）", () => {
    expect(resultMessage("渋谷区神南1-19-11")).toBe("渋谷区神南1-19-11の結果を出しました");
    expect(resultMessage(" ")).toBe("選んだ場所の結果を出しました");
  });

  it("見つからない・入力が足りない・候補から選ぶときは、見えている見出しと同じ字（「…の結果を出しました」と言わない。確かめ 8 の M2）", () => {
    const nf = (x: object) => ({ status: "not_found", ...x }) as unknown as LookupResult;
    for (const desk of [true, false]) {
      // 入力が足りない：PC・スマホとも vagueInput の見出し
      expect(shownMessage("1-2-3", "1-2-3", nf({ reason: "numbers" }), desk)).toBe("番地だけでは調べられません");
      expect(shownMessage("東京都", "東京都", nf({ reason: "pref" }), desk)).toBe(vagueInput("pref").title);
      expect(shownMessage("渋谷区", "渋谷区", nf({ reason: "muni" }), desk)).toBe("市区町村だけでは調べられません");
      expect(shownMessage("あ", "あ", nf({}), desk)).toBe("住所が見つかりませんでした");
      expect(shownMessage("渋谷区神南", "渋谷区神南", nf({ miss: { typed: "神南" } }), desk)).toBe("町名「神南」が見つかりませんでした");
      expect(shownMessage("x", "x", { status: "choose", miss: { typed: "本町" } } as unknown as LookupResult, desk)).toBe("町名「本町」が見つかりませんでした");
      expect(shownMessage("渋谷区神南1-19-11", "渋谷区神南1-19-11", { status: "ok" } as unknown as LookupResult, desk)).toBe("渋谷区神南1-19-11の結果を出しました");
      expect(shownMessage("", "", { status: "unsupported" } as unknown as LookupResult, desk)).toBe("選んだ場所の結果を出しました");
    }
    // 候補の見出しは PC とスマホで違う（それぞれ見えている字）
    const ch = { status: "choose" } as unknown as LookupResult;
    expect(shownMessage("本町1-1", "本町1-1", ch, true)).toBe("「本町1-1」に当てはまる場所が複数あります");
    expect(shownMessage("本町1-1", "本町1-1", ch, false)).toBe("当てはまる場所が複数あります");
    expect(shownMessage("本町1-1", "本町1-1", { status: "choose", near: true } as unknown as LookupResult, false)).toBe("近い名前の町が複数あります");
  });
});

describe("言う順番と間（続けて言うときは 2.5 秒あけ、間に来た文は最新の 1 つだけ）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAnnounce();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("すぐに言い、次の文は 2.5 秒あける。待つ間に来た文は最新だけ。10 秒たったら消す", () => {
    announce("A");
    vi.advanceTimersByTime(100);
    expect(announcementText()).toBe("A");
    announce("B");
    announce("C");
    // 間は、前の文を言い始めたとき（0 秒）から数える
    vi.advanceTimersByTime(GAP_MS - 200);
    expect(announcementText()).toBe("A");
    vi.advanceTimersByTime(150);
    expect(announcementText()).toBe("");
    vi.advanceTimersByTime(100);
    expect(announcementText()).toBe("C");
    vi.advanceTimersByTime(10_000);
    expect(announcementText()).toBe("");
  });

  it("同じ文をもう一度言うときも、いったん空にしてから入れる（読み上げが拾うように）", () => {
    announce("読み直しました");
    vi.advanceTimersByTime(100);
    announce("読み直しました");
    vi.advanceTimersByTime(GAP_MS - 50);
    expect(announcementText()).toBe("");
    vi.advanceTimersByTime(100);
    expect(announcementText()).toBe("読み直しました");
  });
});
