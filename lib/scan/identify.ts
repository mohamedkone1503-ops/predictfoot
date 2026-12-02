// Scanner IA, match identification service: finds each coupon selection's teams and
// fixture in the data sources PredictFoot already uses (football-data.org, API-Football).
// A match is "ok" only when both teams are found AND an upcoming meeting between them is
// in the calendar; otherwise the user is asked to correct or confirm it.

import { provider } from "../data";
import { isPlayed } from "../engine";
import type { Team } from "../types";
import type { ScannedSelection } from "./coupon";

export type MatchStatus = "ok" | "check" | "missing";

export interface Identified {
  status: MatchStatus;
  home: Team | null;
  away: Team | null;
  date: string | null; // kickoff of the meeting found
  compId: string | null;
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(fc|cf|afc|sc|ac|as|ss|sv|club|de|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Closeness of a team to a printed name, 0 to 3. */
function score(t: Team, name: string): number {
  const q = norm(name);
  const names = [t.name, t.shortName, t.altName].filter(Boolean).map((x) => norm(x as string));
  if (names.some((n) => n === q)) return 3;
  if (names.some((n) => n.startsWith(q) || q.startsWith(n))) return 2;
  const words = q.split(" ").filter((w) => w.length >= 3);
  if (words.length && names.some((n) => words.every((w) => n.includes(w)))) return 1.5;
  if (words.some((w) => names.some((n) => n.includes(w)))) return 1;
  return 0;
}

/** Best team for a printed name: the full name first, then its longest word. */
export async function findTeam(name: string | null): Promise<Team | null> {
  if (!name || name.trim().length < 2) return null;
  const p = provider();
  const tries = [name, ...name.split(/\s+/).filter((w) => w.length >= 4).sort((a, b) => b.length - a.length).slice(0, 1)];
  for (const q of tries) {
    const list = await p.searchTeams(q.slice(0, 60)).catch(() => [] as Team[]);
    const best = list.map((t) => ({ t, s: score(t, name) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)[0];
    if (best) return best.t;
  }
  return null;
}

/** The next meeting of two teams in the calendar, or null. */
export async function nextMeeting(a: Team, b: Team, now = Date.now()) {
  const fx = await provider().getTeamFixtures(a.id).catch(() => []);
  const soon = fx
    .filter((f) => !isPlayed(f) && ((f.homeId === a.id && f.awayId === b.id) || (f.homeId === b.id && f.awayId === a.id)))
    .filter((f) => Date.parse(f.date) > now - 3 * 3_600_000)
    .sort((x, y) => (x.date < y.date ? -1 : 1))[0];
  return soon ?? null;
}

export async function identify(sel: Pick<ScannedSelection, "home" | "away">): Promise<Identified> {
  const [home, away] = await Promise.all([findTeam(sel.home), findTeam(sel.away)]);
  if (!home || !away || home.id === away.id) return { status: "missing", home, away: away && home && away.id === home.id ? null : away, date: null, compId: null };
  const f = await nextMeeting(home, away);
  return { status: f ? "ok" : "check", home, away, date: f?.date ?? null, compId: f?.compId ?? null };
}

/** Identifies every selection; the same pair of names is looked up once. */
export async function identifyAll(sels: Pick<ScannedSelection, "home" | "away">[]): Promise<Identified[]> {
  const memo = new Map<string, Promise<Identified>>();
  return Promise.all(
    sels.map((s) => {
      const k = `${s.home}|${s.away}`;
      if (!memo.has(k)) memo.set(k, identify(s));
      return memo.get(k)!;
    }),
  );
}
