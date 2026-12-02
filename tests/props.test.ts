import { test } from "node:test";
import assert from "node:assert/strict";
import { matchProps, poissonOver, type TeamSeason } from "../lib/props.ts";
import { createApiFootball } from "../lib/data/apiFootball.ts";

const P = (name: string, apps: number, goals: number, assists: number, shotsOn: number, yellow: number) => ({ name, apps, minutes: apps * 85, goals, assists, shotsOn, yellow, red: 0 });

const home: TeamSeason = {
  matches: 15,
  players: [P("Striker", 15, 12, 2, 30, 1), P("Winger", 14, 4, 7, 15, 3), P("Mid", 15, 1, 3, 6, 6), P("Bench", 2, 1, 0, 1, 0)],
  corners: { for: 6, against: 4 },
};
const away: TeamSeason = { matches: 15, players: [P("Nine", 15, 6, 1, 18, 2), P("Back", 15, 0, 1, 2, 5)], corners: { for: 4, against: 6 } };

test("poissonOver matches the closed form", () => {
  assert.ok(Math.abs(poissonOver(2, 0.5) - (1 - Math.exp(-2))) < 1e-9);
  assert.ok(Math.abs(poissonOver(2, 1.5) - (1 - 3 * Math.exp(-2))) < 1e-9);
});

test("player props rank the obvious candidates and stay sane", () => {
  const m = matchProps(home, away, 1.8, 1.0);
  assert.equal(m.scorers[0].name, "Striker");
  assert.ok(m.scorers[0].anytime > 0.4 && m.scorers[0].anytime < 0.8, `striker ${m.scorers[0].anytime}`);
  assert.ok(!m.scorers.some((p) => p.name === "Bench"), "too few minutes");
  assert.equal(m.assisters[0].name, "Winger");
  assert.equal(m.booked[0].name, "Mid");
  const firstTotal = m.scorers.reduce((s, p) => s + p.first, 0);
  assert.ok(firstTotal < 1 - Math.exp(-2.8) + 1e-9, "first-scorer chances never exceed a goal being scored");
  assert.ok(m.corners && Math.abs(m.corners.expected - 10) < 1e-9);
  assert.ok(m.cards && m.cards.expected > 0);
  assert.ok(m.shotsOn.home > m.shotsOn.away);
});

test("API-Football squad stats are summed per club and corners averaged", async () => {
  process.env.API_FOOTBALL_KEY = "k";
  globalThis.fetch = (async (url: string) => {
    if (url.endsWith("/status")) return Response.json({ errors: [], response: { subscription: { plan: "Pro" } } });
    if (url.includes("/players?team=85&season=2026&page=1"))
      return Response.json({ errors: [], paging: { current: 1, total: 1 }, response: [
        { player: { name: "K. Mbappé", photo: "p.png" }, statistics: [
          { team: { id: 85 }, games: { appearences: 10, minutes: 880, position: "Attacker" }, goals: { total: 9, assists: 2 }, shots: { on: 20 }, cards: { yellow: 1, red: 0 } },
          { team: { id: 85 }, games: { appearences: 5, minutes: 430 }, goals: { total: 4, assists: 1 }, shots: { on: 9 }, cards: { yellow: 0, red: 0 } },
          { team: { id: 999 }, games: { appearences: 3, minutes: 270 }, goals: { total: 2, assists: 0 }, shots: { on: 5 }, cards: { yellow: 0, red: 0 } },
        ] },
      ] });
    if (url.includes("/fixtures?team=85&last=40"))
      return Response.json({ errors: [], response: [1, 2, 3, 4, 5, 6].map((i) => ({ fixture: { id: i, date: `2026-11-0${i}T20:00:00+00:00`, status: { short: "FT" } } })) });
    const fx = /fixtures\/statistics\?fixture=(\d+)/.exec(url);
    if (fx)
      return Response.json({ errors: [], response: [
        { team: { id: 85 }, statistics: [{ type: "Corner Kicks", value: 6 }] },
        { team: { id: 7 }, statistics: [{ type: "Corner Kicks", value: Number(fx[1]) }] },
      ] });
    return Response.json({ errors: [], response: [] });
  }) as typeof fetch;
  const af = createApiFootball(<T,>(_k: string, _t: number, fn: () => Promise<T>) => fn());
  const s = await af.teamSeason(85);
  assert.ok(s);
  assert.deepEqual([s.players[0].apps, s.players[0].goals, s.players[0].shotsOn], [15, 13, 29], "other club's stats left out");
  assert.deepEqual(s.corners, { for: 6, against: (6 + 5 + 4 + 3 + 2) / 5 }, "last 5 matches");
});
