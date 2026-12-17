// Server-side orchestration between the data provider and the engine.
import { provider } from "./data";
import {
  backtest,
  isPlayed,
  leagueBase,
  predictMatch,
  quick1x2,
  scoreMatrix,
  simulateSeason,
  standings,
  strength,
  type Prediction,
} from "./engine";
import { buildBracket, stageOf } from "./bracket";
import { dayCombos, type DayCombo } from "./combos";
import { hitsWindow } from "./hits";
import { safePick, weeklyAccuracy } from "./accuracy";
import { lastResults, type ResultOut } from "./lastResults";
import { pickWatch, recentRecord, type WatchTag } from "./watch";
import { confOf, findValues, MAIN_MARKETS, modelChances, scorerValues, type MainMarket, type MatchQuotes, type ValueBet } from "./value";
import { matchProps } from "./props";
import { reliabilityOf, type Reliability } from "./reliability";
import { unstable_cache } from "next/cache";
import { LIVE_MS, phaseOf } from "./phase";
import type { Competition, Fixture, Team } from "./types";

/**
 * A result shared by every visitor, kept `ttl` seconds in the server cache and refreshed in
 * the background (visitors never wait for a refresh once it exists).
 *
 * `compute(true)` must throw when a competition failed to load (the free football-data plan
 * allows 10 requests a minute), so an incomplete answer is never stored for everyone. The
 * visitor then gets the best answer available right now, not stored, and if even that
 * fails, the previous result (`prev` key) rather than an error page.
 */
async function shared<T>(key: string[], ttl: number, compute: (strict: boolean) => Promise<T>, prev?: string[]): Promise<T> {
  try {
    return await unstable_cache(() => compute(true), key, { revalidate: ttl })();
  } catch (err) {
    console.error(`${key[0]}: incomplete, answering without storing`, err);
    try {
      return await compute(false);
    } catch (err2) {
      if (!prev) throw err2;
      return unstable_cache(() => Promise.reject(err2), prev, { revalidate: ttl })();
    }
  }
}

/** Throws when one of the competitions did not load (see `shared`). */
function complete(label: string, strict: boolean, loaded: unknown[]) {
  const failed = loaded.filter((x) => !x).length;
  if (strict && failed) throw new Error(`${label}: ${failed} competition(s) failed to load`);
}

export async function predictFor(team1Id: string, team2Id: string): Promise<Prediction | null> {
  return (await loadMatch(team1Id, team2Id))?.P ?? null;
}

/** The prediction plus the fixtures it was built from (for market statistics). */
export async function loadMatch(team1Id: string, team2Id: string): Promise<{ P: Prediction; homeFixtures: Fixture[]; awayFixtures: Fixture[] } | null> {
  const p = provider();
  const [t1, t2] = await Promise.all([p.getTeam(team1Id), p.getTeam(team2Id)]);
  if (!t1 || !t2 || t1.id === t2.id) return null;
  const [f1, f2] = await Promise.all([p.getTeamFixtures(t1.id), p.getTeamFixtures(t2.id)]);
  const meet = (f: Fixture) => (f.homeId === t1.id && f.awayId === t2.id) || (f.homeId === t2.id && f.awayId === t1.id);
  // Next meeting still to come or in progress (a past one without its score is not "next").
  const upcoming = f1.filter((f) => meet(f) && phaseOf(f) !== "over").sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const last = f1.filter((f) => meet(f) && isPlayed(f)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const fixture = upcoming ?? last ?? null;
  // Home team follows the fixture; on neutral ground the first pick is listed first.
  const homeIsT1 = !fixture || fixture.homeId === t1.id;
  // A finished match is predicted as we would have before kick-off: only earlier fixtures,
  // so the result itself never leaks into the numbers we compare it with.
  const before = fixture && isPlayed(fixture) ? (fx: Fixture[]) => fx.filter((f) => f.date < fixture.date) : (fx: Fixture[]) => fx;
  const [home, away, hf, af] = homeIsT1 ? [t1, t2, before(f1), before(f2)] : [t2, t1, before(f2), before(f1)];
  const compId = fixture?.compId ?? (home.compId && home.compId === away.compId ? home.compId : null);
  const compFixtures = compId ? before(await p.getFixtures(compId)) : null;
  const P = predictMatch({ home, away, fixture, homeFixtures: hf, awayFixtures: af, compFixtures });
  return { P, homeFixtures: hf, awayFixtures: af };
}

export interface WeekPick {
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
  pr: [number, number, number];
}

/** Matches of the week to show on the home page; computed every 15 minutes for everyone. */
export async function weekPicks(limit = 10): Promise<WeekPick[]> {
  const all = await shared(["week-picks-v1"], 900, (strict) => computeWeekPicks(Date.now(), strict));
  // Kick-off passed since the shared list was made: drop those matches.
  const now = Date.now();
  return all
    .filter((x) => Date.parse(x.fixture.date) >= now)
    .slice(0, limit)
    .sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1))
    .map(({ weight: _w, ...x }) => x);
}

