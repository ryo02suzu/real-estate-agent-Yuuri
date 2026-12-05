import { afterEach, describe, expect, it, vi } from "vitest";
import GSI_CODES from "./data/gsi-muni-codes.json";
import { GeocoderUnavailable, MUNICIPALITIES, buildLinks, findMunicipality, lookup, lookupPoint, muniFromAddress, muniName, resolveContact, ReverseGeocoderUnavailable } from "./index";
import { NetError } from "../net";
import { ALL_MUNICIPALITIES, mapOwner, roadDataOwner, roadMapOwners } from "./municipalities";

// 熊谷市役所（宮町二丁目47）の国土地理院の座標
const KUMAGAYA_CITY_HALL = { lat: 36.147129, lng: 139.38858 };

describe("カバー率（国土地理院の市区町村コード表と照合）", () => {
  const covered = (pref: keyof typeof GSI_CODES) => {
    for (const [code, gsiName] of Object.entries(GSI_CODES[pref])) {
      const m = findMunicipality(code);
      expect(m, `${gsiName}(${code}) が未登録`).toBeDefined();
      // 政令市の区は「さいたま市 大宮区」のように市名で始まる
      expect(gsiName.startsWith(m!.name), `${code}: ${gsiName} に ${m!.name} が割り当てられている`).toBe(true);
      expect(m!.pref).toBe(pref);
    }
    const known = new Set(Object.keys(GSI_CODES[pref]));
    for (const m of MUNICIPALITIES.filter((m) => m.pref === pref)) {
      for (const c of m.codes) expect(known.has(c), `${m.name} のコード ${c} は国土地理院の表に無い`).toBe(true);
    }
  };

  it("埼玉県の全市町村を網羅している", () => covered("埼玉県"));
  it("千葉県の全市町村を網羅している", () => covered("千葉県"));
  it("神奈川県の全市町村を網羅している", () => covered("神奈川県"));
  it("東京都の全区市町村を網羅している", () => covered("東京都"));
  it("群馬県の全市町村を網羅している", () => covered("群馬県"));
  it("栃木県の全市町を網羅している", () => covered("栃木県"));
  it("茨城県の全市町村を網羅している", () => covered("茨城県"));
  it("静岡県の全市町を網羅している", () => covered("静岡県"));
  it("山梨県の全市町村を網羅している", () => covered("山梨県"));
  it("長野県の全市町村を網羅している", () => covered("長野県"));
  it("愛知県の全市町村を網羅している", () => covered("愛知県"));
  it("岐阜県の全市町村を網羅している", () => covered("岐阜県"));
  it("新潟県の全市町村を網羅している", () => covered("新潟県"));
  it("富山県の全市町村を網羅している", () => covered("富山県"));
  it("石川県の全市町を網羅している", () => covered("石川県"));
  it("福井県の全市町を網羅している", () => covered("福井県"));
  it("宮城県の全市町村を網羅している", () => covered("宮城県"));
  it("青森県の全市町村を網羅している", () => covered("青森県"));
  it("山形県の全市町村を網羅している", () => covered("山形県"));
  it("福島県の全市町村を網羅している", () => covered("福島県"));
  it("岩手県の全市町村を網羅している", () => covered("岩手県"));
  it("秋田県の全市町村を網羅している", () => covered("秋田県"));
});

describe("電話番号の区切り（市外局番の桁数）", () => {
  // 総務省の市外局番表のうち埼玉・千葉で使われるもの。「04」は 04-29xx（所沢・狭山・入間）と 04-7xxx（柏・流山・野田・我孫子・鴨川）だけ
  const AREA: Partial<Record<string, string[]>> = {
    埼玉県: ["04", "042", "048", "0480", "049", "0493", "0494", "0495"],
    千葉県: ["04", "043", "0436", "0438", "0439", "047", "0470", "0475", "0476", "0478", "0479"],
    神奈川県: ["042", "044", "045", "046", "0463", "0465", "0466", "0467"],
    東京都: ["03", "042", "0422", "0428", "04992", "04994", "04996", "04998"],
    群馬県: ["027", "0270", "0274", "0276", "0277", "0278", "0279"],
    栃木県: ["028", "0282", "0283", "0284", "0285", "0287", "0288", "0289"],
    茨城県: ["029", "0280", "0291", "0293", "0294", "0296", "0297", "0299"],
    静岡県: ["053", "0537", "0538", "0539", "054", "0544", "0545", "0547", "0548", "055", "0550", "0557", "0558"],
    山梨県: ["055", "0551", "0553", "0554", "0555", "0556"],
    長野県: ["026", "0260", "0261", "0263", "0264", "0265", "0266", "0267", "0268", "0269"],
    愛知県: ["052", "0531", "0532", "0533", "0536", "0561", "0562", "0563", "0564", "0565", "0566", "0567", "0568", "0569", "0586", "0587"],
    岐阜県: ["058", "0572", "0573", "0574", "0575", "0576", "0577", "05769", "0581", "0584", "0585"],
    新潟県: ["025", "0250", "0254", "0255", "0256", "0257", "0258", "0259"],
    富山県: ["076", "0763", "0765", "0766"],
    石川県: ["076", "0761", "0767", "0768"],
    福井県: ["0770", "0776", "0778", "0779"],
    宮城県: ["022", "0220", "0223", "0224", "0225", "0226", "0228", "0229"],
    青森県: ["017", "0172", "0173", "0174", "0175", "0176", "0178"],
    岩手県: ["019", "0191", "0192", "0193", "0194", "0195", "0197", "0198"],
    秋田県: ["018", "0182", "0183", "0184", "0185", "0186", "0187"],
    山形県: ["023", "0233", "0234", "0235", "0237", "0238"],
    福島県: ["024", "0240", "0241", "0242", "0243", "0244", "0246", "0247", "0248"],
    // 近畿：総務省「市外局番の一覧」（令和8年3月1日現在）で、番号区画にその府県の市町村が入っている市外局番
    三重県: ["0567", "059", "0594", "0595", "0596", "0597", "05979", "0598", "0599", "0735"],
    滋賀県: ["0740", "0748", "0749", "077"],
    京都府: ["0743", "075", "077", "0771", "0772", "0773", "0774"],
    大阪府: ["06", "072", "0721", "0725", "0743", "075"],
    兵庫県: ["06", "072", "078", "079", "0790", "0791", "0794", "0795", "0796", "0797", "0798", "0799"],
    奈良県: ["0742", "0743", "0744", "0745", "0746", "07468", "0747"],
    和歌山県: ["073", "0735", "0736", "0737", "0738", "0739"],
    // 中国・四国・九州沖縄・北海道：同じ一覧（令和8年3月1日現在）から、登録した県の分を足していく
    広島県: ["082", "0823", "0824", "0826", "0827", "0829", "084", "0845", "0846", "0847", "08477", "0848"],
    岡山県: ["086", "0863", "0865", "0866", "0867", "0868", "0869"],
    山口県: ["0820", "0827", "083", "0833", "0834", "0835", "0836", "0837", "0838", "08387", "08388", "08396"],
    鳥取県: ["0857", "0858", "0859"],
    島根県: ["08512", "08514", "0852", "0853", "0854", "0855", "0856"],
    香川県: ["087", "0875", "0877", "0879", "0896"],
    愛媛県: ["089", "0892", "0893", "0894", "0895", "0896", "0897", "0898"],
    徳島県: ["088", "0883", "0884", "0885"],
    高知県: ["088", "0880", "0887", "0889"],
    福岡県: ["092", "093", "0930", "0940", "0942", "0943", "0944", "0946", "0947", "0948", "0949", "0979"],
    佐賀県: ["0942", "0952", "0954", "0955"],
    長崎県: ["0920", "095", "0950", "0955", "0956", "0957", "0959"],
    熊本県: ["0944", "096", "0964", "0965", "0966", "0967", "0968", "0969"],
    大分県: ["097", "0972", "0973", "0974", "0977", "0978", "0979"],
    宮崎県: ["0982", "0983", "0984", "0985", "0986", "0987"],
    鹿児島県: ["0986", "099", "09912", "09913", "0993", "0994", "0995", "0996", "09969", "0997"],
    沖縄県: ["098", "0980", "09802"],
    北海道: ["011", "0123", "0124", "0125", "0126", "01267", "0133", "0134", "0135", "0136", "0137", "01372", "01374", "01377", "0138", "0139", "01392", "01397", "01398", "0142", "0143", "0144", "0145", "01456", "01457", "0146", "01466", "015", "0152", "0153", "0154", "01547", "0155", "01558", "0156", "01564", "0157", "0158", "01586", "01587", "0162", "0163", "01632", "01634", "01635", "0164", "01648", "0165", "01654", "01655", "01656", "01658", "0166", "0167"],
  };
  // 準備中の地方（まだ対応エリアに入れていない）の登録も、同じ決まりで確かめる
  const contacts = ALL_MUNICIPALITIES.flatMap((m) =>
    [m.contact, ...Object.values(m.contactByCode ?? {})].filter((c) => c?.phone).map((c) => ({ m, phone: c!.phone! })),
  );

  it.each(contacts.map(({ m, phone }) => [`${m.pref}${m.name}`, m.pref, phone] as const))("%s %s %s", (_, pref, phone) => {
    const numbers = phone.match(/[\d-]+-[\d-]+/g) ?? [];
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) {
      const [area, local, sub] = n.split("-");
      expect(n, "固定電話は 10 桁").toMatch(/^\d+-\d+-\d{4}$/);
      expect(area + local + sub).toHaveLength(10);
      expect(AREA[pref], `${n}: ${pref}の市外局番ではない`).toContain(area);
      // 市外局番＋市内局番はどの地域でも 6 桁（03-xxxx / 047-xxx / 0476-xx）
      expect((area + local).length, `${n}: 市外局番と市内局番の区切り位置が違う`).toBe(6);
      if (area === "04") expect(local[0], `${n}: 04 の後は 2（埼玉）か 7（千葉）`).toBe(pref === "埼玉県" ? "2" : "7");
    }
  });
});

