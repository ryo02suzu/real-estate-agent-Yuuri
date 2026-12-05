import type { Metadata, Viewport } from "next";
import { Jost, Noto_Sans_JP } from "next/font/google";
import "./globals.css";
// PC の「調査デスク」の見た目（.desk の中だけに効く。components/desktop-shell.tsx）
import "./desk.css";
import { BOOT_CHECK_SCRIPT, BOOT_PROBE, BOOT_TEXT } from "@/components/app/boot-check";
import { LAUNCH_CITY_SCRIPT } from "@/components/app/launch-city-script";
import { LAUNCH_SCRIPT } from "@/components/app/launch-script";
import { APP_ZOOM_SCRIPT } from "@/components/app/zoom";
import { EARLY_SEARCH_SCRIPT } from "@/components/app/early-search";
import { ResourceHints } from "@/components/app/resource-hints";
import { SKY_HEAD_SCRIPT } from "@/lib/app/sky-vars";

// 本文は Noto Sans JP を同梱し、どの端末でも同じ見た目にする。ロゴ文字（MICHILU）は Jost
// 太さは指定しない（太さを変えられる 1 つのファイルとして読む）。Google は太さを 4 つ頼んでも同じファイルを返すのに、
// 前は同じファイルを指す @font-face を太さごとに 4 回ずつ（496 個・約 378KB）書いていて、最初に描く前に読む CSS が重かった
// （PERF-04）。ファイル・字の形は同じで、画面で使う太さ（400〜700）はそのまま描く。700 より太い指定は前も 700 で描いていたので、
// 700 より太くしない（app/globals.css の 800 の一か所）
const notoSansJP = Noto_Sans_JP({ subsets: ["latin"], display: "swap", variable: "--font-noto-sans-jp" });
const jost = Jost({ weight: ["300", "400", "500"], subsets: ["latin"], display: "swap", variable: "--font-jost" });

export const metadata: Metadata = {
  title: "MICHILU（ミチル）",
  description: "不動産のための道路情報チェック。住所から市町村の公式道路図をその場所で開きます。",
  // ホーム画面に追加したアプリ（iPhone）：時刻・電池の帯の後ろまで画面を広げ、帯の字は白（帯の所は body の上の余白で、ページの上の色。
  // app/globals.css と components/app/mobile-app.tsx）。前は "default" で、帯が白いままだった
  appleWebApp: { capable: true, title: "MICHILU", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // ノッチ・ホームバーの余白は env(safe-area-inset-*) で取る
  // 時刻・電池の帯の色。スマホは新しいホームの写真の上の空の色（写真の上端をこの色からつなぐ。components/app/home.tsx の SKY）、
  // PC は今までの地の色
  themeColor: [
    { media: "(max-width: 1023px)", color: "#e6eff9" },
    { media: "(min-width: 1024px)", color: "#fbfaf8" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning：<head> のスクリプトが <html> の style に --app-zoom を書くため（React に DOM を優先させる）
    <html lang="ja" className={`${notoSansJP.variable} ${jost.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* 画面が動き出せないとき（古いブラウザ・部品を読めない）に、理由と次にすることを出す。読めるかの一行と、見張り（ES5）。
            ほかのスクリプトより先に置く（components/app/boot-check.ts） */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_PROBE }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_CHECK_SCRIPT }} />
        {/* スマホの画面の拡大率を、最初に描く前に決める（components/app/zoom.ts） */}
        <script dangerouslySetInnerHTML={{ __html: APP_ZOOM_SCRIPT }} />
        {/* 時間連動の空の色を、最初に描く前に決める（lib/app/sky-vars.ts。夜に開いても昼の空が一瞬出ない） */}
        <script dangerouslySetInnerHTML={{ __html: SKY_HEAD_SCRIPT }} />
        {/* アプリを開いたときの演出の種類（スマホの幅だけ。最初に描く前に html の data-launch に入れる。components/app/launch-script.ts） */}
        <script dangerouslySetInnerHTML={{ __html: LAUNCH_SCRIPT }} />
        {/* 長い版の「光の道の街」（React を待たずに、最初に描くときから動く。components/app/launch-city.js） */}
        <script dangerouslySetInnerHTML={{ __html: LAUNCH_CITY_SCRIPT }} />
        {/* 動き出す前に検索欄で「検索」を押したら、すぐ「調べています」を出す（React の覚える仕組みより先に聞く。components/app/early-search.ts） */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_SEARCH_SCRIPT }} />
      </head>
      <body className="flex h-dvh flex-col overflow-hidden">
        {/* 検索で最初に読みに行く所へ先につないでおく（<head> に preconnect を出す。components/app/resource-hints.tsx） */}
        <ResourceHints />
        {children}
        {/* JavaScript が切られているとき（components/app/boot-check.ts） */}
        <noscript>
          <div style={{ position: "fixed", inset: 0, zIndex: 2147483647, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "#fbfaf8", color: "#242e37", fontSize: 14, lineHeight: 1.7, textAlign: "center" }}>
            {BOOT_TEXT.noscript}
          </div>
        </noscript>
      </body>
    </html>
  );
}
