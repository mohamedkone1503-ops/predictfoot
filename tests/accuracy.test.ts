import { test } from "node:test";
import assert from "node:assert/strict";
import { safePick, weeklyAccuracy } from "../lib/accuracy.ts";

test("safe pick is the most likely double chance", () => {
  assert.deepEqual(safePick([0.6, 0.25, 0.15]).cover, [0, 1]);
  assert.deepEqual(safePick([0.15, 0.25, 0.6]).cover, [1, 2]);
});

test("weekly accuracy counts only last week's confident safe picks", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const d = (s: string) => ({ date: s });
  const rows = [
    { fixture: d("2026-12-05T18:00:00Z"), pr: [0.7, 0.2, 0.1] as [number, number, number], out: 1 as const }, // 1X, hit
    { fixture: d("2026-12-06T18:00:00Z"), pr: [0.7, 0.2, 0.1] as [number, number, number], out: 2 as const }, // 1X, miss
    { fixture: d("2026-12-07T18:00:00Z"), pr: [0.4, 0.3, 0.3] as [number, number, number], out: 0 as const }, // 70%: not confident
    { fixture: d("2026-11-20T18:00:00Z"), pr: [0.7, 0.2, 0.1] as [number, number, number], out: 0 as const }, // too old
  ];
  const a = weeklyAccuracy(rows, now);
  assert.equal(a.matches, 3);
  assert.deepEqual(a.safe, { hits: 1, total: 2, pct: 50 });
  assert.equal(a.replayed, 4);
});
