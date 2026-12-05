import { describe, expect, it } from "vitest";
import { findMunicipality } from "../roadmap";
import { deptLabel } from "../roadmap/dept";
import { MUNICIPALITIES } from "../roadmap/municipalities";
import { CHIBAN_BLANK, inquiryLetter, letterText } from "./inquiry-letter";
import {
  FIELD_KEYS,
  STANDARD_TEMPLATE,
  cleanEmail,
  faxFormatProblem,
  faxMailTo,
  fieldToken,
  inquiryDeptOf,
  inquiryInputOf,
  inquiryLead,
  inquiryValues,
  isEmail,
  mailtoUrl,
  mergeSubject,
  mergeTemplate,
  numberDigits,
  sampleInput,
  telUrl,
  unknownTokens,
  writtenRefusal,
  type InquiryInput,
} from "./inquiry-template";

const day = new Date(2026, 10, 7);
const sender = { company: "株式会社テスト不動産", person: "営業部 山田", phone: "03-1111-2222", email: "info@example.co.jp" };
const base: InquiryInput = { address: "千葉県松戸市古ケ崎四丁目３５５６－１", chiban: "3556-1", dept: "松戸市 建築指導課", city: "松戸市", sender, date: day };

describe("照会の文面：差し込み", () => {
  it("全部の項目に、物件の値が入る（複数行の項目は行の頭の字下げをそろえる）", () => {
    const { values } = inquiryValues(base);
    const body = FIELD_KEYS.map((k) => `${k}=${fieldToken(k)}`).join("\n");
    const m = mergeTemplate(body, values);
    expect(m.unknown).toEqual([]);
    expect(m.used).toEqual([...FIELD_KEYS]);
    const lines = m.text.split("\n");
    expect(lines.slice(0, 5)).toEqual(["日付=2026年11月7日", "宛先=松戸市 建築指導課", "所在地=千葉県松戸市古ケ崎四丁目3556-1", "地番=3556番1", "市区町村=松戸市"]);
    expect(m.text).toContain("差出人=株式会社テスト不動産\n担当：営業部 山田\n電話：03-1111-2222　メール：info@example.co.jp\n");
    expect(m.text).toContain("会社名=株式会社テスト不動産\n担当者=営業部 山田\n電話=03-1111-2222\nメール=info@example.co.jp\n");
    expect(m.text).toContain("聞くこと=(1) 前面道路の建築基準法上の種別");
    // (4) は道路管理の担当が別なら課を聞き、(5) は区道・町道も挙げる（D7）
    expect(m.text).toContain("\n(4) 道路の幅員（認定幅員・現況幅員）と、道路境界の確定の有無（道路管理のご担当が別の場合は、ご担当の課をお教えください）\n(5) 公道（区道・市道・町道など）か私道か\n");
    expect(m.text).toMatch(/回答欄=道路の種別：□42条1項1号.*\n幅員：.*\n後退（セットバック）：.*\n位置指定道路：.*\n道路の別：.*\nご回答日：.*\nご担当者：$/);
    // 字下げした行に書くと、2行目からも同じ字下げ
    expect(mergeTemplate("　{{聞くこと}}", values).text.split("\n")).toEqual(values.聞くこと.split("\n").map((x) => `　${x}`));
    expect(mergeTemplate("  {{差出人}}", values).text).toBe("  株式会社テスト不動産\n  担当：営業部 山田\n  電話：03-1111-2222　メール：info@example.co.jp");
  });

  it("分からない項目は書いたまま残し、知らせる（全角の ｛｛ ｝｝・中の空白も項目として読む）", () => {
    const { values } = inquiryValues(base);
    const m = mergeTemplate("{{部署}}へ。{{ 日付 }}／｛｛宛先｝｝／{{部署}}／{{}}／{日付}", values);
    expect(m.text).toBe("{{部署}}へ。2026年11月7日／松戸市 建築指導課／{{部署}}／{{}}／{日付}");
    expect(m.unknown).toEqual(["{{部署}}"]);
    expect(unknownTokens("{{部署}} {{日付}}", "{{FAX番号}}", "{{部署}}")).toEqual(["{{部署}}", "{{FAX番号}}"]);
  });

  it("空の値は空のまま入る。地番が分からなければ（　）の欄、差出人が無ければ記入欄", () => {
    const { values, blank } = inquiryValues({ ...base, chiban: undefined, sender: undefined });
    expect(values.地番).toBe(CHIBAN_BLANK);
    expect(values.差出人).toBe("会社名：\n担当：\n電話：\nメール：");
    expect(mergeTemplate("会社名：{{会社名}}／メール：{{メール}}／", values).text).toBe("会社名：／メール：／");
    expect(blank).toEqual(["地番", "差出人", "会社名", "担当者", "電話", "メール"]);
    // メールだけ空の差出人
    const part = inquiryValues({ ...base, sender: { ...sender, email: "" } });
    expect(part.blank).toEqual(["メール"]);
    expect(part.values.差出人).toBe("株式会社テスト不動産\n担当：営業部 山田\n電話：03-1111-2222");
  });

  it("入れた値の中の {{…}} は読み直さない（住所や会社名に {{ があっても、そのまま）", () => {
    const { values } = inquiryValues({ ...base, sender: { ...sender, company: "{{日付}}商事" } });
    expect(mergeTemplate("{{会社名}}", values).text).toBe("{{日付}}商事");
  });

  it("件名は1行（複数行の項目は空白でつなぐ）", () => {
    const { values } = inquiryValues(base);
    expect(mergeSubject(STANDARD_TEMPLATE.subject, values).text).toBe("道路種別のご照会（千葉県松戸市古ケ崎四丁目3556-1）");
    expect(mergeSubject("照会 {{差出人}}", values).text).toBe("照会 株式会社テスト不動産 担当：営業部 山田 電話：03-1111-2222　メール：info@example.co.jp");
  });
});

