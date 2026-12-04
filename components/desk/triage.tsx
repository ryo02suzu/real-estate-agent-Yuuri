"use client";

// PC の「要注意点と次にやること」（真ん中に重ねて開く）。中身はスマホ・共有の文・調査メモと同じ lib/app/triage.ts。
// 要注意（データで分かった注意点）・要確認（自分で確かめること）・次にやること（済んだ印はスマホと同じく端末に残る。lib/checklist.ts）。
// 法令上の判断（再建築の可否など）はしない
import { ChevronDown, ClipboardCopy, ExternalLink, Phone } from "lucide-react";
import { useState } from "react";
import { docText } from "@/lib/app/doc";
import { todoDoc } from "@/lib/app/report";
import { TRIAGE_NOTE, type Action, type Issue, type Triage } from "@/lib/app/triage";
import { buildTodo, RESULT_FIELDS, resultChips } from "@/lib/app/todo";
import { actionMapKind, noteMapOpen } from "@/lib/app/map-visit";
import type { PropertyRecords, RecordTopic } from "@/lib/records";
import type { Ok } from "../app/use-property";
import { copyText, Overlay } from "./ui";
import { RetryAllButton, useReloadNeeded } from "../retry-button";
import { itemList } from "@/lib/app/load-words";

export function TriageOverlay({ result, triage, checklist, records, title, onClose, onRecord, pid }: { result: Ok; triage: Triage; checklist: { done: Set<string>; toggle: (id: string) => void }; /** 確認の記録（コピーの「確かめた結果」） */ records: PropertyRecords; title: string; onClose: () => void; onRecord: (t: RecordTopic) => void; /** 物件の鍵（地図を開いたことを覚える。lib/app/map-visit.ts） */ pid: string }) {
  const warns = triage.issues.filter((i) => i.level === "warn");
  const checks = triage.issues.filter((i) => i.level === "check");
  const left = triage.actions.filter((a) => !checklist.done.has(a.id)).length;
  // 行き先（法務局・市区町村の窓口・ハザードマップ・県などの担当・水道ガス・現地）ごとにまとめる（スマホの「要注意点と次にやること」と
  // 同じ lib/app/todo.ts の buildTodo。まとまりの中は、問題につながるやることを先に、次に優先の順。D10）
  const { groups } = buildTodo(triage, result.municipality.name, result.municipality.pref);
  // 道路種別の図がネットに無い市町村（非公開・区域外・調査中）。やることのリンクの地図は参考の地図として覚える（lib/app/map-visit.ts）
  const coverage = result.municipality.coverage;
  const offline = coverage === "none" || coverage === "outside" || coverage === "unknown";
  // 新しい版が出た・ログインが切れたと分かったら、読めなかったデータの行でそう言う（ボタンは「ページを読み込み直す」）
  const reload = useReloadNeeded();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    // 書類の「要注意点と次にやること」・スマホのコピーと同じ文（題・物件の行と地番・作成日・確かめた結果。D15）。前は住所の 1 行と
    // 一覧だけで、地番も日付も無かった
    if (await copyText(docText(todoDoc(result, triage, checklist.done, new Date(), (a) => resultChips(a.id, records))))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };
  return (
    <Overlay
      title="要注意点と次にやること"
      hint={title}
      onClose={onClose}
      actions={
        <button type="button" className="btn small" onClick={copy}>
          <ClipboardCopy size={15} aria-hidden />
          {copied ? "コピーしました" : "一覧をコピー"}
        </button>
      }
    >
      <p className="desk-small mt-0">{TRIAGE_NOTE}</p>
      {triage.pending.length > 0 && (
        <p className="desk-note mt-2 flex items-center gap-2">
          <span className="desk-loading" aria-hidden />
          {itemList(triage.pending)}を読み込んでいます…
        </p>
      )}
      {triage.failed.length > 0 && (
        <p className="placenote warn mt-2">
          読めなかったデータ：{itemList(triage.failed)}
          {reload && `。${reload.split("。")[0]}`}
          <RetryAllButton count={triage.failed.length} tone="desk" className="ml-1.5" />
        </p>
      )}

      <p className="desk-datehead mt-4">要注意（データで分かった注意点）</p>
      {warns.length ? (
        <div className="desk-list">
          {warns.map((i) => (
            <IssueRow key={i.id} issue={i} />
          ))}
        </div>
      ) : (
        // 読めなかったデータがあるときは「要注意はありません」と言わない（見出しの「要注意 —」と同じ。前は洪水のタイルを読めなくても
        // 「注意する点は見つかっていません」と出ていた）
        <p className="desk-empty py-4">
          <b>{triage.pending.length ? "読み込んでいます" : triage.failed.length ? "読めなかったデータがあります" : "要注意はありません"}</b>
          {triage.pending.length ? "読み込みが終わると、ここに出ます。" : triage.failed.length ? "読めたデータでは見つかっていません。読み直すと、ここに出ることがあります。" : "データで分かる範囲では、注意する点は見つかっていません。"}
        </p>
      )}
      <p className="desk-datehead mt-4">要確認（自分で確かめること）</p>
      {checks.length ? (
        <div className="desk-list">
          {checks.map((i) => (
            <IssueRow key={i.id} issue={i} />
          ))}
        </div>
      ) : (
        <p className="hint">ありません。</p>
      )}
      <p className="desk-datehead mt-4">次にやること（{left ? `あと${left}件` : "すべて済み"}）</p>
      <p className="desk-small mt-0">印は進み具合に入ります。窓口・公式の図で確かめた答えは「確かめた結果を記録」で残すと、調査の状況と書類（重説の下書き・調査メモ）にも入ります。</p>
      {groups.map((g) => (
        <div key={g.key} className="mt-2">
          <p className="desk-small mt-0">
            <b>{g.title}</b>　{g.sub}　{g.items.filter((it) => checklist.done.has(it.action.id)).length}/{g.items.length}
          </p>
          <div className="desk-list">
            {g.items.map(({ action: a }) => (
              <ActionRow key={a.id} action={a} done={checklist.done.has(a.id)} onToggle={() => checklist.toggle(a.id)} onRecord={onRecord} pid={pid} offline={offline} recorded={resultChips(a.id, records)} />
            ))}
          </div>
        </div>
      ))}
      <div className="desk-btnrow mt-4 items-center" role="group" aria-label="確かめた結果を記録する">
        <span className="hint">確かめた結果を記録：</span>
        {(
          [
            ["road", "道路"],
            ["zoning", "都市計画"],
            ["law", "建築の注意点"],
            ["hazard", "ハザード"],
            ["parcel", "地番・土地"],
          ] as [RecordTopic, string][]
        ).map(([t, label]) => (
          <button key={t} type="button" className="btn small" onClick={() => onRecord(t)}>
            {label}
          </button>
        ))}
      </div>
    </Overlay>
  );
}

