"use client";

// 住所が見つからない・候補から選ぶ・未対応の市区町村のときの画面。ホームと同じ見た目（白い角丸のカード・端末の字・iPhone の大きさの段階）。
// 検索する前のホームは components/app/home.tsx、物件の画面は components/app/mobile-app.tsx と r-*.tsx
import { ArrowLeft, ChevronRight, Map as MapIcon, MapPin, Search, TriangleAlert } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { LookupResult } from "@/lib/roadmap";
import { AREA_LABEL } from "@/lib/roadmap/regions";
import { CARD, HEAD, LIGHT, Note, Primary, shortAddress, TEXT } from "./r-ui";
import { TileMap } from "./tile-map";
import { NAVY } from "./ui";
import { ScaledInput } from "./frame";
import { SuggestList, useAddressSuggest } from "./address-suggest";
import { suggestPickQuery } from "@/lib/roadmap/suggest";
import { vagueInput } from "@/lib/app/vague-input";

/** 上の欄（戻る・見出し・副題） */
function Top({ title, sub, onBack, backLabel = "ホームに戻る" }: { title: string; sub?: string; onBack: () => void; backLabel?: string }) {
  return (
    <div className="flex items-center pl-[4px] pr-[16px]" style={{ height: 56 }}>
      <button onClick={onBack} aria-label={backLabel} className="press flex size-[44px] shrink-0 items-center justify-center rounded-full active:bg-[#e6ecf4]">
        <ArrowLeft size={23} strokeWidth={2} absoluteStrokeWidth color={HEAD} />
      </button>
      <div className="min-w-0 flex-1 pl-[4px]">
        <h2 className="truncate font-semibold leading-[1.25]" style={{ fontSize: 17, color: HEAD }}>
          {title}
        </h2>
        {sub && (
          <p className="mt-[2px] truncate leading-none" style={{ fontSize: 12, color: LIGHT }}>
            {sub}
          </p>
        )}
      </div>
    </div>
  );
}

function Empty({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children?: ReactNode }) {
  return (
    <div className={`flex flex-col items-center px-[16px] pb-[14px] pt-[20px] text-center ${CARD}`}>
      {icon}
      <p className="mt-[10px] font-semibold leading-[1.3]" style={{ fontSize: 16, color: TEXT }}>
        {title}
      </p>
      <p className="mt-[6px] leading-[1.55]" style={{ fontSize: 13, color: LIGHT }}>
        {body}
      </p>
      {children && <div className="mt-[14px] w-full">{children}</div>}
    </div>
  );
}

const DISCLAIMER = "地図・データは参考情報です。MICHILUは判定をしません。重要事項説明などの最終確認は、必ず役所の窓口・公的な資料で行ってください。";
/** 入れた町名が見つからなかったとき（市区町村の中心や別の町を、物件の場所として出さない） */
const MISS_BODY = "国土地理院の住所のデータに、この町名がありませんでした（新しい町名や字の名前は、まだ入っていないことがあります）。町名を確かめて下の欄で入れ直すか、地図で物件の場所を選んでください。";
const MISS_NOTE = "候補は、国土地理院が返した同じ市区町村の町です。入れた町と同じ場所とは限りません。";

/** 見つからなかった住所を、その場で直して調べ直す欄（入れた字から始める。前はホームへ戻って打ち直していた） */
function RetypeBox({ query, onPick }: { query: string; onPick: (address: string) => void }) {
  const [q, setQ] = useState(query);
  // 入力途中の住所の候補（ホームの検索欄と同じ。components/app/address-suggest.tsx）
  const [focused, setFocused] = useState(false);
  const sugs = useAddressSuggest(q, focused && q !== query);
  const box = useRef<HTMLFormElement>(null);
  return (
    <div className="relative">
    <form
      ref={box}
      role="search"
      className="mb-[10px] flex h-[48px] items-center rounded-[14px] bg-[#eef3fa] pl-[12px] pr-[4px]"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const v = q.trim();
        if (v) onPick(v);
      }}
    >
      <Search size={18} strokeWidth={1.8} absoluteStrokeWidth color={LIGHT} className="shrink-0" />
      <ScaledInput value={q} onChange={setQ} size={16} className="ml-[8px] mr-[4px]" label="住所・地番を入れ直す" autoComplete="off" placeholder="住所・地番を入れ直す" />
      <button type="submit" disabled={!q.trim()} className="press flex h-[40px] shrink-0 items-center rounded-[10px] px-[14px] font-semibold leading-none active:bg-[#e6ecf4]" style={{ fontSize: 15, color: NAVY }}>
        調べる
      </button>
    </form>
    <SuggestList
      list={sugs}
      anchor={box}
      onPick={(s, i) => {
        const v = suggestPickQuery(s, i, q);
        setQ(v);
        onPick(v);
      }}
    />
    </div>
  );
}

/** 地図で場所を選ぶボタンの字（分かった市区町村があれば、その名前を添える。そこを出して開く） */
const mapLabel = (r: { area?: { name: string } }) => (r.area ? `${r.area.name}の地図で場所を選ぶ` : "地図で場所を選ぶ");