describe("標準のひな形は、今の照会文（letterText）と同じ文", () => {
  const cases: [string, InquiryInput][] = [
    ["差出人も地番もある", base],
    ["差出人が無い（記入欄）", { ...base, sender: undefined }],
    ["地番が分からない", { ...base, chiban: undefined }],
    ["差出人の一部だけ（電話だけ）", { ...base, sender: { company: "", person: "", phone: "03-0000-0000", email: "" } }],
    ["差出人がメールだけ", { ...base, sender: { company: "", person: "", phone: "", email: "a@example.jp" } }],
    ["県の出先機関・全角の住所・枝番の無い地番", { address: "茨城県水戸市笠原町９７８－６", chiban: "１２", dept: "茨城県 水戸土木事務所", city: "水戸市", date: new Date(2027, 0, 31) }],
  ];
  for (const [name, input] of cases)
    it(name, () => {
      const merged = mergeTemplate(STANDARD_TEMPLATE.body, inquiryValues(input).values);
      expect(merged.unknown).toEqual([]);
      expect(merged.text).toBe(letterText(inquiryLetter(input)));
    });
});

describe("宛先の課と、物件の画面からの材料", () => {
  const m = findMunicipality("13101")!;
  it("窓口が分かれば市区町村名を頭に（県の出先機関はそのまま）、無ければ建築の担当課", () => {
    expect(inquiryDeptOf({ municipality: m, contact: { dept: "まちづくり推進部 建築指導課" } })).toBe(`${m.name} まちづくり推進部 建築指導課`);
    expect(inquiryDeptOf({ municipality: m, contact: { dept: "千葉県 柏土木事務所" } })).toBe("千葉県 柏土木事務所");
    expect(inquiryDeptOf({ municipality: m, contact: undefined })).toBe(`${m.name} 建築指導の担当課`);
  });
  it("地番は調べた筆の登記の地番（地図で選んだ地点の筆は入れない）", () => {
    const parcel = { chibanRaw: "2-1" } as never;
    const r = { matchedAddress: "東京都千代田区三番町2-1", municipality: m, contact: undefined, parcel };
    expect(inquiryInputOf(r, undefined, day)).toMatchObject({ address: "東京都千代田区三番町2-1", chiban: "2-1", city: m.name });
    expect(inquiryInputOf({ ...r, picked: true }, undefined, day).chiban).toBeUndefined();
    expect(sampleInput(undefined, day)).toMatchObject({ dept: "〇〇市 建築指導課", city: "〇〇市" });
  });
});

