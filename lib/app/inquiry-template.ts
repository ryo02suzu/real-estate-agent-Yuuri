// 照会の文面（ひな形）：名前・件名・本文。本文と件名の {{日付}} などの差し込み項目に、アプリが物件ごとに中身を入れる（mergeTemplate）。
// 「標準」は今の照会文（lib/app/inquiry-letter.ts の letterText）と同じ文になるひな形（消せない。複製して直す）。
// 差し込み項目は、照会文を作るときにアプリが持っている値だけ（物件の住所・地番・市区町村・窓口の課・日付・書類の差出人・
// 聞くこと・回答欄）。無い値は作らない。分からない項目（{{部署}} など）は書いたまま残す。
// 送るのは利用者のメール・FAX のアプリ（mailto:・tel:・印刷・共有）。MICHILU のサーバーには送らず、自動では送らない
import { deptLabel } from "../roadmap/dept";
import type { LookupResult } from "../roadmap";
import { registryChiban } from "../roadmap/parcel";
import type { Sender } from "../sender";
import { half } from "./doc";
import { CHIBAN_BLANK, answerLine, askLines, formalChiban, inquiryLetter } from "./inquiry-letter";

/** 差し込み項目（この順で、ひな形の編集画面のチップに並べる） */
export const FIELD_KEYS = ["日付", "宛先", "所在地", "地番", "市区町村", "差出人", "会社名", "担当者", "電話", "メール", "聞くこと", "回答欄"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

/** 差し込み項目の説明（編集画面に出す） */
export const FIELD_NOTE: Record<FieldKey, string> = {
  日付: "照会文を作った日（2026年11月7日の形）",
  宛先: "窓口の課の名前（「御中」は付けない）",
  所在地: "物件の住所（国土地理院が読んだ形）",
  地番: "物件の筆の地番（3556番1 の形）。分からなければ（　）の空欄",
  市区町村: "物件の市区町村",
  差出人: "会社名・担当・電話・メールの行。差出人を入れていなければ記入欄",
  会社名: "書類の差出人の会社名",
  担当者: "書類の差出人の担当者",
  電話: "書類の差出人の電話",
  メール: "書類の差出人のメール",
  聞くこと: "(1)〜(5) の聞くこと（5行）",
  回答欄: "役所の方が書き込むご回答欄（7行）",
};

export const isFieldKey = (s: string): s is FieldKey => (FIELD_KEYS as readonly string[]).includes(s);

/** チップから入れる形 */
export const fieldToken = (k: FieldKey) => `{{${k}}}`;

export type MergeValues = Record<FieldKey, string>;

export type InquiryTemplate = { id: string; name: string; subject: string; body: string };

/** 「標準」の id（自分のひな形の id とは重ならない） */
export const STANDARD_ID = "standard";

/**
 * 標準のひな形。本文は letterText（照会文のシートのコピー・共有・印刷の文）と同じ文になる（lib/app/inquiry-template.test.ts で確かめる）。
 * 照会文の決まった言葉（あいさつ・添付資料・回答欄の見出し）はそのまま、物件ごとに変わる所だけを差し込み項目にした
 */
export const STANDARD_TEMPLATE: InquiryTemplate = {
  id: STANDARD_ID,
  name: "標準",
  subject: "道路種別のご照会（{{所在地}}）",
  body: [
    "道路種別のご照会",
    "",
    "{{日付}}",
    "",
    "{{宛先}} 御中",
    "",
    "{{差出人}}",
    "",
    "いつもお世話になっております。",
    "下記の土地の前面道路について、建築基準法上の道路の種別などをご教示いただきたく、ご照会申し上げます。",
    "お忙しいところ恐れ入りますが、よろしくお願いいたします。",
    "",
    "記",
    "",
    "1. 所在地",
    "　{{所在地}}",
    "　地番：{{地番}}",
    "",
    "2. ご教示いただきたい事項",
    "　{{聞くこと}}",
    "",
    "3. 添付資料",
    "　住宅地図の写し（物件の位置に印）",
    "　公図の写し",
    "",
    "以上",
    "",
    "――――――――――――――――――――",
    "ご回答欄（ご記入のうえ、FAX・メールでご返信いただけますと幸いです）",
    "{{回答欄}}",
  ].join("\n"),
};

/** 照会文を作る材料（物件の画面が持っている値） */
export type InquiryInput = {
  /** 物件の住所（国土地理院が読んだ形） */
  address: string;
  /** 物件の筆の登記の地番（分かっているときだけ） */
  chiban?: string;
  /** 宛先の課（「松戸市 建築指導課」。御中は付けない） */
  dept: string;
  /** 市区町村 */
  city: string;
  sender?: Sender;
  date: Date;
};

type OkResult = Extract<LookupResult, { status: "ok" }>;

/** 宛先の課：分かっていれば道路種別の窓口（市区町村名を頭に。県の出先機関はそのまま）、無ければ建築の担当課 */
export function inquiryDeptOf(result: Pick<OkResult, "municipality" | "contact">): string {
  const m = result.municipality;
  if (!result.contact) return `${m.name} 建築指導の担当課`;
  return deptLabel(m.name, result.contact.dept);
}

/** 物件の画面の値から、照会文の材料を作る（地番は地番で調べた筆か住所の地点の筆。地図で選んだ地点の筆は入れない） */
export function inquiryInputOf(result: Pick<OkResult, "matchedAddress" | "municipality" | "contact" | "parcel" | "picked">, sender: Sender | undefined, date: Date): InquiryInput {
  const p = result.parcel;
  const found = p && !result.picked ? p : undefined;
  return { address: result.matchedAddress, chiban: found ? registryChiban(found.chibanRaw) : undefined, dept: inquiryDeptOf(result), city: result.municipality.name, sender, date };
}

/** 物件を開いていないときの下見の材料（見本の物件。差出人は入れたもの） */
export const sampleInput = (sender: Sender | undefined, date: Date): InquiryInput => ({ address: "〇〇県〇〇市〇〇町1-2-3", chiban: "123-4", dept: "〇〇市 建築指導課", city: "〇〇市", sender, date });

/** 差し込む値と、この物件では空になる項目（地番が分からない・差出人の欄が空など） */
export function inquiryValues(input: InquiryInput): { values: MergeValues; blank: FieldKey[] } {
  const l = inquiryLetter(input);
  const s = input.sender;
  const values: MergeValues = {
    日付: l.date,
    宛先: input.dept,
    所在地: half(input.address),
    地番: input.chiban ? formalChiban(input.chiban) : CHIBAN_BLANK,
    市区町村: input.city,
    差出人: l.from.join("\n"),
    会社名: s?.company ?? "",
    担当者: s?.person ?? "",
    電話: s?.phone ?? "",
    メール: s?.email ?? "",
    聞くこと: askLines().join("\n"),
    回答欄: l.answer.map(answerLine).join("\n"),
  };
  const blank = FIELD_KEYS.filter((k) => values[k] === "" || (k === "地番" && !input.chiban) || (k === "差出人" && l.blankFrom));
  return { values, blank };
}

/** {{名前}}。全角の ｛｛ ｝｝ と、中の前後の空白も受ける */
const TOKEN = /[{｛]{2}[ 　]*([^{}｛｝\n]+?)[ 　]*[}｝]{2}/g;

export type Merged = {
  text: string;
  /** 差し込みの項目に無い名前（書いたまま残した形。「{{部署}}」） */
  unknown: string[];
  /** 使った差し込み項目 */
  used: FieldKey[];
};

/**
 * ひな形に値を入れる。値は1回だけ入れる（入れた値の中の {{…}} は読み直さない）。複数行の値（差出人・聞くこと・回答欄）は、
 * 項目を書いた行の頭の字下げ（空白・全角の空白）を2行目からもそろえる（「　{{聞くこと}}」→ 5行とも「　(1) …」）
 */
export function mergeTemplate(text: string, values: MergeValues): Merged {
  const unknown: string[] = [];
  const used: FieldKey[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out = lines.map((line) => {
    const indent = /^[ \t　]*/.exec(line)?.[0] ?? "";
    return line.replace(TOKEN, (whole: string, name: string) => {
      if (!isFieldKey(name)) {
        if (!unknown.includes(whole)) unknown.push(whole);
        return whole;
      }
      if (!used.includes(name)) used.push(name);
      return values[name].split("\n").join(`\n${indent}`);
    });
  });
  return { text: out.join("\n"), unknown, used };
}

/** 件名に入れる（件名は1行。複数行の項目は空白でつなぐ） */
export function mergeSubject(subject: string, values: MergeValues): Merged {
  const m = mergeTemplate(subject, values);
  return { ...m, text: m.text.replace(/[ \t　]*\n[ \t　]*/g, " ").trim() };
}

/** 文を、差し込み項目（知っている名前・知らない名前）とそれ以外に分ける（編集画面で項目を目立たせる） */
export function tokenParts(text: string): { text: string; field?: FieldKey; unknown?: true }[] {
  const out: { text: string; field?: FieldKey; unknown?: true }[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push(isFieldKey(m[1]) ? { text: m[0], field: m[1] } : { text: m[0], unknown: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** 書いてある差し込み項目のうち、項目に無い名前（入力中の編集画面で知らせる） */
export const unknownTokens = (...texts: string[]): string[] => [...new Set(texts.flatMap((t) => [...t.matchAll(TOKEN)].filter((m) => !isFieldKey(m[1])).map((m) => m[0])))];

/** 全角の英数字・記号（！〜～）と全角の空白を半角に（メールアドレス・番号は半角で読む） */
export const toHalfAscii = (s: string) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, " ");

/** メールアドレスの形（HTML の type="email" と同じ決まり。ドメインに「.」が1つ以上） */
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
export const isEmail = (s: string) => s.length <= 254 && EMAIL.test(s);
/** 入れたメールアドレスを読む形（全角を半角に、前後の空白を外す） */
export const cleanEmail = (s: string) => toHalfAscii(s).trim();

/** 番号の区切り（ハイフン・長音・ダッシュ・空白・かっこ） */
const SEP = "\\s\\-‐‑‒–—―−ー()";
const NUMBER_RUN = new RegExp(`\\d[\\d${SEP}]*\\d`);
/**
 * 電話・FAX 番号の数字だけ（全角は半角に、ハイフン・空白・かっこは外す）。最初の番号だけを読む
 * （「029-224-1111（代表・内線3461）」→ 0292241111。内線の数字はつなげない）
 */
export function numberDigits(s: string): string {
  const m = NUMBER_RUN.exec(toHalfAscii(s));
  return m ? m[0].replace(/\D/g, "") : "";
}
/** 国内の電話・FAX 番号の形（0 から始まる 10〜11 桁） */
export const isPhoneDigits = (d: string) => /^0\d{9,10}$/.test(d);

/** 電話をかける tel:（番号が読めなければ null） */
export function telUrl(phone: string): string | null {
  const d = numberDigits(phone);
  return isPhoneDigits(d) ? `tel:${d}` : null;
}

/** 件名・本文の % 符号化（UTF-8。改行は CRLF の %0D%0A。& ? # % = + と空白も符号化する） */
const encodeField = (s: string) => encodeURIComponent(s.replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n"));
/** 宛先の % 符号化（@ の前後を分けて符号化する。@ はそのまま） */
function encodeAddress(a: string): string {
  const at = a.lastIndexOf("@");
  return `${encodeURIComponent(a.slice(0, at))}@${encodeURIComponent(a.slice(at + 1))}`;
}

/**
 * メールのアプリを開く mailto:（RFC 6068）。宛先が空なら宛先なしで開く（宛先は利用者が入れる）。
 * 宛先が入っていてメールアドレスの形でなければ null
 */
export function mailtoUrl({ to = "", subject, body }: { to?: string; subject: string; body: string }): string | null {
  const addr = cleanEmail(to);
  if (addr && !isEmail(addr)) return null;
  return `mailto:${addr ? encodeAddress(addr) : ""}?subject=${encodeField(subject)}&body=${encodeField(body)}`;
}

/** FAX をメールで送るサービスの宛先の形に入れる所 */
export const FAX_TOKEN = "{番号}";

/** 宛先の形を読む形（全角を半角に、前後の空白を外す。全角の ｛番号｝ も {番号} になる。途中の空白はメールの形でないので断る） */
export const cleanFaxFormat = (s: string) => toHalfAscii(s).trim();

/** 宛先の形の問題（空＝使わない は問題なし） */
export function faxFormatProblem(format: string): string | null {
  const f = cleanFaxFormat(format);
  if (!f) return null;
  if (!f.includes(FAX_TOKEN)) return "{番号}（FAX 番号が入る所）を入れてください";
  if (!isEmail(f.split(FAX_TOKEN).join("0312345678"))) return "メールアドレスの形になっていません（{番号} の所に FAX 番号が入ります）";
  return null;
}

/** FAX をメールで送るときの宛先（宛先の形の {番号} に、FAX 番号の数字を入れる） */
export function faxMailTo(format: string, fax: string): { ok: true; to: string } | { ok: false; reason: string } {
  const f = cleanFaxFormat(format);
  if (!f) return { ok: false, reason: "FAX をメールで送るサービスの宛先の形が入っていません" };
  const problem = faxFormatProblem(f);
  if (problem) return { ok: false, reason: `宛先の形：${problem}` };
  const d = numberDigits(fax);
  if (!isPhoneDigits(d)) return { ok: false, reason: "FAX 番号を、0 から始まる 10〜11 桁で入れてください（ハイフンはあってもかまいません）" };
  return { ok: true, to: f.split(FAX_TOKEN).join(d) };
}

/** FAX の言い方（窓口のデータの注記） */
const FAX_WORD = /FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ/i;
/** メールの言い方（電子メール・メールなど） */
const MAIL_WORD = /メール/;
/** 断る言い方（答えない・受け付けていない・応じない・不可・断っている・答えず・対応していない など） */
const REFUSE_WORD = /答えない|答えてもらえない|答えていない|一切答え|答えず|回答していない|回答しない|回答せず|受け付けていない|受け付けない|受けていない|受けない|応じていない|応じない|対応していない|対応しない|不可|断って|断る/;
/** 「電話など」「電話等」：断る言い方の前にあれば、電話だけでなく FAX・メールの照会も断ると読む（「電話などでは答えず窓口で相談する」。確かめ直し 5・6 の 1） */
const PHONE_ETC = /電話(など|等)/;

/**
 * 窓口へ行くことだけを書いた言い方（「窓口のみ」「窓口だけ」「来庁して」「来所して」「必ず…窓口へ行く」「窓口へ行く決まり」）。
 * 書いて送る照会（FAX・メール）も受けないと読む。
 * 「来庁しての相談は予約制」は来庁するときの決まり、「窓口へ行くか電子申請で」「窓口へ行くときは」「窓口へ行く前に」は窓口だけとは言っていないので読まない。
 * 「窓口へ行く」「電話では答えず、…窓口へ」「電話ではなく窓口で」は電話のことしか言っていないので、FAX・メールも断るとは読まず、
 * 窓口で確かめる窓口（counter：「FAX・メールで受けるかは、送る前に…確かめてください」）と読む（確かめ直し 5・6 の確かめ直し。前は断ると読んでいた）
 */
const IN_PERSON = /窓口のみ|窓口だけ|来庁して(?!の)|来所して(?!の)|必ず[^。、]{0,12}窓口(へ|に)行|窓口(へ|に)行(く|って)(?=[^。]*決まり)/;
/** 窓口へ行くことだけを書いた文が、照会・相談の話か（「申請と交付は窓口だけ」のような証明書の手続きの話は読まない） */
const ASKING = /種別|扱い|相談|問い合わせ|質問|照会|聞く|確か/;
/** 来られないときのことも書いた言い方（青森市「来庁できないときは相談」）。注記に FAX・メールの話が無ければ、窓口ごと断るとは読まず、窓口で確かめる窓口（counter）と読む（確かめ直し 5・6 の確かめ直し） */
const VISIT_EXCEPT = /来庁でき(ない|なけれ)|来所でき(ない|なけれ)|来られない/;
/** 断るのが注記に書かれた一部の事柄だけと分かる言い方（「後退方法や中心線などの詳細は」「指定道路図がまだ無い道路は」） */
const SOME_ONLY = /詳細|後退|中心線|地図に出ていない|塗られていない|まだ無い/;
/**
 * 窓口へ行くことだけを書いた文が、一部の事柄・場合だけの話と分かる言い方（「取引など…のときは、来庁して」「指定道路調書の内容の問い合わせは、来庁して」
 * 「…道路法の道路でない道は、窓口へ行って」）。窓口ごと断るとは読まず、一部の事柄だけ窓口で確かめる窓口と読む（確かめ直し 5・6 の 6）
 */
const VISIT_SOME = new RegExp(`${SOME_ONLY.source}|ときは|とき、|場合は|でない道|調書`);
/**
 * 照会を窓口で確かめる・相談するよう書いた文（「窓口で確認」「窓口へ」「来庁」）。断るとも受けるとも書いていなければ、照会文のシートでは
 * 「送れます」とは言わず、送る前に FAX・メールで受けるかを確かめるよう言う。「窓口に問い合わせて」（担当の課に聞く）、
 * 「窓口の時間」「窓口は〇階」「〇〇課が窓口」は、窓口へ行く話ではないので読まない
 */
const COUNTER = /窓口(で|か|と|に(?!問い合わせ|問合せ)|の(PC|端末|閲覧|モニター|パソコン))|カウンター/;
/** 窓口へ行く言い方（「窓口へ」「道路種別は窓口（…持参）」「来庁」）。照会の話かは、すぐ前の文でもよい（長野市「道路種別は…電話では答えない。窓口へ」） */
const COUNTER_GO = /窓口へ|(?<![がの])窓口(（|$)|来庁|来所|持って行(く|って)/;
const COUNTER_ASKING = /種別|種類|扱い|相談|問い合わせ|問合せ|質問|照会|聞く|聞い|確か|確認|たずね|尋ね|調べ|判定|判断|案内|回答|答え|分から|閲覧|見る|見られ|見て/;
/** FAX・メールで受ける・送る・答えると書いた言い方（「FAX で先に送り」「メールか FAX で受けている」「FAX やメールでの照会にも答える」）。は・、をまたがない */
const ACCEPT_VERB = /(FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ|メール)([^。、は]{0,25}?)(送る|送り|送って|送れ|受けて|受ける|受け[、。]|受け付けて|受け付ける|答える|答えて|応じる|照会(?!は)|問い合わせる|問い合わせて|相談する|相談して|でき|出す|出して)/;
/** 「FAX すれば…答える」「（FAX などで確かめるときは）…地図と計画図を送る」（文の中で、FAX・メールのあとに送る・する。断る・控える文は除く） */
const ACCEPT_SEND = /(FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ|メール)(\s?(する|すれば|して)|[^。]*?送(る|り|って|れば))/;
/** 窓口と並べて書いた受け方（「窓口・FAX・メールで」「窓口かFAXで」「FAX か、窓口」） */
const ACCEPT_ALT = /窓口(?:[・、とか]|または)([^。でにをは]{0,40})/;
const ACCEPT_REV = /(FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ|メール)[^。、]{0,4}か、?\s*窓口/;
/** 「メールは地番・地図・公図を添付」（所沢市。確かめ直し 7） */
const ACCEPT_TOPIC = /(FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ|メール)は[^。、]{0,20}(添付|送る|送って|送り)/;
/** 文の終わりの「…問合せフォーム、メールで」（豊田市）・「FAX かメールで」（豊橋市）。並べた送り方を全部読む（確かめ直し 7） */
const ACCEPT_END = /(?:(?:FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ|メール)\s?(?:か|・|、|や|または)\s?)*(?:FAX|ＦＡＸ|ファクス|ファックス|ファクシミリ|メール)で$/;
/** 証明書・図の写しの申請の文（「申請書を窓口かメールなどで出す」室蘭市）。照会の受け方ではないので、受け方として読まない（確かめ直し 7） */
const APPLY = /申請書|証明書|交付/;
/** 送る前に連絡するよう書いた言い方（「先に連絡してから…送る」四日市市・「必ず先に連絡してから…FAX すれば」福島市） */
const CALL_FIRST = /(先に|事前に|あらかじめ|前もって)(ご)?(連絡|電話)/;
/**
 * 電話での問い合わせを控えるよう市が求めていると書いた注記（宮崎市「来庁・電話・ファックス・Eメールでの問い合わせは、できるだけ遠慮するよう市が求めている」）。
 * 電話での相談は食い違いが起きることがあるので来庁を、と書いた注記も（鹿児島市。市のページ「電話でのご相談は、齟齬が生じる可能性がありますので、
 * できる限りご来庁いただくようお願いします」。確かめ直し 2026-12-05・3回目）。
 * 照会文のシートで「公式サイトか電話で確かめて」と電話を勧めない。noPhoneInquiry（電話では答えない）とは違い、断るとは書いていないので、
 * ほかの画面の「電話では答えてもらえません。窓口で確認」は出さない（確かめ直し 2026-12-05・2回目）
 */
const PHONE_REFRAIN = /電話[^。]*(遠慮|食い違い|齟齬)/;
/** 別の役所（県の建設事務所・土木事務所・振興局）の名前。宛先の課に無い役所の話の文は、宛先の窓口の話ではないので読まない */
const OFFICE = /[一-龥]{1,6}(建設事務所|土木事務所|振興局)/g;

export type WrittenRefusal = {
  /** 道路種別などの照会を FAX では受けない */
  fax: boolean;
  /** 同じく、メールでは受けない */
  mail: boolean;
  /**
   * 注記に書かれた一部の事柄（「後退方法や中心線などの詳細」など）だけ、FAX・メールでは答えない（fax・mail は false のまま）。
   * visit：一部の事柄だけ「来庁して窓口で確かめる」と書いてある（断るとは書いていない。大分市・八代市）
   */
  some: { fax: boolean; mail: boolean; visit?: true } | null;
  /** 注記に、郵送で受けると書いてある（「電話のうえ郵送も可」「窓口・郵送・電子申請」。郵送を断る句は除く） */
  post: boolean;
  /** 注記に、FAX・メールで受ける・送ると書いてある（「相談依頼簿を FAX で先に送り」「来庁できなければ FAX に…送る」「窓口・FAX で照会」） */
  accept: { fax: boolean; mail: boolean };
  /** 照会を窓口で確かめる・相談するよう書いてあるが、FAX・メールで受けるとも断るとも書いていない（照会文のシートでは、送る前に確かめるよう言う） */
  counter: boolean;
  /** FAX・メールで受けると書いた文が、送る前に連絡するよう書いている（四日市市・福島市。照会文のシートでそう言う。確かめ直し 7） */
  call?: true;
};

/** 文を「、」で句に分ける（「は、」「ため、」「ので、」で切れた句は次の句とつなぐ） */
function clausesOf(sentence: string): string[] {
  const clauses: string[] = [];
  for (const c of sentence.split("、")) {
    const last = clauses.length - 1;
    if (last >= 0 && /(は|ため|ので)$/.test(clauses[last])) clauses[last] += `、${c}`;
    else clauses.push(c);
  }
  return clauses;
}

/** 括弧（入れ子も）と「」の中を除いた字（受け方の言い方・窓口の話を読むとき。番号やページの名前の中の字は読まない） */
function bare(s: string): string {
  let t = s.replace(/「[^」]*」/g, "");
  for (let i = 0; i < 4 && /（[^（）]*）|\([^()]*\)/.test(t); i++) t = t.replace(/（[^（）]*）|\([^()]*\)/g, "");
  return t;
}

/**
 * 窓口のデータの注記（Contact.note）から、道路種別などの照会を FAX・メールでは受けない窓口かを読む（D7）。文（。と（ ）で切る）の中を
 * 「、」で分けた句ごとに、断る言い方（答えない・応じない・不可・断っている・答えず など）の前に FAX・メールの言い方がある句だけを、断ると読む。
 * 断る言い方の前に「電話など」「電話等」があれば、FAX もメールも断ると読む（「電話などでは答えず窓口で相談する」。確かめ直し 5・6 の 1）。
 * 「は、」「ため、」「ので、」で切れた句は次の句とつなぐ（「…メールでの問い合わせは、…おそれがあるため、原則として断っている」）。
 * 「窓口とFAXで答え、電話では答えない」「メール・FAX で受ける（…電話では受けない）」は断らない。市道の路線名・幅員の窓口（道路管理の課）
 * のことを書いた文（括弧の外の「。」まで）と、宛先の課（dept）に無い役所（県の建設事務所など）の話の文は、照会文の宛先の話ではないので読まない。
 * 「道路種別は窓口のみ」「来庁して窓口で聞く」「窓口へ行く」「電話では答えず、…窓口へ」のように窓口へ行くことだけを書いた照会・相談の文は、
 * FAX もメールも受けないと読む（同じ注記で、断らずに FAX・メールのことを書いている句があれば、その方は読まない。確かめ直し 6 の 1）。
 * その文が「取引など…のときは」「指定道路調書の内容の問い合わせは」のように一部の事柄・場合だけの話なら、窓口ごと断るとは読まず some（visit）に入れる。
 * 断る文が「後退方法や中心線などの詳細は」のように一部の事柄だけの話なら、窓口ごと断るとは読まず some に入れる。
 * 同じ注記で、断ると読んだ FAX・メールで受ける・送るとも書いていれば（長崎県「県の道路位置図についての…FAX・メールでの問い合わせは…断っている」と
 * 「相談依頼簿を…FAX で先に送り」）、断るのはその文の事柄だけと読み、some に入れて accept に書く。
 * 断るとも受けるとも書かず、照会を窓口で確かめる・相談するよう書いた窓口は counter。
 * 読めない言い方は断らないと読む（照会文のシートの説明が今までのままになるだけ。注記の字はそのまま見せる）。法令の判断ではなく、注記の字を読むだけ
 */
export function writtenRefusal(note?: string, dept?: string): WrittenRefusal {
  const out: WrittenRefusal = { fax: false, mail: false, some: null, post: false, accept: { fax: false, mail: false }, counter: false };
  if (!note) return out;
  // 括弧の外の「。」で文に分ける（括弧の中の「。」では切らない）
  const top: string[] = [""];
  let depth = 0;
  for (const ch of note) {
    if (ch === "（" || ch === "(") depth++;
    else if ((ch === "）" || ch === ")") && depth > 0) depth--;
    if (ch === "。" && depth === 0) top.push("");
    else top[top.length - 1] += ch;
  }
  const some = { fax: false, mail: false };
  const visit = { fax: false, mail: false };
  // FAX・メールのことを、断らずに書いている句があるか（「来庁できなければ FAX に…送る」「FAX は役場の番号」）
  const named = { fax: false, mail: false };
  let inPerson = false;
  let counter = false;
  // 宛先の課に無い役所の名前が出てくる文（「県の指定道路図の内容の確認…は県中建設事務所 建築住宅課（…窓口だけで、電話等では答えない）」）
  const otherOffice = (t: string) => !!dept && [...t.matchAll(OFFICE)].some((m) => !dept.includes(m[0]));
  const asking = (t?: string) => !!t && ASKING.test(t.replace(/「[^」]*」/g, ""));
  const tops = top.filter((t) => !/市道|認定道路/.test(t) && !otherOffice(t));
  for (const [i, t] of tops.entries()) {
    const b = bare(t);
    // 照会の話か：その文か、すぐ前の文（札幌市「電話での問い合わせは…対応していない。…資料を持って、窓口へ行く」）
    if (IN_PERSON.test(t) && (asking(t) || asking(tops[i - 1]))) {
      if (VISIT_SOME.test(t)) visit.fax = visit.mail = true;
      // 来られないときの受け方を FAX・メールで書いていれば、下の読み方（受ける・断る）に任せる
      else if (VISIT_EXCEPT.test(note) && !FAX_WORD.test(note) && !MAIL_WORD.test(note)) counter = true;
      else inPerson = true;
    }
    // 照会の話か：その文か、窓口へ行く言い方ならすぐ前の文でもよい
    // 「」の中はページの名前のことが多いので読まない。「…ください」で終わる「」は市の文の引用なので読む（彦根市「建築指導課の窓口でご相談ください」）
    const q = (x?: string) => (x ?? "").replace(/「(?![^」]*ください」)[^」]*」/g, "");
    if ((COUNTER.test(q(t)) || COUNTER_GO.test(q(t))) && COUNTER_ASKING.test(q(t))) counter = true;
    else if (COUNTER_GO.test(q(t)) && COUNTER_ASKING.test(q(tops[i - 1]))) counter = true;
    // 受ける・送ると書いた言い方（括弧と「」の中は読まない）。証明書などの申請の文は、照会の受け方ではないので読まない
    const was = { ...out.accept };
    if (APPLY.test(b) && !asking(b)) {
      // 読まない
    } else {
      if (ACCEPT_ALT.test(b)) {
        const seg = b.match(ACCEPT_ALT)![1];
        if (FAX_WORD.test(seg)) out.accept.fax = true;
        if (MAIL_WORD.test(seg)) out.accept.mail = true;
      }
      const rev = b.match(ACCEPT_REV);
      if (rev) out.accept[MAIL_WORD.test(rev[1]) ? "mail" : "fax"] = true;
      const send = REFUSE_WORD.test(b) || /控え|(FAX|ＦＡＸ|ファクス|ファックス|メール)[^。、]{0,4}が難し/.test(b) ? null : b.match(ACCEPT_SEND);
      if (send) out.accept[MAIL_WORD.test(send[1]) ? "mail" : "fax"] = true;
      const topic = REFUSE_WORD.test(b) ? null : b.match(ACCEPT_TOPIC);
      if (topic) out.accept[MAIL_WORD.test(topic[1]) ? "mail" : "fax"] = true;
      const end = REFUSE_WORD.test(b) ? null : b.trim().match(ACCEPT_END);
      if (end && FAX_WORD.test(end[0])) out.accept.fax = true;
      if (end && MAIL_WORD.test(end[0])) out.accept.mail = true;
      for (const c of clausesOf(b)) {
        const acc = REFUSE_WORD.test(c) ? null : c.match(ACCEPT_VERB);
        if (!acc) continue;
        if (FAX_WORD.test(acc[1] + acc[2])) out.accept.fax = true;
        if (MAIL_WORD.test(acc[1] + acc[2])) out.accept.mail = true;
      }
    }
    if ((out.accept.fax !== was.fax || out.accept.mail !== was.mail) && CALL_FIRST.test(b)) out.call = true;
    const limited = SOME_ONLY.test(t);
    for (const sentence of t.split(/[。（）()]/)) {
      for (const c of clausesOf(sentence)) {
        // 「郵送も可」「窓口・郵送・電子申請」（ページの名前「…」の中の字は読まない）
        const plain = c.replace(/「[^」]*」/g, "");
        const at = c.search(REFUSE_WORD);
        if (at < 0) {
          if (/郵送/.test(plain)) out.post = true;
          if (FAX_WORD.test(c)) named.fax = true;
          if (MAIL_WORD.test(c)) named.mail = true;
          continue;
        }
        const before = c.slice(0, at);
        const to = limited ? some : out;
        const etc = PHONE_ETC.test(before);
        if (etc || FAX_WORD.test(before)) to.fax = true;
        if (etc || MAIL_WORD.test(before)) to.mail = true;
      }
    }
  }
  if (inPerson) {
    if (!named.fax) out.fax = true;
    if (!named.mail) out.mail = true;
  }
  // 断ると読んだ方を、同じ注記で受ける・送るとも書いていれば、断るのは断る文に書かれた事柄だけ（長崎県「県の道路位置図についての」と
  // 相談依頼簿の FAX）。同じ文で断るもう一方も、その事柄だけと読む
  if ((out.fax && out.accept.fax) || (out.mail && out.accept.mail)) {
    some.fax ||= out.fax;
    some.mail ||= out.mail;
    out.fax = out.mail = false;
  }
  // 窓口ごと断る方に入ったものは、一部の事柄だけの方には書かない
  const rest = { fax: some.fax && !out.fax, mail: some.mail && !out.mail };
  const restVisit = { fax: visit.fax && !out.fax && !named.fax, mail: visit.mail && !out.mail && !named.mail };
  if (rest.fax || rest.mail) out.some = rest;
  else if (restVisit.fax || restVisit.mail) out.some = { ...restVisit, visit: true };
  // 断るとも受けるとも書いていない、窓口で確かめるよう書いた窓口
  out.counter = counter && !out.fax && !out.mail && !out.some && !out.accept.fax && !out.accept.mail;
  return out;
}

/**
 * 照会文のシート・PC の書類の照会文の上の説明（D7）。窓口のデータの注記で FAX・メールを断る窓口は、注記をそのまま引いて、
 * 送っても答えてもらえないことがあると書き、調査メモ（2枚目が窓口での確認メモ）を持って行けることを言う（memo：「調査メモを開く」を出す）。
 * FAX だけ・メールだけを断る窓口は、もう一方で送れるかを先に確かめるよう言う（電話で答えない窓口は「公式サイトで」だけ）。
 * 一部の事柄だけ断る窓口（墨田区の「後退方法や中心線などの詳細は」）・一部の事柄だけ来庁して確かめる窓口（大分市・八代市）は、注記を引いて、
 * それ以外を送れるかを先に確かめるよう言う。注記に FAX・メールで受けるとある窓口は、そう言う（長崎県の相談依頼簿の FAX）。
 * 断るとも受けるとも書かず、窓口で確かめるよう書いた窓口（counter）は、「送れます」とは言わず、注記を引いて送る前に確かめるよう言う（確かめ直し 5・6 の 1）。
 * 注記に郵送で受けるとある窓口は、そう言う（post。問い合わせ先のカードも同じ文。確かめ直し 6 の 1）。
 * 注記に何も書いていない窓口は前のまま。refusal：注記を引く窓口のときの、宛先の後ろの文（PC の書類の照会文の上の説明・問い合わせ先のカードに使う。
 * 前のままの窓口は空）
 */
export function inquiryLead(dept: string, contact?: { note?: string; noPhoneInquiry?: boolean }): { text: string; memo: boolean; refusal: string; post: string } {
  const r = writtenRefusal(contact?.note, dept);
  const head = `${dept} あての照会文です。`;
  if (!r.fax && !r.mail && !r.some && !r.counter) {
    // 注記が FAX だけ・メールだけで受けると書いている窓口は、その送り方だけを言う（熊谷市「窓口、FAX…で照会」・豊川市「遠方はメールで照会」。確かめ直し 7）
    const by = r.accept.fax && !r.accept.mail ? "FAX で" : r.accept.mail && !r.accept.fax ? "メールで" : "メール・FAX で";
    // 受けると書いた文が、送る前に連絡するよう書いていれば、そう言う（四日市市「先に連絡してから…送る」・福島市「必ず先に連絡してから…FAX」。確かめ直し 7）
    const call = r.call ? "注記では、送る前に連絡するよう書かれています。" : "";
    return { text: `${head}中身を確かめて、「送る」から${by}送れます（コピー・印刷もできます）。${call}${contact?.noPhoneInquiry ? "この市区町村は電話では答えてもらえません。" : ""}`, memo: false, refusal: "", post: "" };
  }
  const quote = `窓口のデータの注記：「${contact!.note!.trim().replace(/[。．]$/, "")}」。`;
  const where = contact?.noPhoneInquiry || PHONE_REFRAIN.test(contact?.note ?? "") ? "公式サイトで" : "公式サイトか電話で";
  const post = r.post ? `注記では、郵送は受けています（郵送できるものと送り方は、先に${where}確かめてください）。` : "";
  const ch = (x: { fax: boolean; mail: boolean }) => (x.fax && x.mail ? "FAX・メール" : x.fax ? "FAX" : "メール");
  // 注記に FAX・メールで受けるとある方（断ると読んだ方は除く）
  const acc = { fax: r.accept.fax && !r.fax, mail: r.accept.mail && !r.mail };
  const accepted = acc.fax || acc.mail ? `注記では、${ch(acc)}で受ける照会もあります（受けるものと送り方は、先に${where}確かめてください）。` : "";
  let refusal: string;
  if (r.fax && r.mail)
    refusal = `${quote}この窓口は FAX・メールでは答えていないため、送っても答えてもらえないことがあります。${post}窓口へ行くときは、調査メモ（A4。2枚目が窓口での確認メモ）を印刷して持って行けます。`;
  else if (r.fax || r.mail) {
    const other = r.fax ? "mail" : "fax";
    refusal = `${quote}${r.fax ? "FAX" : "メール"}では答えていません。${acc[other] ? accepted : `${other === "mail" ? "メール" : "FAX"}で送れるかは、先に${where}確かめてください。`}${post}`;
  } else if (r.some) {
    // ほかの事柄を聞けるかを確かめる方（受けるとある方は除く）
    const rest = { fax: r.some.fax && !acc.fax, mail: r.some.mail && !acc.mail };
    refusal = `${quote}注記に書かれた事柄は、${r.some.visit ? "窓口で確かめるよう書かれています" : `${ch(r.some)}では答えていません`}。${accepted}${rest.fax || rest.mail ? `ほかの事柄を${ch(rest)}で聞けるかは、先に${where}確かめてください。` : ""}${post}`;
  } else refusal = `${quote}FAX・メールで受けるかは、送る前に${where}確かめてください。${post}`;
  return { text: head + refusal, memo: r.fax && r.mail, refusal, post };
}
