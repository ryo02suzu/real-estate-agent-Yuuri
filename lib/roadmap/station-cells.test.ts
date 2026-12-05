import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import SOURCE from "./data/station-source.json";
import { nearbyStations, nearStations, stationCellsAround, type Station } from "./walk";

// 駅を場所ごとのますで読んでも、全国の駅のファイルで調べたときと同じ駅・同じ順・同じ距離になるか（PERF-02。scripts/stations/split.py）
const PUBLIC = join(__dirname, "..", "..", "public");
const full: Station[] = JSON.parse(readFileSync(join(PUBLIC, SOURCE.url), "utf8")).stations;
const asked: string[] = [];

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(String(url));
    const body = readFileSync(join(PUBLIC, String(url)), "utf8");
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterAll(() => vi.unstubAllGlobals());

const same = (a: { station: Station; straight: number }[], b: { station: Station; straight: number }[]) =>
  expect(a.map((n) => [n.station.n, n.station.l, n.straight])).toEqual(b.map((n) => [n.station.n, n.station.l, n.straight]));

describe("駅を場所ごとのますで読む（PERF-02）", () => {
  it("試しの場所（渋谷区神南1-19-11・川越市元町1-3-1）で、全国のファイルと同じ駅", async () => {
    for (const [lat, lng] of [
      [35.66405, 139.69808],
      [35.92533, 139.48577],
    ]) {
      asked.length = 0;
      same(await nearStations(lat, lng), nearbyStations(lat, lng, full));
      // 全国のファイルは読まない・読むのは数ます
      expect(asked.some((u) => u === SOURCE.url)).toBe(false);
      expect(asked.length).toBeLessThanOrEqual(4);
    }
  });
  it("全国の 400 か所（駅の少ない山・海の近くを含む）で、全国のファイルと同じ駅・同じ順", async () => {
    // 決まった並びの点（毎回同じ）：日本の範囲を格子に
    const pts: [number, number][] = [];
    for (let i = 0; i < 400; i++) pts.push([24.3 + ((i * 7919) % 2170) / 100, 123.0 + ((i * 104729) % 2260) / 100]);
    // 駅のそばの点（ますの境・同じ距離の駅の順を確かめる）
    for (let i = 0; i < full.length; i += 97) {
      const p = full[i].p[0];
      pts.push([p[1] + 0.004, p[0] - 0.003]);
    }
    for (const [lat, lng] of pts) same(await nearStations(lat, lng), nearbyStations(lat, lng, full));
    // 1 つだけで約 3 秒。全部のテストを一緒に動かすと 5 秒（決まりの待ち時間）を超えて落ちることがあるので、待ち時間を延ばす
  }, 30_000);
  it("ますの一覧に無いますは読まない（海の上は読まない）", () => {
    expect(stationCellsAround(30.0, 135.0, 2000)).toEqual([]);
  });
});