describe("メールのアプリを開く（mailto:）", () => {
  it("日本語・改行（%0D%0A）・& ? # % = + と空白を符号化する", () => {
    const url = mailtoUrl({ to: "kenchiku@city.example.lg.jp", subject: "道路種別のご照会（A&B?#1）", body: "1行目\n2行目 100%\r\n3=3+0 #x" })!;
    expect(url.startsWith("mailto:kenchiku@city.example.lg.jp?subject=")).toBe(true);
    const q = url.slice(url.indexOf("?") + 1);
    expect(q.split("&")).toHaveLength(2);
    expect(q).toContain("subject=%E9%81%93%E8%B7%AF");
    expect(q).toContain("%EF%BC%88A%26B%3F%231%EF%BC%89");
    expect(q).toContain("body=1%E8%A1%8C%E7%9B%AE%0D%0A2%E8%A1%8C%E7%9B%AE%20100%25%0D%0A3%3D3%2B0%20%23x");
    expect(q).not.toMatch(/[ \n\r#?]/);
    // 戻すと元の文（改行は CRLF）
    const params = new URLSearchParams(q.replace(/\+/g, "%2B"));
    expect(params.get("subject")).toBe("道路種別のご照会（A&B?#1）");
    expect(params.get("body")).toBe("1行目\r\n2行目 100%\r\n3=3+0 #x");
  });
  it("宛先が空なら宛先なしで開く。形の違う宛先は開かない。全角で入れた宛先は半角で読む", () => {
    expect(mailtoUrl({ subject: "a", body: "b" })).toBe("mailto:?subject=a&body=b");
    expect(mailtoUrl({ to: "not-an-address", subject: "a", body: "b" })).toBeNull();
    expect(mailtoUrl({ to: "ｋｅｎｃｈｉｋｕ＠ｃｉｔｙ．ｅｘａｍｐｌｅ．ｊｐ ", subject: "a", body: "b" })).toBe("mailto:kenchiku@city.example.jp?subject=a&body=b");
    expect(mailtoUrl({ to: "a+b&c@example.jp", subject: "", body: "" })).toBe("mailto:a%2Bb%26c@example.jp?subject=&body=");
    expect(cleanEmail("　x@example.jp　")).toBe("x@example.jp");
    expect(isEmail("x@localhost")).toBe(false);
  });
  it("標準の照会文（約900字）の本文も1つの mailto: に入る", () => {
    const text = letterText(inquiryLetter(base));
    const url = mailtoUrl({ to: "a@example.jp", subject: "s", body: text })!;
    expect(decodeURIComponent(url.slice(url.indexOf("&body=") + 6))).toBe(text.replace(/\n/g, "\r\n"));
  });
});

describe("電話・FAX の番号", () => {
  it("ハイフン・全角・長音の区切りを外し、最初の番号だけ読む", () => {
    expect(numberDigits("047-366-7111")).toBe("0473667111");
    expect(numberDigits("０４７－３６６－７１１１")).toBe("0473667111");
    expect(numberDigits("047ー366ー7111")).toBe("0473667111");
    expect(numberDigits("（047）366-7111")).toBe("0473667111");
    expect(numberDigits("029-224-1111（代表・内線3461）")).toBe("0292241111");
    expect(numberDigits("048-242-6344（第1係）/ 048-258-1199（第2係）")).toBe("0482426344");
    expect(numberDigits("なし")).toBe("");
    expect(telUrl("03-1234-5678")).toBe("tel:0312345678");
    expect(telUrl("1234")).toBeNull();
  });
  it("FAX をメールで送る宛先の形：{番号} に数字を入れる。{番号} の無い形・メールの形でないものは断る", () => {
    expect(faxFormatProblem("")).toBeNull();
    expect(faxFormatProblem("{番号}@fax.example.co.jp")).toBeNull();
    expect(faxFormatProblem("fax-{番号}@example.com")).toBeNull();
    expect(faxFormatProblem("｛番号｝＠ｆａｘ．ｅｘａｍｐｌｅ．ｃｏ．ｊｐ")).toBeNull();
    expect(faxFormatProblem("fax@example.co.jp")).toMatch(/\{番号\}/);
    expect(faxFormatProblem("{FAX番号}@example.co.jp")).toMatch(/\{番号\}/);
    expect(faxFormatProblem("{番号}")).toMatch(/メールアドレスの形/);
    expect(faxFormatProblem("{番号}@localhost")).toMatch(/メールアドレスの形/);
    expect(faxFormatProblem(" {番号}@fax.example.jp ")).toBeNull(); // 前後の空白は外して読む
    expect(faxFormatProblem("{番号}@fax example.jp")).toMatch(/メールアドレスの形/); // 途中の空白は断る
    expect(faxMailTo("{番号}@fax.example.co.jp", "０４７－３６６－７１１１")).toEqual({ ok: true, to: "0473667111@fax.example.co.jp" });
    expect(faxMailTo("{番号}@fax.example.co.jp", "047-366")).toMatchObject({ ok: false, reason: expect.stringMatching(/10〜11 桁/) });
    expect(faxMailTo("", "047-366-7111")).toMatchObject({ ok: false });
    expect(faxMailTo("fax@example.co.jp", "047-366-7111")).toMatchObject({ ok: false, reason: expect.stringMatching(/^宛先の形：/) });
  });
});

describe("FAX・メールでは答えない窓口（窓口のデータの注記を読む。D7）", () => {
  const note = (name: string) => MUNICIPALITIES.find((m) => m.name === name)!.contact!.note;
  // 断る・断らないだけを比べる（一部の事柄だけ・郵送は下の it で）
  const fm = (n?: string) => {
    const r = writtenRefusal(n);
    return { fax: r.fax, mail: r.mail };
  };
  it("FAX もメールも断る・FAX だけ・メールだけ", () => {
    expect(fm(note("渋谷区"))).toEqual({ fax: true, mail: true });
    expect(fm(note("平塚市"))).toEqual({ fax: true, mail: false });
    expect(fm(note("文京区"))).toEqual({ fax: false, mail: true });
    expect(fm("FAX・郵送・メールでは答えない")).toEqual({ fax: true, mail: true });
    // 「は、」「ため、」で切れた句は次の句とつなぐ
    expect(fm("県の道路位置図についての電話・FAX・メールでの問い合わせは、まちがいを招くおそれがあるため、原則として断っている。")).toEqual({ fax: true, mail: true });
  });
  it("「窓口のみ」「窓口だけ」「来庁して」「来所して」は、FAX もメールも断ると読む（確かめ直し 6 の 1。前は断らない・片方だけと読んでいた）", () => {
    // 前は断らない
    expect(fm(note("浦安市"))).toEqual({ fax: true, mail: true }); // 道路種別の相談は窓口のみ（電話不可）
    expect(fm(note("大田区"))).toEqual({ fax: true, mail: true }); // 道路相談は窓口のみ（一般の道路相談は12:00〜13:00）
    expect(fm(note("名取市"))).toEqual({ fax: true, mail: true }); // 来所して、窓口に備え付けの…
    expect(fm(note("白石市"))).toEqual({ fax: true, mail: true });
    // 前は FAX だけ・メールだけ
    expect(fm(note("船橋市"))).toEqual({ fax: true, mail: true }); // 道路種別は窓口のみ（電話・FAX不可）
    expect(fm(note("相模原市"))).toEqual({ fax: true, mail: true }); // 道路の扱いは窓口のみ（電話・FAX・郵送不可）
    expect(fm(note("深谷市"))).toEqual({ fax: true, mail: true }); // 電話・メール不可、窓口のみ
    expect(fm(note("西宮市"))).toEqual({ fax: true, mail: true }); // 来庁して、直接窓口で問い合わせる
    expect(fm("道路種別は窓口のみ（電話・FAX不可）")).toEqual({ fax: true, mail: true });
    expect(writtenRefusal(note("相模原市")).post).toBe(false); // 郵送も断る
    // 窓口だけの話でも、証明書の申請と交付のこと・来庁するときの予約のことは読まない
    expect(fm(note("出雲市"))).toEqual({ fax: false, mail: false }); // 申請と交付は窓口だけ
    expect(fm(note("西脇市"))).toEqual({ fax: false, mail: false }); // 来庁しての相談は Web 予約制
    // 同じ注記で FAX を断らずに書いていれば、FAX は断ると読まない
    expect(fm("道路種別は窓口のみ。窓口に来られないときは FAX で受ける")).toEqual({ fax: false, mail: true });
  });
  it("一部の事柄だけ断る窓口は、窓口ごと断るとは読まない。郵送を受ける窓口は post", () => {
    // 墨田区：後退方法や中心線などの詳細だけ（前は FAX もメールも断ると読んでいた）
    expect(writtenRefusal(note("墨田区"))).toMatchObject({ fax: false, mail: false, some: { fax: true, mail: true }, post: false });
    expect(writtenRefusal(note("佐世保市"))).toMatchObject({ fax: false, mail: false, some: { fax: true, mail: true } });
    expect(writtenRefusal(note("久留米市"))).toMatchObject({ fax: false, mail: false, some: { fax: true, mail: false } });
    // 三戸町・五所川原市：FAX・メールは断るが、郵送は受ける（「電話のうえ郵送も可」）
    expect(writtenRefusal(note("三戸町"))).toMatchObject({ fax: true, mail: true, some: null, post: true });
    expect(writtenRefusal(note("五所川原市"))).toMatchObject({ fax: true, mail: true, some: null, post: true });
    // ページの名前の中の「郵送」は読まない
    expect(writtenRefusal("FAX では答えない（市「郵送などによる手続き」）").post).toBe(false);
  });
  it("FAX・メールで受ける・答える窓口、市道の窓口のことを書いた文、注記の無い窓口は断らない", () => {
    expect(fm("道路種別は窓口とFAXで答え、電話では答えない（FAXのときは住宅地図などの位置図を添える）")).toEqual({ fax: false, mail: false });
    expect(fm("道路の確認・相談は、窓口とメール・FAX で受ける（誤解を生じるおそれがあるので、電話では受けない）。")).toEqual({ fax: false, mail: false });
    expect(fm("電話は原則不可。メールは地番・地図・公図を添付、回答まで数日。")).toEqual({ fax: false, mail: false });
    expect(fm("道路種別を電話で答えるかどうかは確かめていない。市道の路線名・幅員は道路総務課（072-724-6748。電話・メールでは答えていない）。")).toEqual({ fax: false, mail: false });
    expect(fm(undefined)).toEqual({ fax: false, mail: false });
  });
  it("全部の窓口：断ると読んだ FAX・メールを、同じ注記の中で「で受ける」「で答える」「で照会」「で送る」とは書いていない", () => {
    const pos = { fax: /(FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ)[^。、（]{0,12}(で|か|に)(受け(る|、)|答え(る|、)|照会|問い合わせる|送る|送れば)/i, mail: /メール[^。、（]{0,12}(で|か|に)(受け(る|、)|答え(る|、)|照会|問い合わせる|送る|送れば)/ };
    let refused = 0;
    for (const m of MUNICIPALITIES)
      for (const c of [m.contact, ...Object.values(m.contactByCode ?? {})]) {
        if (!c?.note) continue;
        const r = writtenRefusal(c.note, deptLabel(m.name, c.dept));
        if (r.fax) expect(c.note, m.name).not.toMatch(pos.fax);
        if (r.mail) expect(c.note, m.name).not.toMatch(pos.mail);
        // 受けるとある方を、窓口ごと断るとは読まない（確かめ直し 5・6 の 10）
        expect(r.fax && r.accept.fax, m.name).toBe(false);
        expect(r.mail && r.accept.mail, m.name).toBe(false);
        if (r.fax || r.mail) refused++;
      }
    // 2026-12-04 の窓口のデータで、断る窓口は 100 を超える（同じ注記の県の窓口を含む）。0 になったら読み方が壊れている
    expect(refused).toBeGreaterThan(50);
  });
  it("照会文のシートの説明：断る窓口は注記を引いて、調査メモを持って行けると言う。片方だけなら、もう一方を先に確かめる", () => {
    const both = inquiryLead("渋谷区 都市整備部 建築課 調査係", { note: "道路種別は電話・FAX・メールでは答えてもらえない。窓口で確認", noPhoneInquiry: true });
    expect(both).toMatchObject({
      memo: true,
      text: "渋谷区 都市整備部 建築課 調査係 あての照会文です。窓口のデータの注記：「道路種別は電話・FAX・メールでは答えてもらえない。窓口で確認」。この窓口は FAX・メールでは答えていないため、送っても答えてもらえないことがあります。窓口へ行くときは、調査メモ（A4。2枚目が窓口での確認メモ）を印刷して持って行けます。",
    });
    expect(both.text).toBe(`渋谷区 都市整備部 建築課 調査係 あての照会文です。${both.refusal}`);
    expect(inquiryLead("平塚市 建築指導課", { note: "道路種別は電話・FAXでは答えてもらえない。窓口で確認", noPhoneInquiry: true }).text).toBe(
      "平塚市 建築指導課 あての照会文です。窓口のデータの注記：「道路種別は電話・FAXでは答えてもらえない。窓口で確認」。FAXでは答えていません。メールで送れるかは、先に公式サイトで確かめてください。",
    );
    expect(inquiryLead("文京区 建築指導課", { note: "電話・メールでは答えてもらえない。", noPhoneInquiry: false }).text).toBe(
      "文京区 建築指導課 あての照会文です。窓口のデータの注記：「電話・メールでは答えてもらえない」。メールでは答えていません。FAXで送れるかは、先に公式サイトか電話で確かめてください。",
    );
    // 断らない窓口は前のまま
    expect(inquiryLead("川越市 建築指導課", { note: "電話は代表" })).toEqual({ memo: false, refusal: "", post: "", text: "川越市 建築指導課 あての照会文です。中身を確かめて、「送る」からメール・FAX で送れます（コピー・印刷もできます）。" });
    expect(inquiryLead("港区 建築課", { noPhoneInquiry: true }).text).toBe("港区 建築課 あての照会文です。中身を確かめて、「送る」からメール・FAX で送れます（コピー・印刷もできます）。この市区町村は電話では答えてもらえません。");
  });
  it("照会文のシートの説明：窓口だけの窓口は「送る」からメール・FAX で送れるとは言わない。一部の事柄だけ・郵送を受ける窓口はそう言う（確かめ直し 6 の 1）", () => {
    const lead = (name: string, dept = `${name} 建築指導課`) => inquiryLead(dept, MUNICIPALITIES.find((m) => m.name === name)!.contact);
    // 浦安市「道路種別の相談は窓口のみ（電話不可）」：前は「「送る」からメール・FAX で送れます」
    for (const name of ["浦安市", "大田区", "船橋市", "相模原市", "深谷市", "西宮市", "名取市"]) {
      const l = lead(name);
      expect(l.memo, name).toBe(true);
      expect(l.text, name).not.toMatch(/送れます|メールで送れるか|FAX で送れるか|FAXで送れるか/);
      expect(l.text, name).toMatch(/この窓口は FAX・メールでは答えていないため/);
    }
    // 墨田区：一部の事柄だけ（窓口ごと断るとは言わない。調査メモのボタンも出さない）
    expect(lead("墨田区")).toMatchObject({
      memo: false,
      text: "墨田区 建築指導課 あての照会文です。窓口のデータの注記：「後退方法や中心線などの詳細は電話・メール・FAXでは答えてもらえない。窓口で確認」。注記に書かれた事柄は、FAX・メールでは答えていません。ほかの事柄をFAX・メールで聞けるかは、先に公式サイトか電話で確かめてください。",
    });
    // 五所川原市・三戸町：FAX・メールは断るが郵送は受ける
    const g = lead("五所川原市");
    expect(g.memo).toBe(true);
    expect(g.post).toBe("注記では、郵送は受けています（郵送できるものと送り方は、先に公式サイトか電話で確かめてください）。");
    expect(g.text).toContain(`送っても答えてもらえないことがあります。${g.post}窓口へ行くときは`);
    expect(lead("相模原市").post).toBe("");
  });
  // 確かめ直し 5・6 の 1・6・10：窓口だけを指す注記に「送れます」と言わない。注記に無い断りを言わない
  const contactOf = (name: string, pref?: string) => {
    const m = MUNICIPALITIES.find((x) => x.name === name && (!pref || x.pref === pref))!;
    return { m, c: m.contact!, dept: deptLabel(m.name, m.contact!.dept) };
  };
  const read = (name: string, pref?: string) => {
    const { c, dept } = contactOf(name, pref);
    return writtenRefusal(c.note, dept);
  };
  const leadOf = (name: string, pref?: string) => {
    const { c, dept } = contactOf(name, pref);
    return inquiryLead(dept, c);
  };
  it("注記が FAX だけ・メールだけで受けると書いている窓口は、その送り方だけを言う（確かめ直し 7。前は「メール・FAX で送れます」）", () => {
    for (const name of ["熊谷市", "前橋市", "岡崎市"]) expect(leadOf(name).text, name).toContain("「送る」からFAX で送れます");
    // 所沢市「メールは地番・地図・公図を添付」・豊田市「…問合せフォーム、メールで」も、メールだけ（確かめ直し 7 の確かめ直し。市のページも窓口とメールだけ）
    for (const name of ["豊川市", "所沢市", "豊田市"]) expect(leadOf(name).text, name).toContain("「送る」からメールで送れます");
    // 両方を受ける・どちらも書いていない注記は前のまま（豊橋市「FAX（…）かメールで」は両方）
    expect(leadOf("一関市").text).toContain("「送る」からメール・FAX で送れます");
    expect(leadOf("豊橋市").text).toContain("「送る」からメール・FAX で送れます");
    // 室蘭市の注記のメールは、接道証明書などの申請書の出し方で、照会の受け方ではない（市のページ）。照会の受け方は書いていないので前のまま
    expect(read("室蘭市").accept).toEqual({ fax: false, mail: false });
    expect(leadOf("室蘭市").text).toContain("「送る」からメール・FAX で送れます");
    expect(inquiryLead("A市 建築課", { note: "道路種別は窓口、FAXで照会できる" }).text).toContain("「送る」からFAX で送れます");
    expect(inquiryLead("A市 建築課", { note: "遠方の人はメールで照会できる" }).text).toContain("「送る」からメールで送れます");
  });
  it("受けると書いた文が送る前に連絡するよう書いていれば、そう言う（四日市市・福島市。確かめ直し 7 の確かめ直し）", () => {
    for (const name of ["四日市市", "福島市"]) {
      const t = leadOf(name).text;
      expect(t, name).toContain("「送る」からFAX で送れます");
      expect(t, name).toContain("注記では、送る前に連絡するよう書かれています。");
    }
    // 窓口へ行く前の予約・連絡（受け方の文ではない）は言わない
    expect(inquiryLead("A市 建築課", { note: "時間のかかる相談は、先に電話で予約する" }).text).not.toContain("送る前に連絡");
    expect(leadOf("一関市").text).not.toContain("送る前に連絡");
  });
  it("「電話などでは答えず窓口で」「電話等では答えない」は、FAX もメールも断ると読む（前は「送れます」）", () => {
    // 大阪府の28市町村・三重県の21市町・豊中市・高槻市・北九州市・東大阪市・県北建設事務所
    for (const [name, pref] of [["柏原市"], ["松原市"], ["いなべ市"], ["志摩市"], ["豊中市"], ["高槻市"], ["北九州市"], ["東大阪市"], ["二本松市"], ["伊達市", "福島県"]]) {
      const r = read(name, pref);
      expect({ fax: r.fax, mail: r.mail }, name).toEqual({ fax: true, mail: true });
      const l = leadOf(name, pref);
      expect(l.memo, name).toBe(true);
      expect(l.text, name).not.toMatch(/送れます/);
    }
    // 北九州市：「道路相談」は郵送でも出せる
    expect(read("北九州市").post).toBe(true);
    expect(fm("道路の取扱いは場所の特定が難しいので、電話などでは答えず窓口で相談する")).toEqual({ fax: true, mail: true });
    expect(fm("行き違いを避けるため、電話などでの問い合わせは原則受け付けていない")).toEqual({ fax: true, mail: true });
    expect(fm("間違いを防ぐため電話ではなく窓口で相談")).toEqual({ fax: false, mail: false });
    // 窓口へ行くか電子申請で・窓口へ行く前に連絡、は窓口だけではない
    expect(fm("電話では誤った敷地の情報を伝えるおそれがあるので、窓口に行くか電子申請で問い合わせる")).toEqual({ fax: false, mail: false });
    expect(fm("道路種別の相談は、窓口へ行く前に、電話で連絡する")).toEqual({ fax: false, mail: false });
  });
  it("電話のことだけを書いて窓口へ行く・窓口で聞くと書いた窓口は、FAX・メールも断るとは言わず、送る前に確かめるよう言う（確かめ直し 5・6 の確かめ直し。前は断ると読んでいた・「送れます」と言っていた）", () => {
    // 中野区「電話ではなく窓口で相談」・刈谷市「電話では答えず、…窓口へ」・富山市「電話では答えず、…窓口で確認」・札幌市「電話での問い合わせは…対応していない。…窓口へ行く」：前は FAX もメールも断る
    // 青森市「来庁して…窓口で聞く（来庁できないときは相談）」：前は FAX もメールも断る
    // 彦根市「「建築指導課の窓口でご相談ください」」・奈良市「図面などを持って行く決まり」：前は「「送る」からメール・FAX で送れます」
    for (const name of ["中野区", "刈谷市", "富山市", "札幌市", "青森市", "彦根市", "奈良市"]) {
      const r = read(name);
      expect({ fax: r.fax, mail: r.mail, counter: r.counter }, name).toEqual({ fax: false, mail: false, counter: true });
      const l = leadOf(name);
      expect(l.text, name).not.toMatch(/送れます|答えていない/);
      expect(l.text, name).toMatch(/FAX・メールで受けるかは、送る前に公式サイト(か電話)?で確かめてください。$/);
    }
    // 「窓口へ行く決まり」「必ず…窓口へ行く」は窓口だけと読む
    expect(fm("道路種別の相談は、資料を持って窓口へ行く決まり")).toEqual({ fax: true, mail: true });
    expect(fm("道路種別の相談は、必ず建築指導課の窓口へ行く")).toEqual({ fax: true, mail: true });
  });
  it("宛先の課に無い役所（県の建設事務所）の「窓口だけで、電話等では答えない」は、宛先の窓口の話として読まない", () => {
    // 田村市（宛先は市の係）：県中建設事務所の図の話
    const r = read("田村市");
    expect({ fax: r.fax, mail: r.mail, some: r.some, counter: r.counter }).toEqual({ fax: false, mail: false, some: null, counter: false });
    expect(leadOf("田村市").text).toMatch(/送れます/);
  });
  it("一部の事柄・場合だけ来庁して確かめる窓口（大分市・八代市・奈良県の土木事務所）は、窓口ごと断るとは読まない（前は「この窓口は FAX・メールでは答えていない」）", () => {
    for (const name of ["大分市", "八代市", "三郷町"]) {
      const r = read(name);
      expect(r, name).toMatchObject({ fax: false, mail: false, some: { fax: true, mail: true, visit: true } });
      const l = leadOf(name);
      expect(l.memo, name).toBe(false);
      expect(l.text, name).toContain("注記に書かれた事柄は、窓口で確かめるよう書かれています。ほかの事柄をFAX・メールで聞けるかは、先に");
      expect(l.text, name).not.toMatch(/送れます|この窓口は FAX・メールでは答えていない/);
    }
  });
  it("断る文と別に、FAX で受けると書いた窓口（長崎県の相談依頼簿・文京区）は、FAX で受ける照会もあると言う（前は長崎県が「この窓口は FAX・メールでは答えていない」）", () => {
    const r = read("壱岐市");
    expect(r).toMatchObject({ fax: false, mail: false, some: { fax: true, mail: true }, accept: { fax: true, mail: false } });
    const l = leadOf("壱岐市");
    expect(l.memo).toBe(false);
    expect(l.text).toContain("注記に書かれた事柄は、FAX・メールでは答えていません。注記では、FAXで受ける照会もあります（受けるものと送り方は、先に");
    expect(l.text).toContain("ほかの事柄をメールで聞けるかは、先に");
    expect(l.text).not.toMatch(/この窓口は FAX・メールでは答えていない/);
    expect(leadOf("文京区").text).toContain("メールでは答えていません。注記では、FAXで受ける照会もあります");
    // 括弧の中の「メールを受ける振興局もある」は、受けるとは読まない
    expect(read("諫早市").accept).toEqual({ fax: true, mail: false });
  });
  it("断るとも受けるとも書かず、窓口で確かめるよう書いた窓口は、「送れます」と言わず送る前に確かめるよう言う（調査メモのボタンは出さない）", () => {
    // 北茨城市：窓口へ行く文を市道の窓口の文と分けた（前は 1 文で、市道の窓口の文として読まれず「送れます」だった。確かめ直し 2026-12-05・2回目）
    for (const name of ["伊勢崎市", "市川市", "尼崎市", "和歌山市", "宮崎市", "鹿児島市", "長野市", "うきは市", "せたな町", "北茨城市"]) {
      const r = read(name);
      expect(r.counter, name).toBe(true);
      const l = leadOf(name);
      expect(l.memo, name).toBe(false);
      expect(l.text, name).not.toMatch(/送れます/);
      expect(l.text, name).toMatch(/FAX・メールで受けるかは、送る前に公式サイト(か電話)?で確かめてください。/);
    }
    // 宮崎市：電話での問い合わせを控えるよう市が求めているので、電話を勧めない（電話では答えないとは書いていないので noPhoneInquiry にはしない）
    expect(leadOf("宮崎市").text).toMatch(/送る前に公式サイトで確かめてください。/);
    expect(leadOf("宮崎市").text).not.toMatch(/電話では答えてもらえません/);
    // 鹿児島市：電話での相談は食い違いが起きることがあるので、できる限り来庁を（市のページ）。電話を勧めない（確かめ直し 2026-12-05・3回目）
    expect(leadOf("鹿児島市").text).toMatch(/送る前に公式サイトで確かめてください。/);
    expect(leadOf("鹿児島市").text).not.toMatch(/電話では答えてもらえません/);
    // 「電話か来庁で相談できる」のように、電話を控えるとは書いていない注記は前のまま（公式サイトか電話で）
    expect(inquiryLead("建築指導課", { note: "道路種別は電話か来庁で相談できる。窓口で確認" }).text).toMatch(/公式サイトか電話で確かめてください。/);
    // 青森県の建築指導課：窓口へ（電話のうえ郵送も可）
    expect(leadOf("十和田市").text).toMatch(/FAX・メールで受けるかは、送る前に.*確かめてください。注記では、郵送は受けています/);
    // FAX・メールで受けるとある窓口は前のまま
    for (const name of ["新潟市", "鳥取市", "大牟田市", "いちき串木野市"]) expect(leadOf(name).text, name).toMatch(/送れます/);
    // 窓口へ行く話でない言い方（窓口の時間・〇〇課が窓口・窓口に問い合わせて）は前のまま
    expect(writtenRefusal("窓口の時間は市のページに見つからなかった。").counter).toBe(false);
    expect(writtenRefusal("建築基準法の道路のことは、区役所 建築課が窓口。").counter).toBe(false);
    expect(writtenRefusal("建築のことは窓口に問い合わせて確かめる。").counter).toBe(false);
    expect(writtenRefusal("道路種別は窓口で確認").counter).toBe(true);
  });
});