function IssueRow({ issue: i }: { issue: Issue }) {
  return (
    <div className="desk-issue">
      <span className={`chip ${i.level === "warn" ? "warn" : "gold"} shrink-0`}>{i.level === "warn" ? "要注意" : "要確認"}</span>
      <span className="min-w-0">
        <b className="block font-semibold">{i.title}</b>
        <span className="block text-[12.5px] text-[var(--muted)]">{i.detail}</span>
        {i.confirm && <span className="block text-[12px] text-[var(--muted)]">確認：{i.confirm}</span>}
      </span>
    </div>
  );
}

function ActionRow({ action: a, done, onToggle, onRecord, pid, offline, recorded }: { action: Action; done: boolean; onToggle: () => void; onRecord: (t: RecordTopic) => void; pid: string; offline: boolean; /** 確かめた結果（記録。スマホの緑の札と同じ字） */ recorded: string[] }) {
  const [open, setOpen] = useState(false);
  const id = `desk-act-${a.id}`;
  // このやることで確かめた結果を書く確認の記録の項目（道路 → 道路。書く欄の無いやることは無し。R4）
  const topic = RESULT_FIELDS[a.id]?.[0]?.topic;
  // 道路・ハザードマップのやることの地図を開いたら、地図の種類で覚える（「確かめた結果を記録」の方法の初めの値。lib/app/map-visit.ts の actionMapKind）
  return (
    <div className={`desk-check${done ? " done" : ""}`}>
      <input id={id} type="checkbox" checked={done} onChange={onToggle} aria-describedby={`${id}-w`} />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="t block cursor-pointer font-semibold">
          {a.priority === 1 && !done && <span className="chip warn mr-1.5 align-[1px] text-[11px]">必須</span>}
          {a.title}
        </label>
        <span id={`${id}-w`} className="block text-[12.5px] text-[var(--muted)]">
          {a.where}
          {a.phone && <> ・ {a.phone}</>}
        </span>
        {/* 記録した答え（確認済みの記録だけ。D10）。前は記録しても、この画面では何も変わらなかった */}
        {recorded.length > 0 && <span className="block text-[12.5px] text-[var(--muted)]">記録：{recorded.join("・")}</span>}
        {open && (
          <div className="mt-1.5 space-y-1 text-[12.5px]">
            {a.how && <p className="text-[var(--muted)]">{a.how}</p>}
            <ul className="list-disc space-y-0.5 pl-5">
              {a.what.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            {a.bring && <p className="text-[var(--muted)]">持ち物：{a.bring.join("・")}</p>}
            {topic && (
              <p className="pt-0.5">
                <button type="button" className="btn small" onClick={() => onRecord(topic)}>
                  確かめた結果を記録
                </button>
              </p>
            )}
            {(a.links?.length || a.phone) && (
              <p className="flex flex-wrap gap-1.5 pt-0.5">
                {a.phone && (
                  <a className="btn small" href={`tel:${a.phone.replace(/[^\d+]/g, "")}`}>
                    <Phone size={13} aria-hidden />
                    {a.phone}
                  </a>
                )}
                {a.links?.map((l) => (
                  <a
                    key={l.url}
                    className="btn small"
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => {
                      const kind = actionMapKind(a.id, l, offline);
                      if (kind) noteMapOpen(pid, l, kind);
                    }}
                  >
                    {l.label}
                    <ExternalLink size={12} aria-hidden />
                  </a>
                ))}
              </p>
            )}
          </div>
        )}
      </div>
      <button type="button" className="btn ghost small shrink-0" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        くわしく
        <ChevronDown size={14} className={open ? "rotate-180" : ""} aria-hidden />
      </button>
    </div>
  );
}
