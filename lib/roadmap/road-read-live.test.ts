// 道路種別の読み取りを本物の地図データ（埼玉県・行田市・つくば市・千代田区・豊島区・日野市の公開 ArcGIS レイヤ）で確かめる。ネットにつなぐので ROAD_LIVE=1 のときだけ
// （この市町は利用規約で営利目的の利用を禁じているので、手で確かめるときだけ読む。GitHub では読まない）。
// 「表示してよい市」の describe だけは、週に一度 GitHub で動かす（.github/workflows/link-check.yml の ROAD_LIVE=1 -t "表示してよい市"）
import { describe, expect, it } from "vitest";
import { MUNICIPALITIES } from "./municipalities";
import { readRoads, readRoadShapes, type RoadLayer } from "./road-read";
import { ROAD_READ_PERMITTED } from "./road-read-permission";

/** レイヤの最初の道路の、線の途中の点（面なら外周の辺の途中。そこを物件の地点にする） */
async function pointOn(layer: RoadLayer, where = "1=1"): Promise<{ lat: number; lng: number }> {
  const q = new URLSearchParams({ f: "json", where, returnGeometry: "true", outSR: "4326", resultRecordCount: "1" });
  const d = (await (await fetch(`${layer.url}/query?${q}`)).json()) as { features: { geometry: { paths?: number[][][]; rings?: number[][][] } }[] };
  const g = d.features[0].geometry;
  const path = (g.paths ?? g.rings)![0];
  const [a, b] = [path[0], path[Math.min(1, path.length - 1)]];
  return { lng: (a[0] + b[0]) / 2, lat: (a[1] + b[1]) / 2 };
}

const readOf = (city: string) => MUNICIPALITIES.find((m) => m.name === city)!.maps.find((l) => l.read)!.read!;

