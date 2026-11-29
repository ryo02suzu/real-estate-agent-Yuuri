import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announce, announcementText, GAP_MS, resetAnnounce, resultMessage, settledMessage, unreadMessage } from "./announce";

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
