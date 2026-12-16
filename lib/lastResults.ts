// "Yesterday's results" for the landing page: for every match of the last day that had
// matches, what the model said before kick-off (its cautious double-chance pick and the most
// likely score) next to the real score, with RÉUSSI or RATÉ. Every match of that day is
// listed, right or wrong alike: nothing is chosen after the fact. Pure, tested.
import { safePick } from "./accuracy.ts";

export interface ResultIn {
  fixture: { id: string; date: string; homeId: string; awayId: string; hs: number | null; as: number | null };
  pr: [number, number, number];
  out: 0 | 1 | 2;
  topScore: string;
  topScore2?: string;
}

export interface ResultOut {
  id: string;
  date: string;
  homeId: string;
  awayId: string;
  /** Outcomes covered by the cautious pick: [0,1] = home or draw, [1,2] = draw or away, [0,2] = no draw. */
  cover: [number, number];
  /** Model probability of that pick, 0-1. */
  p: number;
  /** The two most likely scores before the match. */
  scores: string[];
  hs: number;
  as: number;
  hit: boolean;
}

const parisDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));

/**
 * Matches of the most recent Paris day before today that had finished matches, looking back
 * at most `maxDays` days. Returns null when none.
 */
export function lastResults(rows: ResultIn[], now: number, maxDays = 7): { day: string; results: ResultOut[]; hits: number } | null {
  const today = parisDay(now);
  const oldest = parisDay(now - maxDays * 864e5);
  const byDay = new Map<string, ResultIn[]>();
  for (const r of rows) {
    if (r.fixture.hs == null || r.fixture.as == null) continue;
    const d = parisDay(Date.parse(r.fixture.date));
    if (d >= today || d < oldest) continue;
    (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(r);
  }
  const day = [...byDay.keys()].sort().pop();
  if (!day) return null;
  const results = byDay
    .get(day)!
    .map((r): ResultOut => {
      const s = safePick(r.pr);
      return {
        id: r.fixture.id,
        date: r.fixture.date,
        homeId: r.fixture.homeId,
        awayId: r.fixture.awayId,
        cover: s.cover,
        p: s.p,
        scores: [r.topScore, r.topScore2 ?? ""].filter(Boolean),
        hs: r.fixture.hs!,
        as: r.fixture.as!,
        hit: s.cover.includes(r.out),
      };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  return { day, results, hits: results.filter((r) => r.hit).length };
}