/** Upcoming matches of the week, most interesting first (the 60 best are kept). */
async function computeWeekPicks(now: number, strict: boolean): Promise<(WeekPick & { weight: number })[]> {
  const p = provider();
  const end = now + 7 * 864e5;
  const out: (WeekPick & { weight: number })[] = [];
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  // Fetch all competitions at once; one failing competition must not empty the list.
  const loaded = await Promise.all(
    comps.map((comp) => Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch(() => null)),
  );
  complete("week picks", strict, loaded);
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
  return out.sort((a, b) => b.weight - a.weight).slice(0, 60);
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

/** Season simulation (3,000 runs): computed once an hour per competition, not per visitor. */
export async function competitionProjection(id: string, runs = 3000) {
  const r = await unstable_cache(() => computeProjection(id, runs), ["comp-projection-v1", id, String(runs)], { revalidate: 3600 })();
  return r && structuredClone(r);
}

async function computeProjection(id: string, runs: number) {
  const d = await competitionData(id);
  if (!d) return null;
  const sim = simulateSeason(d.teams, d.fixtures, runs, id);
  return { comp: d.comp, teams: d.teams, sim, runs };
}

/** Knockout bracket of a cup, down to the final, with the model's chances. */
export async function competitionBracket(id: string) {
  const r = await unstable_cache(() => computeBracket(id), ["comp-bracket-v1", id], { revalidate: 3600 })();
  return r && structuredClone(r);
}

async function computeBracket(id: string) {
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

/**
 * Real hit counts for the unlock window: how many matches the model called right
 * yesterday, or over the last 7 days when yesterday had few matches. Never invented.
 */
export function recentHits(now = Date.now()) {
  return shared(["recent-hits-v1", parisDayOf(now)], 3600, (strict) => computeHits(now, strict));
}

async function computeHits(now: number, strict: boolean) {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((c) => Promise.all([p.getTeams(c.id), p.getFixtures(c.id)]).catch(() => null)));
  complete("recent hits", strict, loaded);
  const rows = loaded.flatMap((x) => (x ? backtest(x[0], x[1]) : []));
  return hitsWindow(rows, now);
}

/** Landing page: real weekly accuracy of confident safe picks + matches analysed. */
export function landingAccuracy(now = Date.now()) {
  return shared(["landing-accuracy-v1", parisDayOf(now)], 3600, (strict) => computeAccuracy(now, strict));
}

async function computeAccuracy(now: number, strict: boolean) {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((c) => Promise.all([p.getTeams(c.id), p.getFixtures(c.id)]).catch(() => null)));
  complete("landing accuracy", strict, loaded);
  const rows = loaded.flatMap((x) => (x ? backtest(x[0], x[1]) : []));
  return weeklyAccuracy(rows, now);
}


export interface LastResultsOut {
  day: string | null;
  /** Only the matches the model called right (Mohamed's choice, 2026-12-16). */
  results: (ResultOut & { home: Team; away: Team; comp: Competition })[];
}

/**
 * "Yesterday's results" ticker (landing page and app): the matches of the last day with matches
 * in the main competitions that the model called right before kick-off (walk-forward: each match
 * predicted only from earlier matches), next to the real score. Only hits are shown, by choice,
 * so no "X out of Y" count is given anywhere.
 */
