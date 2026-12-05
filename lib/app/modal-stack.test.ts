import { describe, expect, it } from "vitest";
import { createModalStack, type ModalOps } from "./modal-stack";

/** 偽の画面：要素は名前。木は親の表で持つ。outside は本物と同じ決め方（root とお知らせの欄の祖先の兄弟） */
function world() {
  const parent: Record<string, string | null> = {
    body: null,
    app: "body",
    top: "app",
    karte: "app",
    opener: "karte",
    live: "app",
    sheetA: "body",
    "sheetA.title": "sheetA",
    "sheetA.btn": "sheetA",
    sheetB: "body",
    "sheetB.title": "sheetB",
    home: "karte",
    already: "body",
  };
  const inert = new Set<string>(["already"]);
  const hidden = new Set<string>();
  const removed = new Set<string>();
  let active: string | null = "opener";
  let locked = false;
  const kids = (p: string) => Object.keys(parent).filter((k) => parent[k] === p && !removed.has(k));
  const path = (el: string) => {
    const out: string[] = [];
    for (let e: string | null = el; e; e = parent[e]) out.push(e);
    return out;
  };
  const inside = (root: string, el: string | null) => !!el && path(el).includes(root);
  const isInert = (el: string) => path(el).some((e) => inert.has(e));
  const ops: ModalOps<string> = {
    active: () => active,
    outside(root) {
      const keep = new Set([...path(root), ...path("live")]);
      const out = new Set<string>();
      for (const k of keep) {
        const p = parent[k];
        if (p) for (const c of kids(p)) if (!keep.has(c)) out.add(c);
      }
      return [...out];
    },
    isInert: (el) => inert.has(el),
    setInert: (el, on) => (on ? inert.add(el) : inert.delete(el)),
    canFocus: (el) => !path(el).some((e) => removed.has(e)) && !isInert(el) && !hidden.has(el),
    contains: inside,
    focus: (el) => (active = el),
    title: (root) => (parent[`${root}.title`] === root ? `${root}.title` : null),
    home: () => "home",
    lockScroll: (on) => (locked = on),
  };
  return {
    s: createModalStack(ops),
    inert,
    hidden,
    removed,
    isInert,
    get active() {
      return active;
    },
    set active(v: string | null) {
      active = v;
    },
    get locked() {
      return locked;
    },
  };
}

describe("重ねて開くもののフォーカス（A11Y-01）", () => {
  it("開いたら見出しへ。外は inert（お知らせの欄とその祖先は残す）。閉じたら開く前の所へ戻し、inert を外す", () => {
    const w = world();
    const a = w.s.open("sheetA");
    expect(w.active).toBe("sheetA.title");
    expect(w.isInert("karte")).toBe(true);
    expect(w.isInert("top")).toBe(true);
    expect(w.isInert("live")).toBe(false);
    expect(w.isInert("app")).toBe(false);
    expect(w.isInert("sheetA.btn")).toBe(false);
    expect(w.locked).toBe(true);
    w.active = "sheetA.btn";
    w.s.close(a);
    expect(w.active).toBe("opener");
    expect([...w.inert]).toEqual(["already"]);
    expect(w.locked).toBe(false);
  });

  it("もともと inert だった所には触らない（閉じても inert のまま）", () => {
    const w = world();
    const a = w.s.open("sheetA");
    w.s.close(a);
    expect(w.inert.has("already")).toBe(true);
  });

  it("中の部品がフォーカスを持っていれば、見出しへ移さない（入力欄の自動フォーカス）", () => {
    const w = world();
    w.active = "sheetA.btn";
    w.s.open("sheetA");
    expect(w.active).toBe("sheetA.btn");
  });

  it("重ねて開く：上だけが使える。上を閉じると下の中の開いた所へ戻り、下を閉じると最初の所へ", () => {
    const w = world();
    const a = w.s.open("sheetA");
    w.active = "sheetA.btn";
    const b = w.s.open("sheetB");
    expect(w.active).toBe("sheetB.title");
    expect(w.isInert("sheetA")).toBe(true);
    expect(w.s.isTop(b)).toBe(true);
    expect(w.s.isTop(a)).toBe(false);
    w.s.close(b);
    expect(w.active).toBe("sheetA.btn");
    expect(w.isInert("sheetA")).toBe(false);
    expect(w.isInert("karte")).toBe(true);
    w.s.close(a);
    expect(w.active).toBe("opener");
    expect(w.s.any()).toBe(false);
  });

  it("「戻る」で一度に閉じる（下から先に閉じても）：閉じたシートの中にフォーカスを残さない", () => {
    const w = world();
    const a = w.s.open("sheetA");
    w.active = "sheetA.btn";
    const b = w.s.open("sheetB");
    // 下が先に閉じる（上はまだ開いている）：フォーカスは動かさない
    w.removed.add("sheetA");
    w.s.close(a);
    expect(w.active).toBe("sheetB.title");
    // 上が閉じる：開いた所（下のシートの中）はもう無いので、最初の所……ではなく画面の「戻す所」
    w.removed.add("sheetB");
    w.active = null;
    w.s.close(b);
    expect(w.active).toBe("home");
    expect([...w.inert]).toEqual(["already"]);
  });

  it("開く前の所が見えない・無いときは、画面の「戻す所」へ", () => {
    const w = world();
    const a = w.s.open("sheetA");
    w.hidden.add("opener");
    w.s.close(a);
    expect(w.active).toBe("home");
  });

  it("閉じる前にほかの所へフォーカスを移していたら、動かさない", () => {
    const w = world();
    const a = w.s.open("sheetA");
    w.s.close(a);
    const b = w.s.open("sheetA");
    w.active = "home";
    w.s.close(b);
    expect(w.active).toBe("home");
  });

  it("同じものを二度閉じても何もしない", () => {
    const w = world();
    const a = w.s.open("sheetA");
    w.s.close(a);
    w.active = "top";
    w.s.close(a);
    expect(w.active).toBe("top");
  });
});
