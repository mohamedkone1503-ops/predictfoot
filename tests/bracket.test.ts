import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBracket, stageOf } from "../lib/bracket.ts";
import { DEFAULT_BASE, type Strength } from "../lib/engine.ts";
import type { Fixture } from "../lib/types";

const fx = (id: string, stage: string | null, round: number | null, h: string, a: string, hs: number | null = null, as: number | null = null, date = "2027-01-01T20:00:00Z"): Fixture =>
  ({ id, compId: "c", round, stage, date, homeId: h, awayId: a, hs, as });

// Team "t0" is the strongest, strength falls with the number.
const strengthOf = (id: string) => {
  const n = Number(id.slice(1));
  return { att: 1.6 - n * 0.03, def: 0.6 + n * 0.03, rates: {}, prior: { att: 1, def: 1 }, weight: 1 } as unknown as Strength;
};

test("stageOf reads both sources and skips league, group and qualifying rounds", () => {
  assert.equal(stageOf(fx("fm1", "LAST_16", null, "a", "b"))?.key, "r16");
  assert.equal(stageOf(fx("fm1", "PLAYOFFS", null, "a", "b"))?.key, "po");
  assert.equal(stageOf(fx("am1", "Play-offs", null, "a", "b")), null);
  assert.equal(stageOf(fx("am1", "Knockout Round Play-offs", null, "a", "b"))?.key, "po");
  assert.equal(stageOf(fx("am1", "Quarter-finals", null, "a", "b"))?.key, "qf");
  assert.equal(stageOf(fx("am1", "Round of 32", null, "a", "b"))?.key, "r32");
  assert.equal(stageOf(fx("am1", "3rd Round", null, "a", "b"))?.key, "k3");
  assert.equal(stageOf(fx("am1", "Final", null, "a", "b"))?.key, "f");
  assert.equal(stageOf(fx("am1", "2nd Qualifying Round", null, "a", "b")), null);
  assert.equal(stageOf(fx("am1", "Regular Season - 3", 3, "a", "b")), null);
  assert.equal(stageOf(fx("fm1", "GROUP_STAGE", null, "a", "b")), null);
});

test("Champions League format is projected from the league-phase order down to the final", () => {
  const order = Array.from({ length: 36 }, (_, i) => `t${i}`);
  const b = buildBracket({ fixtures: [fx("fm1", "LEAGUE_STAGE", 1, "t0", "t1")], order, strengthOf, base: DEFAULT_BASE, runs: 2000 });
  assert.ok(b);
  assert.deepEqual(b.rounds.map((r) => r.key), ["po", "r16", "qf", "sf", "f"]);
  assert.deepEqual(b.rounds.map((r) => r.slots.length), [8, 8, 4, 2, 1]);
  // 9th plays 24th; the top seed waits in the round of 16 against the 16th/17th tie.
  assert.deepEqual([b.rounds[0].slots[0].a.team, b.rounds[0].slots[0].b.team], ["t8", "t23"]);
  const top = b.rounds[1].slots[0];
  assert.equal(top.a.team, "t0");
  assert.ok(["t15", "t16"].includes(top.b.team!));
  const total = b.teams.reduce((s, x) => s + x.win, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.equal(b.teams[0].teamId, "t0"); // the strongest club is the favourite
  const t0 = b.teams.find((x) => x.teamId === "t0")!;
  assert.equal(t0.reach[0], 0); // no play-off for the top 8
  assert.equal(t0.reach[1], 1);
  const t30 = b.teams.find((x) => x.teamId === "t30");
  assert.equal(t30, undefined); // eliminated in the league phase
});

test("real ties: known winners go through, the rest is simulated and later rounds projected", () => {
  const f: Fixture[] = [];
  // Round of 16, all played: the home side of the 2nd leg wins 2-0 on aggregate.
  for (let i = 0; i < 8; i++) {
    const a = `t${i}`;
    const b = `t${15 - i}`;
    f.push(fx(`fm${i}a`, "LAST_16", null, b, a, 0, 0, "2027-02-10T20:00:00Z"));
    f.push(fx(`fm${i}b`, "LAST_16", null, a, b, 2, 0, "2027-03-10T20:00:00Z"));
  }
  // Quarter-finals drawn, first leg of one tie played.
  f.push(fx("fq1", "QUARTER_FINALS", null, "t7", "t0", 3, 0, "2027-04-07T20:00:00Z"));
  f.push(fx("fq2", "QUARTER_FINALS", null, "t0", "t7", null, null, "2027-04-14T20:00:00Z"));
  for (const [x, y] of [["t1", "t6"], ["t2", "t5"], ["t3", "t4"]]) f.push(fx(`fq${x}`, "QUARTER_FINALS", null, x, y, null, null, "2027-04-08T20:00:00Z"));

  const b = buildBracket({ fixtures: f, order: null, strengthOf, base: DEFAULT_BASE, runs: 3000 })!;
  assert.deepEqual(b.rounds.map((r) => r.key), ["r16", "qf", "sf", "f"]);
  assert.ok(b.rounds[0].slots.every((s) => s.winner !== null && !s.projected));
  assert.equal(b.rounds[0].slots.find((s) => s.a.team === "t0")!.winner, "t0");
  const qf = b.rounds[1].slots.find((s) => s.a.team === "t0")!;
  assert.equal(qf.winner, null);
  assert.ok(qf.a.win < 0.5, "3-0 down after the first leg, t0 is no longer the favourite");
  assert.ok(b.rounds[2].slots.every((s) => s.projected));
  const t15 = b.teams.find((x) => x.teamId === "t15")!;
  assert.equal(t15.reach[1], 0); // knocked out in the round of 16
});

test("a single-leg tie level after the match is won by the club seen in the next round", () => {
  const f: Fixture[] = [
    fx("am1", "Semi-finals", null, "t1", "t2", 1, 1, "2027-04-01T20:00:00Z"),
    fx("am2", "Semi-finals", null, "t3", "t4", 2, 0, "2027-04-02T20:00:00Z"),
    fx("am3", "Final", null, "t2", "t3", null, null, "2027-05-20T20:00:00Z"),
  ];
  const b = buildBracket({ fixtures: f, order: null, strengthOf, base: DEFAULT_BASE, runs: 1000 })!;
  assert.deepEqual(b.rounds.map((r) => r.key), ["sf", "f"]);
  assert.equal(b.rounds[0].slots[0].winner, "t2");
  assert.equal(b.rounds[1].slots[0].projected, false);
  assert.equal(b.teams.find((x) => x.teamId === "t1")!.win, 0);
});

test("the two clubs shown in a slot add up to 100%", () => {
  const order = Array.from({ length: 36 }, (_, i) => `t${i}`);
  const b = buildBracket({ fixtures: [], order, strengthOf, base: DEFAULT_BASE, runs: 1500 })!;
  for (const r of b.rounds) for (const s of r.slots) assert.ok(Math.abs(s.a.win + s.b.win - 1) < 1e-9);
});