/** 住所が見つからない・候補が複数・未対応の市区町村 */
export function NotOkPage({ query, result, onPick, onMap, onBack, backLabel, banner }: { query: string; result: Exclude<LookupResult, { status: "ok" }>; onPick: (address: string) => void; onMap: () => void; onBack: () => void; backLabel?: string; banner?: ReactNode }) {
  if (result.status === "not_found") {
    // 入力が足りない（番地だけ・都道府県だけ・市区町村だけ）ときは、見つからないのではなく、足りない所を言う（COPY-14。PC と同じ字）
    const vague = result.reason ? vagueInput(result.reason) : null;
    return (
      <>
        <Top title={vague ? "住所が足りません" : "住所が見つかりませんでした"} sub={`「${query}」`} onBack={onBack} backLabel={backLabel} />
        {banner}
        <div className="px-[16px] pt-[8px]">
          <Empty
            icon={<TriangleAlert size={30} strokeWidth={1.6} absoluteStrokeWidth color="#c99700" />}
            title={vague ? vague.title : result.miss ? `町名「${result.miss.typed}」が見つかりませんでした` : "入れ方を変えると見つかることがあります"}
            body={vague ? vague.body : result.miss ? MISS_BODY : "都道府県・市区町村から入力してください。建物名や部屋番号は外すと見つかりやすくなります。地番は「松戸市古ヶ崎四丁目3556-1」のように、町名のあとに地番を続けます。"}
          >
            <RetypeBox key={query} query={query} onPick={onPick} />
            <Primary onClick={onMap} icon={<MapIcon size={18} strokeWidth={1.8} absoluteStrokeWidth />}>
              {mapLabel(result)}
            </Primary>
          </Empty>
          <Note className="mt-[10px]">{DISCLAIMER}</Note>
        </div>
      </>
    );
  }
  if (result.status === "choose")
    return (
      <>
        <Top
          title={result.miss ? `町名「${result.miss.typed}」が見つかりませんでした` : result.near ? "近い名前の町が複数あります" : "当てはまる場所が複数あります"}
          sub={
            result.miss
              ? "同じ市区町村の町で探すときは、下から選んでください。違うときは町名を確かめて入れ直すか、地図で場所を選んでください"
              : result.near
                ? `「${query}」の町名を直して探します。物件の場所を選んでください`
                : result.omitted
                  ? "市区町村が書かれていないので、同じ町名の場所を探しました。物件の場所を選んでください"
                  : "物件の場所を選んでください"
          }
          onBack={onBack}
          backLabel={backLabel}
        />
        {banner}
        <div className="px-[16px] pt-[8px]">
          <ul className={`overflow-hidden ${CARD}`}>
            {result.candidates.slice(0, 10).map((c) => (
              <li key={c.matchedAddress} className="border-t border-[#eef2f6] first:border-t-0">
                <button onClick={() => onPick(c.matchedAddress)} className="flex min-h-[56px] w-full items-center gap-[12px] px-[12px] py-[8px] text-left active:bg-[#f5f8fc]">
                  <span className="flex shrink-0 items-center justify-center rounded-full bg-[#eef3fa]" style={{ width: 36, height: 36 }}>
                    <MapPin size={17} strokeWidth={1.8} absoluteStrokeWidth color={NAVY} />
                  </span>
                  <span className="min-w-0 flex-1 font-semibold leading-[1.3]" style={{ fontSize: 15, color: TEXT }}>
                    {c.matchedAddress}
                  </span>
                  <ChevronRight size={18} strokeWidth={1.8} absoluteStrokeWidth color="#a3adbd" className="shrink-0" />
                </button>
              </li>
            ))}
          </ul>
          {result.miss && (
            <div className="mt-[12px]">
              <RetypeBox key={query} query={query} onPick={onPick} />
              <Primary onClick={onMap} icon={<MapIcon size={18} strokeWidth={1.8} absoluteStrokeWidth />}>
                {mapLabel(result)}
              </Primary>
            </div>
          )}
          <Note className="mt-[10px]">
            {result.miss ? MISS_NOTE : result.omitted ? "無ければ、市区町村から入れ直すと一度で見つかります。" : "無ければ、都道府県から入れ直すと一度で見つかります。"}
            {DISCLAIMER}
          </Note>
        </div>
      </>
    );
  const city = shortAddress(result.matchedAddress).match(/^.+?[市区町村]/)?.[0] ?? "";
  return (
    <>
      <Top title={`${shortAddress(result.matchedAddress)} 付近`} sub={city ? `${city}は対応エリアの外です` : "対応エリアの外です"} onBack={onBack} backLabel={backLabel} />
      {banner}
      <div className="px-[16px] pt-[8px]">
        <div className={`overflow-hidden ${CARD}`}>
          <TileMap lat={result.lat} lng={result.lng} width={361} height={150} z={16}>
            {(project) => {
              const [x, y] = project([result.lng, result.lat]);
              return <span className="absolute rounded-full border-2 border-white bg-[#f0263a] shadow" style={{ left: x - 6, top: y - 6, width: 12, height: 12 }} />;
            }}
          </TileMap>
        </div>
        <div className="mt-[10px]">
          <Empty icon={<Search size={28} strokeWidth={1.6} absoluteStrokeWidth color="#9fb0c8" />} title={`${city || "この市町村"}はまだ未対応です`} body={`MICHILUは${AREA_LABEL}の市区町村に対応しています。市町村の公式サイトで「指定道路図」や「道路種別」を探してください。`}>
            <Primary href={`https://www.google.com/search?q=${encodeURIComponent(`${city} 建築基準法 道路種別`)}`} icon={<Search size={17} strokeWidth={2} absoluteStrokeWidth />}>
              Googleで探す
            </Primary>
          </Empty>
        </div>
        <Note className="mt-[10px]">{DISCLAIMER}</Note>
      </div>
    </>
  );
}
