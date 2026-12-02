// "Analyse mon combiné": the user builds their own combo across one or more matches,
// and we score it. Pure functions, so they can be tested without any API.
//
// Within one match, the legs are scored together from the model's score grid (they are
// correlated). Different matches are independent, so their chances multiply. A scorer
// leg uses the player's "scores at least once" chance and is treated as independent of
// the other legs of the same match (a slight simplification, said in the explanation).

import { jointChance, type LegKey } from "./combos.ts";

/** Most legs a user can put in one combo. */
export const MAX_LEGS = 12;

export type CheckLeg = { kind: "market"; key: LegKey } | { kind: "scorer"; name: string; p: number };

export interface CheckMatch {
  id: string; // "homeId|awayId"
  lh: number;
  la: number;
  legs: CheckLeg[];
}

export type RiskTier = "reasonable" | "moderate" | "risky" | "very_risky";

export interface LegScore {
  match: string;
  leg: CheckLeg;
  p: number; // chance of this leg on its own
}

export interface Swap {
  match: string;
  from: CheckLeg;
  to: CheckLeg | null; // null: drop the leg
  p: number; // combo chance after the change
}

/** Usual bookmaker margin per selection (about 5 %). On a combo the margins multiply. */
export const BOOK_MARGIN = 0.05;

/** Share of the stake a bettor gets back on average at typical bookmaker odds: 0.95^n. */
export const marginKeep = (legs: number, margin = BOOK_MARGIN) => Math.pow(1 - margin, legs);

/** Value of a bookmaker price: average gain per 1 staked (above 0 = the price beats our chance). */
export const valueOf = (p: number, odds: number) => p * odds - 1;

export interface Shorter {
  dropped: LegScore[];
  p: number;
  legs: number;
}

export interface CheckResult {
  p: number;
  fair: number;
  tier: RiskTier;
  score: number; // 0-100, higher is safer
  legs: LegScore[];
  weakest: LegScore | null;
  swap: Swap | null;
  /** The best shorter version: the weakest legs removed one by one until the combo is reasonable. */
  shorter: Shorter | null;
}

/** A safer leg in the same spirit (double chance instead of a win, a lower goals line...). */
export const SAFER: Partial<Record<LegKey, LegKey>> = {
  "1": "1X",
  "2": "X2",
  X: "1X",
  h2plus: "1",
  a2plus: "2",
  o35: "o25",
  o25: "o15",
  u25: "u35",
  bttsY: "o15",
  hCS: "1X",
  aCS: "X2",
};

export function riskTier(p: number): RiskTier {
  if (p >= 0.6) return "reasonable";
  if (p >= 0.4) return "moderate";
  if (p >= 0.2) return "risky";
  return "very_risky";
}

/** Chance that every leg of one match comes in. */
export function matchChance(m: Pick<CheckMatch, "lh" | "la" | "legs">): number {
  const keys = m.legs.filter((l): l is Extract<CheckLeg, { kind: "market" }> => l.kind === "market").map((l) => l.key);
  const base = keys.length ? jointChance(m.lh, m.la, keys) : 1;
  return m.legs.reduce((p, l) => (l.kind === "scorer" ? p * clamp(l.p) : p), base);
}

const clamp = (p: number) => Math.min(1, Math.max(0, p));
const comboChance = (ms: Pick<CheckMatch, "lh" | "la" | "legs">[]) => ms.reduce((p, m) => p * matchChance(m), 1);

export function checkCombo(matches: CheckMatch[]): CheckResult {
  const ms = matches.filter((m) => m.legs.length);
  const p = comboChance(ms);
  const legs: LegScore[] = ms.flatMap((m) => m.legs.map((leg) => ({ match: m.id, leg, p: matchChance({ ...m, legs: [leg] }) })));

  // The weakest leg is the one whose removal makes the combo most likely.
  const without = (mi: number, li: number) => comboChance(ms.map((m, i) => (i === mi ? { ...m, legs: m.legs.filter((_, j) => j !== li) } : m)));
  let weakest: LegScore | null = null;
  let best = -1;
  let wi = [-1, -1];
  if (legs.length > 1) {
    ms.forEach((m, i) =>
      m.legs.forEach((leg, j) => {
        const q = without(i, j);
        if (q > best + 1e-12) {
          best = q;
          weakest = legs.find((l) => l.leg === leg) ?? null;
          wi = [i, j];
        }
      }),
    );
  }

  // Suggested change: a safer leg in the same spirit, or else drop the weakest leg.
  let swap: Swap | null = null;
  if (weakest) {
    const [i, j] = wi;
    const from = ms[i].legs[j];
    const safer = from.kind === "market" ? SAFER[from.key] : undefined;
    const taken = new Set(ms[i].legs.map((l) => (l.kind === "market" ? l.key : "")));
    if (safer && !taken.has(safer)) {
      const to: CheckLeg = { kind: "market", key: safer };
      const q = comboChance(ms.map((m, k) => (k === i ? { ...m, legs: m.legs.map((l, n) => (n === j ? to : l)) } : m)));
      if (q > p + 1e-9) swap = { match: ms[i].id, from, to, p: q };
    }
    if (!swap && best > p + 1e-9) swap = { match: ms[i].id, from, to: null, p: best };
  }

  return { p, fair: p > 0 ? 1 / p : Infinity, tier: riskTier(p), score: Math.round(p * 100), legs, weakest, swap, shorter: shorterVersion(ms, legs) };
}

/**
 * Removes, one at a time, the leg whose removal raises the chance most, until the combo
 * reaches 50 % or only 2 legs are left. Only offered for combos of 3 legs or more.
 */
function shorterVersion(ms: CheckMatch[], scores: LegScore[]): Shorter | null {
  let cur = ms.map((m) => ({ ...m, legs: [...m.legs] }));
  const count = () => cur.reduce((n, m) => n + m.legs.length, 0);
  if (count() < 3) return null;
  const dropped: LegScore[] = [];
  let p = comboChance(cur);
  while (count() > 2 && p < 0.5) {
    let best = -1;
    let at: [number, number] = [-1, -1];
    cur.forEach((m, i) =>
      m.legs.forEach((_, j) => {
        const q = comboChance(cur.map((x, k) => (k === i ? { ...x, legs: x.legs.filter((__, n) => n !== j) } : x)));
        if (q > best) { best = q; at = [i, j]; }
      }),
    );
    const leg = cur[at[0]].legs[at[1]];
    dropped.push(scores.find((s) => s.leg === leg)!);
    cur = cur.map((x, k) => (k === at[0] ? { ...x, legs: x.legs.filter((_, n) => n !== at[1]) } : x));
    p = best;
  }
  return dropped.length ? { dropped, p, legs: count() } : null;
}
