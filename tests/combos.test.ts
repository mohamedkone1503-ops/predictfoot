import { test } from "node:test";
import assert from "node:assert/strict";
import { suggestCombos } from "../lib/combos.ts";

test("combos: three profiles with exact, correlated probabilities", () => {
  const c = suggestCombos(1.9, 0.9);
  assert.deepEqual(c.map((x) => x.profile), ["safe", "balanced", "bold"]);
  const [safe, bal, bold] = c;
  assert.ok(safe.p > bal.p && bal.p > bold.p);
  assert.ok(bold.legs.length >= 2);
  for (const x of c) {
    assert.ok(Math.abs(x.fair - 1 / x.p) < 1e-9);
    // Joint chance never exceeds the weakest leg.
    assert.ok(x.p <= Math.min(...x.legs.map((l) => l.p)) + 1e-9);
    // No two legs from the same family (e.g. "1" and "1X").
    assert.equal(new Set(x.legs.map((l) => l.key)).size, x.legs.length);
  }
  const keys = new Set(c.map((x) => x.legs.map((l) => l.key).sort().join("+")));
  assert.equal(keys.size, 3, "three different combos");
});

test("combos exist for an even match too", () => {
  assert.ok(suggestCombos(1.2, 1.15).length >= 2);
});

test("the analysis parser reads the optional combo notes", async () => {
  const { parseSections } = await import("../lib/sections.ts");
  const txt = "[SUMMARY]\nS.\n[SCENARIO_1]\nOne.\n[SCENARIO_2]\nT2\nTwo.\n[SCENARIO_3]\nT3\nThree.\n[COMBOS]\n1. Lille score at home.\n2) Goals expected.\n3. Long shot.";
  assert.deepEqual(parseSections(txt)?.combos, ["Lille score at home.", "Goals expected.", "Long shot."]);
  assert.equal(parseSections(txt.split("[COMBOS]")[0])?.combos, undefined, "still valid without combos");
});
