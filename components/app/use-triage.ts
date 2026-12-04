"use client";

// 画面の部品の読み込みの状態（components/*-card.tsx のもの）を、要注意点と次にやること（lib/app/triage.ts）の入力にそろえる。
// スマホ（components/app/use-property.ts）と PC（components/result-view.tsx）の両方から使う
import { useMemo } from "react";
import { triageOf, type Triage, type TriageInput } from "@/lib/app/triage";
import type { LookupResult } from "@/lib/roadmap";
import type { Liquefaction } from "@/lib/roadmap/liquefaction";
import type { RirekiRecord } from "@/lib/roadmap/rireki";
import type { Zousei } from "@/lib/roadmap/zousei";
import type { BuildingState } from "../building-card";
import type { HazardState } from "../hazard-card";
import type { RoadsState } from "../nearby-roads";
import { parcelLines, type ParcelInfo } from "../parcel-card";
import type { ZoningState } from "../zoning-card";
import type { Loaded } from "./use-national";

type Ok = Extract<LookupResult, { status: "ok" }>;

export type TriageSources = {
  zoning: ZoningState;
  parcels: ParcelInfo;
  roads: RoadsState;
  hazard: HazardState;
  building: BuildingState;
  liq?: Loaded<Liquefaction | null>;
  zousei?: Loaded<Zousei>;
  rireki?: Loaded<RirekiRecord[]>;
  /** スマホだけ：建ぺい率・容積率の（参考）の値（lib/app/triage.ts の TriageInput.ratioRef） */
  ratioRef?: TriageInput["ratioRef"];
  /** スマホだけ：入れた町名が見つからず、別の町を出している（lib/app/triage.ts の TriageInput.townMiss） */
  townMiss?: TriageInput["townMiss"];
  /** 読み込みの状態だけを見るもの（読み込み中・読めなかったデータの一覧に入れる） */
  landPrice?: { status: string };
  stations?: { status: string };
  schools?: { status: string };
  around?: { status: string };
  deals?: { status: string };
  evac?: { status: string };
};

/** 筆の状態を、隣地の地番（登記の地番）の並びにして渡す */
function parcelsOf(info: ParcelInfo): TriageInput["parcels"] {
  if (info.status !== "ok") return info;
  const lines = parcelLines(info);
  return { status: "ok", parcel: info.parcel, kind: info.kind, neighbors: lines.neighbors, roadLike: lines.roadLike, accepted: info.accepted };
}

export function triageFrom(result: Ok, s: TriageSources): Triage {
  return triageOf({
    result,
    zoning: s.zoning,
    parcels: parcelsOf(s.parcels),
    roads: s.roads,
    hazard: s.hazard,
    building: s.building,
    liq: s.liq,
    zousei: s.zousei,
    rireki: s.rireki,
    ratioRef: s.ratioRef,
    townMiss: s.townMiss,
    landPrice: s.landPrice,
    stations: s.stations,
    schools: s.schools,
    around: s.around,
    deals: s.deals,
    evac: s.evac,
  });
}

/** 読み込みの状態が変わったときだけ出し直す（読み込みの状態だけを見るものは、状態の字が変わったときだけ） */
export function useTriage(result: Ok, s: TriageSources): Triage {
  const { zoning, parcels, roads, hazard, building, liq, zousei, rireki, ratioRef, townMiss } = s;
  const only = [s.landPrice, s.stations, s.schools, s.around, s.deals, s.evac].map((x) => x?.status ?? "").join("|");
  return useMemo(
    () => {
      const [landPrice, stations, schools, around, deals, evac] = only.split("|").map((status) => (status ? { status } : undefined));
      return triageFrom(result, { zoning, parcels, roads, hazard, building, liq, zousei, rireki, ratioRef, townMiss, landPrice, stations, schools, around, deals, evac });
    },
    [result, zoning, parcels, roads, hazard, building, liq, zousei, rireki, ratioRef, townMiss, only],
  );
}