describe("MUNICIPALITIES", () => {
  it("市区町村コードが重複していない（準備中の地方も入れて）", () => {
    const codes = ALL_MUNICIPALITIES.flatMap((m) => m.codes);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("どの地図リンクも URL を作れる（準備中の地方も入れて）", () => {
    for (const m of ALL_MUNICIPALITIES) {
      for (const link of m.maps) {
        expect(link.build !== null || typeof link.url === "string", `${m.name} ${link.label}`).toBe(true);
      }
    }
  });

  it("すべての市町村（政令市は全区）に問い合わせ先がある（道路図が調査中の市町村は地図はまだ無いが、問い合わせ先はある。R10）", () => {
    for (const m of ALL_MUNICIPALITIES) {
      if (m.coverage === "unknown") expect(m.maps, m.name).toEqual([]);
      for (const c of m.codes) expect(resolveContact(m, c), `${m.name}(${c})`).toBeDefined();
    }
    // 日向市（市のホームページが臨時のページ）：臨時のページの代表電話と開庁時間
    expect(resolveContact(findMunicipality("45206")!, "45206")).toMatchObject({ phone: "0982-52-2111（代表）", hours: expect.stringContaining("8:45〜16:30") });
  });

  it("さいたま市は区ごとに北部／南部建設事務所へ振り分ける", () => {
    const m = findMunicipality("11103")!; // 大宮区
    expect(resolveContact(m, "11103")!.dept).toContain("北部");
    expect(resolveContact(m, "11107")!.dept).toContain("南部"); // 浦和区
  });

  it("さいたま市の道路種別は窓口のみ（電話の発信ボタンを出さない）", () => {
    const m = findMunicipality("11103")!;
    expect(resolveContact(m, "11103")).toMatchObject({ phone: "048-646-3237", noPhoneInquiry: true });
    expect(resolveContact(m, "11107")).toMatchObject({ phone: "048-840-6237", noPhoneInquiry: true });
  });
});

describe("都市計画区域外（国交省 令和6年都市計画現況調査の都市別一覧に無い市町村）", () => {
  // 千葉6・東京5・群馬7・埼玉1。いずれも区域外に接道を求める条例（建築基準法68条の9）の適用も無い。
  // 静岡3は県「静岡県の土地利用」の市町別都市計画区域面積（令和4年3月31日現在）で区域が無い町。
  // 山梨7は県の都市計画区域マスタープラン（12区域）の市町村に無い市町村。
  // 長野33は県「長野県の都市計画 資料編」（2025年3月31日現在）の都市計画決定事項一覧表（39区域・44市町村）に無い町村。
  // 愛知3は県の6都市計画区域（51市町村）に無い北設楽郡の町村
  const OUTSIDE = {
    "12234": "南房総市", "12463": "鋸南町", "12342": "神崎町", "12422": "睦沢町", "12426": "長柄町", "12441": "大多喜町",
    "13307": "檜原村", "13308": "奥多摩町", "13362": "利島村", "13382": "御蔵島村", "13402": "青ヶ島村",
    "10366": "上野村", "10367": "神流町", "10383": "南牧村", "10428": "高山村", "10443": "片品村", "10444": "川場村", "10448": "昭和村",
    "11369": "東秩父村",
    "22305": "松崎町", "22306": "西伊豆町", "22429": "川根本町",
    "19209": "北杜市", "19364": "早川町", "19366": "南部町", "19422": "道志村", "19429": "鳴沢村", "19442": "小菅村", "19443": "丹波山村",
    "20304": "川上村", "20305": "南牧村", "20306": "南相木村", "20307": "北相木村", "20324": "立科町", "20349": "青木村", "20350": "長和町", "20363": "原村",
    "20404": "阿南町", "20407": "阿智村", "20409": "平谷村", "20410": "根羽村", "20411": "下條村", "20412": "売木村", "20413": "天龍村", "20414": "泰阜村",
    "20415": "喬木村", "20416": "豊丘村", "20417": "大鹿村", "20423": "南木曽町", "20425": "木祖村", "20429": "王滝村", "20430": "大桑村",
    "20446": "麻績村", "20448": "生坂村", "20450": "山形村", "20451": "朝日村", "20452": "筑北村", "20486": "小谷村", "20543": "高山村", "20588": "小川村",
    "20562": "木島平村", "20602": "栄村",
    "23561": "設楽町", "23562": "東栄町", "23563": "豊根村",
    "21504": "七宗町", "21506": "白川町", "21507": "東白川村", "21604": "白川村",
    "15405": "出雲崎町", "15482": "津南町", "15504": "刈羽村", "15581": "関川村", "15586": "粟島浦村",
    "17386": "宝達志水町", "17407": "中能登町",
    "18382": "池田町", "18404": "南越前町", "18483": "おおい町",
  };

  it("区域外の町村は「都市計画区域外」で、道路種別の地図を出さない", () => {
    for (const [code, name] of Object.entries(OUTSIDE)) {
      const m = findMunicipality(code)!;
      expect(m.name).toBe(name);
      expect(m.coverage, name).toBe("outside");
      expect(m.maps.filter((l) => l.kind !== "public_road"), name).toEqual([]);
    }
  });

  it("都市計画区域の外の接道の扱いを「原則かからない」と言い切らない（準都市計画区域・条例の所もある。2026-11-29。COPY-13）", () => {
    for (const m of ALL_MUNICIPALITIES) expect(m.note ?? "", m.name).not.toMatch(/原則(かか|あり|な[いし])/);
  });

  it("区域外でも条例で接道義務がかかる町村（長瀞町・清川村・嬬恋村）は区域外にしない", () => {
    for (const code of ["11363", "14402", "10425"]) {
      const m = findMunicipality(code)!;
      expect(m.coverage, m.name).not.toBe("outside");
      expect(m.note, m.name).toContain("都市計画区域外");
    }
  });
});

describe("静岡県の道路図", () => {
  // 静岡県庁（葵区追手町9-6）
  const KENCHO = { lat: 34.9768, lng: 138.3831 };

  it("県が扱う市町は県GIS（geocloud 旧版の形）を開き、土木事務所が問い合わせ先", () => {
    const m = findMunicipality("22325")!; // 函南町
    expect(m.coverage).toBe("partial");
    const [link] = buildLinks(m, KENCHO.lat, KENCHO.lng);
    expect(link.url).toBe("https://www.gis.pref.shizuoka.jp/?mc=02&mp=101&z=18&ll=34.976800%2C138.383100");
    expect(link.pinpoint && link.verified).toBe(true);
    expect(resolveContact(m, "22325")!.dept).toContain("沼津土木事務所");
  });

  it("静岡市はしずマップ（geocloud 新版）、浜松市は wagmap を開き、浜名区・天竜区は北部都市整備事務所", () => {
    const shizuoka = findMunicipality("22102")!; // 駿河区
    expect(buildLinks(shizuoka, KENCHO.lat, KENCHO.lng)[0].url).toBe("https://city.shizuoka.geocloud.jp/mp/500?z=18&ll=34.976800,138.383100");
    const hamamatsu = findMunicipality("22140")!; // 天竜区
    expect(buildLinks(hamamatsu, 34.71, 137.726)[0].url).toBe("https://www2.wagmap.jp/hamamatsu/Map?mid=65&mpx=137.726000&mpy=34.710000&mps=1000&gprj=2");
    expect(resolveContact(hamamatsu, "22140")!.dept).toContain("北部都市整備事務所");
    expect(resolveContact(hamamatsu, "22138")!.dept).toBe("都市整備部 建築行政課");
  });

  it("湖西市は ArcGIS の地図を物件の位置で開く（市のデータをアプリの中に表示するのは、使ってよいと確かめてから）", () => {
    const m = findMunicipality("22221")!;
    expect(m.coverage).toBe("full");
    const [link] = buildLinks(m, 34.718, 137.531);
    expect(link.url).toBe("https://experience.arcgis.com/experience/dd07e699e2ce41ac8a265a386f59f6f3/page/page_40/#widget_950=center:137.531000%2C34.718000%2C4326,scale:2500");
    // 読み方の設定は残してあるが、利用規約で使ってよいと確かめるまで使わない（road-read-permission.ts）
    expect(m.maps[0].read?.field).toBe("a_type");
    expect(link.read).toBeUndefined();
  });

  it("PDF で公開している市（沼津・三島・裾野・袋井）は一覧ページを開く", () => {
    for (const [code, name] of [["22203", "沼津市"], ["22206", "三島市"], ["22220", "裾野市"], ["22216", "袋井市"]] as const) {
      const m = findMunicipality(code)!;
      expect(m.name).toBe(name);
      const pdf = buildLinks(m, 35, 138.8).find((l) => !l.pinpoint)!;
      expect(pdf.url, name).toMatch(/^https:\/\/www\.city\./);
    }
  });

  it("菊川市は市の地図を先に、県GISも開く", () => {
    const links = buildLinks(findMunicipality("22224")!, 34.758, 138.084);
    expect(links.map((l) => l.kind)).toEqual(["road_type", "road_type", "public_road"]);
    expect(links[0].url).toContain("wagmap.jp/kikugawa/Map?mid=5&");
    expect(links[1].url).toContain("gis.pref.shizuoka.jp");
  });
});

describe("山梨県の道路図", () => {
  it("甲府市以外は建設事務所ごとの県GIS（まっぷDE山梨）を開き、建設事務所が問い合わせ先", () => {
    const kai = findMunicipality("19210")!; // 甲斐市
    expect(kai.coverage).toBe("partial");
    const [link] = buildLinks(kai, 35.6606, 138.5156);
    expect(link.url).toBe("https://gis.pref.yamanashi.jp/webgis/?mp=502-125&bt=0&z=18&ll=35.660600%2C138.515600");
    expect(link.kind).toBe("designated_only");
    expect(resolveContact(kai, "19210")!.dept).toContain("中北建設事務所");
    expect(buildLinks(findMunicipality("19202")!, 35.4876, 138.8078)[0].url).toContain("mp=503-67"); // 富士吉田市
    expect(buildLinks(findMunicipality("19205")!, 35.6935, 138.6872)[0].url).toContain("mp=500-61"); // 山梨市
    expect(buildLinks(findMunicipality("19365")!, 35.4661, 138.4421)[0].url).toContain("mp=501-31"); // 身延町
  });

  it("甲府市は道路種別が非公開で、こうふMAPの認定路線情報を開く", () => {
    const m = findMunicipality("19201")!;
    expect(m.coverage).toBe("none");
    const links = buildLinks(m, 35.6642, 138.5683);
    expect(links.map((l) => l.kind)).toEqual(["public_road", "public_road"]);
    expect(links[0].url).toBe("https://kofu.geocloud.jp/mp/329?z=18&ll=35.664200,138.568300");
    // 市のページは道路相談カードを持って窓口へと案内し、電話で答えないとは書いていない（確かめ直し 7。前は noPhoneInquiry）
    expect(resolveContact(m, "19201")).toMatchObject({ phone: "055-237-5824" });
    expect(resolveContact(m, "19201")?.noPhoneInquiry).toBeUndefined();
  });

  it("笛吹市は県の地図のあとに市道の路線網図を足す", () => {
    const links = buildLinks(findMunicipality("19211")!, 35.6475, 138.6399);
    expect(links.map((l) => l.kind)).toEqual(["designated_only", "public_road"]);
    expect(links[1].url).toContain("wagmap.jp/fuefuki/Map?mid=4&");
  });
});

describe("長野県の道路図", () => {
  it("長野市・松本市（特定行政庁）は市の wagmap の指定道路図を開く", () => {
    const nagano = findMunicipality("20201")!;
    expect(nagano.coverage).toBe("full");
    const links = buildLinks(nagano, 36.6513, 138.181);
    expect(links.map((l) => l.kind)).toEqual(["road_type", "public_road", "public_road"]);
    expect(links[0].url).toBe("https://www2.wagmap.jp/nagano/Map?mid=40&mpx=138.181000&mpy=36.651300&mps=1000&gprj=2");
    expect(resolveContact(nagano, "20201")).toMatchObject({ phone: "026-224-5048", noPhoneInquiry: true });
    const matsumoto = findMunicipality("20202")!;
    expect(matsumoto.coverage).toBe("full");
    expect(buildLinks(matsumoto, 36.2381, 137.9718)[0].url).toContain("wagmap.jp/matsumoto/Map?mid=2&");
  });

  it("上田市（特定行政庁）は道路図が非公開で地図が無く、建築指導課が問い合わせ先", () => {
    const m = findMunicipality("20203")!;
    expect(m.coverage).toBe("none");
    expect(m.maps).toEqual([]);
    expect(resolveContact(m, "20203")!.phone).toBe("0268-23-5430");
  });

  it("飯田市（限定特定行政庁）はいいだWebまっぷの位置指定道路の図と道路網図を開く", () => {
    const m = findMunicipality("20205")!;
    expect(m.coverage).toBe("partial");
    const links = buildLinks(m, 35.5148, 137.8216);
    expect(links.map((l) => l.kind)).toEqual(["designated_only", "public_road"]);
    expect(links[0].url).toBe("https://iida.geocloud.jp/mp/15?z=18&ll=35.514800,137.821600");
    expect(links[1].url).toBe("https://iida.geocloud.jp/mp/3?z=18&ll=35.514800,137.821600");
  });

  it("県が扱う市町村は道路種別の地図が無く、建設事務所が問い合わせ先。市の道路台帳があれば添える", () => {
    const suzaka = findMunicipality("20207")!;
    // 県の指定道路図はネットに無いが、須坂市の位置指定道路は長野建設事務所の調書の一覧表（指定道路の位置＝地名地番つき）で探せるので「一部」
    expect(suzaka.coverage).toBe("partial");
    expect(suzaka.note).toContain("指定道路調書の一覧表");
    expect(resolveContact(suzaka, "20207")!.dept).toContain("長野建設事務所");
    const links = buildLinks(suzaka, 36.6512, 138.3072);
    expect(links.map((l) => l.kind)).toEqual(["public_road", "designated_only"]);
    expect(links[0].url).toBe("https://experience.arcgis.com/experience/596c785b14594ba4bcf4f079acaab484/#widget_6=center:138.307200%2C36.651200%2C4326,scale:2500");
    expect(links[1].url).toBe("https://www.pref.nagano.lg.jp/choken/kannai/renrakusaki/kenchikuka/index.html");
    const azumino = findMunicipality("20220")!;
    expect(buildLinks(azumino, 36.3039, 137.9057)[0].url).toBe(
      "https://azuminocity.maps.arcgis.com/apps/webappviewer/index.html?id=ff06b231e28949d889bd1182cddc9eb1&center=137.905700,36.303900,4326&scale=2500",
    );
    expect(resolveContact(azumino, "20220")!.dept).toContain("松本建設事務所");
    // 諏訪市は2026年9月末で限定特定行政庁を廃止し、県の諏訪建設事務所が扱う
    expect(resolveContact(findMunicipality("20206")!, "20206")!.phone).toBe("0266-57-2923");
    expect(findMunicipality("20214")!.maps).toEqual([]); // 茅野市
  });

  it("小諸市の路線網図（PDF）は URL だけで、位置から URL を作らない", () => {
    const m = findMunicipality("20208")!;
    const pdf = m.maps.find((l) => l.kind === "public_road")!;
    expect(pdf.build).toBeNull();
    expect(pdf.url).toContain("city.komoro.lg.jp");
    expect(buildLinks(m, 36.3271, 138.4262).map((l) => l.kind)).toEqual(["public_road", "designated_only"]);
  });
});

describe("愛知県の道路図", () => {
  it("名古屋市は市の指定道路図を #ズーム/緯度/経度 で開き、全区で同じ問い合わせ先", () => {
    const m = findMunicipality("23106")!; // 中区
    expect(m.name).toBe("名古屋市");
    expect(m.codes).toHaveLength(16);
    // 指定道路図に4号は載っていないので「一部」（確かめ直し 7 の MEDIUM-2）
    expect(m.coverage).toBe("partial");
    const links = buildLinks(m, 35.1815, 136.9066);
    expect(links[0].url).toBe("https://www.shiteidourozu.city.nagoya.jp/nagoya/#17/35.181500/136.906600");
    expect(links[0].kind).toBe("road_type");
    expect(resolveContact(m, "23116")!.phone).toBe("052-972-2928");
  });

  it("豊橋・豊田・岡崎は wagmap の道路図、一宮・春日井は道路種別が非公開", () => {
    expect(buildLinks(findMunicipality("23201")!, 34.7692, 137.3915)[0].url).toBe("https://www2.wagmap.jp/toyohashi/Map?mid=30&mpx=137.391500&mpy=34.769200&mps=1000&gprj=2");
    expect(buildLinks(findMunicipality("23211")!, 35.0824, 137.1564)[0].url).toContain("wagmap.jp/toyotacity/Map?mid=13&");
    expect(buildLinks(findMunicipality("23202")!, 34.9545, 137.1744).map((l) => l.kind)).toEqual(["road_type", "public_road"]);
    expect(findMunicipality("23203")!.coverage).toBe("none"); // 一宮市
    expect(resolveContact(findMunicipality("23203")!, "23203")).toMatchObject({ phone: "0586-28-8645", noPhoneInquiry: true });
    expect(findMunicipality("23206")!.maps.map((l) => l.kind)).toEqual(["public_road"]); // 春日井市
  });

  it("限定特定行政庁の11市は市の建築課が問い合わせ先", () => {
    for (const [code, phone] of [["23204", "0561-88-2686"], ["23205", "0569-84-0671"], ["23207", "0533-89-2117"], ["23210", "0566-62-1021"], ["23212", "0566-71-2241"], ["23213", "0563-65-2381"], ["23217", "0587-54-1111"], ["23219", "0568-76-1142"], ["23220", "0587-32-1409"], ["23222", "0562-38-6404"], ["23223", "0562-45-6314"]] as const) {
      const m = findMunicipality(code)!;
      expect(m.coverage, m.name).toBe("none");
      expect(resolveContact(m, code)!.phone, m.name).toBe(phone);
      expect(m.note, m.name).toContain("限定特定行政庁");
    }
  });

  it("県が扱う市町村は建設事務所が問い合わせ先。cloudgis・wagmap の道路台帳があれば添える", () => {
    const nagakute = findMunicipality("23238")!;
    expect(resolveContact(nagakute, "23238")!.dept).toContain("尾張建設事務所");
    expect(buildLinks(nagakute, 35.1841, 137.0486)[0].url).toBe("https://nagakute.cloudgis.jp/road/?lon=137.048600&lat=35.184100&z=18");
    expect(buildLinks(findMunicipality("23214")!, 34.8264, 137.2197)[0].url).toBe("https://gamagori.cloudgis.jp/road/?lon=137.219700&lat=34.826400&z=18");
    expect(buildLinks(findMunicipality("23225")!, 35.0015, 137.0505).map((l) => l.kind)).toEqual(["public_road", "public_road"]); // 知立市
    expect(findMunicipality("23209")!.maps).toEqual([]); // 碧南市
    expect(resolveContact(findMunicipality("23231")!, "23231")!.phone).toBe("0532-52-1315"); // 田原市 → 東三河
  });
});

describe("岐阜県の道路図", () => {
  it("可児市は県域統合型GISぎふの道路種別（2号・2項・位置指定）と道路台帳図を 1/2500 で開く", () => {
    const m = findMunicipality("21214")!;
    expect(m.coverage).toBe("partial");
    const links = buildLinks(m, 35.425953, 137.061022);
    expect(links[0].kind).toBe("road_type");
    expect(links[0].url).toBe("https://gis-gifu.jp/gifu/Map?mid=11017&mpx=137.061022&mpy=35.425953&mps=2500&gprj=3");
    expect(links[1].url).toBe("https://gis-gifu.jp/gifu/Map?mid=20010&mpx=137.061022&mpy=35.425953&mps=2500&gprj=3");
    expect(resolveContact(m, "21214")!.phone).toBe("0574-62-1111");
  });

  it("特定行政庁の3市は道路種別が非公開で、県域統合型GISぎふの認定路線図・道路台帳を添える", () => {
    const gifu = findMunicipality("21201")!;
    expect(gifu.coverage).toBe("none");
    expect(buildLinks(gifu, 35.4232, 136.7606)[0].url).toBe("https://gis-gifu.jp/gifu/Map?mid=20008&mpx=136.760600&mpy=35.423200&mps=2500&gprj=3");
    expect(resolveContact(gifu, "21201")!.phone).toBe("058-214-2428");
    expect(buildLinks(findMunicipality("21202")!, 35.3594, 136.6179)[0].url).toContain("gis-gifu.jp/gifu/Map?mid=429&");
    expect(buildLinks(findMunicipality("21213")!, 35.3989, 136.8483)[0].url).toContain("mid=12105&");
    expect(resolveContact(findMunicipality("21213")!, "21213")!.phone).toBe("058-383-1482");
  });

  it("県が扱う市町村は市町村の建築担当課が問い合わせ先で、注記に県の建築事務所を書く。PDF や cloud-gis の道路図は座標なしの入口", () => {
    const seki = findMunicipality("21205")!;
    expect(resolveContact(seki, "21205")!.dept).toBe("都市計画課 開発建築係");
    expect(seki.note).toContain("中濃建築事務所");
    expect(buildLinks(seki, 35.4957, 136.9181)[0].url).toContain("mid=3000&");
    const mino = buildLinks(findMunicipality("21207")!, 35.5448, 136.9077);
    expect(mino[0].url).toBe("https://www.city.mino.gifu.jp/docs/952459.html");
    expect(mino[0].pinpoint).toBe(false);
    const hashima = findMunicipality("21209")!.maps[0];
    expect(hashima.verified).toBe(false);
    expect(hashima.url).toBe("https://www.cloud-gis.jp/HashimaMap/terms.html");
    expect(findMunicipality("21302")!.maps).toEqual([]); // 岐南町
    expect(resolveContact(findMunicipality("21302")!, "21302")!.phone).toBe("058-247-1360");
  });

  it("限定特定行政庁の高山・多治見は非公開、七宗町・白川町・東白川村・白川村は都市計画区域外", () => {
    expect(resolveContact(findMunicipality("21203")!, "21203")!.phone).toBe("0577-35-3159");
    expect(findMunicipality("21204")!.note).toContain("限定特定行政庁");
    for (const code of ["21504", "21506", "21507", "21604"]) expect(findMunicipality(code)!.coverage).toBe("outside");
  });
});

describe("新潟県の道路図", () => {
  it("新潟市は にいがたeマップ（geogeo）の指定道路情報を lat/lng/z で開き、全区で同じ問い合わせ先（電話不可）", () => {
    const m = findMunicipality("15103")!; // 中央区
    expect(m.name).toBe("新潟市");
    expect(m.codes).toHaveLength(8);
    expect(m.coverage).toBe("partial");
    const links = buildLinks(m, 37.916192, 139.036426);
    expect(links[0].kind).toBe("designated_only");
    expect(links[0].url).toBe("https://niigata.e-map.geogeo.jp/maps?mode=theme&lid=0&mid=15&lat=37.916192&lng=139.036426&z=17");
    expect(links[1].url).toContain("mid=9&");
    expect(resolveContact(m, "15108")).toMatchObject({ phone: "025-226-2845", noPhoneInquiry: true });
  });

  it("長岡は wagmap の道路情報、柏崎は ArcGIS の指定道路図、上越・新発田は位置指定道路の地図", () => {
    expect(buildLinks(findMunicipality("15202")!, 37.4463, 138.8512)[0].url).toBe("https://www2.wagmap.jp/nagaoka/Map?mid=181&mpx=138.851200&mpy=37.446300&mps=2500&gprj=2");
    const kz = buildLinks(findMunicipality("15205")!, 37.3718, 138.5589);
    expect(kz[0].url).toBe("https://experience.arcgis.com/experience/0e686a1a7bae470c820d1327324c0b76/#widget_6=center:138.558900%2C37.371800%2C4326,scale:2500");
    expect(kz[0].kind).toBe("road_type");
    expect(kz[1].url).toContain("kashiwazaki.maps.arcgis.com/apps/webappviewer/index.html?id=4349877834834b94a74debf2267e4857&center=138.558900,37.371800,4326");
    expect(buildLinks(findMunicipality("15222")!, 37.1479, 138.236)[0].kind).toBe("designated_only"); // 上越
    expect(buildLinks(findMunicipality("15206")!, 37.9478, 139.3268)[0].url).toBe("https://gisshibatamap.geogeo.jp/maps?mode=theme&lid=1&mid=11&lat=37.947800&lng=139.326800&z=17");
    expect(resolveContact(findMunicipality("15204")!, "15204")).toMatchObject({ phone: "0256-34-5727", noPhoneInquiry: true }); // 三条
    expect(findMunicipality("15204")!.maps[0].verified).toBe(false);
  });

  it("県が扱う市町村は地域振興局の建築課が問い合わせ先。妙高は市の地図に位置指定・2項の図、見附は ArcGIS の路線網図、小千谷は PDF", () => {
    expect(resolveContact(findMunicipality("15212")!, "15212")!.phone).toBe("0254-26-9199"); // 村上 → 新発田
    const myoko = findMunicipality("15217")!;
    expect(myoko.coverage).toBe("partial");
    expect(buildLinks(myoko, 37.0256, 138.2536)[0].url).toBe("https://myokomap.geogeo.jp/maps?mode=theme&lid=1&mid=6&lat=37.025600&lng=138.253600&z=17");
    expect(resolveContact(myoko, "15217")!.phone).toBe("025-526-9529");
    expect(buildLinks(findMunicipality("15211")!, 37.5315, 138.9125)[0].url).toContain("mitsukecity.maps.arcgis.com/apps/webappviewer/index.html?id=51158390d69243bbacba49b89e9c3de1&center=138.912500,37.531500,4326");
    expect(buildLinks(findMunicipality("15208")!, 37.3138, 138.7951)[0].pinpoint).toBe(false); // 小千谷
    expect(buildLinks(findMunicipality("15210")!, 37.1276, 138.7595)[0].url).toBe("http://map.city.tokamachi.lg.jp/maps?mode=theme&lid=1&mid=24&lat=37.127600&lng=138.759500&z=17");
    for (const code of ["15405", "15482", "15504", "15581", "15586"]) expect(findMunicipality(code)!.coverage).toBe("outside");
  });
});

describe("富山県の道路図", () => {
  it("富山市はインフォマップとやま（wagmap）の路線網図、道路種別は窓口のみ（電話不可）。高岡市は PDF の道路網図", () => {
    const m = findMunicipality("16201")!;
    expect(m.coverage).toBe("none");
    expect(buildLinks(m, 36.6959, 137.2137)[0].url).toBe("https://www2.wagmap.jp/toyama/Map?mid=21&mpx=137.213700&mpy=36.695900&mps=2500&gprj=2");
    expect(resolveContact(m, "16201")).toMatchObject({ phone: "076-443-2107", noPhoneInquiry: true });
    const tk = buildLinks(findMunicipality("16202")!, 36.7541, 137.0256);
    expect(tk[0].pinpoint).toBe(false);
    expect(resolveContact(findMunicipality("16202")!, "16202")!.phone).toBe("0766-20-1429");
  });

  it("県が扱う13市町村は県の指定道路図（座標なし）と土木センター建築課。滑川は wagmap、南砺は geogeo、砺波は Google マイマップ", () => {
    const uozu = findMunicipality("16204")!;
    expect(uozu.coverage).toBe("partial");
    const links = buildLinks(uozu, 36.8273, 137.4093);
    expect(links[0].kind).toBe("designated_only");
    expect(links[0].url).toBe("https://publicsite.tdcp.pref.toyama.jp/panel/1741240937690");
    expect(links[0].pinpoint).toBe(false);
    expect(resolveContact(uozu, "16204")!.phone).toBe("0765-22-9117");
    expect(buildLinks(findMunicipality("16206")!, 36.7642, 137.3413)[1].url).toBe("https://www2.wagmap.jp/namerikawacity/Map?mid=7&mpx=137.341300&mpy=36.764200&mps=2500&gprj=2");
    expect(buildLinks(findMunicipality("16210")!, 36.5577, 136.8747)[1].url).toBe("https://nanto.geogeo.jp/maps?mode=theme&lid=0&mid=7&lat=36.557700&lng=136.874700&z=17");
    expect(buildLinks(findMunicipality("16208")!, 36.6475, 136.9622)[1].url).toBe("https://www.google.com/maps/d/viewer?mid=1kE1n5Zls8Cn5RRjPi5c0IcsbckU&ll=36.647500,136.962200&z=17");
    expect(resolveContact(findMunicipality("16321")!, "16321")!.phone).toBe("076-444-4449"); // 舟橋村 → 富山
    expect(resolveContact(findMunicipality("16211")!, "16211")!.phone).toBe("0766-26-8426"); // 射水市 → 高岡
    expect(MUNICIPALITIES.filter((x) => x.pref === "富山県" && x.coverage === "outside")).toHaveLength(0);
  });
});

describe("石川県の道路図", () => {
  it("金沢市はまちづくり支援情報システム（wagmap）の建築基準関係道路等情報。道路の相談は建築指導課 宅地係", () => {
    const m = findMunicipality("17201")!;
    expect(m.coverage).toBe("partial");
    const links = buildLinks(m, 36.5613, 136.6562);
    expect(links[0]).toMatchObject({ kind: "road_type", pinpoint: true, verified: true });
    expect(links[0].url).toBe("https://www2.wagmap.jp/kanazawa-mss/Map?mid=10&mpx=136.656200&mpy=36.561300&mps=2500&gprj=2");
    expect(links[0].legend?.map((x) => x.label)).toEqual(expect.arrayContaining(["市道", "位置指定道路", "42条1項4号道路"]));
    expect(links[1]).toMatchObject({ kind: "public_road", url: "https://www2.wagmap.jp/kanazawa-mss/Map?mid=5&mpx=136.656200&mpy=36.561300&mps=2500&gprj=2" });
    expect(resolveContact(m, "17201")!.phone).toBe("076-220-2329");
  });

  it("小松市・能美市は表示するレイヤ（mtl）を付けて、建築基準法の道路を最初から出す", () => {
    const komatsu = findMunicipality("17203")!;
    expect(komatsu.coverage).toBe("full");
    const [k] = buildLinks(komatsu, 36.4027, 136.4524);
    expect(k.url).toBe("https://www2.wagmap.jp/komatsu/Map?mid=2&mpx=136.452400&mpy=36.402700&mps=2500&gprj=2&mtl=204");
    expect(k.legend?.map((x) => x.label)).toEqual(expect.arrayContaining(["第一号", "第五号", "法第86条第2項"]));
    const nomi = findMunicipality("17211")!;
    expect(nomi.coverage).toBe("partial");
    const [n] = buildLinks(nomi, 36.4468, 136.5547);
    expect(n.url).toBe("https://www2.wagmap.jp/nomi/Map?mid=5&mpx=136.554700&mpy=36.446800&mps=2500&gprj=2&mtl=49");
    expect(n.legend?.map((x) => x.label)).toEqual(expect.arrayContaining(["1号市道", "2項道路"]));
    expect(resolveContact(nomi, "17211")!.phone).toBe("0761-58-2251");
  });

  it("七尾・加賀・白山・野々市は道路種別が非公開。白山は wagmap、野々市は PDF、加賀は Sonicweb（未確認）の市道の地図", () => {
    for (const code of ["17202", "17206", "17210", "17212"]) expect(findMunicipality(code)!.coverage).toBe("none");
    expect(buildLinks(findMunicipality("17210")!, 36.5145, 136.5656)[0].url).toBe("https://www2.wagmap.jp/hakusan/Map?mid=3&mpx=136.565600&mpy=36.514500&mps=2500&gprj=2");
    expect(buildLinks(findMunicipality("17212")!, 36.5195, 136.6097)[0].pinpoint).toBe(false);
    expect(buildLinks(findMunicipality("17206")!, 36.3028, 136.3148)[0]).toMatchObject({ verified: false, url: "https://www.sonicweb-asp.jp/kaga/map?theme=th_29&pos=136.314800%2C36.302800&scale=1000" });
    expect(resolveContact(findMunicipality("17202")!, "17202")!.phone).toBe("0767-53-8429");
  });

  it("県が扱う12市町は4土木事務所の建築課。宝達志水町・中能登町は都市計画区域外", () => {
    expect(resolveContact(findMunicipality("17324")!, "17324")!.phone).toBe("0761-21-3333"); // 川北町 → 南加賀
    expect(resolveContact(findMunicipality("17209")!, "17209")!.phone).toBe("076-289-4162"); // かほく市 → 津幡
    expect(resolveContact(findMunicipality("17207")!, "17207")!.phone).toBe("0767-52-7604"); // 羽咋市 → 中能登
    expect(resolveContact(findMunicipality("17205")!, "17205")!.phone).toBe("0768-26-2353"); // 珠洲市 → 奥能登
    expect(buildLinks(findMunicipality("17204")!, 37.3906, 136.8992)[0].url).toBe("https://www.city.wajima.ishikawa.jp/docs/2024080100014/");
    expect(MUNICIPALITIES.filter((x) => x.pref === "石川県" && x.coverage === "outside").map((x) => x.name)).toEqual(["宝達志水町", "中能登町"]);
    expect(MUNICIPALITIES.filter((x) => x.pref === "石川県")).toHaveLength(19);
  });
});

describe("福井県の道路図", () => {
  it("県が扱う市町は県の指定道路マップ（wagmap・位置指定道路だけ）と土木事務所の建築課。凡例は42条1項5号の1つ", () => {
    const sakai = findMunicipality("18210")!;
    expect(sakai.coverage).toBe("partial");
    const links = buildLinks(sakai, 36.1669, 136.2315);
    expect(links[0]).toMatchObject({ kind: "designated_only", pinpoint: true, verified: true });
    expect(links[0].url).toBe("https://www2.wagmap.jp/fukuidouro/Map?mid=1&mpx=136.231500&mpy=36.166900&mps=2500&gprj=2");
    expect(links[0].legend).toEqual([{ label: "42条1項5号", color: expect.stringMatching(/^#[0-9a-f]{6}$/) }]);
    // 坂井市WebMap（地理院地図と同じ作り）の認定路線網図
    expect(links[1].url).toBe("https://www.city.fukui-sakai.lg.jp/webmap/index.html#17/36.166900/136.231500/&base=std&ls=std%7Cshidou&disp=11");
    expect(resolveContact(sakai, "18210")!.phone).toBe("0776-82-1110"); // 三国土木事務所
  });

  it("敦賀市はつるがマップ（wagmap）の認定路線網図と道路台帳、越前市は Sonicweb（未確認）、大野・鯖江・あわらは PDF", () => {
    const tsuruga = buildLinks(findMunicipality("18202")!, 35.6452, 136.0555);
    expect(tsuruga.map((l) => l.url)).toEqual([
      "https://www2.wagmap.jp/fukuidouro/Map?mid=1&mpx=136.055500&mpy=35.645200&mps=2500&gprj=2",
      "https://www2.wagmap.jp/tsuruga/Map?mid=10&mpx=136.055500&mpy=35.645200&mps=2500&gprj=2",
      "https://www2.wagmap.jp/tsuruga/Map?mid=12&mpx=136.055500&mpy=35.645200&mps=2500&gprj=2",
    ]);
    expect(buildLinks(findMunicipality("18209")!, 35.9036, 136.1689)[1]).toMatchObject({ verified: false, url: "https://www.sonicweb-asp.jp/echizen2/map?theme=th_7&pos=136.168900%2C35.903600&scale=1000" });
    for (const code of ["18205", "18207", "18208"]) expect(buildLinks(findMunicipality(code)!, 36, 136.3)[1].pinpoint, code).toBe(false);
  });

  it("福井市は特定行政庁で県の地図に載らない。若狭町は旧三方町が敦賀、旧上中町が小浜の土木事務所", () => {
    const fukui = findMunicipality("18201")!;
    // 道路種別の地図は無いが、位置指定道路は市の一覧表（指定当時の地名地番つき）で探せるので「一部」（2026-11-21）
    expect(fukui.coverage).toBe("partial");
    expect(fukui.maps[0]).toMatchObject({ kind: "designated_only", build: null });
    expect(fukui.maps[0].tip).toContain("指定当時の地名地番");
    expect(fukui.maps.some((l) => l.build && l.build(36, 136).includes("fukuidouro"))).toBe(false);
    expect(resolveContact(fukui, "18201")!.phone).toBe("0776-20-5574");
    expect(resolveContact(findMunicipality("18501")!, "18501")).toMatchObject({ phone: "0770-22-5486", note: expect.stringContaining("0770-56-5914") });
    expect(MUNICIPALITIES.filter((x) => x.pref === "福井県" && x.coverage === "outside").map((x) => x.name)).toEqual(["池田町", "南越前町", "おおい町"]);
    expect(MUNICIPALITIES.filter((x) => x.pref === "福井県")).toHaveLength(17);
  });
});

describe("青森県の道路図", () => {
  const aomori = MUNICIPALITIES.filter((m) => m.pref === "青森県");

  it("県が扱う市町村は県の道路種別図（ZIP の中の PDF）で、物件の位置から図面番号（国土基本図の図郭・第X系）を出す", () => {
    // 役場の位置（国土地理院の住所検索）→ 図面番号（平面直角座標の換算は国土地理院の計算と一致、10GE52 は地理院地図と画像で照合）
    const at = (code: string, lat: number, lng: number) => buildLinks(findMunicipality(code)!, lat, lng)[0];
    expect(at("02301", 40.926051, 140.955937)).toMatchObject({ kind: "road_type", verified: true, sheet: { label: "10GE52", zip: true } }); // 平内町（東青）
    expect(at("02208", 41.293052, 141.183058).sheet?.label).toBe("10FE27"); // むつ市（下北）
    expect(at("02207", 40.683072, 141.369086).sheet?.label).toBe("10HF41"); // 三沢市（上北）
    expect(at("02210", 40.583742, 140.567123).sheet?.label).toBe("10HD84"); // 平川市（中南）
    expect(at("02442", 40.531105, 141.307783).sheet?.label).toBe("10IF00"); // 五戸町（三八）
    expect(at("02209", 40.808738, 140.380191).sheet?.label).toBe("10HD00"); // つがる市（西北）
    const l = at("02301", 40.926051, 140.955937);
    expect(l.url).toContain("kijyunho.html");
    expect(l.sheet?.howto).toContain("東青県土整備事務所管内分");
    expect(l.sheet?.howto).toContain("印刷用_10GE52.pdf");
  });

  it("特定行政庁は青森市・弘前市・八戸市。県の図は都市計画区域のある25市町村、区域の無い12町村は区域外", () => {
    expect(aomori).toHaveLength(40);
    expect(aomori.filter((m) => !m.contact?.dept.startsWith("青森県")).map((m) => m.name)).toEqual(["青森市", "弘前市", "八戸市"]);
    expect(aomori.filter((m) => m.maps.some((x) => x.sheets)).length).toBe(25);
    expect(aomori.filter((m) => m.coverage === "outside").map((m) => m.name).sort()).toEqual(
      ["今別町", "佐井村", "中泊町", "新郷村", "深浦町", "西目屋村", "田子町", "大間町", "東通村", "風間浦村", "蓬田村", "横浜町"].sort(),
    );
    expect(aomori.some((m) => m.coverage === "unknown")).toBe(false);
    // 弘前市・八戸市の geogeo は lng（lon ではない）で位置を渡す。八戸市は https の証明書が合わないので http
    expect(buildLinks(findMunicipality("02202")!, 40.603149, 140.46315)[0].url).toBe("https://hirosakimap.geogeo.jp/maps?mode=theme&lid=2&mid=9&lat=40.603149&lng=140.463150&z=17");
    expect(buildLinks(findMunicipality("02203")!, 40.511864, 141.490005)[0].url).toBe("http://map.city.hachinohe.aomori.jp/maps?mode=theme&lid=1&mid=5&lat=40.511864&lng=141.490005&z=17");
    expect(resolveContact(findMunicipality("02201")!, "02201")).toMatchObject({ phone: "017-752-8274", noPhoneInquiry: true });
  });
});

describe("山形県の道路図", () => {
  const yamagata = MUNICIPALITIES.filter((m) => m.pref === "山形県" && m.coverage !== "unknown");
  const contactOf = (code: string) => resolveContact(findMunicipality(code)!, code);

  it("道路種別の地図は県・市町村とも公開されておらず、市町の道路網図・道路台帳は目安として添える（coverage は none か区域外）", () => {
    expect(yamagata.every((m) => m.coverage === "none" || m.coverage === "outside")).toBe(true);
    expect(yamagata.some((m) => m.maps.some((x) => x.kind !== "public_road"))).toBe(false);
    // 山形市の地図情報（wagmap）・酒田市のさかたまっぷ（geogeo は lon で位置を渡す）
    expect(buildLinks(findMunicipality("06201")!, 38.255245, 140.340225)[0].url).toBe(
      "https://www2.wagmap.jp/yamagata/Map?mid=5&mpx=140.340225&mpy=38.255245&mps=1000&gprj=2",
    );
    expect(buildLinks(findMunicipality("06204")!, 38.915062, 139.836578)[0].url).toBe(
      "https://sakata.geogeo.jp/maps?mode=theme&lid=3&mid=17&lat=38.915062&lng=139.836578&z=17",
    );
  });

  it("特定行政庁の山形市と小規模な建築物を扱う4市は市の課が窓口。天童市と河北町は道路種別を電話では答えない", () => {
    expect(contactOf("06201")).toMatchObject({ dept: "まちづくり政策部 建築指導課 審査係", phone: "023-641-1212" });
    for (const code of ["06202", "06203", "06204", "06210"]) expect(contactOf(code)?.dept.startsWith("山形県")).toBe(false);
    expect(contactOf("06210")).toMatchObject({ noPhoneInquiry: true });
    expect(contactOf("06321")).toMatchObject({ phone: "0237-73-2114", fax: "0237-72-7333", noPhoneInquiry: true });
  });

  it("村山・置賜は市町の受付担当課が窓口（審査する総合支庁を注記）。最上・庄内と西川町は総合支庁の建築課が窓口", () => {
    expect(contactOf("06206")).toMatchObject({ dept: "建設管理課 建築住宅係", phone: "0237-85-1627" });
    expect(contactOf("06206")?.note).toContain("村山総合支庁の案内");
    expect(contactOf("06213")?.note).toContain("置賜総合支庁が案内");
    expect(contactOf("06322")?.dept).toBe("山形県 村山総合支庁 建設部 建築課（審査指導担当）");
    for (const code of ["06205", "06361", "06362", "06364"]) expect(contactOf(code)?.phone).toBe("0233-29-1418");
    expect(findMunicipality("06361")!.note).toContain("0233-29-5628");
    // 庄内：庄内町は町のページの案内どおり町の建設課、三川町・遊佐町は庄内総合支庁
    expect(contactOf("06428")).toMatchObject({ dept: "建設課 都市計画係", phone: "0234-42-0860" });
    for (const code of ["06426", "06461"]) expect(contactOf(code)?.phone).toBe("0235-66-5642");
    // 置賜の5町は町の担当課
    expect(contactOf("06381")?.dept).toBe("建設課 都市住宅係");
    expect(contactOf("06402")?.email).toBe("kensetu@so.town.shirataka.yamagata.jp");
  });

  it("都市計画区域の無い町村は区域外", () => {
    expect(yamagata).toHaveLength(35);
    expect(yamagata.filter((m) => m.coverage === "outside").map((m) => m.name).sort()).toEqual(["舟形町", "大蔵村", "鮭川村", "戸沢村", "飯豊町"].sort());
  });
});

describe("福島県の道路図", () => {
  const fukushima = MUNICIPALITIES.filter((m) => m.pref === "福島県");
  const contactOf = (code: string) => resolveContact(findMunicipality(code)!, code);

  it("県の指定道路図（5号と2項・図郭の PDF）を、物件の位置の図（国土基本図 1/2500・第IX系）で開く", () => {
    // 県の合同庁舎（国土地理院の住所検索の点）→ 図の名前（白河の FE881 と南相馬の DG951 は地理院地図と画像で照合）
    const shirakawa = buildLinks(findMunicipality("07205")!, 37.131145, 140.199081)[0];
    expect(shirakawa).toMatchObject({ kind: "designated_only", verified: true, sheet: { label: "FE881", url: "https://www.pref.fukushima.lg.jp/uploaded/attachment/730267.pdf" } });
    expect(shirakawa.legend).toEqual([
      { label: "5号道路（位置指定道路）", color: "#fdb000" },
      { label: "2項道路", color: "#61dcff" },
    ]);
    expect(buildLinks(findMunicipality("07212")!, 37.639957, 140.973007)[0].sheet?.label).toBe("DG951");
    // 図の無い場所（大熊町のいまの役場のあたり）は市町村のページと「見つからない」の案内
    const okuma = buildLinks(findMunicipality("07545")!, 37.382942, 140.952087)[0];
    expect(okuma.sheet).toBeUndefined();
    expect(okuma.url).toBe("https://www.pref.fukushima.lg.jp/sec/41065b/shiteidourozu-ookuma.html");
    expect(fukushima.filter((m) => m.maps.some((x) => x.sheets)).length).toBe(38);
    // 名前には市町村のページの更新日
    expect(findMunicipality("07205")!.maps[0].label).toMatch(/^指定道路図（福島県・位置指定道路と2項道路、20\d\d年\d+月\d+日更新）$/);
  });

  it("特定行政庁の3市と限定特定行政庁の2市は市の課。福島市・いわき市は道路種別を電話では答えない", () => {
    expect(contactOf("07201")).toMatchObject({ dept: "都市政策部 開発建築指導課 指導係（本庁舎6階）", phone: "024-525-3764", noPhoneInquiry: true });
    expect(contactOf("07204")).toMatchObject({ phone: "0246-22-7516", noPhoneInquiry: true });
    expect(contactOf("07203")).toMatchObject({ phone: "024-924-2371", email: "kentikuhoumu@city.koriyama.lg.jp" });
    expect(contactOf("07207")).toMatchObject({ dept: "建設部 まち共創課 都市政策係", phone: "0248-88-9154" });
    // 会津若松市の位置指定道路（ArcGIS Experience）は物件の位置で開く
    expect(buildLinks(findMunicipality("07202")!, 37.495094, 139.929825)[0].url).toBe(
      "https://experience.arcgis.com/experience/57a82df733f947b3bc28226a7c69de3d/#widget_6=center:139.929825%2C37.495094%2C4326,scale:2500",
    );
  });

  it("県北建設事務所の管内は建設事務所が窓口。ほかの6事務所の管内は、道路の相談を案内されている市町村の窓口", () => {
    for (const code of ["07210", "07213", "07214", "07301", "07303", "07308", "07322"])
      expect(contactOf(code)).toMatchObject({ dept: "福島県 県北建設事務所 建築住宅課（指導審査担当）", phone: "024-521-2575", noPhoneInquiry: true });
    expect(fukushima.filter((m) => m.contact?.dept.startsWith("福島県")).length).toBe(7);
    expect(contactOf("07211")).toMatchObject({ dept: "建設部 都市計画課 建築住宅係", phone: "0247-82-1114" });
    expect(contactOf("07211")?.note).toContain("県中建設事務所が案内");
    expect(contactOf("07211")?.note).toContain("024-935-1462");
    expect(contactOf("07205")?.note).toContain("県南建設事務所が案内");
    expect(contactOf("07421")?.note).toContain("会津若松建設事務所が案内");
    expect(contactOf("07208")?.note).toContain("喜多方建設事務所が案内");
    expect(contactOf("07368")?.note).toContain("南会津建設事務所が案内");
    expect(contactOf("07209")?.note).toContain("相双建設事務所が案内");
    // 大熊町：事務所の表の番号はいまは下水道係なので、町のページの都市計画係
    expect(contactOf("07545")).toMatchObject({ dept: "復興事業課 都市計画係", phone: "0240-23-7068" });
    // 町村の地図：矢吹タウンマップ（道路網図）と猪苗代・双葉の町道（ArcGIS）は物件の位置で開く
    expect(buildLinks(findMunicipality("07466")!, 37.201241, 140.338623)[1].url).toBe(
      "https://www.mtc-service.jp/MapPocketBookPublicYabuki/maps.html?latitude=37.201241&longitude=140.338623&zoom=2500&groupid=4",
    );
    expect(buildLinks(findMunicipality("07408")!, 37.557865, 140.105148)[1]).toMatchObject({ kind: "public_road", pinpoint: true, verified: true });
    expect(buildLinks(findMunicipality("07546")!, 37.45293, 141.003799)[1]).toMatchObject({ kind: "public_road", pinpoint: true, verified: true });
  });

  it("都市計画区域の無い15町村は区域外。西会津町は県の図が公開準備中", () => {
    expect(fukushima).toHaveLength(59);
    expect(fukushima.some((m) => m.coverage === "unknown")).toBe(false);
    expect(fukushima.filter((m) => m.coverage === "outside").map((m) => m.name).sort()).toEqual(
      ["天栄村", "下郷町", "檜枝岐村", "只見町", "北塩原村", "柳津町", "三島町", "金山町", "昭和村", "矢祭町", "鮫川村", "古殿町", "川内村", "葛尾村", "飯舘村"].sort(),
    );
    const nishiaizu = findMunicipality("07405")!;
    expect(nishiaizu).toMatchObject({ coverage: "none", maps: [] });
    expect(nishiaizu.note).toContain("公開準備中");
  });
});

describe("岩手県の道路図", () => {
  const iwate = MUNICIPALITIES.filter((m) => m.pref === "岩手県");
  const contactOf = (code: string) => resolveContact(findMunicipality(code)!, code);

  it("道路種別を市が判定する7市（盛岡市と限定特定行政庁の6市）は市の課。一関市・宮古市は電話では答えない", () => {
    expect(iwate).toHaveLength(33);
    expect(iwate.some((m) => m.coverage === "unknown")).toBe(false);
    expect(iwate.filter((m) => !m.contact?.dept.startsWith("岩手県")).map((m) => m.name)).toEqual(["盛岡市", "宮古市", "花巻市", "北上市", "一関市", "釜石市", "奥州市"]);
    expect(contactOf("03201")).toMatchObject({ dept: "都市整備部 建築指導課 指導係（都南分庁舎2階）", phone: "019-639-9054", email: "kentikusido@city.morioka.iwate.jp" });
    expect(contactOf("03209")).toMatchObject({ phone: "0191-21-8543", fax: "0191-21-8800", noPhoneInquiry: true });
    expect(contactOf("03202")).toMatchObject({ phone: "0193-62-2111（代表）", noPhoneInquiry: true });
    expect(contactOf("03202")?.note).toContain("5号道路（位置指定道路）と2項道路");
    // 釜石市は2026年9月24日に新庁舎へ移り、番号が 52-01xx に変わった（県の窓口一覧の 22-2111 は使えない）
    expect(contactOf("03211")).toMatchObject({ dept: "建設部 都市計画課 建築住宅係", phone: "0193-52-0105" });
    expect(contactOf("03211")?.note).toContain("0193-22-2111 は使えない");
  });

  it("一関市は いちのせきeマップ（geogeo）の指定道路情報を lat/lng/z で開き、全種別の凡例を出す", () => {
    const links = buildLinks(findMunicipality("03209")!, 38.9172, 141.24);
    expect(links[0]).toMatchObject({ kind: "road_type", pinpoint: true, verified: true });
    expect(links[0].url).toBe("https://ichinoseki.geogeo.jp/maps?mode=theme&lid=9&mid=16&lat=38.917200&lng=141.240000&z=17");
    expect(links[0].legend?.map((e) => e.label)).toEqual(["1号道路", "2号道路", "2号道路（エリア）", "2項道路", "3号道路", "4号道路", "5号道路", "特定通路", "非道路"]);
    expect(links[1]).toMatchObject({ kind: "public_road", url: expect.stringContaining("&mid=15&") });
    expect(links[1].legend).toBeUndefined();
  });

  it("県が判定する26市町村は県の7つの建築指導課（県の窓口一覧どおり）。電話では原則答えない", () => {
    const count: Record<string, number> = {};
    for (const m of iwate) if (m.contact?.dept.startsWith("岩手県")) count[m.contact.dept] = (count[m.contact.dept] ?? 0) + 1;
    expect(count).toEqual({
      "岩手県 盛岡広域振興局 土木部 建築指導課": 7,
      "岩手県 県南広域振興局 土木部 建築指導課": 2,
      "岩手県 県南広域振興局 花巻土木センター 建築指導課": 2,
      "岩手県 沿岸広域振興局 土木部 建築指導課": 4,
      "岩手県 沿岸広域振興局 大船渡土木センター 建築指導課": 3,
      "岩手県 県北広域振興局 土木部 建築指導課": 4,
      "岩手県 県北広域振興局 二戸土木センター 建築指導課": 4,
    });
    // 再編（2026年4月1日）後の窓口：平泉町は一関土木センターではなく県南広域振興局 土木部、西和賀町は花巻土木センター
    expect(contactOf("03402")).toMatchObject({ phone: "0197-22-2882", fax: "0197-22-2863", email: "BD0006@pref.iwate.jp", noPhoneInquiry: true });
    expect(contactOf("03366")?.dept).toBe("岩手県 県南広域振興局 花巻土木センター 建築指導課");
    expect(contactOf("03482")?.phone).toBe("0193-25-2708（代表）/ 0193-27-5573（建築指導課）");
    expect(contactOf("03322")?.note).toContain("回答まで2〜3週間");
    expect(contactOf("03322")?.note).toContain("019-611-2632");
  });

  it("県の指定道路図（いわてデジタルマップ）は都市計画区域のある18市町村。区域の無い8町村は区域外", () => {
    const withMap = iwate.filter((m) => m.maps.some((x) => x.label.startsWith("指定道路図（いわてデジタルマップ")));
    expect(withMap.map((m) => m.name).sort()).toEqual(
      ["八幡平市", "滝沢市", "岩手町", "雫石町", "矢巾町", "紫波町", "金ケ崎町", "平泉町", "遠野市", "大船渡市", "陸前高田市", "大槌町", "山田町", "岩泉町", "久慈市", "野田村", "二戸市", "一戸町"].sort(),
    );
    for (const m of withMap) expect(m.coverage).toBe("full");
    expect(buildLinks(findMunicipality("03322")!, 39.606106, 141.143341)[0]).toMatchObject({
      kind: "road_type",
      pinpoint: true,
      verified: false,
      url: "https://www.sonicweb-asp.jp/iwate/map?theme=th_158&pos=141.143341%2C39.606106&scale=1000",
    });
    expect(iwate.filter((m) => m.coverage === "outside").map((m) => m.name).sort()).toEqual(["葛巻町", "西和賀町", "住田町", "田野畑村", "普代村", "軽米町", "九戸村", "洋野町"].sort());
    for (const m of iwate.filter((x) => x.coverage === "outside")) expect(m.maps).toEqual([]);
  });

  it("市の地図：盛岡・北上・釜石の市道の地図（wagmap）は物件の位置で開く。奥州・紫波・一戸・陸前高田は入口のページ", () => {
    const morioka = buildLinks(findMunicipality("03201")!, 39.701853, 141.136486);
    expect(morioka[0]).toMatchObject({ kind: "designated_only", pinpoint: false, url: "https://www.city.morioka.iwate.jp/service/1037208/1009284.html" });
    expect(morioka[1].url).toBe("https://www2.wagmap.jp/morioka/Map?mid=4&mpx=141.136486&mpy=39.701853&mps=2500&gprj=2");
    expect(morioka[2].url).toBe("https://www2.wagmap.jp/morioka/Map?mid=7&mpx=141.136486&mpy=39.701853&mps=1000&gprj=2");
    expect(buildLinks(findMunicipality("03206")!, 39.2867, 141.1131)[0].url).toContain("/kitakami/Map?mid=4&");
    expect(buildLinks(findMunicipality("03211")!, 39.277245, 141.885345)[0].url).toBe("https://www2.wagmap.jp/kamaishi/Map?mid=3&mpx=141.885345&mpy=39.277245&mps=2500&gprj=2");
    expect(findMunicipality("03215")!.maps[0]).toMatchObject({ kind: "public_road", build: null, url: "https://www.city.oshu.iwate.jp/soshiki/10/1069/3/1/18386.html" });
    expect(findMunicipality("03321")!.maps[1].url).toBe("https://www.town.shiwa.iwate.jp/soshiki/3/1_3/1783909032298531/");
    expect(findMunicipality("03524")!.maps[1].url).toBe("https://www.town.ichinohe.iwate.jp/soshikikarasagasu/chiikiseibika/kanrigakari/5265.html");
    expect(findMunicipality("03210")!.maps[1].kind).toBe("public_road");
  });
});

describe("秋田県の道路図", () => {
  const akita = MUNICIPALITIES.filter((m) => m.pref === "秋田県");
  const contactOf = (code: string) => resolveContact(findMunicipality(code)!, code);

  it("市が扱うのは特定行政庁の秋田市・横手市と、小規模な建築物だけの大館市・大仙市。大館市は電話では答えない", () => {
    expect(akita).toHaveLength(25);
    expect(akita.some((m) => m.coverage === "unknown")).toBe(false);
    expect(akita.filter((m) => !m.contact?.dept.startsWith("秋田県")).map((m) => m.name)).toEqual(["秋田市", "横手市", "大館市", "大仙市"]);
    expect(contactOf("05201")).toMatchObject({ dept: "都市整備部 建築指導課（本庁舎4階）", phone: "018-888-5769" });
    expect(contactOf("05201")?.note).toContain("事前協議書");
    expect(contactOf("05203")).toMatchObject({ phone: "0182-35-2224", fax: "0182-32-4029", email: "kenchiku@city.yokote.lg.jp" });
    expect(contactOf("05204")).toMatchObject({ phone: "0186-43-7083", fax: "0186-55-1018", email: "kentiku@city.odate.lg.jp", noPhoneInquiry: true });
    expect(contactOf("05212")).toMatchObject({ phone: "0187-88-8822", fax: "0187-62-4600", email: "kenju@city.daisen.lg.jp" });
  });

  it("県が扱う21市町村は7つの地域振興局 建設部 建築課（県の窓口一覧どおり）。兼務局は水・金が遠隔の日で、本務局を添える", () => {
    const count: Record<string, number> = {};
    for (const m of akita) if (m.contact?.dept.startsWith("秋田県")) count[m.contact.dept] = (count[m.contact.dept] ?? 0) + 1;
    expect(count).toEqual({
      "秋田県 北秋田地域振興局 建設部 建築課 建築指導チーム": 2,
      "秋田県 鹿角地域振興局 建設部 建築課": 2,
      "秋田県 山本地域振興局 建設部 建築課": 4,
      "秋田県 秋田地域振興局 建設部 建築課 建築指導チーム": 6,
      "秋田県 由利地域振興局 建設部 建築課 建築指導チーム": 2,
      "秋田県 仙北地域振興局 建設部 建築課 建築指導チーム": 2,
      "秋田県 雄勝地域振興局 建設部 建築課": 3,
    });
    // 兼務局（鹿角・山本・由利・雄勝）は水・金が遠隔の日。本務局（北秋田・秋田・仙北）は電話等の相談の時間
    expect(contactOf("05209")).toMatchObject({ phone: "0186-23-2311", hours: expect.stringContaining("水・金は遠隔") });
    expect(contactOf("05209")?.note).toContain("本務は北秋田地域振興局 建設部 建築課（0186-63-2531）");
    expect(contactOf("05210")?.note).toContain("本務は秋田地域振興局 建設部 建築課（018-860-3491）");
    expect(contactOf("05207")?.note).toContain("本務は仙北地域振興局 建設部 建築課（0187-63-3124）");
    expect(contactOf("05213")).toMatchObject({ phone: "0186-63-2531", fax: "0186-62-9540", email: "ktkenchiku@mail2.pref.akita.lg.jp", hours: "8:30〜17:15（電話等の相談）" });
    expect(contactOf("05211")?.note).toContain("建築基準法を所管していない");
    expect(contactOf("05202")?.note).toContain("0185-89-2940");
  });

  it("秋田市の道路情報閲覧システムは入口だけ（1号・2号・5号・2項。3号・4号はシステムの情報に無いので partial）、横手市は位置指定道路などの図", () => {
    const akitaCity = findMunicipality("05201")!;
    expect(akitaCity.coverage).toBe("partial");
    expect(buildLinks(akitaCity, 39.718627, 140.102384)[0]).toMatchObject({ kind: "road_type", pinpoint: false, verified: true, url: "https://ds.icba-info.jp/siteidouro/akita/city/" });
    expect(akitaCity.maps[0].tip).toContain("営利目的では使えない");
    const yokote = findMunicipality("05203")!;
    expect(yokote.coverage).toBe("partial");
    expect(yokote.maps[0]).toMatchObject({ kind: "designated_only", build: null, url: "https://app.city.yokote.lg.jp/shiteidouro/" });
  });

  it("大仙市は指定道路図（図郭ごとの PDF・96枚）から物件の位置の図を出し、全種別の凡例を出す", () => {
    const daisen = findMunicipality("05212")!;
    // 凡例に4号は無いので「一部」（秋田市と同じ扱い。確かめ直し 7 の MEDIUM-2）
    expect(daisen.coverage).toBe("partial");
    // 大仙市役所（国土地理院の住所検索の座標）→ 10MD021（図を地理院地図と重ねて確かめた）
    const [link] = buildLinks(daisen, 39.452633, 140.476227);
    expect(link).toMatchObject({ kind: "road_type", verified: true, sheet: { label: "10MD021", url: "https://www.city.daisen.lg.jp/uploads/public/archive_0000000485_01/62_10MD021.pdf" } });
    expect(link.legend?.map((e) => e.label)).toEqual(["1号道路", "2号道路", "3号道路", "5号道路（市道に認定済みは緑の点線つき）", "2項道路"]);
    expect(daisen.maps[0].sheets?.cells).toHaveLength(96);
    expect(buildLinks(daisen, 39.492616, 140.426423)[0].sheet?.label).toBe("10LD813"); // 神宮寺のあたり（図の中心）
  });

  it("都市計画区域は13市4町。区域の無い8町村は区域外で地図なし、残りの県の市町村は道路種別の地図なし（市道の図だけ）", () => {
    expect(akita.filter((m) => m.coverage === "outside").map((m) => m.name).sort()).toEqual(["上小阿仁村", "藤里町", "三種町", "八峰町", "井川町", "大潟村", "羽後町", "東成瀬村"].sort());
    for (const m of akita.filter((x) => x.coverage === "outside")) expect(m.maps).toEqual([]);
    expect(akita.filter((m) => m.coverage === "full").map((m) => m.name)).toEqual([]);
    expect(akita.filter((m) => m.coverage === "partial").map((m) => m.name).sort()).toEqual(["秋田市", "横手市", "大仙市"].sort());
    const roadOnly = akita.filter((m) => m.coverage === "none" && m.maps.length > 0);
    expect(roadOnly.map((m) => m.name).sort()).toEqual(["北秋田市", "にかほ市", "湯沢市"].sort());
    for (const m of roadOnly) expect(m.maps.every((x) => x.kind === "public_road" && x.build === null)).toBe(true);
  });
});

describe("宮城県の道路図", () => {
  const miyagi = MUNICIPALITIES.filter((m) => m.pref === "宮城県");

  it("仙台市は指定道路図（wagmap・全種別）を指定道路図の表示で開き、窓口は道路のある区の街並み形成課（詳細は電話で答えない）", () => {
    const sendai = findMunicipality("04101")!;
    expect(sendai.coverage).toBe("full");
    const links = buildLinks(sendai, 38.268215, 140.869356);
    expect(links[0]).toMatchObject({ kind: "road_type", pinpoint: true, verified: true });
    expect(links[0].url).toBe("https://www2.wagmap.jp/sendai_tokei/Map?mid=601&mpx=140.869356&mpy=38.268215&mps=2500&gprj=2&mtl=628");
    expect(links[1].url).toBe("https://www2.wagmap.jp/sendaicity/Map?mid=161&mpx=140.869356&mpy=38.268215&mps=2500&gprj=2");
    expect(resolveContact(sendai, "04101")).toMatchObject({ dept: "青葉区役所 建設部 街並み形成課", phone: "022-225-7211", noPhoneInquiry: true });
    expect(resolveContact(sendai, "04105")).toMatchObject({ dept: "泉区役所 建設部 街並み形成課", phone: "022-372-3111", note: expect.stringContaining("オンライン") });
  });

  it("特定行政庁は仙台・石巻・塩竈・大崎の4市。残り31市町村は県の5つの土木事務所の建築班（県の相談窓口一覧どおり）", () => {
    expect(miyagi).toHaveLength(35);
    expect(miyagi.filter((m) => !m.contact?.dept.startsWith("宮城県")).map((m) => m.name)).toEqual(["仙台市", "石巻市", "塩竈市", "大崎市"]);
    const count: Record<string, number> = {};
    for (const m of miyagi) if (m.contact?.dept.startsWith("宮城県")) count[m.contact.dept] = (count[m.contact.dept] ?? 0) + 1;
    expect(count).toEqual({
      "宮城県 仙台土木事務所 建築部 建築第一班": 12,
      "宮城県 大河原土木事務所 建築班": 9,
      "宮城県 北部土木事務所 建築班": 5,
      "宮城県 東部土木事務所 建築班": 3,
      "宮城県 気仙沼土木事務所 建築班": 2,
    });
    const office = (code: string) => resolveContact(findMunicipality(code)!, code)!;
    expect(office("04207")).toMatchObject({ phone: "022-297-4347", fax: "022-297-4119", noPhoneInquiry: true }); // 名取市（仙台土木）
    expect(office("04206")).toMatchObject({ phone: "0224-53-3918", noPhoneInquiry: true }); // 白石市（大河原土木）
    expect(office("04213").noPhoneInquiry).toBeUndefined(); // 栗原市（北部土木は電話の扱いを書いていない）
    expect(office("04581")).toMatchObject({ phone: "0225-94-8691", noPhoneInquiry: true }); // 女川町（東部土木）
    expect(office("04606").phone).toBe("0226-24-2538"); // 南三陸町（気仙沼土木）
  });

  it("七ヶ宿町・色麻町は全域が都市計画区域外。市町の道路網図は「市町村道か」の目安なので、仙台市のほかは道路種別の地図なし（none）", () => {
    expect(miyagi.filter((m) => m.coverage === "outside").map((m) => m.name)).toEqual(["七ケ宿町", "色麻町"]);
    expect(miyagi.filter((m) => m.coverage === "full").map((m) => m.name)).toEqual(["仙台市"]);
    for (const m of miyagi) {
      expect(m.coverage, m.name).not.toBe("unknown");
      if (m.coverage !== "full") expect(m.maps.every((x) => x.kind === "public_road"), m.name).toBe(true);
    }
    // 富谷市は今のコードだけ（町だったころの 04423 は使わない）
    expect(findMunicipality("04216")?.codes).toEqual(["04216"]);
  });
});

describe("buildLinks", () => {
  it("wagmap は世界測地系の座標に gprj=2 を付ける（自治体ごとの測地系の違いを吸収）", () => {
    const [link] = buildLinks(findMunicipality("11202")!, KUMAGAYA_CITY_HALL.lat, KUMAGAYA_CITY_HALL.lng);
    expect(link.url).toBe("https://www2.wagmap.jp/kumagaya/Map?mid=170&mpx=139.388580&mpy=36.147129&mps=1000&gprj=2");
    expect(link.pinpoint).toBe(true);
  });

  it("つくば市はつくミル「都市計画・規制」（道路種別のレイヤ）と認定道路マップを、地図ウィジェットの中心を指定して開く", () => {
    const m = findMunicipality("08220")!;
    expect(m.coverage).toBe("full");
    const [roadType, publicRoad] = buildLinks(m, 36.083321, 140.076492);
    expect(roadType.kind).toBe("road_type");
    expect(roadType.url).toBe(
      "https://experience.arcgis.com/experience/049cc90fad1d44eaac93e9731810bd12/#widget_124=center:140.076492%2C36.083321%2C4326,scale:2500",
    );
    expect(roadType.tip).toContain("建築基準法道路種別");
    expect(publicRoad.url).toBe(
      "https://experience.arcgis.com/experience/1644185d62274db8aae9dca9574337ac/#widget_124=center:140.076492%2C36.083321%2C4326,scale:2500",
    );
  });

  it("千代田区は区のアプリと同じ公開 Web マップを Map Viewer で開き、物件にピンを立てる", () => {
    const [link] = buildLinks(findMunicipality("13101")!, 35.694003, 139.753594);
    expect(link.url).toBe(
      "https://tokei-gis2.chiyodatoshikei.jp/toshikei/apps/mapviewer/index.html?webmap=50d1206ec8bb4d43bf915ce299485351&center=139.753594,35.694003&scale=2500&marker=139.753594,35.694003",
    );
    expect(link.pinpoint).toBe(true);
  });

  it("渋川市は位置指定道路と市道の路線網を、しぶかわ情報マップで物件の位置に開く", () => {
    const links = buildLinks(findMunicipality("10208")!, 36.489445, 139.000565);
    expect(links.map((l) => l.url.match(/mid=(\d+)/)?.[1])).toEqual(["175", "155", "421"]);
    expect(links.every((l) => l.pinpoint)).toBe(true);
  });

  it("宇都宮市の地図（machi-info 旧版）は日本測地系に換算した座標で開く", () => {
    const [road, rosen] = buildLinks(findMunicipality("09201")!, 36.555946, 139.882828);
    // 宇都宮市役所（旭1-1-5）。世界測地系のまま渡すと北西に約450mずれた西1丁目が開く
    expect(road.url).toBe(
      "https://www.machi-info.jp/machikado/utsunomiya_city/city_road/gis-road.html?mode=36&lon=139.886087&lat=36.552811&scale=2500",
    );
    expect(rosen.url).toContain("rosen.html?mode=54&lon=139.886087&lat=36.552811");
  });

  it("高崎市はまっぷdeたかさきの指定道路情報マップ（1項4号・5号）を物件の位置で開く", () => {
    const m = findMunicipality("10202")!;
    expect(m.coverage).toBe("partial");
    const [link] = buildLinks(m, 36.321316, 139.003265);
    expect(link.url).toBe("https://www.sonicweb-asp.jp/takasaki2/map?theme=th_57&pos=139.003265%2C36.321316&scale=1000");
  });

  it("Sonicweb は世界測地系のまま URL を作る", () => {
    const [link] = buildLinks(findMunicipality("11103")!, 35.904289, 139.624069);
    expect(link.url).toBe("https://www.sonicweb-asp.jp/saitama/map?theme=th_45&pos=139.624069%2C35.904289&scale=1000");
  });

  it("横浜市は iマッピーの建築基準法道路種別レイヤ（mcl）を付けて開く", () => {
    const [link] = buildLinks(findMunicipality("14104")!, 35.450195, 139.634903);
    expect(link.url).toBe(
      "https://wwwm.city.yokohama.lg.jp/yokohama/Map?mid=2&mpx=139.634903&mpy=35.450195&mps=1000&gprj=2&mcl=100%2C70%2C70%2C70",
    );
  });

  it("大和市は machi-info の同意ページに座標を渡す", () => {
    const [link] = buildLinks(findMunicipality("14213")!, 35.487579, 139.458206);
    expect(link.url).toBe("https://www.machi-info.jp/machikado/yamato_city/consentpage/gis-road.html?lon=139.458206&lat=35.487579&scale=1000");
  });

  it("ArcGIS Experience Builder は「/#」の後に center の区切りを %2C で渡す（埼玉県の町の地図）", () => {
    const [link] = buildLinks(findMunicipality("11408")!, 36.118332, 139.193054); // 寄居町
    expect(link.url).toBe(
      "https://experience.arcgis.com/experience/a810ee78463c4ba9b5cbcbd3fe680416/#widget_34=center:139.193054%2C36.118332%2C4326,scale:2500",
    );
  });

  it("川崎市は区ごとに建築審査課の担当が変わる", () => {
    const m = findMunicipality("14135")!;
    expect(resolveContact(m, "14131")?.phone).toBe("044-200-3016");
    expect(resolveContact(m, "14137")?.phone).toBe("044-200-3045");
  });

  it("Sonicweb は表示レイヤを付けられる（狭山市は道路種別レイヤを最初から表示）", () => {
    const [link] = buildLinks(findMunicipality("11215")!, 35.852903, 139.412314);
    expect(link.url).toBe("https://www.sonicweb-asp.jp/sayama/map?theme=th_3&pos=139.412314%2C35.852903&scale=1000&layers=dm%2Cth_5");
  });

  it("座標で開けない地図は入口の URL を返す（千葉県の指定道路情報地図）", () => {
    const [link] = buildLinks(findMunicipality("12236")!, 35.897, 140.499); // 香取市
    expect(link.pinpoint).toBe(false);
    expect(link.url).toBe("https://ds.icba-info.jp/siteidouro/chiba/pref/");
    expect(link.tip).toContain("住所コピー");
  });
});

describe("Sonicweb の道路台帳・認定路線網図", () => {
  /** Sonicweb の地図の「slug テーマ」（ほかの地図は undefined） */
  const theme = (url: string) => url.match(/sonicweb-asp\.jp\/([\w-]+)\/map\?theme=(\w+)/)?.slice(1).join(" ");

  it("足立区は指定道路図・細街路路線図（拡幅すべき幅員）と、区道の道路台帳現況平面図を開く", () => {
    const links = buildLinks(findMunicipality("13121")!, 35.779002, 139.801733);
    expect(links.map((l) => [l.kind, theme(l.url)])).toEqual([
      ["road_type", "adachi2 th_2"],
      ["road_type", "adachi2 th_3"],
      ["public_road", "adachi2 th_4"],
    ]);
    expect(links[2].url).toBe("https://www.sonicweb-asp.jp/adachi2/map?theme=th_4&pos=139.801733%2C35.779002&scale=1000");
    expect(links.every((l) => l.pinpoint && l.verified)).toBe(true);
  });

  it("県・都の道路種別の地図を開く町・市は、その地図の後に町・市の道路の地図を足す", () => {
    const after = (code: string) => {
      const [first, ...rest] = buildLinks(findMunicipality(code)!, 35.8, 139.5);
      return { first, rest: rest.map((l) => `${l.label} ${theme(l.url)}`) };
    };
    const kamisato = after("11385");
    expect(kamisato.first.label).toBe("埼玉県指定道路図（試行）");
    expect(kamisato.first.read).toBeUndefined(); // 県の地図のデータは、県の利用規約（営利目的の利用・商用転用の禁止）のためアプリの中には表示しない
    expect(kamisato.rest).toEqual(["認定路線網図（町道） kamisato th_1"]);
    const tonosho = after("12349");
    expect(tonosho.first.url).toBe("https://ds.icba-info.jp/siteidouro/chiba/pref/");
    expect(tonosho.rest).toEqual(["認定路線網図（町道） tonosho th_34", "道路台帳図（町道） tonosho th_35"]);
    expect(after("14382").rest).toEqual(["町道網図（はこねMAP） hakone th_18"]); // 箱根町
    expect(after("13224").first.label).toBe("建築基準法 多摩地域道路種別情報（東京都）"); // 多摩市
    expect(after("13224").rest).toEqual(["認定路線網図（市道） tama th_19"]);
    expect(after("13221").rest).toEqual(["道路情報（市道の路線網図） kiyose th_60"]); // 清瀬市
    // 同じ都の地図の、ほかの市は変わらない
    expect(buildLinks(findMunicipality("13225")!, 35.638, 139.504)).toHaveLength(1); // 稲城市
  });

  it("道路台帳図と認定路線網図は、同じ地図の別のテーマを両方出す（柏市・小平市・松戸市・鹿沼市）", () => {
    const publicRoads = (code: string) => buildLinks(findMunicipality(code)!, 35.8, 139.9).filter((l) => l.kind === "public_road").map((l) => theme(l.url));
    expect(publicRoads("12217")).toEqual(["kashiwa th_15", "kashiwa th_16"]);
    expect(publicRoads("13211")).toEqual(["kodaira th_16", "kodaira th_17"]);
    expect(publicRoads("12207")).toEqual(["matsudo th_8", "matsudo th_60"]);
    expect(publicRoads("09205")).toEqual(["kanuma th_1", "kanuma th_2"]);
  });

  it("同じ地図（URL）を二重に載せない", () => {
    for (const m of MUNICIPALITIES) {
      const urls = buildLinks(m, 35.8, 139.6).map((l) => l.url);
      expect(new Set(urls).size, m.name).toBe(urls.length);
    }
  });

  it("公道（市道）の地図に、道路種別の凡例が付かない（同じテーマの道路種別の地図があると、凡例のキーが重なる）", () => {
    for (const m of MUNICIPALITIES) {
      for (const l of buildLinks(m, 35.8, 139.6)) if (l.kind === "public_road") expect(l.legend, `${m.name} ${l.label}`).toBeUndefined();
    }
  });

  it("狭山市は同じテーマの指定道路図と認定路線を開き、凡例は指定道路図だけに付く", () => {
    const [road, pub] = buildLinks(findMunicipality("11215")!, 35.852, 139.412);
    expect([road.kind, pub.kind]).toEqual(["road_type", "public_road"]);
    expect(pub.url).toBe("https://www.sonicweb-asp.jp/sayama/map?theme=th_3&pos=139.412000%2C35.852000&scale=1000&layers=dm%2Cth_4");
    expect(road.legend?.length).toBeGreaterThan(0);
    expect(pub.legend).toBeUndefined();
  });
});

describe("lookup", () => {
  afterEach(() => vi.unstubAllGlobals());

  const stubFetch = (geo: unknown, rev: unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () => (url.includes("AddressSearch") ? geo : rev),
      })),
    );

  it("住所が見つからなければ not_found", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        // 住所検索は動いている（県・市なら見つかる）
        json: async () => (decodeURIComponent(url).includes("東京都千代田区") ? [{ geometry: { coordinates: [139.75, 35.69] }, properties: { title: "東京都千代田区" } }] : []),
      })),
    );
    expect(await lookup("存在しない住所")).toEqual({ status: "not_found" });
  });

  describe("入力が足りない（番地だけ・都道府県だけ・市区町村だけ。COPY-14）", () => {
    const noParcels = { parcels: { tile: async () => null }, loadIndex: async () => null };
    const stub = (table: Record<string, string[]>, rev: unknown = { results: { muniCd: "13113", lv01Nm: "宇田川町" } }) => {
      const asked: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          const q = decodeURIComponent(url.split("AddressSearch?q=")[1] ?? "");
          if (url.includes("AddressSearch")) asked.push(q);
          return {
            ok: true,
            json: async () => (url.includes("AddressSearch") ? (table[q] ?? []).map((title) => ({ geometry: { coordinates: [139.7, 35.66] }, properties: { title } })) : rev),
          };
        }),
      );
      return asked;
    };

    it("番地・地番の数字だけなら、国土地理院に聞かずに「足りない」（前は「1-2-3」が京都市伏見区の町の中心になった）", async () => {
      for (const q of ["1-2-3", "２－３", "地番 391-3", "１９番１１号"]) {
        const asked = stub({ "1-2-3": ["京都府京都市伏見区竹田向代町川町"] });
        expect(await lookup(q, noParcels)).toEqual({ status: "not_found", reason: "numbers" });
        expect(asked).toEqual([]);
      }
    });

    it("市区町村だけなら、区役所のあたりを物件として出さず、その市区町村を地図で選ぶ画面に出す", async () => {
      stub({ 渋谷区: ["東京都渋谷区"] });
      expect(await lookup("渋谷区", noParcels)).toEqual({ status: "not_found", reason: "muni", area: { lat: 35.66, lng: 139.7, name: "渋谷区", zoom: 13 } });
      stub({ 東京都渋谷区: ["東京都渋谷区"] });
      expect(await lookup("東京都渋谷区", noParcels)).toMatchObject({ status: "not_found", reason: "muni" });
      stub({ 横浜市中区: ["神奈川県横浜市中区"] }, { results: { muniCd: "14104", lv01Nm: "日本大通" } });
      expect(await lookup("横浜市中区", noParcels)).toMatchObject({ status: "not_found", reason: "muni", area: { name: "横浜市中区" } });
    });

    it("町名から入れた住所は、市区町村を書かなくても今までどおり調べる", async () => {
      stub({ "神南1-19-11": ["東京都渋谷区神南一丁目１９番１１号"], "渋谷区神南1-19-11": ["東京都渋谷区神南一丁目１９番１１号"] }, { results: { muniCd: "13113", lv01Nm: "神南一丁目" } });
      expect(await lookup("神南1-19-11", noParcels)).toMatchObject({ status: "ok", matchedAddress: "東京都渋谷区神南一丁目１９番１１号" });
      expect(await lookup("渋谷区神南1-19-11", noParcels)).toMatchObject({ status: "ok" });
    });
  });

  it("「神南1の19の11」は「神南1-19-11」として住所検索に聞く（「1の」を町名、19-11 を地番と読まない。MF-13）", async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("AddressSearch")) asked.push(decodeURIComponent(url));
        return { ok: true, json: async () => [] };
      }),
    );
    await lookup("東京都渋谷区神南1の19の11").catch(() => null);
    expect(asked[0]).toContain("神南1-19-11");
    expect(asked.some((q) => /q=東京都渋谷区神南1の/.test(q))).toBe(false);
  });

  it("住所検索がどの住所にも0件を返すとき（障害など）は、見つからないとは言わない", async () => {
    stubFetch([], {});
    await expect(lookup("東京都渋谷区神南1-19-11")).rejects.toBeInstanceOf(GeocoderUnavailable);
  });

  it("市町村の一覧に無い所（北方領土の6村）なら unsupported", async () => {
    stubFetch(
      [{ geometry: { coordinates: [146.75, 43.87] }, properties: { title: "北海道色丹郡色丹村" } }],
      { results: { muniCd: "01695", lv01Nm: "" } },
    );
    const r = await lookup("北海道色丹郡色丹村");
    expect(r.status).toBe("unsupported");
  });

  it("全国対応で足した地方の市町村も対応（広島市は区ごとの区役所 建築課。福岡市は、市の地図で一部の種別を公開）", async () => {
    stubFetch(
      [{ geometry: { coordinates: [132.4553, 34.3853] }, properties: { title: "広島県広島市中区国泰寺町一丁目" } }],
      { results: { muniCd: "34101", lv01Nm: "国泰寺町一丁目" } },
    );
    const r = await lookup("広島県広島市中区国泰寺町1-6-34");
    expect(r.status).toBe("ok");
    if (r.status === "ok") {
      expect(r.municipality.name).toBe("広島市");
      expect(r.municipality.coverage).toBe("none");
      // 窓口は、物件のある区の区役所 建築課
      expect(r.contact?.dept).toBe("中区役所 建築課（中区国泰寺町一丁目4-21）");
      expect(r.contact?.phone).toBe("082-504-2579");
    }
    stubFetch(
      [{ geometry: { coordinates: [130.4017, 33.5902] }, properties: { title: "福岡県福岡市中央区天神一丁目" } }],
      { results: { muniCd: "40133", lv01Nm: "天神一丁目" } },
    );
    const f = await lookup("福岡県福岡市中央区天神1-8-1");
    expect(f.status).toBe("ok");
    if (f.status === "ok") {
      expect(f.municipality.name).toBe("福岡市");
      expect(f.municipality.coverage).toBe("partial");
      // 市はトップページ以外へのリンクに問い合わせを求めるので、市のトップページを開いて道順を書く
      expect(f.links[0]).toMatchObject({ kind: "road_type", url: "https://www.city.fukuoka.lg.jp/", pinpoint: false });
      expect(f.contact).toMatchObject({ phone: "092-711-4584", noPhoneInquiry: true });
    }
  });

  it("中部の市町村も対応（福井市は道路種別の地図が無く、位置指定道路の一覧表と市道の地図）", async () => {
    stubFetch(
      [{ geometry: { coordinates: [136.2196, 36.0641] }, properties: { title: "福井県福井市大手三丁目" } }],
      { results: { muniCd: "18201", lv01Nm: "大手三丁目" } },
    );
    const r = await lookup("福井県福井市大手3-10-1");
    expect(r.status).toBe("ok");
    if (r.status === "ok") {
      expect(r.municipality.name).toBe("福井市");
      expect(r.municipality.coverage).toBe("partial");
      expect(r.links[0]).toMatchObject({ kind: "designated_only", pinpoint: false });
    }
  });

  it("対応済みの市なら地図リンクと問い合わせ先を返す", async () => {
    stubFetch(
      [{ geometry: { coordinates: [KUMAGAYA_CITY_HALL.lng, KUMAGAYA_CITY_HALL.lat] }, properties: { title: "埼玉県熊谷市宮町二丁目４７番地" } }],
      { results: { muniCd: "11202", lv01Nm: "宮町二丁目" } },
    );
    const r = await lookup("埼玉県熊谷市宮町二丁目47");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.municipality.name).toBe("熊谷市");
    expect(r.town).toBe("宮町二丁目");
    expect(r.links[0].url).toContain("mpx=139.388580");
  });

  it("都道府県なしで全国に同名の場所があれば、候補から選ばせる", async () => {
    stubFetch(
      [
        { geometry: { coordinates: [141.1, 43.0] }, properties: { title: "北海道七飯町本町一丁目１番" } },
        { geometry: { coordinates: [139.63, 35.45] }, properties: { title: "神奈川県横浜市中区本町一丁目１番" } },
      ],
      {},
    );
    const r = await lookup("本町1-1");
    expect(r.status).toBe("choose");
    if (r.status !== "choose") return;
    // 全国に対応したので、どの候補も対応エリア（国土地理院の返した順のまま並べる）
    expect(r.candidates.map((c) => c.matchedAddress)).toEqual(["北海道七飯町本町一丁目１番", "神奈川県横浜市中区本町一丁目１番"]);
  });

  // 総点検で見つけた弱点：区・市を書かない住所が区役所・県庁のあたりになり、そこのデータ（用途地域・ハザードなど）を出していた
  describe("市区町村を書かずに町名から入れた住所", () => {
    /** 国土地理院の住所検索の代わり（聞かれた住所ごとに、実際に返った結果）。逆ジオコーダは rev を返す */
    const stubGsi = (table: Record<string, string[]>, rev: unknown) => {
      const asked: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          const q = decodeURIComponent(url.split("AddressSearch?q=")[1] ?? "");
          if (url.includes("AddressSearch")) asked.push(q);
          return {
            ok: true,
            json: async () => (url.includes("AddressSearch") ? (table[q] ?? []).map((title, i) => ({ geometry: { coordinates: [139.7 + i / 100, 35.66] }, properties: { title } })) : rev),
          };
        }),
      );
      return asked;
    };

    it("「東京都渋谷2-6-12」は、渋谷区の中心ではなく渋谷区渋谷二丁目6番12号を出し、区を足したことを知らせる", async () => {
      stubGsi(
        {
          "東京都渋谷2-6-12": ["東京都渋谷区"],
          "東京都渋谷区渋谷2-6-12": ["東京都渋谷区渋谷二丁目６番１２号"],
          "渋谷2-6-12": ["東京都渋谷区渋谷二丁目６番１２号", "大阪府池田市渋谷二丁目６番１２号"],
        },
        { results: { muniCd: "13113", lv01Nm: "渋谷二丁目" } },
      );
      const r = await lookup("東京都渋谷2-6-12");
      expect(r.status).toBe("ok");
      if (r.status !== "ok") return;
      expect(r.matchedAddress).toBe("東京都渋谷区渋谷二丁目６番１２号");
      expect(r.approximate).toBe(false);
      expect(r.fix).toMatchObject({ input: "東京都渋谷2-6-12", query: "東京都渋谷区渋谷2-6-12", from: "渋谷", to: "渋谷区渋谷" });
      expect(r.miss).toBeUndefined();
      expect(r.municipality.name).toBe("渋谷区");
    });

    it("同じ町名が2つの区にある「東京都新宿3-1-1」は、選んでもらう（omitted の印）", async () => {
      stubGsi(
        {
          "東京都新宿3-1-1": ["東京都新宿区"],
          "東京都新宿区新宿3-1-1": ["東京都新宿区新宿三丁目１番１号"],
          "新宿3-1-1": ["群馬県桐生市新宿三丁目１番１号", "東京都葛飾区新宿三丁目１番１号", "東京都新宿区新宿三丁目１番１号"],
        },
        {},
      );
      const r = await lookup("東京都新宿3-1-1");
      expect(r).toMatchObject({ status: "choose", omitted: true });
      if (r.status !== "choose") return;
      expect(r.near).toBeUndefined();
      expect(r.candidates.map((c) => c.matchedAddress)).toEqual(["東京都新宿区新宿3-1-1", "東京都葛飾区新宿3-1-1"]);
    });

    it("町がどこにも見つからず都道府県にしか当たらなければ「見つからない」（県庁のあたりを物件の場所として出さない）", async () => {
      const asked = stubGsi({ "東京都存在しない町1-2-3": ["東京都"] }, { results: { muniCd: "13104", lv01Nm: "西新宿二丁目" } });
      expect(await lookup("東京都存在しない町1-2-3")).toEqual({ status: "not_found" });
      expect(asked).toEqual(["東京都存在しない町1-2-3", "存在しない町1-2-3", "存在しない町1-2"]);
      // 「東京都」とだけ入れたときは、都道府県だけなので足りない所を言う（前は「（町の中心）」の物件の画面。COPY-14）
      stubGsi({ 東京都: ["東京都"] }, { results: { muniCd: "13104", lv01Nm: "西新宿二丁目" } });
      expect(await lookup("東京都")).toEqual({ status: "not_found", reason: "pref", area: { lat: 35.66, lng: 139.7, name: "東京都", zoom: 9 } });
    });
  });

  // 2026-11-16 の総点検（地価公示・地価調査の所在 2,400件）：入れた町名が見つからないとき、市の中心や名前のつながらない別の町を物件の場所として
  // 出し、地球から降りる演出もそこへ寄っていた。小字のあとに区分の字を書いた地番は、区分の兄弟の町に当たっていた
  describe("別の場所に降りない（町名が見つからない・区分の字）", () => {
    const noParcels = { parcels: { tile: async () => null }, loadIndex: async () => null };
    const stubGsi = (table: Record<string, string[]>, rev: unknown) => {
      const asked: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          const q = decodeURIComponent(url.split("AddressSearch?q=")[1] ?? "");
          if (url.includes("AddressSearch")) asked.push(q);
          return {
            ok: true,
            json: async () => (url.includes("AddressSearch") ? (table[q] ?? []).map((title, i) => ({ geometry: { coordinates: [140.0 + i / 100, 36.0] }, properties: { title } })) : rev),
          };
        }),
      );
      return asked;
    };

    it("町名が見つからず市の中心にしか当たらなければ「見つからない」（市の中心を物件の場所として出さない）", async () => {
      stubGsi({ "茨城県つくば市さくらの森15番10": ["茨城県つくば市"] }, { results: { muniCd: "08220", lv01Nm: "研究学園一丁目" } });
      // 地図で場所を選ぶ画面は、当たった市の中心を出して開く（物件の場所としては出さない。MF-07）
      expect(await lookup("茨城県つくば市さくらの森15番10", noParcels)).toEqual({
        status: "not_found",
        miss: { typed: "さくらの森", found: "つくば市", kind: "city" },
        area: { lat: 36.0, lng: 140.0, name: "つくば市", zoom: 14 },
      });
    });

    it("別の町に当たって選べる町も無いときは、市区町村までをもう一度聞いて、その中心を地図で選ぶ画面に出す（MF-07）", async () => {
      const asked = stubGsi({ "東京都渋谷区ミチル町1-2-3": ["東京都渋谷区道玄坂一丁目"], 東京都渋谷区: ["東京都渋谷区"] }, { results: { muniCd: "13113", lv01Nm: "道玄坂一丁目" } });
      const r = await lookup("東京都渋谷区ミチル町1-2-3", noParcels);
      if (r.status === "not_found" || r.status === "choose") expect(r.area).toEqual({ lat: 36.0, lng: 140.0, name: "渋谷区", zoom: 14 });
      else expect.unreachable(r.status);
      expect(asked).toContain("東京都渋谷区");
    });

    it("名前のつながらない別の町に当たったら、同じ市の町から選んでもらう（町名だけ置き換えた住所）", async () => {
      stubGsi({ "高知県南国市大ソネ字永道甲1519番13": ["高知県南国市大改野", "高知県南国市大埆"] }, { results: { muniCd: "39204", lv01Nm: "大改野" } });
      const r = await lookup("高知県南国市大ソネ字永道甲1519番13", noParcels);
      expect(r).toMatchObject({ status: "choose", near: true, miss: { typed: "大ソネ", found: "大改野", kind: "town" } });
      if (r.status !== "choose") return;
      expect(r.candidates.map((c) => c.matchedAddress)).toEqual(["高知県南国市大改野字永道甲1519番13", "高知県南国市大埆字永道甲1519番13"]);
    });

    it("見つかった町の続き（地割・小字）は、今までどおり町の代表点として出す（町名が見つからないことは知らせる）", async () => {
      stubGsi({ "岩手県九戸郡軽米町大字上舘第15地割字岩崎60番51": ["岩手県軽米町上舘"] }, { results: { muniCd: "03501", lv01Nm: "上舘" } });
      const r = await lookup("岩手県九戸郡軽米町大字上舘第15地割字岩崎60番51", noParcels);
      expect(r).toMatchObject({ status: "ok", approximate: true, miss: { typed: "上舘第15地割", found: "上舘", kind: "town" } });
    });

    it("「八街字北中道ほ224番12」は区分の町「八街ほ」の224番地（兄弟の「八街い」に当てず、直したとも言わない）", async () => {
      const asked = stubGsi(
        {
          "千葉県八街市八街字北中道ほ224番12": ["千葉県八街市八街い", "千葉県八街市八街に", "千葉県八街市八街ほ"],
          "千葉県八街市八街ほ224番12": ["千葉県八街市八街ほ２２４番地"],
        },
        { results: { muniCd: "12212", lv01Nm: "八街ほ" } },
      );
      const r = await lookup("千葉県八街市八街字北中道ほ224番12", noParcels);
      expect(r.status).toBe("ok");
      if (r.status !== "ok") return;
      expect(r.matchedAddress).toBe("千葉県八街市八街ほ２２４番地");
      expect(r.fix).toBeUndefined();
      expect(r.miss).toBeUndefined();
      expect(asked.slice(0, 2)).toEqual(["千葉県八街市八街字北中道ほ224番12", "千葉県八街市八街ほ224番12"]);
    });
  });

  it("番地を入れたのに町までしか一致しなければ approximate", async () => {
    stubFetch(
      [{ geometry: { coordinates: [139.38, 36.18] }, properties: { title: "埼玉県熊谷市三ケ尻" } }],
      { results: { muniCd: "11202", lv01Nm: "三ケ尻" } },
    );
    const r = await lookup("埼玉県熊谷市大字三ケ尻9999番");
    expect(r.status === "ok" && r.approximate).toBe(true);
  });

  it("住所検索が失敗を返したら（503 など）、国土地理院がつながりにくいことにする（利用者の通信のせいにしない）。通信の失敗とは分ける", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503 })));
    const e = await lookup("埼玉県熊谷市").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GeocoderUnavailable);
    expect(e).not.toBeInstanceOf(ReverseGeocoderUnavailable);
    // 通信の失敗（応答なし）は、国土地理院のせいにしない
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const n = await lookup("埼玉県熊谷市").catch((x: unknown) => x);
    expect(n).toBeInstanceOf(NetError);
    expect(n).toMatchObject({ kind: "noanswer", source: "国土地理院" });
    expect(n).not.toBeInstanceOf(GeocoderUnavailable);
  });

  it("逆ジオコーダだけが応答しない（障害）ときは、住所検索で見つかった住所の市区町村・町名で続ける", async () => {
    // 2026-11-16 は、国土地理院の逆ジオコーダが数十分のあいだ 502〜504・時間切れで、住所検索が全部「市区町村の判定に失敗しました」になっていた
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("AddressSearch")
          ? { ok: true, json: async () => [{ geometry: { coordinates: [140.8705, 38.2617] }, properties: { title: "宮城県仙台市青葉区一番町二丁目" } }] }
          : { ok: false, status: 504 },
      ),
    );
    const r = await lookup("宮城県仙台市青葉区一番町2丁目");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.municipality.name).toBe(findMunicipality("04101")!.name);
    expect(r.town).toBe("一番町二丁目");
    // 住所から市区町村が読めなければ、今までどおり例外
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("AddressSearch")
          ? { ok: true, json: async () => [{ geometry: { coordinates: [139.38, 36.18] }, properties: { title: "埼玉県" } }] }
          : { ok: false, status: 504 },
      ),
    );
    // 逆ジオコーダが失敗を返した（504）：地図で選んでも調べられないので、住所検索とは分ける
    await expect(lookup("埼玉県")).rejects.toBeInstanceOf(ReverseGeocoderUnavailable);
  });

  it("住所の市区町村コードと町名（逆ジオコーダの代わり）：政令市は区まで・郡の名前は外す・名前に郡の字がある市はそのまま", () => {
    expect(muniFromAddress("宮城県仙台市青葉区一番町二丁目")).toEqual({ muniCd: "04101", town: "一番町二丁目" });
    expect(muniFromAddress("埼玉県比企郡小川町大字大塚５５番地")).toEqual({ muniCd: "11343", town: "大塚" });
    expect(muniFromAddress("福島県郡山市朝日一丁目")?.muniCd).toBe("07203");
    expect(muniFromAddress("東京都千代田区")).toEqual({ muniCd: "13101", town: "" });
    expect(muniFromAddress("埼玉県")).toBeNull();
    expect(muniFromAddress("どこか")).toBeNull();
  });
});

