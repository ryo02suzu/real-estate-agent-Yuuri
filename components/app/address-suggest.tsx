"use client";

// スマホの検索欄の、入力途中の住所の候補（PC の検索欄と同じ聞き先・同じ札。lib/roadmap/suggest.ts）。入力が止まって 0.35 秒たったら
// 国土地理院の住所検索に聞く（住所は MICHILU のサーバーには送らない。古い返事は捨てる）。ホームの検索欄（暗いすりガラス）と、
// 住所が見つからない画面の入れ直す欄（白いカード）の下に出す。押して離したとき（click）に選ぶ（押したときに欄から focus を外さないので、
// 候補は消えない。候補の上から指でなぞった・スクロールしただけでは選ばない）
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { suggestAddresses, wantsSuggest, type Suggestion } from "@/lib/roadmap/suggest";
import { CARD, LIGHT, TEXT } from "./r-ui";

/** 入力途中の候補（open は、欄を選んでいて調べていないとき） */
export function useAddressSuggest(input: string, open: boolean): Suggestion[] {
  const [got, setGot] = useState<{ q: string; list: Suggestion[] }>({ q: "", list: [] });
  const asked = useRef("");
  useEffect(() => {
    if (!open || !wantsSuggest(input)) return;
    const q = input;
    const timer = setTimeout(() => {
      asked.current = q;
      suggestAddresses(q)
        .then((list) => asked.current === q && setGot({ q, list }))
        .catch(() => asked.current === q && setGot({ q, list: [] }));
    }, 350);
    return () => clearTimeout(timer);
  }, [input, open]);
  // 打ち直した字の古い候補は出さない
  return open && wantsSuggest(input) && got.q === input ? got.list : [];
}

/**
 * 画面の下（キーボードの上）までに入る行の数（1〜4。キーボードが出ていると少なくなる）と、欄の下の位置（欄の下の一言の上に重ねる）
 */
function useRows(anchor: React.RefObject<HTMLElement | null>, shown: boolean): { rows: number; top: number } {
  const [fitted, setFitted] = useState({ rows: 4, top: 0 });
  useEffect(() => {
    if (!shown) return;
    const vv = window.visualViewport;
    const fit = () => {
      const el = anchor.current;
      const bottom = el?.getBoundingClientRect().bottom ?? 0;
      const h = vv ? vv.height + vv.offsetTop : window.innerHeight;
      setFitted({ rows: Math.max(1, Math.min(4, Math.floor((h - bottom - 40) / 46))), top: (el?.offsetTop ?? 0) + (el?.offsetHeight ?? 0) });
    };
    fit();
    vv?.addEventListener("resize", fit);
    return () => vv?.removeEventListener("resize", fit);
  }, [anchor, shown]);
  return fitted;
}

/** glass：ホームの暗いすりガラス（components/app/home.tsx の DARK_GLASS）。無ければ白いカード */
export function SuggestList({ list, onPick, glass, anchor }: { list: Suggestion[]; onPick: (s: Suggestion, i: number) => void; glass?: CSSProperties; anchor: React.RefObject<HTMLElement | null> }) {
  const { rows, top } = useRows(anchor, list.length > 0);
  if (!list.length) return null;
  const dark = !!glass;
  return (
    <ul role="listbox" aria-label="住所の候補" className={`absolute inset-x-0 z-20 mt-[8px] overflow-hidden rounded-[16px] ${dark ? "text-white" : CARD}`} style={{ ...glass, top }}>
      {list.slice(0, rows).map((s, i) => (
        <SuggestRow key={s.title} s={s} i={i} dark={dark} onPick={onPick} />
      ))}
      <li role="presentation" className="px-[14px] pb-[7px] pt-[4px]" style={{ fontSize: 10.5, color: dark ? "rgba(255,255,255,0.5)" : LIGHT }}>
        住所の候補：国土地理院の住所検索
      </li>
    </ul>
  );
}

/**
 * 候補の 1 行。指を離したとき（click）に選ぶ。押したときは既定の動き（欄から focus が移る）を止めて、候補を出したままにする
 * （前は押した瞬間に選んでいて、候補の上から下へなぞってキーボードを閉じようとしただけで、その字で調べ始めていた）
 */
export function SuggestRow({ s, i, dark, onPick }: { s: Suggestion; i: number; dark: boolean; onPick: (s: Suggestion, i: number) => void }) {
  return (
    <li role="option" aria-selected={false} className={`border-t first:border-t-0 ${dark ? "border-white/[0.12]" : "border-[#eef2f6]"}`}>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onPick(s, i)}
        className={`flex min-h-[46px] w-full items-center gap-[10px] px-[14px] py-[6px] text-left ${dark ? "active:bg-white/10" : "active:bg-[#f5f8fc]"}`}
      >
        <MapPin size={15} strokeWidth={1.8} absoluteStrokeWidth className="shrink-0" color={dark ? "rgba(255,255,255,0.7)" : LIGHT} />
        <span className="min-w-0 flex-1 leading-[1.3]">
          <span className="block truncate font-semibold" style={{ fontSize: 14.5, color: dark ? "#fff" : TEXT }}>
            {s.title}
          </span>
          <span className="block truncate" style={{ fontSize: 11.5, color: dark ? "rgba(255,255,255,0.66)" : LIGHT }}>
            {s.label}
          </span>
        </span>
      </button>
    </li>
  );
}
