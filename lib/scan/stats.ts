// Scanner IA, statistical engine: real records of a bet on past matches.
// Everything here is counted from played fixtures of our data sources. Nothing is estimated
// by the AI. Pure functions, so they can be tested without any API.

import { legWins, type LegKey } from "../combos.ts";
import type { Fixture } from "../types.ts";

/** How often a bet would have won: `hits` out of `n` matches. `n` is 0 when there is no data. */
export interface Record {
  hits: number;
  n: number;
}

export const rate = (r: Record) => (r.n ? r.hits / r.n : null);

const played = (f: Fixture) => f.hs != null && f.as != null;

/** Played matches of a team, newest first. */
export function pastMatches(teamId: string, fixtures: Fixture[], venue: "any" | "home" | "away" = "any"): Fixture[] {
  return fixtures
    .filter((f) => played(f) && (venue === "home" ? f.homeId === teamId : venue === "away" ? f.awayId === teamId : f.homeId === teamId || f.awayId === teamId))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * Record of a bet (written for the match being analysed) on a team's past matches.
 * side "h": the team plays at home in the analysed match, so its goals count as home goals.
 * side "a": its goals count as away goals. Example: for "1" (home win), the away team's
 * past matches are hits when that team lost.
 */
export function marketRecord(key: LegKey, teamId: string, fixtures: Fixture[], side: "h" | "a", opts: { venue?: "any" | "home" | "away"; last?: number } = {}): Record {
  const list = pastMatches(teamId, fixtures, opts.venue ?? "any").slice(0, opts.last ?? 10);
  let hits = 0;
  for (const f of list) {
    const mine = f.homeId === teamId ? (f.hs as number) : (f.as as number);
    const theirs = f.homeId === teamId ? (f.as as number) : (f.hs as number);
    if (side === "h" ? legWins(key, mine, theirs) : legWins(key, theirs, mine)) hits++;
  }
  return { hits, n: list.length };
}

/** Record of a bet in the past meetings of the two teams (oriented on the analysed match's home team). */
export function h2hRecord(key: LegKey, homeId: string, meetings: Fixture[]): Record {
  const list = meetings.filter(played);
  let hits = 0;
  for (const f of list) {
    const [h, a] = f.homeId === homeId ? [f.hs as number, f.as as number] : [f.as as number, f.hs as number];
    if (legWins(key, h, a)) hits++;
  }
  return { hits, n: list.length };
}

/** Win/draw/loss and goals of a team on its last matches at one venue. */
export function venueRecord(teamId: string, fixtures: Fixture[], venue: "home" | "away", last = 8) {
  const list = pastMatches(teamId, fixtures, venue).slice(0, last);
  let w = 0, d = 0, l = 0, gf = 0, ga = 0;
  for (const f of list) {
    const mine = f.homeId === teamId ? (f.hs as number) : (f.as as number);
    const theirs = f.homeId === teamId ? (f.as as number) : (f.hs as number);
    gf += mine;
    ga += theirs;
    if (mine > theirs) w++;
    else if (mine === theirs) d++;
    else l++;
  }
  const n = list.length;
  return { n, w, d, l, gf: n ? gf / n : 0, ga: n ? ga / n : 0 };
}

/** Both teams' last-10 records added together (the "recent record" of a bet for this match). */
export function combinedRecord(key: LegKey, homeId: string, awayId: string, homeFx: Fixture[], awayFx: Fixture[]): Record {
  const h = marketRecord(key, homeId, homeFx, "h");
  const a = marketRecord(key, awayId, awayFx, "a");
  return { hits: h.hits + a.hits, n: h.n + a.n };
}

/** Days since a team's latest played match, or null without data. */
export function daysSinceLast(teamId: string, fixtures: Fixture[], now = Date.now()): number | null {
  const f = pastMatches(teamId, fixtures)[0];
  return f ? Math.floor((now - Date.parse(f.date)) / 86_400_000) : null;
}