export function lastDayResults(now = Date.now()): Promise<LastResultsOut> {
  return shared(["last-results-v3", parisDayOf(now)], 3600, (strict) => computeLastResults(now, strict), ["last-results-v3", parisDayOf(now - 864e5)]);
}

async function computeLastResults(now: number, strict: boolean): Promise<LastResultsOut> {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((c) => Promise.all([p.getTeams(c.id), p.getFixtures(c.id)]).catch(() => null)));
  complete("last results", strict, loaded);
  const teams: Record<string, Team> = {};
  const compOf: Record<string, Competition> = {};
  const rows = loaded.flatMap((x, i) => {
    if (!x) return [];
    for (const t of x[0]) teams[t.id] = t;
    for (const f of x[1]) compOf[f.id] = comps[i];
    return backtest(x[0], x[1]);
  });
  const last = lastResults(rows, now);
  if (!last) return { day: null, results: [] };
  return {
    day: last.day,
    results: last.results
      .filter((r) => r.hit && teams[r.homeId] && teams[r.awayId] && compOf[r.id])
      .map((r) => ({ ...r, home: teams[r.homeId], away: teams[r.awayId], comp: compOf[r.id] })),
  };
}

export interface DayComboOut extends DayCombo {
  matches: Record<string, { fixture: Fixture; home: Team; away: Team; comp: Competition }>;
}

/**
 * Safest combos of the day: one cautious bet per match, across today's matches in the
 * main competitions (Paris time). When today has fewer than 4 matches left, the next
 * day that has enough, within a week.
 */
export function dailyCombos(now = Date.now()): Promise<{ combos: DayComboOut[]; day: string | null }> {
  // Every 30 minutes: started matches leave the combos soon after kick-off.
  const slot = Math.floor(now / 1800e3);
  return shared(["daily-combos-v1", String(slot)], 1800, (strict) => computeCombos(now, strict));
}

async function computeCombos(now: number, strict: boolean): Promise<{ combos: DayComboOut[]; day: string | null }> {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((comp) => Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch(() => null)));
  complete("daily combos", strict, loaded);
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

export interface WatchOut {
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
  pr: [number, number, number];
  tags: WatchTag[];
  /** Kicked off and not over yet: shown as "in progress", no longer a pre-match bet. */
  live?: boolean;
}

export interface DailyWatch {
  day: string | null;
  matches: WatchOut[];
  scanned: number;
  odds: boolean;
}

const parisDayOf = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));

/**
 * Matches to watch: the matches of the day (Paris time) that our statistics flag, in the
 * main competitions. The heavy part is computed every 2 hours and shared by every visitor
 * (no AI involved); what is shown is then decided on each request: finished matches are
 * dropped, matches in progress are marked live (top of the list, no bookmaker gap), and
 * once today has no match left to come, the next day takes over.
 */
export async function dailyWatch(now = Date.now()): Promise<DailyWatch> {
  const slot = Math.floor(now / (2 * 3600e3));
  const pool = await shared(["daily-watch-v3", String(slot)], 2 * 3600, (strict) => computeWatch(now, strict), ["daily-watch-v3", String(slot - 1)]);
  return watchAt(pool, now);
}

type WatchPool = { odds: boolean; days: { day: string; scanned: number; matches: WatchOut[] }[] };

/** What the watch list shows at `now`, from the shared pool. */
export function watchAt(pool: WatchPool, now: number): DailyWatch {
  const live: WatchOut[] = [];
  let pick: { day: string; scanned: number; matches: WatchOut[] } | null = null;
  for (const d of pool.days) {
    const upcoming: WatchOut[] = [];
    for (const m of d.matches) {
      const ph = phaseOf(m.fixture, now);
      if (ph === "live") live.push({ ...m, live: true, tags: m.tags.filter((t) => t.kind !== "value") });
      else if (ph === "upcoming") upcoming.push(m);
    }
    if (!pick && upcoming.length) pick = { ...d, matches: upcoming };
  }
  if (!pick && !live.length) return { day: null, matches: [], scanned: 0, odds: false };
  const sort = (a: WatchOut, b: WatchOut) => (a.fixture.date < b.fixture.date ? -1 : 1);
  return {
    day: pick?.day ?? parisDayOf(now),
    scanned: pick?.scanned ?? live.length,
    odds: pool.odds,
    matches: [...live.sort(sort), ...(pick?.matches ?? []).sort(sort)],
  };
}

