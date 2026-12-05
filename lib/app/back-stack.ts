/**
 * スマホの「戻る」（端末の戻る・iPhone の端からのスワイプ・Android の戻る）で、いちばん上に開いているもの（シート・≡・地図・
 * 大きく見る・写真・下のメニューのページ）から閉じる仕組み。開いたものごとに、同じ URL のままブラウザの履歴に 1 つ積み、
 * 戻ったら、その項目に無いものを閉じる（物件・ホームの項目は今までどおり app/page.tsx が URL で書く。重ねたものはいつもその上）。
 *
 * 項目（history.state）に入れるのは、Next.js の欄（__NA・__PRIVATE_NEXTJS_INTERNALS_TREE。無い項目へ戻ると Next.js が
 * ページを読み込み直す）と、depth（ホームから何項目進んだか）・page（下のメニューのページの名前）・layers（重ねて開いている数）・
 * under（同じ URL で下にある、この仕組みが積んだ項目の page と layers）だけ。住所・座標は入れない（URL の「#」の後ろに今までどおり）。
 *
 * 決まり（開く・閉じるのたびに、React が描き終えてから 1 回）：
 * 1. いまの項目と同じ → 何もしない
 * 2. 下の項目（under）と同じ → そこまで戻る（✕・背景・下へのスワイプ・Esc で閉じたとき、検索のタブへ戻ったとき）
 * 3. 開いた（重ねた数が増えた・ホームか物件の上にページを出した）うえ、4 秒以内に指で触った・キーを押した → 積む
 *    （Chrome は、触られずに積んだ項目を「戻る」で飛ばすので、そういうときは積まない）
 * 4. ほか → いまの項目を書き換える（シートからシート・ページからページへの切り替え、触らずに開いたもの）
 */

export type Snap = { page?: string; layers: number };

export type HistoryLike = {
  readonly state: unknown;
  pushState(data: unknown, unused: string, url?: string | null): void;
  replaceState(data: unknown, unused: string, url?: string | null): void;
  go(delta: number): void;
};

export type BackEnv = {
  history: HistoryLike;
  /** popstate を受ける */
  listen: (fn: () => void) => void;
  now: () => number;
  later: (fn: () => void, ms: number) => unknown;
  cancel: (t: unknown) => void;
};

/** 触ってから、開いたものを積んでよい長さ（Chrome の「触らずに積んだ項目は飛ばす」に当たらないように） */
export const GESTURE_MS = 4000;
/** 物件・ホームの項目を書いたあと、画面が切り替わり終えるまで（この間は積まない・戻らない） */
export const AFTER_WRITE_MS = 1000;
/** 読み込み直したとき、重ねていたものを画面が自分で開き直すのを待つ長さ（30 分以内のシートの開き直し） */
export const ADOPT_MS = 1500;
/** go() のあと popstate が来なかったときに待つのをやめる長さ（行き先が無いときは来ない） */
const POP_WAIT_MS = 700;

type State = Record<string, unknown> & { depth?: number; page?: string; layers?: number; under?: Snap[] };

const asState = (s: unknown): State => (s && typeof s === "object" ? (s as State) : {});

/** Next.js の欄だけ（新しく書く項目に、前の項目の page・layers を持ち越さない） */
export function nextFields(s: unknown): Record<string, unknown> {
  const st = asState(s);
  const out: Record<string, unknown> = {};
  if (st.__NA) out.__NA = st.__NA;
  if (st.__PRIVATE_NEXTJS_INTERNALS_TREE) out.__PRIVATE_NEXTJS_INTERNALS_TREE = st.__PRIVATE_NEXTJS_INTERNALS_TREE;
  return out;
}

export function depthOf(s: unknown): number {
  const d = asState(s).depth;
  return typeof d === "number" && d >= 0 ? d : 0;
}

export function snapOf(s: unknown): Snap {
  const st = asState(s);
  const page = typeof st.page === "string" && st.page ? st.page : undefined;
  const layers = typeof st.layers === "number" && st.layers > 0 ? Math.floor(st.layers) : 0;
  return page ? { page, layers } : { layers };
}

