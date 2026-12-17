// Suggested same-match combos ("combinés"). Every leg is a condition on the final
// score, so the probability of the whole combo is computed exactly from the model's
// score grid. Legs of one match are correlated (a home win and a home clean sheet go
// together), and multiplying their chances would be wrong.

export type LegKey =
  | "1" | "X" | "2" | "1X" | "X2"
  | "o15" | "o25" | "o35" | "u25" | "u35"
  | "bttsY" | "bttsN"
  | "hScores" | "aScores" | "hCS" | "aCS"
  | "h2plus" | "a2plus";

const LEGS: Record<LegKey, (h: number, a: number) => boolean> = {
  "1": (h, a) => h > a,
  X: (h, a) => h === a,
  "2": (h, a) => h < a,
  "1X": (h, a) => h >= a,
  X2: (h, a) => h <= a,
  o15: (h, a) => h + a > 1,
  o25: (h, a) => h + a > 2,
  o35: (h, a) => h + a > 3,
  u25: (h, a) => h + a < 3,
  u35: (h, a) => h + a < 4,
  bttsY: (h, a) => h > 0 && a > 0,
  bttsN: (h, a) => h === 0 || a === 0,
  hScores: (h) => h > 0,
  aScores: (_h, a) => a > 0,
  hCS: (_h, a) => a === 0,
  aCS: (h) => h === 0,
  h2plus: (h, a) => h - a >= 2,
  a2plus: (h, a) => a - h >= 2,
};

/** Legs that say the same thing in different words; never combined together. */
const FAMILY: Partial<Record<LegKey, string>> = {
  "1": "res", X: "res", "2": "res", "1X": "res", X2: "res", h2plus: "res", a2plus: "res",
  o15: "tot", o25: "tot", o35: "tot", u25: "tot", u35: "tot",
  bttsY: "btts", bttsN: "btts",
  hScores: "h", hCS: "a", aScores: "a", aCS: "h",
};

export interface Combo {
  profile: "safe" | "balanced" | "bold";
  legs: { key: LegKey; p: number }[];
  p: number; // exact joint probability
  fair: number; // fair odds = 1 / p
}

function grid(lh: number, la: number): number[][] {
  const pm = (l: number) => {
    const out: number[] = [];
    let p = Math.exp(-l);
    for (let k = 0; k < 11; k++) {
      out.push(p);
      p = (p * l) / (k + 1);
    }
    return out;
  };
  const h = pm(lh);
  const a = pm(la);
  const g = h.map((x) => a.map((y) => x * y));
  const tot = g.flat().reduce((s, x) => s + x, 0);
  return g.map((r) => r.map((x) => x / tot));
}

export const LEG_KEYS = Object.keys(LEGS) as LegKey[];

/** Whether a leg wins for a given final score (home goals, away goals). */
export const legWins = (key: LegKey, h: number, a: number) => LEGS[key](h, a);

/** Exact chance that every leg of one match comes in together, from the score grid. */
export const jointChance = (lh: number, la: number, keys: LegKey[]) => prob(grid(lh, la), keys);

const prob = (g: number[][], keys: LegKey[]) =>
  g.reduce((s, row, i) => s + row.reduce((t, p, j) => t + (keys.every((k) => LEGS[k](i, j)) ? p : 0), 0), 0);

/**
 * Three combos per match: a safe one (high chance), a balanced one and a bold one
 * (longer odds). Legs with a chance under 25% or above 92% are left out: the first
 * are long shots, the second add nothing.
 */
