import { test } from "node:test";
import assert from "node:assert/strict";
import { dayCombos, safestLeg } from "../lib/combos.ts";

test("the safest leg of a match is a likely cautious bet, never a near-certainty", () => {
  const strongHome = safestLeg({ id: "m1", lh: 2.6, la: 0.5 })!;
  assert.ok(strongHome.p >= 0.6 && strongHome.p <= 0.92);
  assert.ok(["1", "1X", "o15", "hScores"].includes(strongHome.key));
  const even = safestLeg({ id: "m2", lh: 1.2, la: 1.2 })!;
  assert.ok(even.p >= 0.6 && even.p <= 0.92);
  assert.notEqual(even.key, "1");
});

test("combos of the day take the safest legs, one per match, and multiply their chances", () => {
  const matches = [
    { id: "a", lh: 2.6, la: 0.5 },
    { id: "b", lh: 1.3, la: 1.1 },
    { id: "c", lh: 0.6, la: 2.2 },
    { id: "d", lh: 1.8, la: 0.9 },
    { id: "e", lh: 1.0, la: 1.0 },
  ];
  const combos = dayCombos(matches);
  assert.deepEqual(combos.map((c) => c.size), [2, 3, 4]);
  for (const c of combos) {
    assert.equal(new Set(c.legs.map((l) => l.matchId)).size, c.size);
    const p = c.legs.reduce((s, l) => s * l.p, 1);
    assert.ok(Math.abs(c.p - p) < 1e-12);
    assert.ok(Math.abs(c.fair - 1 / p) < 1e-9);
  }
  // A bigger combo is never safer than a smaller one.
  assert.ok(combos[0].p >= combos[1].p && combos[1].p >= combos[2].p);
  assert.deepEqual(dayCombos(matches.slice(0, 1)), []);
});

import { hitsWindow } from "../lib/hits.ts";

test("hit counter uses yesterday, or the last 7 days when yesterday is thin", () => {
  const now = Date.parse("2026-12-02T10:00:00Z");
  const row = (date: string, hit: boolean) => ({ fixture: { date } as never, hit });
  const rows = [
    row("2026-12-01T20:00:00Z", true), row("2026-12-01T18:00:00Z", true), row("2026-12-01T16:00:00Z", true), row("2026-12-01T14:00:00Z", false),
    row("2026-11-28T20:00:00Z", true), row("2026-12-02T08:00:00Z", true),
  ];
  assert.deepEqual(hitsWindow(rows, now), { period: "yesterday", hits: 3, total: 4 });
  assert.deepEqual(hitsWindow(rows.slice(2), now), { period: "week", hits: 2, total: 3 });
});
