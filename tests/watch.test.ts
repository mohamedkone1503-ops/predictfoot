import { test } from "node:test";
import assert from "node:assert/strict";
import { impliedProbs, pickWatch, recentRecord, watchTags } from "../lib/watch.ts";
import { oneXTwo } from "../lib/data/apiFootball.ts";

const avg = { n: 8, gf: 1.3, ga: 1.3 };

test("an ordinary match is not flagged", () => {
  assert.deepEqual(watchTags({ id: "m", lh: 1.3, la: 1.1, home: avg, away: avg }), []);
});

test("prolific attacks, leaky defences and goal trends are flagged with their numbers", () => {
  const tags = watchTags({ id: "m", lh: 2.1, la: 1.6, home: { n: 6, gf: 2.5, ga: 1 }, away: { n: 6, gf: 1.2, ga: 2.2 } });
  const kinds = tags.map((t) => t.kind);
  assert.ok(kinds.includes("attack") && kinds.includes("leaky") && kinds.includes("goals"));
  assert.equal(tags.find((t) => t.kind === "attack")!.side, "home");
  assert.equal(tags.find((t) => t.kind === "leaky")!.side, "away");
});

test("a short record (fewer than 4 matches) never makes a team stand out", () => {
  const tags = watchTags({ id: "m", lh: 1.2, la: 1.1, home: { n: 2, gf: 4, ga: 3 }, away: avg });
  assert.ok(!tags.some((t) => t.kind === "attack" || t.kind === "leaky"));
});

test("a low-scoring match is flagged as tight", () => {
  assert.ok(watchTags({ id: "m", lh: 0.8, la: 0.6, home: avg, away: avg }).some((t) => t.kind === "tight"));
});

test("market chances drop the bookmaker margin", () => {
  const p = impliedProbs([2, 3.5, 4])!;
  assert.ok(Math.abs(p[0] + p[1] + p[2] - 1) < 1e-9);
  assert.equal(impliedProbs([1, 3, 4]), null);
});

test("a model far above the market is a value tag; long shots are ignored", () => {
  // Model: home ~ 64 %; odds 2.6 for home -> market ~ 37 %.
  const v = watchTags({ id: "m", lh: 2.2, la: 0.8, home: avg, away: avg, odds: [2.6, 3.3, 2.8] }).find((t) => t.kind === "value");
  assert.ok(v && v.pick === 0 && v.model! - v.market! >= 0.08);
  const none = watchTags({ id: "m", lh: 1.3, la: 1.2, home: avg, away: avg, odds: [2.5, 3.2, 3] });
  assert.ok(!none.some((t) => t.kind === "value"));
});

test("the watch list keeps flagged matches only, most remarkable first", () => {
  const list = pickWatch([
    { id: "plain", lh: 1.3, la: 1.1, home: avg, away: avg },
    { id: "one", lh: 1.9, la: 1.5, home: avg, away: avg },
    { id: "many", lh: 2.3, la: 1.6, home: { n: 6, gf: 2.6, ga: 2 }, away: { n: 6, gf: 2.1, ga: 2.1 } },
  ]);
  assert.deepEqual(list.map((m) => m.id), ["many", "one"]);
});

test("recent record reads the last played matches only", () => {
  const fx = [
    { homeId: "a", awayId: "b", hs: 3, as: 1, date: "2026-11-01" },
    { homeId: "c", awayId: "a", hs: 0, as: 2, date: "2026-11-08" },
    { homeId: "a", awayId: "d", hs: null, as: null, date: "2026-12-10" },
  ];
  assert.deepEqual(recentRecord("a", fx), { n: 2, gf: 2.5, ga: 0.5 });
});

test("bookmaker odds: the median across bookmakers, 1X2 only", () => {
  const bk = (h: string, d: string, a: string) => ({ bets: [{ id: 1, values: [{ value: "Home", odd: h }, { value: "Draw", odd: d }, { value: "Away", odd: a }] }] });
  assert.deepEqual(oneXTwo([bk("2.00", "3.40", "3.80"), bk("2.10", "3.30", "3.60"), bk("9.00", "3.20", "1.20")]), [2.1, 3.3, 3.6]);
  assert.equal(oneXTwo([{ bets: [{ id: 5, values: [] }] }]), null);
});
