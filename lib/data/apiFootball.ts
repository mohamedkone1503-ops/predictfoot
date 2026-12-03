// Second real data source: API-Football v3 (api-sports.io), enabled by API_FOOTBALL_KEY.
// With a paid plan it opens every competition API-Football currently covers (1,000+):
// national leagues and cups, continental cups, Saudi Pro League, MLS, and more.
//
// Budget: nothing is preloaded. The competition list costs 1 request a day, and a
// competition, a team or a team search costs 1 request the first time someone opens
// it, then nothing until its cache window ends (API_FOOTBALL_REVALIDATE seconds,
// 30 min by default). The plan check uses /status, which API-Football does not count.
//
// The free plan cannot read current seasons, so on that plan this source shows
// nothing and the site keeps its football-data.org competitions.
// Error payloads are never cached: API-Football answers HTTP 200 with an `errors`
// object when a limit is hit.
import type { Competition, Fixture, PlayerStat, Team } from "../types";
import type { PlayerSeason, TeamSeason } from "../props.ts";
import { parseBookmakers, type MatchQuotes } from "../value.ts";

const API = "https://v3.football.api-sports.io";

/** football-data.org already serves these API-Football leagues (fresher on its free tier). */
export const AF_DUPLICATES = new Set([2, 61, 39, 140, 135, 78, 94, 88]);

/**
 * Competitions loaded for site-wide features (weekly picks, model track record) and
 * for matching a club's cup games to its league form. Everything else loads on demand.
 */
export const AF_POPULAR = [3, 848, 66, 45, 143, 137, 81, 62, 40, 307, 253, 71, 128, 262, 203, 144, 179, 13];

export interface AfTeam {
  id: string; // `at<id>`
  name: string;
  crestUrl: string | null;
  country: string;
}

export interface AfCompData {
  teams: AfTeam[];
  fixtures: Fixture[]; // team ids are `at<id>`
  /** The plan cannot read this season (free plan: older seasons only). */
  blocked?: boolean;
}

/** An answer that will not change by retrying, unlike a daily or per-minute limit. */
export class PlanError extends Error {}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
/** Caches the result of `fn` under `key`; thrown errors must not be cached. */
export type CacheFn = <T>(key: string, ttl: number, fn: () => Promise<T>) => Promise<T>;

const PLAYED = new Set(["FT", "AET", "PEN", "AWD", "WO"]);
const DROPPED = new Set(["CANC", "ABD"]);
const DAY = 86400;

/** "GB-ENG" -> 🏴, "FR" -> 🇫🇷, no code (World, continents) -> 🌍. */
export function flagOf(code: string | null | undefined): string {
  if (!code) return "🌍";
  if (code.startsWith("GB")) return "🏴";
  if (!/^[A-Z]{2}$/.test(code)) return "🌍";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

/** A numbered round ("Regular Season - 12", "League Stage - 3", "Group A - 2") or null for knockout rounds. */
export function roundNumber(round: string): number | null {
  const m = /^(?:Regular Season|League Stage|Group\b.*|.*Stage) - (\d+)$/.exec(round);
  return m ? Number(m[1]) : null;
}

const shortOf = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-zÀ-ÿ0-9]/.test(w))
    .map((w) => w[0].toUpperCase())
    .join("")
    .slice(0, 4) || name.slice(0, 3);

export interface DayOdds {
  fixture: number;
  home: string;
  away: string;
  odds: [number, number, number];
}

export interface DayMarkets {
  fixture: number;
  home: string;
  away: string;
  odds: [number, number, number] | null;
  quotes: MatchQuotes;
}

export interface AfResult {
  id: number;
  /** Cancelled, abandoned or postponed: bets are refunded. */
  void: boolean;
  hs: number | null;
  as: number | null;
  scorers: string[];
}

