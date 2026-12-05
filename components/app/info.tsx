"use client";

// スマホの「その他」から開く案内のシート：使い方・対応している市区町村・データの出典と時点・データの保存について。
// PC は調査デスクの重ねて開く画面（components/desk/overlays.tsx。ここはスマホの紺の見た目）。シートの動きは components/sheet.tsx
import { Download, Upload } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import { deskStorageKind } from "@/lib/app/menu";
import { bundleFileName, bundleSummary, EXPORTED_EVENT, importBundle, lastExported, makeBundle, noteExported, type BundleSummary } from "@/lib/backup";
import type { Municipality } from "@/lib/roadmap";
import { useMunicipalities } from "@/lib/app/muni-list";
import { BUILDING_DATA } from "@/lib/roadmap/building-data";
import { DEALS_DATA, DEALS_NOTE } from "@/lib/roadmap/deals";
import { HOSPITAL_SOURCE } from "@/lib/roadmap/facilities";
import { LAND_PRICE_DATA } from "@/lib/roadmap/land-price-data";
import { PARCEL_DATA } from "@/lib/roadmap/parcel-data";
import { AREA_LABEL } from "@/lib/roadmap/regions";
import { POI_DATA } from "@/lib/roadmap/poi";
import { SCHOOL_DATA } from "@/lib/roadmap/school-data";
import { STATION_DATA } from "@/lib/roadmap/walk";
import { ZONING_DATA } from "@/lib/roadmap/zoning-data";
import { CoverageBadge } from "../coverage";
import { Sheet } from "../sheet";
import { HEAD, LIGHT, TEXT } from "./r-ui";
import { NAVY } from "./ui";
import { GOOGLE_CITY_CONFIGURED } from "./city-3d";

