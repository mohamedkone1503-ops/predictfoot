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
