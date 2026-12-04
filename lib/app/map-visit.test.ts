import { afterEach, describe, expect, it } from "vitest";
import { actionMapKind, clearMapVisits, hazardMapKind, MAP_VISIT_MS, mapOpenedFor, noteMapOpen, roadMapKind } from "./map-visit";
import { KASANERU_NAME, WAGAMACHI_NAME, wagamachiUrl } from "../roadmap/hazard";

describe("公式の地図を開いたこと（lib/app/map-visit.ts。このタブのメモリの中だけ）", () => {
  afterEach(clearMapVisits);
  const A = "a:さいたま市浦和区常盤6-4-4";
  const B = "a:川越市元町1-3-1";
  const map = { url: "https://example.lg.jp/map?x=1", label: "指定道路図" };

  it("開いた物件の分だけ答える（同じ市の入口のページでも、別の物件には付かない）", () => {
    noteMapOpen(A, map, "road", 1000);
    expect(mapOpenedFor(A, ["road"], 2000)).toMatchObject({ pid: A, url: map.url, label: "指定道路図", kind: "road", at: 1000 });
    expect(mapOpenedFor(B, ["road"], 2000)).toBeUndefined();
  });

  it("3 時間を過ぎたら、もう開いたとは見なさない。開き直すと時刻が新しくなる", () => {
    noteMapOpen(A, map, "road", 0);
    expect(mapOpenedFor(A, ["road"], MAP_VISIT_MS)).toBeDefined();
    expect(mapOpenedFor(A, ["road"], MAP_VISIT_MS + 1)).toBeUndefined();
    noteMapOpen(A, map, "road", MAP_VISIT_MS);
    expect(mapOpenedFor(A, ["road"], MAP_VISIT_MS + 1)?.at).toBe(MAP_VISIT_MS);
  });

  it("物件の鍵が無いときは覚えない。いちばん新しく開いた地図を答える", () => {
    noteMapOpen("", map, "road", 0);
    expect(mapOpenedFor("", ["road"], 1)).toBeUndefined();
    noteMapOpen(A, map, "road", 10);
    noteMapOpen(A, { url: "https://example.lg.jp/other", label: "市道の地図" }, "road", 20);
    expect(mapOpenedFor(A, ["road"], 30)?.label).toBe("市道の地図");
  });

  it("種類ごとに答える：ハザードマップを開いても道路の地図を開いたことにならない（逆も同じ）", () => {
    noteMapOpen(A, { url: "https://example.lg.jp/hazard", label: "さいたま市のハザードマップ（洪水・内水）" }, "hazard", 10);
    expect(mapOpenedFor(A, ["road"], 20)).toBeUndefined();
    expect(mapOpenedFor(A, ["hazard"], 20)?.label).toBe("さいたま市のハザードマップ（洪水・内水）");
    noteMapOpen(A, map, "road", 30);
    expect(mapOpenedFor(A, ["hazard"], 40)?.kind).toBe("hazard");
    expect(mapOpenedFor(A, ["road", "hazard"], 40)?.kind).toBe("road");
  });

  it("市道の地図・道路種別の図の無い市町村の地図は参考の地図（記録の方法の公式サイトに使う道路種別の図には数えない）", () => {
    expect(roadMapKind({ kind: "designated_only" }, false)).toBe("road");
    expect(roadMapKind({ kind: "road_type" }, false)).toBe("road");
    expect(roadMapKind({ kind: "public_road" }, false)).toBe("reference");
    // 戸田市（非公開）の いいとだマップ・川越市の道路台帳・網図など
    expect(roadMapKind({ kind: "public_road" }, true)).toBe("reference");
    expect(roadMapKind({ kind: "road_type" }, true)).toBe("reference");
    noteMapOpen(A, { url: "https://e-toda.kukanjoho.jp/mp/1", label: "いいとだマップ（道路路線図・認定幅員）" }, roadMapKind({ kind: "public_road" }, true), 10);
    expect(mapOpenedFor(A, ["road"], 20)).toBeUndefined();
    expect(mapOpenedFor(A, ["road", "reference"], 20)?.kind).toBe("reference");
  });
  it("国のわがまちハザードマップ（一覧）・重ねるハザードマップは参考のハザードマップ：ハザードの記録の公式サイトにも、道路の記録の近道にも数えない（確かめ直し 4 の B）", () => {
    const wagamachi = { url: wagamachiUrl("11107"), label: WAGAMACHI_NAME };
    const kasaneru = { url: "https://disaportal.gsi.go.jp/maps/?ll=35.86,139.65&z=16&base=pale&vs=c1j0l0u0t0h0z0", label: KASANERU_NAME };
    const city = { url: "https://www.city.saitama.lg.jp/006/014/008/003/005/p004283.html", label: "さいたま市のハザードマップ（洪水・内水）" };
    expect(hazardMapKind(wagamachi)).toBe("hazard_reference");
    expect(hazardMapKind(kasaneru)).toBe("hazard_reference");
    expect(hazardMapKind(city)).toBe("hazard");
    noteMapOpen(A, kasaneru, hazardMapKind(kasaneru), 10);
    noteMapOpen(A, wagamachi, hazardMapKind(wagamachi), 20);
    expect(mapOpenedFor(A, ["hazard"], 30)).toBeUndefined();
    expect(mapOpenedFor(A, ["road", "reference"], 30)).toBeUndefined();
    noteMapOpen(A, city, hazardMapKind(city), 40);
    expect(mapOpenedFor(A, ["hazard"], 50)?.label).toBe("さいたま市のハザードマップ（洪水・内水）");
  });
  it("次にやることの行のリンクは、やることの印ではなく地図の種類で覚える（確かめ直し 4 の D）", () => {
    const road = { url: "https://www.sonicweb-asp.jp/saitama/map?theme=th_31", label: "指定道路図（位置指定道路のみ）" };
    expect(actionMapKind("road", road, false)).toBe("road");
    // 道路種別の図がネットに無い市町村（非公開・区域外・調査中）の地図・市道の地図は参考の地図
    expect(actionMapKind("road", road, true)).toBe("reference");
    expect(actionMapKind("road", { ...road, kind: "public_road" }, false)).toBe("reference");
    // わがまちハザードマップ（国の一覧）は参考、市区町村のハザードマップはハザードマップ
    expect(actionMapKind("hazard", { url: wagamachiUrl("11107") }, false)).toBe("hazard_reference");
    expect(actionMapKind("hazard", { url: "https://www.city.saitama.lg.jp/006/014/008/003/005/p004283.html" }, true)).toBe("hazard");
    // ほかのやることのリンク（登記・文化財など）は覚えない
    expect(actionMapKind("touki", { url: "https://www1.touki.or.jp/" }, false)).toBeUndefined();
    expect(actionMapKind("iseki", road, false)).toBeUndefined();
  });
});