describe("lookupPoint（地図で選んだ地点）", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubRev = (rev: unknown) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => rev })));

  it("市区町村と町名から住所を作り、その地点の地図リンクを返す（政令市は区まで）", async () => {
    stubRev({ results: { muniCd: "11103", lv01Nm: "大門町三丁目" } });
    const r = await lookupPoint(35.9063, 139.6239);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.picked).toBe(true);
    expect(r.approximate).toBe(false);
    expect(r.matchedAddress).toBe("埼玉県さいたま市大宮区大門町三丁目");
    expect(r.municipality.name).toBe("さいたま市");
    expect(r.links[0].url).toContain("139.6239");
  });

  it("市町村の一覧に無い所（北方領土の6村）や海の上は unsupported", async () => {
    stubRev({ results: { muniCd: "01695", lv01Nm: "" } });
    expect((await lookupPoint(43.87, 146.75)).status).toBe("unsupported");
    // 全国対応で足した地方は対応（広島市）
    stubRev({ results: { muniCd: "34101", lv01Nm: "国泰寺町一丁目" } });
    expect((await lookupPoint(34.3853, 132.4553)).status).toBe("ok");
    stubRev({});
    const sea = await lookupPoint(35.3, 139.9);
    expect(sea.status === "unsupported" && sea.matchedAddress).toBe("地図で選んだ地点");
  });

  it("市区町村コードの名前", () => {
    expect(muniName("13101")).toBe("東京都千代田区");
    expect(muniName("14131")).toBe("神奈川県川崎市川崎区");
    expect(muniName("19201")).toBe("山梨県甲府市");
    expect(muniName("22138")).toBe("静岡県浜松市中央区");
    expect(muniName("27127")).toBe("大阪府大阪市北区");
    expect(muniName("34101")).toBe("広島県広島市中区");
    expect(muniName("01101")).toBe("北海道札幌市中央区");
    expect(muniName("47201")).toBe("沖縄県那覇市");
    // 北方領土の6村は表に入れていない
    expect(muniName("01695")).toBeUndefined();
  });
});

