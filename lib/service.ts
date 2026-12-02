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
  tieProb,
  type Prediction,
} from "./engine";
import { dayCombos, type DayCombo } from "./combos";
import { hitsWindow } from "./hits";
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
  let bracket: { a: string; b: string; pA: number }[] | null = null;
  if (d.comp.type === "cup") {
    // Projected round of 16 from the projected league-phase order (1v16, 2v15, ...).
    const base = leagueBase(d.fixtures);
    const top = sim.slice(0, 16).map((r) => r.teamId);
    const byId = Object.fromEntries(d.teams.map((t) => [t.id, t]));
    bracket = [];
    for (let i = 0; i < 8; i++) {
      const A = byId[top[i]];
      const B = byId[top[15 - i]];
      if (!A || !B) break;
      bracket.push({ a: A.id, b: B.id, pA: tieProb(strength(A, d.fixtures, base), strength(B, d.fixtures, base), base, 2000, A.id + B.id) });
    }
  }
  return { comp: d.comp, teams: d.teams, sim, runs, bracket };
}

/**
 * Real hit counts for the unlock window: how many matches the model called right
 * yesterday, or over the last 7 days when yesterday had few matches. Never invented.
 */
export async function recentHits(now = Date.now()) {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((c) => Promise.all([p.getTeams(c.id), p.getFixtures(c.id)]).catch(() => null)));
  const rows = loaded.flatMap((x) => (x ? backtest(x[0], x[1]) : []));
  return hitsWindow(rows, now);
}


export interface DayComboOut extends DayCombo {
  matches: Record<string, { fixture: Fixture; home: Team; away: Team; comp: Competition }>;
}

/**
 * Safest combos of the day: one cautious bet per match, across today's matches in the
 * main competitions (Paris time). When today has fewer than 4 matches left, the next
 * day that has enough, within a week.
 */
export async function dailyCombos(now = Date.now()): Promise<{ combos: DayComboOut[]; day: string | null }> {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((comp) => Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch(() => null)));
  const parisDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));
  const byDay = new Map<string, { fixture: Fixture; home: Team; away: Team; comp: Competition; lh: number; la: number }[]>();
  for (const [i, comp] of comps.entries()) {
    if (!loaded[i]) continue;
    const [fx, teams] = loaded[i];
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    const base = leagueBase(fx);
    for (const f of fx) {
      const t = Date.parse(f.date);
      if (isPlayed(f) || t < now || t > now + 7 * 864e5) continue;
      const home = byId[f.homeId];
      const away = byId[f.awayId];
      if (!home || !away) continue;
      const eh = strength(home, fx, base);
      const ea = strength(away, fx, base);
      const day = parisDay(t);
      const list = byDay.get(day) ?? [];
      list.push({ fixture: f, home, away, comp, lh: base.mh * eh.att * ea.def, la: base.ma * ea.att * eh.def });
      byDay.set(day, list);
    }
  }
  const day = [...byDay.keys()].sort().find((d) => byDay.get(d)!.length >= 4) ?? null;
  if (!day) return { combos: [], day: null };
  const pool = byDay.get(day)!;
  const byId = Object.fromEntries(pool.map((m) => [m.fixture.id, m]));
  const combos = dayCombos(pool.map((m) => ({ id: m.fixture.id, lh: m.lh, la: m.la }))).map((c) => ({
    ...c,
    matches: Object.fromEntries(
      c.legs.map((l) => {
        const { fixture, home, away, comp } = byId[l.matchId];
        return [l.matchId, { fixture, home, away, comp }];
      }),
    ),
  }));
  return { combos, day };
}
