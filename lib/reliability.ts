// Reliability index: how far we can trust the analysis of a match, 0 to 100.
// It does not say who wins: it says whether the numbers behind the prediction are solid.
// Pure functions, no AI, computed only from played matches before kick-off. Nothing made up:
// when a piece of information is missing (injuries on the free data plan), it is left out and
// said so, never guessed.
import { isPlayed, leagueBase, scoreMatrix, strength, type Base } from "./engine.ts";
import type { Fixture, Team } from "./types.ts";

/** The five criteria, each scored 0 to 1. */
export interface Criteria {
  /** Enough recent matches for both teams. */
  data: number;
  /** Regular results lately (no wild swings). */
  stability: number;
  /** Attack, defence, form and table all point the same way. */
  coherence: number;
  /** Clear-cut probabilities (not a coin toss). */
  sharpness: number;
  /** 1 minus the weight of the doubts found (early season, cup tie, form turned around...). */
  risks: number;
}

export type RiskKey = "early" | "fewGames" | "cup" | "formTurn" | "derbyLike" | "goalSwing";
export type StrongKey = "data" | "stability" | "coherence" | "sharpness";

/** Markets this index can recommend: 1X2, double chance and goal lines. */
export type SolidMarket = "1" | "2" | "1X" | "X2" | "o15" | "u35" | "o25" | "u25" | "btts_y" | "btts_n";

export interface SolidPick {
  market: SolidMarket;
  /** The model's chance. */
  p: number;
  /** Share of both teams' recent matches that went this way (0-1), or null when not measurable. */
  seen: number | null;
}

export type RelLevel = "top" | "solid" | "medium" | "fragile";

export interface Reliability {
  score: number; // 0-100
  level: RelLevel;
  criteria: Criteria;
  /** The criteria that hold best, strongest first (for the explanation). */
  strong: StrongKey[];
  /** The doubts found, most serious first. */
  risks: RiskKey[];
  /** 1 or 2 markets where the analysis is solid enough; empty when none is. */
  picks: SolidPick[];
  /** Played matches used, per team (this competition, before kick-off). */
  games: [number, number];
  /** Model's favourite: 0 home, 1 none, 2 away. */
  fav: 0 | 1 | 2;
}

export const REL = {
  weights: { data: 0.22, stability: 0.18, coherence: 0.22, sharpness: 0.23, risks: 0.15 },
  fullData: 12, // played matches for a full data score
  recent: 8, // matches looked at for stability
  minGames: 4, // below that, no index at all
  levels: { top: 80, solid: 68, medium: 55 },
  minPick: 60, // no market is advised below this index
};

