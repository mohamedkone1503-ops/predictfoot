import { test } from "node:test";
import assert from "node:assert/strict";
import { jointChance } from "../lib/combos.ts";
import { legRisk, comboRisk, edgeOf, implied, RULES } from "../lib/scan/risk.ts";
import { marketRecord, h2hRecord, venueRecord, combinedRecord } from "../lib/scan/stats.ts";
import { alternativesFor, comboChance, variants, type RecLeg, type RecMatch } from "../lib/scan/recommend.ts";
import { cleanCoupon, guessKey, parseTypedCoupon, productOdds } from "../lib/scan/coupon.ts";
import type { Fixture } from "../lib/types.ts";

const fx = (id: string, h: string, a: string, hs: number | null, as: number | null, date: string): Fixture => ({ id, compId: "c", round: null, date, homeId: h, awayId: a, hs, as });

test("risk levels follow the documented thresholds", () => {
  assert.equal(legRisk({ p: 0.7, sample: 15, recent: null }).risk, "low");
  assert.equal(legRisk({ p: 0.5, sample: 15, recent: null }).risk, "moderate");
  assert.equal(legRisk({ p: 0.3, sample: 15, recent: null }).risk, "high");
  assert.equal(legRisk({ p: null, sample: 15, recent: null }).risk, "insufficient");
  assert.equal(legRisk({ p: 0.9, sample: RULES.MIN_MATCHES - 1, recent: null }).risk, "insufficient");
});

test("fragile data and contradicting records raise the risk by one level only", () => {
  const f = legRisk({ p: 0.7, sample: 6, recent: null });
  assert.equal(f.risk, "moderate");
  assert.deepEqual(f.raised, ["fragile"]);
  const d = legRisk({ p: 0.7, sample: 15, recent: { hits: 4, n: 20 } });
  assert.equal(d.risk, "moderate");
  assert.deepEqual(d.raised, ["disagree"]);
  assert.equal(legRisk({ p: 0.7, sample: 6, recent: { hits: 1, n: 20 } }).risk, "moderate");
  assert.equal(legRisk({ p: 0.3, sample: 6, recent: null }).risk, "high");
});

test("combo risk: a partial chance is only an upper bound", () => {
  assert.equal(comboRisk(0.6, true), "low");
  assert.equal(comboRisk(0.3, true), "moderate");
  assert.equal(comboRisk(0.1, true), "high");
  assert.equal(comboRisk(0.4, false), "insufficient");
  assert.equal(comboRisk(0.1, false), "high");
  assert.equal(comboRisk(null, true), "insufficient");
});

test("implied probability and edge", () => {
  assert.equal(implied(2), 0.5);
  assert.equal(implied(null), null);
  assert.ok(Math.abs((edgeOf(0.6, 2) as number) - 0.1) < 1e-9);
});

test("market records are oriented on each team's side of the analysed match", () => {
  const f = [fx("1", "A", "X", 2, 0, "2026-11-01"), fx("2", "Y", "A", 1, 1, "2026-11-08"), fx("3", "A", "Z", 0, 1, "2026-11-15")];
  // A plays at home in the analysed match: "1" = A wins.
  assert.deepEqual(marketRecord("1", "A", f, "h"), { hits: 1, n: 3 });
  // A plays away: "1" = A loses.
  assert.deepEqual(marketRecord("1", "A", f, "a"), { hits: 1, n: 3 });
  assert.deepEqual(marketRecord("X", "A", f, "h"), { hits: 1, n: 3 });
  assert.deepEqual(marketRecord("1", "A", f, "h", { venue: "home" }), { hits: 1, n: 2 });
  const v = venueRecord("A", f, "home");
  assert.equal(v.n, 2);
  assert.equal(v.w, 1);
  assert.equal(v.l, 1);
  // Unplayed matches never count.
  assert.deepEqual(marketRecord("1", "A", [...f, fx("4", "A", "X", null, null, "2026-12-30")], "h"), { hits: 1, n: 3 });
});

test("head-to-head records follow the analysed match's home team", () => {
  const m = [fx("1", "A", "B", 2, 1, "2026-01-01"), fx("2", "B", "A", 0, 3, "2026-05-01"), fx("3", "B", "A", 2, 0, "2026-09-01")];
  assert.deepEqual(h2hRecord("1", "A", m), { hits: 2, n: 3 });
  assert.deepEqual(h2hRecord("o25", "A", m), { hits: 2, n: 3 });
});

const always = { hits: 10, n: 10 };
const mk = (id: string, lh: number, la: number, rec = always): RecMatch => ({ id, lh, la, record: () => rec });

