"use client";

// スマホの新しい見た目（紺）で、1つの物件について読むデータをまとめる。今までの部品の読み込み（用途地域・筆・道路・ハザード・建物・地価・
// 学区・駅）に、周辺環境の画面で使う施設（地図の印と飲食店の数）と、ハザードの画面の指定緊急避難場所を足す。
// どれもブラウザから国・自治体・OpenStreetMap のデータを直接読み、物件の住所を自前のサーバーに送らない
import { useEffect, useMemo, useState } from "react";
import type { LookupResult } from "@/lib/roadmap";
import { dealCity, dealsInTown, DEALS_DATA, loadDeals, type DealRecord } from "@/lib/roadmap/deals";
import { browserJsonFetcher, evacSitesNear, type EvacSite } from "@/lib/roadmap/evac";
import { facilitiesNear, withNationalHospitals } from "@/lib/roadmap/facilities";
import { nearbyPois, nearestOf, POI_DATA, POI_EXTRA, POI_ORDER, type Poi, type PoiWalk } from "@/lib/roadmap/poi";
import { pmtilesPoiSource } from "@/lib/roadmap/poi-tiles";
import { routedOk, walkMinutes, walkTo } from "@/lib/roadmap/walk";
import { ratioHint, refLandList } from "@/lib/app/ratio-hint";
import { HAS_DINING_DATA } from "@/lib/app/scores";
import { useBuilding } from "../building-card";
import { useHazard } from "../hazard-card";
import { useLandPrices } from "../land-price-card";
import { useNearbyRoads } from "../nearby-roads";
import { useParcelInfo } from "../parcel-card";
import type { PoiState } from "../poi-card";
import { useSchools } from "../school-card";
import { useStations } from "../station-card";
import { useZoning } from "../zoning-card";
import { useLiquefaction, useRireki, useZousei } from "./use-national";
import { useTriage } from "./use-triage";
import { LOADING, NONE } from "@/lib/app/load-state";
import { useReadKey, useReadState } from "@/lib/app/reload";
import { netErrorOf, type NetError } from "@/lib/net";

export type Ok = Extract<LookupResult, { status: "ok" }>;

/** 飲食店の数を数える範囲（m） */
export const DINING_RADIUS = 500;

export type AroundState =
  | { status: "loading" }
  | { status: "error"; error?: NetError }
  | {
      status: "ok";
      /** 種類ごとの最寄り（生活環境の種類と飲食店） */
      nearest: PoiWalk[];
      /** 半径500m以内の飲食店の数（飲食店のデータが無ければ undefined） */
      dining?: number;
      /** 歩いて行ける範囲（約1.2km）の施設すべて（近い順） */
      all: (Poi & { straight: number })[];
    };

/** 施設のデータが無いとき（描くたびに同じ値を返す。lib/app/load-state.ts） */
const NO_POI_DATA: AroundState = { status: "ok", nearest: [], all: [] };

