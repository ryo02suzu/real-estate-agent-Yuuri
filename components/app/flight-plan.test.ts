import { describe, expect, it } from "vitest";
import { shouldFly, WEAK_MS, type FlightCheck } from "./flight-plan";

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
