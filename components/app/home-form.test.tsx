import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeScreen } from "./home";

const noop = () => {};

/**
 * 最初の HTML（画面が動き出す前）でも検索欄が押せて、「検索」を押したらその字で調べる（MF-04）。前は欄が disabled で、
 * 遅い回線では動き出すまで 6〜15 秒押せなかった
 */
describe("ホームの検索欄（動き出す前）", () => {
  it("欄は disabled でなく、名前 q が付き、フォームは動き出してから字を渡す action を持つ", () => {
    const html = renderToStaticMarkup(
      <HomeScreen
        input=""
        setInput={noop}
        onSubmit={noop}
        onSubmitText={noop}
        loading={false}
        message={null}
        onDismiss={noop}
        history={[]}
        onPickRecent={noop}
        onHistory={noop}
        onTry={noop}
        onMenu={noop}
        unread={false}
        inputRef={createRef<HTMLInputElement>()}
      />,
    );
    const input = html.match(/<input[^>]*type="search"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('name="q"');
    expect(input).not.toContain("disabled");
    expect(input).not.toContain("aria-busy");
    // React は関数の action を、動き出す前に送られたフォームを覚えておく形で書く（動き出してから action を呼ぶ）
    expect(html).toMatch(/<form[^>]*role="search"[^>]*action="javascript:/);
  });
  it("動き出す前に「検索」を押したとき用の「調べています」を最初の HTML に入れておき（ふだんは CSS で出さない）、現在地のボタンは隠せる。調べている間は入れない", () => {
    const props = {
      input: "",
      setInput: noop,
      onSubmit: noop,
      onSubmitText: noop,
      message: null,
      onDismiss: noop,
      history: [],
      onPickRecent: noop,
      onHistory: noop,
      onTry: noop,
      onMenu: noop,
      unread: false,
      inputRef: createRef<HTMLInputElement>(),
      onHere: noop,
    };
    const idle = renderToStaticMarkup(<HomeScreen {...props} loading={false} />);
    expect(idle).toMatch(/<span class="early-busy [^"]*"[^>]*>.*調べています<\/span>/);
    expect(idle).toMatch(/<button[^>]*class="early-idle [^"]*"[^>]*aria-label="現在地で調べる"|<button[^>]*aria-label="現在地で調べる"[^>]*class="early-idle /);
    const busy = renderToStaticMarkup(<HomeScreen {...props} loading />);
    expect(busy).not.toContain("early-busy");
    expect(busy.match(/調べています/g)).toHaveLength(1);
  });
});