describe("vendors", () => {
  it("alandis は Webメルカトルのメートル座標で URL を作る", async () => {
    const { alandis } = await import("./vendors");
    // 飯能市役所。地図の地図URL機能が出す値と一致することを実測済み
    expect(alandis("https://webgis.alandis.jp/hanno11/210/webgis", "shitei")(35.857018, 139.327576)).toBe(
      "https://webgis.alandis.jp/hanno11/210/webgis/index.php/autologin_jswebgis?ap=jsWebGIS&m=2&u=shitei&x=15509874.814&y=4280965.063&s=1000&rs=3857",
    );
  });

  it("open-map はレイヤ名を URL エンコードして hash に入れる", async () => {
    const { openMap } = await import("./vendors");
    expect(openMap("saitama-yashio", "建築基準法道路種別")(35.822598, 139.839203)).toBe(
      "https://open-map.jp/saitama-yashio/index.html#lat=35.822598&lng=139.839203&z=18&layers=%E5%BB%BA%E7%AF%89%E5%9F%BA%E6%BA%96%E6%B3%95%E9%81%93%E8%B7%AF%E7%A8%AE%E5%88%A5",
    );
  });
});

describe("分割図（PDF）の市", () => {
  it("桐生市役所は K023R と L023L の境目にあるので、隣の図も出す", () => {
    const [link] = buildLinks(findMunicipality("10203")!, 36.405319, 139.330597);
    expect([link.sheet?.label, link.sheet?.neighbor?.label].sort()).toEqual(["K023R", "L023L"]);
    expect(link.url).toMatch(/(k023r|l023l)\.pdf$/);
  });

  it("索引図の区域の外なら一覧ページを開く", () => {
    const [link] = buildLinks(findMunicipality("10203")!, 36.7, 139.1);
    expect(link.sheet).toBeUndefined();
    expect(link.url).toContain("1013857/index.html");
  });
});

