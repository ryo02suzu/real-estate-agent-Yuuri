import { describe, expect, it } from "vitest";
import { ALL_MUNICIPALITIES, findMunicipality } from "./municipalities";
import { NOTE_LEAD_MAX, noteLead, proseParts, searchPhrase, sentences } from "./prose";

const chars = (s: string) => [...s].sort().join("");

describe("注意書き・開き方の文を、先に読む部分とあとで読む部分に分ける（lib/roadmap/prose.ts。R8・COPY-04）", () => {
  it("「。」で文に分ける。（）・「」の中の「。」では切らない", () => {
    expect(sentences("最初に同意する。地図の中で探す（同意の画面が位置を引き継がない。ので）。最後")).toEqual(["最初に同意する。", "地図の中で探す（同意の画面が位置を引き継がない。ので）。", "最後"]);
    expect(sentences("「指定道路図。」を開く。次")).toEqual(["「指定道路図。」を開く。", "次"]);
  });

  it("出典（国・県・市の資料の名前で始まる（））と MICHILU のことの（）は notes に移し、ほかの（）はそのまま", () => {
    const t = "都市計画区域は市の一部（国の令和7年都市計画現況調査の都市別一覧）。2項道路は図に無い（窓口で確認）。MICHILU から直接は開かない（MICHILU は同意の先を開いていない）。";
    const p = proseParts(t, 1);
    expect(p.lead).toBe("都市計画区域は市の一部。");
    expect(p.rest).toBe("2項道路は図に無い（窓口で確認）。MICHILU から直接は開かない。");
    expect(p.notes).toEqual(["（国の令和7年都市計画現況調査の都市別一覧）", "（MICHILU は同意の先を開いていない）"]);
    expect(proseParts("道路は県の図（県「建築基準法道路の見方」（2025年））。", 1).notes).toEqual(["（県「建築基準法道路の見方」（2025年））"]);
  });

  it("先頭が短い文（「特定行政庁。」）だけにならないよう、minChars まで次の文も入れる", () => {
    expect(proseParts("特定行政庁。前面道路が4m未満なら指導係へ。市道網図は道路課。", 1, 16).lead).toBe("特定行政庁。前面道路が4m未満なら指導係へ。");
    expect(proseParts("特定行政庁。", 1, 16)).toEqual({ lead: "特定行政庁。", rest: "", notes: [] });
  });

  it("全国の市町村の注意書きと開き方の文で、分けても字が 1 つも無くならない（並びも、抜いた（）以外はそのまま）", () => {
    let texts = 0;
    for (const m of ALL_MUNICIPALITIES)
      for (const t of [m.note, ...m.maps.map((l) => l.tip)].filter((x): x is string => !!x)) {
        texts++;
        for (const [count, min] of [
          [1, 16],
          [2, 0],
        ] as const) {
          const p = proseParts(t, count, min);
          expect(chars(p.lead + p.rest + p.notes.join("")), `${m.name}：${t.slice(0, 30)}`).toBe(chars(t));
          // 抜いた（）を元の文から消すと、lead と rest をつないだものになる
          expect(p.notes.reduce((s, n) => s.replace(n, ""), t), m.name).toBe(p.lead + p.rest);
        }
      }
    expect(texts).toBeGreaterThan(1500);
  });

  it("スマホの注意書きの先に読む部分は、2 行に入る長さなら全部（さいたま市の「2項道路などは建設事務所で確認。」を隠さない。11）", () => {
    const saitama = findMunicipality("11107")!.note!;
    expect(noteLead(saitama)).toBe("ネットで分かるのは位置指定道路と市道認定まで。2項道路などは建設事務所で確認。");
    // 長い注意書きは先頭の文だけ（出典の（）は抜く）
    const long = "この市の指定道路図は位置指定道路と2項道路だけを載せている。1号から3号の道路は道路台帳で確かめる。図の時点は令和7年4月1日で、それより新しい指定は窓口で確かめる（市「指定道路図の公開について」）。";
    expect(noteLead(long)).toBe("この市の指定道路図は位置指定道路と2項道路だけを載せている。");
    expect(noteLead("短い。（国の令和7年都市計画現況調査の都市別一覧）")).toBe("短い。");
    expect(NOTE_LEAD_MAX).toBeLessThanOrEqual(56);
  });

  it("「サイト内検索で「…」」の字を取り出す（地図のサイトで検索に貼る字）。全国の開き方の文の分は全部取れる", () => {
    expect(searchPhrase("市のホームページのサイト内検索で「札幌市地図情報サービス」を探し、開く。")).toBe("札幌市地図情報サービス");
    expect(searchPhrase("地図を開く。")).toBeUndefined();
    expect(searchPhrase(undefined)).toBeUndefined();
    const tips = ALL_MUNICIPALITIES.flatMap((m) => m.maps.map((l) => l.tip)).filter((t): t is string => !!t && t.includes("サイト内検索で「"));
    expect(tips.length).toBeGreaterThan(40);
    for (const t of tips) expect(searchPhrase(t), t.slice(0, 40)).toBeTruthy();
  });
});
