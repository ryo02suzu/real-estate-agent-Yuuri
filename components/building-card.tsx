"use client";

// 物件の地点の建物（国土交通省 PLATEAU の3D都市モデル）。用途・階数・構造（防火上の区分）・高さ・面積など。
// 建物ごとの代表点と範囲のタイル（lib/roadmap/building.ts）から、物件の筆の中にある建物・地点を範囲に含む建物を選ぶ。
// 形は持たないので「推定」とし、登記・建築確認の内容とは異なることがある旨を添える
import { useEffect, useMemo, useState } from "react";
import type { LookupResult } from "@/lib/roadmap";
import { buildingPick, buildingRows, buildingSummary, buildingTiles, type Building, type BuildingHit, type BuildingResult } from "@/lib/roadmap/building";
import { BUILDING_DATA, buildingsCover } from "@/lib/roadmap/building-data";
import { pmtilesBuildingSource } from "@/lib/roadmap/building-tiles";
import { BuildingIcon } from "./icons";
import { Notes } from "./notes";
import type { ParcelInfo } from "./parcel-card";
import { FailNote } from "./retry-button";
import { Wait } from "./wait";
import { LOADING, NONE } from "@/lib/app/load-state";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

type Ok = Extract<LookupResult, { status: "ok" }>;

export type BuildingState = { status: "none" } | { status: "loading" } | { status: "error"; error?: NetError } | { status: "ok"; result: BuildingResult; onParcel: boolean };

/**
 * 地点の建物を読む。建物のタイルは地点だけで決まるので、筆（地番）の読み込みと同時に読み、筆が分かったら筆の中にある建物を先に
 * 選ぶ（前は筆が分かってから読み始めたので、データ置き場が応答しないと、筆の約 30 秒のあとに建物でもう約 30 秒待ってから
 * 「読み込めず」になっていた）。PLATEAU の無い市区町村は none
 */
export function useBuilding(result: Ok, parcels: ParcelInfo): BuildingState {
  // 番地まで見つからず町の中心を出しているときは、そこにある建物は物件と関係ないので読まない
  const covered = buildingsCover(result.municipality.codes) && !(result.approximate && !result.picked && !result.parcel);
  const parcel = parcels.status === "ok" ? parcels.parcel : undefined;
  const ready = parcels.status !== "loading";
  const key = useReadKey("building", `${result.lat},${result.lng}`);
  // 読んだタイル（読めなかったときは、そのまま画面の「読み込めず」の値）
  const [state, setState] = useState<{ key: string; value: { status: "ok"; tiles: (Building[] | null)[] } | Extract<BuildingState, { status: "error" }> }>();
  useEffect(() => {
    if (!covered) return;
    let alive = true;
    buildingTiles(result.lat, result.lng, pmtilesBuildingSource)
      .then((tiles) => alive && setState({ key, value: { status: "ok", tiles } }))
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点と読み直しの回数が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, covered]);
  const got = state?.key === key ? state.value : LOADING;
  // 読めなかったら筆を待たずに「読み込めず」。読めたら、筆が分かってから選ぶ（筆を読めなかった・無いときは地点だけで）
  const value = useMemo((): BuildingState => {
    if (got.status !== "ok") return got;
    if (!ready) return LOADING;
    const polygons = parcel?.pieces.flatMap((p) => p.polygons);
    const r = buildingPick(result.lat, result.lng, got.tiles, polygons);
    return r ? { status: "ok", result: r, onParcel: !!polygons } : NONE;
  }, [got, ready, parcel, result.lat, result.lng]);
  const read = useReadState("building", key, covered ? value : NONE);
  if (!covered) return NONE;
  return read;
}

/** 建物の行（名称・用途・階数・構造・高さ・面積・調査年） */
function Rows({ hit }: { hit: BuildingHit }) {
  return (
    <dl className="divide-y divide-line/70">
      {buildingRows(hit.building).map((r) => (
        <div key={r.label} className="flex gap-3 py-1.5">
          <dt className="w-[6.5em] shrink-0 text-[12.5px] leading-[1.65] text-muted">{r.label}</dt>
          <dd className="min-w-0 flex-1 text-[14.5px] font-semibold leading-[1.5] text-ink">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 地点の建物の中身（PC のカード・スマホの地番の一覧の中） */
export function BuildingDetail({ state }: { state: Exclude<BuildingState, { status: "none" }> }) {
  if (state.status === "loading")
    return (
      <p className="text-[12px] text-muted">
        <Wait state={state} text="建物のデータを読み込んでいます…" />
      </p>
    );
  if (state.status === "error") return <FailNote what="建物のデータ" source="building" error={state.error} />;
  const { hit, others } = state.result;
  return (
    <div>
      {hit ? (
        <>
          <p className="text-[12px] text-muted">{hit.onParcel ? "物件の筆の上の建物（推定）" : "地点の建物（推定）"}</p>
          <Rows hit={hit} />
          {hit.building.usage === undefined && hit.building.above === undefined && (
            <p className="mt-1 text-[12px] text-muted">この市区町村のデータには、用途・階数が入っていません。</p>
          )}
        </>
      ) : (
        <p className="text-[13.5px] text-ink">この地点に建物はありません（データの時点で空き地・駐車場・道路など）。</p>
      )}
      {others.length > 0 && (
        <p className="mt-1.5 text-[12.5px] leading-[1.6] text-ink">
          同じ筆の上にほかに{others.length}棟：{others.slice(0, 3).map((o) => buildingSummary(o.building)).join("／")}
          {others.length > 3 && " ほか"}
        </p>
      )}
      <Notes
        lead="地点から推定した建物です。登記・建築確認の内容とは異なることがあります。"
        source={
          <a href="https://www.mlit.go.jp/plateau/" target="_blank" rel="noreferrer" className="underline">
            PLATEAU（国土交通省）
          </a>
        }
      >
        <p>
          国土交通省 PLATEAU の3D都市モデルの建物の属性です（都市計画基礎調査などをもとにしたもの）。建物の形は使っていないので、地点の建物は推定です。登記・建築確認の内容とは異なることがあります。構造は防火上の区分（耐火造・準耐火造・防火造・木造など）です。
        </p>
        <p>出典：「3D都市モデル（Project PLATEAU）」（国土交通省）を加工して作成{BUILDING_DATA.edition && `（${BUILDING_DATA.edition}）`}</p>
      </Notes>
    </div>
  );
}

/** PC：地図の左のパネルのカード（PLATEAU の無い市区町村では出さない） */
export function BuildingCard({ state }: { state: BuildingState }) {
  if (state.status === "none") return null;
  return (
    <section className="shadow-soft rounded-2xl border border-white bg-white p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
        <BuildingIcon className="h-4 w-4 text-brand-light" />
        建物（参考）
      </h3>
      <BuildingDetail state={state} />
    </section>
  );
}