async function computeWatch(now: number, strict = false): Promise<WatchPool> {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(
    comps.map((comp) =>
      Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch((e) => {
        console.error(`daily watch: ${comp.id} failed to load`, e);
        return null;
      }),
    ),
  );
  type Row = { fixture: Fixture; home: Team; away: Team; comp: Competition; fx: Fixture[] };
  const byDay = new Map<string, Row[]>();
  for (const [i, comp] of comps.entries()) {
    if (!loaded[i]) continue;
    const [fx, teams] = loaded[i];
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    for (const f of fx) {
      // Finished matches never enter; matches in progress do (they are shown as live).
      if (phaseOf(f, now) === "over" || Date.parse(f.date) > now + 4 * 864e5) continue;
      const home = byId[f.homeId];
      const away = byId[f.awayId];
      if (!home || !away) continue;
      const day = parisDayOf(Date.parse(f.date));
      const list = byDay.get(day) ?? [];
      list.push({ fixture: f, home, away, comp, fx });
      byDay.set(day, list);
    }
  }
  // Today (with whatever is left of it) and the next day with at least 3 matches, so the list
  // can move on to tomorrow as soon as today's last match kicks off.
  const today = parisDayOf(now);
  const sorted = [...byDay.keys()].sort();
  const keep = [...new Set([...sorted.filter((d) => d <= today), ...sorted.filter((d) => d > today && byDay.get(d)!.length >= 3).slice(0, 1)])];
  if (!keep.length && sorted.length) keep.push(sorted[0]);
  // Nothing found while some competitions failed to load (rate limit): throw, so the empty
  // answer is not cached.
  if (!keep.length && loaded.some((x) => !x)) throw new Error("daily watch: competitions failed to load");
  complete("daily watch", strict, loaded);

  let anyOdds = false;
  const days: WatchPool["days"] = [];
  for (const day of keep) {
    const rows = byDay.get(day)!;
    // Bookmaker odds, one competition at a time; any failure just leaves the value tag out.
    const odds: Record<string, [number, number, number]> = {};
    if (p.getDayOdds) {
      const compIds = [...new Set(rows.map((r) => r.comp.id))];
      const all = await Promise.all(compIds.map((id) => p.getDayOdds!(id, day).catch(() => ({}))));
      for (const o of all) Object.assign(odds, o);
    }
    if (Object.keys(odds).length) anyOdds = true;
    const picked = pickWatch(
      rows.map((r) => {
        // Only the matches played before this one: the numbers never see its own result.
        const past = r.fx.filter((f) => f.date < r.fixture.date);
        const base = leagueBase(past);
        const eh = strength(r.home, past, base);
        const ea = strength(r.away, past, base);
        return {
          row: r,
          id: r.fixture.id,
          lh: base.mh * eh.att * ea.def,
          la: base.ma * ea.att * eh.def,
          home: recentRecord(r.home.id, past),
          away: recentRecord(r.away.id, past),
          odds: odds[r.fixture.id] ?? null,
        };
      }),
    );
    const matches: WatchOut[] = picked
      .map((m) => ({ fixture: m.row.fixture, home: m.row.home, away: m.row.away, comp: m.row.comp, pr: quickMatrix(m.lh, m.la), tags: m.tags }))
      .sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1));
    days.push({ day, scanned: rows.length, matches });
  }
  return { odds: anyOdds, days };
}

function quickMatrix(lh: number, la: number): [number, number, number] {
  const M = scoreMatrix(lh, la);
  return [M.pH, M.pD, M.pA];
}

/**
 * The model's real record over the last `days` days, on EVERY played match of the main
 * competitions (walk-forward backtest: each match predicted only from earlier matches).
 * Nothing is filtered out after the fact.
 */
