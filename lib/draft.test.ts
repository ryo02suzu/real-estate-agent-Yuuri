import { describe, expect, it } from "vitest";
import { buildDraft, draftText, DRAFT_NOTE } from "./draft";
import { buildLinks, findMunicipality } from "./roadmap";
import { HAZARDS } from "./roadmap/hazard";
import { parcelCreditLine } from "./roadmap/kozu-data";
import type { Zoning, ZoningStatus } from "./roadmap/zoning";

const m = findMunicipality("13101")!;
const base = {
  status: "ok" as const,
  lat: 35.6895,
  lng: 139.7441,
  matchedAddress: "東京都千代田区三番町",
  town: "三番町",
  approximate: false,
  municipality: m,
  links: buildLinks(m, 35.6895, 139.7441),
};
const zoning: Zoning = {
  youto: [{ name: "第一種住居地域", code: 5, bcr: 60, far: 400 }],
  youtoNear: [],
  senbiki: "市街化区域",
  tokei: true,
  jyuntoshi: false,
  bouka: "準防火地域",
  koudoti: true,
  others: [{ layer: "chikukei", label: "地区計画", name: "番町地区地区計画" }],
};
const st: ZoningStatus = { city: "千代田区", asOf: "2024年", layers: { senbiki: 1, youto: 1, bouka: 1, koudoti: 1, chikukei: 1, tokei: 1 } };

