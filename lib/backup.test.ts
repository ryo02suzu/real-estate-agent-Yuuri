import { beforeEach, describe, expect, it } from "vitest";
import { bundleSummary, importBundle, makeBundle } from "./backup";
import { toggleDone } from "./checklist";
import { loadFavorites, toggleFavorite } from "./favorites";
import { addHistory, loadHistory } from "./history";
import { loadRecords, writeRecord } from "./records";
import { loadSender, saveSender } from "./sender";
import { exportInquiryBook, loadInquirySettings, saveInquirySettings, saveInquiryTo } from "./inquiry-store";
import { exportPlaces, rememberPlace } from "./app/picked-places";
import { clearLotOk, exportLotOk, setLotOk } from "./app/lot-ok";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
  clearLotOk();
});

describe("書き出しと読み込み", () => {
  it("書き出した中身を確かめてから、足すだけで読み込める", () => {
    addHistory({ address: "東京都渋谷区神南一丁目19番11号", city: "渋谷区", coverage: "full", at: 1000, pid: "a:x" });
    toggleFavorite({ address: "東京都渋谷区神南一丁目19番11号", city: "渋谷区", coverage: "full", at: 1000 });
    writeRecord("a:x", "東京都渋谷区神南一丁目19番11号", "road", "kind", { done: true, method: "公式サイト" });
    toggleDone("35.66000,139.70000", "road");
    const text = JSON.stringify(makeBundle(new Date("2026-10-25T00:00:00Z")));
    const s = bundleSummary(text);
    expect(s).toMatchObject({ ok: true, history: 1, favorites: 1, records: 1, first: ["東京都渋谷区神南一丁目19番11号"] });

    // 別の端末（空）に読み込む（筆の記録は、保存できない端末用の「開いている間だけ」の分も空にする）
    store.clear();
    clearLotOk();
    const r = importBundle(text);
    expect(r.added).toEqual({ history: 1, favorites: 1, records: 1, checklist: 1, other: 0 });
    expect(loadHistory()).toHaveLength(1);
    expect(loadFavorites()).toHaveLength(1);
    expect(loadRecords("a:x").items.road?.kind.done).toBe(true);
    // もう一度読み込んでも増えない
    expect(importBundle(text).added).toEqual({ history: 0, favorites: 0, records: 0, checklist: 0, other: 0 });
  });
  it("版 2：差出人・照会のひな形と宛先・地図で直した場所・「この筆で進める」の筆も入れ、足すだけで読み込む（CMP-06）", () => {
    saveSender({ company: "株式会社テスト不動産", person: "担当", phone: "03-0000-0000", email: "" });
    saveInquirySettings({ list: [{ id: "t-1", name: "自分の文面", subject: "件名", body: "本文" }], fax: "{番号}@fax.example", pick: "t-1" });
    saveInquiryTo("東京都渋谷区|建築指導課", { email: "a@example.jp", fax: "", phone: "" }, 1000);
    rememberPlace("渋谷区神南1-19-11", 35.6625, 139.7, Date.UTC(2026, 10, 1));
    setLotOk("渋谷区神南一丁目|51-3", true);
    const text = JSON.stringify(makeBundle(new Date("2026-12-01T00:00:00Z")));
    const b = JSON.parse(text);
    expect(b.version).toBe(2);
    expect(bundleSummary(text)).toMatchObject({ ok: true, extras: ["書類の差出人", "照会の文面と宛先", "地図で直した場所 1件", "「この筆で進める」の筆 1件"] });

    // 別の端末（空）に読み込む（筆の記録は、保存できない端末用の「開いている間だけ」の分も空にする）
    store.clear();
    clearLotOk();
    expect(importBundle(text).added.other).toBe(1 + 2 + 1 + 1 + 1);
    expect(loadSender().company).toBe("株式会社テスト不動産");
    expect(loadInquirySettings().list.map((t) => t.id)).toEqual(["t-1"]);
    expect(loadInquirySettings().fax).toBe("{番号}@fax.example");
    expect(Object.keys(exportInquiryBook())).toEqual(["東京都渋谷区|建築指導課"]);
    expect(exportPlaces().map((p) => p.q)).toEqual(["渋谷区神南1-19-11"]);
    expect(exportLotOk()).toEqual(["渋谷区神南一丁目|51-3"]);
    // もう一度読み込んでも増えない
    expect(importBundle(text).added.other).toBe(0);
  });

  it("版 2 の読み込みは上書きしない：差出人はこの端末が空のときだけ、同じひな形・同じ住所の新しい場所は残す", () => {
    saveSender({ company: "ファイルの会社", person: "", phone: "", email: "" });
    saveInquirySettings({ list: [{ id: "t-1", name: "ファイルの文面", subject: "", body: "" }], fax: "", pick: "t-1" });
    rememberPlace("渋谷区神南1-19-11", 35.0, 139.0, Date.UTC(2026, 10, 1));
    const text = JSON.stringify(makeBundle());
    store.clear();
    saveSender({ company: "この端末の会社", person: "", phone: "", email: "" });
    saveInquirySettings({ list: [{ id: "t-1", name: "この端末の文面", subject: "", body: "" }], fax: "", pick: "t-1" });
    rememberPlace("渋谷区神南1-19-11", 35.6625, 139.7, Date.UTC(2026, 10, 2));
    expect(importBundle(text).added.other).toBe(0);
    expect(loadSender().company).toBe("この端末の会社");
    expect(loadInquirySettings().list[0].name).toBe("この端末の文面");
    expect(exportPlaces()[0].lat).toBe(35.6625);
  });

  it("読み込む前の「地図で直した場所 N件」は、読み込める場所だけを数える（日本の外・ありえない時刻・住所の無いものは数えない）", () => {
    const at = Date.UTC(2026, 10, 1);
    const places = [
      { q: "渋谷区神南1-19-11", lat: 35.6625, lng: 139.7, at },
      { q: "日本の外", lat: 48.85, lng: 2.35, at },
      { q: "先の時刻", lat: 35.6, lng: 139.7, at: Date.now() + 10 * 24 * 60 * 60 * 1000 },
      { q: " ", lat: 35.6, lng: 139.7, at },
    ];
    const text = JSON.stringify({ app: "michilu", version: 2, exportedAt: "2026-12-01T00:00:00Z", history: [], favorites: [], records: [], places });
    expect(bundleSummary(text)).toMatchObject({ ok: true, extras: ["地図で直した場所 1件"] });
    expect(importBundle(text).added.other).toBe(1);
    // 読み込める場所が 1 つも無ければ、「地図で直した場所」は出さない
    const none = JSON.stringify({ app: "michilu", version: 2, exportedAt: "2026-12-01T00:00:00Z", history: [], favorites: [], records: [], places: places.slice(1) });
    expect(bundleSummary(none)).toMatchObject({ ok: true, extras: [] });
  });

  it("版 1 のファイル（前の書き出し）も、今までどおり読み込める", () => {
    const v1 = JSON.stringify({ app: "michilu", version: 1, exportedAt: "2026-10-25T00:00:00Z", history: [{ address: "東京都渋谷区神南一丁目19番11号", city: "渋谷区", at: 1000 }], favorites: [], records: [], checklist: {} });
    expect(bundleSummary(v1)).toMatchObject({ ok: true, history: 1, extras: [] });
    expect(importBundle(v1).added).toEqual({ history: 1, favorites: 0, records: 0, checklist: 0, other: 0 });
  });

  it("MICHILU のファイルでなければ断る", () => {
    expect(bundleSummary("{}")).toMatchObject({ ok: false });
    expect(bundleSummary("not json")).toMatchObject({ ok: false });
    expect(importBundle("{}").ok).toBe(false);
  });
});
