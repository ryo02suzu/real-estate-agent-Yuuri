// 物件を URL のどこに入れるか。「#」の後ろ（ハッシュ）に入れる：ハッシュはサーバー（Vercel）に送られないので、リロード・共有リンク・
// ブックマークから開いても、住所・座標が外に出ない。「?」の後ろ（クエリ）に入れていた古いリンク（?q=…、?ll=…）も読めるようにし、
// 読んだら「#」の形に書き換える。日時のプレビュー（#t=…。lib/app/sun.ts）など、ほかのハッシュの項目は残す

export type UrlState = { q?: string; ll?: [number, number] };

/** 地図で選んだ地点の文字（緯度,経度。小数5桁＝約1m） */
export const llParam = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;

export function parseLl(v: string | null | undefined): [number, number] | null {
  const m = v?.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** ハッシュの項目（#q=…&t=… → URLSearchParams） */
export function hashParams(hash: string): URLSearchParams {
  return new URLSearchParams(hash.replace(/^#/, ""));
}

/** URL から物件を読む。ハッシュを優先し、無ければ古いクエリを読む。fromQuery は古い形だったか（書き換えるため） */
export function readUrlState(loc: { search: string; hash: string }): UrlState & { fromQuery: boolean } {
  const pick = (p: URLSearchParams): UrlState => {
    const q = p.get("q");
    const ll = parseLl(p.get("ll"));
    return q ? { q } : ll ? { ll } : {};
  };
  const h = pick(hashParams(loc.hash));
  if (h.q || h.ll) return { ...h, fromQuery: false };
  const s = pick(new URLSearchParams(loc.search));
  return { ...s, fromQuery: !!(s.q || s.ll) };
}

/** 物件のハッシュを作る（"#q=…" / "#ll=…" / ""）。今のハッシュの物件以外の項目（t など）は残す */
export function buildHash(state: UrlState, currentHash = ""): string {
  const p = hashParams(currentHash);
  p.delete("q");
  p.delete("ll");
  const rest = p.toString();
  const own = state.q ? `q=${encodeURIComponent(state.q)}` : state.ll ? `ll=${llParam(state.ll[0], state.ll[1])}` : "";
  const all = [own, rest].filter(Boolean).join("&");
  return all ? `#${all}` : "";
}

/** ページの URL（パス＋ハッシュ。クエリは付けない） */
export function pageUrl(loc: { pathname: string }, hash: string): string {
  return `${loc.pathname}${hash}`;
}

/**
 * 結果を出したあと、端末の履歴（「戻る」で戻る画面）をどうするか（app/page.tsx の run）。
 * push：結果画面を積む。replace：いまの画面の URL を、出した物件に書き換える。none：変えない。
 * push は積んで出すとき（入れて調べた・履歴やお気に入りから開いた・地図で選んだ・直した場所を取り消して地点として出し直した）、
 * url は出した物件の URL、here はいまの画面の URL、home はいまの画面がホーム（URL に物件が無い）か。
 * - いまの画面と同じ URL なら積まない（場所を直したあとは入れた住所の URL のままなので、積むと「戻る」1 回で同じ結果が出るだけ）
 * - 積まずに出し直したとき（画面の「◯◯で探す」・候補を押した）は、URL を書き換える。入れたとおりに探したとき（literal）は変えない
 * - ただしホームからは、積まずに出すとき（PC の検索欄の例・候補、スマホのホームの例）も積む（ホームを物件の URL に書き換えると、
 *   ロゴ・「ホームに戻る」・端末の「戻る」で、ホームでなくその物件が開いていた）
 */
export function historyStep(o: { push: boolean; literal?: boolean; url: string; here: string; home: boolean }): "push" | "replace" | "none" {
  if (o.url === o.here) return "none";
  if (o.push) return "push";
  if (o.literal) return "none";
  return o.home ? "push" : "replace";
}
