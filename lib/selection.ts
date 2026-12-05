// "Sélection 90": the strictest pick of the app, one per match at most. Fixed rule, written
// down before it is tracked (rule_version in pick_log): a market is picked only when the
// reliability index is at least 70 AND the model gives it at least 90 %, among the three
// steadiest markets (double chance 1X / X2, more than 1.5 goals). Walk-forward replay
// Sept-Dec 2026, 8 competitions: 85 right out of 91 (93 %), about 1.5 picks a day.
// Pure functions: no I/O.
import type { Matrix } from "./engine.ts";

export const SELECT90 = { version: 1, minRel: 70, minP: 0.9, markets: ["1X", "X2", "o15"] as const };

export type PickMarket = "1" | "N" | "2" | "1X" | "X2" | "12" | "o15" | "o25" | "u25" | "u35" | "btts_y" | "btts_n";

/** The model's chance of each market the rule looks at. */
export function marketP(M: Pick<Matrix, "pH" | "pD" | "pA" | "over" | "btts">, m: PickMarket): number {
  switch (m) {
    case "1": return M.pH;
    case "N": return M.pD;
    case "2": return M.pA;
    case "1X": return M.pH + M.pD;
    case "X2": return M.pA + M.pD;
    case "12": return M.pH + M.pA;
    case "o15": return M.over["1.5"];
    case "o25": return M.over["2.5"];
    case "u25": return 1 - M.over["2.5"];
    case "u35": return 1 - M.over["3.5"];
    case "btts_y": return M.btts;
    case "btts_n": return 1 - M.btts;
  }
}

/** The Sélection 90 pick of a match, or null when nothing is safe enough. */
export function select90(M: Pick<Matrix, "pH" | "pD" | "pA" | "over" | "btts">, rel: number | null): { market: PickMarket; p: number } | null {
  if (rel == null || rel < SELECT90.minRel) return null;
  const best = SELECT90.markets
    .map((market) => ({ market, p: marketP(M, market) }))
    .filter((c) => c.p >= SELECT90.minP)
    .sort((a, b) => b.p - a.p)[0];
  return best ?? null;
}

/** Was the pick right, given the final score? */
export function pickHit(m: PickMarket, hs: number, as: number): boolean {
  const tot = hs + as;
  const btts = hs > 0 && as > 0;
  switch (m) {
    case "1": return hs > as;
    case "N": return hs === as;
    case "2": return hs < as;
    case "1X": return hs >= as;
    case "X2": return hs <= as;
    case "12": return hs !== as;
    case "o15": return tot > 1.5;
    case "o25": return tot > 2.5;
    case "u25": return tot < 2.5;
    case "u35": return tot < 3.5;
    case "btts_y": return btts;
    case "btts_n": return !btts;
  }
}