function underOf(s: unknown): Snap[] {
  const u = asState(s).under;
  return Array.isArray(u) ? u.map(snapOf) : [];
}

export const sameSnap = (a: Snap, b: Snap) => (a.page ?? "") === (b.page ?? "") && a.layers === b.layers;

/** 項目に書く形（page・layers は、あるときだけ） */
function stateFor(base: unknown, depth: number, snap: Snap, under: Snap[]): State {
  return {
    ...nextFields(base),
    depth,
    ...(snap.page ? { page: snap.page } : {}),
    ...(snap.layers ? { layers: snap.layers } : {}),
    ...(under.length ? { under } : {}),
  };
}

/**
 * いまの項目 cur・下の項目 under から、開いているもの want にするための操作（純粋な関数。テストで決まりを確かめる）
 */
export function planStep(cur: Snap, under: Snap[], want: Snap, gestureRecent: boolean): { kind: "none" } | { kind: "back"; n: number } | { kind: "push" } | { kind: "replace" } {
  if (sameSnap(cur, want)) return { kind: "none" };
  for (let i = under.length - 1; i >= 0; i--) if (sameSnap(under[i], want)) return { kind: "back", n: under.length - i };
  const opens = want.layers > cur.layers || (want.layers === cur.layers && !cur.page && !!want.page);
  return opens && gestureRecent ? { kind: "push" } : { kind: "replace" };
}

type Layer = { close: () => void; closing: boolean; absorbed: boolean };
/** 調べ始めたページを、どう離れたか（back：「戻る」「進む」、page：下のメニューなどで別のページへ移った） */
export type LeaveHow = "back" | "page";