export function suggestCombos(lh: number, la: number): Combo[] {
  const g = grid(lh, la);
  // Result legs must go the model's way (45%+), so a combo never bets against its own analysis.
  const single = (Object.keys(LEGS) as LegKey[])
    .map((key) => ({ key, p: prob(g, [key]) }))
    .filter((l) => l.p >= (FAMILY[l.key] === "res" ? 0.45 : 0.25) && l.p <= 0.92);
  const pool: Omit<Combo, "profile">[] = [];
  const add = (legs: { key: LegKey; p: number }[]) => {
    const fams = legs.map((l) => FAMILY[l.key] ?? l.key);
    if (new Set(fams).size < legs.length) return;
    // "Both teams score" reads better than its two halves.
    if (legs.some((l) => l.key === "hScores") && legs.some((l) => l.key === "aScores")) return;
    const p = prob(g, legs.map((l) => l.key));
    // Skip a leg that the others already imply: it adds nothing to the combo.
    if (legs.some((l) => Math.abs(p - prob(g, legs.filter((x) => x !== l).map((x) => x.key))) < 1e-9)) return;
    if (p > 0) pool.push({ legs, p, fair: 1 / p });
  };
  for (let i = 0; i < single.length; i++)
    for (let j = i + 1; j < single.length; j++) {
      add([single[i], single[j]]);
      for (let k = j + 1; k < single.length; k++) add([single[i], single[j], single[k]]);
    }

  const pick = (profile: Combo["profile"], lo: number, hi: number, legs: number[], used: Set<string>): Combo | null => {
    const best = pool
      .filter((c) => c.p >= lo && c.p <= hi && legs.includes(c.legs.length) && !used.has(c.legs.map((l) => l.key).sort().join("+")))
      // Closest to the middle of the band; on a tie, a stronger result leg first.
      .sort((a, b) => Math.abs(a.p - (lo + hi) / 2) - Math.abs(b.p - (lo + hi) / 2) || b.legs.length - a.legs.length)[0];
    if (!best) return null;
    used.add(best.legs.map((l) => l.key).sort().join("+"));
    return { profile, ...best };
  };
  const used = new Set<string>();
  return [
    pick("safe", 0.5, 0.85, [2], used),
    pick("balanced", 0.3, 0.5, [2, 3], used),
    pick("bold", 0.12, 0.3, [3], used) ?? pick("bold", 0.12, 0.3, [2], used),
  ].filter((c): c is Combo => c !== null);
}

/** Plain-English leg labels, for the AI prompt. The page uses translated labels. */
export function legLabelEn(key: LegKey, home: string, away: string): string {
  const L: Record<LegKey, string> = {
    "1": `${home} win`, X: "draw", "2": `${away} win`, "1X": `${home} or draw`, X2: `draw or ${away}`,
    o15: "over 1.5 goals", o25: "over 2.5 goals", o35: "over 3.5 goals", u25: "under 2.5 goals", u35: "under 3.5 goals",
    bttsY: "both teams score", bttsN: "not both teams score",
    hScores: `${home} scores`, aScores: `${away} scores`, hCS: `${home} keeps a clean sheet`, aCS: `${away} keeps a clean sheet`,
    h2plus: `${home} wins by 2+`, a2plus: `${away} wins by 2+`,
  };
  return L[key];
}

/* ---------- combos of the day: one safe leg per match, across several matches ---------- */

/** Legs a cautious bettor would take; the safest one of each match is kept. */
const SAFE_LEGS: LegKey[] = ["1", "2", "1X", "X2", "o15", "u35", "hScores", "aScores"];

export interface DayMatch {
  id: string;
  lh: number;
  la: number;
}

export interface DayLeg {
  matchId: string;
  key: LegKey;
  p: number;
}

export interface DayCombo {
  size: number;
  legs: DayLeg[];
  p: number; // matches are independent, so the chances multiply
  fair: number;
}

