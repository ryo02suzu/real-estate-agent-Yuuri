"use client";

// 確認の記録：項目（道路・都市計画・建築の注意点・ハザード・周辺環境・地番・土地）の確認事項を1つずつ、確認済み・確認した方法・
// 出典・メモとして端末の中に残す（サーバーには送らない）。上に自動で取れた情報と次にやること、その下に確認事項。
// 全部が済むまで項目は「確認済み」にならない（一部確認）。保存できたかはその場で知らせる。MICHILU は判定しない（メモは自由記述）
import { Check, ChevronDown, ExternalLink, Phone, Trash2 } from "lucide-react";
import { useState } from "react";
import { noteMapOpen, roadMapKind, useMapOpened } from "@/lib/app/map-visit";
import { answerPatch, fieldsOf, fieldValue, firstSide, sideConflict, sideValue, sourceOnMethod, tickChange, withUnit, type ResultField } from "@/lib/app/todo";
import type { Action } from "@/lib/app/triage";
import { parsePhones } from "@/lib/phone";
import { METHODS, RECORD_ITEMS, removeRecord, writeRecord, type Method, type PropertyRecords, type RecordTopic, type SubRecord } from "@/lib/records";
import { deptLabel } from "@/lib/roadmap/dept";
import { useDesktop } from "@/lib/use-desktop";
import type { Contact, ResolvedLink } from "@/lib/roadmap/municipalities";
import { MapIcon } from "../icons";
import { useMapHref } from "../result-view";
import { RetryButton } from "../retry-button";
import { Sheet } from "../sheet";
import type { Checklist } from "../triage-sheet";
import { StatusChip } from "./research";
import type { TopicStatus } from "./status";
import { Answer } from "./todo-sheet";
import { STATUS } from "./tokens";
import { NAVY } from "./ui";

const when = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * 道路の記録のシートに出す、公式の地図と窓口（R2b）。調査の状況の「道路：…未確認（〇〇市の公式道路図で）」を押すと、このシートが開く。
 * 前は記録の欄だけで、地図へも窓口へも行けなかった。ここから地図を開き、戻ってきて同じシートで記録する
 */
export type RoadRecordLinks = {
  /** 物件の地図（先頭が道路種別の図。公道かどうかの参考の地図だけの市もある） */
  links: ResolvedLink[];
  contact?: Contact;
  city: string;
  /** 道路種別の図がネットに無い市町村（非公開・区域外・調査中）：先頭の地図は「参考の地図」 */
  unpublished: boolean;
  /** PC：PDF の図を物件の場所を真ん中にして開く（地図のボタンと同じ。useMapHref） */
  desktop?: boolean;
};

