import { afterEach, describe, expect, it, vi } from "vitest";
import { reloadKeepingSearch, setPendingSearch } from "./pending-search";

/** ブラウザの location・history の代わり */
function fakeWindow(hash = "") {
  const w = {
    location: { pathname: "/", hash, reload: vi.fn() },
    history: { state: { depth: 1 }, replaceState: vi.fn() },
  };
  vi.stubGlobal("window", w);
  return w;
}

describe("画面が描けなくなったときの「ページを読み込み直す」（調べていた住所を残す）", () => {
  afterEach(() => {
    setPendingSearch(null);
    vi.unstubAllGlobals();
  });

  it("調べている途中の住所を URL（#q=…）に入れてから読み込み直す。ほかのハッシュの項目（日時のプレビュー）は残す", () => {
    const w = fakeWindow("#t=2026-11-29T18:00");
    setPendingSearch({ q: "渋谷区神南1-19-11" });
    reloadKeepingSearch();
    expect(w.history.replaceState).toHaveBeenCalledWith({ depth: 1 }, "", `/#q=${encodeURIComponent("渋谷区神南1-19-11")}&t=2026-11-29T18%3A00`);
    expect(w.location.reload).toHaveBeenCalledTimes(1);
  });

  it("地図で選んだ地点は #ll=…。調べている途中でなければ、URL はそのまま（出している物件が入っている）", () => {
    const w = fakeWindow();
    setPendingSearch({ ll: [35.6629, 139.6994] });
    reloadKeepingSearch();
    expect(w.history.replaceState).toHaveBeenCalledWith({ depth: 1 }, "", "/#ll=35.66290,139.69940");
    setPendingSearch(null);
    const v = fakeWindow("#q=x");
    reloadKeepingSearch();
    expect(v.history.replaceState).not.toHaveBeenCalled();
    expect(v.location.reload).toHaveBeenCalledTimes(1);
  });
});
