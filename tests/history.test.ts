import { test } from "node:test";
import assert from "node:assert/strict";
import { histStats, pickOf, toSettle, verdictOf, type HistRow } from "../lib/history.ts";

const row = (over: Partial<HistRow>): HistRow => ({
  id: "x", created_at: "", fixture_id: "f", comp_id: "PL", kickoff: "2026-12-01T20:00:00Z",
  home_id: "h", away_id: "a", home_name: "H", away_name: "A", home_crest: null, away_crest: null,
  p_home: 0.5, p_draw: 0.3, p_away: 0.2, over25: 0.6, top_score: "1-0", full: true, result_hs: null, result_as: null,
  ...over,
});

test("the pick is the most likely outcome", () => {
  assert.equal(pickOf(row({})), 0);
  assert.equal(pickOf(row({ p_home: 0.2, p_draw: 0.3, p_away: 0.5 })), 2);
});

test("a verdict needs the real score and checks winner, goals and exact score", () => {
  assert.equal(verdictOf(row({})), null);
  assert.deepEqual(verdictOf(row({ result_hs: 1, result_as: 0 })), { outcome: 0, winner: true, goals: false, score: true });
  assert.deepEqual(verdictOf(row({ result_hs: 1, result_as: 3 })), { outcome: 2, winner: false, goals: true, score: false });
});

test("stats count every finished match, right or wrong", () => {
  const s = histStats([row({ result_hs: 2, result_as: 1 }), row({ result_hs: 0, result_as: 2 }), row({ result_hs: 1, result_as: 1 }), row({})]);
  assert.deepEqual(s, { analysed: 4, finished: 3, winner: 1, goals: 1, score: 0, pending: 1 });
});

test("only matches that kicked off long enough ago wait for a score", () => {
  const now = Date.parse("2026-12-01T22:00:00Z");
  const rows = [row({ id: "old" }), row({ id: "live", kickoff: "2026-12-01T21:00:00Z" }), row({ id: "done", result_hs: 1, result_as: 0 })];
  assert.deepEqual(toSettle(rows, now).map((r) => r.id), ["old"]);
});
