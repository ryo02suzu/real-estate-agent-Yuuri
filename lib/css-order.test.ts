import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// すりガラス（backdrop-filter）は -webkit- の行を先に書く。後に書くと、CSS をまとめるとき（Lightning CSS）に前の backdrop-filter が
// 消され、Chrome・Edge・Firefox では透けたままになっていた（PC-06。Safari だけぼけていた）
const dir = join(__dirname, "..", "app");
const files = readdirSync(dir).filter((f) => f.endsWith(".css"));

describe("すりガラスの書く順（app/*.css）", () => {
  it.each(files)("%s：backdrop-filter の前の行は、同じ値の -webkit-backdrop-filter", (f) => {
    const lines = readFileSync(join(dir, f), "utf8").split("\n");
    const bad: string[] = [];
    lines.forEach((line, i) => {
      const m = /^\s*backdrop-filter:\s*([^;]+);/.exec(line);
      if (!m) return;
      const prev = /^\s*-webkit-backdrop-filter:\s*([^;]+);/.exec(lines[i - 1] ?? "");
      if (!prev || prev[1].trim() !== m[1].trim()) bad.push(`${i + 1}: ${line.trim()}`);
    });
    lines.forEach((line, i) => {
      if (/^\s*-webkit-backdrop-filter:/.test(line) && !/^\s*backdrop-filter:/.test(lines[i + 1] ?? "")) bad.push(`${i + 1}: ${line.trim()}（次の行に backdrop-filter が無い）`);
    });
    expect(bad).toEqual([]);
  });
});
