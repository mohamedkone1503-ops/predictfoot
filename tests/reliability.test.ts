import { test } from "node:test";
import assert from "node:assert/strict";
import { levelOfScore, REL, reliabilityOf } from "../lib/reliability.ts";
import type { Fixture, Team } from "../lib/types.ts";

const team = (id: string): Team => ({ id, name: id.toUpperCase(), country: "FR", compId: "L1" });
const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const day = (n: number) => new Date(Date.UTC(2026, 7, 1) + n * 864e5).toISOString();

/** A season of `rounds` rounds where `score(h, a, r)` gives each result. */
function season(rounds: number, score: (h: string, a: string, r: number) => [number, number]): Fixture[] {
  const out: Fixture[] = [];
  for (let r = 0; r < rounds; r++) {
    // simple rotation: pairs change each round
    const rot = [ids[0], ...ids.slice(1).map((_, i) => ids[1 + ((i + r) % (ids.length - 1))])];
    for (let i = 0; i < ids.length / 2; i++) {
      const [h, a] = r % 2 ? [rot[ids.length - 1 - i], rot[i]] : [rot[i], rot[ids.length - 1 - i]];
      const [hs, as] = score(h, a, r);
      out.push({ id: `f${r}-${i}`, compId: "L1", round: r + 1, date: day(r * 7), homeId: h, awayId: a, hs, as });
    }
  }
  return out;
}
const upcoming = (h: string, a: string, r: number): Fixture => ({ id: `u-${h}-${a}`, compId: "L1", round: r + 1, date: day(r * 7), homeId: h, awayId: a, hs: null, as: null });

// "a" is a steady giant: it wins every match 3-0. Everyone else draws 1-1.
const giant = (h: string, a: string): [number, number] => (h === "a" ? [3, 0] : a === "a" ? [0, 3] : [1, 1]);

test("too few matches: no index at all", () => {
  const fx = season(3, giant);
  assert.equal(reliabilityOf({ home: team("a"), away: team("b"), fixture: upcoming("a", "b", 3), compFixtures: fx }), null);
});

test("a steady favourite with plenty of data scores high, with solid markets", () => {
  const fx = season(16, giant);
  const r = reliabilityOf({ home: team("a"), away: team("b"), fixture: upcoming("a", "b", 16), compFixtures: fx })!;
  assert.ok(r, "index expected");
  assert.ok(r.score >= REL.levels.solid, `score ${r.score}`);
  assert.equal(r.fav, 0);
  assert.ok(r.picks.length >= 1 && r.picks.length <= 2);
  assert.ok(r.picks.some((p) => p.market === "1" || p.market === "1X"));
  assert.ok(r.criteria.data === 1);
});

test("a coin toss between two erratic teams scores lower than the steady favourite", () => {
  // Wild swings: results alternate between big wins and big losses.
  const wild = (h: string, a: string, r: number): [number, number] => ((r + h.charCodeAt(0) + a.charCodeAt(0)) % 3 === 0 ? [4, 0] : (r + h.charCodeAt(0)) % 3 === 1 ? [0, 4] : [2, 2]);
  const fx = season(16, wild);
  const rWild = reliabilityOf({ home: team("c"), away: team("d"), fixture: upcoming("c", "d", 16), compFixtures: fx })!;
  const rGiant = reliabilityOf({ home: team("a"), away: team("b"), fixture: upcoming("a", "b", 16), compFixtures: season(16, giant) })!;
  assert.ok(rWild.score < rGiant.score, `${rWild.score} vs ${rGiant.score}`);
  assert.ok(rWild.criteria.stability < rGiant.criteria.stability);
});

test("a knockout tie is flagged as a doubt and lowers the index", () => {
  const fx = season(16, giant);
  const base = reliabilityOf({ home: team("a"), away: team("b"), fixture: upcoming("a", "b", 16), compFixtures: fx })!;
  const ko = reliabilityOf({ home: team("a"), away: team("b"), fixture: upcoming("a", "b", 16), compFixtures: fx, knockout: true })!;
  assert.ok(ko.risks.includes("cup"));
  assert.ok(ko.score < base.score);
});

test("the match's own result never leaks: later fixtures are ignored", () => {
  const fx = season(16, giant);
  const target = upcoming("a", "b", 10);
  const before = reliabilityOf({ home: team("a"), away: team("b"), fixture: target, compFixtures: fx.filter((f) => f.date < target.date) });
  const all = reliabilityOf({ home: team("a"), away: team("b"), fixture: target, compFixtures: fx });
  assert.deepEqual(before, all);
});

test("levels follow the thresholds", () => {
  assert.equal(levelOfScore(85), "top");
  assert.equal(levelOfScore(70), "solid");
  assert.equal(levelOfScore(58), "medium");
  assert.equal(levelOfScore(30), "fragile");
});
