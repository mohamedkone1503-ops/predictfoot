// Combines football-data.org (main leagues, Champions League) with API-Football
// (national cups, Europa / Conference League, Saudi Pro League, MLS).
//
// A club that plays in both sources (PSG in Ligue 1 and in the Coupe de France)
// gets one identity: API-Football teams whose name matches a football-data team
// of the same country reuse the football-data id, so a cup prediction sees the
// club's league form too. Unmatched clubs keep their `at<id>` id.
import type { Competition, DataProvider, Fixture, Team } from "../types";
import { AF_COMPS, createApiFootball, type AfCompData, type CacheFn } from "./apiFootball.ts";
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

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function createCombinedProvider(cache: CacheFn): DataProvider {
  const af = createApiFootball(cache);
  const isAf = (compId: string) => compId.startsWith("af");

  // name key -> football-data teams carrying it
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

  /** One API-Football competition with team ids unified against football-data. */
  async function afComp(compId: string): Promise<{ teams: Team[]; fixtures: Fixture[] }> {
    const [raw, idx]: [AfCompData, Map<string, Team[]>] = await Promise.all([af.compData(compId), fdIndex().catch(() => new Map())]);
    const comp = AF_COMPS.find((c) => c.id === compId);
    const map = new Map<string, string>();
    const teams: Team[] = raw.teams.map((t) => {
      const hits = (idx.get(clubKey(t.name)) ?? []).filter((x) => !t.country || !x.country || x.country === t.country);
      const match = hits.length === 1 ? hits[0] : null;
      map.set(t.id, match ? match.id : t.id);
      return match
        ? { ...match }
        : { id: t.id, name: t.name, country: t.country, compId: comp?.type === "league" ? compId : null, crestUrl: t.crestUrl };
    });
    const id = (x: string) => map.get(x) ?? x;
    return { teams, fixtures: raw.fixtures.map((f) => ({ ...f, homeId: id(f.homeId), awayId: id(f.awayId) })) };
  }

  /** Every API-Football competition that loads; one failing source must not break the rest. */
  async function allAf() {
    const out = await Promise.all(AF_COMPS.map((c) => afComp(c.id).catch(() => null)));
    return out.filter((x): x is { teams: Team[]; fixtures: Fixture[] } => x !== null);
  }

  async function afOnlyTeams(): Promise<Team[]> {
    const out = new Map<string, Team>();
    for (const c of await allAf()) for (const t of c.teams) if (t.id.startsWith("at") && !out.has(t.id)) out.set(t.id, t);
    return [...out.values()];
  }

  return {
    id: "football-data+api-football",
    async listCompetitions() {
      const main = await fd.listCompetitions();
      // Only list API-Football competitions the current plan can actually read.
      const ok = await Promise.all(AF_COMPS.map((c) => af.compData(c.id).then((d) => !d.blocked, () => true)));
      return [...main, ...AF_COMPS.filter((_, i) => ok[i])] as Competition[];
    },
    async getCompetition(id) {
      return isAf(id) ? AF_COMPS.find((c) => c.id === id) ?? null : fd.getCompetition(id);
    },
    async getTeams(compId) {
      return isAf(compId) ? (await afComp(compId)).teams : fd.getTeams(compId);
    },
    async getFixtures(compId) {
      return isAf(compId) ? (await afComp(compId)).fixtures : fd.getFixtures(compId);
    },
    async getTeam(id) {
      if (!id.startsWith("at")) return fd.getTeam(id);
      return (await afOnlyTeams()).find((t) => t.id === id) ?? null;
    },
    async searchTeams(q) {
      const qq = norm(q.trim());
      if (!qq) return [];
      const [main, extra] = await Promise.all([fd.searchTeams(q), afOnlyTeams().catch(() => [])]);
      const more = extra
        .filter((t) => norm(t.name).includes(qq))
        .sort((a, b) => (norm(a.name).startsWith(qq) ? 0 : 1) - (norm(b.name).startsWith(qq) ? 0 : 1));
      return [...main, ...more].slice(0, 10);
    },
    async getTeamFixtures(teamId) {
      const [main, extra] = await Promise.all([
        teamId.startsWith("at") ? Promise.resolve([] as Fixture[]) : fd.getTeamFixtures(teamId),
        allAf(),
      ]);
      const mine = extra.flatMap((c) => c.fixtures).filter((f) => f.homeId === teamId || f.awayId === teamId);
      return [...main, ...mine].sort((a, b) => (a.date < b.date ? -1 : 1));
    },
    async getScorers(compId) {
      if (!isAf(compId)) return fd.getScorers(compId);
      const list = await af.scorers(compId);
      if (!list) return null;
      // Scorer team ids follow the unified team ids of the competition.
      const raw = await af.compData(compId);
      const { teams } = await afComp(compId);
      const byRaw = new Map(raw.teams.map((t, i) => [t.id, teams[i]?.id ?? t.id]));
      return list.map((p) => ({ ...p, teamId: byRaw.get(p.teamId) ?? p.teamId }));
    },
  };
}
