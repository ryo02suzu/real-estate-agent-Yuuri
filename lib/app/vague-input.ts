// 入力が足りない（番地だけ・都道府県だけ・市区町村だけ）ときの見出しと説明。PC（components/result-view.tsx）とスマホ
// （components/app/pages.tsx）で同じ字（COPY-14。前は「1-2-3」が遠くの町の物件に、「東京都」「渋谷区」が「（町の中心）」の物件になった）。
// 例は、いつも使う公開の住所（受付の例と同じ）
import type { LookupResult } from "@/lib/roadmap";

export type VagueReason = NonNullable<Extract<LookupResult, { status: "not_found" }>["reason"]>;

export function vagueInput(reason: VagueReason): { title: string; body: string } {
  if (reason === "numbers")
    return {
      title: "番地だけでは調べられません",
      body: "市区町村と町名から入れてください（例：渋谷区神南1-19-11）。地番も、町名のあとに続けます（例：地番 渋谷区神南1丁目34-1）。",
    };
  if (reason === "pref") return { title: "都道府県だけでは調べられません", body: "市区町村と町名から、番地まで入れてください（例：渋谷区神南1-19-11）。" };
  return { title: "市区町村だけでは調べられません", body: "町名と番地を続けて入れてください（例：渋谷区神南1-19-11）。" };
}
