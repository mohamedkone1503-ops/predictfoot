// "Most viewed": the matches still to come (or in progress) that the most members have
// analysed. Counted from the history table (one row per member and match), so one person
// opening a match ten times counts once. Real counts only; pure, tested.
import { LIVE_MS } from "./phase.ts";

export interface ViewRow {
  fixture_id: string;
  comp_id: string;
  kickoff: string;
  home_id: string;
  away_id: string;
  home_name: string;
  away_name: string;
  home_crest: string | null;
  away_crest: string | null;
}

export interface Popular extends ViewRow {
  /** Distinct members who analysed this match. */
  views: number;
  live: boolean;
}

/** Matches not over yet, most viewed first; only those seen by at least `min` members. */
export function topViewed(rows: ViewRow[], now: number, limit = 5, min = 2): Popular[] {
  const by = new Map<string, Popular>();
  for (const r of rows) {
    const t = Date.parse(r.kickoff);
    if (!(t + LIVE_MS > now)) continue;
    const cur = by.get(r.fixture_id);
    if (cur) cur.views++;
    else by.set(r.fixture_id, { ...r, views: 1, live: t <= now });
  }
  return [...by.values()]
    .filter((x) => x.views >= min)
    .sort((a, b) => b.views - a.views || (a.kickoff < b.kickoff ? -1 : 1))
    .slice(0, limit);
}
