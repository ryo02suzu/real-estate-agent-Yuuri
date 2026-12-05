import { describe, expect, it } from "vitest";
import type { Zoning, ZoningStatus } from "../roadmap/zoning";
import { buildingNotes, notePreview, roadNarrowerThan4, roadWidthOf, shadeRule, slopeRule, zoneGroup } from "./legal";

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

  it("商業地域・防火地域・建ぺい率80%：耐火なら建ぺい率の制限なし。容積率は前面道路の決まりを条件つきで書き、計算の例は出さない", () => {
    const notes = buildingNotes({
      // 近くの道路の幅は渡さない（どの道路が前面道路か・その幅は分からないので、計算の例に使わない。入力から外した）
      zoning: zoning({ youto: [{ name: "商業地域", code: 10, bcr: 80, far: 500 }], senbiki: "市街化区域", bouka: "防火地域" }),
    });
    const by = Object.fromEntries(notes.map((n) => [n.title, n.body]));
    expect(by["防火地域での建築制限"]).toContain("耐火建築物等");
    // 建築基準法52条2項3号：0.6（特定行政庁が指定した区域では 0.4 か 0.8）。近くの道路の幅（区分の下限）で計算した例は出さない（2026-11-29。D18）
    expect(by["容積率の上限"]).toBe("指定容積率は500%。前面道路の幅が12m未満なら、原則は幅（m）×0.6（特定行政庁が指定した区域では0.4か0.8）との小さい方が上限です（建築基準法52条2項）。この土地の数値は窓口で確認してください。");
    expect(by["容積率の上限"]).not.toMatch(/240%|近くの道路/);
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
      st: { city: "テスト市", asOf: null, layers: { tokei: 1, youto: 1, bouka: 1 } },
      buildingYear: 1978,
    });
    expect(notes.slice(0, 5).map((n) => n.title)).toEqual(["市街化調整区域", "都市計画道路が近い", "用途地域の境目", "地区計画の区域", "建物の建築年"]);
    // 52条2項1号（低層住居専用・田園住居）は 0.4 で、特定行政庁の指定の決まりは無い
    expect(notes.find((n) => n.title === "容積率の上限")!.body).toContain("前面道路の幅が12m未満なら、原則は幅（m）×0.4との小さい方が上限です（建築基準法52条2項）。");
    expect(notes.find((n) => n.title === "法22条区域かの確認")!.body).toContain("指定はありません");
  });

  it("防火・準防火のデータが国のデータに無い市区町村（横浜市など）では「指定はありません」と言わず、指定と法22条区域を市で確かめると書く", () => {
    const fire = (st?: ZoningStatus) => buildingNotes({ zoning: zoning({ youto: [{ name: "商業地域", code: 9, bcr: 80, far: 400 }] }), st }).find((n) => n.icon === "fire")!;
    const none = fire({ city: "横浜市", asOf: null, layers: { tokei: 1, youto: 1, bouka: 0 } });
    expect(none).toEqual({ icon: "fire", title: "防火地域・準防火地域の確認", body: "防火地域・準防火地域は国のデータにありません。指定と、屋根の不燃化などが要る法22条区域かは市区町村で確認してください。" });
    // データの有無の一覧を読めなかったときは、国のデータに無いとは言わない
    expect(fire(undefined).body).toBe("防火地域・準防火地域はデータがありません。指定と、屋根の不燃化などが要る法22条区域かは市区町村で確認してください。");
    expect(`${none.body}${fire(undefined).body}`).not.toContain("指定はありません");
    // データがあって指定が無いときは今までどおり
    expect(fire({ city: "テスト市", asOf: null, layers: { tokei: 1, youto: 1, bouka: 1 } }).title).toBe("法22条区域かの確認");
  });

  it("容積率の前面道路の係数は、用途地域のまとまりごとに建築基準法52条2項の号のとおり（2026-11-29。D18）", () => {
    const far = (name: string) => buildingNotes({ zoning: zoning({ youto: [{ name, code: 1, bcr: 60, far: 200 }] }) }).find((n) => n.title === "容積率の上限")!.body;
    // 1号：低層住居専用・田園住居は 0.4（指定の決まりなし）
    expect(far("第一種低層住居専用地域")).toContain("原則は幅（m）×0.4との小さい方");
    expect(far("田園住居地域")).toContain("原則は幅（m）×0.4との小さい方");
    // 2号：中高層住居専用・住居・準住居は 0.4（指定した区域では 0.6）
    for (const n of ["第二種中高層住居専用地域", "第一種住居地域", "準住居地域"]) expect(far(n)).toContain("原則は幅（m）×0.4（特定行政庁が指定した区域では0.6）との小さい方");
    // 3号：そのほかは 0.6（指定した区域では 0.4 か 0.8）
    for (const n of ["近隣商業地域", "商業地域", "準工業地域", "工業地域", "工業専用地域"]) expect(far(n)).toContain("原則は幅（m）×0.6（特定行政庁が指定した区域では0.4か0.8）との小さい方");
    for (const n of ["第一種低層住居専用地域", "第一種住居地域", "商業地域"]) expect(far(n)).toMatch(/（建築基準法52条2項）。この土地の数値は窓口で確認してください。$/);
  });

  it("要注意の数は要注意点と同じ分け方：盛土規制法の区域は入れ、都市計画道路（計画線の中かはデータで決められない）と用途地域の境目は入れない（並びは今までどおり。44 の決め。2026-11-29 の見直し）", () => {
    const notes = buildingNotes({
      zoning: zoning({ youto: [{ name: "商業地域", code: 10, bcr: 80, far: 400 }], road: 23.6, youtoNear: [{ name: "商業地域", code: 10, distance: 8.2, bcr: 80, far: 500 }], others: [{ layer: "chikukei", label: "地区計画", name: "〇〇地区" }] }),
      morido: { area: { kind: "宅地造成等工事規制区域", pref: "13" } as never, authority: "東京都" },
    });
    const by = Object.fromEntries(notes.map((n) => [n.title, n]));
    expect(notes.slice(0, 4).map((n) => n.title)).toEqual(["都市計画道路が近い", "建ぺい率・容積率の境目", "地区計画の区域", "宅地造成等工事規制区域"]);
    expect(notes.filter((n) => n.warn).map((n) => n.title)).toEqual(["地区計画の区域", "宅地造成等工事規制区域"]);
    expect(by["都市計画道路が近い"].body).toBe("都市計画道路の計画線まで約24m（整備済みの道路も含む）。計画線にかかる部分に建てるには許可が要り、建てられる建物にも決まりがあります（都市計画法53条・54条）。計画線の位置と事業の段階は都市計画の担当で確認してください。");
    expect(by["建ぺい率・容積率の境目"].body).toBe("約8m先は商業地域（80%・500%）で、この地点（80%・400%）と数値が違います。敷地がまたがると、面積の割合で建ぺい率・容積率が決まります。");
    // 盛土規制法の区域ごとの工事の決まり（e-Gov：12条の許可、27条の届出・30条の許可）
    expect(by["宅地造成等工事規制区域"].body).toBe("盛土・切土などの工事には許可が要ることがあります（盛土規制法12条）。区域の指定は東京都が行います。");
    // 防火地域は要注意点と同じく要注意の数に入れる（渋谷区神南のスマホで、概要の要注意 2 と法令のタブの要注意 1 が食い違っていた）。準防火地域は入れない
    const fire = (bouka: string) => buildingNotes({ zoning: zoning({ bouka }) }).find((n) => n.icon === "fire")!;
    expect(fire("防火地域")).toMatchObject({ title: "防火地域での建築制限", warn: true });
    expect(fire("準防火地域").warn).toBeUndefined();
    const toku = buildingNotes({ zoning: zoning({}), morido: { area: { kind: "特定盛土等規制区域", pref: "13" } as never, authority: "東京都" } }).find((n) => n.title === "特定盛土等規制区域")!;
    expect(toku).toMatchObject({ warn: true, body: "盛土・切土などの工事には届出か許可が要ることがあります（盛土規制法27条・30条）。区域の指定は東京都が行います。" });
    // 計画線のすぐそばでも、計画線の中かは決めない（要注意の数に入れない。前は 6m 以内を「計画線の中の可能性」にしていた）
    const close = buildingNotes({ zoning: zoning({ road: 1.2 }) }).find((n) => n.icon === "road")!;
    expect(close.title).toBe("都市計画道路が近い");
    expect(close.warn).toBeUndefined();
    expect(close.body).toBe("都市計画道路の計画線まで約1m（整備済みの道路も含む）。計画線にかかる部分に建てるには許可が要り、建てられる建物にも決まりがあります（都市計画法53条・54条）。計画線の位置と事業の段階は都市計画の担当で確認してください。");
  });

  it("都市計画道路の線が国のデータに無い市区町村では、建築時の注意点にそう書く（要注意の数に入れない。データの有無の一覧を読めなかったときは書かない）", () => {
    const st = (douro: 1 | 0 | -1): ZoningStatus => ({ city: "渋谷区", asOf: null, layers: { tokei: 1, youto: 1, douro } });
    const note = buildingNotes({ zoning: zoning({}), st: st(0) }).find((n) => n.icon === "road")!;
    expect(note.title).toBe("都市計画道路のデータが無い");
    expect(note.warn).toBeUndefined();
    expect(note.body).toBe("国のデータにこの市区町村の都市計画道路の線がありません（近くに計画があるかは、データでは分かりません）。計画線にかかる部分に建てるには許可が要り、建てられる建物にも決まりがあります（都市計画法53条・54条）。計画の有無と計画線の位置は都市計画図で確認してください。");
    for (const s of [st(1), st(-1), undefined]) expect(buildingNotes({ zoning: zoning({}), st: s }).some((n) => n.icon === "road")).toBe(false);
    expect(buildingNotes({ zoning: zoning({ tokei: false }), st: st(0) }).some((n) => n.icon === "road")).toBe(false);
    expect(buildingNotes({ zoning: zoning({ road: 12 }), st: st(0) }).find((n) => n.icon === "road")!.title).toBe("都市計画道路が近い");
  });

  it("地区計画の区域が国のデータに無い市区町村では、建築時の注意点にそう書く（要注意の数に入れない。データの有無の一覧を読めなかったときは書かない）", () => {
    const st = (chikukei: 1 | 0 | -1): ZoningStatus => ({ city: "渋谷区", asOf: null, layers: { tokei: 1, youto: 1, douro: 1, chikukei } });
    const note = buildingNotes({ zoning: zoning({}), st: st(0) }).find((n) => n.title === "地区計画のデータが無い")!;
    expect(note).toMatchObject({ icon: "plan" });
    expect(note.warn).toBeUndefined();
    expect(note.body).toBe("国のデータにこの市区町村の地区計画の区域がありません（物件が区域に入るかは、データでは分かりません）。区域の中では、用途・高さ・壁面の位置などに独自の決まりがあり、届出が要ることがあります。市区町村の都市計画図・窓口で確認してください。");
    for (const s of [st(1), st(-1), undefined]) expect(buildingNotes({ zoning: zoning({}), st: s }).some((n) => n.title === "地区計画のデータが無い")).toBe(false);
    expect(buildingNotes({ zoning: zoning({ tokei: false }), st: st(0) }).some((n) => n.title === "地区計画のデータが無い")).toBe(false);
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

  it("都市計画区域・準都市計画区域の外では、斜線制限・日影規制を書かず、条例（68条の9）と確かめる先を書く（檜原村のような所。見直しの 6）", () => {
    const empty = zoning({ tokei: false });
    for (const notes of [buildingNotes({ zoning: empty, outside: true }), buildingNotes({ zoning: empty, st: { city: "○○市", asOf: "2025-03-31", layers: { tokei: 1 } } })]) {
      const h = notes.find((n) => n.title === "高さの制限")!;
      expect(h.body).toBe("都市計画区域・準都市計画区域の外です。建物の高さなどの制限を条例で決めている所もあります（建築基準法68条の9）。この土地の扱いは市町村の建築の窓口で確認してください。");
      expect(notes.map((n) => n.body).join("")).not.toMatch(/斜線|日影/);
    }
    // 区域の中（準都市計画区域も）と、区域の外と言えないとき（データが無い）は今までどおり
    expect(buildingNotes({ zoning: zoning({ tokei: false, jyuntoshi: true }), outside: true }).find((n) => n.title === "高さの制限")!.body).toMatch(/^斜線制限：/);
    expect(buildingNotes({ zoning: empty }).find((n) => n.title === "高さの制限")!.body).toMatch(/^斜線制限：/);
  });
  it("短い一覧（スマホの法令のタブ）は、要注意の数に入る注意を先に出す（確かめ直し 4 の C。渋谷区神南で「要注意 2」の防火地域が一覧に出なかった）", () => {
    const st: ZoningStatus = { city: "渋谷区", asOf: null, layers: { tokei: 1, youto: 1, douro: 0, chikukei: 0 } };
    const notes = buildingNotes({
      zoning: zoning({ youto: [{ name: "商業地域", code: 10, bcr: 80, far: 500 }], senbiki: "市街化区域", bouka: "防火地域" }),
      st,
      morido: { area: { kind: "宅地造成等工事規制区域", pref: "13" } as never, authority: "東京都" },
    });
    // 並びのままの先頭 3 件（前の一覧）には防火地域が入らない
    expect(notes.slice(0, 3).map((n) => n.title)).not.toContain("防火地域での建築制限");
    const shown = notePreview(notes).map((n) => n.title);
    expect(shown).toEqual(["宅地造成等工事規制区域", "防火地域での建築制限", "都市計画道路のデータが無い"]);
    expect(notePreview(notes).filter((n) => n.warn).length).toBe(notes.filter((n) => n.warn).length);
    // 数えない注意だけのときは今の並び
    const plain = buildingNotes({ zoning: zoning({}), st });
    expect(notePreview(plain)).toEqual(plain.slice(0, 3));
    expect(notePreview([])).toEqual([]);
  });
});
