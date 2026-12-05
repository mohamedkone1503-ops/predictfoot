import { test } from "node:test";
import assert from "node:assert/strict";
import { activePromo, cleanAffCode, commission, extendUntil, fcfa, offerFor, planActive } from "../lib/plans.ts";

test("public price 12 000, partner price 10 000 struck from 12 000, annual 75 000", () => {
  const base = offerFor({});
  assert.deepEqual(base.monthly, { price: 12000, was: null, why: "base" });
  assert.equal(base.annual.price, 75000);
  assert.equal(base.annual.saving, 69000);
  const aff = offerFor({ affiliate: true });
  assert.deepEqual(aff.monthly, { price: 10000, was: 12000, why: "affiliate" });
  assert.equal(aff.annual.saving, 45000);
});

test("promo off by default, bounded to 7 500, ends after its last day", () => {
  assert.equal(activePromo(null), null);
  assert.equal(activePromo({ price: 5000, label: "x", until: null }), null);
  assert.equal(activePromo({ price: 12000, label: "x", until: null }), null);
  const now = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(activePromo({ price: 7500, label: "CAN", until: "2026-12-09" }, now), null);
  const p = activePromo({ price: 7500, label: "CAN", until: "2026-12-10" }, now);
  assert.deepEqual(p, { price: 7500, label: "CAN", until: "2026-12-10" });
  assert.deepEqual(offerFor({ affiliate: true, promo: p }).monthly, { price: 7500, was: 12000, why: "promo" });
  // A promo above the partner price does not raise it.
  assert.equal(offerFor({ affiliate: true, promo: { price: 11000, label: "", until: null } }).monthly.price, 10000);
});

test("codes, format, plan end dates, commission", () => {
  assert.equal(cleanAffCode(" momo10 "), "MOMO10");
  assert.equal(cleanAffCode("a b"), null);
  assert.equal(cleanAffCode("AB"), null);
  assert.equal(fcfa(12000), "12 000 FCFA");
  assert.equal(fcfa(75000), "75 000 FCFA");
  const now = Date.parse("2026-01-31T10:00:00Z");
  assert.equal(extendUntil(null, 1, now), "2026-02-28T10:00:00.000Z");
  assert.equal(extendUntil("2026-03-15T00:00:00Z", 12, now), "2027-03-15T00:00:00.000Z");
  assert.equal(planActive("monthly", "2026-01-01T00:00:00Z", now), false);
  assert.equal(planActive("lifetime", null, now), true);
  assert.equal(planActive("free", null, now), false);
  assert.equal(commission(20000, null), null);
  assert.equal(commission(20000, 25), 5000);
});
