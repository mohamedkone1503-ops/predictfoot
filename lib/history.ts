// History of analyses: what the model said before each match, the real score once it is
// known, and the hit rate over ALL finished matches (never a chosen subset). Pure, tested.

export interface HistRow {
  id: string;
  created_at: string;
  fixture_id: string;
  comp_id: string;
  kickoff: string;
  home_id: string;
  away_id: string;
  home_name: string;
  away_name: string;
  home_crest: string | null;
  away_crest: string | null;
  p_home: number;
  p_draw: number;
  p_away: number;
  over25: number;
  top_score: string;
  full: boolean;
  result_hs: number | null;
  result_as: number | null;
}

/** The model's pick: the most likely outcome (0 home, 1 draw, 2 away). */
export const pickOf = (r: Pick<HistRow, "p_home" | "p_draw" | "p_away">): 0 | 1 | 2 => {
  const p = [r.p_home, r.p_draw, r.p_away];
  return p.indexOf(Math.max(...p)) as 0 | 1 | 2;
};

export interface Verdict {
  outcome: 0 | 1 | 2;
  winner: boolean; // the 1X2 pick was right
  goals: boolean; // over/under 2.5 was right
  score: boolean; // the most likely score was the real one
}

/** How the prediction did, once the real score is known. */
export function verdictOf(r: HistRow): Verdict | null {
  if (r.result_hs == null || r.result_as == null) return null;
  const outcome: 0 | 1 | 2 = r.result_hs > r.result_as ? 0 : r.result_hs === r.result_as ? 1 : 2;
  return {
    outcome,
    winner: pickOf(r) === outcome,
    goals: r.over25 >= 0.5 === r.result_hs + r.result_as > 2.5,
    score: r.top_score === `${r.result_hs}-${r.result_as}`,
  };
}

export interface HistStats {
  analysed: number;
  finished: number;
  winner: number; // right 1X2 picks among finished matches
  goals: number;
  score: number;
  pending: number;
}

/** Counts over every finished analysed match, right or wrong alike. */
export function histStats(rows: HistRow[]): HistStats {
  const v = rows.map(verdictOf).filter((x): x is Verdict => x !== null);
  return {
    analysed: rows.length,
    finished: v.length,
    winner: v.filter((x) => x.winner).length,
    goals: v.filter((x) => x.goals).length,
    score: v.filter((x) => x.score).length,
    pending: rows.length - v.length,
  };
}

/** Rows still waiting for their score: kicked off more than `afterMin` minutes ago. */
export function toSettle<T extends Pick<HistRow, "kickoff" | "result_hs">>(rows: T[], now: number, afterMin = 110): T[] {
  return rows.filter((r) => r.result_hs == null && Date.parse(r.kickoff) + afterMin * 60e3 <= now);
}