export function modelRecord(days = 30, now = Date.now()) {
  return shared(["model-record-v1", String(days), parisDayOf(now)], 6 * 3600, (strict) => computeRecord(days, now, strict), ["model-record-v1", String(days), parisDayOf(now - 864e5)]);
}

async function computeRecord(days: number, now: number, strict = false) {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((c) => Promise.all([p.getTeams(c.id), p.getFixtures(c.id)]).catch(() => null)));
  complete("model record", strict, loaded);
  const from = now - days * 864e5;
  const rows = loaded.flatMap((x) => (x ? backtest(x[0], x[1]) : [])).filter((r) => {
    const t = Date.parse(r.fixture.date);
    return t >= from && t < now;
  });
  const n = rows.length;
  const safe = rows.map((r) => ({ s: safePick(r.pr), out: r.out })).filter((x) => x.s.p >= 0.8);
  return {
    days,
    matches: n,
    winner: { hits: rows.filter((r) => r.hit).length, total: n },
    goals: { hits: rows.filter((r) => r.overHit).length, total: n },
    safe: { hits: safe.filter((x) => x.s.cover.includes(x.out)).length, total: safe.length },
  };
}

/* ---------- value bets ---------- */

export interface ValueOut extends ValueBet {
  /** `<fixture>:<market>`, stable across the day. */
  key: string;
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
  /** API-Football fixture number, to settle the bet. */
  af: number;
}

export interface DailyValue {
  /** Bookmaker prices were found for at least one match. */
  odds: boolean;
  /** Matches looked at (not started, within the next 36 hours). */
  scanned: number;
  /** Matches that had prices. */
  priced: number;
  bets: ValueOut[];
  /** Competitions looked at, and how many failed to load. */
  comps?: number;
  failed?: number;
  /** Local test only (VALUE_SAMPLE=1): prices made up from the model, never in production. */
  sample?: boolean;
  at: string;
}

const sampleMode = () => process.env.VALUE_SAMPLE === "1" && process.env.VERCEL_ENV !== "production" && process.env.NODE_ENV !== "production";

/**
 * Value bets of the next 36 hours: every match of the main competitions with bookmaker
 * prices, compared with the model on 1X2, total goals, both teams score and anytime
 * scorers. Computed every 2 hours and shared by every visitor (no AI involved).
 */
export async function dailyValue(now = Date.now()): Promise<DailyValue> {
  const slot = Math.floor(now / (2 * 3600e3));
  const data = await shared(["daily-value-v3", String(slot)], 2 * 3600, (strict) => computeValue(now, strict), ["daily-value-v3", String(slot - 1)]);
  // Computed up to 2 hours ago: a match that has kicked off since is no longer a pre-match bet.
  return { ...data, bets: data.bets.filter((b) => phaseOf(b.fixture, now) === "upcoming") };
}