/** Median 1X2 odds across the bookmakers that price the match, so one outlier does not count. */
export function oneXTwo(bookmakers: Json[]): [number, number, number] | null {
  const cols: number[][] = [[], [], []];
  for (const b of bookmakers) {
    const bet = (b.bets ?? []).find((x: Json) => x.id === 1);
    if (!bet) continue;
    const v = (name: string) => Number((bet.values ?? []).find((x: Json) => x.value === name)?.odd);
    const row = [v("Home"), v("Draw"), v("Away")];
    if (row.every((x) => x > 1)) row.forEach((x, i) => cols[i].push(x));
  }
  if (!cols[0].length) return null;
  const med = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  return [med(cols[0]), med(cols[1]), med(cols[2])];
}

export function createApiFootball(cache: CacheFn) {
  const ttl = Number(process.env.API_FOOTBALL_REVALIDATE) || 1800;
  /** Clubs seen in any response, so listing a fixture's teams costs no extra request. */
  const seen = new Map<string, Team>();

  async function get(path: string): Promise<Json> {
    const key = process.env.API_FOOTBALL_KEY;
    if (!key) throw new Error("API_FOOTBALL_KEY is not set");
    const res = await fetch(API + path, { headers: { "x-apisports-key": key }, cache: "no-store" } as RequestInit);
    if (!res.ok) throw new Error(`api-football ${path}: HTTP ${res.status}`);
    const j = (await res.json()) as Json;
    const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
    if (errs && errs.length) {
      const msg = `api-football ${path}: ${errs.join("; ")}`;
      throw /plan/i.test(msg) && !/request/i.test(msg) ? new PlanError(msg) : new Error(msg);
    }
    return j;
  }

  // Concurrent callers within one instance share the same request.
  const inflight = new Map<string, Promise<unknown>>();
  function once<T>(key: string, ttlS: number, fn: () => Promise<T>): Promise<T> {
    const hit = inflight.get(key) as Promise<T> | undefined;
    if (hit) return hit;
    const p = cache(key, ttlS, fn);
    inflight.set(key, p);
    p.then(
      () => setTimeout(() => inflight.delete(key), 60_000),
      () => inflight.delete(key),
    );
    return p;
  }

  /** True on a plan that can read current seasons. /status does not count toward the quota. */
  async function paid(): Promise<boolean> {
    try {
      return await once("af-plan", 3600, async () => {
        const j = await get("/status");
        const plan = String(j.response?.subscription?.plan ?? "Free");
        return plan.toLowerCase() !== "free";
      });
    } catch {
      return false;
    }
  }

  type CompEntry = Competition & { season: number };

  /** Every competition with a current season, minus those football-data already serves. */
  async function competitions(): Promise<CompEntry[]> {
    if (!(await paid())) return [];
    return once("af-leagues-current", DAY, async () => {
      const j = await get("/leagues?current=true");
      const out: CompEntry[] = [];
      for (const r of (j.response ?? []) as Json[]) {
        const id = r.league?.id;
        const season = (r.seasons ?? []).find((s: Json) => s.current)?.year;
        if (!id || !season || AF_DUPLICATES.has(id)) continue;
        const country = r.country?.name ?? "World";
        out.push({
          id: `af${id}`,
          name: r.league.name,
          country,
          flag: flagOf(r.country?.code),
          short: shortOf(r.league.name),
          type: r.league.type === "Cup" ? "cup" : "league",
          emblemUrl: r.league.logo ?? null,
          season,
        });
      }
      // Popular competitions first, then by country and name.
      const rank = (c: CompEntry) => {
        const i = AF_POPULAR.indexOf(Number(c.id.slice(2)));
        return i < 0 ? 999 : i;
      };
      return out.sort((a, b) => rank(a) - rank(b) || a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
    });
  }

  async function competition(compId: string): Promise<CompEntry | null> {
    return (await competitions()).find((c) => c.id === compId) ?? null;
  }

  function remember(t: Json, country: string): AfTeam {
    const id = `at${t.id}`;
    const team: AfTeam = { id, name: t.name, crestUrl: t.logo ?? null, country };
    if (!seen.has(id)) seen.set(id, { id, name: t.name, country, compId: null, crestUrl: team.crestUrl });
    return team;
  }

  function mapFixtures(rows: Json[], compIdOf: (m: Json) => string, teams?: Map<string, AfTeam>): Fixture[] {
    const out: Fixture[] = [];
    for (const m of rows) {
      const h = m.teams?.home;
      const a = m.teams?.away;
      const status = m.fixture?.status?.short ?? "";
      if (!h?.id || !a?.id || DROPPED.has(status)) continue;
      const country = m.league?.country && m.league.country !== "World" ? m.league.country : "";
      for (const t of [h, a]) {
        const team = remember(t, country);
        if (teams && !teams.has(team.id)) teams.set(team.id, team);
      }
      const done = PLAYED.has(status);
      const roundTxt = String(m.league?.round ?? "");
      const num = roundNumber(roundTxt);
      out.push({
        id: `am${m.fixture.id}`,
        compId: compIdOf(m),
        round: num,
        stage: num === null ? roundTxt || null : null,
        date: new Date(m.fixture.date).toISOString(),
        homeId: `at${h.id}`,
        awayId: `at${a.id}`,
        hs: done ? m.goals?.home ?? null : null,
        as: done ? m.goals?.away ?? null : null,
      });
    }
    return out;
  }

  async function compData(compId: string): Promise<AfCompData> {
    const comp = await competition(compId);
    if (!comp) return { teams: [], fixtures: [], blocked: true };
    const league = compId.slice(2);
    const data = await once(`af-fixtures-${league}-${comp.season}`, ttl, async (): Promise<AfCompData> => {
      let j: Json;
      try {
        j = await get(`/fixtures?league=${league}&season=${comp.season}`);
      } catch (e) {
        // Cache a plan refusal so the site stops spending requests on it.
        if (e instanceof PlanError) return { teams: [], fixtures: [], blocked: true };
        throw e;
      }
      const teams = new Map<string, AfTeam>();
      const fixtures = mapFixtures(j.response ?? [], () => compId, teams);
      const country = comp.country === "World" ? "" : comp.country;
      return { teams: [...teams.values()].map((t) => ({ ...t, country: t.country || country })), fixtures };
    });
    // A cached result skips mapFixtures, so record its clubs here too.
    for (const t of data.teams) if (!seen.has(t.id)) seen.set(t.id, { id: t.id, name: t.name, country: t.country, compId: null, crestUrl: t.crestUrl });
    return data;
  }

  /** A club's recent and next matches across all its competitions (2 requests per cache window). */
  async function teamFixtures(teamId: string): Promise<Fixture[]> {
    if (!(await paid())) return [];
    const id = teamId.slice(2);
    const [past, next] = await Promise.all(
      ["last=40", "next=10"].map((q) =>
        once(`af-team-fx-${id}-${q}`, ttl, async () => (await get(`/fixtures?team=${id}&${q}`)).response ?? []),
      ),
    );
    return mapFixtures([...(past as Json[]), ...(next as Json[])], (m) => `af${m.league?.id}`);
  }

  async function team(teamId: string): Promise<Team | null> {
    const known = seen.get(teamId);
    if (known) return known;
    if (!(await paid())) return null;
    const id = teamId.slice(2);
    const t = await once(`af-team-${id}`, DAY, async () => {
      const r = ((await get(`/teams?id=${id}`)).response ?? [])[0]?.team;
      return r ? ({ id: teamId, name: r.name, country: r.country ?? "", compId: null, crestUrl: r.logo ?? null } as Team) : null;
    });
    if (t) seen.set(teamId, t);
    return t;
  }

  /** Club search across every country (3+ letters, as API-Football requires). */
  async function searchTeams(q: string): Promise<Team[]> {
    const query = q
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (query.length < 3 || !(await paid())) return [];
    const list = await once(`af-search-${query}`, DAY, async () =>
      ((await get(`/teams?search=${encodeURIComponent(query)}`)).response ?? [])
        .filter((r: Json) => r.team?.id)
        .map((r: Json): Team => ({ id: `at${r.team.id}`, name: r.team.name, country: r.team.country ?? "", compId: null, crestUrl: r.team.logo ?? null })),
    );
    for (const t of list) if (!seen.has(t.id)) seen.set(t.id, t);
    return list;
  }

  async function scorers(compId: string): Promise<PlayerStat[] | null> {
    const comp = await competition(compId);
    if (!comp || comp.type !== "league") return null;
    const league = compId.slice(2);
    try {
      return await once(`af-scorers-${league}-${comp.season}`, DAY, async () => {
        const j = await get(`/players/topscorers?league=${league}&season=${comp.season}`);
        return ((j.response ?? []) as Json[]).map((r): PlayerStat => {
          const st = r.statistics?.[0] ?? {};
          return {
            name: r.player?.name ?? "?",
            teamId: `at${st.team?.id}`,
            goals: st.goals?.total ?? 0,
            assists: st.goals?.assists ?? 0,
            age: r.player?.age ?? null,
          };
        });
      });
    } catch {
      return null;
    }
  }

  /** Season player statistics of a club (up to 3 pages of 20 players, cached a day). */
  async function squad(teamNum: number, now = new Date()): Promise<PlayerSeason[] | null> {
    if (!(await paid())) return null;
    const y = now.getUTCFullYear();
    // European seasons start in summer, calendar-year leagues in winter: try both.
    const seasons = now.getUTCMonth() >= 6 ? [y, y - 1] : [y - 1, y];
    for (const season of seasons) {
      const list = await once(`af-squad-${teamNum}-${season}`, DAY, async () => {
        const out: PlayerSeason[] = [];
        for (let page = 1; page <= 3; page++) {
          const j = await get(`/players?team=${teamNum}&season=${season}&page=${page}`);
          for (const r of (j.response ?? []) as Json[]) {
            // A player's statistics are split per competition; add them up for this club.
            const rows = ((r.statistics ?? []) as Json[]).filter((x) => x.team?.id === teamNum);
            const sum = (f: (x: Json) => number | null | undefined) => rows.reduce((acc, x) => acc + (Number(f(x)) || 0), 0);
            const apps = sum((x) => x.games?.appearences);
            if (!apps) continue;
            out.push({
              name: r.player?.name ?? "?",
              photo: r.player?.photo ?? null,
              position: rows[0]?.games?.position ?? null,
              apps,
              minutes: sum((x) => x.games?.minutes),
              goals: sum((x) => x.goals?.total),
              assists: sum((x) => x.goals?.assists),
              shotsOn: sum((x) => x.shots?.on),
              yellow: sum((x) => x.cards?.yellow),
              red: sum((x) => x.cards?.red) + sum((x) => x.cards?.yellowred),
            });
          }
          if ((j.paging?.total ?? 1) <= page) break;
        }
        return out;
      });
      if (list.length) return list;
    }
    return null;
  }

  /** Corners won and conceded per match over a club's last 5 finished matches. */
  async function corners(teamNum: number): Promise<{ for: number; against: number } | null> {
    if (!(await paid())) return null;
    const past = (await once(`af-team-fx-${teamNum}-last=40`, ttl, async () => (await get(`/fixtures?team=${teamNum}&last=40`)).response ?? [])) as Json[];
    const done = past
      .filter((m) => PLAYED.has(m.fixture?.status?.short ?? ""))
      .sort((a, b) => (a.fixture.date < b.fixture.date ? 1 : -1))
      .slice(0, 5);
    let won = 0;
    let conceded = 0;
    let n = 0;
    for (const m of done) {
      // A finished match's statistics never change: cache them for 30 days.
      const stats = (await once(`af-fx-stats-${m.fixture.id}`, 30 * DAY, async () => (await get(`/fixtures/statistics?fixture=${m.fixture.id}`)).response ?? [])) as Json[];
      const cornersOf = (row: Json | undefined) => Number(row?.statistics?.find((x: Json) => x.type === "Corner Kicks")?.value);
      const mine = stats.find((x) => x.team?.id === teamNum);
      const theirs = stats.find((x) => x.team?.id !== teamNum);
      const a = cornersOf(mine);
      const b = cornersOf(theirs);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        won += a;
        conceded += b;
        n++;
      }
    }
    return n >= 3 ? { for: won / n, against: conceded / n } : null;
  }

  /** Everything the player and team prop markets need for one club. */
  async function teamSeason(teamNum: number): Promise<TeamSeason | null> {
    const [players, c] = await Promise.all([squad(teamNum), corners(teamNum).catch(() => null)]);
    if (!players) return null;
    return { matches: Math.max(...players.map((p) => p.apps)), players, corners: c };
  }

  /**
   * Every bookmaker price of one league's matches on one day (Paris date): 1X2, total goals,
   * both teams score and anytime scorers, with the team names so other sources can match
   * them. 1 request for the names plus 1 per page of 10 matches, cached 2 hours.
   */
  async function marketsOn(league: number, season: number, day: string): Promise<DayMarkets[]> {
    if (!(await paid())) return [];
    return once(`af-markets-${league}-${season}-${day}`, 2 * 3600, async () => {
      const q = `league=${league}&season=${season}&date=${day}&timezone=Europe/Paris`;
      const [first, fx] = await Promise.all([get(`/odds?${q}`), get(`/fixtures?${q}`)]);
      const pages = [first];
      const total = Math.min(5, Number(first.paging?.total) || 1);
      for (let pg = 2; pg <= total; pg++) pages.push(await get(`/odds?${q}&page=${pg}`));
      const names = new Map<number, { home: string; away: string }>();
      for (const m of (fx.response ?? []) as Json[]) names.set(m.fixture?.id, { home: m.teams?.home?.name ?? "", away: m.teams?.away?.name ?? "" });
      const out: DayMarkets[] = [];
      for (const r of pages.flatMap((p) => (p.response ?? []) as Json[])) {
        const n = names.get(r.fixture?.id);
        if (!n) continue;
        const quotes = parseBookmakers(r.fixture.id, r.bookmakers ?? []);
        const odds = oneXTwo(r.bookmakers ?? []);
        out.push({ fixture: r.fixture.id, ...n, odds, quotes });
      }
      return out;
    });
  }

  /** Bookmaker 1X2 odds of one league's matches on one day (median across bookmakers). */
  async function oddsOn(league: number, season: number, day: string): Promise<DayOdds[]> {
    const list = await marketsOn(league, season, day);
    return list.filter((m): m is DayMarkets & { odds: [number, number, number] } => m.odds !== null).map((m) => ({ fixture: m.fixture, home: m.home, away: m.away, odds: m.odds }));
  }

  /**
   * Final scores and goalscorers of finished matches, 20 per request (the `ids` query
   * includes the events). Matches not over yet are left out.
   */
  async function results(ids: number[]): Promise<AfResult[]> {
    const out: AfResult[] = [];
    for (let i = 0; i < ids.length; i += 20) {
      const j = await get(`/fixtures?ids=${ids.slice(i, i + 20).join("-")}`);
      for (const m of (j.response ?? []) as Json[]) {
        const st = m.fixture?.status?.short;
        if (DROPPED.has(st) || st === "PST") {
          out.push({ id: m.fixture.id, void: true, hs: null, as: null, scorers: [] });
          continue;
        }
        if (!PLAYED.has(st)) continue;
        // Bets are settled on the 90 minutes: extra time and penalties do not count.
        const hs = m.score?.fulltime?.home ?? m.goals?.home;
        const as = m.score?.fulltime?.away ?? m.goals?.away;
        if (hs == null || as == null) continue;
        const scorers = ((m.events ?? []) as Json[])
          .filter((e) => e.type === "Goal" && e.detail !== "Own Goal" && e.detail !== "Missed Penalty" && (e.time?.elapsed ?? 0) <= 90 && e.comments !== "Penalty Shootout")
          .map((e) => String(e.player?.name ?? ""))
          .filter(Boolean);
        out.push({ id: m.fixture.id, void: false, hs, as, scorers });
      }
    }
    return out;
  }

  return { paid, competitions, competition, compData, teamFixtures, team, searchTeams, scorers, teamSeason, oddsOn, marketsOn, results };
}
