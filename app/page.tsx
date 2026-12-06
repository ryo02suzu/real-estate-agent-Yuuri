"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { DESKTOP_QUERY, useDesktop } from "@/lib/use-desktop";
import { MobileApp } from "@/components/app/mobile-app";
import { clearEarlySearch, EARLY_ATTR } from "@/components/app/early-search";
import { markBooted } from "@/components/app/boot-check";
import { loadFavorites, type FavoriteItem } from "@/lib/favorites";
import { addHistory, clearHistory, dropHistoryPlace, loadHistory, removeHistory, restoreHistory, type HistoryItem } from "@/lib/history";
import { propertyIdOf } from "@/lib/property-id";
import type { AddressFix, LookupResult } from "@/lib/roadmap";
import { pastedAddress } from "@/lib/roadmap/geocode";
import { importRetry, isOffline, QUICK_WAITS } from "@/lib/net";
import { PART_FAIL_SEARCH, searchFailText } from "@/lib/app/load-words";
import { loadFirst, setSearchBusy } from "@/lib/app/idle";
import { buildHash, historyStep, pageUrl, readUrlState } from "@/lib/app/url";
import { setPendingSearch } from "@/lib/app/pending-search";
import { retryFailed, useReadKey } from "@/lib/app/reload";
import { lotUnread, setLotRereading } from "@/lib/app/lot-reread";
import { backStack } from "@/lib/app/back-stack";
import { clearLotOk } from "@/lib/app/lot-ok";
import { warmSearchHosts } from "@/lib/app/warm-hosts";
import { clearPlaces, forgetPlace, keepablePoint, pickFix, placeKey, placeOf, recallOrSeed, recallPlace, rememberPlace, type PickedPlace } from "@/lib/app/picked-places";

/**
 * literal：書き間違いを直した住所を、入れたとおりに探し直した（そのときの直し。スマホで「直した住所で探す」に使う）。
 * place：地図で選んだ場所を覚えた（saved。入れた住所・地番 q の場所として）か、覚えた場所で出した（recalled）。画面の一言に使う。
 *        prev は、覚える前に q の場所として覚えていた場所（直した場所をもう一度動かしたとき。「取り消す」で、そこへ戻す）。
 * fix：入れた住所・地番 q の場所を、地図で選び直して出している（address は、物件の住所として残している、見つかった住所）。
 *      端末に保存できなくても付く（place は保存できたときだけ）
 */
type Shown = { query: string; result: LookupResult; literal?: AddressFix; place?: { q: string; at?: number; kind: "saved" | "recalled"; prev?: PickedPlace }; fix?: { q: string; address?: string } };

/** 開いた行（履歴・お気に入り・比較）が持っている直した場所と、その行の日時 */
type SeedPlace = NonNullable<HistoryItem["place"]>;

/*
 * 画面の部品は、使う分だけ読む（PERF-01）。前は PC の画面とスマホの画面の両方と、調べる部品（住所の検索・市区町村の表・地番の索引。
 * 約 1MB）を、検索欄が使えるようになる前に全部読んでいた（遅い回線のスマホで約 3.5MB）。
 * - PC の画面：PC の幅のときだけ読む（このファイルが読まれたらすぐ読み始める。React が描き始めるのを待たない）。読み終えるまでは
 *   スマホの画面のまま描き、PC-14 の決まり（app/globals.css）が隠して「読み込み中…」を出す（deskSettled）。スマホは読まない。
 *   スマホの画面は、最初の HTML がこの画面なので今までどおり一緒に読む（分けると、React 19 は大きな部分を「読み込み中…」の後ろに隠した
 *   形で HTML に書き、あとから見せるので、スマホの最初の表示が変わる）。
 * - 調べる部品：画面が動き出したらすぐ（PC の幅では PC の画面を描いてから）読み始める（検索欄に触れた・打った・調べるときにも頼む。
 *   読み終えていれば待たない。StartLookup）。
 * 読めなかったときは、今までどおり「画面の一部を読み込めませんでした」（app/error.tsx）か、検索の失敗の一言（調べ直すと読み直す）
 */
