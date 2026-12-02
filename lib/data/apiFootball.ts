// Second real data source: API-Football v3 (api-sports.io). Adds the competitions
// football-data.org's free tier lacks: national cups, Europa / Conference League,
// Saudi Pro League and MLS. Enabled when API_FOOTBALL_KEY is set.
//
// The free plan allows 100 requests a day, so each competition costs one request
// per cache window (API_FOOTBALL_REVALIDATE seconds, 6 h by default): 9 competitions
// = 36 requests a day. Error payloads are never cached, because API-Football
// answers HTTP 200 with an `errors` object when a limit is hit.
import type { Competition, Fixture, PlayerStat } from "../types";

const API = "https://v3.football.api-sports.io";

/** Competition ids are `af<league id>` so they never collide with football-data codes. */
export const AF_COMPS: Competition[] = [
  { id: "af3", name: "Ligue Europa UEFA", nameEn: "UEFA Europa League", country: "Europe", flag: "🇪🇺", short: "UEL", type: "cup" },
  { id: "af848", name: "Ligue Europa Conférence", nameEn: "UEFA Conference League", country: "Europe", flag: "🇪🇺", short: "UECL", type: "cup" },
  { id: "af66", name: "Coupe de France", nameEn: "Coupe de France", country: "France", flag: "🇫🇷", short: "CdF", type: "cup", knockout: true },
  { id: "af45", name: "FA Cup", country: "England", flag: "🏴", short: "FAC", type: "cup", knockout: true },
  { id: "af143", name: "Copa del Rey", country: "Spain", flag: "🇪🇸", short: "CdR", type: "cup", knockout: true },
  { id: "af137", name: "Coupe d'Italie", nameEn: "Coppa Italia", country: "Italy", flag: "🇮🇹", short: "CI", type: "cup", knockout: true },
  { id: "af81", name: "Coupe d'Allemagne", nameEn: "DFB-Pokal", country: "Germany", flag: "🇩🇪", short: "DFB", type: "cup", knockout: true },
  { id: "af307", name: "Saudi Pro League", country: "Saudi Arabia", flag: "🇸🇦", short: "SPL", type: "league", zones: { ucl: 3, uel: 1, rel: 3 } },
  { id: "af253", name: "MLS", nameEn: "Major League Soccer", country: "USA", flag: "🇺🇸", short: "MLS", type: "league", zones: { ucl: 0, uel: 0, rel: 0 } },
];

/** API-Football names a season by the year it starts; MLS runs on the calendar year. */
export function seasonFor(compId: string, now = new Date()): number {
  const y = now.getUTCFullYear();
  if (compId === "af253") return y;
  return now.getUTCMonth() >= 6 ? y : y - 1;
}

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

export function createApiFootball(cache: CacheFn) {
  const ttl = Number(process.env.API_FOOTBALL_REVALIDATE) || 21600;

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
  const inflight = new Map<string, Promise<AfCompData>>();

  function compData(compId: string): Promise<AfCompData> {
    const hit = inflight.get(compId);
    if (hit) return hit;
    const comp = AF_COMPS.find((c) => c.id === compId);
    if (!comp) return Promise.resolve({ teams: [], fixtures: [] });
    const league = compId.slice(2);
    const season = seasonFor(compId);
    const p = cache(`af-fixtures-${league}-${season}`, ttl, async (): Promise<AfCompData> => {
      let j: Json;
      try {
        j = await get(`/fixtures?league=${league}&season=${season}`);
      } catch (e) {
        // Cache a plan refusal so the site stops spending its daily requests on it.
        if (e instanceof PlanError) return { teams: [], fixtures: [], blocked: true };
        throw e;
      }
      const teams = new Map<string, AfTeam>();
      const fixtures: Fixture[] = [];
      for (const m of (j.response ?? []) as Json[]) {
        const h = m.teams?.home;
        const a = m.teams?.away;
        const status = m.fixture?.status?.short ?? "";
        if (!h?.id || !a?.id || DROPPED.has(status)) continue;
        for (const t of [h, a]) {
          const id = `at${t.id}`;
          if (!teams.has(id)) teams.set(id, { id, name: t.name, crestUrl: t.logo ?? null, country: comp.country === "Europe" ? "" : comp.country });
        }
        const done = PLAYED.has(status);
        const roundTxt = String(m.league?.round ?? "");
        const num = /^Regular Season - (\d+)$/.exec(roundTxt) ?? /^League Stage - (\d+)$/.exec(roundTxt);
        fixtures.push({
          id: `am${m.fixture.id}`,
          compId,
          round: num ? Number(num[1]) : null,
          stage: num ? null : roundTxt || null,
          date: new Date(m.fixture.date).toISOString(),
          homeId: `at${h.id}`,
          awayId: `at${a.id}`,
          hs: done ? m.goals?.home ?? null : null,
          as: done ? m.goals?.away ?? null : null,
        });
      }
      return { teams: [...teams.values()], fixtures };
    });
    inflight.set(compId, p);
    p.then(
      () => setTimeout(() => inflight.delete(compId), 60_000),
      () => inflight.delete(compId),
    );
    return p;
  }

  async function scorers(compId: string): Promise<PlayerStat[] | null> {
    const comp = AF_COMPS.find((c) => c.id === compId);
    if (!comp || comp.type !== "league") return null;
    const league = compId.slice(2);
    const season = seasonFor(compId);
    try {
      return await cache(`af-scorers-${league}-${season}`, 86400, async () => {
        const j = await get(`/players/topscorers?league=${league}&season=${season}`);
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

  return { compData, scorers };
}
