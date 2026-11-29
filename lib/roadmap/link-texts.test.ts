import { describe, expect, it } from "vitest";
import { TERMS_NOTE, termsNote } from "./link-texts";
import { buildLinks, findMunicipality } from "./municipalities";

const links = (code: string, lat: number, lng: number) => buildLinks(findMunicipality(code)!, lat, lng);

describe("利用規約の同意の一言（termsNote。R13）", () => {
  it("言い方は「地図によっては」（同意の画面の無い地図もある。4 の決めの、同意のあと物件の場所が中心で開く、は残す）", () => {
    expect(TERMS_NOTE).toBe("地図によっては、最初に利用規約の同意画面が出ます。同意すると、物件の場所が中央に出ます。");
  });

  it("物件の場所で開くと確かめた地図があり、開き方の文が同意を言っていなければ添える（さいたま市・川越市）", () => {
    expect(termsNote(links("11107", 35.8617, 139.6455))).toBe(TERMS_NOTE);
    expect(termsNote(links("11201", 35.925, 139.4858))).toBe(TERMS_NOTE);
  });

  it("物件の場所で開くと確かめていない地図だけ（那覇市）・開き方の文が同意の手順を言っている（上越市）ときは添えない", () => {
    expect(links("47201", 26.2124, 127.6809).every((l) => !(l.pinpoint && l.verified))).toBe(true);
    expect(termsNote(links("47201", 26.2124, 127.6809))).toBeUndefined();
    const joetsu = links("15222", 37.1479, 138.236);
    expect(joetsu.some((l) => l.pinpoint && l.verified && (l.tip ?? "").includes("同意"))).toBe(true);
    expect(termsNote(joetsu)).toBeUndefined();
  });

  it("物件の場所を指定して開く地図が無い（PDF の図・入口だけ）ときは添えない", () => {
    expect(termsNote([])).toBeUndefined();
    expect(termsNote(links("10203", 36.405319, 139.330597).filter((l) => !l.pinpoint))).toBeUndefined();
  });
});
