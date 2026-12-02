import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiFootball, flagOf, roundNumber } from "../lib/data/apiFootball.ts";
import { clubKey, createCombinedProvider } from "../lib/data/combined.ts";

const noCache = <T,>(_k: string, _t: number, fn: () => Promise<T>) => fn();
function memCache() {
  const store = new Map<string, unknown>();
  return async <T,>(k: string, _t: number, fn: () => Promise<T>) => {
    if (!store.has(k)) store.set(k, await fn());
    return store.get(k) as T;
  };
}

const afFixture = (id: number, date: string, status: string, round: string, h: [number, string], a: [number, string], g: [number | null, number | null], league = { id: 66, country: "France" }) => ({
  fixture: { id, date, status: { short: status } },
  league: { ...league, round },
  teams: { home: { id: h[0], name: h[1], logo: `https://media.api-sports.io/football/teams/${h[0]}.png` }, away: { id: a[0], name: a[1], logo: null } },
  goals: { home: g[0], away: g[1] },
});

const leagues = [
  { league: { id: 61, name: "Ligue 1", type: "League", logo: "l1.png" }, country: { name: "France", code: "FR" }, seasons: [{ year: 2026, current: true }] },
  { league: { id: 66, name: "Coupe de France", type: "Cup", logo: "cdf.png" }, country: { name: "France", code: "FR" }, seasons: [{ year: 2025, current: false }, { year: 2026, current: true }] },
  { league: { id: 307, name: "Pro League", type: "League", logo: "spl.png" }, country: { name: "Saudi-Arabia", code: "SA" }, seasons: [{ year: 2026, current: true }] },
  { league: { id: 999, name: "Liga Example", type: "League", logo: null }, country: { name: "Peru", code: "PE" }, seasons: [{ year: 2026, current: true }] },
];

function mockFetch(plan: string, calls: string[] = []) {
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    if (url.startsWith("https://api.football-data.org/v4/competitions/FL1/matches"))
      return Response.json({ matches: [
        { id: 10, utcDate: "2026-10-01T19:00:00Z", status: "FINISHED", matchday: 7, homeTeam: { id: 524, name: "Paris Saint-Germain FC", shortName: "PSG", tla: "PSG" }, awayTeam: { id: 516, name: "Olympique de Marseille", shortName: "Marseille", tla: "OM" }, score: { fullTime: { home: 2, away: 0 } } },
      ] });
    if (url.startsWith("https://api.football-data.org")) return Response.json({ matches: [] });
    if (url.endsWith("/status")) return Response.json({ errors: [], response: { subscription: { plan, active: true } } });
    if (url.includes("/leagues?current=true")) return Response.json({ errors: [], response: leagues });
    if (url.includes("/fixtures?league=66&season=2026"))
      return Response.json({ errors: [], response: [
        afFixture(50, "2027-01-18T20:00:00+00:00", "NS", "Round of 32", [85, "Paris Saint Germain"], [1063, "Saint-Etienne"], [null, null]),
        afFixture(51, "2026-11-15T20:00:00+00:00", "CANC", "8th Round", [1063, "Saint-Etienne"], [77, "Angers"], [null, null]),
      ] });
    if (url.includes("/fixtures?league=307"))
      return Response.json({ errors: [], response: [
        afFixture(1, "2026-11-01T17:00:00+00:00", "FT", "Regular Season - 9", [2932, "Al-Hilal Saudi FC"], [2939, "Al-Nassr"], [3, 1], { id: 307, country: "Saudi-Arabia" }),
        afFixture(2, "2026-12-20T17:00:00+00:00", "NS", "Regular Season - 14", [2939, "Al-Nassr"], [2932, "Al-Hilal Saudi FC"], [null, null], { id: 307, country: "Saudi-Arabia" }),
      ] });
    if (url.includes("/teams?search=nassr"))
      return Response.json({ errors: [], response: [{ team: { id: 2939, name: "Al-Nassr", country: "Saudi-Arabia", logo: "n.png" } }] });
    if (url.includes("/teams?search=paris"))
      return Response.json({ errors: [], response: [{ team: { id: 85, name: "Paris Saint Germain", country: "France", logo: "p.png" } }, { team: { id: 1, name: "Paris FC", country: "France", logo: null } }] });
    if (url.includes("/fixtures?team=2939&last"))
      return Response.json({ errors: [], response: [
        afFixture(1, "2026-11-01T17:00:00+00:00", "FT", "Regular Season - 9", [2932, "Al-Hilal Saudi FC"], [2939, "Al-Nassr"], [3, 1], { id: 307, country: "Saudi-Arabia" }),
      ] });
    if (url.includes("/fixtures?team=2939&next")) return Response.json({ errors: [], response: [] });
    if (url.includes("/fixtures?league=")) return Response.json({ errors: { plan: "Free plans do not have access to this season, try from 2022 to 2024." }, response: [] });
    return Response.json({ errors: [], response: [] });
  }) as typeof fetch;
}

