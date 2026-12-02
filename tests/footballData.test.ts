import { test } from "node:test";
import assert from "node:assert/strict";
import { footballDataProvider as p } from "../lib/data/footballData.ts";

test("maps football-data.org v4 payloads to the neutral model", async () => {
  process.env.FOOTBALL_DATA_API_KEY = "test-key";
  const calls: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push(url);
    assert.equal((init.headers as Record<string, string>)["X-Auth-Token"], "test-key");
    if (url.endsWith("/competitions/FL1/matches"))
      return Response.json({ matches: [
        { id: 1, utcDate: "2026-09-01T19:00:00Z", status: "FINISHED", matchday: 3, homeTeam: { id: 524, name: "Paris Saint-Germain FC", shortName: "PSG", tla: "PSG", crest: "https://crests.football-data.org/524.png" }, awayTeam: { id: 516, name: "Olympique de Marseille", shortName: "Marseille", tla: "OM" }, score: { fullTime: { home: 2, away: 1 } } },
        { id: 2, utcDate: "2027-03-01T19:00:00Z", status: "TIMED", matchday: 25, homeTeam: { id: 516, name: "Olympique de Marseille", shortName: "Marseille", tla: "OM" }, awayTeam: { id: 524, name: "Paris Saint-Germain FC", shortName: "PSG", tla: "PSG" }, score: { fullTime: { home: null, away: null } } },
      ] });
    return Response.json({ teams: [], matches: [] });
  }) as typeof fetch;
  const teams = await p.getTeams("FL1");
  assert.deepEqual(teams.map((t) => [t.id, t.name, t.compId]), [["fd524", "Paris Saint-Germain FC", "FL1"], ["fd516", "Olympique de Marseille", "FL1"]]);
  const fx = await p.getFixtures("FL1");
  assert.equal(fx[0].hs, 2);
  assert.equal(fx[1].hs, null);
  assert.equal(fx[1].homeId, "fd516");
  const found = await p.searchTeams("marse");
  assert.equal(found[0]?.id, "fd516");
  assert.ok(!calls.some((u) => u.includes("/teams")));
  assert.ok(calls.every((u) => u.startsWith("https://api.football-data.org/v4/")));
});
