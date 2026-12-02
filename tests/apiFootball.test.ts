import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiFootball, seasonFor } from "../lib/data/apiFootball.ts";
import { clubKey, createCombinedProvider } from "../lib/data/combined.ts";

const noCache = <T,>(_k: string, _t: number, fn: () => Promise<T>) => fn();

const afFixture = (id: number, date: string, status: string, round: string, h: [number, string], a: [number, string], g: [number | null, number | null]) => ({
  fixture: { id, date, status: { short: status } },
  league: { round },
  teams: { home: { id: h[0], name: h[1], logo: `https://media.api-sports.io/football/teams/${h[0]}.png` }, away: { id: a[0], name: a[1], logo: null } },
  goals: { home: g[0], away: g[1] },
});

test("season follows the competition calendar", () => {
  assert.equal(seasonFor("af66", new Date("2026-12-02T00:00:00Z")), 2026);
  assert.equal(seasonFor("af66", new Date("2027-03-01T00:00:00Z")), 2026);
  assert.equal(seasonFor("af253", new Date("2027-03-01T00:00:00Z")), 2027);
});

test("club names from both sources reduce to the same key", () => {
  assert.equal(clubKey("Paris Saint-Germain FC"), clubKey("Paris Saint Germain"));
  assert.equal(clubKey("FC Bayern München"), clubKey("Bayern Munchen"));
  assert.equal(clubKey("Olympique de Marseille"), "olympique marseille");
});

test("maps API-Football fixtures and never accepts an error payload", async () => {
  process.env.API_FOOTBALL_KEY = "test-af";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.equal((init.headers as Record<string, string>)["x-apisports-key"], "test-af");
    if (url.includes("league=307"))
      return Response.json({ errors: [], response: [
        afFixture(1, "2026-11-01T17:00:00+00:00", "FT", "Regular Season - 9", [2932, "Al-Hilal Saudi FC"], [2939, "Al-Nassr"], [3, 1]),
        afFixture(2, "2026-12-20T17:00:00+00:00", "NS", "Regular Season - 14", [2939, "Al-Nassr"], [2932, "Al-Hilal Saudi FC"], [null, null]),
        afFixture(3, "2026-11-05T17:00:00+00:00", "CANC", "Regular Season - 10", [2939, "Al-Nassr"], [2940, "Al-Ittihad"], [null, null]),
      ] });
    return Response.json({ errors: { requests: "You have reached the request limit for the day" }, response: [] });
  }) as typeof fetch;
  const af = createApiFootball(noCache);
  const d = await af.compData("af307");
  assert.deepEqual(d.teams.map((t) => t.id), ["at2932", "at2939"]);
  assert.equal(d.fixtures.length, 2, "cancelled match dropped");
  assert.deepEqual([d.fixtures[0].hs, d.fixtures[0].as, d.fixtures[0].round], [3, 1]
    .concat(9));
  assert.equal(d.fixtures[1].hs, null);
  await assert.rejects(() => af.compData("af253"), /request limit/);
});

test("a club in both sources keeps one identity", async () => {
  process.env.FOOTBALL_DATA_API_KEY = "test-fd";
  process.env.API_FOOTBALL_KEY = "test-af";
  globalThis.fetch = (async (url: string) => {
    if (url.startsWith("https://api.football-data.org/v4/competitions/FL1/matches"))
      return Response.json({ matches: [
        { id: 10, utcDate: "2026-10-01T19:00:00Z", status: "FINISHED", matchday: 7, homeTeam: { id: 524, name: "Paris Saint-Germain FC", shortName: "PSG", tla: "PSG" }, awayTeam: { id: 516, name: "Olympique de Marseille", shortName: "Marseille", tla: "OM" }, score: { fullTime: { home: 2, away: 0 } } },
      ] });
    if (url.startsWith("https://api.football-data.org")) return Response.json({ matches: [] });
    if (url.includes("league=66"))
      return Response.json({ errors: [], response: [
        afFixture(50, "2027-01-18T20:00:00+00:00", "NS", "Round of 32", [85, "Paris Saint Germain"], [1063, "Saint-Etienne"], [null, null]),
      ] });
    return Response.json({ errors: [], response: [] });
  }) as typeof fetch;
  const p = createCombinedProvider(noCache);
  const cup = await p.getFixtures("af66");
  assert.equal(cup[0].homeId, "fd524", "PSG reuses its football-data id");
  assert.equal(cup[0].awayId, "at1063", "unmatched club keeps its API-Football id");
  assert.equal(cup[0].stage, "Round of 32");
  const psg = await p.getTeamFixtures("fd524");
  assert.deepEqual(psg.map((f) => f.compId), ["FL1", "af66"]);
  const found = await p.searchTeams("saint-e");
  assert.equal(found[0]?.id, "at1063");
  assert.ok((await p.listCompetitions()).some((c) => c.id === "af253"));
});

test("a season the plan cannot read is hidden, not retried", async () => {
  process.env.FOOTBALL_DATA_API_KEY = "test-fd";
  process.env.API_FOOTBALL_KEY = "test-af";
  let afCalls = 0;
  globalThis.fetch = (async (url: string) => {
    if (url.startsWith("https://api.football-data.org")) return Response.json({ matches: [] });
    afCalls++;
    if (url.includes("league=307")) return Response.json({ errors: { plan: "Free plans do not have access to this season, try from 2022 to 2024." }, response: [] });
    return Response.json({ errors: [], response: [] });
  }) as typeof fetch;
  const store = new Map<string, unknown>();
  const memCache = async <T,>(k: string, _t: number, fn: () => Promise<T>) => {
    if (!store.has(k)) store.set(k, await fn());
    return store.get(k) as T;
  };
  const p = createCombinedProvider(memCache);
  const ids = (await p.listCompetitions()).map((c) => c.id);
  assert.ok(!ids.includes("af307"), "blocked competition hidden");
  assert.ok(ids.includes("af253"));
  const before = afCalls;
  await p.listCompetitions();
  assert.equal(afCalls, before, "refusal is cached");
});