export const levelOfScore = (s: number): RelLevel => (s >= REL.levels.top ? "top" : s >= REL.levels.solid ? "solid" : s >= REL.levels.medium ? "medium" : "fragile");

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** A team's played matches before `date` in `fixtures`, latest first. */
function played(teamId: string, fixtures: Fixture[], date: string) {
  return fixtures
    .filter((f) => isPlayed(f) && f.date < date && (f.homeId === teamId || f.awayId === teamId))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

const pts = (f: Fixture, id: string) => {
  const mine = f.homeId === id ? f.hs! : f.as!;
  const theirs = f.homeId === id ? f.as! : f.hs!;
  return mine > theirs ? 3 : mine === theirs ? 1 : 0;
};
const gd = (f: Fixture, id: string) => (f.homeId === id ? f.hs! - f.as! : f.as! - f.hs!);
const sd = (a: number[]) => {
  if (a.length < 2) return 0;
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
};
const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

export interface RelInput {
  home: Team;
  away: Team;
  fixture: Fixture;
  /** Every fixture of the match's competition (played or not); only the ones before kick-off are used. */
  compFixtures: Fixture[];
  /** A knockout tie (cup round, not a league or league phase match). */
  knockout?: boolean;
}

/** The reliability index of one match, or null when there are too few matches to judge. */
export function reliabilityOf(inp: RelInput): Reliability | null {
  const { home, away, fixture } = inp;
  const past = inp.compFixtures.filter((f) => isPlayed(f) && f.date < fixture.date);
  const ph = played(home.id, past, fixture.date);
  const pa = played(away.id, past, fixture.date);
  const nh = ph.length;
  const na = pa.length;
  if (Math.min(nh, na) < REL.minGames) return null;
  const base: Base = leagueBase(past);
  const eh = strength(home, past, base);
  const ea = strength(away, past, base);
  const lh = base.mh * eh.att * ea.def;
  const la = base.ma * ea.att * eh.def;
  const M = scoreMatrix(lh, la);
  const pr = [M.pH, M.pD, M.pA];
  const fav: 0 | 1 | 2 = M.pH - M.pA > 0.08 ? 0 : M.pA - M.pH > 0.08 ? 2 : 1;

  // 1. Data: both teams' played matches, up to 12.
  const data = clamp01((Math.min(nh, na) - 3) / (REL.fullData - 3));

  // 2. Stability: spread of goal difference over the last 8 matches, and recent form vs season.
  const rh = ph.slice(0, REL.recent);
  const ra = pa.slice(0, REL.recent);
  const spread = (sd(rh.map((f) => gd(f, home.id))) + sd(ra.map((f) => gd(f, away.id)))) / 2;
  const ppg = (fx: Fixture[], id: string) => avg(fx.map((f) => pts(f, id)));
  const turnH = Math.abs(ppg(ph.slice(0, 5), home.id) - ppg(ph, home.id));
  const turnA = Math.abs(ppg(pa.slice(0, 5), away.id) - ppg(pa, away.id));
  const stability = clamp01(1 - (spread - 1) / 1.6) * 0.65 + clamp01(1 - Math.max(turnH, turnA) / 1.4) * 0.35;

  // 3. Coherence: do attack, defence, form and points per match agree on the favourite,
  // and do both teams' recent goal counts agree with the model's goals lean?
  const signals = [
    eh.att - ea.att, // attack
    ea.def - eh.def, // defence (lower conceded = stronger)
    ppg(ph.slice(0, 5), home.id) - ppg(pa.slice(0, 5), away.id), // form
    ppg(ph, home.id) - ppg(pa, away.id), // season points
  ];
  const dir = M.pH >= M.pA ? 1 : -1;
  const agree = signals.filter((s) => Math.sign(s) === dir || Math.abs(s) < 0.05).length / signals.length;
  const overRate = (fx: Fixture[]) => avg(fx.map((f) => (f.hs! + f.as! > 2.5 ? 1 : 0)));
  const oh = overRate(rh);
  const oa = overRate(ra);
  const lean = M.over["2.5"] - 0.5;
  const goalsAgree = Math.abs(lean) < 0.06 ? 0.6 : clamp01(1 - Math.abs((oh + oa) / 2 - M.over["2.5"]) * 2.2) * (Math.sign(oh - 0.5) === Math.sign(oa - 0.5) ? 1 : 0.6);
  const coherence = agree * 0.65 + goalsAgree * 0.35;

  // 4. Sharpness: a clear favourite and a clear goals lean.
  const top = Math.max(...pr);
  const sharpness = clamp01((top - 0.4) / 0.32) * 0.65 + clamp01(Math.abs(lean) / 0.22) * 0.35;

  // 5. Risks: doubts found in the data, each with a weight.
  const found: [RiskKey, number][] = [];
  if (base.n < 40) found.push(["early", 0.35]);
  if (Math.min(nh, na) < 7) found.push(["fewGames", 0.3]);
  if (inp.knockout) found.push(["cup", 0.35]);
  if (Math.max(turnH, turnA) >= 1) found.push(["formTurn", 0.3]);
  if (Math.abs(M.pH - M.pA) < 0.08 && M.pD > 0.27) found.push(["derbyLike", 0.25]);
  if (Math.abs(oh - oa) >= 0.5) found.push(["goalSwing", 0.2]);
  found.sort((a, b) => b[1] - a[1]);
  const risks = clamp01(1 - found.reduce((s, [, w]) => s + w, 0));

  const criteria: Criteria = { data, stability, coherence, sharpness, risks };
  const W = REL.weights;
  const score = Math.round(100 * (W.data * data + W.stability * stability + W.coherence * coherence + W.sharpness * sharpness + W.risks * risks));
  const strong = (["data", "stability", "coherence", "sharpness"] as StrongKey[])
    .filter((k) => criteria[k] >= 0.6)
    .sort((a, b) => criteria[b] - criteria[a]);

  return {
    score,
    level: levelOfScore(score),
    criteria,
    strong,
    risks: found.map(([k]) => k),
    picks: score >= REL.minPick ? solidPicks(M, rh, ra, home.id, away.id) : [],
    games: [nh, na],
    fav,
  };
}

const MIN_P: Record<SolidMarket, number> = { "1": 0.55, "2": 0.55, "1X": 0.74, X2: 0.74, o15: 0.76, u35: 0.74, o25: 0.6, u25: 0.6, btts_y: 0.6, btts_n: 0.6 };

/**
 * The 1 or 2 markets where the analysis holds: a high model chance AND the teams' recent
 * matches going the same way. One market per family (result, goals, both teams score).
 */
export function solidPicks(M: ReturnType<typeof scoreMatrix>, rh: Fixture[], ra: Fixture[], hId: string, aId: string): SolidPick[] {
  const rate = (fx: Fixture[], ok: (f: Fixture) => boolean) => (fx.length ? fx.filter(ok).length / fx.length : 0);
  const both = (ok: (f: Fixture) => boolean) => (rate(rh, ok) + rate(ra, ok)) / 2;
  const tot = (f: Fixture) => f.hs! + f.as!;
  const res = (f: Fixture, id: string) => Math.sign(gd(f, id));
  const cands: (SolidPick & { fam: string })[] = [
    { market: "1", p: M.pH, seen: (rate(rh, (f) => res(f, hId) > 0) + rate(ra, (f) => res(f, aId) < 0)) / 2, fam: "res" },
    { market: "2", p: M.pA, seen: (rate(ra, (f) => res(f, aId) > 0) + rate(rh, (f) => res(f, hId) < 0)) / 2, fam: "res" },
    { market: "1X", p: M.pH + M.pD, seen: (rate(rh, (f) => res(f, hId) >= 0) + rate(ra, (f) => res(f, aId) <= 0)) / 2, fam: "res" },
    { market: "X2", p: M.pA + M.pD, seen: (rate(ra, (f) => res(f, aId) >= 0) + rate(rh, (f) => res(f, hId) <= 0)) / 2, fam: "res" },
    { market: "o15", p: M.over["1.5"], seen: both((f) => tot(f) > 1.5), fam: "goals" },
    { market: "u35", p: 1 - M.over["3.5"], seen: both((f) => tot(f) < 3.5), fam: "goals" },
    { market: "o25", p: M.over["2.5"], seen: both((f) => tot(f) > 2.5), fam: "goals" },
    { market: "u25", p: 1 - M.over["2.5"], seen: both((f) => tot(f) < 2.5), fam: "goals" },
    { market: "btts_y", p: M.btts, seen: both((f) => f.hs! > 0 && f.as! > 0), fam: "btts" },
    { market: "btts_n", p: 1 - M.btts, seen: both((f) => f.hs! === 0 || f.as! === 0), fam: "btts" },
  ];
  // Kept only when the model is confident and the recent matches back it up.
  const ok = cands.filter((c) => c.p >= MIN_P[c.market] && c.seen != null && c.seen >= Math.min(0.75, c.p - 0.1));
  // Rank: the chance, plus a bonus for a market that says more than the safest line
  // (a straight win beats a double chance when both hold).
  const bonus: Partial<Record<SolidMarket, number>> = { "1": 0.12, "2": 0.12, o25: 0.1, u25: 0.1, btts_y: 0.08, btts_n: 0.06 };
  const ranked = ok
    .map((c) => ({ c, s: c.p * 0.7 + (c.seen ?? 0) * 0.3 + (bonus[c.market] ?? 0) }))
    .sort((a, b) => b.s - a.s);
  const seen = new Set<string>();
  const out: SolidPick[] = [];
  for (const { c } of ranked) {
    if (seen.has(c.fam)) continue;
    seen.add(c.fam);
    out.push({ market: c.market, p: c.p, seen: c.seen });
    if (out.length === 2) break;
  }
  return out;
}
