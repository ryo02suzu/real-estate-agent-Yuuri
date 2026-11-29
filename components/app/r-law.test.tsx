import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildLinks, findMunicipality, resolveContact } from "@/lib/roadmap";
import type { Morido } from "@/lib/roadmap/morido";
import type { Tochi } from "@/lib/roadmap/tochi";
import type { Zoning, ZoningStatus } from "@/lib/roadmap/zoning";
import { LawTab } from "./r-law";
import type { TabProps } from "./types";

const m = findMunicipality("13113")!; // 渋谷区
const result = {
  status: "ok" as const,
  lat: 35.6629,
  lng: 139.6994,
  matchedAddress: "東京都渋谷区神南一丁目１９番１１号",
  town: "神南一丁目",
  approximate: false,
  municipality: m,
  links: buildLinks(m, 35.6629, 139.6994),
  contact: resolveContact(m, "13113"),
};
const zoning: Zoning = { youto: [{ name: "商業地域", code: 9, bcr: 80, far: 500 }], youtoNear: [], senbiki: "市街化区域", tokei: true, jyuntoshi: false, bouka: "防火地域", koudoti: false, others: [] };
const st: ZoningStatus = { city: "渋谷区", asOf: "2025年8月29日", layers: { tokei: 1, senbiki: 1, youto: 1, bouka: 1, koudoti: 1, chikukei: 1, douro: 1 } };
const morido: Morido = { area: { kind: "宅地造成等工事規制区域", pref: "13" } as never, authority: "東京都" };
const noop = () => {};

const render = (over: { morido?: Morido; tochi?: Tochi } = {}) => {
  const props = { result, data: { zoning: { status: "ok", zoning, st, ...over }, building: { status: "none" }, landPrice: { status: "loading" } }, open: noop } as unknown as TabProps;
  return renderToStaticMarkup(<LawTab {...props} />);
};
/** 行の見出しのすぐあとにある札（「要注意」「要確認」）。札が無ければ null */
const badge = (html: string, title: string) => {
  const at = html.indexOf(`>${title}<`);
  if (at < 0) return undefined;
  const next = html.indexOf("</button>", at);
  return html.slice(at, next).match(/>(要注意|要確認)</)?.[1] ?? null;
};

describe("スマホの法令のタブ（要注意・要確認の札と数）", () => {
  it("建築時の注意点の要注意の数に防火地域も入れ、概要の要注意の数と合わせる（渋谷区神南：防火地域・宅地造成等工事規制区域で 2）", () => {
    const html = render({ morido });
    expect(html).toContain("要注意 2");
    expect(html).not.toContain("要注意 1");
  });

  it("区域の中の行（盛土規制法・自然公園の特別地域など）は「要注意」、普通地域などは「要確認」、区域の外は札なし（要注意点と同じ分け方）", () => {
    expect(badge(render({ morido }), "盛土規制法")).toBe("要注意");
    expect(badge(render({ morido: { area: undefined, authority: "東京都" } as never }), "盛土規制法")).toBeNull();
    expect(badge(render({ tochi: { park: "特別地域", year: 2015 } }), "自然公園・農振・森林")).toBe("要注意");
    expect(badge(render({ tochi: { agri: "農用地区域", year: 2015 } }), "自然公園・農振・森林")).toBe("要注意");
    expect(badge(render({ tochi: { park: "普通地域", year: 2015 } }), "自然公園・農振・森林")).toBe("要確認");
    expect(badge(render({ tochi: { forest: "地域森林計画対象民有林", year: 2015 } }), "自然公園・農振・森林")).toBe("要確認");
    expect(badge(render({ tochi: { year: 2015 } }), "自然公園・農振・森林")).toBeNull();
  });
});