describe.skipIf(!process.env.ROAD_LIVE)("道路種別の読み取り（本物のデータ）", () => {
  it("埼玉県の指定道路図（三芳町）：2項道路の上の地点", { timeout: 60_000 }, async () => {
    const read = readOf("三芳町");
    const p = await pointOn(read.layers[0], "SYUBETU='180'");
    const roads = await readRoads(read, p.lat, p.lng);
    console.log("三芳町", roads.map((r) => `${r.direction} ${r.distance.toFixed(1)}m ${r.label} ${r.width ?? ""}`).join(" / "));
    expect(roads[0]).toMatchObject({ label: "法第42条第2項道路", short: "2項道路", direction: "地点上" });
  });

  it("埼玉県の指定道路図は20町すべてのレイヤが読める", { timeout: 120_000 }, async () => {
    const towns = MUNICIPALITIES.filter((m) => m.maps.some((l) => l.read?.field === "SYUBETU"));
    expect(towns.length).toBe(20);
    for (const m of towns) {
      const url = m.maps.find((l) => l.read)!.read!.layers[0].url;
      const d = (await (await fetch(`${url}?f=json`)).json()) as { name?: string; error?: unknown };
      expect(d.error, m.name).toBeUndefined();
      expect(d.name, m.name).toContain("指定道路");
    }
  });

  for (const [city, label] of [
    ["行田市", "42条2項"],
    ["つくば市", "第42条第2項"],
    ["千代田区", "42条2項"],
    ["豊島区", "42条1項5号(告示建築線)"],
    ["日野市", "42条2項"],
  ] as const)
    it(`${city}：${label} の上の地点`, { timeout: 60_000 }, async () => {
      const read = readOf(city);
      const layer = read.layers.find((l) => l.label === label)!;
      const p = await pointOn(layer);
      const roads = await readRoads(read, p.lat, p.lng);
      console.log(city, roads.map((r) => `${r.direction} ${r.distance.toFixed(1)}m ${r.label}`).join(" / "));
      expect(roads.find((r) => r.label === label)?.distance).toBeLessThan(1.5);
    });

  it("柏崎市（CC BY 4.0 JP。2026-11-26 に作り直されたレイヤ）：位置指定道路・2項道路の上の地点", { timeout: 60_000 }, async () => {
    const read = readOf("柏崎市");
    for (const layer of read.layers) {
      const p = await pointOn(layer);
      const roads = await readRoads(read, p.lat, p.lng);
      console.log("柏崎市", roads.map((r) => `${r.direction} ${r.distance.toFixed(1)}m ${r.label} ${r.color}`).join(" / "));
      expect(roads.find((r) => r.label === layer.label)?.distance).toBeLessThan(1.5);
    }
  });

  for (const city of ["千代田区", "豊島区", "日野市", "三芳町"])
    it(`${city}：地点のまわり 300m 四方の道路の形を、種別と色つきで読める`, { timeout: 60_000 }, async () => {
      const read = readOf(city);
      const p = await pointOn(read.layers[0]);
      const d = 0.0018;
      const fc = await readRoadShapes(read, [p.lng - d, p.lat - d, p.lng + d, p.lat + d]);
      const kinds = [...new Set(fc.features.map((f) => `${f.properties.short}:${f.properties.color}:${f.geometry.type}`))];
      console.log(city, fc.features.length, kinds.join(" / "));
      expect(fc.features.length).toBeGreaterThan(0);
      for (const f of fc.features) expect(f.properties.color).toMatch(/^#[0-9a-f]{6}$/);
    });
});

// 表示してよい市（ROAD_READ_PERMITTED。今は柏崎市）：アプリの中に道路の種別を出している市のデータが、まだ同じ場所・同じ色・同じ利用条件かを
// 週に一度 GitHub で確かめる。読むのは公開の説明だけ（レイヤの ?f=json とアイテムの説明。道路のデータそのものは読まない。鍵は要らない）。
// 市がレイヤを作り直す・消す・色を変える・利用条件を変えると失敗し、GitHub から通知が届く（2026-11-26 に柏崎市が作り直したときは、
// 前のサービスが「Invalid URL」を返し、利用者の画面で「読み込めず」になるまで気づかなかった。RES-07）
const hex = (c?: number[]) => (c && c.length >= 3 ? `#${c.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("")}` : undefined);

describe.skipIf(!process.env.ROAD_LIVE)("表示してよい市（ROAD_READ_PERMITTED）の道路データ：公開の説明と利用条件", () => {
  for (const [code, permission] of Object.entries(ROAD_READ_PERMITTED)) {
    const m = MUNICIPALITIES.find((x) => x.codes.includes(code))!;
    const read = m.maps.find((l) => l.read)!.read!;
    for (const layer of read.layers)
      it(`${m.name}：「${layer.label ?? layer.url}」のレイヤがあり、線か面で、色が市の地図と同じ`, { timeout: 60_000 }, async () => {
        const d = (await (await fetch(`${layer.url}?f=json`)).json()) as { error?: unknown; geometryType?: string; drawingInfo?: { renderer?: { type?: string; symbol?: { color?: number[] } } } };
        expect(d.error, `${m.name} ${layer.url}`).toBeUndefined();
        expect(["esriGeometryPolyline", "esriGeometryPolygon"]).toContain(d.geometryType);
        // 1 色で描くレイヤは、MICHILU の色（data/<県>.ts の color）と市の描画設定の色が同じ（docs/features.md の 23）
        if (layer.color && d.drawingInfo?.renderer?.type === "simple") expect(hex(d.drawingInfo.renderer.symbol?.color)).toBe(layer.color);
      });
    for (const id of permission.items ?? [])
      it(`${m.name}：アイテム ${id} は公開のままで、利用条件に「CC BY」があり、MICHILU が読むサービスを指している`, { timeout: 60_000 }, async () => {
        const d = (await (await fetch(`https://www.arcgis.com/sharing/rest/content/items/${id}?f=json`)).json()) as { error?: unknown; access?: string; licenseInfo?: string; url?: string };
        expect(d.error, id).toBeUndefined();
        expect(d.access).toBe("public");
        expect((d.licenseInfo ?? "").replace(/<[^>]+>/g, "")).toMatch(/CC BY/);
        expect(read.layers.some((l) => decodeURI(l.url).startsWith(decodeURI(d.url ?? "")) && !!d.url), d.url).toBe(true);
      });
  }
});