/** 一度だけ読む（同時に頼まれても 1 回。読めなかったら、次に頼まれたときに読み直す）。now() は読み終えた中身（まだなら undefined） */
function once<T>(load: () => Promise<T>): (() => Promise<T>) & { now: () => T | undefined } {
  let p: Promise<T> | undefined;
  let value: T | undefined;
  const get = () =>
    (p ??= load().then(
      (v) => (value = v),
      (e: unknown) => {
        p = undefined;
        throw e;
      },
    ));
  return Object.assign(get, { now: () => value });
}
/** 読み終えた部品を、待たずに描かせる（React.lazy は、then がその場で呼ばれると待たない）。PC の画面が、動き出す前に届いていたとき */
function lazyNow<M, P extends object>(loaded: () => M | undefined, load: () => Promise<M>, pick: (m: M) => ComponentType<P>) {
  return lazy(() => {
    const m = loaded();
    if (m === undefined) return load().then((v) => ({ default: pick(v) }));
    const done: PromiseLike<{ default: ComponentType<P> }> = {
      then(ok) {
        ok?.({ default: pick(m) });
        return done as never;
      },
    };
    return done as Promise<{ default: ComponentType<P> }>;
  });
}
// PC の画面は、読めないあいだ「読み込み中…」のままなので、読み直すまでの待ちを短くする（QUICK_WAITS。読めなければ約 10 秒までに
// 「読み込めませんでした」。遅いだけなら読み終えるまで待つ）
const loadDesk = once(() => importRetry(() => import("@/components/desktop-shell"), 3, "PC の画面", QUICK_WAITS));
const loadLookup = once(() => importRetry(() => import("@/lib/roadmap"), 3, "調べる部品"));

/**
 * PC の画面の部品を、読み直しても読めなかったときの失敗。描くときに最初から読み直さず、そのまま「画面の一部を読み込めませんでした」
 * （app/error.tsx）にする（前は描くときにもう一度、読み直しを全部くり返していて、出るまで 20〜30 秒「読み込み中…」のままだった）
 */
let deskFailed: { e: unknown } | undefined;
const DesktopShell = lazyNow(loadDesk.now, () => (deskFailed ? Promise.reject(deskFailed.e) : loadDesk()), (m) => m.DesktopShell);

/**
 * PC の画面の部品を読み終えたか（読み直しても読めなかったときも true。そのときは描いて、読み直さずに app/error.tsx の「読み込めません
 * でした」。deskFailed）。読み終えるまではスマホの画面のまま描く（PC の幅では app/globals.css の PC-14 が隠し、同じ「読み込み中…」を出す）。
 * Suspense の「読み込み中」を出してから PC の画面に替えると、React が中身を出すのを最大 0.3 秒遅らせる（続けて出し替えないための
 * 決まり）ので、読み終えてから替える
 */
let deskSettled = false;
const deskWatchers = new Set<() => void>();
function settleDesk() {
  if (deskSettled) return;
  deskSettled = true;
  for (const f of deskWatchers) f();
}
function startDesk() {
  void loadDesk().then(
    () => {
      deskFailed = undefined;
      settleDesk();
    },
    (e: unknown) => {
      deskFailed = { e };
      settleDesk();
    },
  );
}
const watchDesk = (f: () => void) => {
  deskWatchers.add(f);
  return () => {
    deskWatchers.delete(f);
  };
};
// PC の幅で開いたら、PC の画面をすぐ読み始める。スマホの幅なら、調べる部品をすぐ読み始める（React が描き始めるのを待たない。
// 開いてすぐ「検索」を押したときの待ちを減らす。ホームの先読みは、これを読み終えてから。StartLookup）
if (typeof window !== "undefined") {
  if (window.matchMedia(DESKTOP_QUERY).matches) startDesk();
  else loadFirst(loadLookup());
}

/** 画面が動き出した：<head> の見張りに伝える（components/app/boot-check.ts） */
function Booted() {
  useEffect(markBooted, []);
  return null;
}
/**
 * 調べる部品を読み始める。画面が動き出したらすぐ（検索欄が使えるようになるのは待たせない。前は手が空いてから読み始めていて、遅い回線
 * では、ホームの先読み（地球の演出）と回線を取り合い、すぐ調べると部品を待っていた）。ホームの先読みは、これを読み終えてから
 * （lib/app/idle.ts の loadFirst）。PC の幅では、PC の画面を描いてから（desk。先に調べる部品を解くと、PC の画面が出るのが遅れる。
 * 動き出すときは、いったんスマホの画面のまま動き出す）。PERF-01
 */