describe("重説・物件概要の下書き", () => {
  it("都市計画・道路・災害を書類の欄の並びにし、要確認の印と出典を付ける", () => {
    const flood = HAZARDS.flood.layers[0];
    const draft = buildDraft(
      {
        ...base,
        parcel: { kuiki: "千代田区_三番町___", chiban: "2-1", chibanRaw: "2-1", pieces: [], point: { lat: 35.6895, lng: 139.7441 } },
      },
      {
        zoning: {
          zoning,
          st,
          morido: {
            area: { kind: "宅地造成等工事規制区域", city: "13101", level: "A", notice: "東京都告示第852号", since: "2024-07-31" },
            authority: "東京都",
            link: { label: "東京都の盛土規制法の地図", url: "https://www2.wagmap.jp/tokyo_tokeizu/Map?mid=4" },
          },
          hourei: {
            pref: "13",
            hits: [{ kind: "急傾斜地崩壊危険区域", name: "三番町1丁目", pref: "13", notice: "第605号", since: "2005-04-06" }],
            missing: [],
          },
          tochi: { park: "特別地域", year: 2015 },
        },
        parcels: { target: "千代田区三番町 2-1", neighbors: ["千代田区三番町 2-2", "千代田区三番町 3"], reference: false },
        roads: [{ label: "法第42条第1項第1号道路", short: "1項1号", direction: "北", distance: 4.2, width: "6.0m" } as never],
        hazard: {
          report: { flood: { status: "ok", hits: [{ layer: flood, at: flood.classes.find((c) => c.label === "0.5〜3m") }] }, dosha: { status: "ok", hits: [] } },
          elevation: { value: 25.3, source: "5mメッシュ（航空レーザ測量）" },
          maps: { flood: "https://example.jp/hm.html", naisui: "https://example.jp/hm.html" },
          muniCd: "13101",
        },
      },
    );
    const titles = draft.map((s) => s.title);
    expect(titles[0]).toBe("物件の表示");
    expect(titles).toContain("都市計画法・建築基準法に基づく制限（参考）");
    expect(titles).toContain("その他の法令に基づく制限（参考）");
    const text = draftText(draft, new Date(2026, 9, 12));
    expect(text.startsWith("【重説・物件概要の下書き（MICHILU・2026年10月12日）】")).toBe(true);
    expect(text).toContain("所在（地番）：千代田区三番町 2-1");
    expect(text).toContain("隣地の地番：千代田区三番町 2-2、千代田区三番町 3");
    expect(text).toContain("区域区分：市街化区域");
    expect(text).toContain("用途地域：第一種住居地域");
    expect(text).toContain("建ぺい率：60%（指定）");
    expect(text).toContain("容積率：400%（指定）（前面道路の幅による制限・角地の緩和は含まない）");
    expect(text).toContain("防火・準防火：準防火地域");
    expect(text).toContain("地区計画：番町地区地区計画");
    expect(text).toContain(
      "宅地造成及び特定盛土等規制法：宅地造成等工事規制区域（国のデータ・参考）（東京都が指定（東京都告示第852号・2024年7月31日から）。国のデータ（2025年7月18日時点）の概略の区域で、法的図書ではありません。重要事項説明には東京都（盛土規制法の担当課）の資料で確かめてください）【要確認】",
    );
    expect(text).toContain("盛土規制法の確認先：東京都の盛土規制法の地図（https://www2.wagmap.jp/tokyo_tokeizu/Map?mid=4）");
    // 国土数値情報のデータの出典は1つの文にまとめる
    expect(text).toContain(
      "国土数値情報の出典：「国土数値情報」（国土交通省、https://nlftp.mlit.go.jp/ksj/）を加工して作成（盛土規制法：宅地造成等工事規制区域・特定盛土等規制区域データ（2025年7月18日時点）／砂防指定地など：砂防指定地データ・地すべり防止区域データ・急傾斜地崩壊危険区域データ・災害危険区域データ",
    );
    // 砂防指定地・急傾斜地などは区域内・区域外とも国のデータの参考。東京都が求める特記事項は出典の欄に、どちらの区域の文かを添えて
    expect(text).toContain(
      "急傾斜地法（急傾斜地崩壊危険区域）：区域内（国のデータ・参考）（三番町1丁目（第605号・2005年4月6日）。国のデータ（2021年度）の概略の区域。重要事項説明には東京都（砂防の担当）の資料で確認）【要確認】",
    );
    expect(text).toContain("東京都の区域のデータについて：（急傾斜地）提供しているデータは、令和2年6月5日現在のもので");
    expect(text).toContain("お問合せをお願いします。（地すべり）平成29年5月19日現在のもので");
    // 区域外の種類は1つの欄にまとめる
    expect(text).toContain(
      "地すべり等防止法・砂防法（地すべり防止区域・砂防指定地）：区域外（国のデータ・参考）（2021年度・平成30年3月末時点の国のデータではどれも区域外。概略の区域で、重要事項説明には東京都（砂防・農林の担当）で確認）【要確認】",
    );
    // 自然公園法・農振法・森林法（2015年度の国のデータ。区域外の2つは1つの欄）
    expect(text).toContain("自然公園法：自然公園の特別地域（国のデータ・参考）（2015年度・縮尺約1/5万の国のデータ。");
    expect(text).toContain("自然公園は都道府県の担当で確認）【要確認】");
    expect(text).toContain(
      "農業振興地域の整備に関する法律・森林法：区域外（国のデータ・参考）（2015年度の国のデータ（縮尺約1/5万の概略）では農業振興地域・森林地域の外）【要確認】",
    );
    expect(text).toContain("自然公園・農振・森林：自然公園地域データ・農業地域データ・森林地域データ（2015年度）");
    expect(text).toContain("建築基準法39条（災害危険区域）：区域外（国のデータ・参考）（2021年度の国のデータでは区域外。概略の区域で、重要事項説明には東京都・千代田区（建築の担当）で確認）【要確認】");

    expect(text).toContain("北の道路（約4m）：法第42条第1項第1号道路・幅員 6.0m【要確認】");
    expect(text).toContain("■ハザードマップ（重要事項説明で所在地を示す市区町村の地図）\n洪水・内水：千代田区のハザードマップ（https://example.jp/hm.html）");
    expect(text).toContain("■災害リスク（国のデータ・参考）\n洪水（想定最大規模）：浸水 0.5〜3m");
    expect(text).toMatch(/\n大規模盛土造成地：国の重ねるハザードマップで確認（https:\/\/disaportal\.gsi\.go\.jp\/maps\/\?ll=[\d.]+,[\d.]+&z=16&base=pale&ls=daikiboumoritsuzouseichi_multi%2C0\.8&disp=1&vs=c1j0l0u0t0h0z0）\n/);
    expect(text).toContain("\n液状化の発生傾向：国の重ねるハザードマップで確認（https://disaportal.gsi.go.jp/maps/?ll=");
    // 路線価（全国地価マップを物件の場所で開く）
    expect(text).toMatch(/\n相続税路線価：全国地価マップで確認（令和\d+年分）（https:\/\/www\.chikamap\.jp\/chikamap\/Map\?mid=3\d\d&mpx=[\d.]+&mpy=[\d.]+&mps=1500&gprj=2）\n固定資産税路線価：全国地価マップで確認（令和\d+年度）（https:\/\/www\.chikamap\.jp\//);
    expect(text).toContain("用途地域・建ぺい率・容積率：第一種住居地域／建ぺい率60%／容積率400%");
    expect(text).toContain("■出典");
    expect(text.endsWith(DRAFT_NOTE)).toBe(true);
    // 判断の言葉は出さない
    expect(text).not.toMatch(/再建築(可|不可)|建築可能|接道義務を満たす/);
  });

  it("最寄り駅は物件概要の「交通」に、広告の書き方で並べる（要確認・出典付き）", () => {
    const text = draftText(
      buildDraft(base, {
        stations: [
          { name: "半蔵門", lines: [["半蔵門線", "東京メトロ"]], meters: 778, minutes: 10, straight: 603, routed: true, to: "entrance" },
          { name: "九段下", lines: [["東西線", "東京メトロ"], ["新宿線", "都営"]], meters: 826, minutes: 11, straight: 649, routed: true },
          { name: "石原", lines: [["秩父本線", "秩父鉄道"]], meters: 3956, minutes: 50, straight: 3956, routed: false },
        ],
      }),
    );
    expect(text).toContain("交通：東京メトロ半蔵門線「半蔵門」駅 徒歩約10分（道路距離 約780m（出入口まで）・地図から出した目安）【要確認】");
    // どこまで測ったかの無い古い結果は、ホームまでとして書く
    expect(text).toContain("交通：東京メトロ東西線・都営新宿線「九段下」駅 徒歩約11分（道路距離 約830m（ホームまで）・地図から出した目安）【要確認】");
    expect(text).toContain("交通：秩父鉄道秩父本線「石原」駅 直線約4.0km（歩いて行ける範囲に駅なし・直線距離）【要確認】");
    expect(text).toContain("駅の出典：「国土数値情報（鉄道データ）」");
  });

  it("学区のデータが無い学校区は、教育委員会で確かめる行を【要確認】で入れる", () => {
    const kiryu = findMunicipality("10203")!;
    const junior = { kind: "中学校" as const, name: "中央中学校", owner: "桐生市", city: "10203" };
    const text = draftText(buildDraft({ ...base, municipality: kiryu, links: buildLinks(kiryu, 36.4053, 139.3306) }, { schools: { junior } }));
    expect(text).toContain("中学校区：中央中学校（桐生市）");
    expect(text).toContain("小学校区：桐生市の教育委員会で確認（データなし（国のデータに無い市））【要確認】");
    expect(draftText(buildDraft(base, {}))).not.toContain("小学校区");
  });

  it("市町村が地番図を公開していれば、物件の表示に地番の参考図の URL を入れる", () => {
    const kumagaya = findMunicipality("11202")!;
    const text = draftText(buildDraft({ ...base, lat: 36.153221, lng: 139.392611, municipality: kumagaya, links: buildLinks(kumagaya, 36.153221, 139.392611) }));
    expect(text).toContain(
      "地番の参考図：熊谷市の地番情報（https://www2.wagmap.jp/kumagaya/Map?mid=260&mpx=139.392611&mpy=36.153221&mps=1000&gprj=2）（市町村が公開している地番の参考図。登記の地番・筆の形と違うことがあるので、謄本・公図で確認）",
    );
    expect(draftText(buildDraft(base))).not.toContain("地番の参考図");
  });

  it("国土数値情報の出典が2つ以上なら1つの文にまとめる（時点の入れ子のかっこ・あとの文も残す）", () => {
    const land = { kind: "公示" as const, no: "千代田-1", point: [139.7448, 35.6901] as [number, number], price: 4_410_000, change: 11.4, usage: "住宅地" as const, year: 2026, history: [], distance: 92, bearing: "北東" };
    const station = { name: "半蔵門", lines: [["半蔵門線", "東京メトロ"]] as [string, string][], meters: 778, minutes: 10, straight: 603, routed: true };
    const text = draftText(buildDraft(base, { landPrice: [land], stations: [station] }));
    const line = text.split("\n").find((l) => l.startsWith("国土数値情報の出典："))!;
    expect(line).toMatch(
      /^国土数値情報の出典：「国土数値情報」（国土交通省、https:\/\/nlftp\.mlit\.go\.jp\/ksj\/）を加工して作成（地価：地価公示データ・都道府県地価調査データ（.+）／駅：鉄道データ（\d{4}年））。駅の出入口：© OpenStreetMap contributors（ODbL・\d{4}-\d{2}-\d{2}時点）。道のりは/,
    );
    expect(text).not.toContain("駅の出典：");
  });

  it("データの無い欄は「要確認」と確かめる先", () => {
    const text = draftText(buildDraft({ ...base, approximate: true }));
    expect(text).toContain("所在（住所）：東京都千代田区三番町（番地まで見つからず、町の中心の位置）【要確認】");
    expect(text).toContain("所在（地番）：要確認（登記・公図で確認）");
    // 地番で探したが地番の地図データを読めなかったときは、見つからなかったとは書かない（E1）
    const unread = draftText(buildDraft({ ...base, approximate: true, parcelMiss: { chiban: "6-1", reason: "error", similar: [] } }));
    expect(unread).toContain("所在（住所）：東京都千代田区三番町（地番の地図データを読めず、町の中心の位置）【要確認】");
    expect(text).toContain("用途地域など：要確認");
    expect(text).toContain("宅地造成及び特定盛土等規制法：要確認（区域を指定した都道府県・市（盛土規制法の担当課）で確認）");
    expect(text).toContain("急傾斜地法（急傾斜地崩壊危険区域）：要確認（区域を指定した都道府県・市で確認）");
    // 埋蔵文化財は都市計画が読めなくても、確かめる窓口と遺跡地図を出す（千代田区は都の地図。地点では開けない）
    expect(text).toContain("文化財保護法（埋蔵文化財包蔵地）：要確認（包蔵地（遺跡）に入るかは千代田区の教育委員会（文化財の担当）で確認）");
    expect(text).toContain("遺跡地図：東京都遺跡地図（https://tokyo-iseki.metro.tokyo.lg.jp/）");
    // その他の法令の欄の終わりに、MICHILU が調べていない法令を書く（D22。宅地建物取引業法施行令3条1項の各号）
    const other = buildDraft({ ...base, approximate: true }).find((x) => x.title === "その他の法令に基づく制限（参考）")!.rows;
    const last = other[other.length - 1];
    expect(last).toMatchObject({ label: "このほかの法令（MICHILU では調べていないもの）", value: "要確認", check: true });
    expect(last.area).toBeUndefined();
    expect(last.note).toBe("景観法・生産緑地法・土壌汚染対策法・航空法・国土利用計画法・道路法（道路予定区域など）・建築協定など。重要事項説明で説明する法令の一覧は宅地建物取引業法施行令3条。役所で確認");
    // 上下水道・ガスは、台帳の地図が無くても確かめる先を出す（千代田区は照会先を調べてあるので、水道局・下水道局の名前とページ）
    expect(text).toContain("■飲用水・ガス・排水施設（参考）");
    expect(text).toContain("飲用水（上水道）：要確認（前面道路の配水管・口径・引込み管の有無は、東京都水道局で確認）");
    expect(text).toContain("水道の照会先：東京都水道局（https://www.waterworks.metro.tokyo.lg.jp/");
    expect(text).toContain("下水道の照会先：東京都下水道局（https://www.gesui.metro.tokyo.lg.jp/");
    expect(text).toContain("ガス：要確認（都市ガスかプロパンガスか、前面道路のガス管の有無はガス会社で確認）");
    expect(text).not.toContain("下水道の台帳：");
    expect(text).toContain("道路の種別・幅員：要確認（市区町村の道路種別の地図・窓口で確認）");
    expect(text).toContain("ハザードマップ：要確認");
    expect(text).not.toContain("■出典");
  });

  it("都市計画道路：線が近ければ「計画線まで約○m」、国のデータに線が無い市区町村は要確認と、線が無いことと確かめる先（物件概要書も同じ欄）", () => {
    const text = (z: Zoning, douro: 1 | 0) => draftText(buildDraft(base, { zoning: { zoning: z, st: { ...st, layers: { ...st.layers, douro } } } }));
    expect(text({ ...zoning, road: 7.6 }, 1)).toContain("都市計画道路：計画線まで約8m（整備済みも含む。計画線・事業予定は市区町村で確認）【要確認】");
    expect(text(zoning, 0)).toContain("都市計画道路：要確認（国のデータにこの市区町村の線がありません。計画の有無と計画線は市区町村の都市計画図で確認）");
    expect(text(zoning, 1)).not.toContain("都市計画道路：");
    expect(`${text({ ...zoning, road: 7.6 }, 1)}${text(zoning, 0)}`).not.toContain("中心線");
  });

  it("海面より低い標高は【要確認】のわけを添える（結果の文面と同じ字。高い所は今までどおり）", () => {
    const text = (value: number) => draftText(buildDraft(base, { hazard: { report: { flood: { status: "ok", hits: [] } }, elevation: { value, source: "5mメッシュ" }, maps: {}, muniCd: "13101" } }));
    expect(text(-1.2)).toContain("地面の高さ（標高）：約-1.2m（海面より低い土地です。浸水の想定は市区町村のハザードマップで確認）【要確認】");
    expect(text(3.3)).toContain("地面の高さ（標高）：約3.3m\n");
  });

  it("読めなかったデータは先頭の欄に【要確認】で並べ、読めなかったハザードの種類も要確認にする（区域外と書かない）", () => {
    const sections = buildDraft(base, {
      hazard: { report: { flood: { status: "error" }, dosha: { status: "ok", hits: [] } }, elevation: null, maps: {}, muniCd: "13101" },
      failed: ["都市計画・法令", "ハザード（洪水）"],
    });
    expect(sections[0].title).toBe("読めなかったデータ");
    const text = draftText(sections);
    expect(text).toContain("■読めなかったデータ\n都市計画・法令：読み込めませんでした（読み直してから、作り直してください）【要確認】\nハザード（洪水）：読み込めませんでした（読み直してから、作り直してください）【要確認】");
    expect(text).toContain("洪水（想定最大規模）：読み込めませんでした（市区町村のハザードマップで確認）【要確認】");
    expect(text).toContain("土砂災害警戒区域等：区域外");
    // 全部読めたときは欄を出さない
    expect(buildDraft(base).some((s) => s.title === "読めなかったデータ")).toBe(false);
  });

  it("市区町村のハザードマップのページの一覧を読めなかったときは、市のページが無いようには書かず要確認にする", () => {
    const hazard = { report: { flood: { status: "ok" as const, hits: [] } }, elevation: null, maps: {}, muniCd: "13101" };
    const unread = draftText(buildDraft(base, { hazard: { ...hazard, mapsUnread: true } }));
    expect(unread).toContain("ハザードマップ：千代田区（ページの一覧を読み込めませんでした。わがまちハザードマップから開く）");
    expect(unread).toMatch(/ページの一覧を読み込めませんでした。わがまちハザードマップから開く）（https:\/\/disaportal\.gsi\.go\.jp\/hazardmap\/index\.html\?citycode=13101）【要確認】/);
    // 読めて、登録が無いだけのときは今までどおり
    expect(draftText(buildDraft(base, { hazard }))).toContain("ハザードマップ：千代田区（わがまちハザードマップ）");
  });

  it("公図から推定した筆は、推定の印とずれの目安を添える", () => {
    const text = draftText(
      buildDraft({
        ...base,
        parcel: { kuiki: "横浜市港北区_大豆戸町___", chiban: "589-1", chibanRaw: "589-1", pieces: [], point: { lat: 35.51, lng: 139.62 }, estimated: "low" },
      }),
    );
    expect(text).toContain("所在（地番）：横浜市港北区大豆戸町 589-1（推定・ずれ大きめ）（公図から推定した位置（5m前後（1割弱は30m以上）ずれることあり））【要確認】");
    // 公開している地域の測った結果で「数m（地域によっては約N%が30m以上）」になることもある
    expect(text).toMatch(/国土地理院の基盤地図情報（道路縁）に合わせて MICHILU が推定の位置に置いたもので、数m(（[^）]*）)?ずれることがあります。どちらも法務局の証明ではありません/);
    expect(text).toContain("■出典\n筆の出典：「登記所備付地図データ」（法務省）");
  });
});

describe("住所の地点の筆", () => {
  it("隣地がとても多い筆（地番の付いた公道など）は、物件の外の土地の可能性を添え、その筆の隣地（道沿いの筆）は物件の隣地として並べない", () => {
    const neighbors = Array.from({ length: 25 }, (_, i) => `渋谷区神南１丁目 ${i + 30}-1`);
    const text = draftText(buildDraft(base, { parcels: { target: "渋谷区神南１丁目 51-3", neighbors, reference: true, offLot: true } }));
    expect(text).toContain("所在（地番）：渋谷区神南１丁目 51-3（住所の地点にある筆（参考）。隣地がとても多く、道路など物件の外の土地の可能性があるので、公図で確認）【要確認】");
    expect(text).toContain("隣地の地番：省略（この筆に接する筆は25筆）（住所の地点の筆が道路など物件の外の土地の可能性があるので、公図で物件の筆を確かめてから隣地を調べる）【要確認】");
    expect(text).not.toContain("30-1");
  });

  it("地図で選んだ地点の筆が道路らしいときも同じ（「地図で選んだ地点」と書く。2026-11-28）。地番の無い道路の筆の隣地も、物件の隣地として並べない", () => {
    const neighbors = Array.from({ length: 58 }, (_, i) => `渋谷区神南1丁目 ${i + 30}-1`);
    const picked = { ...base, picked: true as const };
    const rows = buildDraft(picked, { parcels: { target: "渋谷区神南1丁目 52-2", neighbors, reference: false, offLot: true } });
    const text = draftText(rows);
    expect(text).toContain("所在（地番）：渋谷区神南1丁目 52-2（地図で選んだ地点にある筆（参考）。隣地がとても多く、道路など物件の外の土地の可能性があるので、公図で確認）【要確認】");
    expect(text).toContain("隣地の地番：省略（この筆に接する筆は58筆）（地図で選んだ地点の筆が道路など物件の外の土地の可能性があるので、公図で物件の筆を確かめてから隣地を調べる）【要確認】");
    expect(text).not.toContain("30-1");
    // 物件概要書の Excel が書き分けるための印（画面とコピーの文には出ない）
    expect(rows[0].rows.find((r) => r.label === "所在（地番）")?.lot).toBe("off");
    expect(buildDraft(picked, { parcels: { target: "渋谷区神南1丁目 39-7", neighbors: [], reference: false } })[0].rows.find((r) => r.label === "所在（地番）")?.lot).toBe("picked");
    expect(buildDraft(base, { parcels: { target: "渋谷区神南1丁目 39-7", neighbors: [], reference: true } })[0].rows.find((r) => r.label === "所在（地番）")?.lot).toBe("address");
    // 住所で調べた物件の場所を地図で選び直したとき：所在（住所）は調べた住所のまま、位置を地図で選んだことを注に書く
    const kept = draftText(buildDraft({ ...picked, addressKept: true as const }, { parcels: { target: "渋谷区神南1丁目 39-7", neighbors: [], reference: false } }));
    expect(kept).toContain(`所在（住所）：${base.matchedAddress.normalize("NFKC")}（位置は地図で選んだ地点）`);
    expect(kept).toContain("所在（地番）：渋谷区神南1丁目 39-7（地図で選んだ地点の筆。公図で地番と形を確認）");
    expect(draftText(buildDraft(picked, {}))).toContain("（地図で選んだ地点）");
    // ふつうの筆を選んだとき：要確認のわけを書く（住所の地点の筆とは書かない）
    expect(draftText(buildDraft(picked, { parcels: { target: "渋谷区神南1丁目 39-7", neighbors: [], reference: false } }))).toContain("所在（地番）：渋谷区神南1丁目 39-7（地図で選んだ地点の筆。公図で地番と形を確認）【要確認】");
    // 道路（地番なし）の筆の上：地番は要確認、隣地は省略
    const road = draftText(buildDraft(picked, { parcels: { neighbors: neighbors.slice(0, 4), reference: false, offLot: true } }));
    expect(road).toContain("所在（地番）：要確認");
    expect(road).toContain("隣地の地番：省略（この筆に接する筆は4筆）");
  });

  it("ふつうの住所の地点の筆は、隣地を20筆まで並べる", () => {
    const neighbors = Array.from({ length: 25 }, (_, i) => `渋谷区神南１丁目 ${i + 30}-1`);
    const text = draftText(buildDraft(base, { parcels: { target: "渋谷区神南１丁目 51-3", neighbors, reference: true } }));
    expect(text).toContain("所在（地番）：渋谷区神南１丁目 51-3（住所の地点にある筆（参考）。住居表示と地番は別のもの）【要確認】");
    expect(text).toContain("、ほか5筆（公図で確認）");
  });

  it("住所の全角の数字は半角にそろえる（地番と同じ幅で並ぶ）", () => {
    const text = draftText(buildDraft({ ...base, matchedAddress: "東京都渋谷区神南一丁目１９番１１号" }, {}));
    expect(text).toContain("所在（住所）：東京都渋谷区神南一丁目19番11号\n");
    expect(text).not.toContain("付近");
    expect(text).not.toContain("１９番");
  });
});

describe("筆の出典", () => {
  it("地番参考図・推定の筆があれば、1つの文に市町村の出典と注意を足す", () => {
    expect(parcelCreditLine(false)).toMatch(/^筆の出典：「登記所備付地図データ」（法務省）.+を加工して作成（.+）。法務局の証明ではありません$/);
    const s = parcelCreditLine(false, "13229");
    expect(s).toContain("。地番参考図の筆は西東京市「地番図」（CC BY 4.0・");
    expect(s).toContain("課税用の参考図のため登記の地番・筆の形と違うことがあります。どちらも法務局の証明ではありません");
    // 推定の筆の注意は、公開している地域の測った結果で「数m（地域によっては約N%が30m以上）」になることもある
    expect(parcelCreditLine(true, "13229")).toMatch(/数m(（[^）]*）)?ずれることがあります。どれも法務局の証明ではありません$/);
  });
});

describe("まわりの道路を読んだ市のデータの出典（柏崎市・CC BY 4.0 JP）", () => {
  it("下書きの出典の欄に、市の書き方の出典とライセンスの全文の URL を入れる（道路を読んだときだけ）", () => {
    const kz = findMunicipality("15205")!;
    const kr = { ...base, lat: 37.3719, lng: 138.5589, municipality: kz, links: buildLinks(kz, 37.3719, 138.5589) };
    const roads = [{ label: "位置指定道路（法第42条第1項第5号。2026年11月26日時点）", short: "1項5号", direction: "東", distance: 8 } as never];
    const credits = buildDraft(kr, { roads }).find((x) => x.title === "出典")!.rows;
    expect(credits.find((r) => r.src === "road")?.value).toBe(
      "まわりの道路の出典：柏崎市「位置指定道路」「法第42条2項道路」（CC BY 4.0 JP）（MICHILU で加工して表示）（ライセンスの全文：https://creativecommons.org/licenses/by/4.0/deed.ja）",
    );
    expect(buildDraft(kr, {}).find((x) => x.title === "出典")?.rows.some((r) => r.src === "road") ?? false).toBe(false);
  });

  it("販売図面の「近くの地価」は画面と同じ地点（用途地域に合う用途の地点。一番近い別の用途の地点ではない）：D12", () => {
    const pt = (no: string, usage: "住宅地" | "商業地", price: number, distance: number) => ({ kind: "公示" as const, no, point: [139.48, 35.92] as [number, number], price, change: 2.7, usage, year: 2026, history: [], distance, bearing: "東" });
    const near = pt("川越-1", "住宅地", 190_000, 230);
    const shop = pt("川越5-4", "商業地", 331_000, 410);
    const shopZone: Zoning = { ...zoning, youto: [{ name: "商業地域", code: 10, bcr: 80, far: 400 }] };
    const row = (input: Parameters<typeof buildDraft>[1]) => buildDraft(base, input).flatMap((x) => x.rows).find((r) => r.label === "近くの地価")?.value;
    // 商業地域の物件：一番近い住宅地の地点でなく、商業地の地点。用途も書く
    expect(row({ zoning: { zoning: shopZone, st }, landPrice: [near, shop] })).toBe("地価公示 川越5-4・商業地（東へ約410m）：33.1万円/㎡");
    // 画面が選んだ地点（近い5地点の外のこともある）を渡されたら、それを使う
    expect(row({ zoning: { zoning: shopZone, st }, landPrice: [near], landRef: shop })).toContain("川越5-4・商業地");
    // 住居系の物件は住宅地の地点
    expect(row({ zoning: { zoning, st }, landPrice: [shop, near] })).toContain("川越-1・住宅地");
    // 用途地域が分からないときは一番近い地点
    expect(row({ landPrice: [near, shop] })).toContain("川越-1・住宅地");
  });
});
