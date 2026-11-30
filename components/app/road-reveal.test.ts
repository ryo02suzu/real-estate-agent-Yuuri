import { describe, expect, it } from "vitest";
import { REVEAL_GAP, revealTarget } from "./road-reveal";

describe("道路のタブへ切り替えたときの送り（components/app/road-reveal.ts。8）", () => {
  // 375x667 の桐生市（前）：地図のボタン 503〜564、記録の行の下 728、下の帯 551、上に留まったタブの帯の下 100
  const kiryu375 = { scrollTop: 0, base: 0, mainTop: 503, recordBottom: 728, barTop: 551, stickyBottom: 100 };

  it("記録の行が帯の下にあれば、帯より上に来るまで送る（地図のボタンも見える）", () => {
    const t = revealTarget(kiryu375);
    expect(t).toBe(728 - (551 - REVEAL_GAP));
    expect(728 - t).toBeLessThanOrEqual(551 - REVEAL_GAP);
    expect(503 - t).toBeGreaterThanOrEqual(100 + REVEAL_GAP);
  });

  it("もう見えていれば送らない（さいたま市 390：記録の行の下 688、帯 724）。深く読んでいたときはシートの先頭（base）", () => {
    expect(revealTarget({ scrollTop: 0, base: 0, mainTop: 558, recordBottom: 688, barTop: 724, stickyBottom: 100 })).toBe(0);
    // 900 まで読んでいた（地図のボタンは画面の上の外）：シートの先頭 400 へ戻すと、地図のボタンは 200、記録の行の下は 330 で見える
    expect(revealTarget({ scrollTop: 900, base: 400, mainTop: -300, recordBottom: -170, barTop: 724, stickyBottom: 100 })).toBe(400);
  });

  it("背の低い画面で入りきらないときは、地図のボタンが上のタブの帯の下に着くまで（それより先へは送らない）", () => {
    const t = revealTarget({ scrollTop: 0, base: 0, mainTop: 300, recordBottom: 900, barTop: 400, stickyBottom: 100 });
    expect(t).toBe(300 - (100 + REVEAL_GAP));
    // 送った位置は今より前へ戻さない
    expect(revealTarget({ scrollTop: 0, base: 50, mainTop: 120, recordBottom: 900, barTop: 400, stickyBottom: 100 })).toBe(50);
  });
});
