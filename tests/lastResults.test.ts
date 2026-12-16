import { test } from "node:test";
import assert from "node:assert/strict";
import { lastResults } from "../lib/lastResults.ts";

const row = (id: string, date: string, hs: number, as: number, pr: [number, number, number]) => ({
  fixture: { id, date, homeId: `h${id}`, awayId: `a${id}`, hs, as },
  pr,
  out: (hs > as ? 0 : hs === as ? 1 : 2) as 0 | 1 | 2,
  topScore: "1-0",
  topScore2: "1-1",
});

test("lists every match of the last day with matches, right and wrong alike", () => {
  const now = Date.parse("2026-12-16T08:00:00Z");
  const rows = [
    row("1", "2026-12-14T19:00:00Z", 2, 0, [0.6, 0.25, 0.15]), // 1X, hit
    row("2", "2026-12-14T21:00:00Z", 0, 1, [0.6, 0.25, 0.15]), // 1X, miss
    row("3", "2026-12-13T21:00:00Z", 1, 1, [0.6, 0.25, 0.15]), // older day
    row("4", "2026-12-16T06:00:00Z", 1, 1, [0.6, 0.25, 0.15]), // today: not yet
  ];
  const r = lastResults(rows, now)!;
  assert.equal(r.day, "2026-12-14");
  assert.deepEqual(r.results.map((x) => [x.id, x.hit]), [["1", true], ["2", false]]);
  assert.equal(r.hits, 1);
  assert.deepEqual(r.results[0].cover, [0, 1]);
  assert.deepEqual(r.results[0].scores, ["1-0", "1-1"]);
});

test("Paris day boundary and empty window", () => {
  const now = Date.parse("2026-12-16T08:00:00Z");
  // 23:30 UTC on the 15th is already the 16th in Paris: today, so skipped.
  assert.equal(lastResults([row("1", "2026-12-15T23:30:00Z", 1, 0, [0.5, 0.3, 0.2])], now), null);
  assert.equal(lastResults([row("1", "2026-12-01T20:00:00Z", 1, 0, [0.5, 0.3, 0.2])], now), null);
});