export function createBackStack(env: BackEnv) {
  const layers: Layer[] = [];
  let page: string | undefined;
  let setPage: ((p: string | undefined) => void) | null = null;
  let lastGesture = -Infinity;
  let quietUntil = 0;
  let timer: unknown = null;
  /** timer が、書いたあとの待ち（quietUntil）の終わりに合わせたもの（settled はこれを待たない） */
  let timerQuiet = false;
  /** go() したあと、popstate を待っている */
  let traversing: unknown = null;
  let waiters: (() => void)[] = [];
  let listening = false;
  /**
   * ページから物件を開いている（hold）。結果の項目を書く・調べ終わる（release）まで、ページの項目を残す（時間では終えない。
   * 前は 30 秒で終えていて、調べるのが 30 秒より遅いと、ページの項目を外す「戻る」で検索まで止めていた）
   */
  let holding = false;
  /** hold を始めたときの項目の深さ（hold の間に開いたものに積んだ項目は、これより深い） */
  let holdDepth = 0;
  /**
   * 読み込み直した項目に重ねたものがあった（adopting）。物件の URL なら、その物件を調べ直して結果を出すまで（awaiting）待ち、
   * 出してから ADOPT_MS の間に画面が開き直したもの（30 分以内のシート）に、その項目を引き継ぐ。待つのは、結果を書く（write）か、
   * 調べ終わる（release。結果を書かずに終わったとき）までで、時間では終えない（前は 30 秒で終えていて、調べるのが遅いと、
   * あとで開き直したシートが物件の項目を書き換え、「戻る」で物件ごと閉じていた）
   */
  let adopting = false;
  let awaiting = false;
  /**
   * ページから調べ始めた検索（結果を書く前に「戻る」「進む」・下のメニューでそのページの項目を離れたら、cancel で止める）。
   * depth は調べ始めたときの項目の深さ（≡ のメニューの項目と、その下の履歴の項目は、どちらもページが履歴なので、ページだけでは
   * 「戻る」で離れたのが分からない）
   */
  let leave: { page: string | undefined; depth: number; cancel: (how: LeaveHow) => void } | null = null;
  /** 調べ終わる前に、そのページを離れた：検索を止める */
  const leaveNow = (how: LeaveHow) => {
    if (!leave) return;
    const cancel = leave.cancel;
    leave = null;
    holding = false;
    quietUntil = env.now();
    cancel(how);
  };

  const open = () => layers.filter((l) => !l.closing && !l.absorbed);
  const want = (): Snap => {
    const n = open().length;
    return page ? { page, layers: n } : { layers: n };
  };

  const flush = () => {
    if (traversing || (timer && !timerQuiet)) return;
    const w = waiters;
    waiters = [];
    for (const f of w) f();
  };

  const schedule = (ms = 0, quiet = false) => {
    if (timer) env.cancel(timer);
    timerQuiet = quiet;
    timer = env.later(() => {
      timer = null;
      timerQuiet = false;
      reconcile();
    }, ms);
  };

  const traverse = (n: number) => {
    traversing = env.later(() => {
      traversing = null;
      flush();
    }, POP_WAIT_MS);
    env.history.go(n);
  };

  function reconcile() {
    if (traversing) return; // popstate のあとにもう一度
    const left = quietUntil - env.now();
    if (left > 0) {
      schedule(left, true);
      return flush();
    }
    // ページから開いた物件・読み込み直した物件の結果を待っている（write・release で、もう一度ここへ来る）
    if (holding || awaiting) {
      if (holding && !awaiting) syncHeld();
      return flush();
    }
    const st = env.history.state;
    const cur = snapOf(st);
    const under = underOf(st);
    const w = want();
    const step = planStep(cur, under, w, env.now() - lastGesture < GESTURE_MS);
    if (step.kind === "back") traverse(-step.n);
    else if (step.kind === "push") env.history.pushState(stateFor(st, depthOf(st) + 1, w, [...under, cur]), "");
    else if (step.kind === "replace") env.history.replaceState(stateFor(st, depthOf(st), w, under), "");
    flush();
  }

  /**
   * hold の間（画面は先にホーム）に開いたもの（≡ など）は、ページの項目の上に積む（項目の page はそのページのまま）。「戻る」で
   * それだけを閉じ、検索は止めない（前は積まずにいて、その「戻る」がページの項目を離れたことになり、検索まで止めていた。
   * 確かめ直し 5・6 の確かめ直しの LOW-2）。✕ などで閉じたら、積んだ項目だけ戻る（次の「戻る」が空振りしないように）。
   * ほかの書き換えは、待ち終わってから項目に合わせる（今までどおり）
   */
  function syncHeld() {
    const st = env.history.state;
    const cur = snapOf(st);
    const n = open().length;
    if (n > cur.layers && env.now() - lastGesture < GESTURE_MS)
      env.history.pushState(stateFor(st, depthOf(st) + 1, cur.page ? { page: cur.page, layers: n } : { layers: n }, [...underOf(st), cur]), "");
    else if (n < cur.layers && depthOf(st) > holdDepth) traverse(-Math.min(cur.layers - n, depthOf(st) - holdDepth));
  }

  function onPop() {
    if (traversing) env.cancel(traversing);
    traversing = null;
    const st = env.history.state;
    const snap = snapOf(st);
    // ページから開いた物件を調べている間に、そのページの項目を離れた：検索を止める（戻った先の上に、あとから物件を積まない）。
    // 画面を先にホームにして待っている（hold）ときは、ページが同じでも、調べ始めた項目より下へ戻ったら離れた（≡ の「続きから」を
    // 押して閉じている間の「戻る」で、≡ の項目から下の履歴の項目へ戻ったとき。前は止めずに、あとから物件を出していた）。
    // hold の間は、この仕組みは重ねたものを閉じる「戻る」をしない（待つ）ので、下へ戻ったのは利用者の「戻る」。
    // ただし hold の画面で ≡ などを開いていたら、その「戻る」は開いたものを閉じるだけ（≡ の「続きから」の ≡ の項目が残っていて、
    // 開き直した ≡ には項目を積まなかったとき。前は検索まで止めていた。確かめ直し 5・6 の確かめ直しの LOW-2）
    const closes = holding && open().length > 0;
    if (leave && ((snap.page ?? "") !== (leave.page ?? "") || (holding && !closes && depthOf(st) < leave.depth))) leaveNow("back");
    else if (leave && closes) leave.depth = Math.min(leave.depth, depthOf(st));
    // 戻った・進んだ先の項目のページを出す（無ければ検索の画面：ホームか開いている物件）。hold のまま（離れていない）なら、
    // 画面は調べている間のホームのまま（項目のページはその下にあるページ。結果はその上に積む）
    if (!holding && (snap.page ?? "") !== (page ?? "")) {
      page = snap.page;
      setPage?.(snap.page);
    }
    // 書いた物件の項目に置き換わったもの（降りている途中の地球の演出など）は、その項目から離れたので閉じる
    for (const l of layers)
      if (l.absorbed && !l.closing) {
        l.closing = true;
        l.close();
      }
    // その項目に無いものを、上から閉じる
    const o = open();
    for (let i = o.length - 1; i >= snap.layers; i--) {
      o[i].closing = true;
      o[i].close();
    }
    // 項目のほうが多い（閉じたものの項目へ進んだ）ときは、合う項目へ戻る
    schedule();
  }

  function listen() {
    if (listening) return;
    listening = true;
    env.listen(onPop);
  }

  return {
    /** 指で触った・キーを押した（このあと 4 秒は、開いたものを積んでよい） */
    gesture() {
      lastGesture = env.now();
    },
    /**
     * いまの項目を、開いているものに合わせ直す（PC の画面を出したとき。PC は開いていたものを読み込み直しで開き直さないので、
     * 重ねたものを開いたまま読み込み直した項目は、ここで外す。前は「戻る」を 2 回押さないと前の物件へ戻れなかった。PC-12）
     */
    sync() {
      listen();
      schedule();
    },
    /** 重ねて開いた。返す関数で閉じたことを伝える */
    addLayer(close: () => void): { remove: () => void } {
      listen();
      const l: Layer = { close, closing: false, absorbed: false };
      layers.push(l);
      schedule();
      return {
        remove: () => {
          const i = layers.indexOf(l);
          if (i < 0) return;
          layers.splice(i, 1);
          if (!l.closing && !l.absorbed) schedule();
        }
      };
    },
    /** 下のメニューのページを出す仕組みをつなぐ（起動時：読み込み直した項目のページを返す。画面のいまのページを伝える） */
    bindPage(set: ((p: string | undefined) => void) | null): Snap {
      listen();
      setPage = set;
      const snap = snapOf(env.history.state);
      page = set ? snap.page : undefined;
      adopting = !!set && snap.layers > 0;
      awaiting = false;
      if (set && (snap.layers > 0 || snap.page)) {
        // 読み込み直した：画面が自分で開き直すものを待ってから、開いていないものの項目を外す
        quietUntil = Math.max(quietUntil, env.now() + ADOPT_MS);
        schedule(ADOPT_MS, true);
      }
      return snap;
    },
    pageChanged(p: string | undefined) {
      if ((p ?? "") === (page ?? "")) return;
      page = p;
      // ページ（履歴・書類・出力）の行から調べている間に、下のメニューなどで別のページへ移った：その検索を止める（「戻る」で
      // 離れたときと同じ。前は、移った先のページから、あとで物件の画面へ引き戻していた）。
      // hold（画面は先にホーム）は、そのホームからページへ移ったら止める（調べ始めたページへ戻ったときも。ホームへ移るのは hold の
      // 始まりなので止めない。前は hold の間は止めず、移った先のページから物件の画面へ引き戻していた。確かめ直し 5・6 の確かめ直しの LOW-1）
      if (leave && (holding ? (p ?? "") !== "" : (p ?? "") !== (leave.page ?? ""))) leaveNow("page");
      schedule();
    },
    /**
     * ページ（お気に入り・書類・出力など）から物件を開く：画面は先にホーム（調べています）にしても、結果の項目はページの項目の上に
     * 積む（「戻る」でそのページへ）。調べ終わったら release
     */
    hold() {
      holding = true;
      holdDepth = depthOf(env.history.state);
    },
    release() {
      leave = null;
      if (!holding && !awaiting) return;
      holding = false;
      // 読み込み直したあとの検索が、結果を出さずに終わった（調べられなかった）：開き直すものは無いので、重ねていた項目を外す
      awaiting = adopting = false;
      quietUntil = env.now();
      schedule();
    },
    /**
     * ページ（履歴・お気に入り・書類・出力・≡ の続きから）から物件を調べ始めた：結果を書く前に「戻る」「進む」でそのページの項目から
     * 離れたら、cancel で検索を止める（前は、遅い検索があとから終わって、戻った先の物件の上にその物件を積んで出していた）。
     * 調べ終わる（write・release）までのあいだだけ。下のメニューなどで別のページへ移ったときも止める（pageChanged。how は "page"）
     */
    cancelOnLeave(cancel: (how: LeaveHow) => void) {
      const st = env.history.state;
      leave = { page: snapOf(st).page, depth: depthOf(st), cancel };
    },
    /**
     * 読み込み直した物件を調べ始めた（app/page.tsx）。重ねていたものの項目は、結果を出して画面が開き直すまで残す
     * （前は起動から 1.5 秒で外していて、調べるのが遅いと、開き直したシートが物件の項目を書き換え、「戻る」で物件ごと閉じていた）
     */
    expectResult() {
      if (!adopting) return;
      awaiting = true;
    },
    /** いまの項目（読み込み直した・戻った先の page） */
    current(): Snap {
      return snapOf(env.history.state);
    },
    /** go() の待ち・開け閉めの書き込みが終わるまで待つ */
    settled(): Promise<void> {
      return new Promise((res) => {
        waiters.push(res);
        flush();
      });
    },
    /**
     * 物件・ホームの項目を書く（app/page.tsx）。重ねて開いていたもの（地球の演出・地図で選ぶ画面）は、この検索の画面に置き換わる
     * ので数えない。積むとき、いまの項目が重ねたものの項目なら、その項目を結果の項目に書き換える（古い項目を残さない）
     */
    async write(step: "push" | "replace" | "none", url: string) {
      await this.settled();
      const adopt = adopting && step === "none";
      /** 待っていた（待っている間に閉じた・開いたものは、書いたあとの待ちが終わってから項目に合わせる） */
      const waited = holding || awaiting;
      adopting = awaiting = false;
      leave = null;
      if (step === "none") {
        // 読み込み直した物件の結果（同じ URL）：ここから ADOPT_MS の間に画面が開き直したものに、重ねていた項目を引き継ぐ
        if (adopt) {
          quietUntil = env.now() + ADOPT_MS;
          schedule(ADOPT_MS, true);
        }
        return;
      }
      for (const l of layers) l.absorbed = true;
      holding = false;
      quietUntil = env.now() + AFTER_WRITE_MS;
      if (waited) schedule(AFTER_WRITE_MS, true);
      const st = env.history.state;
      const d = depthOf(st);
      if (step === "push" && snapOf(st).layers === 0) env.history.pushState(stateFor(st, d + 1, { layers: 0 }, []), "", url);
      else env.history.replaceState(stateFor(st, d, { layers: 0 }, []), "", url);
    },
    /** 戻る（数は待ちが終わってから決める。ロゴでホームへ：-depth） */
    async go(delta: number | (() => number)) {
      await this.settled();
      const n = typeof delta === "function" ? delta() : delta;
      if (n) traverse(n);
      await this.settled();
    },
    depth(): number {
      return depthOf(env.history.state);
    },
  };
}

export type BackStack = ReturnType<typeof createBackStack>;

let shared: BackStack | null = null;

/** この画面の仕組み（ブラウザの中だけ） */
export function backStack(): BackStack {
  if (!shared) {
    // window は使うときに読む（サーバーで画面を作るときに呼ばれても、触らない）
    shared = createBackStack({
      history: {
        get state() {
          return window.history.state;
        },
        pushState: (d, u, url) => window.history.pushState(d, u, url),
        replaceState: (d, u, url) => window.history.replaceState(d, u, url),
        go: (n) => window.history.go(n),
      },
      listen: (fn) => window.addEventListener("popstate", fn),
      now: () => performance.now(),
      later: (fn, ms) => window.setTimeout(fn, ms),
      cancel: (t) => window.clearTimeout(t as number),
    });
  }
  return shared;
}