test("legs of one match are scored together, not multiplied", () => {
  const ms = new Map([["m", mk("m", 1.8, 0.9)]]);
  const legs = [{ match: "m", leg: { kind: "market" as const, key: "1" as const } }, { match: "m", leg: { kind: "market" as const, key: "hCS" as const } }];
  const together = comboChance(legs, ms);
  const naive = jointChance(1.8, 0.9, ["1"]) * jointChance(1.8, 0.9, ["hCS"]);
  assert.ok(Math.abs(together - jointChance(1.8, 0.9, ["1", "hCS"])) < 1e-12);
  assert.ok(together > naive, "a home win and a home clean sheet go together");
});

test("different matches multiply", () => {
  const ms = new Map([["a", mk("a", 1.5, 1)], ["b", mk("b", 1.2, 1.2)]]);
  const p = comboChance([{ match: "a", leg: { kind: "market", key: "1" } }, { match: "b", leg: { kind: "market", key: "o15" } }], ms);
  assert.ok(Math.abs(p - jointChance(1.5, 1, ["1"]) * jointChance(1.2, 1.2, ["o15"])) < 1e-12);
});

test("alternatives are safer and verified on real matches", () => {
  const ms = new Map([["a", mk("a", 1.3, 1.2)], ["b", mk("b", 1.6, 1)]]);
  const legs: RecLeg[] = [
    { index: 0, match: "a", leg: { kind: "market", key: "1" }, p: jointChance(1.3, 1.2, ["1"]), risk: "high" },
    { index: 1, match: "b", leg: { kind: "market", key: "o15" }, p: jointChance(1.6, 1, ["o15"]), risk: "low" },
  ];
  const alts = alternativesFor(legs[0], legs, ms);
  assert.ok(alts.length > 0);
  assert.equal(alts[0].key, "1X");
  for (const a of alts) {
    assert.ok(a.p > (legs[0].p as number));
    assert.ok((a.comboP as number) > comboChance([{ match: "a", leg: legs[0].leg! }, { match: "b", leg: legs[1].leg! }], ms));
  }
  // Without real support, no alternative is offered.
  const weak = new Map([["a", mk("a", 1.3, 1.2, { hits: 1, n: 10 })], ["b", ms.get("b")!]]);
  assert.deepEqual(alternativesFor(legs[0], legs, weak), []);
});

test("variants: prudent is safest, bold is boldest, unanalysable legs are skipped", () => {
  const ms = new Map([["a", mk("a", 1.3, 1.2)], ["b", mk("b", 2.2, 0.7)]]);
  const legs: RecLeg[] = [
    { index: 0, match: "a", leg: { kind: "market", key: "1" }, p: jointChance(1.3, 1.2, ["1"]), risk: "high" },
    { index: 1, match: "b", leg: { kind: "market", key: "1X" }, p: jointChance(2.2, 0.7, ["1X"]), risk: "low" },
    { index: 2, match: "c", leg: null, p: null, risk: "insufficient" },
  ];
  const v = variants(legs, ms);
  const by = Object.fromEntries(v.map((x) => [x.profile, x]));
  assert.ok(by.prudent.p >= by.balanced.p && by.balanced.p >= by.bold.p);
  assert.equal(by.bold.legs.find((l) => l.index === 1)?.leg.kind === "market" && (by.bold.legs.find((l) => l.index === 1)!.leg as { key: string }).key, "1");
  assert.equal(by.prudent.skipped, 1);
  assert.ok(v.every((x) => x.legs.every((l) => l.index !== 2)));
});

test("coupon cleaning never invents values", () => {
  const c = cleanCoupon({ readable: true, total_odds: "abc", stake: -5, selections: [{ home: "PSG", away: "OM", key: "nope", odds: 0.5 }] });
  assert.equal(c.totalOdds, null);
  assert.equal(c.stake, null);
  assert.equal(c.selections[0].key, null);
  assert.equal(c.selections[0].odds, null);
  assert.equal(productOdds([{ odds: 1.5 }, { odds: null }]), null);
  assert.equal(productOdds([{ odds: 1.5 }, { odds: 2 }]), 3);
});

test("typed coupon reader", () => {
  const c = parseTypedCoupon("PSG - Marseille : 1 @ 1.65\nArsenal vs Chelsea : Plus de 2.5 @ 1,90\nMise : 5000");
  assert.equal(c.selections.length, 2);
  assert.equal(c.selections[0].home, "PSG");
  assert.equal(c.selections[0].key, "1");
  assert.equal(c.selections[0].odds, 1.65);
  assert.equal(c.selections[1].key, "o25");
  assert.equal(c.selections[1].odds, 1.9);
  assert.equal(c.stake, 5000);
  assert.equal(guessKey("corners +9.5"), null);
});
