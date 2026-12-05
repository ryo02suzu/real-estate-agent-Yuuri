import { describe, expect, it } from "vitest";
import { NetError, SOURCE } from "../net";
import { LOADING, SLOW } from "./load-state";
import { GeocoderUnavailable, ReverseGeocoderUnavailable } from "../roadmap/geocode";
import { failCause, failText, OFFLINE_SEARCH, OFFLINE_WAIT, ONLINE_AGAIN_SEARCH, searchFailNow, searchFailText, unreadLines, waitText } from "./load-words";

describe("読み込み中の言い方（lib/app/load-words.ts）", () => {
  it("機械が読んでいる間は「読み込み中…」。8 秒たっても届かなければ「（通信が遅いようです）」を添える", () => {
    expect(waitText(LOADING, false)).toBe("読み込み中…");
    expect(waitText(SLOW, false)).toBe("読み込み中…（通信が遅いようです）");
    expect(waitText(SLOW, false, "都市計画のデータを読み込んでいます…")).toBe("都市計画のデータを読み込んでいます…（通信が遅いようです）");
    // 「確認」は人がすることなので、読み込み中には使わない
    expect(waitText(LOADING, false)).not.toContain("確認");
  });

  it("オフラインで待っている間は、そう言う（つながると自動で読み直す）", () => {
    expect(waitText(LOADING, true)).toBe(OFFLINE_WAIT);
    expect(waitText(SLOW, true)).toBe("オフラインです。つながると自動で読み直します");
  });
});

describe("調べられなかったときの一言（住所検索・地図で選んだ地点。M3）", () => {
  it("国土地理院から応答が無いときは、端末がつながっていれば利用者の接続のせいにしない（決めた言い方「国土地理院から応答がありません」）", () => {
    const t = searchFailText(new NetError("noanswer", SOURCE.gsi), true, false);
    expect(t).toBe("国土地理院から応答がありません。少し時間をおいてもう一度調べてください。地図で場所を選んで調べることもできます。");
    expect(t).not.toMatch(/接続を確かめ|通信できません|電波/);
    // 地図で選んだ地点のときは、地図を勧めない
    expect(searchFailText(new NetError("noanswer", SOURCE.gsi), false, false)).toBe("国土地理院から応答がありません。少し時間をおいてもう一度調べてください。");
  });
  it("端末がオフラインのときだけ、つながってからと言う", () => {
    expect(searchFailText(new NetError("offline", SOURCE.gsi), true, false)).toBe("オフラインです。つながってから、もう一度調べてください。");
    expect(searchFailText(new NetError("noanswer", SOURCE.gsi), true, true)).toBe("オフラインです。つながってから、もう一度調べてください。");
  });
  it("オフラインで調べられなかったあと、つながったら「オフラインです」と言わない（読めたとも言わない。確かめ 8 の L5）", () => {
    expect(searchFailNow(OFFLINE_SEARCH, true)).toBe(OFFLINE_SEARCH);
    expect(searchFailNow(OFFLINE_SEARCH, false)).toBe(ONLINE_AGAIN_SEARCH);
    expect(ONLINE_AGAIN_SEARCH).toBe("つながりました。もう一度調べてください。");
    expect(ONLINE_AGAIN_SEARCH).not.toMatch(/オフライン|読み込みました|読めました|出しました/);
    // ほかの失敗・失敗なしはそのまま
    const other = searchFailText(new NetError("noanswer", SOURCE.gsi), true, false);
    expect(searchFailNow(other, false)).toBe(other);
    expect(searchFailNow(other, true)).toBe(other);
    expect(searchFailNow(null, false)).toBeNull();
    expect(searchFailNow(null, true)).toBeNull();
  });
  it("国土地理院が失敗を返したとき・ほかの失敗", () => {
    expect(searchFailText(new GeocoderUnavailable("x"), true, false)).toContain("住所検索（国土地理院）が今つながりにくくなっています");
    expect(searchFailText(new ReverseGeocoderUnavailable("x"), false, false)).toContain("市区町村の判定（国土地理院）が今つながりにくくなっています");
    expect(searchFailText(new NetError("server", SOURCE.store, 503), true, false)).toBe("MICHILU のデータ置き場のサーバーが混んでいます（503）。少し時間をおいてもう一度調べてください。地図で場所を選んで調べることもできます。");
    expect(searchFailText(new TypeError("x"), true, false)).toBe("調べられませんでした。少し時間をおいてもう一度調べてください。地図で場所を選んで調べることもできます。");
  });
});

