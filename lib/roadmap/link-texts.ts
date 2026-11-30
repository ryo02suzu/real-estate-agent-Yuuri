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
 * 開くと最初に利用規約・利用条件の同意の画面が出る地図の仕組み（URL の形で見分ける）。根拠：wagmap・Sonicweb・ALANDIS・GeoCloud は
 * 利用条件への同意が要る（docs/features.md の 22・23、docs/saitama-research.md の蓮田市の Sonicweb「同意画面は「はい」」、
 * docs/aichi-research.md の wagmap「同意の画面の先」）。machi-info の同意のページ・open-map.jp・とっとりジオマップは同意のページを通る
 * （lib/roadmap/vendors.ts）。ArcGIS の地図（柏崎市・八王子市など。同意の画面の部品が無い）・PDF の図は入れない。確かめていない仕組み
 * （cloudgis・geogeo など）も入れない（無い画面を「出ます」と言わない）
 */
const CONSENT: RegExp[] = [
  // wagmap（www2.wagmap.jp・マッピングぐんま・横浜市 iマッピー・岐阜県の地図）
  /\/Map\?mid=\d+&mpx=/,
  /\/\/www\.sonicweb-asp\.jp\//,
  /\/autologin_jswebgis\?/,
  // GeoCloud（新版 /mp/<地図ID>・旧版 ?…mp=…&ll=。市・県の独自ドメインも）
  /\.geocloud\.jp\/|\.kukanjoho\.jp\/|\/mp\/\d+\?z=\d+&ll=|[?&]mp=\d+[^#]*&ll=/,
  /\/\/www\.machi-info\.jp\/machikado\//,
  /\/\/open-map\.jp\//,
  /\.tottori-geomap\.jp\//,
];

/** 開くと同意の画面が出る仕組みの地図か */
export const consentScreen = (url: string): boolean => CONSENT.some((r) => r.test(url));

/**
 * 同意の一言を添えるか（R13）：道路種別の図（参考の地図ではない）のうち、物件の場所で開くと確かめた地図（pinpoint・verified）で、
 * 開くと同意の画面が出る仕組みのもの（consentScreen）があり、その地図の開き方の文がまだ同意のことを言っていないときだけ。
 * 前は物件の場所で開くと確かめた地図があれば、同意の画面の無い地図（柏崎市・八王子市の ArcGIS）や、参考の地図しか無い市町村（戸田市・
 * 川越市）にも出していた。offline：道路種別の図がネットに無い市町村（地図は全部参考の地図）。言い方は「地図によっては」
 */
export function termsNote(links: readonly ResolvedLink[], offline = false): string | undefined {
  if (offline) return undefined;
  const sure = links.filter((l) => l.kind !== "public_road" && l.pinpoint && l.verified && consentScreen(l.url));
  return sure.length && !sure.some((l) => (l.tip ?? "").includes("同意")) ? TERMS_NOTE : undefined;
}