function StartLookup({ desk }: { desk: boolean }) {
  useEffect(() => {
    if (!desk && window.matchMedia(DESKTOP_QUERY).matches) return;
    loadFirst(loadLookup());
  }, [desk]);
  return null;
}

/** PC の画面の部品を読んでいる間（PC の幅で開いた直後の「読み込み中…」と同じ。app/globals.css） */
function BootWait() {
  return <div className="boot-wait">読み込み中…</div>;
}

export default function Home() {
  const [input, setInput] = useState("");
  // 検索欄のいまの字（調べている間に打ち直した字を、前の検索の結果で書き換えないため）
  const inputRef = useRef(input);
  useEffect(() => {
    inputRef.current = input;
  }, [input]);
  // いま調べている住所・地番（PC の検索ボタン：打ち直した字なら「調べる」のまま押せる）。地図で選んだ地点は null
  const [searching, setSearching] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  // お気に入り（保存した物件。端末の中だけ）
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  // 住所で調べた回数。変わると PC の地図が物件の場所へ戻る（同じ住所で調べ直したときも）
  const [focus, setFocus] = useState(0);
  const desktop = useDesktop();
  // PC の画面の部品を読み終えたか（幅を広げて PC の幅になったときは、ここで読み始める）
  const deskReady = useSyncExternalStore(
    watchDesk,
    () => deskSettled,
    () => false,
  );
  useEffect(() => {
    if (desktop) startDesk();
  }, [desktop]);
  // いま出している結果（地図で選んだ地点が、この住所・地番の「場所の直し」かを決めるのに使う。ホームに戻ると無くなる）
  const shownRef = useRef<Shown | null>(null);
  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);
  // いま調べている検索（新しい検索を始めたら、前の検索の読み込みを止め、前の結果・失敗で画面を書き換えない）
  const runRef = useRef<{ id: number; abort?: AbortController; busy?: boolean }>({ id: 0 });
  // 地番の地図データを読めなかった結果の、筆の探し直し（lib/app/lot-reread.ts。新しい検索を始めたら止める）
  const rereadRef = useRef<AbortController | null>(null);
  // いまの画面が表している URL（同じ URL の「戻る」は、スマホで重ねて開いたものを閉じただけ。lib/app/back-stack.ts）
  const atUrl = useRef("");

  /**
   * 住所（q）か、地図で選んだ地点（ll）で調べて結果を出す。literal は、書き間違いを直さずに入れたとおりに探す
   * （スマホの「入れたとおりに探す」。履歴には残さない）。place は、開いた行（履歴・お気に入り・比較）が持っている直した場所
   * （端末に覚えた場所が無いときに使う。lib/app/picked-places.ts の recallOrSeed）。
   * 地図で選んだ地点は、いま出している住所・地番の「場所の直し」なら、その住所・地番の場所として端末に覚える（lib/app/picked-places.ts。
   * PC・スマホ）。fix：場所を直す操作で選んだ（物件のピンを動かした・「場所を直す」から選んだ）。plain：直しとせず、別の地点として調べる
   * （履歴・お気に入り・URL から開いた地点、覚えた場所を取り消したあと。地図で選んだのではないので、いまの住所の場所として覚えない）
   */
  const run = useCallback(async (target: { q: string; literal?: AddressFix; place?: SeedPlace } | { ll: [number, number]; fix?: boolean; plain?: boolean }, push: boolean) => {
    const id = ++runRef.current.id;
    runRef.current.abort?.abort();
    const ac = new AbortController();
    runRef.current.abort = ac;
    runRef.current.busy = true;
    rereadRef.current?.abort();
    const { signal } = ac;
    /** 新しい検索に置き換わった */
    const stale = () => id !== runRef.current.id;
    // 調べている途中に画面が描けなくなっても、「ページを読み込み直す」でこの住所・地点から調べ直せるように（メモリの中だけ）
    setPendingSearch("q" in target ? { q: target.q } : { ll: target.ll });
    // 調べ始めたときの検索欄の字（結果が出たとき、この字のままなら整えた字・見つかった住所にする。調べている間に打ち直していれば、
    // そのまま残す）。「入れたとおりに探す」「住所で探し直す」など、検索欄を通らない検索でも、打ち直していなければ今までどおり書き換える
    const typed = inputRef.current;
    // 急がない先読み（スマホのホームの地球の演出・ほかのページの写真）は、調べ始めたこの時から読み始めず、読んでいる途中のものは止める
    // （手が空くまで。ホームに戻る・出した物件のデータを読み終える。画面が描き直されて先読みが取り消される前の、読み始める時にも確かめる。
    // lib/app/idle.ts の searchBusy・stopOnSearch）
    setSearchBusy(true);
    setSearching("q" in target ? target.q : null);
    setLoading(true);
    setError(null);
    try {
      // 調べる部品（ふつうは、検索欄に触れたとき・手が空いたときに読み終えている）
      const { lookup, lookupPoint } = await loadLookup().catch((e: unknown) => {
        throw new PartLoadError(e);
      });
      if (stale()) return;
      const literal = "q" in target ? target.literal : undefined;
      // 選んだときに出していた結果（調べている間に画面が変わっても、選んだときのもので決める）
      const cur = shownRef.current;
      // 前に地図で選んだ場所を覚えている住所・地番なら、その場所で調べる（住所検索はしない）
      let saved = "q" in target && !literal ? recallOrSeed(target.q, target.place) : undefined;
      let looked = saved
        ? await lookupPoint(saved.lat, saved.lng, { signal })
        : "q" in target
          ? await lookup(target.q, { exact: !!literal, signal })
          : await lookupPoint(target.ll[0], target.ll[1], { signal });
      if (stale()) return;
      // 覚えた場所が物件の画面にならない地点（海の上など、市区町村が分からない）だったら、忘れて住所・地番で探す
      // （その画面には「住所で探し直す」を出せないので、履歴を全部消すまで、この住所・地番が調べられなくなっていた）
      if ("q" in target && saved && looked.status !== "ok") {
        forgetPlace(saved.q);
        saved = undefined;
        looked = await lookup(target.q, { exact: false, signal });
      }
      if (stale()) return;
      // 地図で選んだ地点：いま出している住所・地番の場所の直しか（直しなら、その住所・地番 q と、物件の住所として残す住所。
      // lib/app/picked-places.ts の pickFix）。直しでない地点（別の市区町村・街区や番地の代表点から別の町や遠く）は、別の地点として出す
      // （検索欄・履歴・URL もその地点。入れた住所の場所として覚えない。別の物件のことがある）
      const fix = "ll" in target && !target.plain ? pickFix(cur, looked, !!target.fix) : undefined;
      const kept = saved ? { q: saved.q, ...(saved.address ? { address: saved.address } : {}) } : fix;
      // 住所で調べた物件の場所を選び直したときは、見つかった住所を物件の住所として残す（地点・町・筆は選んだ地点のもの）
      const result: LookupResult = kept?.address && looked.status === "ok" ? { ...looked, matchedAddress: kept.address, addressKept: true } : looked;
      // 書き間違いを直して見つけたら、履歴・URL には直した住所を残す（次に開くと直さずに一度で見つかる）
      const fixed = result.status === "ok" ? result.fix?.query : undefined;
      const query = "q" in target ? (saved ? target.q : (fixed ?? target.q)) : fix ? fix.q : result.status === "ok" || result.status === "unsupported" ? result.matchedAddress : "";
      // 画面の一言：覚えた場所で出した・この場所を覚えた（端末に保存できたときだけ）
      let place: Shown["place"];
      if (saved) place = { q: saved.q, ...(saved.at !== undefined ? { at: saved.at } : {}), kind: "recalled" };
      // 道路・水路（地番の無い筆）の上の地点は覚えない（keepablePoint）
      else if ("ll" in target && fix && looked.status === "ok" && keepablePoint(looked)) {
        const prev = recallPlace(fix.q);
        const item = rememberPlace(fix.q, target.ll[0], target.ll[1], Date.now(), fix.address);
        if (item) place = { q: item.q, at: item.at, kind: "saved", ...(prev ? { prev } : {}) };
      }
      // 端末の「戻る」でひとつ前の画面に戻れるよう、結果画面を履歴に積む。物件は URL の「#」の後ろに入れる
      // （「#」以降はサーバーに送られないので、リロード・共有リンクでも住所が外に出ない。lib/app/url.ts）
      const url = pageUrl(window.location, buildHash("q" in target || fix ? { q: query } : { ll: target.ll }, window.location.hash));
      const now = readUrlState(window.location);
      const here = pageUrl(window.location, buildHash(now, window.location.hash));
      // 積む・書き換える・そのまま（lib/app/url.ts の historyStep）。いまの画面と同じ URL なら積まない。画面の「◯◯で探す」や候補を
      // 押したときは、いまの画面の URL を出した物件に書き換える（読み込み直しても同じ物件が出る）。ホームからは、積まずに出すときも積む
      // （ホームの画面を物件の URL に書き換えない）。URL・戻る操作から開いたときは、もうその URL なので変わらない
      const step = historyStep({ push, literal: !!literal, url, here, home: !now.q && !now.ll });
      // 画面を出す前に書く（スマホで重ねて開いていたものの「戻る」の項目を片付けてから。出した画面が、この項目の上で開いたものを積めるように）
      await backStack().write(step, url);
      if (stale()) return;
      atUrl.current = window.location.href;
      if (inputRef.current === typed) setInput("q" in target ? target.q : query);
      setShown({ query, result, ...(literal ? { literal } : {}), ...(place ? { place } : {}), ...(kept ? { fix: kept } : {}) });
      if ("q" in target) setFocus((n) => n + 1);
      if (!literal && (result.status === "ok" || result.status === "unsupported")) {
        setHistory(
          addHistory({
            address: query,
            city: result.status === "ok" ? result.municipality.name : undefined,
            coverage: result.status === "ok" ? result.municipality.coverage : undefined,
            at: Date.now(),
            // 場所の直しは、入れた住所・地番の行のまま（地点の行を足さない。開き直すと、覚えた場所で出る）
            ...("ll" in target && !fix ? { ll: target.ll } : {}),
            // 同じ物件の見分け（信頼できる識別情報があるときだけ。lib/property-id.ts）
            ...(result.status === "ok" ? { pid: propertyIdOf(query, result) } : {}),
            // 直した場所は行にも持たせる（覚えた場所が端末から消えても、行を開けば直した場所が出る）。覚えなかった地点（道路の筆の上）は持たせない
            ...(place && result.status === "ok" && placeOf(query, result) ? { place: placeOf(query, result, place.at) } : {}),
          }),
        );
      }
      window.scrollTo(0, 0);
    } catch (e) {
      // 新しい検索に置き換わった検索の失敗（止めた）は出さない
      if (stale()) return;
      // 国土地理院が失敗を返した・応答しないときは、利用者の通信のせいにしない（lib/app/load-words.ts）
      setError(e instanceof PartLoadError ? PART_FAIL_SEARCH : searchFailText(e, "q" in target, isOffline()));
    } finally {
      if (!stale()) {
        runRef.current.busy = false;
        setLoading(false);
        setSearching(null);
        setPendingSearch(null);
        // 調べ終わった：ページの項目・読み込み直した項目を残して待つのをやめる（結果を書いたときは、もう終わっている。
        // 結果を書かずに終わったときの終わり。画面の「調べています」の印を待たない。lib/app/back-stack.ts）
        backStack().release();
      }
    }
  }, []);

  const search = useCallback(
    (address: string, push: boolean, place?: SeedPlace) => {
      // 貼り付けた住所の郵便番号・「日本、」・「住所：」などを外す（検索欄・履歴・URL にもこの形で残す）
      const q = pastedAddress(address);
      if (!q) return;
      // 表示中の住所でもう一度「調べる」を押したら、読めなかったデータだけを読み直す（読めたものは読み直さない。lib/app/reload.ts）
      const cur = shownRef.current;
      if (cur && cur.query === q && cur.result.status === "ok") retryFailed();
      setInput(q);
      return run({ q, ...(place ? { place } : {}) }, push);
    },
    [run],
  );
  // how：fix は場所を直す操作で地図から選んだ、plain は地図で選んだのではない（画面の「その筆を見る」など。覚えない）
  const searchPoint = useCallback((lat: number, lng: number, push = true, how?: "fix" | "plain") => run({ ll: [lat, lng], fix: how === "fix", plain: how === "plain" }, push), [run]);
  // 覚えた場所を消す。覚えた場所で出していたときは、住所・地番で探し直す。いま覚えたばかりのときは、地図で選んだ地点として
  // 出し直す（近くの別の物件を選んだときに、前の住所が付いたままにならないように。検索欄・履歴・URL もその地点になる）
  const forgetPicked = useCallback(
    (place: NonNullable<Shown["place"]>) => {
      forgetPlace(place.q);
      const cur = shownRef.current;
      if (place.kind === "recalled") void run({ q: place.q }, false);
      else {
        // 直す前に覚えていた場所があれば、そこへ戻す（直した場所をうっかりもう一度動かしたとき、「取り消す」で全部を忘れない）。
        // 入れた住所・地番の物件として出していたら、前の場所で出し直す
        const prev = place.prev && rememberPlace(place.prev.q, place.prev.lat, place.prev.lng, place.prev.at, place.prev.address);
        if (prev && cur?.place === place && cur.fix) {
          void run({ q: place.q }, false);
          return;
        }
        // 履歴の行に持たせた直した場所も外す（行は残る。開くと住所・地番で探す。「住所で探し直す」のほうは、探し直した結果で行が書き換わる）
        setHistory(dropHistoryPlace(history, (a) => placeKey(a) === placeKey(place.q)));
        // 地点の画面は積む（入れた住所・地番の画面を地点の URL に書き換えると、端末の「戻る」でその住所の結果を飛ばしてホームへ戻っていた）
        if (cur?.place === place && (cur.result.status === "ok" || cur.result.status === "unsupported")) void run({ ll: [cur.result.lat, cur.result.lng], plain: true }, true);
      }
    },
    [run, history],
  );
  // 住所の地点を先に出したあとに見つかった筆で出し直す（「筆で表示する」。同じ住所・同じ URL のまま、戻るの項目も増やさない。
  // 履歴の行の物件の見分け（pid）は筆のものにする。lib/roadmap/lot-follow.ts）
  const showLot = useCallback((found: LookupResult) => {
    const cur = shownRef.current;
    if (!cur || found.status !== "ok" || cur.result.status !== "ok" || !cur.result.lotPending) return;
    setShown({ ...cur, result: found });
    const row = loadHistory().find((h) => !h.ll && h.address === cur.query);
    setHistory(addHistory({ ...(row ?? {}), address: cur.query, city: found.municipality.name, coverage: found.municipality.coverage, at: row?.at ?? Date.now(), pid: propertyIdOf(cur.query, found) }));
  }, []);
  // 地番で探したが地番の地図データを読めずに町の中心を出している結果（lib/app/lot-reread.ts）は、地番の「読み直す」（一括の読み直し・
  // つながったとき・タブに戻ったときも）で、同じ住所・地番で筆を探し直し、同じ画面のまま出し直す（「筆で表示する」と同じく、同じ URL・
  // 戻るの項目も増やさない。見つかれば筆の場所へ。また読めなければ「読み込めず」のまま）。探している間は筆の行が読み込み中になる
  const parcelTry = useReadKey("parcels", "");
  useEffect(() => {
    const cur = shownRef.current;
    // 調べている途中（表示中の住所でもう一度「調べる」を押したときなど）は、その検索に任せる
    if (!parcelTry || !cur || !lotUnread(cur.result) || runRef.current.busy) return;
    rereadRef.current?.abort();
    const ac = new AbortController();
    rereadRef.current = ac;
    const id = runRef.current.id;
    setLotRereading(true);
    void (async () => {
      const { lookup } = await loadLookup();
      const looked = await lookup(cur.query, { exact: !!cur.literal, signal: ac.signal });
      if (ac.signal.aborted || id !== runRef.current.id || shownRef.current !== cur || looked.status !== "ok") return;
      setShown({ ...cur, result: looked });
      if (cur.literal) return;
      const row = loadHistory().find((h) => !h.ll && h.address === cur.query);
      setHistory(addHistory({ ...(row ?? {}), address: cur.query, city: looked.municipality.name, coverage: looked.municipality.coverage, at: row?.at ?? Date.now(), pid: propertyIdOf(cur.query, looked) }));
    })()
      .catch(() => {})
      .finally(() => {
        if (rereadRef.current !== ac) return;
        rereadRef.current = null;
        setLotRereading(false);
      });
  }, [parcelTry]);
  // 履歴・お気に入りの地点は、地図で選び直したのではないので、いま出している住所の場所として覚えない（plain）。
  // 直した場所を持っている行は、入れた住所・地番で開く（覚えた場所が無ければ、行の場所で出す）
  const pickHistory = (h: HistoryItem) => (h.ll ? run({ ll: h.ll, plain: true }, true) : search(h.address, true, h.place));

  // 調べている途中の検索を止める（その検索の結果・失敗で画面を書き換えない。「戻る」で離れたとき）
  const cancelRun = useCallback(() => {
    runRef.current.id++;
    runRef.current.abort?.abort();
    runRef.current.busy = false;
    rereadRef.current?.abort();
    setLoading(false);
    setSearching(null);
    setPendingSearch(null);
  }, []);

  // 初回表示: 端末の履歴を読み、?q= / ?ll= 付きで開かれたらそのまま調べる
  useEffect(() => {
    const fromUrl = () => {
      atUrl.current = window.location.href;
      const { q, ll, fromQuery } = readUrlState(window.location);
      // 古い「?q=」の形のリンクで開いたら、「#」の形に書き換える（次のリロードから住所がサーバーに送られないように）
      if (fromQuery) {
        window.history.replaceState(window.history.state, "", pageUrl(window.location, buildHash({ q, ll }, window.location.hash)));
        atUrl.current = window.location.href;
      }
      const started = q ? search(q, false) : ll ? run({ ll, plain: true }, false) : undefined;
      // 読み込み直した物件の画面で重ねて開いていたもの（シートなど）の「戻る」の項目は、結果を出して開き直すまで残す（lib/app/back-stack.ts。
      // 調べ始めたときだけ。調べ終われば、結果を書かなくても run の終わりの release で待つのをやめる）
      if (started) backStack().expectResult();
      return !!(q || ll);
    };
    queueMicrotask(() => {
      setHistory(loadHistory());
      setFavorites(loadFavorites());
      fromUrl();
    });
    const onPop = () => {
      // 同じ URL への「戻る」「進む」は、スマホで重ねて開いたもの・下のメニューのページを閉じただけ（物件は調べ直さない）
      if (window.location.href === atUrl.current) return;
      // URL が変わった：調べている途中の検索は止める（遅い検索があとから終わって、戻る前の物件を出し直さないように）
      cancelRun();
      if (!fromUrl()) setShown(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [search, run, cancelRun]);

  // 検索欄に触れた・打ったら、検索で読みに行く所（住所の検索・市区町村の判定・地図・データの置き場所）へつないでおく
  // （打っている間につながり、「検索」を押したらすぐ読める。lib/app/warm-hosts.ts。PERF-06）
  useEffect(() => {
    const warm = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement && (t.type === "search" || t.id === "address"))) return;
      warmSearchHosts();
      // 調べる部品も読み始める（打っている間に読み終える。PERF-01）
      void loadLookup().catch(() => {});
    };
    document.addEventListener("focusin", warm);
    document.addEventListener("input", warm);
    return () => {
      document.removeEventListener("focusin", warm);
      document.removeEventListener("input", warm);
    };
  }, []);

  // 動き出す前に「検索」を押したときの「調べています」（最初の HTML のもの。components/app/early-search.ts）は、いつもの「調べています」を
  // 描いたあとで外す（調べ始めた所で外すと、React が描くまでの間（約 0.1 秒）どちらも出ていなかった）
  useEffect(() => {
    if (loading) clearEarlySearch();
  }, [loading]);
  // 動き出す前にスマホの幅で「検索」を押し、動き出すまでに PC の幅になった（iPad を横に回したなど）：スマホの検索欄が覚えた
  // 「検索」は、PC の画面に替わると呼ばれないので、PC の画面で同じ字（欄に残っている字）で調べる（スマホと同じ）。「調べています」の
  // 印も外す（前は PC の画面で調べないまま印が残り、縦に戻すと、何も調べていないのに 3 秒「調べています」が出ていた）
  useEffect(() => {
    if (!desktop || !document.documentElement.hasAttribute(EARLY_ATTR)) return;
    clearEarlySearch();
    if (inputRef.current.trim()) void search(inputRef.current, true);
  }, [desktop, search]);

  // ホームへ。結果画面を積んできた分だけ戻る（地図で選び直した画面も含めて一度に）
  // （スマホで重ねて開いたものの項目も含めて。閉じる「戻る」が終わってから数える。lib/app/back-stack.ts）
  async function backHome() {
    const back = backStack();
    await back.settled();
    // 数は、閉じる「戻る」が終わってから数え直す（≡ を閉じる「戻る」と入れ違うと、行き先の無い数だけ戻ろうとして止まっていた）
    if (back.depth() > 0) await back.go(() => -back.depth());
    else {
      await back.write("replace", pageUrl(window.location, buildHash({}, window.location.hash)));
      atUrl.current = window.location.href;
      setShown(null);
    }
  }

  if (desktop && deskReady) {
    // PC：調査デスク（components/desktop-shell.tsx）。お気に入り・履歴・書類・比較・使い方・対応エリア・設定は、画面の真ん中に重ねて開く
    return (
      <Suspense fallback={<BootWait />}>
      <DesktopShell
        shown={shown}
        focus={focus}
        input={input}
        setInput={setInput}
        loading={loading}
        searching={searching}
        error={error}
        history={history}
        favorites={favorites}
        setFavorites={setFavorites}
        onSearch={() => search(input, true)}
        onPickAddress={(a) => search(a, false)}
        onSuggest={(a) => search(a, true)}
        onLiteral={(fix) => void run({ q: fix.input, literal: fix }, false)}
        onPickPoint={(lat, lng, how) => searchPoint(lat, lng, true, how)}
        onPickHistory={pickHistory}
        onRemoveHistory={(items) => setHistory(removeHistory(history, items).items)}
        onClearHistory={() => {
          clearHistory();
          clearPlaces(); // 調べた住所から覚えた場所も、履歴と一緒に消す
          clearLotOk(); // 「この筆で進める」を押した筆も
          setHistory([]);
        }}
        onForgetPlace={forgetPicked}
        onShowLot={showLot}
        onReloadStores={() => {
          setHistory(loadHistory());
          setFavorites(loadFavorites());
        }}
        onHome={shown ? () => void backHome() : undefined}
      />
      <Booted />
      <StartLookup desk />
      </Suspense>
    );
  }

  // スマホ：紺の新しい見た目（components/app/mobile-app.tsx）。検索する前のホーム・物件の6つのタブ・検索履歴・お気に入り・マイページ
  return (
    <>
    <MobileApp
      shown={shown}
      input={input}
      setInput={setInput}
      loading={loading}
      error={error}
      history={history}
      favorites={favorites}
      setFavorites={setFavorites}
      onSearch={() => search(input, true)}
      onSearchText={(q) => void search(q, true)}
      onPickAddress={(a) => search(a, false)}
      onLiteral={(fix) => void run({ q: fix.input, literal: fix }, false)}
      onPickPoint={(lat, lng, how) => void searchPoint(lat, lng, true, how)}
      onForgetPlace={forgetPicked}
      onShowLot={showLot}
      onPickHistory={(h) => void pickHistory(h)}
      onCancelSearch={cancelRun}
      onRemoveHistory={(items) => {
        const r = removeHistory(history, items);
        setHistory(r.items);
        // 履歴を全部消したら、調べた住所から覚えた場所・「この筆で進める」を押した筆も消す（PC の「履歴を全部消す」と同じ。元に戻しても戻らない）
        if (r.saved && !r.items.length) {
          clearPlaces();
          clearLotOk();
        }
        return r.saved;
      }}
      onRestoreHistory={(items) => setHistory(restoreHistory(history, items))}
      onReloadStores={() => {
        setHistory(loadHistory());
        setFavorites(loadFavorites());
      }}
      onHome={() => void backHome()}
    />
    <Booted />
    <StartLookup desk={false} />
    </>
  );
}

/** 調べる部品を読めなかった（検索の失敗の一言を、通信先の失敗と分ける） */
class PartLoadError extends Error {
  constructor(cause: unknown) {
    super("調べる部品を読み込めませんでした", { cause });
  }
}
