/**
 * 重ねて開くもの（シート・全画面の地図や写真など）のフォーカスの決まり（PC・スマホ共通。A11Y-01）。
 * 前は、開いても フォーカスが開いたボタンに残り、Tab で後ろの画面をたどれ、閉じると body に落ちていた。
 * - 開いたら：開く前のフォーカスの所（opener）を覚え、いちばん上のものの外を inert にする（Tab・読み上げ・クリックが後ろへ行かない）。
 *   ただし画面読み上げへのお知らせ（aria-live・role=status・role=alert）は外さない（開いている間も「読み直しました」などを言う）。
 *   もともと inert だった所には触らない
 * - 重ねて開いたら：いちばん上のものだけが使える（下のシートも inert）。閉じたら、次に上のものが使える
 * - 閉じたら：いちばん上だったときだけ、opener へ戻す（まだ画面にあって、使えて、見えているとき）。戻せなければ、次に上のものの
 *   見出し、それも無ければ画面の「戻す所」（data-focus-home。PC はカルテの見出し）。「戻る」で一度にいくつも閉じたときも、
 *   閉じたシートの中にフォーカスが残らない
 * - 開いている間は、後ろの画面をスクロールさせない
 * DOM の操作は ops で渡す（ここは決まりだけ。試験は偽の要素で動かす。components/modal-focus.ts が本物の DOM をつなぐ）
 */

export type ModalOps<E> = {
  /** いまフォーカスのある要素（body・無しのときは null） */
  active(): E | null;
  /** いちばん上のもの（root）を使えるようにしたまま、inert にする要素（root とお知らせの欄の祖先の兄弟） */
  outside(root: E): E[];
  isInert(el: E): boolean;
  setInert(el: E, on: boolean): void;
  /** フォーカスを戻せるか（画面にあり、inert でなく、見えている） */
  canFocus(el: E): boolean;
  /** el の中にフォーカスがあるか */
  contains(root: E, el: E | null): boolean;
  focus(el: E): void;
  /** そのものの見出し（tabIndex=-1） */
  title(root: E): E | null;
  /** 画面の「戻す所」（見えている最初の data-focus-home） */
  home(): E | null;
  /** 後ろの画面のスクロールを止める・戻す */
  lockScroll(on: boolean): void;
};

export type ModalLayer<E> = { readonly root: E; readonly opener: E | null };

export type ModalStack<E> = {
  /** 開いた（見出しへフォーカスを移す。中の部品がすでにフォーカスを持っていれば、そのまま） */
  open(root: E): ModalLayer<E>;
  /** 閉じた（いちばん上だったときだけフォーカスを戻す） */
  close(layer: ModalLayer<E>): void;
  /** いちばん上か（Esc はいちばん上だけが閉じる） */
  isTop(layer: ModalLayer<E>): boolean;
  /** 開いているものがあるか */
  any(): boolean;
  /** 開いている間に画面の部品が増えた：inert を付け直す */
  refresh(): void;
};

export function createModalStack<E>(ops: ModalOps<E>): ModalStack<E> {
  const stack: ModalLayer<E>[] = [];
  // ここで inert にした要素（もともと inert だった要素は入れない・戻さない）
  const applied = new Set<E>();

  const apply = () => {
    const top = stack[stack.length - 1];
    const target = new Set(top ? ops.outside(top.root) : []);
    for (const el of [...applied]) {
      if (target.has(el)) continue;
      ops.setInert(el, false);
      applied.delete(el);
    }
    for (const el of target) {
      if (applied.has(el) || ops.isInert(el)) continue;
      ops.setInert(el, true);
      applied.add(el);
    }
  };

  return {
    open(root) {
      const layer: ModalLayer<E> = { root, opener: ops.active() };
      if (!stack.length) ops.lockScroll(true);
      stack.push(layer);
      apply();
      if (!ops.contains(root, ops.active())) {
        const t = ops.title(root);
        if (t) ops.focus(t);
      }
      return layer;
    },
    close(layer) {
      const i = stack.indexOf(layer);
      if (i < 0) return;
      const wasTop = i === stack.length - 1;
      stack.splice(i, 1);
      apply();
      if (!stack.length) ops.lockScroll(false);
      if (!wasTop) return;
      const next = stack[stack.length - 1];
      // 閉じたものの中にフォーカスが無ければ（ほかの所へ移したあと）、動かさない
      const now = ops.active();
      if (now && !ops.contains(layer.root, now) && ops.canFocus(now)) return;
      const candidates = [layer.opener, next ? ops.title(next.root) : null, ops.home()];
      // canFocus は inert を見るので、下に開いているものがあれば、その外（後ろの画面）には戻さない
      for (const c of candidates) {
        if (c && ops.canFocus(c)) {
          ops.focus(c);
          return;
        }
      }
    },
    isTop: (layer) => stack[stack.length - 1] === layer,
    any: () => stack.length > 0,
    refresh: apply,
  };
}
