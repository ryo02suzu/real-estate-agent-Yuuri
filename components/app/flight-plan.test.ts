import { describe, expect, it } from "vitest";
import { isSeen, landAtOnce, seenBefore, seenKey, shouldFly, WEAK_MS, type FlightCheck } from "./flight-plan";

const good: FlightCheck = { motion: true, reduced: false, webgl: true, ready: true, prefetchMs: 600, offline: false, slowLink: false, seen: false };

describe("shouldFly（地球から降りる演出を出すか）", () => {
  it("はじめて調べる物件を、そろっていて通信がよいときだけ飛ぶ", () => {
    expect(shouldFly(good)).toBe(true);
    expect(shouldFly({ ...good, prefetchMs: WEAK_MS })).toBe(true);
  });
  it("前に調べた物件・動きの演出オフ・視差効果を減らす・WebGL なしは飛ばない", () => {
    expect(shouldFly({ ...good, seen: true })).toBe(false);
    expect(shouldFly({ ...good, motion: false })).toBe(false);
    expect(shouldFly({ ...good, reduced: true })).toBe(false);
    expect(shouldFly({ ...good, webgl: false })).toBe(false);
  });
  it("通信が弱い・分からない・オフライン・データ節約は飛ばない", () => {
    expect(shouldFly({ ...good, prefetchMs: WEAK_MS + 1 })).toBe(false);
    expect(shouldFly({ ...good, ready: false })).toBe(false);
    expect(shouldFly({ ...good, prefetchMs: null })).toBe(false);
    expect(shouldFly({ ...good, offline: true })).toBe(false);
    expect(shouldFly({ ...good, slowLink: true })).toBe(false);
  });
});

describe("seenKey（前に調べた住所か）", () => {
  it("都道府県の有無・丁目と「-」・番と号・漢数字・全角半角の違いは同じ住所", () => {
    const k = seenKey("戸田市上戸田1-18-1");
    expect(seenKey("戸田市上戸田1丁目18-1")).toBe(k);
    expect(seenKey("埼玉県戸田市上戸田1-18-1")).toBe(k);
    expect(seenKey("戸田市上戸田一丁目18番1号")).toBe(k);
    expect(seenKey("戸田市上戸田１－１８－１")).toBe(k);
    expect(seenKey("東京都渋谷区神南1-19-11")).toBe(seenKey("渋谷区神南一丁目19番11号"));
  });
  it("番地・号が違う・市区町村が違うのは別の住所（京都市は都道府県と取り違えない）", () => {
    expect(seenKey("戸田市上戸田1-18-2")).not.toBe(seenKey("戸田市上戸田1-18-1"));
    expect(seenKey("戸田市上戸田2-18-1")).not.toBe(seenKey("戸田市上戸田1-18-1"));
    expect(seenKey("京都市中京区寺町通御池上る上本能寺前町488")).toBe("京都市中京区寺町通御池上る上本能寺前町488");
  });
});

describe("landAtOnce（飛んでいる間に調べ終わったら、すぐ物件へ移るか）", () => {
  it("はじめての物件で、調べるのが WEAK_MS 以内なら降りる（88 の演出）", () => {
    expect(landAtOnce({ lookupMs: 1200, seen: false })).toBe(false);
    expect(landAtOnce({ lookupMs: WEAK_MS, seen: false })).toBe(false);
  });
  it("結果が前に調べた物件（物件の鍵・見つかった住所が履歴にある）なら、すぐ移る", () => {
    expect(landAtOnce({ lookupMs: 900, seen: true })).toBe(true);
  });
  it("調べるのに WEAK_MS より長くかかったら（回線が弱くなった）、すぐ移る", () => {
    expect(landAtOnce({ lookupMs: WEAK_MS + 1, seen: false })).toBe(true);
    expect(landAtOnce({ lookupMs: 4000, seen: false })).toBe(true);
  });
});

describe("isSeen（結果が前に調べた物件か。物件の鍵と住所で見る）", () => {
  const before = seenBefore([
    { address: "戸田市上戸田1-18-1", pid: "a:戸田市上戸田1-18-1" },
    { address: "地番 渋谷区神南1丁目34-1", pid: "p:13113:神南一丁目:34-1" },
    { address: "", ll: [35.66, 139.7], pid: "ll:35.66000,139.70000" },
  ]);
  it("物件の鍵が履歴にあれば、字が違っても前に調べた物件（地番の筆・地図で選んだ地点）", () => {
    expect(isSeen(before, { pid: "p:13113:神南一丁目:34-1", addresses: ["渋谷区神南1-34-1 の筆"] })).toBe(true);
    expect(isSeen(before, { pid: "ll:35.66000,139.70000", addresses: [] })).toBe(true);
  });
  it("鍵が違っても、入れた字か見つかった住所が履歴の住所と同じなら前に調べた物件", () => {
    expect(isSeen(before, { pid: "a:戸田市上戸田1丁目18-1", addresses: ["戸田市上戸田1丁目18-1", "戸田市上戸田一丁目18番1号"] })).toBe(true);
    expect(isSeen(before, { pid: "a:埼玉県戸田市上戸田1-18-1", addresses: ["埼玉県戸田市上戸田1-18-1"] })).toBe(true);
  });
  it("鍵も住所も無ければ、はじめての物件（鍵の無い結果・空の住所も）", () => {
    expect(isSeen(before, { pid: "a:戸田市上戸田1-18-2", addresses: ["戸田市上戸田1-18-2", "戸田市上戸田一丁目18番2号"] })).toBe(false);
    expect(isSeen(before, { addresses: [undefined, ""] })).toBe(false);
    expect(isSeen(seenBefore([]), { pid: "a:x", addresses: ["x"] })).toBe(false);
  });
});
