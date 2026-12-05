"use client";

// 画面を描けなくなったとき（遅れて読む画面の部品を読めない・古いタブで新しい版の部品が無いなど）の画面。前は英語の
// 「This page couldn't load」になっていた（Next.js の error.js）。「ページを読み込み直す」は、調べていた住所・地点を URL に入れてから
// 読み込み直す（lib/app/pending-search.ts。読み込み直すと、その住所でもう一度調べる）。
// 開いたら、新しい版が出て古いタブの部品が置き場から消えた・保護されたプレビューのログインが切れた、のどちらかを確かめ（lib/diag.ts の
// checkBuild。読めなかった部品とこのサイトを 1 回ずつ読み直す）、分かればそう言う（分からなければ今までの言い方）
import { useEffect, useState } from "react";
import { useOffline } from "@/components/use-offline";
import { reloadKeepingSearch } from "@/lib/app/pending-search";
import { markBooted } from "@/components/app/boot-check";
import { checkBuild, siteProblem, siteProblemText, type SiteProblem } from "@/lib/diag";

export default function ErrorPage({ error }: { error: unknown }) {
  // オフラインのまま読み込み直すと、ブラウザの「接続できません」になるので、そのときは一言添える
  const offline = useOffline();
  const [problem, setProblem] = useState<SiteProblem | null>(siteProblem);
  // React は動いている（<head> の見張りの案内を重ねない。components/app/boot-check.ts）
  useEffect(markBooted, []);
  useEffect(() => {
    let alive = true;
    void checkBuild(error).then((p) => alive && p && setProblem(p));
    return () => {
      alive = false;
    };
  }, [error]);
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center px-4">
      <div role="alert" className="shadow-soft w-full max-w-[420px] rounded-2xl border border-line bg-white p-5 text-ink">
        <h1 className="text-[16px] font-semibold">画面の一部を読み込めませんでした</h1>
        <p className="mt-2 text-[13px] leading-[1.7] text-muted">
          {problem
            ? `${siteProblemText(problem)}（調べていた住所で、もう一度調べます）。`
            : "通信が途切れたか、MICHILU が新しい版になったため、画面の部品を読み込めませんでした。ページを読み込み直すと、調べていた住所でもう一度調べます。"}
        </p>
        {offline && <p className="mt-2 text-[13px] leading-[1.7] text-[#8a4f3a]">オフラインです。つながってから押してください。</p>}
        <button
          type="button"
          onClick={reloadKeepingSearch}
          className="mt-4 w-full rounded-2xl bg-gradient-to-r from-brand-light to-brand py-2.5 text-[14px] font-bold text-white shadow-soft"
          style={{ color: "#fff" }}
        >
          ページを読み込み直す
        </button>
      </div>
    </main>
  );
}
