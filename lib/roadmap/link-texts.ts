// 地図ボタンの説明（何が開くか）と、開いたあとの操作の手順。PC の地図ボタン（components/result-view.tsx の MapButton）と、
// スマホの「道路」タブ（lib/app/road-guide.ts）が同じ文を使う
import type { ResolvedLink } from "./municipalities";

/**
 * 地図ボタンの説明（何が開くか）と、開いたあとの操作の手順。
 * centered：PDF を物件の場所を真ん中にして拡大して開く（PC の Chrome・Firefox。lib/roadmap/sheet-pdf.ts）
 */
export function linkTexts(
  link: ResolvedLink,
  agree?: boolean,
  copyHint = "上の「住所コピー」を押し、地図の住所検索に貼り付けてください。",
  centered = false,
): { sub: string; tip?: string } {
  const sheet = link.sheet;
  const sub = sheet
    ? sheet.zip
      ? `物件の図面は ${sheet.label}（県のページの ZIP の中）`
      : sheet.howto
      ? `物件が載っている図（${sheet.label}）の場所で地図が開きます`
      : sheet.whole
        ? centered
          ? "市全体の図を物件のあたりで拡大して開きます"
          : "市全体の図が開きます"
        : centered
          ? `図（${sheet.label}）を物件のあたりで拡大して開きます`
          : `物件が載っている図（${sheet.label}）が開きます`
    : link.pinpoint
      ? link.verified
        ? agree
          ? "利用規約に同意すると、物件の場所が開きます"
          : "物件の場所が開きます"
        : // 物件の場所を指定して開く作りだが、その場所で開くことを実際に確かめていない地図は、そう言い切らない
          agree
          ? "利用規約に同意すると、物件の場所を指定して開きます（開く位置は地図で確かめてください）"
          : "物件の場所を指定して開きます（開く位置は地図で確かめてください）"
      : "地図の入口が開きます";
  // 開いたあとに操作が要る地図は、その手順を出す。入口しか開けない地図は住所の貼り付けを案内
  // 複数ページのPDF（北区など）はページを添える。iPhone ではページ指定が効かないことがある
  const page = sheet?.url.match(/#page=(\d+)/)?.[1];
  const tip = sheet
    ? sheet.howto
      ? `${sheet.howto}物件は図の${sheet.where}あたりです。`
      : `物件は図の${sheet.where}あたりです${page ? `（PDFの${page}ページ目）` : ""}。`
    : (link.tip ?? (link.pinpoint ? undefined : copyHint));
  return { sub, tip };
}

/** 地図を開くと利用規約の同意画面が出ることがある、と添える一言（docs/features.md の 4 の決め：同意のあと物件の場所が中心で開く） */
export const TERMS_NOTE = "地図によっては、最初に利用規約の同意画面が出ます。同意すると、物件の場所が中央に出ます。";

/**
 * 同意の一言を添えるか（R13）：物件の場所で開くと確かめた地図（pinpoint・verified）があり、その地図の開き方の文がまだ同意のことを
 * 言っていないときだけ。前は物件の場所を指定して開く地図が 1 つでもあれば言い切っていた（物件の場所で開くと確かめていない地図・
 * 開き方の文で同意の手順を言っている地図にも）。言い方は「地図によっては」（同意の画面の無い地図もある）
 */
export function termsNote(links: readonly ResolvedLink[]): string | undefined {
  const sure = links.filter((l) => l.pinpoint && l.verified);
  return sure.length && !sure.some((l) => (l.tip ?? "").includes("同意")) ? TERMS_NOTE : undefined;
}
