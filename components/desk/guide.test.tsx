import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuideOverlay } from "./overlays";

const noop = () => {};

describe("PC の使い方（COPY-16）", () => {
  it("4つの手順：地番の入れ方・地図に重ねる・確かめて記録する・いまの書類の名前", () => {
    const html = renderToStaticMarkup(<GuideOverlay mac={false} onClose={noop} />);
    expect(html).toContain("4つの手順");
    expect(html).not.toContain("3つの手順");
    expect(html.match(/class="desk-step"/g)).toHaveLength(4);
    for (const t of ["住所か地番を入れる", "カルテを読む・地図に重ねる", "確かめて記録する", "書類にする"]) expect(html).toContain(t);
    expect(html).toContain("「地番 渋谷区神南1丁目34-1」");
    expect(html).toContain("「場所を直す（地図で）」");
    expect(html).toContain("「調査の進み具合」");
    // 書類の名前は「書類を作る」の一覧と同じ（components/desk/docs.tsx の KINDS）
    for (const d of ["物件概要書・重説の下書き", "結果の文面", "役所への照会文", "謄本・公図用の地番", "案内図", "調査メモ", "要注意点と次にやること"]) expect(html).toContain(d);
    // 前の名前・場所は使わない
    expect(html).not.toContain("真ん中の上で切り替え");
    expect(html).not.toContain("謄本用の地番");
    expect(html).not.toContain("クリック");
  });
});
