"use client";

// 謄本・公図を取るときの地番。物件の筆と、境界が接する隣の筆の地番を並べ、コピーと登記情報提供サービスへの入口を出す。
// 筆は登記所備付地図データ（lib/roadmap/parcel.ts）。公図（任意座標）の地域は、市町村の地番参考図（sanko-data.ts）か
// 推定の位置（kozu-data.ts）の筆。住所で調べたときは、住所の地点にある筆を参考として出す。
// 市町村が地番図を公開していれば、物件の場所（地図の場所を渡せない市は、市のページ・地図の入口）で開く入口も出す
// （lib/roadmap/chibanzu.ts。筆が無い地点ではそれだけを出す）
import { Check } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { lotOkIn, lotOkKey, lotOkSnapshot, subscribeLotOk } from "@/lib/app/lot-ok";
import type { LookupResult } from "@/lib/roadmap";
import type { ChibanzuLink, ChibanzuOpens } from "@/lib/roadmap/chibanzu";
import { KOZU_DATA } from "@/lib/roadmap/kozu-data";
import { adjacentParcels, chibanLabel, estimatedCardNote, hasPieceMark, isLotChiban, KOZU_PLAIN, kuikiLabel, kuikiLabelFrom, parcelAt, parcelMark, pickedChibanText, registryChiban, roadLikeLot, roadLikeNeighbors, ROADLIKE_NEIGHBORS, type Neighbor, type Parcel } from "@/lib/roadmap/parcel";
import { PARCEL_DATA } from "@/lib/roadmap/parcel-data";
import { pmtilesParcelSource } from "@/lib/roadmap/parcel-tiles";
import { SANKO_CITIES, sankoSource } from "@/lib/roadmap/sanko-data";
import { Fact } from "./fact";
import { ChevronRightIcon, CopyIcon, ExternalIcon, ParcelIcon } from "./icons";
import { Notes } from "./notes";
import { FailNote, RetryButton } from "./retry-button";
import { Wait } from "./wait";
import { Sheet } from "./sheet";
import { Tabs } from "./tabs";
import { useCopy } from "./use-copy";
import type { NeighborPlan } from "./app/neighbor-plan";
import { LOADING } from "@/lib/app/load-state";
import { lotUnread, useLotRereading } from "@/lib/app/lot-reread";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

type Ok = Extract<LookupResult, { status: "ok" }>;

/** 町の代表点（番地まで分からない住所）なので筆を探さない（描くたびに同じ値を返す。lib/app/load-state.ts） */
const TOWN_CENTER = { status: "none", approximate: true } as const;

/** どうやって決めた筆か：地番で探した・地図で選んだ地点・住所の地点（参考） */
export type ParcelKind = "chiban" | "picked" | "address";

export type ParcelInfo =
  | { status: "loading" }
  /** 筆が無い。approximate は番地まで見つからず町の中心の地点なので、筆を探さなかった */
  | { status: "none"; approximate?: boolean }
  /** 地図データを読めなかった（通信の失敗など）。error は読めなかったわけ */
  | { status: "error"; error?: NetError }
  /**
   * codes：物件の市区町村コード（公図から推定した筆の確かさを、その地域で測った結果で言うのに使う）。
   * accepted：地図で選んだ地点の筆で、利用者が「この筆で進める」を押した（隣地のとても多い筆でも物件の筆として扱う。lib/app/lot-ok.ts）
   */
  | { status: "ok"; parcel: Parcel; kind: ParcelKind; neighbors: Neighbor[]; codes?: readonly string[]; accepted?: boolean; /** 隣の筆のうち、道路など細長い土地の可能性がある筆（pickKey。D14） */ roadLike?: ReadonlySet<string> };

