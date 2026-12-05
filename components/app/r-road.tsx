"use client";

// 「道路」タブ（すりガラスのシートの中。街の模型では前の道路に光が流れる）：前の道路（市町村の道路の地図データの種別・幅員と、
// 国土地理院の地図の道路の幅の区分）、市町村の道路種別の図がネットでどこまで見られるか、その図を開く大きなボタン（MICHILU の中心の機能）、
// その地図の開き方（市のページのどこを押すか）と市の注意書き、地図の色と幅員のくわしい話、問い合わせ先、窓口で確かめること。
// どれも地図のデータの参考で、建築基準法の道路か・接道の条件を満たすかは判断しない（市の図と窓口で確かめる）
import { deptLabel } from "@/lib/roadmap/dept";
import { Check, Copy, ListChecks, Pencil, Phone, Route } from "lucide-react";
import { roadGuide, zipCopyText } from "@/lib/app/road-guide";
import { noteMapOpen, roadMapKind } from "@/lib/app/map-visit";
import { recordSummary } from "@/lib/app/confirmed";
import { topicProgress } from "@/lib/records";
import { parsePhones } from "@/lib/phone";
import { G, GBadge, GCard, GFaint, GHead, GMain, GNote, GPill, GRow, TILE, TILE_GOLD } from "./g-ui";
import { RoadIcon } from "./icons";
import type { TabProps } from "./types";
import { RetryButton } from "../retry-button";
import { RoadCredit } from "../nearby-roads";
import { Wait } from "../wait";
import { failText } from "@/lib/app/load-words";
import { noteLead, proseParts, searchPhrase } from "@/lib/roadmap/prose";
import { copyHasLot, copyText } from "../result-view";
import { useCopy } from "../use-copy";

/** 市町村の道路種別の地図が、ネットでどこまで見られるか */
export const COVER: Record<string, string> = {
  full: "ネットで全種別が見られます",
  // 「一部」は、一部の種別だけの所（位置指定道路だけ・4号が無い）と、一部の道だけの所（県の図で閲覧の準備が整った道だけ）がある（確かめ直し 7 の MEDIUM-2）
  partial: "ネットでは一部だけ",
  none: "ネットには非公開（窓口で）",
  outside: "都市計画区域外（窓口で）",
  unknown: "公開の有無は調査中（都道府県か市町村の建築指導課で）",
};
const COVER_STEPS: { key: string; label: string }[] = [
  { key: "full", label: "全種別" },
  { key: "partial", label: "一部" },
  { key: "none", label: "非公開" },
  { key: "outside", label: "区域外" },
];

/** 窓口で確かめること（どの物件でも聞くこと） */
const ASK = ["前面道路が、建築基準法のどの道路か（種別）", "道路の幅（幅員）と、道路の中心から下がる（後退）必要があるか", "道路との境界（官民境界）が決まっているか"];

