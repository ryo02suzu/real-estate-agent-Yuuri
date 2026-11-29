import { describe, expect, it } from "vitest";
import { buildHash, hashParams, historyStep, pageUrl, readUrlState } from "./url";

describe("readUrlState（URL から物件を読む）", () => {
  it("ハッシュの q / ll を読む", () => {
    expect(readUrlState({ search: "", hash: "#q=%E6%B8%8B%E8%B0%B7%E5%8C%BA" })).toEqual({ q: "渋谷区", fromQuery: false });
    expect(readUrlState({ search: "", hash: "#ll=35.65858,139.74543&t=2026-06-21T18:30" })).toEqual({ ll: [35.65858, 139.74543], fromQuery: false });
  });
  it("古いクエリの形も読み、古い形だったと分かる", () => {
    expect(readUrlState({ search: "?q=%E6%9D%BE%E6%88%B8%E5%B8%82", hash: "" })).toEqual({ q: "松戸市", fromQuery: true });
    expect(readUrlState({ search: "?ll=35.1,139.2", hash: "#t=2026-01-01" })).toEqual({ ll: [35.1, 139.2], fromQuery: true });
  });
  it("ハッシュを優先する", () => {
    expect(readUrlState({ search: "?q=a", hash: "#q=b" })).toEqual({ q: "b", fromQuery: false });
  });
  it("何も無ければ空", () => {
    expect(readUrlState({ search: "", hash: "#t=2026-06-21" })).toEqual({ fromQuery: false });
  });
});

describe("buildHash（物件のハッシュを作る）", () => {
  it("住所・地点・無しの3通り", () => {
    expect(buildHash({ q: "渋谷区神南1-19-11" })).toBe("#q=%E6%B8%8B%E8%B0%B7%E5%8C%BA%E7%A5%9E%E5%8D%971-19-11");
    expect(buildHash({ ll: [35.658584, 139.745431] })).toBe("#ll=35.65858,139.74543");
    expect(buildHash({})).toBe("");
  });
  it("プレビューの日時（t）など、ほかの項目は残す", () => {
    expect(buildHash({ q: "a" }, "#q=old&t=2026-06-21T18:30")).toBe("#q=a&t=2026-06-21T18%3A30");
    expect(buildHash({}, "#ll=1,2&t=2026-06-21")).toBe("#t=2026-06-21");
    expect(hashParams(buildHash({ ll: [1, 2] }, "#t=x")).get("t")).toBe("x");
  });
});

describe("historyStep（結果を出したあと、端末の履歴を積む・書き換える・そのまま）", () => {
  // テストの住所は公の施設（渋谷区神南1-19-11・川越市役所）
  const at = (hash: string) => pageUrl({ pathname: "/" }, hash);
  const HOME = at("");
  const SHIBUYA = at(buildHash({ q: "渋谷区神南1-19-11" }));
  const KAWAGOE = at(buildHash({ q: "川越市元町1-3-1" }));
  const LOT = at(buildHash({ q: "地番 川越市元町1丁目3-1" }));
  const POINT = at(buildHash({ ll: [35.92483, 139.48596] }));
  // いまの画面がホームか（app/page.tsx と同じく、URL に物件が無い）。URL はパス「/」のあとがハッシュ
  const home = (url: string) => {
    const s = readUrlState({ search: "", hash: url.slice(1) });
    return !s.q && !s.ll;
  };
  const step = (push: boolean, here: string, url: string, literal = false) => historyStep({ push, literal, url, here, home: home(here) });

  it("ホームから積まずに出す（PC の検索欄の例・候補、スマホのホームの例）も積む。ホームを物件の URL に書き換えない", () => {
    // 前は、ホームの画面が「#q=渋谷区神南1-19-11」に書き換わり、そのあと調べてロゴ・「ホームに戻る」を押すと、ホームでなくその物件が開いた
    expect(step(false, HOME, SHIBUYA)).toBe("push");
    expect(step(false, at("#t=2026-06-21T18%3A30"), SHIBUYA)).toBe("push"); // 日時のプレビューだけのハッシュもホーム
  });

  it("入れて調べた・履歴やお気に入りから開いた・地図で選んだ地点は積む", () => {
    expect(step(true, HOME, SHIBUYA)).toBe("push");
    expect(step(true, SHIBUYA, KAWAGOE)).toBe("push");
    expect(step(true, KAWAGOE, POINT)).toBe("push");
  });

  it("直した場所の「取り消す」で地点として出し直すときも積む（入れた住所の画面が、その下に残る）", () => {
    // 川越市元町1-3-1 → 約 60m 先を選ぶ（URL は入れた住所のまま）→「取り消す」：前は住所の画面を地点の URL に書き換えていて、
    // 端末の「戻る」で川越市元町1-3-1 の結果を飛ばしてホームへ戻っていた。app/page.tsx の forgetPicked は push で出し直す
    expect(step(true, KAWAGOE, POINT)).toBe("push");
    expect(step(false, KAWAGOE, POINT)).toBe("replace"); // 積まないと、住所の画面が消える
  });

  it("結果の画面の「◯◯で探す」・候補は、いまの画面の URL を書き換える（積まない。「戻る」は前の画面へ）", () => {
    expect(step(false, KAWAGOE, LOT)).toBe("replace");
    expect(step(false, SHIBUYA, KAWAGOE)).toBe("replace"); // PC の検索欄の候補を、結果を出したまま選んだ
  });

  it("いまの画面と同じ URL なら変えない（場所を直したあと・同じ住所を調べ直した・URL や「戻る」で開いた）", () => {
    expect(step(true, KAWAGOE, KAWAGOE)).toBe("none");
    expect(step(false, KAWAGOE, KAWAGOE)).toBe("none");
    expect(step(false, HOME, HOME)).toBe("none");
  });

  it("入れたとおりに探したとき（書き間違いを直さない）は、URL を変えない", () => {
    expect(step(false, KAWAGOE, at(buildHash({ q: "川越市元町1-3-2" })), true)).toBe("none");
  });
});