/** 周辺環境の画面の施設（最寄り・飲食店の数・地図の印） */
export function useAround(lat: number, lng: number): AroundState {
  // 読み直すと key が変わる（lib/app/reload.ts）
  const key = useReadKey("around", `${lat},${lng}`);
  const [state, setState] = useState<{ key: string; value: AroundState }>();
  useEffect(() => {
    if (!POI_DATA.url) return;
    let alive = true;
    (async () => {
      // 病院は国のデータ（OpenStreetMap には近くの病院が無いことがある）
      const [pois, facilities] = await Promise.all([nearbyPois(lat, lng, pmtilesPoiSource), facilitiesNear(lat, lng)]);
      const all = withNationalHospitals(pois, facilities);
      const nearest = await nearestOf(lat, lng, all, [...POI_ORDER, ...POI_EXTRA]);
      const dining = HAS_DINING_DATA ? all.filter((p) => p.kind === 13 && p.straight <= DINING_RADIUS).length : undefined;
      return { status: "ok", nearest, dining, all } as const;
    })()
      .then((value) => alive && setState({ key, value }))
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  const shown = useReadState("around", key, POI_DATA.url ? value : NO_POI_DATA);
  if (!POI_DATA.url) return NO_POI_DATA;
  return shown;
}

export type EvacWalk = EvacSite & { walk?: { meters: number; minutes: number } };
export type EvacState = { status: "loading" } | { status: "error"; error?: NetError } | { status: "ok"; sites: EvacWalk[] };

/** 近くの指定緊急避難場所（3つまで・3km 以内）と、道路をたどった徒歩の目安 */
export function useEvacuation(lat: number, lng: number): EvacState {
  const key = useReadKey("evac", `${lat},${lng}`);
  const [state, setState] = useState<{ key: string; value: EvacState }>();
  useEffect(() => {
    let alive = true;
    evacSitesNear(lat, lng, browserJsonFetcher)
      .then(async (sites) => {
        if (!alive) return;
        setState({ key, value: { status: "ok", sites } });
        const dist = await walkTo(
          lat,
          lng,
          sites.map((s, id) => ({ id, points: [s.at] })),
        ).catch(() => new Map<number, number>());
        const walked = sites.map((s, id) => {
          const d = dist.get(id);
          return routedOk(d, s.straight) ? { ...s, walk: { meters: d, minutes: walkMinutes(d) } } : s;
        });
        if (alive) setState({ key, value: { status: "ok", sites: walked } });
      })
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に地点が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = state?.key === key ? state.value : LOADING;
  return useReadState("evac", key, value);
}

export type DealsState =
  | { status: "none" }
  /** まだ読んでいない（相場の画面を開くまで読まない。PERF-02） */
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error?: NetError }
  | {
      status: "ok";
      /** 市区町村の名前（「東京都渋谷区」） */
      city: string;
      /** 物件と同じ町の事例（新しい順） */
      town: DealRecord[];
      /** 市区町村全体の事例（新しい順） */
      all: DealRecord[];
    };

/** 相場の画面を開くまでの取引事例（描くたびに同じ値を返す。lib/app/load-state.ts） */
const IDLE = { status: "idle" } as const;

/**
 * 実際の取引事例（不動産情報ライブラリ）。データがまだ無い（API キーの登録待ち）・データの無い市区町村は none。
 * want：相場の画面（スマホの「相場」のタブ・PC の「価格」の項目と取引事例の一覧）を出している。市区町村ごとのファイルは大きい
 * （東京 23 区で約 0.8MB。置き場所が圧縮して送らない）ので、前のように調べたらすぐ全部の物件で読むのをやめ、その画面を開いたときに
 * 読む（PERF-02）。一度開いた物件は、ほかの画面に移っても読んだまま。読む前は idle（読み込み中・読めなかったデータに入れない。
 * 書類・コピー・印刷は取引事例を使わない）
 */
export function useDeals(result: Ok, want = true): DealsState {
  const code = DEALS_DATA.url ? dealCity(result.municipality.codes, result.matchedAddress) : undefined;
  const key = useReadKey("deals", `${code ?? ""}|${result.town}`);
  const [state, setState] = useState<{ key: string; value: DealsState }>();
  // 相場の画面を開いた物件（市区町村と町）。開いたら、閉じても読んだまま
  const place = `${code ?? ""}|${result.town}`;
  const [opened, setOpened] = useState<string>();
  if (want && code && opened !== place) setOpened(place);
  const go = !!code && (want || opened === place);
  useEffect(() => {
    if (!code || !go) return;
    let alive = true;
    loadDeals(code)
      .then((file) => {
        if (!alive) return;
        if (!file) return setState({ key, value: { status: "none" } });
        setState({ key, value: { status: "ok", city: DEALS_DATA.cities[code] ?? "", town: dealsInTown(file.records, result.town), all: file.records } });
      })
      .catch((e) => alive && setState({ key, value: { status: "error", error: netErrorOf(e) } }));
    return () => {
      alive = false;
    };
    // key に市区町村と町が入っている
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, go]);
  const value = state?.key === key ? state.value : LOADING;
  const shown = useReadState("deals", key, code ? (go ? value : IDLE) : NONE);
  if (!code) return NONE;
  return shown;
}

/**
 * 1つの物件で読むデータすべて。open.deals：相場の画面を出している（取引事例は、そのときに読む。useDeals）。
 * 省くと今までどおりすぐ読む（点検の画面）
 */
export function useProperty(result: Ok, open: { deals: boolean } = { deals: true }) {
  const { lat, lng, municipality: m } = result;
  const zoning = useZoning(lat, lng, m);
  const parcels = useParcelInfo(result);
  const roads = useNearbyRoads(result.links, lat, lng);
  const hazard = useHazard(lat, lng, m);
  const building = useBuilding(result, parcels);
  // 取引事例の画面に地価の地点を並べるので、ふだんより多めに読む（共有・下書きには近い5つ）
  const landPrice = useLandPrices(lat, lng, 12);
  const schools = useSchools(lat, lng);
  const stations = useStations(lat, lng);
  const around = useAround(lat, lng);
  const evac = useEvacuation(lat, lng);
  const deals = useDeals(result, open.deals);
  // 国の地点データ（液状化の発生傾向・大規模盛土造成地・災害履歴）。ハザードの画面と、要注意点に使う
  const liq = useLiquefaction(lat, lng);
  const zousei = useZousei(lat, lng);
  const rireki = useRireki(lat, lng);
  // 共有の文面・下書き・調査メモには、今までどおり生活環境の種類だけ（飲食店は入れない）
  // （読み込みの状態が変わったときだけ作り直す。描くたびに新しい値にしない。lib/app/load-state.ts）
  const pois: PoiState = useMemo(() => (around.status === "ok" ? { status: "ok", pois: around.nearest.filter((p) => POI_ORDER.includes(p.kind)) } : around), [around]);
  // 調査メモ・PC の地価のカードに出す近い 5 地点。代表の地点は全部の地点から見出し・スマホと同じに選び、5 地点の外なら 5 番目と入れ替える（lib/app/ratio-hint.ts）
  const youto = zoning.status === "ok" ? zoning.zoning.youto[0]?.name : undefined;
  const landPrice5 = useMemo(() => (landPrice.status === "ok" ? { ...landPrice, hits: refLandList(landPrice.hits, youto) } : landPrice), [landPrice, youto]);
  // 都市計画のデータに建ぺい率・容積率が無い市で、画面に（参考）として出す近くの同じ用途地域の地点の値（要注意点の文にも入れる）
  const ratioRef = useMemo(() => {
    const y = zoning.status === "ok" ? zoning.zoning.youto[0] : undefined;
    return y && (!y.bcr || !y.far) && landPrice.status === "ok" ? ratioHint(y.name, landPrice.hits) : undefined;
  }, [zoning, landPrice]);
  // この物件で問題になりそうな所と、次にやること（読み込みの状態が変わるたびに出し直す）
  const triage = useTriage(result, { zoning, parcels, roads, hazard, building, liq, zousei, rireki, ratioRef, townMiss: result.miss, landPrice, stations, schools, around, deals, evac });
  return { zoning, parcels, roads, hazard, building, landPrice, landPrice5, schools, stations, around, pois, evac, deals, liq, zousei, rireki, triage };
}

export type PropertyData = ReturnType<typeof useProperty>;
