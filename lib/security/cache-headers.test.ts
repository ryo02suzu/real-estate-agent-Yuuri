import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

// Vercel と同じ書き方の読み方（path-to-regexp。Next に入っているものを使う。型の無いパッケージなので形だけ書く）
const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp") as { pathToRegexp: (source: string, keys: unknown[]) => RegExp };

// キャッシュの決まり（vercel.json。PERF-08）：日付の入った名前の /data のタイルだけ 1 年そのまま使わせる（画面の部品は Vercel が 1 年にする）。
// 名前が年だけのファイル（同じ名前で作り直すことがある）は 1 日のまま
type Rule = { source: string; headers: { key: string; value: string }[] };
const rules = (JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: Rule[] }).headers;
const IMMUTABLE = "public, max-age=31536000, immutable";
/** そのパスに当たる Cache-Control。決まりが重ならない（どちらが勝つかに頼らない）ことも確かめる */
function cacheOf(path: string): string | undefined {
  const hits = rules.filter((r) => pathToRegexp(r.source, []).test(path)).flatMap((r) => r.headers.filter((h) => h.key === "Cache-Control").map((h) => h.value));
  expect(hits.length, path).toBeLessThanOrEqual(1);
  return hits[0];
}

describe("キャッシュの決まり（vercel.json）", () => {
  it("日付（8 桁、同じ日に作り直したときは時刻も）の入った /data のファイルは 1 年", () => {
    for (const p of ["/data/hourei-2023-20261115.pmtiles", "/data/tochi-chubu-2015-20261115.pmtiles", "/data/poi-20261114.pmtiles", "/data/poi-20261114-0922.pmtiles"]) expect(cacheOf(p), p).toBe(IMMUTABLE);
  });
  it("名前が年だけのファイル・駅のファイルは 1 日のまま（同じ名前で作り直すことがある）", () => {
    for (const p of ["/data/morido-2025.pmtiles", "/data/land-price-2026-2026.pmtiles", "/data/school-2023.pmtiles", "/data/stations-2025.json", "/data/stations-2025/142_558.json"]) expect(cacheOf(p), p).toBe("public, max-age=86400");
  });
  it("public/data にある今のファイルは、どちらかに決まっている", () => {
    for (const f of readdirSync("public/data")) {
      const v = cacheOf(`/data/${f}`);
      expect([IMMUTABLE, "public, max-age=86400"]).toContain(v);
      // 1 年にするのは、名前に 8 桁の日付があるものだけ
      if (v === IMMUTABLE) expect(f).toMatch(/-\d{8}(-\d{4})?\.pmtiles$/);
    }
  });
  it("画面の部品（/_next/static。Vercel がもともと 1 年にしている）・ページ（/）には書かない", () => {
    expect(cacheOf("/_next/static/immutable/chunks/3mn59f30h56ue.js")).toBeUndefined();
    expect(cacheOf("/")).toBeUndefined();
  });
});
