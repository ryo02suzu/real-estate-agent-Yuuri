import { describe, expect, it } from "vitest";
import { consentScreen, TERMS_NOTE, termsNote } from "./link-texts";
import { ALL_MUNICIPALITIES, buildLinks, findMunicipality } from "./municipalities";

const links = (code: string, lat: number, lng: number) => buildLinks(findMunicipality(code)!, lat, lng);

describe("利用規約の同意の一言（termsNote。R13）", () => {
  it("言い方は「地図によっては」（同意の画面の無い地図もある。4 の決めの、同意のあと物件の場所が中心で開く、は残す）", () => {
    expect(TERMS_NOTE).toBe("地図によっては、最初に利用規約の同意画面が出ます。同意すると、物件の場所が中央に出ます。");
  });

  it("同意の画面が出る仕組みの道路種別の図を、物件の場所で開くと確かめていて、開き方の文が同意を言っていなければ添える（さいたま市の Sonicweb）", () => {
    expect(termsNote(links("11107", 35.8617, 139.6455))).toBe(TERMS_NOTE);
  });

  it("同意の画面が無い地図（柏崎市・八王子市の ArcGIS）と、参考の地図しか無い市町村（戸田市・川越市）には添えない（R13 の残り）", () => {
    expect(termsNote(links("15205", 37.3719, 138.5589))).toBeUndefined();
    expect(termsNote(links("13201", 35.6664, 139.316))).toBeUndefined();
    expect(termsNote(links("11224", 35.8176, 139.6779), true)).toBeUndefined();
    expect(termsNote(links("11201", 35.925, 139.4858), true)).toBeUndefined();
    // 道路種別の図のある市でも、参考の地図（市道の地図）は数えない
    expect(termsNote(links("11107", 35.8617, 139.6455).filter((l) => l.kind === "public_road"))).toBeUndefined();
  });

  it("同意の画面の出る仕組み：wagmap・Sonicweb・ALANDIS・GeoCloud・machi-info の同意のページ・open-map・とっとりジオマップ。ArcGIS・PDF は入れない", () => {
    expect(consentScreen("https://www2.wagmap.jp/koshigaya/Map?mid=1&mpx=139.79&mpy=35.88&mps=1000&gprj=2")).toBe(true);
    expect(consentScreen("https://www.sonicweb-asp.jp/saitama/map?theme=th_45&pos=139.6%2C35.8&scale=1000")).toBe(true);
    expect(consentScreen("https://webgis.alandis.jp/hanno11/210/webgis/index.php/autologin_jswebgis?ap=jsWebGIS&m=2&u=shitei&x=1&y=2&s=1000&rs=3857")).toBe(true);
    expect(consentScreen("https://kawaguchi.geocloud.jp/webgis/?t=roadmap&mp=22&op=70&vlf=-1&z=18&ll=35.8%2C139.7")).toBe(true);
    expect(consentScreen("https://e-toda.kukanjoho.jp/mp/12?z=18&ll=35.8,139.6")).toBe(true);
    expect(consentScreen("https://www.machi-info.jp/machikado/yamato_city/consentpage/gis-road.html?lon=139.4&lat=35.4&scale=1000")).toBe(true);
    expect(consentScreen("https://experience.arcgis.com/experience/0e686a1a7bae470c820d1327324c0b76/#widget_6=center:138.5%2C37.3%2C4326,scale:2500")).toBe(false);
    expect(consentScreen("https://www.city.kiryu.lg.jp/map/K023L.pdf")).toBe(false);
    // 全国で、添えるのは同意の画面が出る仕組みの道路種別の図のある市町村だけ
    for (const m of ALL_MUNICIPALITIES) {
      const ls = buildLinks(m, 35.7, 139.7);
      const offline = m.coverage === "none" || m.coverage === "outside" || m.coverage === "unknown";
      if (termsNote(ls, offline)) expect(ls.some((l) => l.kind !== "public_road" && consentScreen(l.url)), m.name).toBe(true);
    }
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
