"use client";

// いちばん外側（ルートのレイアウト）まで描けなくなったときの画面（Next.js の global-error.js）。自分で <html>・<body> を持ち、
// アプリの CSS は入らないので、色と形はここに直接書く（app/globals.css の墨色・灰色・茶色・線の色と同じ）。
// 「ページを読み込み直す」は、調べていた住所・地点を URL に入れてから読み込み直す（lib/app/pending-search.ts）。
// 新しい版が出た・ログインが切れたと分かれば、そう言う（lib/diag.ts の checkBuild。app/error.tsx と同じ）
import { useEffect, useState } from "react";
import { reloadKeepingSearch } from "@/lib/app/pending-search";
import { markBooted } from "@/components/app/boot-check";
import { checkBuild, siteProblem, siteProblemText, type SiteProblem } from "@/lib/diag";

const INK = "#242e37";
const MUTED = "#6c6f74";
const LINE = "#ebe4d8";

export default function GlobalError({ error }: { error: unknown }) {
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
    <html lang="ja">
      <head>
        <title>MICHILU（ミチル）</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body style={{ margin: 0, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box", background: "#fbfaf8", color: INK, fontFamily: '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif' }}>
        <div role="alert" style={{ width: "100%", maxWidth: 420, boxSizing: "border-box", padding: 20, borderRadius: 16, border: `1px solid ${LINE}`, background: "#fff", boxShadow: "0 1px 3px rgba(36,46,55,0.08)" }}>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>画面の一部を読み込めませんでした</h1>
          <p style={{ margin: "8px 0 0", fontSize: 13, lineHeight: 1.7, color: MUTED }}>
            {problem
              ? `${siteProblemText(problem)}（調べていた住所で、もう一度調べます）。`
              : "通信が途切れたか、MICHILU が新しい版になったため、画面の部品を読み込めませんでした。ページを読み込み直すと、調べていた住所でもう一度調べます。"}
          </p>
          <button
            type="button"
            onClick={reloadKeepingSearch}
            style={{ marginTop: 16, width: "100%", padding: "10px 0", border: 0, borderRadius: 16, background: "linear-gradient(to right, #c49a5c, #8a6632)", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}
          >
            ページを読み込み直す
          </button>
        </div>
      </body>
    </html>
  );
}
