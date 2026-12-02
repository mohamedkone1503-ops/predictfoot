// Server-side orchestration between the data provider and the engine.
import { provider } from "./data";
import {
  backtest,
  isPlayed,
  leagueBase,
  predictMatch,
  quick1x2,
  simulateSeason,
  standings,
  strength,
  summarize,
  type Prediction,
} from "./engine";
import { buildBracket, stageOf } from "./bracket";
import type { Competition, Fixture, Team } from "./types";

export async function predictFor(team1Id: string, team2Id: string): Promise<Prediction | null> {
  const p = provider();
  const [t1, t2] = await Promise.all([p.getTeam(team1Id), p.getTeam(team2Id)]);
  if (!t1 || !t2 || t1.id === t2.id) return null;
  const [f1, f2] = await Promise.all([p.getTeamFixtures(t1.id), p.getTeamFixtures(t2.id)]);
  const meet = (f: Fixture) => (f.homeId === t1.id && f.awayId === t2.id) || (f.homeId === t2.id && f.awayId === t1.id);
  const upcoming = f1.filter((f) => meet(f) && !isPlayed(f)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const last = f1.filter((f) => meet(f) && isPlayed(f)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const fixture = upcoming ?? last ?? null;
  // Home team follows the fixture; on neutral ground the first pick is listed first.
  const homeIsT1 = !fixture || fixture.homeId === t1.id;
  const [home, away, hf, af] = homeIsT1 ? [t1, t2, f1, f2] : [t2, t1, f2, f1];
  const compId = fixture?.compId ?? (home.compId && home.compId === away.compId ? home.compId : null);
  const compFixtures = compId ? await p.getFixtures(compId) : null;
  return predictMatch({ home, away, fixture, homeFixtures: hf, awayFixtures: af, compFixtures });
}

export interface WeekPick {
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
  pr: [number, number, number];
}

export async function weekPicks(limit = 10): Promise<WeekPick[]> {
  const p = provider();
  const now = Date.now();
  const end = now + 7 * 864e5;
  const out: (WeekPick & { weight: number })[] = [];
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  // Fetch all competitions at once; one failing competition must not empty the list.
  const loaded = await Promise.all(
    comps.map((comp) => Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch(() => null)),
  );
  for (const [i, comp] of comps.entries()) {
    if (!loaded[i]) continue;
    const [fx, teams] = loaded[i];
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    const base = leagueBase(fx);
    for (const f of fx) {
      const t = Date.parse(f.date);
      if (isPlayed(f) || t < now || t > end) continue;
      const home = byId[f.homeId];
      const away = byId[f.awayId];
      if (!home || !away) continue;
      const sh = strength(home, fx, base);
      const sa = strength(away, fx, base);
      out.push({ fixture: f, home, away, comp, pr: quick1x2(home, away, fx, base), weight: sh.att / sh.def + sa.att / sa.def });
    }
  }
  return out
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1))
    .map(({ weight: _w, ...x }) => x);
}

export async function competitionData(id: string) {
  const p = provider();
  const comp = await p.getCompetition(id);
  if (!comp) return null;
  const [teams, fixtures] = await Promise.all([p.getTeams(id), p.getFixtures(id)]);
  // A cup with no numbered round (no league phase, no groups) is a pure knockout.
  const knockout = comp.knockout ?? (comp.type === "cup" && fixtures.length > 0 && !fixtures.some((f) => f.round !== null));
  return { comp: { ...comp, knockout }, teams, fixtures, table: standings(teams, fixtures) };
}

export async function competitionProjection(id: string, runs = 3000) {
  const d = await competitionData(id);
  if (!d) return null;
  const sim = simulateSeason(d.teams, d.fixtures, runs, id);
  return { comp: d.comp, teams: d.teams, sim, runs };
}

/** Knockout bracket of a cup, down to the final, with the model's chances. */
export async function competitionBracket(id: string) {
  const d = await competitionData(id);
  if (!d || d.comp.type !== "cup") return null;
  const league = d.fixtures.filter((f) => f.round !== null);
  let order: string[] | null = null;
  if (league.length) {
    // League phase over: the real table; otherwise its projected order.
    order = league.every(isPlayed) ? d.table.map((r) => r.teamId) : simulateSeason(d.teams, d.fixtures, 1000, id).map((r) => r.teamId);
  }
  // Clubs still in it get their whole season's form, not only their few cup matches.
  const ko = d.fixtures.filter((f) => stageOf(f)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const alive = [...new Set(ko.length ? ko.flatMap((f) => [f.homeId, f.awayId]) : (order ?? []).slice(0, 24))].slice(0, 32);
  const p = provider();
  const own = new Map(await Promise.all(alive.map(async (tid) => [tid, await p.getTeamFixtures(tid).catch(() => [] as Fixture[])] as const)));
  const base = leagueBase(d.fixtures);
  const byId: Record<string, Team> = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  const strengthOf = (tid: string) => {
    const team = byId[tid] ?? ({ id: tid, name: tid, country: "", compId: null } as Team);
    const fx = own.get(tid);
    return strength(team, fx && fx.length ? fx : d.fixtures, base);
  };
  return { comp: d.comp, teams: d.teams, bracket: buildBracket({ fixtures: d.fixtures, order, strengthOf, base, seed: id }) };
}

export async function trackRecord() {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const perComp: { comp: Competition; summary: ReturnType<typeof summarize> }[] = [];
  const all: ReturnType<typeof backtest> = [];
  const teamsById: Record<string, Team> = {};
  const loaded = await Promise.all(comps.map((c) => Promise.all([p.getTeams(c.id), p.getFixtures(c.id)]).catch(() => null)));
  for (const [i, comp] of comps.entries()) {
    if (!loaded[i]) continue; // one unavailable competition must not hide the others
    const [teams, fx] = loaded[i];
    for (const t of teams) teamsById[t.id] = t;
    const rows = backtest(teams, fx);
    all.push(...rows);
    if (rows.length) perComp.push({ comp, summary: summarize(rows) });
  }
  const last = [...all].sort((a, b) => (a.fixture.date < b.fixture.date ? 1 : -1)).slice(0, 20);
  return {
    summary: summarize(all),
    perComp,
    last: last.map((r) => ({ ...r, home: teamsById[r.fixture.homeId], away: teamsById[r.fixture.awayId] })),
  };
}
