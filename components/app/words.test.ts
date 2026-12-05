import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 1 つのものに 1 つの名前（COPY-07・COPY-09。2026-12-05）：PC・スマホ・書類で同じ言葉を使う。お知らせ（news）は昔の言葉のまま残す
const ROOT = join(__dirname, "..", "..");
const SKIP = /(\.test\.tsx?$|components\/app\/news\.tsx$|components\/check\/|lib\/roadmap\/appraisal\.ts$|lib\/roadmap\/data\/)/;
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(n) && !SKIP.test(p.replace(/\\/g, "/")) ? [p] : [];
  });
}

describe("同じものは同じ名前で", () => {
  it("公示地価・基準地価でなく地価公示・地価調査。図面上でなく地図データ上。㎡あたりの価格は ㎡", () => {
    const bad = /公示地価|基準地価|図面上|地価×図面|円\/m²/;
    const hits = [...files(join(ROOT, "components")), ...files(join(ROOT, "lib"))].flatMap((p) =>
      readFileSync(p, "utf8")
        .split("\n")
        .map((l, i) => (bad.test(l) ? `${p.slice(ROOT.length + 1)}:${i + 1}` : ""))
        .filter(Boolean),
    );
    expect(hits).toEqual([]);
  });
});
