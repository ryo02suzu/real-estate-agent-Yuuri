"use client";

// 最寄り駅と徒歩の目安（lib/roadmap/walk.ts）。近い順に3駅まで、駅名・路線・徒歩の分数（道路距離 80m を1分）・道路距離。
// 駅の出入口（OpenStreetMap。分からない駅は駅舎・駅の位置・ホーム）までの地図上の目安なので、広告に書くときは実際の道路距離で
// 確かめる旨を添える。スマホの一覧は、どこまで測ったか（「出入口まで」「ホームまで」）も書く（PC の見た目は変えない）。
// スマホのシートは、周辺施設（components/poi-card.tsx）があればタブで並べる
import { useEffect, useState } from "react";
import { lineLabel, nearestStations, STATION_CREDIT, TO_LABEL, type StationWalk } from "@/lib/roadmap/walk";
import { Fact } from "./fact";
import { ChevronRightIcon, TrainIcon } from "./icons";
import { Notes } from "./notes";
import { PoiList, type PoiState } from "./poi-card";
import { FailNote, RetryButton } from "./retry-button";
import { Wait } from "./wait";
import { failText, rowFailText } from "@/lib/app/load-words";
import { Sheet } from "./sheet";
import { Tabs } from "./tabs";
import { LOADING } from "@/lib/app/load-state";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

/** error の error：読めなかったわけ（失敗の種類と提供元。言い方を分けるのに使う） */
export type StationState = { status: "loading" } | { status: "error"; error?: NetError } | { status: "ok"; stations: StationWalk[] };

