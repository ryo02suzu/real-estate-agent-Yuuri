"use client";

import { deptLabel } from "@/lib/roadmap/dept";
import { useState } from "react";
import { inquiryLetter, letterText } from "@/lib/app/inquiry-letter";
import { inquiryInputOf, inquiryLead, writtenRefusal } from "@/lib/app/inquiry-template";
import { ASK, ASK_LEDGER, BRING } from "@/lib/inquiry";
import type { Contact } from "@/lib/roadmap";
import { parsePhones } from "@/lib/phone";
import { useSender } from "@/lib/sender";
import { AlertIcon, ChevronRightIcon, CopyIcon, MailIcon, NoteIcon, PhoneIcon } from "./icons";
import { Sheet } from "./sheet";

/** 照会文を作る材料（物件の画面の結果。lib/app/inquiry-template.ts の inquiryInputOf） */
type LetterSource = Parameters<typeof inquiryInputOf>[0];

/**
 * 問い合わせ先。部署名などの表と、ワンタップで発信できる電話ボタン。onMemo：調査メモを開く（FAX・メールでは答えない窓口で、
 * 依頼文の代わりに出す。D7）
 */
export function ContactCard({ contact, result, onMemo }: { contact: Contact; result: LetterSource; onMemo?: () => void }) {
  const [memo, setMemo] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const phones = contact.phone ? parsePhones(contact.phone) : [];
  const city = result.municipality.name;
  // 県の出先機関（「千葉県 ○○土木事務所」など）は市町村名を付けない
  const dept = deptLabel(city, contact.dept);
  return (
    <section className="shadow-soft rounded-2xl border border-white bg-white px-4 py-3 tight:py-2">
      <h3 className="flex items-center gap-2 border-b border-line/70 pb-2 text-[13px] font-semibold text-ink">
        <PhoneIcon className="h-4 w-4 text-brand-light" />
        お問い合わせ先
        {/* 指で押す端末では、押せる所だけ上下に 8px 広げる（見た目は変えない。R14） */}
        <button onClick={() => setMemo(true)} className="relative ml-auto flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-[11px] font-normal text-brand pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2 pointer-coarse:after:inset-x-0 pointer-coarse:after:content-['']">
          <NoteIcon className="h-3.5 w-3.5" />
          窓口で聞くこと
        </button>
      </h3>
      <dl className="mt-2 grid grid-cols-[4.5em_1fr] gap-x-2 gap-y-1 text-[12px] leading-relaxed">
        <dt className="text-muted">部署名</dt>
        <dd className="text-ink">{dept}</dd>
        {contact.hours && (
          <>
            <dt className="text-muted">受付時間</dt>
            <dd className="text-ink">{contact.hours}</dd>
          </>
        )}
        {contact.fax && (
          <>
            <dt className="text-muted">FAX</dt>
            <dd className="tabular text-ink">{contact.fax}</dd>
          </>
        )}
        {contact.note && (
          <>
            <dt className="text-muted">備考</dt>
            {/* スマホでは2行（背の低い画面・入りきらないときは1行）に省略し、タップで全文を出す（画面をスクロールさせない） */}
            <dd className="min-w-0">
              <button onClick={() => setNoteOpen(true)} className="flex w-full gap-1.5 text-left text-[#8a4f3a]">
                <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 line-clamp-2 lg:line-clamp-none short:truncate">{contact.note}</span>
              </button>
            </dd>
          </>
        )}
      </dl>

      {(phones.length > 0 || contact.email) && (
        <div className="mt-2.5 space-y-2 tight:mt-1.5">
          {phones.map((p, i) => {
            // 1件目を金色の大きなボタンに。押すとそのまま発信画面になる。
            // 道路種別を電話で答えない役所は、電話で聞けると誤解しないよう控えめな色と文言にする
            const gold = i === 0 && !contact.noPhoneInquiry;
            return (
              <a
                key={p.number}
                href={`tel:${p.number.replace(/-/g, "")}`}
                className={
                  gold
                    ? "bg-gold flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2 text-white shadow-[0_6px_16px_rgba(138,102,50,0.28)] active:scale-[0.99]"
                    : "flex min-h-11 items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-2 text-ink active:scale-[0.99]"
                }
              >
                <PhoneIcon className="h-[18px] w-[18px] shrink-0" />
                <span className="tabular flex-1 text-[17px] font-semibold tracking-[0.02em]">{p.number}</span>
                <span className={`text-[11px] ${gold ? "text-white/85" : "text-muted"}`}>
                  {p.label ?? (contact.noPhoneInquiry ? "窓口の確認用" : "電話する")}
                </span>
                <ChevronRightIcon className="h-4 w-4 shrink-0 opacity-80" />
              </a>
            );
          })}
          {contact.noPhoneInquiry && !contact.note && (
            <p className="text-[10.5px] leading-relaxed text-muted">道路種別は電話では答えてもらえません（窓口の場所・時間の確認用）。</p>
          )}
          {contact.email && (
            <a href={`mailto:${contact.email}`} className="flex min-h-11 items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-2 text-ink">
              <MailIcon className="h-[18px] w-[18px] shrink-0 text-brand" />
              <span className="min-w-0 flex-1 break-all text-[13px]">{contact.email}</span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 opacity-80" />
            </a>
          )}
        </div>
      )}
      <InquirySheet open={memo} onClose={() => setMemo(false)} dept={dept} contact={contact} result={result} onMemo={onMemo} />
      <Sheet title="問い合わせの注意" open={noteOpen} onClose={() => setNoteOpen(false)}>
        <p className="text-[13px] leading-relaxed text-ink">{dept}</p>
        <p className="mt-2 flex gap-1.5 text-[13px] leading-relaxed text-[#8a4f3a]">
          <AlertIcon className="mt-1 h-3.5 w-3.5 shrink-0" />
          {contact.note}
        </p>
      </Sheet>
    </section>
  );
}