/** The safest leg of a match: the likeliest of the cautious bets, short of a near-certainty. */
export function safestLeg(m: DayMatch): DayLeg | null {
  const g = grid(m.lh, m.la);
  // A clean win beats a double chance of about the same likelihood: it pays more.
  const score = (l: DayLeg) => l.p + (l.key === "1" || l.key === "2" ? 0.03 : 0);
  const legs = SAFE_LEGS.map((key) => ({ matchId: m.id, key, p: prob(g, [key]) })).filter((l) => l.p >= 0.6 && l.p <= 0.92);
  return legs.sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** The safest combos of 2, 3 and 4 matches among the matches of the day. */
export function dayCombos(matches: DayMatch[], sizes = [2, 3, 4]): DayCombo[] {
  const legs = matches
    .map(safestLeg)
    .filter((l): l is DayLeg => l !== null)
    .sort((a, b) => b.p - a.p);
  return sizes
    .filter((n) => legs.length >= n)
    .map((n) => {
      const pick = legs.slice(0, n);
      const p = pick.reduce((s, l) => s * l.p, 1);
      return { size: n, legs: pick, p, fair: 1 / p };
    });
}

/* ---------- a combo built on request (assistant) ---------- */

export type ComboStyle = "prudent" | "balanced" | "bold";

/** Per style: the markets allowed and the chance band of each leg. */
const STYLE: Record<ComboStyle, { keys: LegKey[]; min: number; max: number }> = {
  prudent: { keys: SAFE_LEGS, min: 0.6, max: 0.92 },
  balanced: { keys: ["1", "2", "1X", "X2", "o15", "o25", "u35", "bttsY", "hScores", "aScores"], min: 0.5, max: 0.8 },
  bold: { keys: ["1", "2", "o25", "bttsY", "h2plus", "a2plus", "o35"], min: 0.33, max: 0.65 },
};

/**
 * One leg per match, `size` matches, in the chosen style: the likeliest leg of each match within
 * the style's band, then the likeliest matches. Matches are independent, so chances multiply.
 * Null when fewer than `size` matches have a leg in the band.
 */
export function buildCombo(matches: DayMatch[], size: number, style: ComboStyle): DayCombo | null {
  const s = STYLE[style];
  const legs = matches
    .map((m) => {
      if (style === "prudent") return safestLeg(m);
      const g = grid(m.lh, m.la);
      return s.keys.map((key) => ({ matchId: m.id, key, p: prob(g, [key]) })).filter((l) => l.p >= s.min && l.p <= s.max).sort((a, b) => b.p - a.p)[0] ?? null;
    })
    .filter((l): l is DayLeg => l !== null)
    .sort((a, b) => b.p - a.p);
  if (size < 1 || legs.length < size) return null;
  const pick = legs.slice(0, size);
  const p = pick.reduce((x, l) => x * l.p, 1);
  return { size, legs: pick, p, fair: 1 / p };
}

/* ---------- a combo aimed at a total odds the user wants ---------- */

/** One possible pick on one match, with the odds used for it: the bookmakers' when we have them, else ours (1 / chance). */
export interface LegOption {
  matchId: string;
  key: LegKey;
  p: number;
  odds: number;
  /** True when `odds` is a real bookmaker price. */
  real: boolean;
}

/** Picks offered for a target-odds combo: one-match markets a bettor can actually play. */
export const TARGET_KEYS: LegKey[] = ["1", "X", "2", "1X", "X2", "o15", "o25", "o35", "u25", "u35", "bttsY", "bttsN", "hScores", "aScores", "h2plus", "a2plus"];

/** Every pick of a match between 25% and 95%, priced by `quote` when it has a price, else at our fair odds. */
export function legOptions(m: DayMatch, quote?: (key: LegKey) => number | null): LegOption[] {
  const g = grid(m.lh, m.la);
  return TARGET_KEYS.map((key) => {
    const p = prob(g, [key]);
    const q = quote?.(key) ?? null;
    return { matchId: m.id, key, p, odds: q && q > 1 ? q : 1 / p, real: !!(q && q > 1) };
  }).filter((o) => o.p >= 0.25 && o.p <= 0.95);
}

/**
 * The combo whose total odds come closest to `target`, one pick per match. With no size given,
 * the number of matches is the one that keeps each pick around 72% (fewer risky picks rather
 * than many coin tosses). Among equally close combos, the likeliest wins.
 */
export function comboForOdds(perMatch: LegOption[][], target: number, size?: number): { legs: LegOption[]; odds: number; p: number } | null {
  const usable = perMatch.filter((o) => o.length);
  if (!usable.length || !(target > 1)) return null;
  const n = Math.min(usable.length, 8, Math.max(1, size ?? Math.ceil(Math.log(target) / Math.log(1 / 0.72))));
  const goal = Math.log(target);
  const each = goal / n;
  // Start: the pick of each match closest to the per-pick odds, the closest matches first.
  const best = usable
    .map((opts) => opts.reduce((a, b) => (Math.abs(Math.log(b.odds) - each) < Math.abs(Math.log(a.odds) - each) - 1e-9 || (Math.abs(Math.log(b.odds) - Math.log(a.odds)) < 1e-9 && b.p > a.p) ? b : a)))
    .sort((a, b) => Math.abs(Math.log(a.odds) - each) - Math.abs(Math.log(b.odds) - each) || b.p - a.p);
  let legs = best.slice(0, n);
  const total = (ls: LegOption[]) => ls.reduce((s, l) => s + Math.log(l.odds), 0);
  const chance = (ls: LegOption[]) => ls.reduce((s, l) => s * l.p, 1);
  const score = (ls: LegOption[]) => Math.abs(total(ls) - goal) - 1e-3 * chance(ls);
  // Improve: swap one pick (same match or an unused match) while it gets closer to the target.
  for (let round = 0; round < 40; round++) {
    let bestSet = legs;
    let bestScore = score(legs);
    const used = new Set(legs.map((l) => l.matchId));
    for (let i = 0; i < legs.length; i++) {
      for (const opts of usable) {
        if (opts[0].matchId !== legs[i].matchId && used.has(opts[0].matchId)) continue;
        for (const o of opts) {
          const next = legs.map((l, j) => (j === i ? o : l));
          const sc = score(next);
          if (sc < bestScore - 1e-9) {
            bestScore = sc;
            bestSet = next;
          }
        }
      }
    }
    if (bestSet === legs) break;
    legs = bestSet;
  }
  return { legs, odds: Math.exp(total(legs)), p: chance(legs) };
}
