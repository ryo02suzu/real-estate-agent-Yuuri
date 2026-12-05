import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADOPT_MS, AFTER_WRITE_MS, GESTURE_MS, createBackStack, planStep, snapOf } from "./back-stack";

/** ブラウザの履歴のまね（go は少しあとに popstate を送る。行き先が無ければ送らない） */
function fakeHistory(first = "/") {
  const NEXT = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["tree"] };
  const entries: { state: unknown; url: string }[] = [{ state: { ...NEXT }, url: first }];
  let index = 0;
  let pop: () => void = () => {};
  const history = {
    get state() {
      return entries[index].state;
    },
    pushState(data: unknown, _u: string, url?: string | null) {
      entries.splice(index + 1);
      entries.push({ state: structuredClone(data), url: url ?? entries[index].url });
      index++;
    },
    replaceState(data: unknown, _u: string, url?: string | null) {
      entries[index] = { state: structuredClone(data), url: url ?? entries[index].url };
    },
    go(n: number) {
      const to = index + n;
      if (to < 0 || to >= entries.length) return;
      setTimeout(() => {
        index = to;
        pop();
      }, 5);
    },
  };
  return {
    history,
    entries,
    get index() {
      return index;
    },
    /** 端末の「戻る」 */
    back: () => history.go(-1),
    forward: () => history.go(1),
    listen: (fn: () => void) => {
      pop = fn;
    },
    /** 読み込み直したことにする（いまの項目は残る） */
    snaps: () => entries.map((e) => snapOf(e.state)),
    url: () => entries[index].url,
  };
}

function setup(first = "/") {
  const h = fakeHistory(first);
  const back = createBackStack({ history: h.history, listen: h.listen, now: () => Date.now(), later: (f, ms) => setTimeout(f, ms), cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) });
  /** 開いているもの（画面の state のまね）。閉じると remove を呼ぶ */
  const open: { name: string; remove: () => void }[] = [];
  const layer = (name: string) => {
    const me: { name: string; remove: () => void } = { name, remove: () => {} };
    const l = back.addLayer(() => {
      const i = open.indexOf(me);
      if (i >= 0) open.splice(i, 1);
      l.remove();
    });
    me.remove = l.remove;
    open.push(me);
    return {
      close: () => {
        const i = open.indexOf(me);
        if (i >= 0) open.splice(i, 1);
        l.remove();
      },
    };
  };
  let page: string | undefined;
  back.bindPage((p) => {
    page = p;
  });
  const setPage = (p: string | undefined) => {
    page = p;
    back.pageChanged(p);
  };
  return { h, back, open, layer, setPage, page: () => page };
}

const tick = (ms = 50) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("planStep（開いているものに合わせる決まり）", () => {
  it("同じなら何もしない・下の項目と同じなら戻る・開いて触った直後なら積む・ほかは書き換える", () => {
    expect(planStep({ layers: 1 }, [{ layers: 0 }], { layers: 1 }, true)).toEqual({ kind: "none" });
    expect(planStep({ layers: 1 }, [{ layers: 0 }], { layers: 0 }, true)).toEqual({ kind: "back", n: 1 });
    expect(planStep({ layers: 2 }, [{ layers: 0 }, { layers: 1 }], { layers: 0 }, true)).toEqual({ kind: "back", n: 2 });
    expect(planStep({ layers: 0 }, [], { layers: 1 }, true)).toEqual({ kind: "push" });
    expect(planStep({ layers: 0 }, [], { layers: 1 }, false)).toEqual({ kind: "replace" });
    // ページからページ・≡ からページは書き換え
    expect(planStep({ page: "history", layers: 0 }, [{ layers: 0 }], { page: "favorites", layers: 0 }, true)).toEqual({ kind: "replace" });
    expect(planStep({ layers: 1 }, [{ layers: 0 }], { page: "docs", layers: 0 }, true)).toEqual({ kind: "replace" });
    // ホームの上にページ
    expect(planStep({ layers: 0 }, [], { page: "history", layers: 0 }, true)).toEqual({ kind: "push" });
  });
});