async function computeValue(now: number, strict = false): Promise<DailyValue> {
  const p = provider();
  const sample = sampleMode();
  const empty: DailyValue = { odds: false, scanned: 0, priced: 0, bets: [], at: new Date(now).toISOString() };
  if (!p.getDayMarkets && !sample) return { ...empty, comps: 0 };
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(
    comps.map((comp) =>
      Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch((e) => {
        console.error(`daily value: ${comp.id} failed to load`, e);
        return null;
      }),
    ),
  );
  type Row = { fixture: Fixture; home: Team; away: Team; comp: Competition; fx: Fixture[]; day: string };
  const rows: Row[] = [];
  for (const [i, comp] of comps.entries()) {
    if (!loaded[i]) continue;
    const [fx, teams] = loaded[i];
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    for (const f of fx) {
      const t = Date.parse(f.date);
      if (t <= now || t > now + (sample ? 96 : 36) * 3600e3 || isPlayed(f)) continue;
      const home = byId[f.homeId];
      const away = byId[f.awayId];
      if (home && away) rows.push({ fixture: f, home, away, comp, fx, day: parisDayOf(t) });
    }
  }
  if (!rows.length && loaded.some((x) => !x)) throw new Error("daily value: competitions failed to load");
  complete("daily value", strict, loaded);
  if (!rows.length) return { ...empty, comps: comps.length, failed: 0, fixtures: loaded.reduce((n, x) => n + (x ? x[0].length : 0), 0) } as DailyValue;

  // Prices: one call per competition and day; a failure just leaves those matches out.
  const quotes: Record<string, MatchQuotes> = {};
  if (sample) {
    for (const r of rows) quotes[r.fixture.id] = { af: 0, markets: {}, scorers: {} };
  } else {
    const pairs = [...new Set(rows.map((r) => `${r.comp.id}|${r.day}`))];
    const all = await Promise.all(pairs.map((k) => p.getDayMarkets!(k.split("|")[0], k.split("|")[1]).catch(() => ({}))));
    for (const o of all) Object.assign(quotes, o);
  }

  const bets: ValueOut[] = [];
  const scorerJobs: { r: Row; q: MatchQuotes; lh: number; la: number; conf: number }[] = [];
  for (const [i, r] of rows.entries()) {
    let q = quotes[r.fixture.id];
    if (!q) continue;
    // Only the matches played before this one: the numbers never see its own result.
    const past = r.fx.filter((f) => f.date < r.fixture.date);
    const base = leagueBase(past);
    const eh = strength(r.home, past, base);
    const ea = strength(r.away, past, base);
    const lh = base.mh * eh.att * ea.def;
    const la = base.ma * ea.att * eh.def;
    const games = (id: string) => past.filter((f) => isPlayed(f) && (f.homeId === id || f.awayId === id)).length;
    const gh = games(r.home.id);
    const ga = games(r.away.id);
    if (Math.min(gh, ga) < 4) continue; // too early in the season to trust the model
    const conf = confOf(gh, ga);
    const chances = modelChances(lh, la);
    if (sample) q = quotes[r.fixture.id] = sampleQuotes(chances, i);
    for (const v of findValues(chances, q, conf)) bets.push({ ...v, key: `${r.fixture.id}:${v.market}`, fixture: r.fixture, home: r.home, away: r.away, comp: r.comp, af: q.af });
    if (Object.keys(q.scorers).length) scorerJobs.push({ r, q, lh, la, conf });
  }

  // Scorers need each club's season stats: the 10 soonest matches with scorer prices.
  if (p.getTeamSeason) {
    const jobs = scorerJobs.sort((a, b) => (a.r.fixture.date < b.r.fixture.date ? -1 : 1)).slice(0, 10);
    await Promise.all(
      jobs.map(async ({ r, q, lh, la, conf }) => {
        const [h, a] = await Promise.all([p.getTeamSeason!(r.home.id).catch(() => null), p.getTeamSeason!(r.away.id).catch(() => null)]);
        if (!h || !a) return;
        for (const v of scorerValues(matchProps(h, a, lh, la).scorers, q, conf)) bets.push({ ...v, key: `${r.fixture.id}:${v.market}`, fixture: r.fixture, home: r.home, away: r.away, comp: r.comp, af: q.af });
      }),
    );
  }

  bets.sort((a, b) => b.value - a.value);
  return { comps: comps.length, failed: loaded.filter((x) => !x).length, odds: Object.keys(quotes).length > 0, scanned: rows.length, priced: rows.filter((r) => quotes[r.fixture.id]).length, bets: bets.slice(0, 40), sample: sample || undefined, at: new Date(now).toISOString() };
}

/* Local test data only (VALUE_SAMPLE=1, never in production): bookmaker prices built from the model with a margin and some noise. */
function sampleQuotes(chances: Record<MainMarket, number>, seed: number): MatchQuotes {
  let x = (seed * 7919 + 104729) % 233280;
  const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
  const books = ["Betclic", "1xBet", "Premier Bet", "Unibet", "Bet365"];
  const q: MatchQuotes = { af: 0, markets: {}, scorers: {} };
  for (const k of MAIN_MARKETS) {
    // The market's view: the model's chance pulled a little off, plus a ~6% margin.
    const pm = Math.min(0.95, Math.max(0.04, chances[k] * (1 + (rnd() - 0.56) * 0.3)));
    const avg = +(1 / pm / 1.06).toFixed(2);
    if (avg > 1.01) q.markets[k] = { avg, best: +(avg * (1 + rnd() * 0.06)).toFixed(2), book: books[Math.floor(rnd() * books.length)], n: 6 + Math.floor(rnd() * 6) };
  }
  return q;
}

