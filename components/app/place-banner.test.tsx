import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlaceBanner } from "./result-head";

const noop = () => {};

/** 物件の画面の場所の 1 行（リーダーの決め 2：「場所を直す」はいつも同じ所にある。確かめ直し 5 の小さい直し） */
describe("場所の 1 行のボタン", () => {
  it("筆が見つかったときも「場所を直す」を右の端に残し、その左に「筆で表示する」を足す", () => {
    const html = renderToStaticMarkup(
      <PlaceBanner warn={false} short="地番 3-1 の筆が見つかりました" onFix={noop} extra={{ label: "筆で表示する", onClick: noop }}>
        くわしく
      </PlaceBanner>,
    );
    const labels = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
    expect(labels).toEqual(["筆で表示する", "場所を直す"]);
    // 字の幅が狭くなるので、閉じた帯の字は 2 行まで出す（1 行では「地番 1082-1 の筆が…」で切れた。確かめ直し 7）
    expect(html).toContain('<span class="min-w-0 line-clamp-2">地番 3-1 の筆が見つかりました</span>');
    expect(renderToStaticMarkup(<PlaceBanner warn={false} short="地番 3-1" onFix={noop}>くわしく</PlaceBanner>)).toContain('<span class="min-w-0 truncate">地番 3-1</span>');
  });
  it("押せる所は、画面の拡大率が小さい（幅の狭い）スマホでも 44px になるまで上下へ広げる（見た目の大きさは同じ）", () => {
    const html = renderToStaticMarkup(
      <PlaceBanner warn short="注意" onFix={noop}>
        くわしく
      </PlaceBanner>,
    );
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    for (const b of buttons) expect(b).toContain("after:-inset-y-[max(10px,calc(22px/var(--app-zoom,1)_-_50%))]");
  });
});