test("helpers: flags, round numbers, club keys", () => {
  assert.equal(flagOf("FR"), "🇫🇷");
  assert.equal(flagOf("GB-ENG"), "🏴");
  assert.equal(flagOf(null), "🌍");
  assert.equal(roundNumber("Regular Season - 15"), 15);
  assert.equal(roundNumber("Group A - 2"), 2);
  assert.equal(roundNumber("League Stage - 3"), 3);
  assert.equal(roundNumber("Round of 16"), null);
  assert.equal(clubKey("Paris Saint-Germain FC"), clubKey("Paris Saint Germain"));
  assert.equal(clubKey("FC Bayern München"), clubKey("Bayern Munchen"));
});

test("free plan: API-Football adds nothing and spends no quota", async () => {
  process.env.FOOTBALL_DATA_API_KEY = "test-fd";
  process.env.API_FOOTBALL_KEY = "test-af";
  const calls: string[] = [];
  mockFetch("Free", calls);
  const p = createCombinedProvider(memCache());
  assert.deepEqual((await p.listCompetitions()).map((c) => c.id), ["CL", "FL1", "PL", "PD", "SA", "BL1", "PPL", "DED"]);
  assert.deepEqual(await p.searchTeams("nassr"), []);
  const af = calls.filter((u) => u.includes("api-sports.io"));
  assert.deepEqual(af.map((u) => u.replace(/^.*\.io/, "")), ["/status"], "only the free /status call");
});

test("paid plan: every current competition, on demand", async () => {
  process.env.FOOTBALL_DATA_API_KEY = "test-fd";
  process.env.API_FOOTBALL_KEY = "test-af";
  const calls: string[] = [];
  mockFetch("Pro", calls);
  const p = createCombinedProvider(memCache());
  const comps = await p.listCompetitions();
  const ids = comps.map((c) => c.id);
  assert.ok(!ids.includes("af61"), "Ligue 1 stays on football-data");
  assert.ok(ids.includes("af999") && ids.includes("af307") && ids.includes("af66"));
  assert.equal(comps.find((c) => c.id === "af999")?.flag, "🇵🇪");
  assert.ok(!calls.some((u) => u.includes("/fixtures")), "listing competitions loads no fixtures");

  const cup = await p.getFixtures("af66");
  assert.equal(cup.length, 1, "cancelled match dropped");
  assert.equal(cup[0].homeId, "fd524", "PSG reuses its football-data id");
  assert.equal(cup[0].awayId, "at1063");
  assert.equal(cup[0].stage, "Round of 32");

  const spl = await p.getFixtures("af307");
  assert.deepEqual([spl[0].hs, spl[0].as, spl[0].round], [3, 1, 9]);

  const found = await p.searchTeams("Nassr");
  assert.equal(found[0]?.id, "at2939");
  const paris = await p.searchTeams("paris");
  assert.ok(paris.some((t) => t.id === "at1") && !paris.some((t) => t.id === "at85"), "PSG not listed twice");

  const nassr = await p.getTeamFixtures("at2939");
  assert.equal(nassr[0].compId, "af307");
  assert.equal((await p.getTeam("at2939"))?.name, "Al-Nassr");

  const featured = (await p.listFeaturedCompetitions!()).map((c) => c.id);
  assert.ok(featured.includes("af307") && !featured.includes("af999"), "site-wide features scan popular competitions only");
});

test("errors are thrown, never returned as data", async () => {
  process.env.API_FOOTBALL_KEY = "test-af";
  globalThis.fetch = (async (url: string) =>
    url.endsWith("/status")
      ? Response.json({ errors: [], response: { subscription: { plan: "Pro" } } })
      : url.includes("/leagues")
        ? Response.json({ errors: [], response: leagues })
        : Response.json({ errors: { requests: "You have reached the request limit for the day" }, response: [] })) as typeof fetch;
  const af = createApiFootball(noCache);
  await assert.rejects(() => af.compData("af307"), /request limit/);
});
