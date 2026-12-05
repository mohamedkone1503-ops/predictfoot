import { test } from "node:test";
import assert from "node:assert/strict";
import { LIVE_MS, phaseOf } from "../lib/phase.ts";

const now = Date.parse("2026-12-04T20:00:00Z");
const at = (min: number, hs: number | null = null, as: number | null = null) => ({ date: new Date(now + min * 60e3).toISOString(), hs, as });

test("a match still to come is upcoming", () => {
  assert.equal(phaseOf(at(30), now), "upcoming");
  assert.equal(phaseOf(at(1), now), "upcoming");
});

test("a match that kicked off is live until about 2 hours later", () => {
  assert.equal(phaseOf(at(0), now), "live");
  assert.equal(phaseOf(at(-45), now), "live");
  assert.equal(phaseOf(at(-LIVE_MS / 60e3 + 1), now), "live");
});

test("a match is over once its score is known, or 2 hours after kick-off", () => {
  assert.equal(phaseOf(at(-100, 2, 1), now), "over");
  assert.equal(phaseOf(at(-LIVE_MS / 60e3), now), "over");
  assert.equal(phaseOf(at(-300), now), "over");
});
