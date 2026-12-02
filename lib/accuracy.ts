// Weekly accuracy for the landing page, computed from the walk-forward backtest (each match
// predicted with only the matches played before it). Recomputed on every request, so it
// moves every week by itself. Nothing here is a fixed or invented number.
import type { Fixture } from "./types";

type Row = { fixture: Pick<Fixture, "date">; pr: [number, number, number]; out: 0 | 1 | 2 };

/** Our "safe pick" for a match: the most likely double chance (1X, 12 or X2). */
export function safePick(pr: [number, number, number]) {
  const opts: { cover: [number, number]; p: number }[] = [
    { cover: [0, 1], p: pr[0] + pr[1] },
    { cover: [0, 2], p: pr[0] + pr[2] },
    { cover: [1, 2], p: pr[1] + pr[2] },
  ];
  return opts.reduce((a, b) => (b.p > a.p ? b : a));
}

/**
 * Last 7 full days: how many matches the model analysed, and how often its confident safe
 * picks (probability >= minP) were right. `replayed` is every match replayed in the backtest.
 */
export function weeklyAccuracy(rows: Row[], now: number, minP = 0.8) {
  const day = 864e5;
  const to = Math.floor(now / day) * day;
  const from = to - 7 * day;
  const week = rows.filter((r) => {
    const t = Date.parse(r.fixture.date);
    return t >= from && t < to;
  });
  let total = 0;
  let hits = 0;
  for (const r of week) {
    const s = safePick(r.pr);
    if (s.p < minP) continue;
    total++;
    if (s.cover.includes(r.out)) hits++;
  }
  return {
    matches: week.length,
    safe: { hits, total, pct: total ? Math.round((hits / total) * 1000) / 10 : null },
    replayed: rows.length,
    minP,
  };
}