describe("港区の分割図", () => {
  it("六本木6-10-1（六本木ヒルズ）は 28 番の図", () => {
    const [link] = buildLinks(findMunicipality("13103")!, 35.660464, 139.729249);
    expect(link.sheet?.label).toBe("28");
    expect(link.url).toMatch(/_?28\.pdf$/);
  });
});

describe("北区の分割図", () => {
  it("北区役所（王子本町1-15-22）は 152 番の図（10枚綴りのPDFのページ指定つき）", () => {
    const [link] = buildLinks(findMunicipality("13117")!, 35.752802, 139.733743);
    expect(link.sheet?.label).toBe("152");
    expect(link.url).toMatch(/151-160\.pdf#page=2$/);
  });
});

describe("佐倉市の分割図", () => {
  it("海隣寺町（佐倉城址の東）は D5 の図", () => {
    const [link] = buildLinks(findMunicipality("12212")!, 35.72374, 140.22406);
    expect(link.sheet?.label).toBe("D5");
  });
});

describe("みどり市の分割図", () => {
  it("笠懸町鹿の図 135 の中心は 135 番", () => {
    const [cityMap] = buildLinks(findMunicipality("10212")!, 36.391248, 139.274078);
    expect(cityMap.sheet?.label).toBe("135");
  });
});

describe("八千代市の分割図", () => {
  it("八千代市役所（大和田新田）は No.19 の図", () => {
    const [link] = buildLinks(findMunicipality("12221")!, 35.7224, 140.0997);
    expect(link.sheet?.label).toBe("No.19");
    // 2026-10-30 の差し替え（令和8年10月14日時点）で No.19 は 50999.pdf
    expect(link.url).toMatch(/50999\.pdf$/);
  });
});

describe("安中市の分割図", () => {
  it("安中市役所は 46 番の図", () => {
    const [link] = buildLinks(findMunicipality("10211")!, 36.326653, 138.88797);
    expect(link.sheet?.label).toBe("46");
  });
});

describe("藤岡市の分割図", () => {
  it("藤岡市役所（中栗須327）は No.11 の図", () => {
    const [link] = buildLinks(findMunicipality("10209")!, 36.258377, 139.074493);
    expect(link.sheet?.label).toBe("No.11");
  });

  it("鬼石の中心部は No.34 の図", () => {
    const [link] = buildLinks(findMunicipality("10209")!, 36.1545, 139.0585);
    expect(link.sheet?.label).toBe("No.34");
  });
});

describe("沼田市の分割図", () => {
  it("沼田市役所（下之町888）は 9 番の図", () => {
    const [link] = buildLinks(findMunicipality("10206")!, 36.644066, 139.043106);
    expect(link.sheet?.label).toBe("9");
    expect(link.url).toMatch(/826\/9\.pdf$/);
  });
});

describe("鹿沼市の分割図", () => {
  it("鹿沼市役所（今宮町1688-1）は 18 番の図", () => {
    const [link] = buildLinks(findMunicipality("09205")!, 36.566959, 139.743912);
    expect(link.sheet?.label).toBe("18");
    expect(link.url).toMatch(/shiteidourozu\/18\.pdf$/);
  });
});

describe("富岡市の分割図", () => {
  it("富岡市役所（富岡1460-1）は No.20 の図", () => {
    const [link] = buildLinks(findMunicipality("10210")!, 36.25943, 138.889542);
    expect(link.sheet?.label).toBe("No.20");
    expect(link.url).toMatch(/files\/20\.pdf$/);
  });
});

describe("館林市の道路台帳図（800m×600m の格子）", () => {
  it("館林市役所（城町1-1）は K-9、館林駅は J-8 の左下の角（図葉割図の①）", () => {
    const m = findMunicipality("10207")!;
    const [hall] = buildLinks(m, 36.244713, 139.542114);
    expect(hall.sheet?.label).toBe("K-9");
    expect(hall.url).toBe("https://www.city.tatebayashi.gunma.jp/s066/kurashi/090/daityozu/K-9.pdf");
    const [station] = buildLinks(m, 36.246787, 139.527856);
    expect(station.sheet?.label).toBe("J-8");
    expect(station.sheet?.where).toBe("左下");
    expect(station.sheet?.neighbor).toBeDefined();
  });
});

describe("太田市の認定路線網図（1/5000 図郭）", () => {
  it("太田市役所（浜町2-35）は 17 番の図の右上", () => {
    const [link] = buildLinks(findMunicipality("10205")!, 36.291298, 139.37645);
    expect(link.sheet?.label).toBe("17");
    expect(link.sheet?.where).toBe("右上");
    expect(link.url).toBe("https://www.city.ota.gunma.jp/uploaded/attachment/26175.pdf");
  });
});

describe("富士見市の分割図", () => {
  it("富士見市役所（鶴馬1800-1）は 06 の図", () => {
    const [link] = buildLinks(findMunicipality("11235")!, 35.856644, 139.549149);
    expect(link.sheet?.label).toBe("06");
  });

  it("路線網図（市全体で1枚）は、物件が図のどのあたりかを出す（市役所は中央）", () => {
    const [, rosen] = buildLinks(findMunicipality("11235")!, 35.856644, 139.549149);
    expect(rosen.url).toMatch(/rosenmouzu_R7\.pdf$/);
    expect(rosen.sheet).toMatchObject({ whole: true, where: "中央" });
  });
});

describe("文京区の道路台帳平面図（500m×350m の格子）", () => {
  it("文京シビックセンター（春日1-16-21）は 44-36 の図の右の方（図に「文京区役所」とある）", () => {
    const [link] = buildLinks(findMunicipality("13105")!, 35.708336, 139.752411);
    expect(link.sheet?.label).toBe("44-36");
    expect(link.sheet?.where).toBe("右の方");
    expect(link.url).toBe("https://www.city.bunkyo.lg.jp/shared/library/sosiki_busyo/dokan/tikei/44036.pdf");
  });
});

describe("習志野市の市道認定網図（地区ごとの6枚）", () => {
  const m = () => findMunicipality("12216")!;
  it("地区の図は範囲が大きく重なるので、町名でその地区の図を選ぶ（市役所＝鷺沼二丁目）", () => {
    const [link] = buildLinks(m(), 35.681423, 140.026428, "鷺沼二丁目");
    expect(link.sheet?.label).toBe("袖ケ浦・鷺沼ほか");
    expect(link.url).toMatch(/\/sode\.pdf$/);
    // その地区の図なら端でも隣の図は出さない
    expect(link.sheet?.neighbor).toBeUndefined();
  });
  it("「袖ヶ浦」の表記ゆれでも同じ図。町名が無ければ位置で選ぶ", () => {
    expect(buildLinks(m(), 35.6713, 140.0136, "袖ヶ浦一丁目")[0].sheet?.label).toBe("袖ケ浦・鷺沼ほか");
    expect(buildLinks(m(), 35.681423, 140.026428)[0].sheet).toBeDefined();
  });
});

describe("久留米市の指定道路図（地区ごとの PDF 14枚）", () => {
  const m = () => findMunicipality("40203")!;
  // 地点は国土地理院の住所検索の点（市役所・駅・町）。図ごとの範囲は docs/pdf-sheets.md の「久留米市」
  it("物件が載っている地区の PDF を位置で選ぶ（市役所は A-2。市のページの表では B-2 の町だが、B-2 の図の外）", () => {
    const at = (lat: number, lng: number) => buildLinks(m(), lat, lng)[0];
    expect(at(33.319248, 130.508356).sheet?.label).toBe("A-2");
    expect(at(33.319248, 130.508356).url).toBe("https://www.city.kurume.fukuoka.jp/1050kurashi/2080juutaku/3030taterutoki/files/siteidouro2024A2.pdf");
    expect(at(33.329595, 130.52817).sheet?.label).toBe("A-3"); // 宮の陣駅
    expect(at(33.270563, 130.474071).sheet?.label).toBe("B-2"); // 大善寺駅
    expect(at(33.342606, 130.693512).sheet?.label).toBe("A-6"); // 田主丸町田主丸
    expect(at(33.26054, 130.533661).sheet?.label).toBe("C-3"); // 荒木町藤田
  });
  it("14枚とも市のサイトの PDF。どの図にも入らない所（耳納の山の中）は、市の「指定道路図」のページを開く", () => {
    const link = m().maps[0];
    expect(link.sheets?.cells.map((c) => c[0])).toEqual(["A-2", "A-3", "A-4", "A-5", "A-6", "B-1", "B-2", "B-3", "B-4", "B-5", "B-6", "C-1", "C-2", "C-3"]);
    for (const c of link.sheets!.cells) expect(c[1]).toMatch(/^https:\/\/www\.city\.kurume\.fukuoka\.jp\/1050kurashi\/2080juutaku\/3030taterutoki\/files\/siteidouro2024[ABC]\d\.pdf$/);
    const [none] = buildLinks(m(), 33.284107, 130.58989); // 高良内町の代表点
    expect(none.sheet).toBeUndefined();
    expect(none.url).toBe("https://www.city.kurume.fukuoka.jp/1050kurashi/2080juutaku/3030taterutoki/2013-0924-1402-207.html");
    expect(none.tip).toContain("この場所を含む図は見つかりませんでした");
  });
});

describe("津市の指定道路図（番号ごとの PDF 39枚。1/2,500 の図郭）", () => {
  const m = () => findMunicipality("24201")!;
  // 地点は国土地理院の住所検索の点。図ごとの範囲は docs/pdf-sheets.md の「津市」
  it("物件が載っている番号の図を位置で選ぶ（市役所は 98）", () => {
    const at = (lat: number, lng: number) => buildLinks(m(), lat, lng)[0];
    expect(at(34.719013, 136.505478).sheet?.label).toBe("98"); // 津市役所（西丸之内23番）
    expect(at(34.719013, 136.505478).url).toBe("https://www.info.city.tsu.mie.jp/_res/projects/default_project/_page_/001/005/857/98.pdf");
    expect(at(34.733288, 136.510971).sheet?.label).toBe("86"); // 羽所町（津駅の西）
    expect(at(34.760693, 136.441986).sheet?.label).toBe("59"); // 安濃町東観音寺
    expect(at(34.811752, 136.43248).sheet?.label).toBe("11"); // 芸濃町椋本
    expect(at(34.669476, 136.5121).sheet?.label).toBe("149"); // 高茶屋
  });
  it("39枚とも市のサイトの PDF。図の公開されていない升目（61 など）は、市の「指定道路図」のページを開く", () => {
    const link = m().maps[0];
    expect(link.sheets?.cells).toHaveLength(39);
    for (const c of link.sheets!.cells) expect(c[1]).toMatch(/^https:\/\/www\.info\.city\.tsu\.mie\.jp\/_res\/projects\/default_project\/_page_\/001\/005\/857\/\d+\.pdf$/);
    const [none] = buildLinks(m(), 34.761813, 136.491571); // 升目 61 の真ん中（図が無い）
    expect(none.sheet).toBeUndefined();
    expect(none.url).toBe("https://www.info.city.tsu.mie.jp/shisei/keikaku_matizukuri_torikumi/1005750/1005854/1005857.html");
    // 図を直接開くときも、市の利用条件の要点が見えるように市の注に書く
    expect(m().note).toContain("利用条件のすべてに同意の上");
    expect(m().note).toContain("無断の複写・複製・転載・ファイル化・配布は禁じられている");
  });
});

describe("浦添市の指定道路図（索引図の番号ごとの図 80枚。10枚ずつの PDF）", () => {
  const m = () => findMunicipality("47208")!;
  it("物件が載っている番号の図を、PDF の頁で開く（市役所は 56＝51〜60 の PDF の6頁目）", () => {
    const at = (lat: number, lng: number) => buildLinks(m(), lat, lng)[0];
    const hall = at(26.246172, 127.722527); // 浦添市役所（安波茶一丁目1番1号）
    expect(hall.sheet?.label).toBe("56");
    expect(hall.url).toBe("https://www.city.urasoe.lg.jp/doc/609e7c273d59ae2434bfead4/file_contents/5160.pdf#page=6");
    expect(at(26.241159, 127.736435).sheet?.label).toBe("68"); // 前田
    expect(at(26.239622, 127.707329).sheet?.label).toBe("64"); // 内間
    expect(at(26.255545, 127.708862).sheet?.label).toBe("31"); // 城間
  });
  it("80枚とも8つの PDF のどれかの頁。格子の外（海の上）は市のページを開く", () => {
    const cells = m().maps[0].sheets!.cells;
    expect(cells.map((c) => c[0])).toEqual(Array.from({ length: 80 }, (_, i) => String(i + 1)));
    for (const c of cells) expect(c[1]).toMatch(/^https:\/\/www\.city\.urasoe\.lg\.jp\/doc\/609e7c273d59ae2434bfead4\/file_contents\/[\w.]+\.pdf#page=([1-9]|10)$/);
    const [sea] = buildLinks(m(), 26.25, 127.66);
    expect(sea.sheet).toBeUndefined();
    expect(sea.url).toBe("https://www.city.urasoe.lg.jp/doc/609e7c273d59ae2434bfead4/");
  });
});

describe("三島市の指定道路図（国土基本図の図郭ごとの PDF 37枚）", () => {
  const m = () => findMunicipality("22206")!;
  it("物件が載っている図を位置で選ぶ（市役所は F-2）", () => {
    const at = (lat: number, lng: number) => buildLinks(m(), lat, lng)[0];
    expect(at(35.118809, 138.918945).sheet?.label).toBe("F-2"); // 三島市役所（北田町4番47号）
    expect(at(35.118809, 138.918945).url).toBe("https://www.city.mishima.shizuoka.jp/uploaded/attachment/3193.pdf");
    expect(at(35.124771, 138.912567).sheet?.label).toBe("E-1"); // 一番町（三島駅の南）
    expect(at(35.099045, 138.946259).sheet?.label).toBe("G-3"); // 大場
    expect(at(35.086784, 138.913834).sheet?.label).toBe("H-1"); // 長伏
  });
  it("図郭の名前の字が隣と食い違う図（A-5・Z-1 など）も、並びどおりの位置。図の外は市のページを開く", () => {
    const cells = m().maps[0].sheets!.cells;
    expect(cells).toHaveLength(37);
    const box = (label: string) => cells.find((c) => c[0] === label)!;
    // A-5 は A-4 の東どなり、Z-1 は A-5 の北どなり（図の幅・高さの分だけ離れる）
    const [a4, a5, z1] = [box("A-4"), box("A-5"), box("Z-1")];
    expect(a5[2] - a4[2]).toBeCloseTo(0.022, 3);
    expect(Math.abs(a5[3] - a4[3])).toBeLessThan(0.0002);
    expect(a5[3] - z1[3]).toBeCloseTo(0.0136, 3);
    expect(buildLinks(m(), 35.1935, 139.0)[0].sheet?.label).toBe("Z-1");
    const [none] = buildLinks(m(), 35.2, 139.05);
    expect(none.sheet).toBeUndefined();
    expect(none.url).toBe("https://www.city.mishima.shizuoka.jp/page/2249.html");
  });
});

describe("さつま町の指定道路図（鹿児島県のページ。国土基本図の図郭ごとの PDF 28枚）", () => {
  const m = () => findMunicipality("46392")!;
  it("図の名前（02OC071 など）は第II系の図郭。物件が載っている図を位置で選ぶ（役場は 02OC071 の左下）", () => {
    const at = (lat: number, lng: number) => buildLinks(m(), lat, lng)[0];
    const hall = at(31.905945, 130.455704); // さつま町役場（宮之城屋地1565番地）
    expect(hall.sheet?.label).toBe("02OC071");
    expect(hall.sheet?.where).toBe("左下");
    expect(hall.url).toBe("https://www.pref.kagoshima.jp/ah12/infra/kentiku/shidou/kijunhou/documents/42150_20141023095121-1.pdf");
    expect(at(31.912121, 130.438843).sheet?.label).toBe("02OC062"); // 虎居
    expect(m().maps[0].sheets?.cells).toHaveLength(28);
    // 図の無い所（求名）は、県の「さつま町指定道路図」のページを開く
    const [none] = buildLinks(m(), 31.96423, 130.55072);
    expect(none.sheet).toBeUndefined();
    expect(none.url).toBe("https://www.pref.kagoshima.jp/ah12/infra/kentiku/shidou/kijunhou/satumachoushiteidouro.html");
  });
});

describe("東近江市の指定道路参考図（6地区のページの PDF 85枚。国土基本図の図郭）", () => {
  const m = () => findMunicipality("25213")!;
  it("図の名前（24-4 など）は第VI系の図郭から 1/50000 の区画の字を除いたもの。物件が載っている図を位置で選ぶ（市役所は 24-4）", () => {
    const at = (lat: number, lng: number) => buildLinks(m(), lat, lng)[0];
    const hall = at(35.113026, 136.207718); // 東近江市役所（八日市緑町10番5号）
    expect(hall.sheet?.label).toBe("24-4");
    expect(hall.url).toBe("https://www.city.higashiomi.shiga.jp/_res/projects/default_project/_page_/001/003/573/2404.3.pdf");
    expect(at(35.15263, 136.187576).sheet?.label).toBe("14-1"); // 五個荘竜田町
    expect(at(35.040806, 136.166321).sheet?.label).toBe("53-2"); // 蒲生堂町
    // 能登川の北（行の番号 9 は北の区画）
    expect(at(35.2135, 136.09).sheet?.label).toBe("92-1");
    // 旧永源寺町（都市計画区域の外。図が無い）は、市のページを開く
    const [none] = buildLinks(m(), 35.0975, 136.3216);
    expect(none.sheet).toBeUndefined();
    expect(none.url).toBe("https://www.city.higashiomi.shiga.jp/machizukuri_kankyou/kenchiku/1003563/1003572.html");
  });
});

describe("ふじみ野市の道路網図（市全体で1枚）", () => {
  it("市役所（福岡1-1-1）は図の上の方（図は北が上）", () => {
    const [link] = buildLinks(findMunicipality("11245")!, 35.879875, 139.519592);
    expect(link.url).toMatch(/R8douromouzu\.pdf$/);
    expect(link.sheet).toMatchObject({ whole: true, where: "上の方" });
  });
});

describe("西東京市の道路種別図（市全体で1枚）", () => {
  it("田無駅は図の中央、ひばりヶ丘の北の方は上の方", () => {
    const m = findMunicipality("13229")!;
    const [tanashi] = buildLinks(m, 35.7272, 139.5398);
    expect(tanashi.url).toMatch(/douroshubetu\.pdf$/);
    expect(tanashi.sheet).toMatchObject({ whole: true, where: "中央" });
    expect(buildLinks(m, 35.7593, 139.5404)[0].sheet?.where).toBe("上の方");
  });
});

describe("新座市・所沢市", () => {
  it("新座市はにいざマップの建築基準法指定道路図（全種別）を物件の位置で開く", () => {
    const m = findMunicipality("11230")!;
    expect(m.coverage).toBe("full");
    const [link] = buildLinks(m, 35.79324, 139.56575);
    expect(link.url).toBe("https://www2.wagmap.jp/niiza/Map?mid=25&mpx=139.565750&mpy=35.793240&mps=1000&gprj=2");
  });

  it("所沢市の認定路線網図は alandis の座標指定で 1/2500 で開く", () => {
    const [link] = buildLinks(findMunicipality("11208")!, 35.799072, 139.467957);
    expect(link.url).toMatch(/^https:\/\/webgis\.alandis\.jp\/tokorozawa11\/alandis\/webgis\/index\.php\/autologin_jswebgis\?ap=jsWebGIS&m=2&u=guest&x=15525501\.\d{3}&y=4273009\.\d{3}&s=2500&rs=3857&li=3&si=0$/);
    expect(link.pinpoint).toBe(true);
  });
});

describe("行田市", () => {
  it("建築基準法道路マップと道路台帳マップを物件の位置で開き、道路種別は窓口のみと示す", () => {
    const m = findMunicipality("11206")!;
    // 着色のない道（道路法の道路。4m以上なら1項1号）は色が無いので「一部」（確かめ直し 7）
    expect(m.coverage).toBe("partial");
    const [road, daicho] = buildLinks(m, 36.138775, 139.455521);
    expect(road.url).toBe(
      "https://experience.arcgis.com/experience/6c4876ec5f2f415c81f100bdc02a5b2f/#widget_124=center:139.455521%2C36.138775%2C4326,scale:2500",
    );
    expect(daicho.url).toContain("/experience/e762b56d64564657894f2a0e52c0f719/#widget_124=center:139.455521%2C36.138775");
    expect([road.pinpoint, daicho.pinpoint]).toEqual([true, true]);
    expect(m.contact?.noPhoneInquiry).toBe(true);
  });
});

describe("図の範囲（図と同じ範囲の地図を描くため）", () => {
  it("物件は図の範囲の中にあり、港区の図は約750m×500m", () => {
    const lat = 35.660464;
    const lng = 139.729249;
    const [link] = buildLinks(findMunicipality("13103")!, lat, lng);
    const [n, w, s, e] = link.sheet!.bounds;
    expect(lat).toBeLessThanOrEqual(n);
    expect(lat).toBeGreaterThanOrEqual(s);
    expect(lng).toBeGreaterThanOrEqual(w);
    expect(lng).toBeLessThanOrEqual(e);
    expect((e - w) * 111320 * Math.cos((lat * Math.PI) / 180)).toBeCloseTo(750, -2);
    expect((n - s) * 110960).toBeCloseTo(500, -2);
  });

  it("索引図の座標で持つ桐生市でも、範囲が物件を囲む", () => {
    const [link] = buildLinks(findMunicipality("10203")!, 36.405319, 139.330597);
    const [n, w, s, e] = link.sheet!.bounds;
    expect(n).toBeGreaterThan(36.405319);
    expect(s).toBeLessThan(36.405319);
    expect(w).toBeLessThan(139.330597);
    expect(e).toBeGreaterThan(139.330597);
  });
});

describe("志木市の分割図", () => {
  it("志木市役所（中宗岡1-1-1）は 6 番の図（白図ベース）で、上端に近いので 3 番も出す", () => {
    const [link] = buildLinks(findMunicipality("11228")!, 35.836521, 139.580322);
    expect(link.sheet?.label).toBe("6");
    expect(link.url).toMatch(/10253\.pdf$/);
    expect(link.sheet?.neighbor?.label).toBe("3");
  });
});

describe("草加市の道路台帳図（1/500 図郭）", () => {
  it("草加市役所（高砂1-1-1）は 13-24、獨協大学前駅は 10-13、新田駅前は 06-22 の図", () => {
    const m = findMunicipality("11221")!;
    expect(buildLinks(m, 35.825054, 139.805649)[0].sheet?.label).toBe("13-24");
    const [dokkyo] = buildLinks(m, 35.843204, 139.800823);
    expect(dokkyo.sheet?.label).toBe("10-13");
    expect(dokkyo.url).toBe("https://www.city.soka.saitama.jp/cont/s1901/daicho/pdf/10-13.pdf");
    // 駅は図の下端から約5mなので、下の図も出す
    expect(dokkyo.sheet?.neighbor?.label).toBe("10-18");
    expect(buildLinks(m, 35.8539, 139.796219)[0].sheet?.label).toBe("06-22");
  });

  it("北西の端の 01 は図郭が東に3枚ずれている（01-23 の真下が 05-01）", () => {
    const m = findMunicipality("11221")!;
    const cell = (label: string) => (m.maps[0].sheets!.cells.find((c) => c[0] === label) as number[]).slice(2);
    const [x1, y1] = cell("01-23");
    const [x2, y2, , h] = cell("05-01");
    expect(Math.abs(x1 - x2)).toBeLessThan(1e-5);
    expect(y2 - y1).toBeCloseTo(h, 5);
  });
});

describe("和光市の分割図", () => {
  it("広沢1-5（市役所付近）は 35R の図（町名番地索引の和29・30・35・36の1つ）", () => {
    const [link] = buildLinks(findMunicipality("11229")!, 35.779507, 139.604248);
    expect(link.sheet?.label).toBe("35R");
  });

  it("和光市駅前は 25R の図", () => {
    const [link] = buildLinks(findMunicipality("11229")!, 35.7878, 139.6125);
    expect(link.sheet?.label).toBe("25R");
  });
});

describe("四街道市の指定道路図（地図システムで図を開く）", () => {
  it("市役所付近は図面 13-1。地図はその図の中心で開き、図面番号の手順を出す", () => {
    const [link] = buildLinks(findMunicipality("12228")!, 35.6697, 140.1679);
    expect(link.sheet?.label).toBe("13-1");
    expect(link.url).toContain("yotsukaido12/webgis181/index.php/autologin_jswebgis");
    expect(link.sheet?.howto).toContain("13-1.pdf");
  });
});

describe("日光市の指定道路図（画像）", () => {
  it("市役所（今市本町1）は 図面10。図の端なので隣の 図面9 も出す", () => {
    const [link] = buildLinks(findMunicipality("09206")!, 36.719971, 139.698029);
    expect(link.sheet?.label).toBe("図面10");
    expect(link.url).toMatch(/36\/10\.png$/);
    expect(link.sheet?.neighbor?.label).toBe("図面9");
  });

  it("湯元は 図面3", () => {
    const [link] = buildLinks(findMunicipality("09206")!, 36.812618, 139.42041);
    expect(link.sheet?.label).toBe("図面3");
  });

  it("図の無い足尾は一覧ページを開く", () => {
    const [link] = buildLinks(findMunicipality("09206")!, 36.645, 139.45);
    expect(link.sheet).toBeUndefined();
    expect(link.url).toContain("8377.html");
    expect(link.tip).toContain("問い合わせ先");
  });
});

describe("日光市の図の境目", () => {
  it("東照宮（山内2301）は図面5と6の境目。どちらかを開き、隣の図も出す", () => {
    const [link] = buildLinks(findMunicipality("09206")!, 36.759941, 139.597214);
    expect(["図面5", "図面6"]).toContain(link.sheet?.label);
    expect(link.sheet?.neighbor).toBeDefined();
  });
});

describe("地図の持ち主の名前（確かめ直し 7 の MEDIUM-3）", () => {
  it("県の地図を使う町は県の名前、市の地図は市の名前", () => {
    const miyoshi = findMunicipality("11324")!; // 三芳町（埼玉県指定道路図）
    const toin = findMunicipality("24324")!; // 東員町（三重県の指定道路図）
    const kawagoe = findMunicipality("11201")!; // 川越市（市の地図）
    expect(roadMapOwners(miyoshi, buildLinks(miyoshi, 35.83, 139.53))).toBe("埼玉県");
    expect(roadMapOwners(toin, buildLinks(toin, 35.07, 136.58))).toBe("三重県");
    expect(roadMapOwners(kawagoe, buildLinks(kawagoe, 35.92, 139.48))).toBe("川越市");
    expect(mapOwner({ pref: "埼玉県", name: "三芳町" }, "埼玉県指定道路図（試行）")).toBe("埼玉県");
    // 読んだ道路のデータの持ち主：読んでいる地図の持ち主。読んでいなければ市区町村
    expect(roadDataOwner({ pref: "埼玉県", name: "三芳町" }, [{ label: "埼玉県指定道路図（試行）", read: {} }])).toBe("埼玉県");
    expect(roadDataOwner({ pref: "新潟県", name: "柏崎市" }, [{ label: "まちナビかしわざき" }])).toBe("柏崎市");
    // 道路種別の地図が無ければ市区町村の名前
    expect(roadMapOwners({ pref: "埼玉県", name: "三芳町" }, [{ kind: "public_road", label: "埼玉県 市道の図" }])).toBe("三芳町");
  });
});