describe("読めなかったわけ（失敗の種類から）", () => {
  it("種類ごとの言い方。サーバーの失敗を利用者の電波のせいにしない", () => {
    expect(failCause(new NetError("offline", SOURCE.gsi))).toBe("オフラインです。つながると自動で読み直します");
    expect(failCause(new NetError("noanswer", SOURCE.hazard))).toBe("国土交通省（ハザードマップ）から応答がありません");
    expect(failCause(new NetError("server", SOURCE.gsi, 503))).toBe("国土地理院のサーバーが混んでいます（503）");
    expect(failCause(new NetError("gone", SOURCE.store, 404))).toBe("公開データの場所が変わりました（MICHILU の更新待ち）");
    expect(failCause(new NetError("unreadable", SOURCE.store))).toBe("データの形が読めませんでした");
    for (const k of ["server", "noanswer", "gone", "unreadable"] as const) expect(failCause(new NetError(k, SOURCE.gsi, 503))).not.toMatch(/電波|通信のよい所/);
  });

  it("ログインが切れていると言うのは、同じサイトに断られたときだけ（R2・ほかの提供元に断られたときは、効かないことを頼まない。L1）", () => {
    expect(failCause(new NetError("blocked", SOURCE.store, 0, true))).toBe("ログインが切れています。ページを読み込み直してください");
    expect(failCause(new NetError("blocked", SOURCE.store, 401, true))).toBe("ログインが切れています。ページを読み込み直してください");
    // R2（同じ MICHILU のデータ置き場でも、別のサイト）・市のデータ・国土地理院
    expect(failCause(new NetError("blocked", SOURCE.store, 403))).toBe("MICHILU のデータ置き場に断られました（403）");
    expect(failCause(new NetError("blocked", SOURCE.city, 403))).toBe("自治体のデータに断られました（403）");
    expect(failCause(new NetError("blocked", SOURCE.gsi, 401))).toBe("国土地理院に断られました（401）");
    for (const s of [SOURCE.store, SOURCE.city, SOURCE.gsi, SOURCE.hazard]) expect(failCause(new NetError("blocked", s, 403))).not.toMatch(/ログイン|読み込み直/);
  });

  it("「〈何〉を読み込めませんでした。〈わけ〉。」。わけが分からなければ前だけ", () => {
    expect(failText("都市計画のデータ", new NetError("noanswer", SOURCE.store))).toBe("都市計画のデータを読み込めませんでした。MICHILU のデータ置き場から応答がありません。");
    expect(failText("最寄り駅")).toBe("最寄り駅を読み込めませんでした。");
  });
});

describe("コピー・印刷・書類のいちばん上の行", () => {
  it("読み込み中だった項目と読めなかったデータを、作り直し方と一緒に。そろっていれば何も出さない", () => {
    expect(unreadLines({ pending: ["地価"], failed: ["学区", "取引事例"] })).toEqual([
      "読み込み中だった項目：地価（読み込みが終わってから、作り直してください）",
      "読めなかったデータ：学区、取引事例（読み直してから、作り直してください）",
    ]);
    // 項目の名前に「・」が入るので、項目の間は「、」（数と並びが食い違って見えないように。L8）
    expect(unreadLines({ pending: [], failed: ["都市計画・法令", "地価", "最寄り駅"] })).toEqual(["読めなかったデータ：都市計画・法令、地価、最寄り駅（読み直してから、作り直してください）"]);
    expect(unreadLines({ pending: [], failed: [] })).toEqual([]);
  });
});
