// 市の道路種別のデータを MICHILU の中に表示してよいと確かめた市区町村。
//
// 自治体の公開の地図は、データを外から読める作りでも、利用規約で「無断の複製・転載」「営利目的の利用」を禁じていることが多い
// （2026-11-13 に各サイトの利用規約の全文を読んで確かめた：埼玉県指定道路図「営利目的でサービスを利用すること」「商用転用すること」、
//   つくば市「営利目的で本サイト及びコンテンツを利用すること」、行田市「本図で得られた情報を営利目的で利用することはできません」、
//   日野市「いかなる理由においても著作権者に無断で転載又は複製はできません」、兵庫県指定道路情報「営利目的でサービスを利用すること」、
//   近江八幡市「すべての地図情報の転載は禁じます」。docs/road-data-permission.md）。
// そういう所のデータは、自治体から使ってよいと確かめられるまで、アプリの中には表示しない（公式の地図を物件の位置で開く）。
// 表示してよい根拠（オープンデータのライセンス・自治体からの許可）を確かめたら、市区町村コードでここに足す。
// 足すと、その市の MapLink.read（読み方の設定は data/<県>.ts に残してある）が使われるようになる。

export type RoadReadPermission = {
  /** 表示してよい根拠（ライセンスの名前・許可を受けた日と相手） */
  basis: string;
  /** 画面に出す出典（ライセンスが求める書き方） */
  credit: string;
  /** 根拠を確かめた日 */
  date: string;
  /** ライセンスの全文の URL（出典と一緒に出す。CC BY 4.0 は、ライセンスの URI かリンクを添えることを求めている） */
  licenseUrl?: string;
  /**
   * 根拠にした ArcGIS のアイテムの ID（利用条件 licenseInfo が書かれている所）。週に一度の確かめ（road-read-live.test.ts の
   * 「表示してよい市」）が、利用条件に「CC BY」が残っているかを読む。読むのは公開の情報だけ（鍵は要らない）
   */
  items?: string[];
};

export const ROAD_READ_PERMITTED: Record<string, RoadReadPermission> = {
  // 柏崎市：市（ArcGIS Online の持ち主 kashiwazaki_admin）が公開している「位置指定道路」「法第42条2項道路」（どちらも令和8年11月26日時点）。
  // どちらもアイテムの利用条件（licenseInfo）が「CC BY 4.0 JP」（2026-11-29 に読んだ：
  //   https://www.arcgis.com/home/item.html?id=482af60833724ba4ab14c555fb2725b9 ・ https://www.arcgis.com/home/item.html?id=ba59dca712ee4e658117f1a7c351a448 。
  //   前のアイテムは「CC BY 2.1 JP」。2026-11-26 に市が作り直した）。
  // CC BY 4.0（https://creativecommons.org/licenses/by/4.0/legalcode.ja）第3条(a)(1)：共有するときは「ライセンス対象物の作者…を識別する情報」を保持し、
  //   「ライセンス対象物を改変した場合はその旨を記し」、「ライセンス対象物が本パブリック・ライセンスに基づきライセンスされていることを示すこと、
  //   および、本パブリック・ライセンスの全文またはそのURIか本パブリック・ライセンスへのハイパーリンクのいずれかを含めること」。
  // MICHILU は地点のまわりの道路を選んで文字にし、地図に自分の線で描き直すので「加工」にあたる → 出典に市の書き方（CC BY 4.0 JP）と
  //   「MICHILU で加工して表示」を書き、ライセンスの全文へのリンクを添える。
  // 市のページ（地図と窓口）：https://www.city.kashiwazaki.lg.jp/soshikiichiran/toshiseibibu/kenchikujutakuka/4/2/1/6189.html
  //   （「まちナビの道路図と指定道路調書を公に証明する資料としてご利用される場合は…必ず市役所の建築住宅課の窓口にてお問い合わせください」）
  "15205": {
    basis: "柏崎市が公開しているデータの利用条件が CC BY 4.0 JP（出典・ライセンス・加工したことを示せば、複製・加工・営利目的の利用ができる）",
    credit: "出典：柏崎市「位置指定道路」「法第42条2項道路」（CC BY 4.0 JP）（MICHILU で加工して表示）",
    date: "2026-11-29",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/deed.ja",
    items: ["482af60833724ba4ab14c555fb2725b9", "ba59dca712ee4e658117f1a7c351a448"],
  },
};

/**
 * 読んだ道路のデータの出典を文字で（結果の文面・調査メモ・重説の下書きに入れる。リンクを押せない紙・文なので、ライセンスの全文の
 * URL を書く。CC BY 4.0 第3条(a)(1)：ライセンスの全文の URI かリンクを含める）。読んで表示してよい市の地図が無ければ undefined
 */
export function roadCreditText(links: readonly { read?: { credit?: string; licenseUrl?: string } }[]): string | undefined {
  const r = links.find((l) => l.read?.credit)?.read;
  if (!r?.credit) return undefined;
  return r.licenseUrl ? `${r.credit}（ライセンスの全文：${r.licenseUrl}）` : r.credit;
}

/** その市区町村（コードのどれか）の道路種別のデータを、アプリの中に表示してよいか。よければ根拠と出典 */
export function roadReadPermission(codes: string[]): RoadReadPermission | undefined {
  for (const c of codes) if (ROAD_READ_PERMITTED[c]) return ROAD_READ_PERMITTED[c];
  return undefined;
}