function InquirySheet({ open, onClose, dept, contact, result, onMemo }: { open: boolean; onClose: () => void; dept: string; contact: Contact; result: LetterSource; onMemo?: () => void }) {
  const [copied, setCopied] = useState(false);
  const sender = useSender();
  // 窓口のデータの注記で、FAX もメールも断る窓口（依頼文のボタンを出さない。D7。「窓口のみ」「来庁して」も断ると読む。確かめ直し 6 の 1）
  const refused = writtenRefusal(contact.note);
  const noWritten = refused.fax && refused.mail;
  // 片方だけ断る・一部の事柄だけ断る窓口は、書類の照会文と同じ説明（注記を引く）をボタンの上に出す。郵送を受ける窓口はそう言う
  const lead = inquiryLead(dept, contact);
  const copy = async () => {
    // 書類の照会文（標準のひな形・letterText）と同じ文面（前はこのカードだけ古い別の文面だった。D7）
    const text = letterText(inquiryLetter(inquiryInputOf(result, sender, new Date())));
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("コピーしてください", text);
    }
  };
  return (
    <Sheet title="窓口で聞くこと" open={open} onClose={onClose}>
      <p className="text-[12px] text-muted">{dept}</p>
      <h4 className="mb-1.5 mt-4 text-[13px] font-semibold text-ink [@media(max-height:720px)]:mt-2.5 [@media(max-height:720px)]:mb-1">持っていくもの</h4>
      <ul className="space-y-1 text-[13px] text-ink [@media(max-height:720px)]:space-y-0 [@media(max-height:720px)]:text-[12px]">
        {BRING.map((b) => (
          <li key={b} className="flex gap-2">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-light" />
            {b}
          </li>
        ))}
      </ul>
      <h4 className="mb-1.5 mt-4 text-[13px] font-semibold text-ink [@media(max-height:720px)]:mt-2.5 [@media(max-height:720px)]:mb-1">聞くこと</h4>
      <ol className="space-y-1.5 text-[13px] text-ink [@media(max-height:720px)]:space-y-0.5 [@media(max-height:720px)]:text-[12px]">
        {ASK.map((a, i) => (
          <li key={a} className="flex gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint text-[11px] text-brand">{i + 1}</span>
            {a}
          </li>
        ))}
      </ol>
      {/* 公道か私道か・認定幅員は、道路管理の担当課の道路台帳で（建築の担当と同じ窓口のこともある。D8） */}
      <h4 className="mb-1.5 mt-4 text-[13px] font-semibold text-ink [@media(max-height:720px)]:mt-2.5 [@media(max-height:720px)]:mb-1">道路台帳（道路管理の担当課）で聞くこと</h4>
      <ol className="space-y-1.5 text-[13px] text-ink [@media(max-height:720px)]:space-y-0.5 [@media(max-height:720px)]:text-[12px]">
        {ASK_LEDGER.map((a, i) => (
          <li key={a} className="flex gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint text-[11px] text-brand">{ASK.length + i + 1}</span>
            {a}
          </li>
        ))}
      </ol>
      {noWritten ? (
        <>
          <p className="mt-5 flex gap-1.5 text-[12px] leading-relaxed text-[#8a4f3a] [@media(max-height:720px)]:mt-3">
            <AlertIcon className="mt-1 h-3.5 w-3.5 shrink-0" />
            窓口のデータの注記：「{contact.note?.trim().replace(/[。．]$/, "")}」。この窓口は FAX・メールでは答えていないので、依頼文は出しません。{lead.post}窓口へ行くときは、調査メモ（A4。2枚目が窓口での確認メモ）を印刷して持って行けます。
          </p>
          {onMemo && (
            <button
              onClick={() => {
                onClose();
                onMemo();
              }}
              className="bg-gold mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14px] font-semibold text-white">
              <NoteIcon className="h-4 w-4" />
              調査メモを開く
            </button>
          )}
        </>
      ) : (
        <>
          {lead.refusal && (
            <p className="mt-5 flex gap-1.5 text-[12px] leading-relaxed text-[#8a4f3a] [@media(max-height:720px)]:mt-3">
              <AlertIcon className="mt-1 h-3.5 w-3.5 shrink-0" />
              {lead.refusal}
            </p>
          )}
          <button onClick={copy} className={`bg-gold ${lead.refusal ? "mt-3" : "mt-5 [@media(max-height:720px)]:mt-3"} flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14px] font-semibold text-white`}>
            <CopyIcon className="h-4 w-4" />
            {copied ? "コピーしました" : "FAX・メール用の依頼文をコピー"}
          </button>
          <p className="mt-2 text-[11px] text-muted">書類の「照会文」（標準）と同じ文面です（住所・地番・差出人入り。分からない所は空欄）。</p>
        </>
      )}
    </Sheet>
  );
}
