"use client";

// 周辺施設（販売図面の「生活環境」）と徒歩の目安（lib/roadmap/poi.ts）。スーパー・コンビニ・病院などの種類ごとに、いちばん近い施設と
// 徒歩の分数（道路距離 80m を1分）・道路距離。施設の位置までの目安で、OpenStreetMap に無い施設もあるので、広告には実際の道のりで確かめる旨を添える
import { useEffect, useState } from "react";
import { facilitiesNear, withNationalHospitals } from "@/lib/roadmap/facilities";
import { nearbyPois, nearestOf, POI_CREDIT, POI_DATA, POI_NOTE, POI_ORDER, POI_SOURCES, poiWalkText, type PoiWalk } from "@/lib/roadmap/poi";
import { pmtilesPoiSource } from "@/lib/roadmap/poi-tiles";
import { ShopIcon } from "./icons";
import { Notes } from "./notes";
import { FailNote } from "./retry-button";
import { Wait } from "./wait";
import { LOADING } from "@/lib/app/load-state";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

export type PoiState = { status: "loading" } | { status: "error"; error?: NetError } | { status: "ok"; pois: PoiWalk[] };

const NONE: PoiState = { status: "ok", pois: [] };

/** 物件のまわりの周辺施設（データが置かれていなければ空） */
export function usePois(lat: number, lng: number): PoiState {
  // 物件の画面の周辺施設（components/app/use-property.ts の useAround）と同じ読み直しの種類
  const key = useReadKey("around", `${lat},${lng}`);
  const [state, setState] = useState<{ key: string; value: PoiState }>();
  useEffect(() => {
    if (!POI_DATA.url) return;
    let alive = true;
    (async () => {
      // 病院は国のデータ（OpenStreetMap には近くの病院が無いことがある）
      const [pois, facilities] = await Promise.all([nearbyPois(lat, lng, pmtilesPoiSource), facilitiesNear(lat, lng)]);
      return nearestOf(lat, lng, withNationalHospitals(pois, facilities), POI_ORDER);
    })()
      .then((pois) => alive && setState({ key, value: { status: "ok", pois } }))
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  const shown = useReadState("around", key, POI_DATA.url ? value : NONE);
  if (!POI_DATA.url) return NONE;
  return shown;
}

/** 施設の一覧（種類・名前・徒歩の目安）と注意・出典。シートで入りきらなければ詰める（components/sheet.tsx の useDense） */
export function PoiList({ state }: { state: PoiState }) {
  if (state.status === "loading")
    return (
      <p className="py-2 text-[13px] text-muted">
        <Wait state={state} text="周辺の施設を読み込んでいます…" />
      </p>
    );
  if (state.status === "error") return <FailNote what="施設のデータ" source="around" error={state.error} className="py-2 text-[13px] leading-[1.6] text-muted" />;
  if (!state.pois.length) return <p className="py-2 text-[13px] text-muted">歩いて行ける範囲（約1.2km）に、データにある施設がありません。</p>;
  return (
    <div>
      <dl className="divide-y divide-line/70">
        {state.pois.map((w) => (
          <div key={w.kind} className="flex items-baseline gap-2 py-1.5 text-[13.5px] leading-[1.5] dense:py-1 denser:text-[13px] densest:py-[2px] densest:leading-[1.35]">
            <dt className="w-[6.5em] shrink-0 text-[12px] text-muted">{w.label}</dt>
            <dd className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
              <span className="min-w-0 truncate text-ink">{w.name}</span>
              <b className={`shrink-0 font-semibold ${w.routed ? "text-brand" : "text-muted"}`}>{poiWalkText(w)}</b>
            </dd>
          </div>
        ))}
      </dl>
      <Notes lead="施設の位置までの目安です。今もあるかと実際の道のりを確かめてください。" source={POI_SOURCES}>
        <p>{POI_NOTE}。</p>
        <p>{POI_CREDIT}</p>
      </Notes>
    </div>
  );
}

/** PC：パネルのカード（データが無い・近くに施設が無ければ出さない） */
export function PoiCard({ state }: { state: PoiState }) {
  if (state.status === "ok" && state.pois.length === 0) return null;
  return (
    <section className="rounded-2xl border border-line bg-white px-4 py-3 shadow-soft">
      <h3 className="flex items-center gap-1.5 text-[14.5px] font-bold text-ink">
        <ShopIcon className="h-4 w-4 text-brand-light" />
        周辺施設（徒歩の目安）
      </h3>
      <PoiList state={state} />
    </section>
  );
}
