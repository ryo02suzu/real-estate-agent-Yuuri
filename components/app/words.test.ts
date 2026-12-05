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

function hitsOf(bad: RegExp): string[] {
  return [...files(join(ROOT, "components")), ...files(join(ROOT, "lib"))].flatMap((p) =>
    readFileSync(p, "utf8")
      .split("\n")
      .map((l, i) => (bad.test(l) ? `${p.slice(ROOT.length + 1)}:${i + 1}` : ""))
      .filter(Boolean),
  );
}

describe("同じものは同じ名前で", () => {
  it("公示地価・基準地価でなく地価公示・地価調査。図面上でなく地図データ上。㎡あたりの価格は ㎡", () => {
    expect(hitsOf(/公示地価|基準地価|図面上|地価×図面|円\/m²/)).toEqual([]);
  });

  // COPY-19：町・村・区でも「市の〜」と書かない（市区町村の名前か「市区町村」）。電話の一言は「答えてもらえません」にそろえる。
  // 市区町村ごとの窓口の注意（lib/roadmap/data/）は自治体の書き方のまま
  it("アプリの文で「市の都市計画図」「国・市のデータ」「公道（市道）」、文末の「電話では答えてもらえない」と書かない", () => {
    expect(hitsOf(/市の都市計画図|国・市のデータ|公道（市道）|電話では答えてもらえない(?!ので)|電話不可の市あり/)).toEqual([]);
  });
});
