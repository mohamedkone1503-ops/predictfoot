// Combines football-data.org (main European leagues, Champions League) with
// API-Football (every other competition it covers, on a paid plan).
//
// A club found in both sources (PSG in Ligue 1 and in the Coupe de France) gets one
// identity: API-Football clubs whose name matches a football-data club of the same
// country reuse the football-data id, so a cup prediction sees the league form too.
// Other clubs keep their `at<id>` id.
import type { Competition, DataProvider, Fixture, Team } from "../types";
import { AF_POPULAR, createApiFootball, type CacheFn, type DayMarkets } from "./apiFootball.ts";
import { allTeams as fdAllTeams, footballDataProvider as fd } from "./footballData.ts";

const STOP = new Set(
  "fc cf ac afc sc sv ssc as ogc rc cd ud sd sad club de la le du des del calcio fk bk if tsg vfb vfl hsc rcd ca cp sl futbol football balompie".split(" "),
);

/** Normalised club name used to match the two sources ("Paris Saint-Germain FC" -> "paris saint germain"). */
export function clubKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w))
    .join(" ");
}

/** API-Football league ids of the competitions football-data serves. */
const FD_TO_AF: Record<string, number> = { CL: 2, FL1: 61, PL: 39, PD: 140, SA: 135, BL1: 78, PPL: 94, DED: 88 };
/** European season of a date: 2026/27 starts in July 2026 and is "2026". */
const euroSeason = (day: string) => (Number(day.slice(5, 7)) >= 7 ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1);

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function createCombinedProvider(cache: CacheFn): DataProvider {
  const af = createApiFootball(cache);
  const isAf = (compId: string) => compId.startsWith("af");

  // name key -> football-data clubs carrying it
  async function fdIndex() {
    const idx = new Map<string, Team[]>();
    for (const t of await fdAllTeams()) {
      for (const k of new Set([clubKey(t.name), clubKey(t.altName ?? "")])) {
        if (!k) continue;
        const list = idx.get(k) ?? [];
        list.push(t);
        idx.set(k, list);
      }
    }
    return idx;
  }

  /** The football-data club an API-Football club is, if exactly one matches. */
  function twin(idx: Map<string, Team[]>, name: string, country: string): Team | null {
    const hits = (idx.get(clubKey(name)) ?? []).filter((x) => !country || !x.country || x.country === country);
    return hits.length === 1 ? hits[0] : null;
  }

  async function unify(teams: { id: string; name: string; country: string }[]) {
    const idx = await fdIndex().catch(() => new Map<string, Team[]>());
    const map = new Map<string, Team | null>();
    for (const t of teams) map.set(t.id, twin(idx, t.name, t.country));
    return map;
  }

  const remap = (fx: Fixture[], map: Map<string, Team | null>) =>
    fx.map((f) => ({ ...f, homeId: map.get(f.homeId)?.id ?? f.homeId, awayId: map.get(f.awayId)?.id ?? f.awayId }));

  /** One API-Football competition with club ids unified against football-data. */
  async function afComp(compId: string): Promise<{ teams: Team[]; fixtures: Fixture[] }> {
    const [raw, comp] = await Promise.all([af.compData(compId), af.competition(compId)]);
    const map = await unify(raw.teams);
    const teams: Team[] = raw.teams.map((t) => {
      const match = map.get(t.id);
      return match ? { ...match } : { id: t.id, name: t.name, country: t.country, compId: comp?.type === "league" ? compId : null, crestUrl: t.crestUrl };
    });
    return { teams, fixtures: remap(raw.fixtures, map) };
  }

  /** The popular API-Football competitions that load; one failure must not break the rest. */
  async function popular() {
    const listed = new Set((await af.competitions()).map((c) => c.id));
    const ids = AF_POPULAR.map((n) => `af${n}`).filter((id) => listed.has(id));
    const out = await Promise.all(ids.map((id) => afComp(id).catch(() => null)));
    return out.filter((x): x is { teams: Team[]; fixtures: Fixture[] } => x !== null);
  }

  /** The API-Football id of a club, finding a football-data club by name. */
  async function afNumber(teamId: string): Promise<number | null> {
    if (teamId.startsWith("at")) return Number(teamId.slice(2)) || null;
    const t = await fd.getTeam(teamId);
    if (!t) return null;
    const keys = new Set([clubKey(t.name), clubKey(t.altName ?? "")].filter(Boolean));
    for (const q of [t.name, t.altName].filter((x): x is string => Boolean(x))) {
      const found = await af.searchTeams(q).catch(() => [] as Team[]);
      const hit = found.find((x) => keys.has(clubKey(x.name)) && (!t.country || !x.country || x.country === t.country));
      if (hit) return Number(hit.id.slice(2));
    }
    return null;
  }

  /** Bookmaker prices of a competition's matches on a Paris day, keyed by our fixture id. */
  async function dayMarkets(compId: string, day: string): Promise<Record<string, DayMarkets>> {
    const out: Record<string, DayMarkets> = {};
    if (isAf(compId)) {
      const comp = await af.competition(compId);
      if (!comp) return out;
      for (const o of await af.marketsOn(Number(compId.slice(2)), comp.season, day)) out[`am${o.fixture}`] = o;
      return out;
    }
    const league = FD_TO_AF[compId];
    if (!league) return out;
    const list = await af.marketsOn(league, euroSeason(day), day);
    if (!list.length) return out;
    // football-data match: same day and both club names agree.
    const [teams, fixtures] = await Promise.all([fd.getTeams(compId), fd.getFixtures(compId)]);
    const keys = new Map(teams.map((t) => [t.id, new Set([clubKey(t.name), clubKey(t.altName ?? ""), clubKey(t.shortName ?? "")].filter(Boolean))]));
    const paris = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
    for (const f of fixtures) {
      if (paris(f.date) !== day) continue;
      const hit = list.find((o) => keys.get(f.homeId)?.has(clubKey(o.home)) && keys.get(f.awayId)?.has(clubKey(o.away)));
      if (hit) out[f.id] = hit;
    }
    return out;
  }

  return {
    id: "football-data+api-football",
    async listCompetitions() {
      const [main, extra] = await Promise.all([fd.listCompetitions(), af.competitions().catch(() => [])]);
      return [...main, ...extra.map(({ season: _s, ...c }) => c as Competition)];
    },
    /** Site-wide features (weekly picks, track record) only scan the popular competitions. */
    async listFeaturedCompetitions() {
      const [main, extra] = await Promise.all([fd.listCompetitions(), af.competitions().catch(() => [])]);
      const pop = new Set(AF_POPULAR.map((n) => `af${n}`));
      return [...main, ...extra.filter((c) => pop.has(c.id)).map(({ season: _s, ...c }) => c as Competition)];
    },
    async getCompetition(id) {
      if (!isAf(id)) return fd.getCompetition(id);
      const c = await af.competition(id);
      if (!c) return null;
      const { season: _s, ...comp } = c;
      return comp;
    },
    async getTeams(compId) {
      return isAf(compId) ? (await afComp(compId)).teams : fd.getTeams(compId);
    },
    async getFixtures(compId) {
      return isAf(compId) ? (await afComp(compId)).fixtures : fd.getFixtures(compId);
    },
    async getTeam(id) {
      return id.startsWith("at") ? af.team(id) : fd.getTeam(id);
    },
    async searchTeams(q) {
      const qq = norm(q.trim());
      if (!qq) return [];
      const [main, extra] = await Promise.all([fd.searchTeams(q), af.searchTeams(q).catch(() => [])]);
      // Drop API-Football clubs football-data already returned.
      const map = await unify(extra);
      const more = extra
        .filter((t) => !map.get(t.id))
        .sort((a, b) => (norm(a.name).startsWith(qq) ? 0 : 1) - (norm(b.name).startsWith(qq) ? 0 : 1));
      return [...main, ...more].slice(0, 12);
    },
    async getTeamFixtures(teamId) {
      if (teamId.startsWith("at")) {
        const fx = await af.teamFixtures(teamId);
        const ids = [...new Set(fx.flatMap((f) => [f.homeId, f.awayId]))];
        const teams = (await Promise.all(ids.map((id) => af.team(id).catch(() => null)))).filter((t): t is Team => t !== null);
        const map = await unify(teams.filter((t) => t.id !== teamId));
        return remap(fx, map).sort((a, b) => (a.date < b.date ? -1 : 1));
      }
      // A football-data club: its football-data matches plus its cup and continental
      // matches in the popular API-Football competitions.
      const [main, extra] = await Promise.all([fd.getTeamFixtures(teamId), popular().catch(() => [])]);
      const mine = extra.flatMap((c) => c.fixtures).filter((f) => f.homeId === teamId || f.awayId === teamId);
      return [...main, ...mine].sort((a, b) => (a.date < b.date ? -1 : 1));
    },
    async getTeamSeason(teamId) {
      const num = await afNumber(teamId);
      return num ? af.teamSeason(num) : null;
    },
    async getDayOdds(compId, day) {
      const all = await dayMarkets(compId, day);
      const out: Record<string, [number, number, number]> = {};
      for (const [id, m] of Object.entries(all)) if (m.odds) out[id] = m.odds;
      return out;
    },
    async getDayMarkets(compId, day) {
      const all = await dayMarkets(compId, day);
      return Object.fromEntries(Object.entries(all).map(([id, m]) => [id, m.quotes]));
    },
    getResults: (ids) => af.results(ids),
    async getScorers(compId) {
      if (!isAf(compId)) return fd.getScorers(compId);
      const list = await af.scorers(compId);
      if (!list) return null;
      const raw = await af.compData(compId);
      const map = await unify(raw.teams);
      return list.map((p) => ({ ...p, teamId: map.get(p.teamId)?.id ?? p.teamId }));
    },
  };
}