export function useStations(lat: number, lng: number): StationState {
  // 読み直すと key が変わる（lib/app/reload.ts）
  const key = useReadKey("stations", `${lat},${lng}`);
  const [state, setState] = useState<{ key: string; value: StationState }>();
  useEffect(() => {
    let alive = true;
    nearestStations(lat, lng)
      .then((stations) => alive && setState({ key, value: { status: "ok", stations } }))
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  return useReadState("stations", key, value);
}

/** 「徒歩約11分」か、歩いて行ける範囲に無ければ「直線約3.2km」 */
export function walkText(s: StationWalk): string {
  if (s.routed) return `徒歩約${s.minutes}分`;
  return `直線約${s.meters >= 1000 ? `${(s.meters / 1000).toFixed(1)}km` : `${Math.round(s.meters / 10) * 10}m`}`;
}

const distText = (m: number) => (m >= 1000 ? `約${(m / 1000).toFixed(1)}km` : `約${Math.round(m / 10) * 10}m`);

/**
 * いちばん近い駅の1行（「新横浜駅 徒歩約11分」）。押すとスマホは一覧が下から出る（周辺施設があれば「周辺施設」のタブも）。
 * PC は onOpen（パネルの中のカードまで動かす）を渡す。
 * スマホは学区と並ぶ狭い行なので、駅名と分数を優先し、「最寄り駅」の見出しと「ほか2駅」は PC だけ出す。駅が無ければ出さない
 */
export function StationLine({ state, pois, onOpen, tile }: { state: StationState; pois?: PoiState; onOpen?: () => void; tile?: boolean }) {
  const [open, setOpen] = useState(false);
  if (state.status === "ok" && state.stations.length === 0) return null;
  // 周辺施設のデータが無い（施設が1つも無い）ときは、駅だけのシート
  const withPois = pois && !(pois.status === "ok" && pois.pois.length === 0);
  const top = state.status === "ok" ? state.stations[0] : undefined;
  const more = state.status === "ok" ? state.stations.length - 1 : 0;
  return (
    <>
      {tile ? (
        // 見出しが「最寄り駅」なので「駅」は付けない。駅名が長ければ駅名を省き、徒歩の分数は残す（1段のときは「徒歩」も省く）
        <Fact
          icon={<TrainIcon className="h-3.5 w-3.5" />}
          label={withPois ? "最寄り駅・周辺施設" : "最寄り駅"}
          onClick={() => setOpen(true)}
          disabled={state.status !== "ok"}
          value={
            top ? (
              <span className="flex min-w-0 flex-1 items-center gap-1 whitespace-nowrap">
                <span className="min-w-0 truncate">{top.name}</span>
                <span className="shrink-0">
                  {top.routed ? (
                    <>
                      <span className="short:hidden">徒歩</span>約{top.minutes}分
                    </>
                  ) : (
                    walkText(top)
                  )}
                </span>
              </span>
            ) : state.status === "error" ? (
              "読み込めませんでした"
            ) : (
              "読み込み中…"
            )
          }
        />
      ) : (
      <button
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        disabled={state.status !== "ok"}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line bg-[#fcfaf6] px-2 py-1 text-left text-[12px] leading-[1.5] lg:py-1.5 lg:text-[13px] text-ink lg:hover:border-brand-light/60"
      >
        <TrainIcon className="h-3.5 w-3.5 shrink-0 text-brand-light" />
        <span className={onOpen ? "shrink-0 text-muted" : "sr-only"}>最寄り駅</span>
        {state.status === "loading" && <span className="truncate text-muted">{onOpen ? <Wait state={state} /> : "最寄り駅を読み込み中…"}</span>}
        {state.status === "error" && (
          // 前は「道路のデータを読み込めませんでした」（駅のファイルが読めないときだけ出るのに、道路のせいにしていた）
          <span className="truncate text-muted" title={failText("最寄り駅", state.error)}>
            {onOpen ? rowFailText(state.error) : "最寄り駅を読み込めませんでした"}
          </span>
        )}
        {top && (
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap">
            <span className="truncate">{top.name}駅</span>
            <b className="shrink-0 font-semibold">{walkText(top)}</b>
            {onOpen && more > 0 && <span className="truncate text-muted">ほか{more}駅</span>}
          </span>
        )}
        {state.status === "ok" && <ChevronRightIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />}
      </button>
      )}
      {!tile && state.status === "error" && <RetryButton source="stations" what="最寄り駅" className="self-center" />}
      {state.status === "ok" && !onOpen && (
        <Sheet title={withPois ? "最寄り駅・周辺施設（徒歩の目安）" : "最寄り駅（徒歩の目安）"} open={open} onClose={() => setOpen(false)}>
          {withPois ? (
            <Tabs names={["最寄り駅", "周辺施設"]} panels={[<StationList key="s" stations={state.stations} />, <PoiList key="p" state={pois} />]} />
          ) : (
            <StationList stations={state.stations} />
          )}
        </Sheet>
      )}
    </>
  );
}

/** 駅の一覧（駅名・路線・徒歩の分数・道路距離）と注意 */
export function StationList({ stations }: { stations: StationWalk[] }) {
  return (
    <div>
      <ul className="divide-y divide-line">
        {stations.map((s) => (
          <li key={s.name} className="py-2.5 dense:py-2 densest:py-1.5">
            <p className="flex flex-wrap items-baseline gap-x-2 text-ink">
              <b className="text-[16px] font-semibold">{s.name}駅</b>
              <span className="text-[15px] font-semibold text-brand">{walkText(s)}</span>
              {s.routed && (
                <span className="text-[12px] text-muted">
                  <span className="lg:hidden">{TO_LABEL[s.to ?? "platform"]}</span>
                  <span className="hidden lg:inline">道路距離</span>
                  {distText(s.meters)}（直線{distText(s.straight)}）
                </span>
              )}
            </p>
            <p className="text-[12.5px] leading-[1.6] text-muted">{s.lines.map(lineLabel).join("・")}</p>
          </li>
        ))}
      </ul>
      <Notes lead="道路距離 80m を1分とした目安です。広告には実際の道路距離で。" source="国土数値情報（鉄道データ）（国土交通省）・地理院地図Vector">
        <p>
          国土地理院の地図の道路をたどった、物件の地点から駅の出入口までの目安です（道路距離 80m を1分）。出入口の位置は OpenStreetMap のデータで、出入口が載っていない駅は駅舎か駅の位置、それも分からない駅はホームの位置までです。信号・歩道橋・地下通路は考えないので、広告に書くときは実際の道路距離で確かめてください。
          {stations.some((s) => !s.routed) && "「直線」は、歩いて行ける範囲（2km）に駅が無い・道がつながらないときの直線距離です。"}
        </p>
        <p>{STATION_CREDIT}</p>
      </Notes>
    </div>
  );
}

/** PC：パネルのカード */
export function StationCard({ state }: { state: StationState }) {
  if (state.status === "ok" && state.stations.length === 0) return null;
  return (
    <section className="rounded-2xl border border-line bg-white px-4 py-3 shadow-soft">
      <h3 className="flex items-center gap-1.5 text-[14.5px] font-bold text-ink">
        <TrainIcon className="h-4 w-4 text-brand-light" />
        最寄り駅（徒歩の目安）
      </h3>
      {state.status === "loading" && (
        <p className="mt-1 text-[12px] text-muted">
          <Wait state={state} />
        </p>
      )}
      {state.status === "error" && <FailNote what="最寄り駅" source="stations" error={state.error} className="mt-1 text-[12px] leading-[1.6] text-muted" />}
      {state.status === "ok" && <StationList stations={state.stations} />}
    </section>
  );
}
