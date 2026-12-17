import test from "node:test";
import assert from "node:assert/strict";
import { buildCombo, jointChance } from "../lib/combos.ts";

const matches = [
  { id: "a", lh: 2.6, la: 0.6 },
  { id: "b", lh: 1.4, la: 1.2 },
  { id: "c", lh: 0.7, la: 2.1 },
  { id: "d", lh: 1.8, la: 1.0 },
  { id: "e", lh: 1.1, la: 1.1 },
];

test("one leg per match, chances multiply, legs within the style's band", () => {
  for (const [style, min, max] of [["prudent", 0.6, 0.92], ["balanced", 0.5, 0.8], ["bold", 0.33, 0.65]] as const) {
    const c = buildCombo(matches, 3, style);
    assert.ok(c, style);
    assert.equal(c.legs.length, 3);
    assert.equal(new Set(c.legs.map((l) => l.matchId)).size, 3);
    for (const l of c.legs) {
      assert.ok(l.p >= min && l.p <= max, `${style} ${l.key} ${l.p}`);
      const m = matches.find((x) => x.id === l.matchId)!;
      assert.ok(Math.abs(jointChance(m.lh, m.la, [l.key]) - l.p) < 1e-9);
    }
    assert.ok(Math.abs(c.p - c.legs.reduce((x, l) => x * l.p, 1)) < 1e-12);
    assert.ok(Math.abs(c.fair - 1 / c.p) < 1e-9);
  }
});

test("prudent is safer than bold, and too many legs gives null", () => {
  assert.ok(buildCombo(matches, 3, "prudent")!.p > buildCombo(matches, 3, "bold")!.p);
  assert.equal(buildCombo(matches, 9, "prudent"), null);
});

test("target odds: total close to the target, one pick per match", async () => {
  const { comboForOdds, legOptions } = await import("../lib/combos.ts");
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, lh: 0.8 + (i % 5) * 0.4, la: 0.6 + (i % 3) * 0.5 }));
  const per = many.map((m) => legOptions(m));
  for (const target of [2, 5, 10, 30]) {
    const c = comboForOdds(per, target)!;
    assert.ok(c, String(target));
    assert.equal(new Set(c.legs.map((l) => l.matchId)).size, c.legs.length);
    assert.ok(Math.abs(Math.log(c.odds / target)) < 0.12, `target ${target} got ${c.odds}`);
    for (const l of c.legs) assert.ok(!l.real && Math.abs(l.odds - 1 / l.p) < 1e-9);
  }
  const fixed = comboForOdds(per, 5, 3)!;
  assert.equal(fixed.legs.length, 3);
  // A bookmaker price, when there is one, is the one used.
  const priced = legOptions(many[0], (k) => (k === "1" ? 1.5 : null)).find((o) => o.key === "1");
  if (priced) assert.deepEqual([priced.odds, priced.real], [1.5, true]);
});