/* ---------- the safest matches of the day (reliability index) ---------- */

export interface RelOut {
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
  rel: Reliability;
}

export interface DailyReliability {
  /** The Paris day shown (today, or the next day with matches). */
  day: string | null;
  /** Matches still to come that day, and how many had enough data for an index. */
  scanned: number;
  matches: RelOut[];
  /** Matches in progress: out of the ranking (a pre-match bet is no longer possible). */
  live: RelTeaserOut[];
  /** Index of every match still to come in the next 7 days, by fixture id (badges on match lists). */
  scores: Record<string, number>;
  /** Days that have matches still to come (up to 3, sorted), for the day tabs. */
  days: string[];
  at: string;
}

export interface RelTeaserOut {
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
}

/** Knockout tie: a cup round with no league table behind it. */
const isKnockout = (comp: Competition, f: Fixture) => comp.type === "cup" && !!stageOf(f);

/** The reliability index of one match, from its competition's fixtures (same numbers as the daily list). */
export async function matchReliability(fixture: Fixture, home: Team, away: Team): Promise<Reliability | null> {
  if (isPlayed(fixture)) return null;
  const p = provider();
  const [comp, fx] = await Promise.all([p.getCompetition(fixture.compId), p.getFixtures(fixture.compId)]);
  if (!comp) return null;
  return reliabilityOf({ home, away, fixture, compFixtures: fx, knockout: isKnockout(comp, fixture) });
}

type RelRow = { fixture: Fixture; home: Team; away: Team; comp: Competition; rel: Reliability | null };
type RelPool = { rows: RelRow[]; scores: Record<string, number>; at: string };

/**
 * The matches of the day ranked by how solid their analysis is, in the main competitions
 * (Paris time). When today has fewer than 3 matches left, the next day that has some.
 * The indexes are computed every 2 hours and shared by every visitor (no AI involved); the
 * list itself is cut on each request: a match leaves the ranking at kick-off and is shown
 * apart as "in progress" until it is over.
 */
export async function dailyReliability(now = Date.now(), want?: string | null): Promise<DailyReliability> {
  const slot = Math.floor(now / (2 * 3600e3));
  const pool = await shared(["daily-reliability-v3", String(slot)], 2 * 3600, (strict) => computeReliability(now, strict), ["daily-reliability-v3", String(slot - 1)]);
  return reliabilityAt(pool, now, want);
}

/** What the ranking shows at `now`, from the shared pool. */
export function reliabilityAt(pool: RelPool, now: number, want?: string | null): DailyReliability {
  const byDay = new Map<string, RelRow[]>();
  const live: RelTeaserOut[] = [];
  for (const r of pool.rows) {
    const ph = phaseOf(r.fixture, now);
    if (ph === "live") live.push({ fixture: r.fixture, home: r.home, away: r.away, comp: r.comp });
    if (ph !== "upcoming") continue;
    const day = parisDayOf(Date.parse(r.fixture.date));
    const list = byDay.get(day) ?? [];
    list.push(r);
    byDay.set(day, list);
  }
  const days = [...byDay.keys()].sort();
  // A day asked for (tabs Today / Tomorrow / D+2), else today, or the next day with 3+ matches.
  const day = (want && byDay.has(want) ? want : null) ?? days.find((d) => byDay.get(d)!.length >= 3) ?? days[0] ?? null;
  const rows = day ? byDay.get(day)! : [];
  const matches = rows
    .filter((r): r is RelOut => !!r.rel)
    .sort((a, b) => b.rel.score - a.rel.score || (a.fixture.date < b.fixture.date ? -1 : 1));
  const scores = { ...pool.scores };
  for (const r of pool.rows) if (phaseOf(r.fixture, now) !== "upcoming") delete scores[r.fixture.id];
  return { day, scanned: rows.length, matches, live: live.sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1)), scores, days: days.slice(0, 3), at: pool.at };
}

