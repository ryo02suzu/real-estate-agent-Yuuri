import { describe, expect, it } from "vitest";
import type { Zoning } from "../roadmap/zoning";
import { buildingNotes, roadNarrowerThan4, roadWidthOf, shadeRule, slopeRule, zoneGroup } from "./legal";

const zoning = (over: Partial<Zoning> = {}): Zoning => ({ youto: [], youtoNear: [], tokei: true, jyuntoshi: false, koudoti: false, others: [], ...over });

describe("法令・規制の一般的なルールの目安", () => {
  it("用途地域のまとまり（全角・半角の数字や第1種の書き方も）", () => {
    expect(zoneGroup("第１種低層住居専用地域")).toBe("low");
    expect(zoneGroup("田園住居地域")).toBe("low");
    expect(zoneGroup("第二種中高層住居専用地域")).toBe("midHigh");
    expect(zoneGroup("準住居地域")).toBe("res");
    expect(zoneGroup("近隣商業地域")).toBe("nearCom");
    expect(zoneGroup("商業地域")).toBe("com");
    expect(zoneGroup("準工業地域")).toBe("semiInd");
    expect(zoneGroup("工業専用地域")).toBe("indOnly");
    expect(zoneGroup("工業地域")).toBe("ind");
    expect(zoneGroup(undefined)).toBe("none");
  });

  it("斜線：低層は隣地斜線なし・北側斜線あり、商業は北側斜線なし", () => {
    expect(slopeRule("low", false).value).toBe("道路斜線・北側斜線");
    expect(slopeRule("com", false)).toEqual({ value: "道路斜線・隣地斜線", sub: "北側斜線はかかりません" });
    expect(slopeRule("midHigh", true).sub).toContain("高度地区");
  });

  it("日影：商業・工業・工業専用は対象外、近隣商業・準工業は高さ10m超が対象、低層は7m・3階", () => {
    expect(shadeRule("com").value).toBe("対象外");
    expect(shadeRule("ind").value).toBe("対象外");
    expect(shadeRule("nearCom").sub).toContain("高さ10m超");
    expect(shadeRule("semiInd").sub).toContain("高さ10m超");
    expect(shadeRule("low").sub).toContain("7m");
  });

  it("道路の幅は小さい方の数値", () => {
    expect(roadWidthOf("4.0〜4.5m")).toBe(4);
    expect(roadWidthOf("６ｍ")).toBe(6);
    expect(roadWidthOf(undefined)).toBeUndefined();
  });

  it("幅員が 4m より狭いと言えるのは、幅の区分の上限が 4m 以下のときだけ", () => {
    expect(roadNarrowerThan4("3.5m")).toBe(true);
    expect(roadNarrowerThan4("4m未満")).toBe(true);
    expect(roadNarrowerThan4("２．５〜３．５ｍ")).toBe(true);
    expect(roadNarrowerThan4("3.0m以上5.5m未満")).toBe(false);
    expect(roadNarrowerThan4("4.0〜4.5m")).toBe(false);
    expect(roadNarrowerThan4("5.5m以上")).toBe(false);
    expect(roadNarrowerThan4("4m")).toBe(false);
    expect(roadNarrowerThan4(undefined)).toBe(false);
  });

  it("商業地域・防火地域・建ぺい率80%：耐火なら建ぺい率の制限なし。前面道路4mなら容積率240%の目安", () => {
    const notes = buildingNotes({
      zoning: zoning({ youto: [{ name: "商業地域", code: 10, bcr: 80, far: 500 }], senbiki: "市街化区域", bouka: "防火地域" }),
      roads: [{ label: "法第42条第1項第1号道路", short: "1項1号", distance: 3, direction: "北", width: "4.0〜4.5m" }],
    });
    const by = Object.fromEntries(notes.map((n) => [n.title, n.body]));
    expect(by["防火地域での建築制限"]).toContain("耐火建築物等");
    expect(by["容積率の上限"]).toContain("幅×0.6");
    expect(by["容積率の上限"]).toContain("近くの道路の幅4mなら240%と500%の小さい方");
    expect(by["建ぺい率の緩和"]).toContain("建ぺい率の制限がかかりません");
    expect(by["高さの制限"]).toContain("日影規制：対象外");
  });

  it("注意が要るもの（調整区域・計画道路・境目・地区計画・旧耐震）を先に並べる", () => {
    const notes = buildingNotes({
      zoning: zoning({
        youto: [{ name: "第一種低層住居専用地域", code: 1, bcr: 50, far: 100 }],
        senbiki: "市街化調整区域",
        road: 12.4,
        youtoNear: [{ name: "第一種住居地域", code: 5, distance: 8, bcr: 60, far: 200 }],
        others: [{ layer: "chikukei", label: "地区計画", name: "〇〇地区" }],
      }),
      buildingYear: 1978,
    });
    expect(notes.slice(0, 5).map((n) => n.title)).toEqual(["市街化調整区域", "都市計画道路が近い", "用途地域の境目", "地区計画の区域", "建物の建築年"]);
    expect(notes.find((n) => n.title === "容積率の上限")!.body).toContain("幅×0.4（住居系）");
    expect(notes.find((n) => n.title === "法22条区域かの確認")!.body).toContain("指定はありません");
  });

  it("計画道路・用途地域の境目（近いだけ）と盛土規制法の区域（広く一律の指定）は、要注意の数に入れない（並びは今までどおり。2026-11-29）", () => {
    const notes = buildingNotes({
      zoning: zoning({ youto: [{ name: "商業地域", code: 10, bcr: 80, far: 400 }], road: 23.6, youtoNear: [{ name: "商業地域", code: 10, distance: 8.2, bcr: 80, far: 500 }], others: [{ layer: "chikukei", label: "地区計画", name: "〇〇地区" }] }),
      morido: { area: { kind: "宅地造成等工事規制区域", pref: "13" } as never, authority: "東京都" },
    });
    const by = Object.fromEntries(notes.map((n) => [n.title, n]));
    expect(notes.slice(0, 4).map((n) => n.title)).toEqual(["都市計画道路が近い", "建ぺい率・容積率の境目", "地区計画の区域", "宅地造成等工事規制区域"]);
    expect(notes.filter((n) => n.warn).map((n) => n.title)).toEqual(["地区計画の区域"]);
    expect(by["都市計画道路が近い"].body).toBe("都市計画道路の中心線まで約24m（整備済みの道路も含む）。計画線にかかる部分に建てるには許可が要ります（都市計画法53条）。計画線の位置と事業の段階は都市計画の担当で確認してください。");
    expect(by["建ぺい率・容積率の境目"].body).toBe("約8m先は商業地域（80%・500%）で、この地点（80%・400%）と数値が違います。敷地がまたがると、面積の割合で建ぺい率・容積率が決まります。");
  });

  it("「都市計画区域の外」は、その市の都市計画区域のデータがあるか、区域が無いと分かっている町村のときだけ言う", () => {
    const empty = zoning({ tokei: false });
    const title = (n: ReturnType<typeof buildingNotes>) => n.map((x) => x.title);
    // データを取り込む前の市（近畿など）：区域のデータが無いので言わない
    expect(title(buildingNotes({ zoning: empty }))).not.toContain("都市計画区域の外");
    expect(title(buildingNotes({ zoning: empty, st: { city: "大阪市", asOf: null, layers: {} } }))).not.toContain("都市計画区域の外");
    // その市のデータに都市計画区域がある（地点が区域の外）
    expect(title(buildingNotes({ zoning: empty, st: { city: "○○市", asOf: "2025-03-31", layers: { tokei: 1 } } }))).toContain("都市計画区域の外");
    // 区域の無い町村と分かっている
    expect(title(buildingNotes({ zoning: empty, outside: true }))).toContain("都市計画区域の外");
    // 接道義務を「原則かかりません」と言い切らず、条例（建築基準法68条の9）の所もあると言って窓口へ（2026-11-29。COPY-13）
    const body = buildingNotes({ zoning: empty, outside: true }).find((n) => n.title === "都市計画区域の外")!.body;
    expect(body).toContain("建築基準法68条の9");
    expect(body).toContain("準都市計画区域");
    expect(body).not.toMatch(/原則かか/);
  });
});
