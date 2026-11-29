"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentType } from "react";
import { reloadKeepingSearch } from "@/lib/app/pending-search";
import { siteProblemText } from "@/lib/diag";
import { webglAvailable } from "@/lib/map-style";
import { importRetry } from "@/lib/net";
import type { LiveMapProps } from "./live-map";
import { useSiteProblem } from "./retry-button";

type MapProps = LiveMapProps & {
  /** 地図の部品を読めなかったときに下に出す静的な地図（あれば） */
  still?: React.ReactNode;
};

/** 地図の部品を読む（lib/net.ts の importRetry：読めなければ少し待って読み直し、オフラインの間はつながるまで待つ） */
const loadMap = () => importRetry(() => import("./live-map"), 3, "地図の部品").then((m) => m.default as ComponentType<MapProps>);

/**
 * 地図の部品を読めなかったとき：静的な地図（あれば）の上に、読めなかったことと「読み直す」。押すと部品を読み直し、読めたら地図を出す
 * （読めなければページを読み込み直す）。前は、画面全体が英語の「This page couldn't load」に変わっていた。
 * 新しい版が出て古いタブの部品が置き場から消えた・ログインが切れたと分かったら（lib/diag.ts の checkBuild）、そう言って「ページを読み込み直す」
 */
function MapUnread({ still, ...props }: MapProps) {
  const [Loaded, setLoaded] = useState<ComponentType<MapProps> | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = useSiteProblem();
  if (Loaded) return <Loaded {...props} />;
  return (
    <>
      {still}
      <div role="alert" className="absolute inset-0 flex items-center justify-center p-4">
        {/* 長い一言（新しい版が出た）は折り返す（PC はカルテが地図の右に重なるので、横に広げない） */}
        <div className="shadow-soft max-w-[320px] rounded-2xl border border-line bg-white px-4 py-3 text-center text-ink">
          <p className="text-[13px]">{busy ? "読み込み中…" : problem ? `地図を読み込めませんでした。${siteProblemText(problem)}` : "地図を読み込めませんでした"}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (problem) return reloadKeepingSearch();
              setBusy(true);
              // まずこの場で読み直す。読めなければ、ページを読み込み直す（物件は URL に入っている。Next.js は、一度読めなかった
              // CSS の塊をこの場では読み直さない・新しい版になって部品の名前が変わった、のどちらもページの読み込み直しで直る）
              import("./live-map").then(
                (m) => setLoaded(() => m.default as ComponentType<MapProps>),
                () => reloadKeepingSearch(),
              );
            }}
            className="mt-2 rounded-full border border-line px-3 py-1 text-[12px] text-brand disabled:opacity-60"
          >
            {problem ? "ページを読み込み直す" : "読み直す"}
          </button>
        </div>
      </div>
    </>
  );
}

// MapLibre GL（約1MB）は、動く地図を出すときにだけ読み込む。読み直しても読めなければ、地図の所にだけ MapUnread を出す
const LiveMap = dynamic<MapProps>(() => loadMap().catch(() => MapUnread), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-mint" />,
});

/** 動く地図。WebGL が使えない端末では fallback（静的なプレビューなど）を出す */
export function MapPanel({ fallback, ...props }: Omit<LiveMapProps, "onFail"> & { fallback: React.ReactNode }) {
  const [ok, setOk] = useState(() => typeof document !== "undefined" && webglAvailable());
  if (!ok) return <>{fallback}</>;
  return <LiveMap {...props} still={fallback} onFail={() => setOk(false)} />;
}