describe("createBackStack", () => {
  it("シートを開くと積み、戻るで閉じて物件の項目へ（URL は変わらない）", async () => {
    const { h, back, open, layer } = setup("/#q=a");
    back.gesture();
    layer("detail");
    await tick();
    expect(h.entries.length).toBe(2);
    expect(h.url()).toBe("/#q=a");
    expect(snapOf(h.history.state)).toEqual({ layers: 1 });
    // Next.js の欄を残す
    expect(h.history.state).toMatchObject({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["tree"], depth: 1 });
    h.back();
    await tick();
    expect(open.length).toBe(0);
    expect(h.index).toBe(0);
  });

  it("✕で閉じると、積んだ分だけ戻る（前へ進むと何も開かないので、また戻る）", async () => {
    const { h, back, layer } = setup();
    back.gesture();
    const s = layer("sheet");
    await tick();
    s.close();
    await tick();
    expect(h.index).toBe(0);
    h.forward();
    await tick(800);
    expect(h.index).toBe(0);
  });

  it("2 つ重ねると、戻るで上から 1 つずつ閉じる", async () => {
    const { h, back, open, layer } = setup();
    back.gesture();
    layer("menu");
    await tick();
    back.gesture();
    layer("sheet");
    await tick();
    expect(h.entries.length).toBe(3);
    h.back();
    await tick();
    expect(open.map((o) => o.name)).toEqual(["menu"]);
    h.back();
    await tick();
    expect(open.length).toBe(0);
    expect(h.index).toBe(0);
  });

  it("シートからシートへの切り替え（同じ回に閉じて開く）は書き換え", async () => {
    const { h, back, layer } = setup();
    back.gesture();
    const a = layer("detail");
    await tick();
    a.close();
    layer("record");
    await tick();
    expect(h.entries.length).toBe(2);
    expect(snapOf(h.history.state)).toEqual({ layers: 1 });
  });

  it("触らずに開いたもの（読み込み直したあとの開き直しなど）は積まない", async () => {
    const { h, layer } = setup();
    await tick(GESTURE_MS + 10);
    layer("detail");
    await tick();
    expect(h.entries.length).toBe(1);
    expect(snapOf(h.history.state)).toEqual({ layers: 1 });
  });

  it("ページ：ホームから開くと積み、ページからページは書き換え、検索のタブで戻る。戻る・進むでページを出し直す", async () => {
    const { h, back, setPage, page } = setup();
    back.gesture();
    setPage("history");
    await tick();
    expect(h.entries.length).toBe(2);
    setPage("favorites");
    await tick();
    expect(h.entries.length).toBe(2);
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 0 });
    setPage(undefined);
    await tick();
    expect(h.index).toBe(0);
    h.forward();
    await tick();
    expect(page()).toBe("favorites");
    h.back();
    await tick();
    expect(page()).toBeUndefined();
  });

  it("読み込み直したら、項目のページを返す。重ねていた数は、開き直されなければ外す", async () => {
    const { h, back, setPage, layer } = setup();
    back.gesture();
    setPage("docs");
    await tick();
    back.gesture();
    layer("sheet");
    await tick();
    expect(h.entries.length).toBe(3);
    // 読み込み直し：画面の仕組みを作り直す
    const again = createBackStack({ history: h.history, listen: h.listen, now: () => Date.now(), later: (f, ms) => setTimeout(f, ms), cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) });
    let p: string | undefined;
    expect(again.bindPage((x) => (p = x))).toEqual({ page: "docs", layers: 1 });
    await tick(ADOPT_MS + 50);
    expect(h.index).toBe(1);
    expect(snapOf(h.history.state)).toEqual({ page: "docs", layers: 0 });
    void p;
  });

  it("PC：重ねたものを開いたまま読み込み直したら、sync でその項目を外す（PC は開き直さない。「戻る」1 回で前の物件へ。PC-12）", async () => {
    const { h, back, layer } = setup("/");
    await back.write("push", "/#q=a");
    await tick(AFTER_WRITE_MS + 50);
    await back.write("push", "/#q=b");
    await tick(AFTER_WRITE_MS + 50);
    back.gesture();
    layer("history");
    await tick();
    expect(h.entries.length).toBe(4);
    expect(snapOf(h.history.state)).toEqual({ layers: 1 });
    // 読み込み直し：PC の画面は bindPage を呼ばず、sync だけ
    const again = createBackStack({ history: h.history, listen: h.listen, now: () => Date.now(), later: (f, ms) => setTimeout(f, ms), cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) });
    again.sync();
    await tick(100);
    expect(h.index).toBe(2);
    expect(h.url()).toBe("/#q=b");
    expect(snapOf(h.history.state)).toEqual({ layers: 0 });
    // 何も開いていなければ、何もしない
    again.sync();
    await tick(100);
    expect(h.index).toBe(2);
  });

  it("物件の画面でシートを開いたまま読み込み直し、調べ直すのが遅くても、開き直したシートがその項目を引き継ぐ（「戻る」で物件へ）", async () => {
    const { h, back, layer } = setup("/");
    await back.write("push", "/#q=a");
    await tick(AFTER_WRITE_MS + 50);
    back.gesture();
    layer("report");
    await tick();
    expect(h.entries.length).toBe(3);
    // 読み込み直し：物件を調べ直す（3 秒かかる）
    const again = createBackStack({ history: h.history, listen: h.listen, now: () => Date.now(), later: (f, ms) => setTimeout(f, ms), cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) });
    again.bindPage(() => {});
    again.expectResult();
    await tick(3000);
    // 調べている間は、シートの項目を外さない（前は 1.5 秒で外し、あとで開いたシートが物件の項目を書き換えていた）
    expect(h.index).toBe(2);
    // 30 秒より遅くても外さない（時間では待つのをやめない。前は 30 秒で外し、40 秒で開き直したシートの「戻る」がホームへ出ていた）
    await tick(40000);
    expect(h.index).toBe(2);
    await again.write("none", "/#q=a");
    await tick(300);
    // 結果を出してから開き直したシート
    const sheet = again.addLayer(() => sheet.remove());
    await tick(ADOPT_MS + 100);
    expect(h.index).toBe(2);
    expect(snapOf(h.history.state)).toEqual({ layers: 1 });
    // 「戻る」でシートだけ閉じて、物件の項目へ
    h.back();
    await tick();
    expect(h.index).toBe(1);
    expect(h.url()).toBe("/#q=a");
    expect(snapOf(h.history.state)).toEqual({ layers: 0 });
  });

  it("読み込み直した物件を調べられなかったら（release）、重ねていた項目を外す。開き直さなければ、結果から ADOPT_MS で外す", async () => {
    /** 物件の画面でシートを積んでから読み込み直したことにして、作り直した仕組みを返す */
    const reloaded = async () => {
      const { h, back, layer } = setup("/");
      await back.write("push", "/#q=a");
      await tick(AFTER_WRITE_MS + 50);
      back.gesture();
      layer("report");
      await tick();
      expect(h.index).toBe(2);
      const again = createBackStack({ history: h.history, listen: h.listen, now: () => Date.now(), later: (f, ms) => setTimeout(f, ms), cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) });
      again.bindPage(() => {});
      return { h, again };
    };
    const a = await reloaded();
    a.again.release(); // 起動したとき（まだ調べていない）の release では何もしない
    a.again.expectResult();
    await tick(2500);
    expect(a.h.index).toBe(2);
    a.again.release();
    await tick();
    expect(a.h.index).toBe(1);
    // 結果は出たが、シートは開き直さない（30 分を過ぎた）
    const b = await reloaded();
    b.again.expectResult();
    await tick(2000);
    await b.again.write("none", "/#q=a");
    await tick(ADOPT_MS - 200);
    expect(b.h.index).toBe(2);
    await tick(400);
    expect(b.h.index).toBe(1);
  });

  it("物件の項目を書く：重ねたもの（地球の演出・地図で選ぶ）の項目は結果の項目に書き換え、古い項目を残さない", async () => {
    const { h, back, open, layer } = setup("/");
    back.gesture();
    const flight = layer("flight");
    await tick();
    expect(h.entries.length).toBe(2);
    await back.write("push", "/#q=a");
    expect(h.entries.length).toBe(2);
    expect(h.url()).toBe("/#q=a");
    expect(h.history.state).toEqual({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["tree"], depth: 1 });
    // 演出はまだ開いていても、もう数えない（積まない・戻らない）
    await tick(AFTER_WRITE_MS + 50);
    expect(h.entries.length).toBe(2);
    flight.close();
    await tick();
    expect(h.index).toBe(1);
    expect(open.length).toBe(0);
  });

  it("物件の項目を書く：ページの上からは積む（戻るでそのページへ）。page・layers を持ち越さない", async () => {
    const { h, back, setPage } = setup("/");
    back.gesture();
    setPage("history");
    await tick();
    await back.write("push", "/#q=a");
    setPage(undefined);
    await tick(AFTER_WRITE_MS + 50);
    expect(h.entries.length).toBe(3);
    expect(snapOf(h.history.state)).toEqual({ layers: 0 });
    expect((h.history.state as { depth: number }).depth).toBe(2);
    h.back();
    await tick();
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 0 });
  });

  it("✕で閉じた直後の書き込みは、戻り終えてから（閉じる go(-1) と入れ違わない）", async () => {
    const { h, back, layer } = setup("/#q=a");
    back.gesture();
    const s = layer("picker");
    await tick();
    s.close();
    const w = back.write("push", "/#ll=1,2");
    await tick(100);
    await w;
    expect(h.entries.map((e) => e.url)).toEqual(["/#q=a", "/#ll=1,2"]);
    expect(h.index).toBe(1);
  });

  it("ロゴでホームへ：重ねたものの項目からも depth 0 へ", async () => {
    const { h, back, layer } = setup("/");
    await back.write("push", "/#q=a");
    await tick(AFTER_WRITE_MS + 50);
    back.gesture();
    layer("menu");
    await tick();
    const g = back.go(() => -back.depth());
    await tick(100);
    await g;
    expect(h.index).toBe(0);
  });

  it("ページから物件を開く（hold）：画面は先にホームでも、結果はページの項目の上に積む。調べられなかったら（release）ページの項目を外す", async () => {
    const { h, back, setPage } = setup("/");
    back.gesture();
    setPage("favorites");
    await tick();
    back.hold();
    setPage(undefined);
    await tick(500);
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 0 });
    await back.write("push", "/#q=a");
    await tick(AFTER_WRITE_MS + 50);
    expect(h.entries.map((e) => e.url)).toEqual(["/", "/", "/#q=a"]);
    h.back();
    await tick();
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 0 });
    // 調べられなかった
    back.hold();
    setPage(undefined);
    await tick(500);
    expect(h.index).toBe(1);
    back.release();
    await tick();
    expect(h.index).toBe(0);
  });

  it("ページから開いた物件を調べるのが 30 秒より遅くても、ページの項目を外さず、検索も止めない（書く・release で終わる）", async () => {
    const { h, back, setPage } = setup("/");
    back.gesture();
    setPage("favorites");
    await tick();
    let stopped = 0;
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    await tick(45000);
    // 前は 30 秒で待つのをやめて、ページの項目から戻り、その「戻る」で検索まで止めていた
    expect(h.index).toBe(1);
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 0 });
    expect(stopped).toBe(0);
    await back.write("push", "/#q=a");
    await tick(AFTER_WRITE_MS + 50);
    expect(h.entries.map((e) => e.url)).toEqual(["/", "/", "/#q=a"]);
    expect(h.index).toBe(2);
    expect(stopped).toBe(0);
  });
  it("ページから開いた物件を調べている間に「戻る」でそのページを離れたら、検索を止める（あとから物件を積まない）。離れなければ止めない", async () => {
    const { h, back, setPage, layer } = setup("/#q=a");
    back.gesture();
    setPage("history");
    await tick();
    expect(h.index).toBe(1);
    // 履歴の行（ページはそのまま）：ページの中のシートを閉じる「戻る」では止めない
    let stopped = 0;
    back.cancelOnLeave(() => stopped++);
    back.gesture();
    const s = layer("detail");
    await tick();
    s.close();
    await tick(100);
    expect(h.index).toBe(1);
    expect(stopped).toBe(0);
    // 「戻る」で物件の項目へ：止める（1 回だけ）
    h.back();
    await tick();
    expect(snapOf(h.history.state)).toEqual({ layers: 0 });
    expect(stopped).toBe(1);
    h.forward();
    await tick();
    expect(stopped).toBe(1);
    // お気に入りから（hold で画面は先にホーム）：「戻る」で止め、待つのもやめる
    back.gesture();
    setPage("favorites");
    await tick();
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    await tick(300);
    h.back();
    await tick();
    expect(stopped).toBe(2);
    expect(snapOf(h.history.state)).toEqual({ layers: 0 });
    // 結果を書いたあと・調べ終わった（release）あとの「戻る」では止めない
    back.gesture();
    setPage("favorites");
    await tick();
    back.cancelOnLeave(() => stopped++);
    await back.write("push", "/#q=b");
    setPage(undefined);
    await tick(AFTER_WRITE_MS + 50);
    h.back();
    await tick();
    expect(stopped).toBe(2);
    back.cancelOnLeave(() => stopped++);
    back.release();
    h.back();
    await tick();
    expect(stopped).toBe(2);
  });

  it("≡ の「続きから」を押してすぐ「戻る」：≡ の項目から、ページが同じ履歴の項目へ戻っても、検索を止める（「戻る」を押さなければ止めない）", async () => {
    const { h, back, setPage, layer } = setup("/#q=a");
    back.gesture();
    setPage("history");
    await tick();
    // ≡ を開く（項目は page: history、layers: 1）
    back.gesture();
    const menu = layer("menu");
    await tick();
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 1 });
    expect(h.index).toBe(2);
    // 続きから：≡ を閉じ、画面は先にホーム（hold）で調べ始める。閉じ終わる前に「戻る」
    let stopped = 0;
    const how: string[] = [];
    back.cancelOnLeave((x) => {
      stopped++;
      how.push(x);
    });
    back.hold();
    setPage(undefined);
    h.back();
    menu.close();
    await tick(300);
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 0 });
    expect(stopped).toBe(1);
    expect(how).toEqual(["back"]);
    // 「戻る」を押さなければ止めない（≡ の項目を結果の項目に書き換える）
    back.gesture();
    const menu2 = layer("menu");
    await tick();
    expect(h.index).toBe(2);
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    menu2.close();
    await tick(3000);
    expect(stopped).toBe(1);
    await back.write("push", "/#q=b");
    await tick(AFTER_WRITE_MS + 50);
    expect(stopped).toBe(1);
    expect(h.url()).toBe("/#q=b");
    expect(snapOf(h.history.state)).toEqual({ layers: 0 });
    h.back();
    await tick();
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 0 });
  });

  it("ページの行から調べている間に、下のメニューで別のページへ移ったら、検索を止める（hold で先にホームにしたときは止めない）", async () => {
    const { h, back, setPage } = setup("/#q=a");
    back.gesture();
    setPage("docs");
    await tick();
    let stopped = 0;
    const how: string[] = [];
    back.cancelOnLeave((x) => {
      stopped++;
      how.push(x);
    });
    // 同じページのままでは止めない
    back.pageChanged("docs");
    await tick();
    expect(stopped).toBe(0);
    // 下のメニューで履歴へ（「戻る」ではないので、押す前の戻る先には戻さない：how は page）
    back.gesture();
    setPage("history");
    await tick();
    expect(stopped).toBe(1);
    expect(how).toEqual(["page"]);
    expect(snapOf(h.history.state).page).toBe("history");
    // 履歴の行から調べている間に、ホームへ
    back.cancelOnLeave(() => stopped++);
    setPage(undefined);
    await tick();
    expect(stopped).toBe(2);
    // お気に入りから（hold）：画面を先にホームにしても止めない
    back.gesture();
    setPage("favorites");
    await tick();
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    await tick(300);
    expect(stopped).toBe(2);
    back.release();
  });

  it("hold（画面は先にホーム）の間に、下のメニューでページへ移ったら、検索を止める（調べ始めたページへ戻ったときも。確かめ直し 5・6 の確かめ直しの LOW-1）", async () => {
    const { h, back, setPage } = setup("/#q=a");
    back.gesture();
    setPage("favorites");
    await tick();
    expect(h.index).toBe(1);
    let stopped = 0;
    const how: string[] = [];
    back.cancelOnLeave((x) => {
      stopped++;
      how.push(x);
    });
    back.hold();
    setPage(undefined);
    await tick(300);
    expect(stopped).toBe(0);
    // 調べている間に、下のメニューで履歴へ：止めて、ページの項目を履歴に書き換える（前は止めず、あとで物件の画面へ引き戻していた）
    back.gesture();
    setPage("history");
    await tick();
    expect(stopped).toBe(1);
    expect(how).toEqual(["page"]);
    expect(h.index).toBe(1);
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 0 });
    // 調べ始めたページ（お気に入り）へ戻っても止める
    back.gesture();
    setPage("favorites");
    await tick();
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    await tick(300);
    back.gesture();
    setPage("favorites");
    await tick();
    expect(stopped).toBe(2);
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 0 });
    // ホームの行から（hold なし）：ページへ移ったら止める（≡ の「続きから」をホームで押したとき）
    setPage(undefined);
    await tick();
    back.cancelOnLeave(() => stopped++);
    back.gesture();
    setPage("history");
    await tick();
    expect(stopped).toBe(3);
  });

  it("hold の間に開いた ≡ を「戻る」で閉じても、検索は止めず、画面はホームのまま。結果はページの項目の上に積む（確かめ直し 5・6 の確かめ直しの LOW-2）", async () => {
    // お気に入りから：開いた ≡ に項目を積み、「戻る」でそれだけ閉じる
    const { h, back, setPage, layer, open, page } = setup("/#q=a");
    back.gesture();
    setPage("favorites");
    await tick();
    let stopped = 0;
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    await tick(300);
    back.gesture();
    layer("menu");
    await tick();
    expect(h.index).toBe(2);
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 1 });
    h.back();
    await tick(300);
    expect(open).toEqual([]);
    expect(stopped).toBe(0);
    expect(page()).toBe(undefined);
    expect(h.index).toBe(1);
    // ✕ で閉じたら、積んだ項目だけ戻る（次の「戻る」が空振りしない）
    back.gesture();
    const m2 = layer("menu");
    await tick();
    expect(h.index).toBe(2);
    m2.close();
    await tick(300);
    expect(h.index).toBe(1);
    expect(stopped).toBe(0);
    expect(page()).toBe(undefined);
    // 結果はお気に入りの項目の上に積み、「戻る」でお気に入りへ（前と同じ）
    await back.write("push", "/#q=b");
    await tick(AFTER_WRITE_MS + 50);
    expect(h.entries.map((e) => e.url)).toEqual(["/#q=a", "/#q=a", "/#q=b"]);
    h.back();
    await tick();
    expect(snapOf(h.history.state)).toEqual({ page: "favorites", layers: 0 });
    expect(page()).toBe("favorites");
    expect(stopped).toBe(0);
  });

  it("≡ の「続きから」のあと、開き直した ≡ を「戻る」で閉じても検索を止めない。何も開いていない「戻る」では止める", async () => {
    const { h, back, setPage, layer, open, page } = setup("/#q=a");
    back.gesture();
    setPage("history");
    await tick();
    back.gesture();
    const menu = layer("menu");
    await tick();
    expect(h.index).toBe(2);
    let stopped = 0;
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    menu.close();
    await tick(300);
    // ≡ をもう一度開く（≡ の項目が残っているので積まない）。「戻る」で ≡ だけ閉じる（前は検索を止め、履歴のページを出していた）
    back.gesture();
    layer("menu");
    await tick();
    expect(h.index).toBe(2);
    h.back();
    await tick(300);
    expect(open).toEqual([]);
    expect(stopped).toBe(0);
    expect(page()).toBe(undefined);
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 0 });
    // 結果は履歴の項目の上に積み、「戻る」で履歴へ（≡ を開き直さなかったときと同じ）
    await back.write("push", "/#q=b");
    await tick(AFTER_WRITE_MS + 50);
    expect(h.url()).toBe("/#q=b");
    h.back();
    await tick();
    expect(snapOf(h.history.state)).toEqual({ page: "history", layers: 0 });
    expect(page()).toBe("history");
    expect(stopped).toBe(0);
    // 何も開いていない hold の画面での「戻る」は、今までどおり止める
    h.forward();
    await tick();
    back.gesture();
    setPage("history");
    await tick();
    back.gesture();
    const menu3 = layer("menu");
    await tick();
    back.cancelOnLeave(() => stopped++);
    back.hold();
    setPage(undefined);
    menu3.close();
    await tick(300);
    h.back();
    await tick(300);
    expect(stopped).toBe(1);
  });
});
