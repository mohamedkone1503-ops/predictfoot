import { test } from "node:test";
import assert from "node:assert/strict";
import { pickHit, select90 } from "../lib/selection.ts";

const M = (pH: number, pD: number, pA: number, o15: number) => ({ pH, pD, pA, btts: 0.5, over: { "0.5": 0.95, "1.5": o15, "2.5": 0.5, "3.5": 0.3, "4.5": 0.1 } });

test("select90 needs both the index and a 90% market", () => {
  assert.equal(select90(M(0.8, 0.12, 0.08, 0.85), 69), null);
  assert.deepEqual(select90(M(0.8, 0.12, 0.08, 0.85), 70)?.market, "1X");
  assert.equal(select90(M(0.6, 0.2, 0.2, 0.85), 90), null);
  assert.equal(select90(M(0.5, 0.2, 0.3, 0.93), 75)?.market, "o15");
  assert.equal(select90(M(0.8, 0.12, 0.08, 0.85), null), null);
});

test("pickHit reads the final score", () => {
  assert.equal(pickHit("1X", 1, 1), true);
  assert.equal(pickHit("1X", 0, 1), false);
  assert.equal(pickHit("X2", 0, 1), true);
  assert.equal(pickHit("o15", 1, 0), false);
  assert.equal(pickHit("o15", 2, 0), true);
  assert.equal(pickHit("btts_n", 2, 0), true);
  assert.equal(pickHit("u35", 2, 2), false);
});
