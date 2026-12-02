import type { Fixture } from "./types";

/** Real hit counts over yesterday (UTC), or the last 7 days when yesterday had fewer than 3 hits. */
export function hitsWindow(rows: { fixture: Pick<Fixture, "date">; hit: boolean }[], now: number) {
  const day = 864e5;
  const startToday = Math.floor(now / day) * day;
  const count = (from: number, to: number) => {
    const r = rows.filter((x) => {
      const t = Date.parse(x.fixture.date);
      return t >= from && t < to;
    });
    return { hits: r.filter((x) => x.hit).length, total: r.length };
  };
  const yesterday = count(startToday - day, startToday);
  if (yesterday.hits >= 3) return { period: "yesterday" as const, ...yesterday };
  return { period: "week" as const, ...count(startToday - 7 * day, startToday) };
}
