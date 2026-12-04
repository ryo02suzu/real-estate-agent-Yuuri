"use client";

// 住所の地点を先に出したあとも続けている筆の探し（lib/roadmap/lot-follow.ts）の様子。スマホの場所の 1 行と PC のカルテの一言が使う
import { useEffect, useState } from "react";
import { lotFollow, type LotFollow } from "@/lib/roadmap/lot-follow";

/** 探している間は "searching"。続けている探しが無い結果なら null */
export function useLotFollow(pending: { key: string } | undefined): LotFollow | "searching" | null {
  const key = pending?.key;
  const [got, setGot] = useState<{ key: string; value: LotFollow } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    // 知らない鍵（読み込み直したあとなど）は「読み込めませんでした」
    void (lotFollow(key) ?? Promise.resolve<LotFollow>({ status: "error" })).then((value) => alive && setGot({ key, value }));
    return () => {
      alive = false;
    };
  }, [key]);
  if (!key) return null;
  return got?.key === key ? got.value : "searching";
}

/**
 * 場所の一言（スマホ・PC で同じ言い方）。探している間と、見つかったとき（「筆で表示する」）だけ。見つからなかった・読めなかったときは
 * null（筆を待ち切ったときと同じく、ついでに探しただけなので何も言わず、ふだんの場所の一言に戻る。待ち切ったときと言い方をそろえる）
 */
export function lotFollowLine(chiban: string, state: LotFollow | "searching"): { short: string; text: string; found: boolean } | null {
  if (state === "searching") return { short: `地番 ${chiban} の土地（筆）を探しています…`, text: "入力の番地を地番として、土地（筆）を探しています。先に住所の地点で表示しています。", found: false };
  if (state.status === "found") return { short: `地番 ${chiban} の筆が見つかりました`, text: `地番 ${chiban} の土地（筆）が見つかりました。いまは住所の地点で表示しています。「筆で表示する」で、その筆の場所・面積・隣地を出します。`, found: true };
  return null;
}
