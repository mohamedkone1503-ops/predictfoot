import { test } from "node:test";
import assert from "node:assert/strict";
import { topViewed, type ViewRow } from "../lib/popular.ts";

const now = Date.parse("2026-12-16T18:00:00Z");
const v = (fixture_id: string, kickoff: string): ViewRow => ({
  fixture_id, comp_id: "PL", kickoff, home_id: "h", away_id: "a", home_name: "H", away_name: "A", home_crest: null, away_crest: null,
});

test("counts members per match, most viewed first, drops finished and rarely seen", () => {
  const rows = [
    v("1", "2026-12-16T20:00:00Z"), v("1", "2026-12-16T20:00:00Z"),
    v("2", "2026-12-16T19:00:00Z"), v("2", "2026-12-16T19:00:00Z"), v("2", "2026-12-16T19:00:00Z"),
    v("3", "2026-12-16T21:00:00Z"), // one member only
    v("4", "2026-12-16T15:00:00Z"), v("4", "2026-12-16T15:00:00Z"), // over (3 h ago)
    v("5", "2026-12-16T17:00:00Z"), v("5", "2026-12-16T17:00:00Z"), // live
  ];
  const t = topViewed(rows, now);
  assert.deepEqual(t.map((x) => [x.fixture_id, x.views]), [["2", 3], ["5", 2], ["1", 2]]);
  assert.equal(t.find((x) => x.fixture_id === "5")!.live, true);
  assert.equal(t.find((x) => x.fixture_id === "1")!.live, false);
});
