import { test } from "node:test";
import assert from "node:assert/strict";
import { choosePick } from "../lib/freePickRule.ts";

const m = (id: string) => ({ fixture: { id, date: "2026-12-05T14:00:00Z" } }) as never;
const at = (iso: string) => Date.parse(iso);

test("free pick is fixed for the whole Paris day", () => {
  const first = choosePick(null, { matches: [m("a"), m("b")] }, at("2026-12-05T08:00:00Z"));
  assert.equal((first.pick as { fixture: { id: string } }).fixture.id, "a");
  assert.equal(first.fresh?.day, "2026-12-05");
  // Later the same day "a" has left the ranking: still "a", nothing new saved.
  const later = choosePick(first.fresh, { matches: [m("b")] }, at("2026-12-05T20:00:00Z"));
  assert.equal((later.pick as { fixture: { id: string } }).fixture.id, "a");
  assert.equal(later.fresh, null);
});

test("a new Paris day picks again", () => {
  const saved = { day: "2026-12-05", pick: m("a") };
  const next = choosePick(saved, { matches: [m("c")] }, at("2026-12-05T23:30:00Z")); // 00:30 in Paris
  assert.equal((next.pick as { fixture: { id: string } }).fixture.id, "c");
  assert.equal(next.fresh?.day, "2026-12-06");
});

test("no ranking, no pick", () => {
  assert.deepEqual(choosePick(null, { matches: [] }, Date.now()), { pick: null, fresh: null });
});