const md = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export function RoadTab({ result, data, open, front, pick, pid, records, record }: TabProps) {
  const m = result.municipality;
  const roads = data.roads;
  const list = roads.status === "ok" ? roads.roads.slice(0, 3) : [];
  const offline = m.coverage === "none" || m.coverage === "outside" || m.coverage === "unknown";
  const mapLink = result.links[0];
  // 地図の開き方（開いたあとの道順）。大きなボタンの地図の分はボタンのすぐ下に短く、全部は「くわしい話」のシートに出す
  const guide = roadGuide(result.links);
  const mainTip = mapLink && !mapLink.sheet?.zip ? guide.find((g) => g.url === mapLink.url && g.label === mapLink.label)?.tip : undefined;
  // 長い文は、要点（注意書きは先頭の文、開き方は先頭の 2 文）だけを出し、出典・MICHILU のことの（）と残りは「くわしい話」のシートで
  // 全文を読む（R8・COPY-04。前は 2〜3 行で文の途中から切れていた。字は書き換えない：lib/roadmap/prose.ts）
  // 注意書きは 2 行に入るなら全部（noteLead）
  const noteText = m.note ? noteLead(m.note) : "";
  const tipLead = mainTip ? proseParts(mainTip, 2).lead : "";
  // 地図のサイトで打つ字をコピーできるように：サイト内検索の字（「札幌市地図情報サービス」）と、入口だけを開く地図の住所（R8）
  const phrase = searchPhrase(mainTip);
  const entryOnly = !!mapLink && !mapLink.pinpoint && !mapLink.sheet;
  const copyName = copyHasLot(result) ? "住所と地番" : "住所";
  const phraseCopy = useCopy();
  const addrCopy = useCopy();
  // ZIP の図（青森県）：図面番号と手順をコピーして、PC やメモに渡せるように（住所は入れない。R15）
  const zipText = mapLink?.sheet?.zip ? zipCopyText(m.pref, mapLink.sheet) : undefined;
  const zipCopy = useCopy();
  const contact = result.contact;
  const phones = contact?.phone ? parsePhones(contact.phone) : [];
  const dept = contact ? deptLabel(m.name, contact.dept) : "";
  // 幅員：市の地図のデータに幅員があればそれを出す。無いときは「記録なし」と書き、同じ向きで土地に接する道路の
  // 国土地理院の地図の幅の区分（地図の描き分けの目安。測った幅員ではない）を添える（「現地で確認」と書いた横に幅が出て食い違って見えないように）
  const gsiWidth = (dir: string) => front?.find((f) => f.direction === dir && f.width)?.width;
  const widthText = (r: { width?: string; direction: string }) => {
    if (r.width) return `幅員 ${r.width}`;
    const g = gsiWidth(r.direction);
    return g ? `幅員の記録なし（地図の幅の区分は ${g}）` : "幅員の記録なし";
  };
  // 地番の地図で土地に接する水路の筆（上に道路があっても、建築基準法の道路とは限らない）
  const plan = pick.plan;
  // 公式の地図を開いたことを覚える（このタブのメモリだけ。戻ってきたら記録の近道を出す。lib/app/map-visit.ts）
  // 参考の地図（市道・道路種別の図の無い市町村）は種類を分けて覚える（記録の方法を「公式サイト」にしない。roadMapKind）
  const opened = (l: { url: string; label: string; kind?: string }) => () => noteMapOpen(pid, l, roadMapKind(l, offline));
  const waterSides = plan?.status === "ok" ? [...new Set(plan.roads.filter((r) => r.kind === "water" && r.side).map((r) => r.side!.dir))] : [];

  // MICHILU が道路の種別を読める市（使ってよいと確かめた市。今は柏崎市）は、今までどおり読んだ道路のカードが先。読めない市町村
  // （ほとんど全部）は、公式の地図のボタンと記録を先にする（前は読めないという文が先で、地図のボタンが画面の下の外にあった。R12・MF-06。71 の並びは読める市で守る）
  const canRead = result.links.some((l) => l.read);
  // 確かめた答えの記録（R3）。記録が無ければ「確かめた種別・幅員を記録」
  const mine = recordSummary(records, "road");
  const progress = topicProgress(records, "road");

  const card = (
    <>
      {/* 前面道路（地図のデータ）。PC・照会文・やることと同じ言葉（前は「前の道路」。D23） */}
      <div className="rounded-[18px] px-[13px] pb-[12px] pt-[12px]" style={TILE_GOLD}>
        <div className="flex items-center justify-between gap-[8px]">
          <p className="font-semibold leading-none" style={{ fontSize: 13, letterSpacing: 0.6, color: "#ffe2a3" }}>
            前面道路（地図のデータ）
          </p>
          <GBadge tone="map" size={11}>
            参考
          </GBadge>
        </div>
        <ul className="mt-[8px] flex flex-col">
          {list.map((r) => (
            <li key={`${r.label}|${r.direction}|${r.distance}`} className="flex items-center gap-[10px] border-t border-white/10 py-[8px] first:border-t-0">
              <span aria-hidden className="h-[6px] w-[22px] shrink-0 rounded-full" style={{ background: r.color ?? "#bbb", boxShadow: "0 0 0 1px rgba(0,0,0,0.25)" }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold leading-[1.3]" style={{ fontSize: 15.5, color: G.text }}>
                  {r.direction}側・{r.short}
                </span>
                <span className="mt-[2px] block leading-[1.35]" style={{ fontSize: 12, color: G.sub }}>
                  約{Math.max(1, Math.round(r.distance))}m・{widthText(r)}
                </span>
              </span>
            </li>
          ))}
          {roads.status === "loading" && (
            <li className="py-[8px]" style={{ fontSize: 14 }}>
              <GFaint>
                <Wait state={roads} text="市町村の道路の地図を読み込んでいます…" />
              </GFaint>
            </li>
          )}
          {roads.status === "ok" && !list.length && (
            <li className="py-[8px] leading-[1.5]" style={{ fontSize: 13, color: G.sub }}>
              地点から50m以内に、市町村の地図で色の付いた道路はありません。
            </li>
          )}
          {/* 読めない市町村の一文。地図のボタンはこのカードの上にあるので「上の」。道路種別の図がある市で、地理院の地図の道路が
              出るときは、文は出さない（ボタンが上にあり、言うことが無い） */}
          {roads.status === "none" && (offline || !mapLink || !front?.length) && (
            <li className="py-[8px] leading-[1.5]" style={{ fontSize: 13, color: G.sub }}>
              {!offline && mapLink
                ? `道路の種別は、上の「${m.name}の道路種別の図」で確かめます。`
                : `${m.name}の道路の種別は、MICHILU では読めません。${
                    m.coverage === "unknown"
                      ? "道路種別の図の公開の有無を調べている途中なので、窓口で確かめてください。"
                      : m.coverage === "outside"
                        ? "全域が都市計画区域の外で、道路種別の図はありません。建築確認などは窓口で確かめてください。"
                        : `道路種別の図はネットに無いので、窓口で確かめてください${mapLink ? "（上の参考の地図は、市町村道かどうかの目安）" : ""}。`
                  }`}
            </li>
          )}
          {roads.status === "error" && (
            <li className="py-[8px] leading-[1.5]" style={{ fontSize: 13, color: G.sub }}>
              {failText("市町村の道路の地図", roads.error)}
              <RetryButton source="roads" what="道路の地図" tone="glass" error={roads.error} className="ml-[8px]" />
            </li>
          )}
        </ul>
        {/* 読んだ市の地図のデータの出典とライセンス（柏崎市は CC BY 4.0 JP。出典・ライセンスへのリンク・加工したことを示す決まり。
            前はスマホのどこにも出ていなかった。lib/roadmap/road-read-permission.ts） */}
        {roads.status === "ok" && roads.credit && <RoadCredit credit={roads.credit} licenseUrl={roads.licenseUrl} className="mt-[4px] leading-[1.45]" style={{ fontSize: 11, color: G.faint }} />}
        {/* 国土地理院の地図の道路（土地に接する道路の幅の区分） */}
        {front && front.length > 0 && (
          <div className="mt-[6px] rounded-[12px] px-[10px] py-[8px]" style={{ background: "rgba(0,0,0,0.16)" }}>
            <p className="leading-[1.35]" style={{ fontSize: 11, color: G.faint }}>
              国土地理院の地図で土地に接する道路（幅の区分は地図の描き分けの目安で、測った幅員ではありません）
            </p>
            <p className="mt-[6px] flex flex-wrap gap-x-[12px] gap-y-[4px] leading-[1.35]" style={{ fontSize: 13, color: G.text }}>
              {front.map((f, i) => (
                <span key={i}>
                  <b className="font-semibold">{f.direction}側</b>
                  <span style={{ color: G.sub }}>{f.width ? `・幅の区分 ${f.width}` : "・幅の区分なし"}</span>
                </span>
              ))}
            </p>
          </div>
        )}
        {/* 地番の地図で接する水路の筆（道路の地図とは別のデータ） */}
        {waterSides.length > 0 && (
          <p className="mt-[6px] rounded-[12px] px-[10px] py-[8px] leading-[1.45]" style={{ fontSize: 12, color: "#ffd9a0", background: "rgba(0,0,0,0.16)" }}>
            地番の地図では、{waterSides.join("・")}側に接しているのは水路の筆です。水路の上を道路として使っていても、建築基準法の道路とは限りません（窓口で確認）。
          </p>
        )}
        {/* 市町村の道路種別の図がネットでどこまで見られるか */}
        <div className="mt-[12px] flex gap-[6px]" aria-label={COVER[m.coverage] ?? COVER.none}>
          {/* 4 つの札が何の段階かを先に言う（光っている札が、この市区町村の公開の状況） */}
          <span className="shrink-0 self-center leading-none" style={{ fontSize: 11, color: G.faint }}>
            公開の状況
          </span>
          {COVER_STEPS.map((c) => {
            const on = c.key === (m.coverage ?? "none");
            return (
              <span key={c.key} className="flex-1 rounded-[10px] py-[6px] text-center leading-none transition-colors" style={{ fontSize: 11.5, background: on ? "rgba(255,201,74,0.2)" : "rgba(255,255,255,0.05)", color: on ? "#ffe2a3" : G.faint, border: `1px solid ${on ? "rgba(255,201,74,0.5)" : "rgba(255,255,255,0.06)"}`, fontWeight: on ? 700 : 400 }}>
                {c.label}
              </span>
            );
          })}
        </div>
        <p className="mt-[8px] leading-[1.5]" style={{ fontSize: 12, color: G.sub }}>
          {m.name}の道路種別の図：{COVER[m.coverage] ?? COVER.none}
        </p>
        {/* 市の注意書き（図に載る範囲・区域の外の地区・データの時点など）。長いので2行まで出し、押すと全部読める */}
        {m.note && (
          <button type="button" data-road-note onClick={() => open("roads")} aria-haspopup="dialog" className="press mt-[5px] block w-full text-left leading-[1.5]" style={{ fontSize: 11.5, color: G.sub }}>
            <span className="line-clamp-2">{noteText}</span>
          </button>
        )}
      </div>
    </>
  );

  return (
    // data-road-tab・road-record：道路のタブへ切り替えたとき、地図のボタンと記録の行が下の帯より上に見えるよう送る目印（components/app/road-reveal.ts）
    <div data-road-tab className="flex flex-col gap-[10px]">
      {canRead && card}

      {/* 市町村の道路種別の図（いちばん使う操作） */}
      {mapLink ? (
        <>
          <GMain href={mapLink.url} onClick={opened(mapLink)} icon={<Route size={19} strokeWidth={1.9} absoluteStrokeWidth />} title={offline ? "参考の地図を開く" : `${m.name}の道路種別の図を開く`} sub={mapLink.label} />
          {/* 図が ZIP にまとめて配られている県（青森県）：物件の位置の図面番号と開き方 */}
          {mapLink.sheet?.zip && (
            <p className="-mt-[2px] rounded-[14px] px-[12px] py-[9px] leading-[1.5]" style={{ fontSize: 12.5, color: G.sub, background: "rgba(0,0,0,0.18)" }}>
              <b className="font-semibold" style={{ color: "#ffe2a3" }}>
                物件の図面は {mapLink.sheet.label}
              </b>
              （図の{mapLink.sheet.where}あたり{mapLink.sheet.neighbor ? `。境に近いので隣の ${mapLink.sheet.neighbor.label} も` : ""}）。{mapLink.sheet.howto}
              {/* ZIP は大きい（県のページの ZIP は約16〜70MB。大きさは上の手順の中）。ブラウザからは ZIP の中の 1 枚だけを読めない（県のサーバーが許していない） */}
              大きなファイルなので、モバイル回線では時間と通信量がかかります（Wi-Fi や PC でも開けます）。
            </p>
          )}
          {/* 開いたあとの道順（市のページのどこを押すか・同意は自分で、など）。3行まで出し、押すと全部の地図の分が読める */}
          {mainTip && (
            <button type="button" data-road-tip onClick={() => open("roads")} aria-haspopup="dialog" className="press -mt-[2px] block w-full rounded-[14px] px-[12px] py-[9px] text-left leading-[1.5]" style={{ fontSize: 12.5, color: G.sub, background: "rgba(0,0,0,0.18)" }}>
              <span className="line-clamp-3">
                <b className="font-semibold" style={{ color: "#ffe2a3" }}>
                  開き方
                </b>
                {"　"}
                {tipLead}
              </span>
              <span className="mt-[4px] block font-semibold leading-none" style={{ fontSize: 12, color: G.blue }}>
                開き方と注意を全部読む
              </span>
            </button>
          )}
          {/* 地図のサイトで打つ字のコピーと、隣の図（物件が図の境に近いとき。PC の地図ボタンの下と同じ。前はスマホでは出ていなかった。R7）。
              ZIP の図（青森県）は上の図面番号の案内で隣の図を言っている */}
          {(phrase || entryOnly || zipText || (mapLink.sheet?.neighbor && !mapLink.sheet.zip)) && (
            <div className="no-scrollbar -mx-[14px] -mt-[2px] flex gap-[6px] overflow-x-auto px-[14px]">
              {zipText && (
                <GPill onClick={() => zipCopy.copy(zipText)} icon={zipCopy.done ? <Check size={13} strokeWidth={2.4} absoluteStrokeWidth /> : <Copy size={13} strokeWidth={1.9} absoluteStrokeWidth />}>
                  {zipCopy.done ? "図面番号と手順をコピーしました" : "図面番号と手順をコピー"}
                </GPill>
              )}
              {phrase && (
                <GPill onClick={() => phraseCopy.copy(phrase)} icon={phraseCopy.done ? <Check size={13} strokeWidth={2.4} absoluteStrokeWidth /> : <Copy size={13} strokeWidth={1.9} absoluteStrokeWidth />}>
                  {phraseCopy.done ? `「${phrase}」をコピーしました` : `「${phrase}」をコピー`}
                </GPill>
              )}
              {entryOnly && (
                <GPill onClick={() => addrCopy.copy(copyText(result))} icon={addrCopy.done ? <Check size={13} strokeWidth={2.4} absoluteStrokeWidth /> : <Copy size={13} strokeWidth={1.9} absoluteStrokeWidth />}>
                  {addrCopy.done ? `${copyName}をコピーしました` : `${copyName}をコピー`}
                </GPill>
              )}
              {mapLink.sheet?.neighbor && !mapLink.sheet.zip && (
                <GPill href={mapLink.sheet.neighbor.url} onClick={opened(mapLink)}>
                  隣の図 {mapLink.sheet.neighbor.label} も開く
                </GPill>
              )}
            </div>
          )}
        </>
      ) : (
        <GMain onClick={() => open("contact")} icon={<Phone size={18} strokeWidth={1.9} absoluteStrokeWidth />} title="道路の種別は窓口で" sub={contact ? `${m.name}の担当の問い合わせ先` : "役所の代表電話で担当を聞く"} />
      )}
      {/* 確かめたことの記録（地図・窓口で確かめたら、ここから。前は道路のタブに記録の入口が無かった。MF-06） */}
      <GCard className="road-record overflow-hidden">
        {/* 記録した答えは長くなる（「42条1項5号（位置指定）」など）ので、この行だけは字を折り返して全部見せる（行の形はそのまま） */}
        <GRow
          icon={<Pencil size={17} strokeWidth={1.8} absoluteStrokeWidth color="#fff" />}
          title={<span className="block whitespace-normal">{mine ? `あなたの確認：${mine.text}` : "確かめた種別・幅員を記録"}</span>}
          sub={<span className="block whitespace-normal">{mine ? `${[md(mine.at), ...mine.methods].join("・")}・押すと直せます（${progress.done}/${progress.total} 件）` : `公式の図・窓口で確かめたら（${progress.done}/${progress.total} 件）`}</span>}
          onClick={() => record("road")}
          minH={56}
        />
      </GCard>
      {result.links.length > 1 && (
        <div className="no-scrollbar -mx-[14px] flex gap-[6px] overflow-x-auto px-[14px]">
          {result.links.slice(1).map((l) => (
            <GPill key={l.url} href={l.url} onClick={opened(l)}>
              {l.label}
            </GPill>
          ))}
        </div>
      )}

      {!canRead && card}

      <GCard className="overflow-hidden">
        <GRow icon={<RoadIcon size={18} stroke={1.7} color="#fff" />} title="地図の色と幅員のくわしい話" sub={guide.length ? "地図の開き方と注意・近くの道路・色の見方" : m.note ? "道路の調べ方の注意・近くの道路・色の見方" : "近くの道路の種別・市町村の地図の色の見方"} onClick={() => open("roads")} minH={56} />
        {contact && (
          <GRow
            icon={<Phone size={17} strokeWidth={1.8} absoluteStrokeWidth color="#fff" />}
            title={dept}
            sub={contact.hours ? `受付：${contact.hours}` : "窓口で聞くことのメモを見る"}
            right={
              phones[0] && !contact.noPhoneInquiry ? (
                <a href={`tel:${phones[0].number.replace(/-/g, "")}`} onClick={(e) => e.stopPropagation()} className="flex h-[32px] items-center gap-[4px] rounded-full px-[12px] font-semibold" style={{ fontSize: 12.5, color: "#1b3f73", background: "rgba(255,255,255,0.94)" }}>
                  <Phone size={13} strokeWidth={2} absoluteStrokeWidth />
                  電話
                </a>
              ) : undefined
            }
            onClick={() => open("contact")}
            minH={56}
          />
        )}
      </GCard>

      {/* 窓口で確かめること */}
      <section>
        <GHead title="窓口で確かめること" />
        <div className="rounded-[18px] px-[13px] py-[11px]" style={TILE}>
          <ol className="flex flex-col gap-[8px]">
            {ASK.map((a, i) => (
              <li key={a} className="flex items-start gap-[10px] leading-[1.5]" style={{ fontSize: 13, color: G.text }}>
                <span className="mt-[1px] flex shrink-0 items-center justify-center rounded-full font-semibold leading-none" style={{ width: 20, height: 20, fontSize: 11, background: "rgba(255,255,255,0.12)" }}>
                  {i + 1}
                </span>
                {a}
              </li>
            ))}
          </ol>
          <p className="mt-[10px] flex items-start gap-[6px] border-t border-white/10 pt-[9px] leading-[1.5]" style={{ fontSize: 12, color: G.sub }}>
            <ListChecks size={14} strokeWidth={1.9} absoluteStrokeWidth className="mt-[2px] shrink-0" />
            {contact?.noPhoneInquiry ? "この担当は電話では答えていません。地番と案内図を持って窓口で確かめてください。" : "地番と案内図があると早く確かめられます。"}
          </p>
        </div>
      </section>

      <GNote>
        {/* 市町村の地図のデータを読めたときだけ、その市町村の名前を出す（読めない市町村で「〇〇市の地図のデータから読んだ」と書かない） */}
        {list.length > 0
          ? `道路の種別・幅員は、${m.name}の地図のデータと国土地理院の地図から読んだ参考です（線の位置は数mずれることがあります）。`
          : "道路の幅の区分は、国土地理院の地図から読んだ参考です（測った幅員ではありません。線の位置は数mずれることがあります）。"}
        建築基準法の道路か・接道の条件を満たすかは、この画面では判断しません。
        {mapLink ? "公式の図と窓口で確かめてください。" : "窓口で確かめてください。"}
      </GNote>
    </div>
  );
}
