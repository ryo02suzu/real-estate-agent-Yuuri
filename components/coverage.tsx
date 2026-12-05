import type { Municipality } from "@/lib/roadmap";

type Coverage = Municipality["coverage"];

// short：履歴・対応エリアの札（何の公開かが分かるよう「種別：」を付ける。PC 1024px の履歴の行で折り返さない長さ）。head：PC の道路の見出しで市区町村名のあとに続ける字
export const COVERAGE: Record<Coverage, { short: string; head: string; pill: string; long: string; list: string; badge: string; panel: string; dot: string }> = {
  full: {
    short: "種別：ネットで全部",
    head: "種別はネットで全部",
    pill: "ネットで全種別が分かります",
    long: "この市町村の地図で、建築基準法上の道路種別がすべて分かります。",
    list: "市町村の地図で道路種別がすべて分かる",
    badge: "bg-[#f3ead9] text-[#76572a]",
    panel: "bg-[#faf5ec] text-[#5f4722] border-[#eadcc3]",
    dot: "bg-[#b88a4d]",
  },
  partial: {
    short: "種別：ネットで一部",
    head: "種別はネットで一部",
    pill: "ネットで分かるのは一部だけ",
    long: "ネットで分かるのは位置指定道路など一部だけです。地図に載っていない道路は窓口で確認してください。",
    list: "位置指定道路など、一部だけネットで分かる",
    badge: "bg-[#f5f0e8] text-[#6f604b]",
    panel: "bg-[#faf7f2] text-[#5a4e3d] border-[#ebe2d4]",
    dot: "bg-[#cdb48a]",
  },
  none: {
    short: "種別：ネット非公開",
    head: "種別はネット非公開",
    pill: "ネットでは非公開（窓口へ）",
    long: "道路種別はネットで公開されていません。下の窓口に問い合わせてください。",
    list: "ネットでは分からない（問い合わせ先を表示します）",
    badge: "bg-[#f1ede8] text-[#5f5750]",
    panel: "bg-[#f8f6f3] text-[#4f4841] border-[#e6e0d8]",
    dot: "bg-[#8f857a]",
  },
  outside: {
    short: "都市計画区域外",
    head: "都市計画区域外",
    pill: "都市計画区域外",
    // 建築基準法の第3章（接道義務＝43条・用途地域の制限など）は都市計画区域・準都市計画区域の中だけにかかる（41条の2）が、区域の外でも、知事が指定した区域では条例で接道などを決められる（68条の9。e-Gov で確認）。「原則かからない」と言い切らず、窓口で確かめてもらう
    long: "この市町村には都市計画区域がありません。接道など建築基準法の扱い（準都市計画区域・条例による決まり・開発の条件）は、下の窓口で確認してください。",
    list: "都市計画区域外（建築の扱いは窓口で確認）",
    badge: "bg-[#eef0f1] text-[#56606a]",
    panel: "bg-[#f6f7f8] text-[#46505a] border-[#e0e4e7]",
    dot: "bg-[#9aa3ab]",
  },
  unknown: {
    short: "種別：公開は調査中",
    head: "種別の公開は調査中",
    pill: "道路図の公開の有無を調べています",
    long: "この市町村の道路種別がネットで公開されているかは、まだ調べていません。都道府県または市町村の建築指導課で確認してください。",
    list: "調査中（道路図の公開の有無を確認中。問い合わせ先は都道府県または市町村の建築指導課）",
    badge: "bg-[#eef2f6] text-[#4e5d6e]",
    panel: "bg-[#f5f8fb] text-[#43515f] border-[#dde5ee]",
    dot: "bg-[#8aa0b8]",
  },
};

export function CoverageBadge({ coverage }: { coverage: Coverage }) {
  const c = COVERAGE[coverage];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${c.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {c.short}
    </span>
  );
}

/** 結果画面の「ネットで全種別が分かります」の丸いラベル */
export function CoveragePill({ coverage }: { coverage: Coverage }) {
  const c = COVERAGE[coverage];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${c.badge}`}>
      <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] text-white ${c.dot}`}>{coverage === "full" ? "✓" : coverage === "partial" ? "−" : coverage === "unknown" ? "?" : "!"}</span>
      {c.pill}
    </span>
  );
}
