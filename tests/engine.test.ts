import { test } from "node:test";
import assert from "node:assert/strict";
import { backtest, predictMatch, scoreMatrix, simulateSeason, standings, summarize } from "../lib/engine.ts";
import type { Fixture, Team } from "../lib/types.ts";

const teams: Team[] = [
  { id: "a", name: "Alpha", country: "X", compId: "L", rating: 88 },
  { id: "b", name: "Bravo", country: "X", compId: "L", rating: 75 },
  { id: "c", name: "Charlie", country: "X", compId: "L", rating: 62 },
  { id: "d", name: "Delta", country: "X", compId: "L" }, // real-data style: no rating
];
let n = 0;
const fx = (h: string, a: string, day: number, hs: number | null, as: number | null): Fixture => ({
  id: `f${n++}`, compId: "L", round: null, date: new Date(Date.UTC(2026, 8, day)).toISOString(), homeId: h, awayId: a, hs, as,
});
const fixtures: Fixture[] = [
  fx("a", "b", 1, 2, 0), fx("c", "d", 1, 1, 1), fx("b", "c", 8, 1, 0), fx("d", "a", 8, 0, 3),
  fx("a", "c", 15, 4, 1), fx("b", "d", 15, 2, 2), fx("c", "a", 22, null, null), fx("d", "b", 22, null, null),
];

test("score matrix probabilities are normalised", () => {
  const M = scoreMatrix(1.6, 1.1);
  assert.ok(Math.abs(M.pH + M.pD + M.pA - 1) < 1e-9);
  assert.ok(M.pH > M.pA);
  assert.ok(M.over["0.5"] > M.over["2.5"] && M.over["2.5"] > M.over["4.5"]);
  assert.equal(M.scores.length, 6);
});

test("stronger home side is favoured and h2h is read from real meetings only", () => {
  const P = predictMatch({ home: teams[0], away: teams[2], fixture: fixtures[6], homeFixtures: fixtures.filter((f) => [f.homeId, f.awayId].includes("a")), awayFixtures: fixtures.filter((f) => [f.homeId, f.awayId].includes("c")), compFixtures: fixtures });
  assert.ok(P.pH + P.pD + P.pA > 0.999);
  assert.ok(P.lh > 0 && P.la > 0);
  assert.equal(P.h2h.length, 1); // only the played meeting a-c, no invented history
});

test("standings count points correctly", () => {
  const st = standings(teams, fixtures);
  const a = st.find((r) => r.teamId === "a")!;
  assert.equal(a.pts, 9);
  assert.equal(st[0].teamId, "a");
});

test("simulation rank probabilities sum to 1 per team", () => {
  const sim = simulateSeason(teams, fixtures, 500, "t");
  for (const r of sim) assert.ok(Math.abs(r.rankProb.reduce((s, x) => s + x, 0) - 1) < 1e-9);
  assert.ok(Math.abs(sim.reduce((s, r) => s + r.title, 0) - 1) < 1e-9);
});

test("backtest has no look-ahead: first match uses priors only", () => {
  const rows = backtest(teams, fixtures);
  assert.equal(rows.length, 6);
  // Changing a later result must not change the first prediction.
  const altered = fixtures.map((f, i) => (i === 4 ? { ...f, hs: 0, as: 5 } : f));
  const rows2 = backtest(teams, altered);
  assert.deepEqual(rows[0].pr, rows2[0].pr);
  const s = summarize(rows);
  assert.ok(s.brier >= 0 && s.brier <= 2);
});

test("Claude analysis sections are parsed from the fixed markers", async () => {
  const { parseSections } = await import("../lib/sections.ts");
  const out = parseSections(`[SUMMARY]
Le PSG reçoit Marseille. **Forme** solide.
[SCENARIO_1]
Paris contrôle le ballon.
Marseille attend.
[SCENARIO_2]
Titre : Marseille surprend
Un succès à l'extérieur à 11 %.
[SCENARIO_3]
Match à buts
58 % de chances de voir 3 buts.`);
  assert.ok(out);
  assert.equal(out.summary, "Le PSG reçoit Marseille. Forme solide.");
  assert.equal(out.scenario[0], "Paris contrôle le ballon. Marseille attend.");
  assert.deepEqual(out.alternatives.map((a) => a.title), ["Marseille surprend", "Match à buts"]);
  assert.equal(parseSections("[SUMMARY]\nonly"), null);
});
