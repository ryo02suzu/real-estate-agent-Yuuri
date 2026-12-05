import { isValidElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Suggestion } from "@/lib/roadmap/suggest";
import { SuggestRow } from "./address-suggest";

type ButtonProps = { onPointerDown?: unknown; onMouseDown?: (e: { preventDefault: () => void }) => void; onClick?: () => void };

/** 候補の 1 行のボタン（行は hooks を使わないので、関数として呼んで中身を見る） */
function buttonOf(onPick: (s: Suggestion, i: number) => void): ButtonProps {
  const s: Suggestion = { title: "神奈川県横浜市中区本町", level: "town", label: "町まで一致（町の中心）" };
  const li = SuggestRow({ s, i: 2, dark: true, onPick }) as ReactElement<{ children: ReactElement<ButtonProps> }>;
  const button = li.props.children;
  expect(isValidElement(button)).toBe(true);
  return button.props;
}

/**
 * 住所の候補は、指を離したとき（click）に選ぶ（確かめ直し 5 の 4）。前は押した瞬間（pointerdown）に選んでいて、
 * 候補の上から下へなぞってキーボードを閉じようとしただけで、その字で調べ始めていた
 */
describe("住所の候補を選ぶ", () => {
  it("押した瞬間には選ばず、欄から focus が外れないようにだけする", () => {
    const onPick = vi.fn();
    const b = buttonOf(onPick);
    expect(b.onPointerDown).toBeUndefined();
    const preventDefault = vi.fn();
    b.onMouseDown?.({ preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("指を離した（click）・キーボードで押したときに、その候補と何行目かで選ぶ", () => {
    const onPick = vi.fn();
    buttonOf(onPick).onClick?.();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0].title).toBe("神奈川県横浜市中区本町");
    expect(onPick.mock.calls[0][1]).toBe(2);
  });
});
