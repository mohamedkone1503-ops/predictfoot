// Real data provider: football-data.org v4 (free tier covers the competitions below).
// Enabled when FOOTBALL_DATA_API_KEY is set. Responses are cached by Next's fetch cache
// so the 10 requests/minute free limit is respected.
import type { Competition, DataProvider, Fixture, PlayerStat, Team } from "../types";

const API = "https://api.football-data.org/v4";

const COMPS: Competition[] = [
  { id: "CL", name: "Ligue des champions UEFA", nameEn: "UEFA Champions League", country: "Europe", flag: "🇪🇺", short: "UCL", type: "cup", emblemUrl: "https://crests.football-data.org/CL.png" },
  { id: "FL1", name: "Ligue 1", country: "France", flag: "🇫🇷", short: "L1", type: "league", zones: { ucl: 4, uel: 2, rel: 3 }, emblemUrl: "https://crests.football-data.org/FL1.png" },
  { id: "PL", name: "Premier League", country: "England", flag: "🏴", short: "PL", type: "league", zones: { ucl: 4, uel: 3, rel: 3 }, emblemUrl: "https://crests.football-data.org/PL.png" },
  { id: "PD", name: "La Liga", country: "Spain", flag: "🇪🇸", short: "LL", type: "league", zones: { ucl: 4, uel: 2, rel: 3 }, emblemUrl: "https://crests.football-data.org/PD.png" },
  { id: "SA", name: "Serie A", country: "Italy", flag: "🇮🇹", short: "SA", type: "league", zones: { ucl: 4, uel: 2, rel: 3 }, emblemUrl: "https://crests.football-data.org/SA.png" },
  { id: "BL1", name: "Bundesliga", country: "Germany", flag: "🇩🇪", short: "BL", type: "league", zones: { ucl: 4, uel: 2, rel: 2 }, emblemUrl: "https://crests.football-data.org/BL1.png" },
  { id: "PPL", name: "Primeira Liga", country: "Portugal", flag: "🇵🇹", short: "PT", type: "league", zones: { ucl: 2, uel: 2, rel: 2 }, emblemUrl: "https://crests.football-data.org/PPL.png" },
  { id: "DED", name: "Eredivisie", country: "Netherlands", flag: "🇳🇱", short: "ED", type: "league", zones: { ucl: 2, uel: 2, rel: 2 }, emblemUrl: "https://crests.football-data.org/ED.png" },
];

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function get(path: string, revalidate: number): Promise<Json> {
  const key = process.env.FOOTBALL_DATA_API_KEY;
  if (!key) throw new Error("FOOTBALL_DATA_API_KEY is not set");
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(API + path, {
      headers: { "X-Auth-Token": key },
      next: { revalidate },
    } as RequestInit);
    if (res.status === 429) {
      const wait = Number(res.headers.get("X-RequestCounter-Reset") ?? "10");
      await new Promise((r) => setTimeout(r, Math.min(wait, 20) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`football-data ${path}: HTTP ${res.status}`);
    return res.json();
  }
  throw new Error(`football-data ${path}: rate limited`);
}

const tid = (id: number | string) => `fd${id}`;

type TeamRef = { id: number; name?: string; shortName?: string; tla?: string; crest?: string };

// One request per competition: teams and fixtures both come from /matches, so a cold
// cache costs 8 requests in total and stays under the free 10 requests/minute limit.
// In-process memo so concurrent callers (teams + fixtures) share one in-flight request.
const memo = new Map<string, { at: number; p: Promise<Json[]> }>();
// Last good answer per competition, kept by this server for up to a day: when the API
// refuses (request limit) or is down, the matches we already had are better than nothing.
const lastGood = new Map<string, { at: number; list: Json[] }>();
function compMatches(code: string): Promise<Json[]> {
  const hit = memo.get(code);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = get(`/competitions/${code}/matches`, 600).then(
    (j) => {
      const list = (j.matches ?? []).filter((m: Json) => m.homeTeam?.id && m.awayTeam?.id);
      lastGood.set(code, { at: Date.now(), list });
      return list;
    },
    (err) => {
      const old = lastGood.get(code);
      if (old && Date.now() - old.at < 864e5) return old.list;
      throw err;
    },
  );
  p.catch(() => memo.delete(code));
  memo.set(code, { at: Date.now(), p });
  return p;
}

/** French names of clubs whose usual French name differs from the official one. */
const FRENCH_NAMES: Record<string, string> = {
  "FC Barcelona": "FC Barcelone",
  "FC Bayern München": "Bayern Munich",
  "FC Internazionale Milano": "Inter Milan",
  "SSC Napoli": "SSC Naples",
  "Sevilla FC": "Séville FC",
  "Valencia CF": "Valence CF",
  "Club Atlético de Madrid": "Atlético de Madrid",
  "Sport Lisboa e Benfica": "Benfica Lisbonne",
  "Futebol Clube do Porto": "FC Porto",
  "AS Roma": "AS Rome",
  "SS Lazio": "Lazio Rome",
  "1. FC Köln": "FC Cologne",
  "PSV": "PSV Eindhoven",
};

/** Full club name as the French public knows it, never a nickname or abbreviation: "FC Barcelona" → "FC Barcelone". */
export function fullName(name: string): string {
  return FRENCH_NAMES[name] ?? name;
}

async function compTeams(code: string): Promise<Team[]> {
  const c = COMPS.find((x) => x.id === code);
  const out = new Map<string, Team>();
  for (const m of await compMatches(code)) {
    for (const t of [m.homeTeam, m.awayTeam] as TeamRef[]) {
      const id = tid(t.id);
      if (out.has(id) || !t.name) continue;
      out.set(id, {
        id,
        name: fullName(t.name),
        shortName: t.tla ?? undefined,
        country: c?.type === "league" ? c.country : "",
        compId: c?.type === "league" ? code : null,
        crestUrl: t.crest ?? null,
        altName: t.name,
      });
    }
  }
  return [...out.values()];
}

async function compFixtures(code: string): Promise<Fixture[]> {
  return (await compMatches(code)).map((m: Json) => {
    const done = m.status === "FINISHED" || m.status === "AWARDED";
    return {
      id: `fm${m.id}`,
      compId: code,
      round: m.matchday ?? null,
      stage: m.stage ?? null,
      date: m.utcDate,
      homeId: tid(m.homeTeam.id),
      awayId: tid(m.awayTeam.id),
      hs: done ? m.score?.fullTime?.home ?? null : null,
      as: done ? m.score?.fullTime?.away ?? null : null,
    } satisfies Fixture;
  });
}

export async function allTeams(): Promise<Team[]> {
  const out = new Map<string, Team>();
  // Leagues first so a club keeps its domestic league as compId.
  for (const c of [...COMPS].sort((a, b) => (a.type === "league" ? -1 : 1) - (b.type === "league" ? -1 : 1))) {
    try {
      for (const t of await compTeams(c.id)) if (!out.has(t.id)) out.set(t.id, t);
    } catch {
      /* one competition failing should not break search */
    }
  }
  return [...out.values()];
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const footballDataProvider: DataProvider = {
  id: "football-data",
  async listCompetitions() {
    return COMPS;
  },
  async getCompetition(id) {
    return COMPS.find((c) => c.id === id) ?? null;
  },
  getTeams: compTeams,
  getFixtures: compFixtures,
  async getTeam(id) {
    return (await allTeams()).find((t) => t.id === id) ?? null;
  },
  async searchTeams(q) {
    const qq = norm(q.trim());
    if (!qq) return [];
    return (await allTeams())
      .filter((t) => norm(t.name).includes(qq) || norm(t.altName ?? "").includes(qq) || norm(t.shortName ?? "") === qq)
      .sort((a, b) => (norm(a.name).startsWith(qq) ? 0 : 1) - (norm(b.name).startsWith(qq) ? 0 : 1))
      .slice(0, 10);
  },
  async getTeamFixtures(teamId) {
    const out: Fixture[] = [];
    for (const c of COMPS) {
      try {
        out.push(...(await compFixtures(c.id)).filter((f) => f.homeId === teamId || f.awayId === teamId));
      } catch {
        /* skip */
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  },
  async getScorers(compId) {
    try {
      const j = await get(`/competitions/${compId}/scorers?limit=30`, 3600);
      const year = new Date().getFullYear();
      return (j.scorers ?? []).map(
        (s: Json): PlayerStat => ({
          name: s.player?.name ?? "?",
          teamId: tid(s.team?.id),
          goals: s.goals ?? 0,
          assists: s.assists ?? 0,
          age: s.player?.dateOfBirth ? year - Number(String(s.player.dateOfBirth).slice(0, 4)) : null,
        }),
      );
    } catch {
      return null;
    }
  },
};