export function RecordSheet({
  open,
  topic,
  pid,
  label,
  records,
  status,
  road,
  hints,
  actions,
  checklist,
  sides,
  onClose,
  onChange,
}: {
  open: boolean;
  topic: RecordTopic | null;
  /** 物件の鍵（lib/property-id.ts） */
  pid: string;
  /** 画面に出す名前（住所） */
  label: string;
  records: PropertyRecords;
  /** 項目の状態（取れた情報・次にやること） */
  status?: TopicStatus;
  /** 道路の項目のとき：公式の地図と窓口 */
  road?: RoadRecordLinks;
  /** データで読んだ値（答えの札の先頭に「データ」として出す。lib/app/todo.ts の dataHints） */
  hints?: Record<string, string>;
  /** 次にやること（答えの出典の窓口・済みにするやること） */
  actions?: Action[];
  /** 次にやることの済んだ印（やることの答えがそろったら済みにする。道路は道路種別と幅員。R4・D10。lib/app/todo.ts の tickChange） */
  checklist?: Checklist;
  /** 物件が接する道路の方角（「北側」など。lib/app/todo.ts の roadSides）。2 つ以上なら、道路種別・幅員を方角ごとに書ける（R6） */
  sides?: string[];
  onClose: () => void;
  onChange: (records: PropertyRecords) => void;
}) {
  // 開いている確認事項（方法・出典・メモの欄）
  const [openSub, setOpenSub] = useState<string | null>(null);
  const [saved, setSaved] = useState<"ok" | "fail" | null>(null);
  // 書き出しの場所の言い方：スマホは下のメニューの「その他」、PC・iPad（横）は上の歯車の「設定」（PC に「その他」は無い。確かめ 8 の M1）
  const desk = useDesktop();
  // 記録で済みにした・済みを外した次にやること（シートを閉じるまで知らせる）
  const [ticked, setTicked] = useState<{ title: string; on: boolean } | null>(null);
  // この物件の公式の地図を開いたか（答えの札を押したときの方法の初めの値。lib/app/map-visit.ts）。道路の答えには道路種別の図だけ、
  // ハザードの答えにはハザードマップだけを使う（lib/app/todo.ts の MapVisits）
  const visits = { road: useMapOpened(pid, ["road"]), hazard: useMapOpened(pid, ["hazard"]) };
  // 道路が 2 本以上のとき、どの道路の答えか（R6）。道路種別と幅員で同じ方角を使う（前は別々で、幅員を開くと「1本だけ」に戻り、
  // 方角の無い幅員になっていた）。選んでいなければ、方角ごとの答えのある最初の方角（無ければ 1本だけ）
  const [pickedSide, setSide] = useState<string | null | undefined>(undefined);
  if (!open || !topic) return null;
  const item = RECORD_ITEMS[topic];
  const recs = records.items[topic] ?? {};
  const done = item.subs.filter((s) => recs[s.id]?.done).length;
  const roadSides = topic === "road" && (sides?.length ?? 0) >= 2 ? sides : undefined;
  const side = pickedSide !== undefined ? pickedSide : firstSide([recs.kind?.note, recs.width?.note], roadSides ?? []);
  // やることの答えがそろったら（道路は道路種別と幅員）次にやることを済みにし、答えを全部消したら MICHILU が付けた済みだけを外す
  // （R4・D10。決まりは tickChange）
  // 記録ごと消すと 2 つのやることの答えが消えることがある（盛土・砂防）ので、変わるやることを全部付け外す（確かめ直し 6 の 3）
  const tick = (sub: string, after: PropertyRecords) => {
    const changes = checklist && actions ? tickChange(records, after, topic, sub, checklist, actions) : [];
    if (!changes.length) return;
    for (const c of changes) checklist!.mark(c.id, c.on);
    const titles = changes.map((c) => actions!.find((a) => a.id === c.id)?.title).filter((t): t is string => !!t);
    if (titles.length) setTicked({ title: titles.join("」「"), on: changes[0].on });
  };
  const write = (sub: string, patch: Partial<Omit<SubRecord, "at">>) => {
    const cur = recs[sub];
    const r = writeRecord(pid, label, topic, sub, { done: cur?.done ?? false, method: cur?.method, source: cur?.source, note: cur?.note, ...patch });
    onChange(r.records);
    setSaved(r.saved ? "ok" : "fail");
    if (r.saved) tick(sub, r.records);
  };
  // 答えの札を押した（数字を書いて「記録」を押した）：答えをメモに入れて確認済みにする。方法・出典は黙って決めない（R5）
  const answer = (sub: string, action: string, f: ResultField, value: string, side?: string | null) =>
    write(sub, answerPatch(recs[sub], f, value, { action, visits, where: actions?.find((a) => a.id === action)?.where, city: road?.city, side }));
  // 確かめた方法を変えた：MICHILU が入れた出典（地図の名前・窓口）なら新しい方法の出典に入れ替える（書き換えた出典はそのまま。11）
  const setMethod = (sub: string, method: Method | undefined) => {
    const r = recs[sub];
    const action = fieldsOf(topic, sub)[0]?.action ?? "";
    const o = { action, where: actions?.find((a) => a.id === action)?.where, visits, city: road?.city };
    write(sub, { method, source: sourceOnMethod(r?.source, r?.method, method, o) });
  };
  const close = () => {
    setTicked(null);
    setSide(undefined);
    onClose();
  };
  const remove = (sub: string) => {
    const r = removeRecord(pid, topic, sub);
    onChange(r.records);
    setSaved(r.saved ? "ok" : "fail");
    if (r.saved) tick(sub, r.records);
    if (openSub === sub) setOpenSub(null);
  };

  return (
    <Sheet title={`${item.label}の確認を記録`} open onClose={close}>
      {/* 確認事項を開いても（方法・出典・メモの欄が出ても）シートの大きさが変わらないよう、はじめから高さを取っておく */}
      <div className="min-h-[min(78dvh,680px)]">
      {status && (
        <div className="rounded-2xl bg-mint px-4 py-3">
          <div className="flex items-center gap-2">
            <StatusChip status={status.status}>{status.chip}</StatusChip>
            <span className="text-[12px] text-muted">
              {done}/{item.subs.length} 件を確認済み
            </span>
          </div>
          <p className="mt-2 text-[14px] leading-[1.6] text-ink">{status.value}</p>
          <p className="mt-1 text-[12.5px] leading-[1.6] text-muted">次にやること：{status.hint}</p>
          {topic === "road" && road && <RoadLinks road={road} pid={pid} />}
          {/* 読めなかったときは、ここでも読み直せる */}
          {status.status === "failed" && !!status.retry?.length && (
            <p className="mt-2">
              <RetryButton source={status.retry} what={status.label} />
            </p>
          )}
        </div>
      )}
      <ul className="mt-2 divide-y divide-line">
        {item.subs.map((s) => {
          const r = recs[s.id];
          const isOpen = openSub === s.id;
          const on = !!r?.done;
          return (
            <li key={s.id} className="py-1">
              <div className="flex items-center gap-1">
                <button onClick={() => write(s.id, { done: !on })} aria-pressed={on} aria-label={`${s.label}を${on ? "未確認に戻す" : "確認済みにする"}`} className="press flex size-[44px] shrink-0 items-center justify-center">
                  <span className="flex size-[26px] items-center justify-center rounded-full border-2 transition-colors duration-150" style={{ borderColor: on ? STATUS.confirmed.color : "#aeb8c8", background: on ? STATUS.confirmed.color : "transparent" }}>
                    {on && <Check size={16} strokeWidth={3} absoluteStrokeWidth color="#fff" />}
                  </span>
                </button>
                <button onClick={() => setOpenSub(isOpen ? null : s.id)} aria-expanded={isOpen} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 py-1 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{s.label}</span>
                    {/* 書いた答え（メモ）を先に出す（前は「メモあり」とだけ出て、何を確かめたかが開かないと分からなかった。R3） */}
                    <span className="block truncate text-[12px] text-muted">{r ? [r.note?.trim(), on ? `確認済み ${when(r.at)}` : "未確認", r.method, r.source].filter(Boolean).join("・") : "方法・出典・メモを残せます"}</span>
                  </span>
                  <ChevronDown size={16} className={`shrink-0 text-muted transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
                </button>
              </div>
              <div className="expand" data-open={isOpen ? "1" : "0"} aria-hidden={!isOpen}>
                <div>
                  <div className="pb-3 pl-[48px] pr-1">
                    <Answers
                      sub={s.id}
                      topic={topic}
                      note={r?.note}
                      hints={hints}
                      sides={roadSides}
                      side={topic === "road" && (s.id === "kind" || s.id === "width") ? side : undefined}
                      onSide={setSide}
                      onAnswer={answer}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {METHODS.map((m) => {
                        const sel = r?.method === m;
                        return (
                          <button key={m} onClick={() => setMethod(s.id, sel ? undefined : m)} aria-pressed={sel} className="press h-[32px] rounded-full px-3 text-[13px] font-semibold" style={{ background: sel ? NAVY : "#eef2f7", color: sel ? "#fff" : "#26324a" }}>
                            {m}
                          </button>
                        );
                      })}
                    </div>
                    <input value={r?.source ?? ""} onChange={(e) => write(s.id, { source: e.target.value })} placeholder="出典（例：渋谷区 指定道路図、建築指導課 窓口）" aria-label={`${s.label}の出典`} className="mt-2 h-[42px] w-full rounded-xl border border-line bg-white px-3 text-[16px] text-ink placeholder:text-muted/70" />
                    <textarea value={r?.note ?? ""} onChange={(e) => write(s.id, { note: e.target.value })} placeholder="メモ（自由記述。MICHILU は判定しません）" aria-label={`${s.label}のメモ`} rows={2} className="mt-2 w-full rounded-xl border border-line bg-white px-3 py-2 text-[16px] leading-[1.5] text-ink placeholder:text-muted/70" />
                    {r && (
                      <button onClick={() => remove(s.id)} className="mt-1 flex h-[36px] items-center gap-1 text-[12.5px] text-muted">
                        <Trash2 size={14} />
                        この記録を消す
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {ticked && (
        <p className="mt-2 text-[12.5px] font-semibold leading-[1.6]" style={{ color: ticked.on ? STATUS.confirmed.color : undefined }}>
          {ticked.on ? `次にやること「${ticked.title}」を済みにしました。` : `答えを消したので、次にやること「${ticked.title}」の済み（MICHILU が付けた印）を外しました。`}
        </p>
      )}
      <p className={`mt-2 text-[12px] leading-[1.6] ${saved === "fail" ? "text-[#c2561f]" : "text-muted"}`}>
        {saved === "fail"
          ? "保存できませんでした。端末の空き容量と、プライベートブラウズでないことを確かめてください。"
          : saved === "ok"
            ? "保存しました（この端末の中だけ。MICHILU のサーバーには送りません）。"
            : `記録はこの端末の中だけに残ります。機種変更に備えた書き出しは${desk ? "「設定」（歯車のボタン）" : "「その他」"}の「調査記録の書き出し・読み込み」から。`}
      </p>
      </div>
    </Sheet>
  );
}

/** 道路の記録のシートの、公式の地図（物件の場所で開く）・隣の図・窓口（電話）。地図を開いたら覚える（lib/app/map-visit.ts） */
function RoadLinks({ road, pid }: { road: RoadRecordLinks; pid: string }) {
  const contact = road.contact;
  const phone = contact?.phone ? parsePhones(contact.phone)[0] : undefined;
  return (
    <>
      {road.links[0] && <RoadMapLink link={road.links[0]} road={road} pid={pid} />}
      {contact && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] leading-[1.6] text-ink">
          <span>
            窓口：{deptLabel(road.city, contact.dept)}
            {contact.noPhoneInquiry ? "（電話では答えてもらえません。窓口で確認）" : ""}
          </span>
          {phone && !contact.noPhoneInquiry && (
            <a href={`tel:${phone.number.replace(/-/g, "")}`} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-white px-2 py-1 text-[11.5px] text-brand">
              <Phone size={12} aria-hidden />
              電話する
            </a>
          )}
        </p>
      )}
    </>
  );
}

function RoadMapLink({ link, road, pid }: { link: ResolvedLink; road: RoadRecordLinks; pid: string }) {
  const { href, neighborHref } = useMapHref(link, road.desktop);
  // 参考の地図（市道・道路種別の図の無い市町村）は、記録の方法を「公式サイト」にしない（lib/app/map-visit.ts の roadMapKind）
  const opened = () => noteMapOpen(pid, link, roadMapKind(link, road.unpublished));
  return (
    <>
      <a href={href} target="_blank" rel="noreferrer" onClick={opened} className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-ink active:scale-[0.99]">
        <MapIcon className="h-5 w-5 shrink-0 text-brand-light" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold leading-snug">{road.unpublished ? "参考の地図を開く" : `${road.city}の道路種別の図を開く`}</span>
          <span className="mt-0.5 block truncate text-[11.5px] text-muted">{link.label}</span>
        </span>
        <ExternalLink size={15} className="shrink-0 text-muted" aria-hidden />
      </a>
      {/* 物件が図の境に近いとき（ZIP の図は図面番号の案内で言うので出さない。R7） */}
      {neighborHref && link.sheet?.neighbor && !link.sheet.zip && (
        <a href={neighborHref} target="_blank" rel="noreferrer" onClick={opened} className="mt-1 inline-flex items-center gap-1 text-[12.5px] text-brand underline">
          <ExternalLink className="h-3 w-3" aria-hidden />
          隣の図 {link.sheet.neighbor.label} も開く
        </a>
      )}
    </>
  );
}

/**
 * 開いた確認事項の、確かめた答えの札（R4）。次にやることの「確かめた結果」の欄と同じ札（lib/app/todo.ts の RESULT_FIELDS）と、
 * データで読んだ値（「データ 42条2項」）。押すと記録して確認済みにする（もう一度押すと、その答えを消す）。幅員・接道の長さは数字を書いて「記録」。
 * 答えは窓口・図で確かめた言葉を写すためのもの（MICHILU の判定ではない）。
 * 道路種別・幅員（side が undefined でない）は、道路が 2 本以上なら方角ごとに書ける（R6。「北側 42条2項／東側 42条1項1号」。どれが前面道路かは
 * 判断しない）。方角ごとの答えと 1本だけの答えは混ぜない：もう一方の書き方の答えがあれば、それを見せておき、書く前に消してよいかを聞く
 * （前は 1本だけの答えのあとに方角の答えを書くと「42条2項／北側 42条1項1号」と混ざり、「1本だけ」で札を押すと方角ごとの答えが黙って消えていた）
 */
function Answers({
  sub,
  topic,
  note,
  hints,
  sides,
  side,
  onSide,
  onAnswer,
}: {
  sub: string;
  topic: RecordTopic;
  note?: string;
  hints?: Record<string, string>;
  /** 道路が 2 本以上のときの方角（「北側」など） */
  sides?: string[];
  /** 選んでいる方角（null は 1本だけ）。道路種別・幅員の欄だけ（ほかは undefined） */
  side?: string | null;
  onSide: (side: string | null) => void;
  onAnswer: (sub: string, action: string, f: ResultField, value: string, side?: string | null) => void;
}) {
  // 消える答えがあるときに、書く前に聞いている答え
  const [ask, setAsk] = useState<{ action: string; f: ResultField; value: string; drop: string[] } | null>(null);
  const fields = fieldsOf(topic, sub);
  if (!fields.length) return null;
  const sided = side !== undefined;
  // いまの方角で書くと消える、もう一方の書き方の答え（見せておく）
  const other = sided ? sideConflict(note, side) : [];
  const write = (action: string, f: ResultField, value: string) => {
    const drop = sided && value.trim() ? sideConflict(note, side) : [];
    if (drop.length) setAsk({ action, f, value, drop });
    else {
      setAsk(null);
      onAnswer(sub, action, f, value, side);
    }
  };
  return (
    <div className="mb-2.5">
      {sided && sides && (
        <div className="mb-2">
          <p className="text-[12px] font-semibold text-[#41506a]">どの道路か</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {[null, ...sides].map((x) => (
              <Answer
                key={x ?? "one"}
                on={side === x}
                onClick={() => {
                  setAsk(null);
                  onSide(x);
                }}
              >
                {x ?? "1本だけ"}
              </Answer>
            ))}
          </div>
        </div>
      )}
      {other.length > 0 && (
        <p className="mb-1.5 text-[11.5px] leading-[1.55] text-muted">
          {side ? "1本だけの答え" : "方角ごとの答え"}：{other.join("／")}
        </p>
      )}
      <p className="text-[12px] font-semibold text-[#41506a]">確かめた答え（押すと記録して確認済みに）</p>
      {fields.map(({ action, field: f }) => {
        const cur = sided ? sideValue(note, side) : fieldValue(note, f);
        const hint = hints?.[`${f.topic}.${f.sub}`];
        const put = (v: string) => write(action, f, cur === v ? "" : v);
        return (
          <div key={action} className="mt-1.5">
            {fields.length > 1 && <p className="mb-1 text-[11.5px] text-muted">{f.label}</p>}
            {(hint || f.chips.length > 0) && (
              <div className="flex flex-wrap gap-1.5">
                {hint && (
                  <Answer on={cur === hint} data onClick={() => put(hint)}>
                    <span className="text-[10.5px] font-bold opacity-70">データ</span>
                    {hint}
                  </Answer>
                )}
                {f.chips.map((c) => (
                  <Answer key={c} on={cur === c} onClick={() => put(c)}>
                    {c}
                  </Answer>
                ))}
              </div>
            )}
            {f.unit && <UnitAnswer key={`${side}|${cur}`} field={f} value={cur} onSave={(v) => write(action, f, v)} />}
          </div>
        );
      })}
      {ask && (
        <div className="mt-2 rounded-xl bg-[#fff1d6] px-3 py-2 text-[12px] leading-[1.6] text-[#8a4f3a]">
          <p>
            {side
              ? `1本だけの答え（${ask.drop.join("／")}）を消して、${side}の答え「${withUnit(ask.f, ask.value)}」にしますか？`
              : `方角ごとの答え（${ask.drop.join("／")}）を消して、1本だけの答え「${withUnit(ask.f, ask.value)}」にしますか？`}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Answer
              on={false}
              onClick={() => {
                onAnswer(sub, ask.action, ask.f, ask.value, side);
                setAsk(null);
              }}
            >
              消して書く
            </Answer>
            <Answer on={false} onClick={() => setAsk(null)}>
              やめる
            </Answer>
          </div>
        </div>
      )}
    </div>
  );
}

/** 数字の答え（幅員・接道の長さ）：数字を書いて「記録」（単位は自動で付く：「3.6」→「3.6m」） */
function UnitAnswer({ field: f, value, onSave }: { field: ResultField; value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(() => (f.unit && value.endsWith(f.unit) && /^[\d.]+$/.test(value.slice(0, -f.unit.length)) ? value.slice(0, -f.unit.length) : ""));
  const ok = /^[\d.．０-９]+$/.test(v.trim());
  return (
    <form
      className="mt-1.5 flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSave(v);
      }}
    >
      <span className="relative min-w-0 flex-1">
        <input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" placeholder={f.placeholder} aria-label={`${f.label}（数字）`} className="h-[38px] w-full rounded-xl border border-line bg-white py-0 pl-3 pr-8 text-[16px] text-ink placeholder:text-muted/70" />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[14px] text-muted">{f.unit}</span>
      </span>
      <button type="submit" disabled={!ok} className="press h-[38px] shrink-0 rounded-full px-3 text-[13px] font-semibold" style={{ background: ok ? NAVY : "#eef2f7", color: ok ? "#fff" : "#26324a" }}>
        記録
      </button>
    </form>
  );
}