/** 番号つきの手順（紺の丸） */
function Steps({ steps }: { steps: [string, string][] }) {
  return (
    <ol className="space-y-[12px]">
      {steps.map(([title, body], i) => (
        <li key={title} className="flex gap-[12px]">
          <span className="flex size-[28px] shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ fontSize: 14, background: NAVY }}>
            {i + 1}
          </span>
          <span className="min-w-0">
            <span className="block font-semibold leading-[1.35]" style={{ fontSize: 15, color: TEXT }}>
              {title}
            </span>
            {body && (
              <span className="mt-[2px] block leading-[1.6]" style={{ fontSize: 13, color: LIGHT }}>
                {body}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 紺の薄い地の注意書き */
function Callout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-[16px] rounded-[16px] px-[14px] py-[12px]" style={{ background: "#e8eef7" }}>
      <p className="font-bold leading-[1.3]" style={{ fontSize: 14, color: HEAD }}>
        {title}
      </p>
      <p className="mt-[4px] leading-[1.65]" style={{ fontSize: 13, color: "#3a4a66" }}>
        {children}
      </p>
    </div>
  );
}

export function AppHelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const steps: [string, string][] = [
    ["住所・地番・地図で調べる", "ホームの欄に住所か地番を入れて、キーボードの「検索」か → を押します。住所の無い土地は、右上の ≡ の「地図で選ぶ」。現地にいるときは、欄の右の「現在地」で今いる場所のまわりの地図を開き、物件に印を合わせて調べます。"],
    ["場所を確かめる", "上の見出しの住所と、街の模型（出せない端末では地図）の印が物件と合っているか見ます。ずれていたら、見出しの下の行の「場所を直す」。"],
    ["6つのタブを見る", "概要・道路・法令・ハザード・周辺・相場。上の街の模型は、タブに合わせて見せ方が変わります（指で横になぞると回ります。「大きく見る」で画面いっぱいにして、ずらす・回す・寄る・筆を押して地番を見る）。隣の土地は概要の配置図で、方角と接する長さの目安が分かります。"],
    ["公式の資料で確かめて記録する", "「要注意点と次にやること」の行を開き、窓口・現地で聞いた答えの札を押して「記録して済みにする」。概要の「調査の状況」の札の「確認を記録」からも書けます。記録はこの端末の中だけに残り、重説の下書き・調査メモに入ります。お気に入りは、物件の画面の右上と下の操作バーの ★。"],
    ["書類にする", "下の「書類・出力」か物件の画面の「レポートを作成」に、調査の流れの順で並んでいます。まず「要注意点と次にやること」、役所・法務局へは「窓口の照会文」と「地番の一覧」、現地へは「案内図」、まとめるときは「調査メモ」「物件概要書」（Excel で保存して編集できる。重説の下書きのコピーも）「結果の文面」。≡ の「書類の差出人」に会社名・担当者を入れると書類に入ります。"],
    ["照会を送る", "窓口の照会文のシートの「送る」で宛先（メール・FAX・電話）を確かめ、お使いのメール・FAX・電話のアプリを開きます。送るのはあなたのアプリで、MICHILU のサーバーには送らず、自動でも送りません。文面のひな形は ≡ の「照会の文面（ひな形）」で作れます。"],
  ];
  return (
    <Sheet title="使い方" open={open} onClose={onClose}>
      <Steps steps={steps} />
      <Callout title="MICHILUは判定をしません">国・自治体の公開データと公式地図への入口をまとめたツールです。データは参考情報で、重要事項説明などの最終確認は、必ず役所の窓口・公的な資料で行ってください。</Callout>
    </Sheet>
  );
}

const ORDER: Municipality["coverage"][] = ["full", "partial", "none", "outside", "unknown"];
/** 都道府県の並び（対応した順：関東の1都6県・中部・東北・近畿・中国・四国・九州沖縄・北海道） */
const PREF_ORDER: string[] = [
  ...["東京都", "神奈川県", "埼玉県", "千葉県", "茨城県", "栃木県", "群馬県"],
  ...["静岡県", "山梨県", "長野県", "愛知県", "岐阜県", "新潟県", "富山県", "石川県", "福井県"],
  ...["青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県"],
  ...["三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県"],
  ...["鳥取県", "島根県", "岡山県", "広島県", "山口県"],
  ...["徳島県", "香川県", "愛媛県", "高知県"],
  ...["福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"],
  "北海道",
];
const prefRank = (p: string) => (PREF_ORDER.includes(p) ? PREF_ORDER.indexOf(p) : 99);

export function AppCitiesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  // 一覧は大きいので、開いたときに読む（ふつうは手が空いたときに読み終えている。lib/app/muni-list.ts）
  const { list, failed } = useMunicipalities(open);
  return (
    <Sheet title={list ? `対応している市区町村（全${list.length}）` : "対応している市区町村"} open={open} onClose={onClose}>
      {list ? <CitiesBody all={list} /> : <p className="py-6 text-center text-[12.5px] leading-[1.7] text-muted">{failed ? "市区町村の一覧を読み込めませんでした。通信を確かめて、開き直してください。" : "読み込み中…"}</p>}
      <p className="mt-3 text-[11px] text-muted">一覧にない市区町村は「未対応」と表示されます。</p>
    </Sheet>
  );
}

function CitiesBody({ all }: { all: Municipality[] }) {
  const prefs = [...new Set(all.map((m) => m.pref))].sort((a, b) => prefRank(a) - prefRank(b));
  // スクロールさせないよう、都県ごとのタブで1つずつ見せる
  const [pref, setPref] = useState(prefs[0]);
  return (
    <>
      <div className="-mx-1 mb-3 flex flex-wrap gap-1.5">
        {prefs.map((p) => (
          <button
            key={p}
            onClick={() => setPref(p)}
            aria-pressed={p === pref}
            // 押した県も同じ太さの枠を持たせ、押す県を変えてもボタンの大きさ（行の高さ）が変わらないようにする
            className="press rounded-full border px-3 py-1 font-semibold leading-[1.5] transition-colors"
            style={{ fontSize: 12.5, background: p === pref ? NAVY : "#fff", borderColor: p === pref ? NAVY : "#dde5ee", color: p === pref ? "#fff" : TEXT }}
          >
            {p.replace(/[都府県]$/, "")}
          </button>
        ))}
      </div>
      {/* 都県を切り替えてもシートの高さが変わらないよう、全県の一覧を同じ枠に重ねて置き、いちばん高い県の高さにそろえる */}
      <div className="grid">
        {prefs.map((p) => (
          <div key={p} className={`col-start-1 row-start-1 space-y-2.5 ${p === pref ? "" : "invisible"}`} aria-hidden={p !== pref}>
            {ORDER.map((cov) => {
              const list = all.filter((m) => m.pref === p && m.coverage === cov);
              if (list.length === 0) return null;
              return (
                <div key={cov}>
                  <div className="mb-0.5 flex items-center gap-2">
                    <CoverageBadge coverage={cov} />
                    <span className="text-[11px] text-muted">{list.length}</span>
                  </div>
                  <p className="text-[11.5px] leading-[1.65] text-ink">{list.map((m) => m.name).join("、")}</p>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

/** データの出典と時点 */
export function AppSourcesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows: [string, string][] = [
    ["住所検索・市区町村の判定", "国土地理院の住所検索 API（入れた住所と座標は、この API にだけ送られます。MICHILU のサーバーには送りません）"],
    ["道路種別の地図・問い合わせ先", `${AREA_LABEL}の市区町村の公開ページ（毎週リンクを自動で確認）`],
    ["用途地域など（都市計画）", `都市計画決定GISデータ（国土交通省）${ZONING_DATA.edition}`],
    ["地番・筆の形", `登記所備付地図データ（法務省）${PARCEL_DATA.edition}・市町村の地番参考図`],
    ["建物", `3D都市モデル PLATEAU（国土交通省）${BUILDING_DATA.edition ?? ""}`],
    ["地価", `地価公示・都道府県地価調査（国土数値情報）${LAND_PRICE_DATA.edition}`],
    ...(DEALS_DATA.url ? ([["取引事例", `不動産情報ライブラリ（国土交通省）の取引価格・成約価格 ${DEALS_DATA.periods}。${DEALS_NOTE}`]] as [string, string][]) : []),
    ["学区", `小学校区・中学校区（国土数値情報）${SCHOOL_DATA.edition}`],
    ["駅", `鉄道データ（国土数値情報）${STATION_DATA.year}年。駅の出入口の位置は © OpenStreetMap contributors（ODbL）${STATION_DATA.doorsDate}時点`],
    ["周辺施設", `© OpenStreetMap contributors（ODbL）${POI_DATA.date}時点${HOSPITAL_SOURCE ? `。病院は${HOSPITAL_SOURCE}` : ""}`],
    ["ハザード", "重ねるハザードマップ（国土交通省・国土地理院）を開くたびに読む"],
    ["避難場所", "指定緊急避難場所データ（国土地理院）を開くたびに読む"],
    ["地図・航空写真・道のり", "地理院タイル・地理院地図Vector（国土地理院）"],
    ["天気（ホームの空）", "気象庁のアメダス（東京・大手町）の10分ごとの観測（雨量・日照・気温・湿度・風）と天気予報（東京地方）を、開いている間 10 分ごとに直接読む。雲・雨・雪・霧・霞（湿度）の見た目に使うだけで、天気の案内ではない。住所や端末の情報は送らない"],
    ["雲・雨・雷（ホームの空）", "気象庁のひまわり画像（可視・赤外。日本域、2.5 分ごと）から雲の濃さと高さ、高解像度降水ナウキャスト（5 分ごと）から雨の強さ、雷ナウキャスト（10 分ごと）から発雷の向きを、開いている間 5〜10 分ごとに直接読む。見た目に使うだけで、気象の案内ではない"],
    ["地球から降りる演出（調べたとき）", "NASA GIBS の Blue Marble（地形と海底の陰影つき）と、日の暮れたあとは夜の街明かり（VIIRS、2012年）。近づいてからは地理院タイル（全国最新写真（シームレス）・標高タイル・最適化ベクトルタイルの道路中心線。国土地理院）を、時間帯の色・山の立体と陰影・夜の道路の光に加工して表示。雲の模様は MICHILU が作ったもの。調べている間に向かう都道府県の上空の位置は、総務省統計局「令和2年国勢調査 小地域（町丁・字等別）境界データ」（e-Stat）の代表点と人口から MICHILU が計算したもの。読むのは地図の絵だけで、住所は送らない"],
    ["街並み（ホームの帯）", (GOOGLE_CITY_CONFIGURED ? "Google の実写 3D（Google Maps。撮影から作った街の立体。開いたときに 1 回読み、端末には残さない。帯の右下にロゴと出典）。空・雲・天気・窓の明かり・東京タワー（模型と照明）・航空障害灯は MICHILU が描いたもの。Google を読めないときの街は、" : "") + "3D都市モデル PLATEAU（国土交通省。港区・渋谷区・目黒区・品川区・世田谷区・大田区・杉並区・狛江市・調布市・川崎市）の建物と植生、地理院タイル（シームレス空中写真・標高・道路中心線。国土地理院）を加工して作成。東京タワーは公開の寸法から作った模型、点灯は東京タワー公式の決まり。富士山・丹沢などの山並みは地理院の標高から"],
  ];
  return (
    <Sheet title="データの出典と時点" open={open} onClose={onClose}>
      <dl className="divide-y divide-line/70">
        {rows.map(([k, v]) => (
          <div key={k} className="py-2">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className="text-[13.5px] leading-[1.55] text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {GOOGLE_CITY_CONFIGURED && (
        <p className="mt-2 text-[11.5px] leading-[1.6] text-muted">
          ホームの帯の街並み（Google Maps）は、
          <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer" className="underline">
            Google マップ／Google Earth 追加利用規約
          </a>
          と
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline">
            Google プライバシーポリシー
          </a>
          に従って表示しています。
        </p>
      )}
      <p className="mt-2 text-[11.5px] leading-[1.6] text-muted">国・自治体の公開データを加工して表示しています。データは参考情報で、最新の状況や法的な判断は、役所の窓口・公的な資料で確認してください。</p>
    </Sheet>
  );
}

/** 最後に書き出した日時（書き出すと読み直す。スマホの ≡ のメニューと、PC の設定の行） */
export function useLastExported(): number | null {
  return useSyncExternalStore(
    (cb) => {
      addEventListener(EXPORTED_EVENT, cb);
      addEventListener("storage", cb);
      return () => {
        removeEventListener(EXPORTED_EVENT, cb);
        removeEventListener("storage", cb);
      };
    },
    lastExported,
    () => null,
  );
}

/** 端末のデータを消されにくくするよう、ブラウザに頼む（書き出す・読み込むを押したときだけ。PC・iPad。断られても何もしない） */
function askPersist(): void {
  try {
    void navigator.storage?.persist?.().catch(() => {});
  } catch {
    // 頼めないブラウザでは何もしない
  }
}

/**
 * データの保存について（Safari とホーム画面のアプリで条件が違う）。desk は PC・iPad の設定から開いたとき（CMP-03）：
 * Windows・Mac では Safari の 7 日の行を出さず、会社の PC の一言にする
 */
export function StorageSheet({ open, onClose, standalone, onImported, desk }: { open: boolean; onClose: () => void; standalone: boolean; /** 読み込んだあと（履歴・お気に入りを読み直す） */ onImported?: () => void; desk?: boolean }) {
  const [msg, setMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  // 読み込む前の確認（書き出した日時・件数・最初の3件）
  const [pending, setPending] = useState<{ text: string; summary: Extract<BundleSummary, { ok: true }> } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // PC・iPad の分け方（ブラウザの名のりは最初に 1 回読む。ホーム画面のアプリかは、そのときの standalone で）
  const [ua] = useState(() => (typeof navigator === "undefined" ? { name: "", touch: 0 } : { name: navigator.userAgent, touch: navigator.maxTouchPoints ?? 0 }));
  const where = deskStorageKind(ua.name, ua.touch, standalone);
  const pcOnly = desk && where.kind === "pc";
  const all: [string, string][] = [
    ["どこに残るか", "履歴・お気に入り・確認の記録・済んだ印・現地の写真・書類の差出人・照会の文面（ひな形）・照会の宛先・地図で直した物件の場所・「この筆で進める」を押した筆・PC で開いていたカルテの項目と確認の記録のシート（そのタブの中だけ。タブを閉じると消えます）は、すべてこの端末のブラウザの中にあります。MICHILU のサーバーには送りません。"],
    ["Safari とホーム画面のアプリ", "保存場所が別です。片方で調べた物件は、もう片方には出ません。"],
    ["Safari で使っているとき", "Safari を使った日が7日分たまる間に MICHILU を一度も開かないと、Safari が保存データを消すことがあります。カレンダーの7日ではなく、Safari を使わない日は数えません。MICHILU を開けば数え直しです。"],
    ["ホーム画面のアプリで使っているとき", "アプリを開くたびに数え直されるため、この条件では消えない想定です。ただしアプリを削除すると消えます。"],
    ["ほかに消える場合", "設定で Web サイトデータを削除したとき、端末の容量が足りないとき、プライベートブラウズ（保存されません）。"],
    ["機種変更・別の端末", "引き継がれません。「書き出す」でファイルにして、新しい端末で「読み込む」。読み込みは足すだけで、いまの記録は消しません（書類の差出人は、読み込む端末でまだ入れていないときだけ入ります。現地の写真は書き出しに入りません）。"],
  ];
  // Windows・Mac（PC）では、ホーム画面のアプリの行は出さない。Safari の 7 日の行は Mac の Safari だけ
  const rows = pcOnly ? all.filter(([k]) => k !== "Safari とホーム画面のアプリ" && k !== "ホーム画面のアプリで使っているとき" && (where.safari || k !== "Safari で使っているとき")) : all;
  /** 1つのファイル（JSON）にまとめ、共有シート（iPhone）かダウンロードで保存する。端末の中で作る */
  const exportNow = async () => {
    if (desk) askPersist();
    const text = JSON.stringify(makeBundle(), null, 1);
    const name = bundleFileName();
    const f = new File([text], name, { type: "application/json" });
    try {
      if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: "MICHILU の調査記録" });
        noteExported();
        setMsg({ text: `書き出しました（${name}）。共有先に保存されています。` });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
    const url = URL.createObjectURL(f);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    noteExported();
    setMsg({ text: `${name} をダウンロードしました。` });
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const summary = bundleSummary(text);
    if (!summary.ok) {
      setPending(null);
      setMsg({ text: summary.reason, warn: true });
    } else {
      setMsg(null);
      setPending({ text, summary });
    }
  };
  const apply = () => {
    if (!pending) return;
    if (desk) askPersist();
    const r = importBundle(pending.text);
    const a = r.added;
    const other = a.other ? `・差出人・照会・地図で直した場所・筆 ${a.other}件` : "";
    setMsg(r.ok ? { text: `読み込みました。履歴 ${a.history}件・お気に入り ${a.favorites}件・確認の記録 ${a.records}件・済んだ印 ${a.checklist}件${other}を足しました（元の記録はそのまま）。` } : { text: "読み込めませんでした。", warn: true });
    setPending(null);
    onImported?.();
  };
  const fmt = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "不明" : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  return (
    <Sheet title="調査記録の書き出し・読み込み" open={open} onClose={onClose}>
      <p className="text-[13px] leading-[1.6] text-ink">
        履歴・お気に入り・確認の記録・済んだ印・書類の差出人・照会の文面と宛先などを1つのファイルにまとめます。{desk ? "ブラウザのデータ削除や、端末を替えるときの備えに。" : "機種変更や、Safari のデータ削除への備えに。"}
      </p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => void exportNow()} className="press flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-[14px] font-semibold leading-none text-white" style={{ fontSize: 15, background: NAVY }}>
          <Download size={17} strokeWidth={2} absoluteStrokeWidth />
          書き出す
        </button>
        <button onClick={() => file.current?.click()} className="press flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-[14px] border bg-white font-semibold leading-none" style={{ fontSize: 15, color: NAVY, borderColor: "#c9d5e6" }}>
          <Upload size={17} strokeWidth={2} absoluteStrokeWidth />
          読み込む
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="書き出したファイルを選ぶ"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {pending && (
        <div className="mt-3 rounded-2xl border border-line bg-white px-4 py-3">
          <p className="text-[14px] font-bold text-ink">このファイルを読み込みますか？</p>
          <p className="mt-1 text-[13px] leading-[1.7] text-ink">
            書き出した日時：{fmt(pending.summary.exportedAt)}
            <br />
            履歴 {pending.summary.history}件・お気に入り {pending.summary.favorites}件・確認の記録 {pending.summary.records}件
            {pending.summary.extras.length > 0 && (
              <>
                <br />
                ほかに：{pending.summary.extras.join("・")}
              </>
            )}
            {pending.summary.first.length > 0 && (
              <>
                <br />
                例：{pending.summary.first.join("、")}
              </>
            )}
          </p>
          <p className="mt-1 text-[12px] leading-[1.6] text-muted">足すだけで、いまの記録は消しません。同じ物件・同じ確認事項は新しい方を残します。</p>
          <div className="mt-2 flex gap-2">
            <button onClick={apply} className="press h-[40px] flex-1 rounded-full font-semibold leading-none text-white" style={{ fontSize: 14, background: NAVY }}>
              読み込む
            </button>
            <button onClick={() => setPending(null)} className="press h-[40px] flex-1 rounded-full border bg-white font-semibold leading-none" style={{ fontSize: 14, color: NAVY, borderColor: "#c9d5e6" }}>
              やめる
            </button>
          </div>
        </div>
      )}
      {msg && <p className={`mt-3 text-[13px] leading-[1.6] ${msg.warn ? "text-[#c2561f]" : "text-ink"}`}>{msg.text}</p>}
      <dl className="mt-3 divide-y divide-line/70">
        {rows.map(([k, v]) => (
          <div key={k} className="py-2">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className="text-[13.5px] leading-[1.6] text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {pcOnly ? (
        <Callout title="会社の PC で使うとき">会社の PC では、ブラウザを閉じるとデータを消す設定のことがあります。ときどき書き出しておくと安心です。</Callout>
      ) : desk && where.kind === "ipad" ? (
        <Callout title="ホーム画面に追加すると消えにくくなります">Safari の共有ボタンから「ホーム画面に追加」したアプリで使うと、7 日の条件では消えません。追加したアプリは Safari とは別の保存場所になるので、履歴は引き継がれません（書き出して読み込めば移せます）。</Callout>
      ) : (
        <Callout title={standalone ? "ホーム画面のアプリで開いています" : "ホーム画面に追加すると消えにくくなります"}>
          {standalone ? "この開き方なら、Safari の7日の条件は当てはまりません。念のため、ときどき書き出しておくと安心です。" : "右上の ≡ の「ホーム画面に追加」から追加できます。追加したアプリは Safari とは別の保存場所になるので、履歴は引き継がれません（書き出して読み込めば移せます）。"}
        </Callout>
      )}
    </Sheet>
  );
}
