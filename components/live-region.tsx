"use client";

// 画面読み上げへのお知らせの領域（PC・スマホの画面に 1 つずつ。見えない。言うことは lib/app/announce.ts）。
// いつも置いておき、中の字だけを変える（あとから足した領域は、読み上げが拾わないことがある）
import { useAnnouncement } from "@/lib/app/announce";

export function LiveRegion() {
  const text = useAnnouncement();
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-live="announce">
      {text}
    </p>
  );
}