async function computeReliability(now: number, strict = false): Promise<RelPool> {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(
    comps.map((comp) =>
      Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch((e) => {
        console.error(`daily reliability: ${comp.id} failed to load`, e);
        return null;
      }),
    ),
  );
  const rows: RelRow[] = [];
  const scores: Record<string, number> = {};
  for (const [i, comp] of comps.entries()) {
    if (!loaded[i]) continue;
    const [fx, teams] = loaded[i];
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    for (const f of fx) {
      const t = Date.parse(f.date);
      // Matches in progress are kept (shown apart as live); finished ones never enter.
      if (phaseOf(f, now) === "over" || t <= now - LIVE_MS || t > now + 7 * 864e5) continue;
      const home = byId[f.homeId];
      const away = byId[f.awayId];
      if (!home || !away) continue;
      const rel = reliabilityOf({ home, away, fixture: f, compFixtures: fx, knockout: isKnockout(comp, f) });
      if (rel) scores[f.id] = rel.score;
      rows.push({ fixture: f, home, away, comp, rel });
    }
  }
  if (!rows.length && loaded.some((x) => !x)) throw new Error("daily reliability: competitions failed to load");
  complete("daily reliability", strict, loaded);
  // Full rows for the first 3 days that still have matches to come (enough to move on to the
  // next day when today runs out); the 7-day window only feeds the badges.
  const upDays = [...new Set(rows.filter((r) => Date.parse(r.fixture.date) > now).map((r) => parisDayOf(Date.parse(r.fixture.date))))].sort().slice(0, 3);
  const kept = rows.filter((r) => Date.parse(r.fixture.date) <= now || upDays.includes(parisDayOf(Date.parse(r.fixture.date))));
  return { rows: kept, scores, at: new Date(now).toISOString() };
}

/* ---------- the assistant: matches of a day ---------- */

export interface DayMatchesOut {
  /** Paris day shown. */
  day: string | null;
  /** Days that still have matches to come (up to 3). */
  days: string[];
  matches: (RelOut | (Omit<RelOut, "rel"> & { rel: null }))[];
  live: RelTeaserOut[];
}

/**
 * Every match of a day in the main competitions (not only those with a reliability index), from
 * the same shared pool as "Les plus sûrs": no extra data request, so the assistant can list the
 * day's matches as often as it likes.
 */
export async function dayMatches(now = Date.now(), want?: string | null): Promise<DayMatchesOut> {
  const slot = Math.floor(now / (2 * 3600e3));
  const pool = await shared(["daily-reliability-v3", String(slot)], 2 * 3600, (strict) => computeReliability(now, strict), ["daily-reliability-v3", String(slot - 1)]);
  const r = reliabilityAt(pool, now, want);
  const rows = r.day ? pool.rows.filter((x) => phaseOf(x.fixture, now) === "upcoming" && parisDayOf(Date.parse(x.fixture.date)) === r.day) : [];
  return {
    day: r.day,
    days: r.days,
    matches: rows.sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1)) as DayMatchesOut["matches"],
    live: r.live,
  };
}

export { parisDayOf };

/* ---------- the assistant: every match still to come this week, with expected goals ---------- */

export interface PoolMatch {
  fixture: Fixture;
  home: Team;
  away: Team;
  comp: Competition;
  lh: number;
  la: number;
}

/** Matches of the next 7 days with the model's expected goals, shared for 30 minutes (combos on request). */
export async function upcomingPool(now = Date.now()): Promise<PoolMatch[]> {
  const slot = Math.floor(now / 1800e3);
  const all = await shared(["upcoming-pool-v1", String(slot)], 1800, (strict) => computePool(now, strict), ["upcoming-pool-v1", String(slot - 1)]);
  return all.filter((m) => phaseOf(m.fixture, Date.now()) === "upcoming");
}

async function computePool(now: number, strict: boolean): Promise<PoolMatch[]> {
  const p = provider();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const loaded = await Promise.all(comps.map((comp) => Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch(() => null)));
  complete("upcoming pool", strict, loaded);
  const out: PoolMatch[] = [];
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
      out.push({ fixture: f, home, away, comp, lh: base.mh * eh.att * ea.def, la: base.ma * ea.att * eh.def });
    }
  }
  return out.sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1));
}