/** 物件の筆と隣の筆を読む（筆が分かっていればそれを、無ければ地点の筆を探す） */
export function useParcelInfo(result: Ok): ParcelInfo {
  const { lat, lng, parcel, picked } = result;
  const codes = result.municipality.codes;
  // 番地まで見つからず町の中心を出しているときは、そこにある筆は物件と関係ないので探さない
  const townCenter = !parcel && !picked && !!result.approximate;
  const key = useReadKey("parcels", `${lat},${lng},${parcel ? `${parcel.kuiki}|${parcel.chibanRaw}` : ""}`);
  const [state, setState] = useState<{ key: string; value: ParcelInfo }>();
  useEffect(() => {
    if (townCenter) return;
    let alive = true;
    (async () => {
      const p = parcel ?? (await parcelAt(lat, lng, pmtilesParcelSource));
      if (!p) return { status: "none" } as const;
      const kind: ParcelKind = picked ? "picked" : parcel ? "chiban" : "address";
      const neighbors = await adjacentParcels(p, pmtilesParcelSource);
      // 隣の筆のうち、30 筆以上の筆に接する細長い筆（道路などの可能性。D14）。隣の筆の形はタイルをまたいでも全部集めて数え、
      // 平均の幅が 25m より広い大きな土地は入れない（確かめ直し 6 の 2）。筆自身の隣地がとても多いとき（物件の外の土地らしい筆。
      // 隣地は出さない）と、数えられなかったときは出さない
      const lots = neighbors.filter((n) => isLotChiban(n.chiban)).length;
      const roadLike = lots >= ROADLIKE_NEIGHBORS ? new Set<string>() : await roadLikeNeighbors(p, neighbors, pmtilesParcelSource).catch(() => new Set<string>());
      return { status: "ok", parcel: p, kind, neighbors, codes, roadLike } as const;
    })()
      .catch((e): ParcelInfo => ({ status: "error", error: netErrorOf(e) }))
      .then((value) => alive && setState({ key, value }));
    return () => {
      alive = false;
    };
    // key に地点と筆が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, townCenter]);
  // 「この筆で進める」を押した筆（端末に覚えている）。押した・取り消したら、すぐ出し直す
  const lotOk = useSyncExternalStore(subscribeLotOk, lotOkSnapshot, () => "[]");
  const value = state?.key === key ? state.value : LOADING;
  // 地番で探したが地番の地図データを読めずに町の中心を出しているときは、筆が無いのではなく読めなかった（「読み込めず」と「読み直す」。
  // 読み直すと画面が筆を探し直し、その間は読み込み中。lib/app/lot-reread.ts）
  const unreadLot = lotUnread(result);
  const rereading = useLotRereading();
  const missError = result.parcelMiss?.error;
  const unread = useMemo((): ParcelInfo | null => (!unreadLot ? null : rereading ? LOADING : { status: "error", ...(missError ? { error: missError } : {}) }), [unreadLot, rereading, missError]);
  const read = useReadState("parcels", key, unread ?? (townCenter ? TOWN_CENTER : value));
  const info = useMemo(() => (read.status === "ok" && read.kind === "picked" && lotOkIn(lotOk, lotOkKey(read.parcel)) ? { ...read, accepted: true } : read), [read, lotOk]);
  if (unread) return read;
  if (townCenter) return TOWN_CENTER;
  return info;
}

/**
 * 隣の筆（地番のあるもの）を、登記の地番でまとめる。物件と同じ地番（地図データで分かれた区画「51-3W1」など）と、
 * 同じ地番の区画の重なりは1つにする
 */
export function registryNeighbors(info: Extract<ParcelInfo, { status: "ok" }>): Neighbor[] {
  const self = `${info.parcel.kuiki}|${registryChiban(info.parcel.chibanRaw)}`;
  const seen = new Set([self]);
  const out: Neighbor[] = [];
  for (const n of info.neighbors) {
    if (!isLotChiban(n.chiban)) continue;
    const key = `${n.kuiki}|${registryChiban(n.chiban)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...n, chiban: registryChiban(n.chiban) });
  }
  return out;
}

/**
 * 隣地（境界の確認・承諾の相手）：境界が接している地番のある筆から、道路などの可能性がある筆（roadLike）を除いたもの。
 * 書類の「隣地（境界の確認・承諾の相手・N筆）」・スマホのレポートの札と同じ数で、PC の見出し・項目の要約・比較の行に使う
 * （前の PC は道路などの筆も数え、同じ物件の書類の数と合わなかった。確かめ直し 2026-12-05・2回目）
 */
export function lotNeighbors(info: Extract<ParcelInfo, { status: "ok" }>): Neighbor[] {
  return registryNeighbors(info).filter((n) => !info.roadLike?.has(pickKey(n)));
}

/**
 * 地点から決めた筆（住所の地点の筆・地図で選んだ地点の筆）が、物件の土地ではなさそうか：道路・水路（地番なし）か、
 * 隣地がとても多い筆（地番の付いた公道など）。決まりは lib/roadmap/parcel.ts の roadLikeLot（要注意点・書類と同じ）
 */
export function pointOffLot(info: ParcelInfo): "道路" | "水路" | "large" | undefined {
  if (info.status !== "ok") return undefined;
  return roadLikeLot({ kind: info.kind, chibanRaw: info.parcel.chibanRaw, neighbors: registryNeighbors(info).length, accepted: info.accepted });
}

/**
 * スマホ：隣の筆を押して選び、選んだ地番だけを「、」区切りでコピーする（選んだ筆は物件の画面が持ち、概要の「隣の土地」・
 * 街の模型・拡大した地図と同じものを使う）。地番は登記の地番（「3555-1」）
 */
export type ParcelPick = {
  list: Neighbor[];
  toggle: (n: Neighbor) => void;
  set: (list: Neighbor[]) => void;
  /** 拡大した地図を、筆・地番を出して開く（地図をタップして選べる） */
  onMap?: () => void;
  /** スマホ：隣の土地の配置図の材料（隣の筆の方角と接する長さ。components/app/neighbor-plan.tsx） */
  plan?: NeighborPlan;
  /** スマホ：押した筆を、配置図と街の模型で光らせる */
  flash?: (n: Neighbor) => void;
  /** スマホ：光らせている筆（n は押した回数。同じ筆をもう一度押しても光り直す） */
  flashed?: { key: string; n: number } | null;
  /** スマホ：地番の詳しい画面に出す配置図（白いシート用） */
  renderPlan?: () => React.ReactNode;
};

export const pickKey = (n: Neighbor) => `${n.kuiki}|${registryChiban(n.chiban)}`;

/**
 * 謄本・公図の請求に貼れる「所在 地番」（物件の筆と隣の筆。地番の無い道路・水路は除く。地番は登記の地番）。roadLike：隣の筆のうち、
 * 道路など細長い土地の可能性がある筆（neighbors の一部。D14）
 */
export function parcelLines(info: Extract<ParcelInfo, { status: "ok" }>): { target?: string; neighbors: string[]; roadLike: string[] } {
  const line = (r: { kuiki: string; chiban: string }) => `${kuikiLabel(r.kuiki)} ${registryChiban(r.chiban)}`;
  const target = { kuiki: info.parcel.kuiki, chiban: info.parcel.chibanRaw };
  const near = registryNeighbors(info);
  return { target: isLotChiban(target.chiban) ? line(target) : undefined, neighbors: near.map(line), roadLike: near.filter((n) => info.roadLike?.has(pickKey(n))).map(line) };
}

/** 道路などの可能性がある隣の筆の札の後ろ（D14） */
export const ROAD_LIKE_MARK = "・道路など";

/** 道路などの可能性がある隣の筆の注（札の下。lots は札の字） */
export const roadLikeNote = (lots: string[]) =>
  `${lots.join("・")} は地図データで30筆以上の筆に接していて、道路など細長い土地の可能性があります（公図で確認）。前の道路が私道か調べるときは、この筆の謄本も取ります。「すべて選ぶ」には入れていません。`;

/**
 * 都市計画の行の右に置く小さなボタン。スマホは押すと一覧が下から出る。
 * PC は onOpen（パネルの中の地番のカードまで動かす）を渡し、物件の筆の地番も出す（住所の地点の筆は参考なので出さない。
 * 地図で選んだ地点の筆が道路らしいときも出さない）
 */
export function ParcelButton({
  info,
  onOpen,
  extra,
  withBuilding,
  chibanzu,
  tile,
}: {
  info: ParcelInfo;
  onOpen?: () => void;
  /** スマホのシートの「建物」のタブに出すもの（地点の建物） */
  extra?: React.ReactNode;
  /** 一覧に建物も入っている（ボタンを「地番・建物」にする） */
  withBuilding?: boolean;
  /** 市町村の地番図（物件の場所か、市のページ・地図の入口で開く） */
  chibanzu?: ChibanzuLink;
  /** スマホの要点のマス（components/fact.tsx） */
  tile?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (info.status === "none" || info.status === "error") {
    // 読めなかったとき（PC の概要の行）：その場で読み直せる（市町村の地番図があれば、その入口も出す）
    const again = info.status === "error" && onOpen && !tile ? <RetryButton source="parcels" what="地番" className="self-center" /> : null;
    // 登記所の地図データに筆が無い地点：市町村の地番図があれば、それを直接開く
    if (!chibanzu) return again;
    if (tile) return <Fact icon={<ParcelIcon className="h-3.5 w-3.5" />} label="地番" href={chibanzu.url} value="市町村の地番図" />;
    const link = (
      <a
        href={chibanzu.url}
        target="_blank"
        rel="noreferrer"
        title={chibanzu.name}
        className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-[#fcfaf6] px-2 py-1 text-[12px] leading-[1.5] text-ink lg:py-1.5 lg:text-[13px] lg:hover:border-brand-light/60"
      >
        <ParcelIcon className="h-3.5 w-3.5 shrink-0 text-brand-light" />
        地番図
        <ExternalIcon className="h-3 w-3 shrink-0 text-muted" />
      </a>
    );
    return again ? (
      <>
        {link}
        {again}
      </>
    ) : (
      link
    );
  }
  const chiban =
    onOpen && info.status === "ok" && info.kind !== "address" && isLotChiban(info.parcel.chibanRaw) && pointOffLot(info) === undefined ? `${chibanLabel(info.parcel.chibanRaw)}${parcelMark(info.parcel)}` : undefined;
  return (
    <>
      {tile ? (
        // スマホの要点のマス：地点の筆の地番（住所で探した地点は参考）。道路などで地番が無ければ、隣の筆の数
        <Fact
          icon={<ParcelIcon className="h-3.5 w-3.5" />}
          label={withBuilding ? "地番・建物" : "地番"}
          onClick={() => setOpen(true)}
          disabled={info.status !== "ok"}
          value={info.status !== "ok" ? "読み込み中…" : <TileChiban info={info} />}
        />
      ) : (
      <button
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        disabled={info.status !== "ok"}
        className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-[#fcfaf6] px-2 py-1 text-[11px] leading-[1.5] text-ink disabled:text-muted lg:hover:border-brand-light/60"
      >
        <ParcelIcon className="h-3.5 w-3.5 shrink-0 text-brand-light" />
        {info.status !== "ok" ? (
          "地番…"
        ) : chiban ? (
          <>
            <b className="font-semibold">{chiban}</b>
          </>
        ) : (
          <>
            地番<span className="short:hidden">{withBuilding ? "・建物" : "・隣地"}</span>
          </>
        )}
        {info.status === "ok" && <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-muted" />}
      </button>
      )}
      {info.status === "ok" && !onOpen && (
        <Sheet title={withBuilding ? "地番・建物" : "謄本・公図を取るときの地番"} open={open} onClose={() => setOpen(false)}>
          {withBuilding ? (
            <Tabs names={["謄本・公図用の地番", "建物"]} panels={[<ParcelDetail key="p" info={info} chibanzu={chibanzu} />, extra]} />
          ) : (
            <ParcelDetail info={info} chibanzu={chibanzu} />
          )}
        </Sheet>
      )}
    </>
  );
}

/** 要点のマスの値：「3556-1（参考）」、地番の無い道路などは「隣地 12筆」 */
function TileChiban({ info }: { info: Extract<ParcelInfo, { status: "ok" }> }) {
  const p = info.parcel;
  if (!isLotChiban(p.chibanRaw)) return <>隣地 {registryNeighbors(info).length}筆</>;
  return (
    <>
      <span className="shrink-0 whitespace-nowrap">{chibanLabel(p.chibanRaw)}</span>
      <span className="shrink-0 whitespace-nowrap text-[11px] font-normal text-muted">{info.kind === "address" ? "（参考）" : parcelMark(p)}</span>
    </>
  );
}

/** PC：地図の左のパネルのカード */
export function ParcelCard({ info, chibanzu }: { info: ParcelInfo; chibanzu?: ChibanzuLink }) {
  if (info.status === "none" && !info.approximate && !chibanzu) return null;
  return (
    <section className="shadow-soft rounded-2xl border border-white bg-white p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
        <ParcelIcon className="h-4 w-4 text-brand-light" />
        謄本・公図を取るときの地番
      </h3>
      {info.status === "loading" ? (
        <p className="text-[12px] text-muted">
          <Wait state={info} text="筆を読み込んでいます…" />
        </p>
      ) : info.status === "error" ? (
        <FailNote what="地番の地図データ" source="parcels" error={info.error} />
      ) : info.status === "none" ? (
        <>
          <p className="mb-2 text-[12px] leading-[1.6] text-muted">
            {info.approximate ? "番地まで見つからず町の中心を表示しているため、筆は出しません。地図で物件の場所を選ぶと出ます。" : "この地点の筆は、登記所の地図データにありません。"}
          </p>
          {chibanzu && <ChibanzuButton link={chibanzu} />}
        </>
      ) : (
        <ParcelDetail info={info} chibanzu={chibanzu} />
      )}
    </section>
  );
}

/** 外のサイトを開くボタン（登記情報提供サービス・市町村の地番図） */
function LinkButton({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-ink active:scale-[0.99] denser:py-1.5">
      <ExternalIcon className="h-4 w-4 shrink-0 text-brand-light" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold leading-[1.4]">{title}</span>
        {/* 一番詰めても入りきらない画面（隣の筆が20を超える道路など）では、説明を省いて名前だけにする */}
        <span className="mt-0.5 block text-[11px] leading-[1.45] text-muted densest:hidden">{sub}</span>
      </span>
      <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 opacity-80" />
    </a>
  );
}

const TOUKI = { href: "https://www1.touki.or.jp/", title: "登記情報提供サービス", sub: "謄本と同じ内容と公図（有料・要登録）" };

/** 地番図のボタンの添え書き（開き方で書き分ける。その場所で開くことを確かめていない地図・入口しか開けない市は、そう言い切らない） */
const CHIBANZU_SUB: Record<ChibanzuOpens, string> = {
  place: "物件の場所で開く（登記と違うことがある）",
  aim: "物件の場所を指定して開く（登記と違うことがある）",
  entry: "入口が開く（登記と違うことがある）",
};

/** 市町村の地番図を開くボタン（物件の場所で開く地図のほか、市のページ・地図の入口しか開けない市がある） */
function ChibanzuButton({ link }: { link: ChibanzuLink }) {
  return <LinkButton href={link.url} title={link.name} sub={CHIBANZU_SUB[link.opens]} />;
}

const KIND_LABEL: Record<ParcelKind, string> = {
  chiban: "物件の筆",
  picked: "選んだ地点の筆",
  address: "住所の地点にある筆（参考）",
};

export function ParcelDetail({ info, chibanzu, pick }: { info: Extract<ParcelInfo, { status: "ok" }>; chibanzu?: ChibanzuLink; pick?: ParcelPick }) {
  const { parcel, kind, neighbors } = info;
  const numbered = registryNeighbors(info);
  const roads = [...new Set(neighbors.filter((n) => !isLotChiban(n.chiban)).map((n) => chibanLabel(n.chiban)))];
  const { target, neighbors: near } = parcelLines(info);
  const lines = [...(target ? [target] : []), ...near];
  const town = kuikiLabel(parcel.kuiki);
  return (
    <div>
      <p className="text-[12px] text-muted">
        {KIND_LABEL[kind]}
        {parcel.estimated && `・公図から推定した位置${parcel.estimated === "low" ? "（ずれ大きめ）" : ""}`}
        {parcel.sanko && `・${SANKO_CITIES[parcel.sanko]?.name ?? "市町村"}の地番参考図`}
      </p>
      <Row kuiki={parcel.kuiki} chiban={parcel.chibanRaw} strong />
      {pointOffLot(info) === "large" && (
        <p className="mt-0.5 text-[12px] leading-[1.55] text-[#8a4f3a] dense:leading-[1.45] denser:text-[11.5px]">
          隣地が{numbered.length}筆あり、道路など細長い土地か大きな土地の可能性があります。物件の土地かどうかは、公図で確かめてください。
        </p>
      )}
      {hasPieceMark(parcel.chibanRaw) && (
        <p className="mt-0.5 text-[12px] leading-[1.55] text-[#8a4f3a] dense:leading-[1.45] denser:text-[11.5px]">
          {parcel.chibanRaws
            ? `地図データでは、この筆が${parcel.chibanRaws.length}つの区画（「${parcel.chibanRaws.join("」「")}」）に分かれています。区画を合わせて1筆として出しています。`
            : `地図データの地番は「${parcel.chibanRaw}」です。`}
          登記の地番には「{parcel.chibanRaw.slice(registryChiban(parcel.chibanRaw).length)}」のような印は付かないので、「{registryChiban(parcel.chibanRaw)}」で確かめてください。
        </p>
      )}
      {parcel.estimated && (
        <p className="mt-0.5 text-[12px] leading-[1.55] text-[#8a4f3a] dense:leading-[1.45] denser:text-[11.5px]">
          {/* 30m 以上の取り違えの割合は、その地域の推定の筆で国の地価の地点を使って測った結果（lib/roadmap/kozu-data.ts） */}
          {estimatedCardNote(parcel.estimated, info.codes)}
        </p>
      )}
      {parcel.sanko && (
        <p className="mt-0.5 text-[12px] leading-[1.55] text-[#8a4f3a] dense:leading-[1.45] denser:text-[11.5px]">
          {parcel.undetermined ? "登記所の地図では、この辺りは筆界未定地です。" : `この辺りの登記所の地図は、${KOZU_PLAIN}です。`}
          市町村が公開している課税用の地番参考図の筆で、登記の地番・筆の形と違うことがあります。謄本・公図で確かめてください。
        </p>
      )}
      {kind === "address" && (
        <p className="mt-0.5 text-[12px] leading-[1.55] text-[#8a4f3a] dense:leading-[1.45] denser:text-[11.5px]">
          住居表示の住所と地番は別のものです。物件の土地かどうかは、公図や登記で確かめてください。
        </p>
      )}

      {pick ? (
        <NeighborPicker info={info} numbered={numbered} roads={roads} pick={pick} />
      ) : (
        <>
          <p className="mt-3 text-[12px] text-muted dense:mt-2">
            境界が接している筆（{numbered.length}）{numbered.length > 0 && "。押すとその筆をコピー"}
          </p>
          {/* 隣の筆は多いと20を超えるので、1行に並べる（1画面に収める） */}
          {numbered.length > 0 ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {numbered.map((n) => (
                <NeighborChip key={`${n.kuiki}|${n.chiban}`} kuiki={n.kuiki} chiban={n.chiban} hideTown={kuikiLabel(n.kuiki) === town} />
              ))}
            </div>
          ) : (
            <p className="py-1 text-[13px] text-muted">地図データの中には見つかりませんでした</p>
          )}
        </>
      )}
      {!pick && roads.length > 0 && <p className="mt-1 text-[12px] text-muted">ほかに{roads.join("・")}に接しています。</p>}

      <div className="mt-3 flex flex-col gap-2 dense:mt-2 denser:gap-1.5">
        {!pick && <CopyAll text={lines.join("\n")} count={lines.length} />}
        {/* 地番図があれば、登記情報提供サービスと横に並べる */}
        <div className="flex gap-2 denser:gap-1.5">
          <LinkButton {...TOUKI} />
          {chibanzu && <ChibanzuButton link={chibanzu} />}
        </div>
      </div>
      <Notes
        lead="地番と筆の形は、謄本・公図で確かめてください。"
        source={parcel.sanko ? `登記所備付地図データ（法務省）・${SANKO_CITIES[parcel.sanko]?.credit ?? "市町村の地番参考図"}` : "登記所備付地図データ（法務省）"}
      >
        <p>
          筆は「登記所備付地図データ」（法務省）を加工して作成（{parcel.estimated ? KOZU_DATA.edition || PARCEL_DATA.edition : PARCEL_DATA.edition}）。
          {parcel.estimated && "公図の筆は、国土地理院の基盤地図情報（道路縁）に合わせて位置を推定しています。"}
          {parcel.sanko && `参考図の筆の${sankoSource(parcel.sanko)}。`}
        </p>
        <p>分筆・合筆などで変わっていることがあります。証明書として使う謄本（登記事項証明書）は、法務局で請求してください。</p>
      </Notes>
    </div>
  );
}

/** 「熊谷市下奈良 391-3」とコピーボタン */
function Row({ kuiki, chiban, strong, hideTown }: { kuiki: string; chiban: string; strong?: boolean; hideTown?: boolean }) {
  const { done, copy } = useCopy();
  return (
    <div className="flex items-center gap-2 py-1">
      <span className={`min-w-0 flex-1 ${strong ? "text-[16px] font-semibold text-ink" : "text-[13.5px] text-ink"}`}>
        {!hideTown && <span className={strong ? "" : "text-muted"}>{kuikiLabel(kuiki)} </span>}
        {chibanLabel(chiban)}
      </span>
      {/* 地番の無い道路・水路は請求できないのでコピーを出さない */}
      {isLotChiban(chiban) && (
        <button onClick={() => copy(`${kuikiLabel(kuiki)} ${registryChiban(chiban)}`)} className="flex shrink-0 items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[12px] text-brand">
          <CopyIcon className="h-3 w-3" />
          {done ? "コピー済" : "コピー"}
        </button>
      )}
    </div>
  );
}

/** 隣の筆（「226-2」。町が違えば町の名前も）。押すと札に出ている字をコピー（物件と同じ町なら地番の数字だけ） */
function NeighborChip({ kuiki, chiban, hideTown }: { kuiki: string; chiban: string; hideTown?: boolean }) {
  const { done, copy } = useCopy();
  return (
    <button
      onClick={() => copy(hideTown ? chiban : `${kuikiLabel(kuiki)} ${chiban}`)}
      className={`rounded-full border px-2.5 py-1 text-[13px] leading-[1.5] dense:py-0.5 denser:px-2 denser:text-[12.5px] ${done ? "border-brand bg-mint text-brand" : "border-line text-ink"}`}
    >
      {!hideTown && <span className="text-muted">{kuikiLabel(kuiki)} </span>}
      {done ? "コピー済" : chiban}
    </button>
  );
}

/**
 * スマホ：隣の筆を押して選ぶ（もう一度押すと外す）。選んだ地番だけを「、」区切りでコピーする。
 * 拡大した地図で選んだ、隣ではない筆（向かいの土地など）も一緒に出す
 */
function NeighborPicker({ info, numbered, roads, pick }: { info: Extract<ParcelInfo, { status: "ok" }>; numbered: Neighbor[]; roads: string[]; pick: ParcelPick }) {
  const base = info.parcel.kuiki;
  const self = pickKey({ kuiki: base, chiban: info.parcel.chibanRaw });
  const chosen = new Set(pick.list.map(pickKey));
  const near = new Set(numbered.map(pickKey));
  const others = pick.list.filter((n) => !near.has(pickKey(n)));
  // 道路などの可能性がある隣の筆は「すべて選ぶ」に入れない（1 筆ずつ押して選ぶ。D14）
  const roadLike = (n: Neighbor) => !!info.roadLike?.has(pickKey(n));
  const lots = numbered.filter((n) => !roadLike(n));
  const all = lots.length > 0 && lots.every((n) => chosen.has(pickKey(n)));
  const text = pickedChibanText(pick.list, base);
  const plain = (n: Neighbor) => (n.kuiki === base ? registryChiban(n.chiban) : `${kuikiLabelFrom(n.kuiki, base)} ${registryChiban(n.chiban)}`);
  const label = (n: Neighbor) => `${plain(n)}${roadLike(n) ? ROAD_LIKE_MARK : ""}`;
  const marked = numbered.filter(roadLike).map(plain);
  // 配置図があれば、隣の筆に方角を付けて北から時計回りに並べる（スマホ）
  const sides = pick.plan?.status === "ok" ? pick.plan.sides : undefined;
  const order = (n: Neighbor) => {
    const d = sides?.get(pickKey(n))?.dir;
    return d ? ["北", "北東", "東", "南東", "南", "南西", "西", "北西"].indexOf(d) : 99;
  };
  const sorted = sides ? [...numbered].sort((a, b) => order(a) - order(b)) : numbered;
  const plan = pick.renderPlan?.();
  return (
    <>
      {plan && <div className="mt-3 dense:mt-2">{plan}</div>}
      <div className="mt-3 flex items-center gap-2 dense:mt-2">
        <p className="min-w-0 flex-1 text-[12px] text-muted">
          境界が接している筆（{numbered.length}）{numbered.length > 0 && "。押して選ぶ"}
        </p>
        {numbered.length > 0 && (
          <button
            onClick={() => pick.set(all ? others : [...others, ...lots, ...numbered.filter((n) => roadLike(n) && chosen.has(pickKey(n)))])}
            className="-my-1 shrink-0 rounded-full px-2 py-1 text-[12px] font-semibold text-brand"
          >
            {all ? "選択を外す" : "すべて選ぶ"}
          </button>
        )}
      </div>
      {numbered.length > 0 ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {sorted.map((n) => (
            <PickChip
              key={pickKey(n)}
              label={label(n)}
              pre={sides?.get(pickKey(n))?.dir}
              on={chosen.has(pickKey(n))}
              onClick={() => {
                pick.toggle(n);
                pick.flash?.(n);
              }}
            />
          ))}
        </div>
      ) : (
        <p className="py-1 text-[13px] text-muted">地図データの中には見つかりませんでした</p>
      )}
      {marked.length > 0 && <p className="mt-1 text-[12px] text-muted">{roadLikeNote(marked)}</p>}
      {roads.length > 0 && <p className="mt-1 text-[12px] text-muted">ほかに{roads.join("・")}に接しています。</p>}
      {others.length > 0 && (
        <>
          <p className="mt-2 text-[12px] text-muted">地図で選んだ筆（押すと外す）</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {others.map((n) => (
              <PickChip key={pickKey(n)} label={`${label(n)}${pickKey(n) === self ? "（この土地）" : ""}`} on onClick={() => pick.toggle(n)} />
            ))}
          </div>
        </>
      )}
      <div className="mt-3 dense:mt-2">
        <PickCopy text={text} count={chosen.size} />
        {/* 選ぶ数で行が増えて板の大きさが変わらないよう、3行分の高さを取っておく（長いときは3行で切る。コピーする文は全部） */}
        <p className="mt-1 line-clamp-3 min-h-[4.5em] break-all text-[11.5px] leading-[1.5] text-muted">
          {text ? `コピーする文：${text}` : "地番の数字だけを「、」でつないでコピーします（町が違う筆は町の名前も付けます）。"}
        </p>
        {pick.onMap && (
          <button onClick={pick.onMap} className="mt-1 flex items-center gap-1 py-1 text-[12.5px] font-semibold text-brand">
            地図で筆を見ながら選ぶ
            <ChevronRightIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </>
  );
}

/** 選べる地番の札（選ぶと塗りつぶしてチェック）。pre は頭に付ける方角（スマホの配置図から） */
function PickChip({ label, on, onClick, pre }: { label: string; on: boolean; onClick: () => void; pre?: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[13px] leading-[1.5] dense:py-0.5 denser:px-2 denser:text-[12.5px] ${on ? "border-brand bg-brand font-semibold text-white" : "border-line text-ink"}`}
    >
      {/* 選んでも札の幅が変わらない（並びが折り返し直さない）よう、印の場所はいつも取っておく */}
      <Check className={`h-3 w-3 shrink-0 ${on ? "" : "opacity-0"}`} strokeWidth={3} />
      {pre && <span className={`text-[11px] font-medium ${on ? "text-white/75" : "text-muted"}`}>{pre}</span>}
      {label}
    </button>
  );
}

/** 選んだ地番をまとめてコピー */
function PickCopy({ text, count }: { text: string; count: number }) {
  const { done, copy } = useCopy();
  return (
    <button
      onClick={() => text && copy(text)}
      disabled={!text}
      className="bg-gold flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white disabled:opacity-40 dense:py-2"
    >
      <CopyIcon className="h-4 w-4" />
      {done ? "コピーしました" : count ? `選んだ地番をコピー（${count}筆）` : "コピーする地番を選んでください"}
    </button>
  );
}

function CopyAll({ text, count }: { text: string; count: number }) {
  const { done, copy } = useCopy();
  return (
    <button onClick={() => copy(text)} className="bg-gold flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white dense:py-2">
      <CopyIcon className="h-4 w-4" />
      {done ? "コピーしました" : `所在と地番をまとめてコピー（${count}筆）`}
    </button>
  );
}
