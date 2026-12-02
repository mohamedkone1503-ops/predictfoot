import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeCombo, encodeCombo, isRefCode, refCode } from "../lib/share.ts";

test("share: a combo survives the link, accents included", () => {
  const c = { k: "user" as const, legs: [{ l: "Victoire Paris Saint-Germain", m: "PSG – Marseille", p: 72 }, { l: "Les deux équipes marquent", m: "Lyon – Monaco", p: 47 }], p: 23.4, tier: "risky" as const, fair: 4.27 };
  const d = encodeCombo(c);
  assert.match(d, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeCombo(d), c);
});

test("share: bad links give nothing", () => {
  assert.equal(decodeCombo("not base64!"), null);
  assert.equal(decodeCombo(encodeCombo({ k: "user", legs: [], p: 0 } as never)), null);
  assert.equal(decodeCombo("e30"), null); // {}
});

test("share: referral codes are stable, short and case-insensitive on the email", () => {
  const a = refCode("Mo@Example.com");
  assert.equal(a, refCode("mo@example.com "));
  assert.ok(isRefCode(a), a);
  assert.notEqual(a, refCode("other@example.com"));
});
