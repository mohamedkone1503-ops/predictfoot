import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCombo, riskTier, matchChance } from "../lib/comboCheck.ts";
import { jointChance } from "../lib/combos.ts";

test("comboCheck: risk tiers by chance", () => {
  assert.equal(riskTier(0.7), "reasonable");
  assert.equal(riskTier(0.45), "moderate");
  assert.equal(riskTier(0.25), "risky");
  assert.equal(riskTier(0.05), "very_risky");
});

test("comboCheck: same-match legs are scored together, matches multiply", () => {
  const a = { id: "a|b", lh: 1.8, la: 0.8, legs: [{ kind: "market" as const, key: "1" as const }, { kind: "market" as const, key: "o25" as const }] };
  const b = { id: "c|d", lh: 1.2, la: 1.3, legs: [{ kind: "market" as const, key: "bttsY" as const }] };
  const r = checkCombo([a, b]);
  const pa = jointChance(1.8, 0.8, ["1", "o25"]);
  const pb = jointChance(1.2, 1.3, ["bttsY"]);
  assert.ok(Math.abs(r.p - pa * pb) < 1e-12);
  assert.equal(r.legs.length, 3);
  assert.ok(Math.abs(r.fair - 1 / r.p) < 1e-9);
  assert.equal(r.tier, riskTier(r.p));
});

test("comboCheck: weakest leg and a safer swap that raises the chance", () => {
  const m = { id: "a|b", lh: 1.4, la: 1.2, legs: [{ kind: "market" as const, key: "1" as const }, { kind: "market" as const, key: "o15" as const }] };
  const r = checkCombo([m]);
  assert.ok(r.weakest && r.weakest.leg.kind === "market" && r.weakest.leg.key === "1");
  assert.ok(r.swap && r.swap.to && r.swap.to.kind === "market" && r.swap.to.key === "1X");
  assert.ok(r.swap.p > r.p);
});

test("comboCheck: scorer legs multiply in", () => {
  const legs = [{ kind: "market" as const, key: "1" as const }, { kind: "scorer" as const, name: "X", p: 0.4 }];
  const p = matchChance({ lh: 1.5, la: 1, legs });
  assert.ok(Math.abs(p - jointChance(1.5, 1, ["1"]) * 0.4) < 1e-12);
});

test("comboCheck: a 12-leg combo across 12 matches stays consistent", () => {
  const ms = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, lh: 1.3 + i * 0.05, la: 1.1, legs: [{ kind: "market" as const, key: "1X" as const }] }));
  const r = checkCombo(ms);
  const want = ms.reduce((p, m) => p * jointChance(m.lh, m.la, ["1X"]), 1);
  assert.ok(Math.abs(r.p - want) < 1e-12);
  assert.equal(r.legs.length, 12);
  assert.ok(r.swap && r.swap.p > r.p);
});

test("comboCheck: shorter version drops the weakest legs until reasonable", () => {
  const ms = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, lh: 1.2 + i * 0.2, la: 1.2, legs: [{ kind: "market" as const, key: "1" as const }] }));
  const r = checkCombo(ms);
  assert.ok(r.shorter);
  assert.ok(r.shorter.p > r.p);
  assert.ok(r.shorter.legs >= 2 && r.shorter.legs < 5);
  // The weakest match (lowest home strength) goes first.
  assert.equal(r.shorter.dropped[0].match, "a");
  assert.equal(checkCombo(ms.slice(0, 2)).shorter, null);
});
