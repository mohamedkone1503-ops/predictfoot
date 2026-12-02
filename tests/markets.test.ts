import { test } from "node:test";
import assert from "node:assert/strict";
import { markets } from "../lib/markets.ts";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

test("markets are consistent probability distributions", () => {
  const m = markets(1.7, 1.1);
  close(sum(m.exactGoals), 1);
  close(sum(m.htft.map((x) => x.p)), 1);
  close(m.halfTime.home + m.halfTime.draw + m.halfTime.away, 1);
  close(m.halves.most.first + m.halves.most.second + m.halves.most.equal, 1);
  for (const h of m.asianHandicap) close(h.win + h.push + h.lose, 1);
  for (const h of m.euroHandicap) close(h.home + h.draw + h.away, 1);
  close(m.drawNoBet.home + m.drawNoBet.away, 1);
  // Full time from half-time/full-time equals the 1X2 implied by double chance.
  const ftHome = sum(m.htft.filter((x) => x.k.endsWith("/1")).map((x) => x.p));
  close(ftHome, 1 - m.doubleChance.X2, 1e-4);
  // Asian 0 equals draw no bet; -0.5 equals a home win.
  const ah0 = m.asianHandicap.find((h) => h.line === 0)!;
  close(ah0.win / (ah0.win + ah0.lose), m.drawNoBet.home);
  close(m.asianHandicap.find((h) => h.line === -0.5)!.win, 1 - m.doubleChance.X2);
  // The stronger side keeps more clean sheets and scores more.
  assert.ok(m.cleanSheet.home > m.cleanSheet.away);
  assert.ok(m.teamGoals.home.o05 > m.teamGoals.away.o05);
  // Fewer goals before the break than after it.
  assert.ok(m.halves.secondOver05 > m.halves.firstOver05);
  assert.ok(m.halfTime.draw > 0.35);
});
