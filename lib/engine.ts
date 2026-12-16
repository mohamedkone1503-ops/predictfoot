// PredictFoot prediction engine: Poisson goal model with shrinkage toward a prior,
// recent-form adjustment, score matrix 0-8, Monte-Carlo season simulation and an
// honest walk-forward backtest. Pure functions: no I/O, safe on server and client.
import type { Fixture, StandingRow, Team } from "./types";

export const MAX_GOALS = 9;

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: number | string): () => number {
  let a = typeof seed === "number" ? seed : hashStr(String(seed));
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function samplePoisson(l: number, r: () => number): number {
  const L = Math.exp(-l);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 12);
  return k - 1;
}

export function pmf(k: number, l: number): number {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return (Math.exp(-l) * Math.pow(l, k)) / f;
}

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const isPlayed = (f: Fixture) => f.hs != null && f.as != null;

/* ---------- base rates ---------- */
export interface Base {
  mh: number; // mean home goals
  ma: number; // mean away goals
  n: number;
}
export const DEFAULT_BASE: Base = { mh: 1.38, ma: 1.08, n: 0 };

export function leagueBase(fixtures: Fixture[]): Base {
  const played = fixtures.filter(isPlayed);
  if (played.length < 30) return DEFAULT_BASE;
  const k = 40; // shrink toward the long-run European averages
  const sh = played.reduce((s, f) => s + (f.hs as number), 0);
  const sa = played.reduce((s, f) => s + (f.as as number), 0);
  return {
    mh: (sh + DEFAULT_BASE.mh * k) / (played.length + k),
    ma: (sa + DEFAULT_BASE.ma * k) / (played.length + k),
    n: played.length,
  };
}

/* ---------- team rates, form, strength ---------- */
export interface Rates {
  n: number;
  gf: number;
  ga: number;
  cs: number;
  fts: number;
}

export function teamRates(teamId: string, fixtures: Fixture[]): Rates {
  const ps = fixtures.filter((f) => isPlayed(f) && (f.homeId === teamId || f.awayId === teamId));
  let gf = 0;
  let ga = 0;
  let cs = 0;
  let fts = 0;
  for (const f of ps) {
    const mine = f.homeId === teamId ? (f.hs as number) : (f.as as number);
    const theirs = f.homeId === teamId ? (f.as as number) : (f.hs as number);
    gf += mine;
    ga += theirs;
    if (theirs === 0) cs++;
    if (mine === 0) fts++;
  }
  const n = ps.length;
  return { n, gf: n ? gf / n : 0, ga: n ? ga / n : 0, cs, fts };
}

export type Res = "W" | "D" | "L";
export function resultFor(f: Fixture, teamId: string): Res | null {
  if (!isPlayed(f)) return null;
  if (f.hs === f.as) return "D";
  return (f.homeId === teamId) === (f.hs! > f.as!) ? "W" : "L";
}

export interface Form {
  rs: Res[];
  w: number;
  d: number;
  l: number;
  pts: number;
  season: { w: number; d: number; l: number };
}

export function formOf(teamId: string, fixtures: Fixture[]): Form {
  const all = fixtures
    .filter((f) => isPlayed(f) && (f.homeId === teamId || f.awayId === teamId))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const rs = all.slice(-5).map((f) => resultFor(f, teamId) as Res);
  const count = (arr: Res[], x: Res) => arr.filter((r) => r === x).length;
  const allRs = all.map((f) => resultFor(f, teamId) as Res);
  return {
    rs,
    w: count(rs, "W"),
    d: count(rs, "D"),
    l: count(rs, "L"),
    pts: rs.reduce((s, x) => s + (x === "W" ? 3 : x === "D" ? 1 : 0), 0),
    season: { w: count(allRs, "W"), d: count(allRs, "D"), l: count(allRs, "L") },
  };
}

/** Strength prior: demo teams carry a rating; real teams start at league average (1.0). */
export function prior(team: Team): { att: number; def: number } {
  if (team.rating == null) return { att: 1, def: 1 };
  const s = team.rating;
  return {
    att: Math.exp((s - 70) / 38) * (1 + ((hashStr(team.name) % 11) - 5) / 60),
    def: Math.exp(-(s - 70) / 45) * (1 + ((hashStr(team.name + "d") % 11) - 5) / 60),
  };
}

export interface Strength {
  att: number;
  def: number;
  rates: Rates;
  prior: { att: number; def: number };
  weight: number;
}

export function strengthFromRates(team: Team, rates: Rates, base: Base): Strength {
  const p = prior(team);
  const avg = (base.mh + base.ma) / 2;
  // Rated (demo) teams lean on the prior; real teams lean on observed data.
  const weight = team.rating != null ? (Math.min(rates.n, 14) / 14) * 0.35 : rates.n / (rates.n + 5);
  const att = p.att * (1 - weight) + (rates.n ? rates.gf / avg : p.att) * weight;
  const def = p.def * (1 - weight) + (rates.n ? rates.ga / avg : p.def) * weight;
  return { att: Math.max(0.25, att), def: Math.max(0.25, def), rates, prior: p, weight };
}

export function strength(team: Team, fixtures: Fixture[], base: Base): Strength {
  return strengthFromRates(team, teamRates(team.id, fixtures), base);
}

export const formMod = (f: Pick<Form, "pts" | "rs">) => (f.rs.length ? 1 + (f.pts - (f.rs.length * 7) / 5) / 60 : 1);

/* ---------- score matrix ---------- */
export interface Matrix {
  pH: number;
  pD: number;
  pA: number;
  btts: number;
  over: Record<string, number>;
  scores: { s: string; p: number }[];
}

export function scoreMatrix(lh: number, la: number): Matrix {
  let pH = 0;
  let pD = 0;
  let pA = 0;
  let btts = 0;
  const over: Record<string, number> = { "0.5": 0, "1.5": 0, "2.5": 0, "3.5": 0, "4.5": 0 };
  const scores: { s: string; p: number }[] = [];
  for (let i = 0; i < MAX_GOALS; i++)
    for (let j = 0; j < MAX_GOALS; j++) {
      const p = pmf(i, lh) * pmf(j, la);
      if (i > j) pH += p;
      else if (i === j) pD += p;
      else pA += p;
      if (i > 0 && j > 0) btts += p;
      for (const k in over) if (i + j > +k) over[k] += p;
      scores.push({ s: `${i}-${j}`, p });
    }
  const tot = pH + pD + pA;
  scores.sort((x, y) => y.p - x.p);
  return { pH: pH / tot, pD: pD / tot, pA: pA / tot, btts, over, scores: scores.slice(0, 6) };
}

/* ---------- full prediction ---------- */
export type Confidence = "veryHigh" | "high" | "moderate" | "low";

export interface Prediction extends Matrix {
  id: string;
  created: string;
  home: Team;
  away: Team;
  fixture: Fixture | null;
  neutral: boolean;
  finished: { hs: number; as: number } | null;
  lh: number;
  la: number;
  cmp: { att: number; def: number; form: number; h2h: number; overall: number };
  conf: Confidence;
  confScore: number;
  form: { h: Form; a: Form; hL: Form; aL: Form };
  rates: { h: Rates; a: Rates };
  h2h: Fixture[];
  hw: number;
  aw: number;
  why: {
    base: Base;
    homeAdv: number;
    h: { att: number; def: number; form: number; priorAtt: number; weight: number };
    a: { att: number; def: number; form: number; priorAtt: number; weight: number };
  };
}

export interface PredictInput {
  home: Team;
  away: Team;
  fixture: Fixture | null; // upcoming or most recent meeting
  homeFixtures: Fixture[]; // all known fixtures of the home team (all competitions)
  awayFixtures: Fixture[];
  compFixtures: Fixture[] | null; // fixtures of the match competition, for base rates and league form
  now?: Date;
}

export function predictMatch(inp: PredictInput): Prediction {
  const { home: H, away: A, fixture } = inp;
  const neutral = !fixture;
  const base = inp.compFixtures ? leagueBase(inp.compFixtures) : DEFAULT_BASE;
  const scope = (fx: Fixture[]) => (fixture ? fx.filter((f) => f.compId === fixture.compId) : fx);
  // Strength uses the match competition when it has data, else every competition.
  const hFx = scope(inp.homeFixtures).some(isPlayed) ? scope(inp.homeFixtures) : inp.homeFixtures;
  const aFx = scope(inp.awayFixtures).some(isPlayed) ? scope(inp.awayFixtures) : inp.awayFixtures;
  const eh = strength(H, hFx, base);
  const ea = strength(A, aFx, base);
  const fh = formOf(H.id, inp.homeFixtures);
  const fa = formOf(A.id, inp.awayFixtures);
  const fhL = fixture ? formOf(H.id, scope(inp.homeFixtures)) : fh;
  const faL = fixture ? formOf(A.id, scope(inp.awayFixtures)) : fa;

  const neutralMean = (base.mh + base.ma) / 2;
  const muH = neutral ? neutralMean : base.mh;
  const muA = neutral ? neutralMean : base.ma;
  let lh = muH * eh.att * ea.def * formMod(fh);
  let la = muA * ea.att * eh.def * formMod(fa);
  lh = clamp(lh, 0.2, 4.5);
  la = clamp(la, 0.15, 4.2);
  const M = scoreMatrix(lh, la);

  const meetings = [...inp.homeFixtures]
    .filter(
      (f) =>
        isPlayed(f) &&
        ((f.homeId === H.id && f.awayId === A.id) || (f.homeId === A.id && f.awayId === H.id)),
    )
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 6);
  let hw = 0;
  let aw = 0;
  for (const g of meetings) {
    const r = resultFor(g, H.id);
    if (r === "W") hw++;
    else if (r === "L") aw++;
  }
  const share = (x: number, y: number) => (x + y ? x / (x + y) : 0.5);
  const cmp = {
    att: share(eh.att, ea.att),
    def: share(1 / eh.def, 1 / ea.def),
    form: share(fh.pts + 1, fa.pts + 1),
    h2h: share(hw + 0.5, aw + 0.5),
    overall: 0,
  };
  cmp.overall = (cmp.att + cmp.def + cmp.form + cmp.h2h) / 4;
  const sorted = [M.pH, M.pD, M.pA].sort((x, y) => y - x);
  const spread = sorted[0] - sorted[1];
  const sample = Math.min(eh.rates.n, ea.rates.n);
  const confScore = clamp(0.35 + spread * 1.2 + Math.min(sample, 12) / 40, 0, 1);
  const conf: Confidence =
    confScore > 0.8 ? "veryHigh" : confScore > 0.62 ? "high" : confScore > 0.45 ? "moderate" : "low";
  const finished = fixture && isPlayed(fixture) ? { hs: fixture.hs as number, as: fixture.as as number } : null;
  const now = inp.now ?? new Date();
  return {
    id: `p${now.getTime()}-${hashStr(H.id + A.id) % 10000}`,
    created: now.toISOString(),
    home: H,
    away: A,
    fixture,
    neutral,
    finished,
    lh,
    la,
    ...M,
    cmp,
    conf,
    confScore,
    form: { h: fh, a: fa, hL: fhL, aL: faL },
    rates: { h: eh.rates, a: ea.rates },
    h2h: meetings,
    hw,
    aw,
    why: {
      base,
      homeAdv: neutral ? 1 : base.mh / neutralMean,
      h: { att: eh.att, def: eh.def, form: formMod(fh), priorAtt: eh.prior.att, weight: eh.weight },
      a: { att: ea.att, def: ea.def, form: formMod(fa), priorAtt: ea.prior.att, weight: ea.weight },
    },
  };
}

/* ---------- quick 1X2 for lists ---------- */
export function quick1x2(home: Team, away: Team, fixtures: Fixture[], base: Base): [number, number, number] {
  const eh = strength(home, fixtures, base);
  const ea = strength(away, fixtures, base);
  const M = scoreMatrix(base.mh * eh.att * ea.def, base.ma * ea.att * eh.def);
  return [M.pH, M.pD, M.pA];
}

/* ---------- standings ---------- */
export function standings(teams: Team[], fixtures: Fixture[]): StandingRow[] {
  const T: Record<string, StandingRow> = {};
  for (const t of teams) T[t.id] = { teamId: t.id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
  const played = fixtures.filter(isPlayed).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const f of played) {
    const h = T[f.homeId];
    const a = T[f.awayId];
    if (!h || !a) continue;
    h.p++;
    a.p++;
    h.gf += f.hs!;
    h.ga += f.as!;
    a.gf += f.as!;
    a.ga += f.hs!;
    if (f.hs! > f.as!) {
      h.w++;
      a.l++;
      h.pts += 3;
      h.form.push("W");
      a.form.push("L");
    } else if (f.hs! < f.as!) {
      a.w++;
      h.l++;
      a.pts += 3;
      h.form.push("L");
      a.form.push("W");
    } else {
      h.d++;
      a.d++;
      h.pts++;
      a.pts++;
      h.form.push("D");
      a.form.push("D");
    }
  }
  const name = (id: string) => teams.find((t) => t.id === id)?.name ?? id;
  return Object.values(T).sort(
    (x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || name(x.teamId).localeCompare(name(y.teamId)),
  );
}

/* ---------- Monte-Carlo simulation ---------- */
export interface SimRow {
  teamId: string;
  pts: number;
  projPts: number;
  rankProb: number[]; // probability of each final rank (index 0 = 1st)
  title: number;
}

export function simulateSeason(teams: Team[], fixtures: Fixture[], runs = 3000, seed = "sim"): SimRow[] {
  const base = leagueBase(fixtures);
  const st = standings(teams, fixtures);
  const ids = st.map((r) => r.teamId);
  const idx: Record<string, number> = {};
  ids.forEach((id, i) => (idx[id] = i));
  const S: Record<string, Strength> = {};
  for (const t of teams) S[t.id] = strength(t, fixtures, base);
  const rem = fixtures
    .filter((f) => !isPlayed(f) && idx[f.homeId] != null && idx[f.awayId] != null)
    .map((f) => ({
      h: idx[f.homeId],
      a: idx[f.awayId],
      lh: base.mh * S[f.homeId].att * S[f.awayId].def,
      la: base.ma * S[f.awayId].att * S[f.homeId].def,
    }));
  const n = ids.length;
  const rankCount = ids.map(() => new Array(n).fill(0));
  const ptsSum = new Array(n).fill(0);
  const r = rng(seed + fixtures.length);
  const basePts = st.map((x) => x.pts);
  const baseGd = st.map((x) => x.gf - x.ga);
  for (let run = 0; run < runs; run++) {
    const pts = basePts.slice();
    const gd = baseGd.slice();
    for (const m of rem) {
      const g1 = samplePoisson(m.lh, r);
      const g2 = samplePoisson(m.la, r);
      gd[m.h] += g1 - g2;
      gd[m.a] += g2 - g1;
      if (g1 > g2) pts[m.h] += 3;
      else if (g1 < g2) pts[m.a] += 3;
      else {
        pts[m.h]++;
        pts[m.a]++;
      }
    }
    const order = ids.map((_, i) => i).sort((x, y) => pts[y] - pts[x] || gd[y] - gd[x] || r() - 0.5);
    order.forEach((ti, rank) => {
      rankCount[ti][rank]++;
      ptsSum[ti] += pts[ti];
    });
  }
  return ids
    .map((id, i) => ({
      teamId: id,
      pts: basePts[i],
      projPts: ptsSum[i] / runs,
      rankProb: rankCount[i].map((c) => c / runs),
      title: rankCount[i][0] / runs,
    }))
    .sort((a, b) => b.projPts - a.projPts);
}

/** Two-legged tie win probability for team A (seeded, plays second leg at home). */
export function tieProb(A: Strength, B: Strength, base: Base, runs = 2000, seed = "ko"): number {
  const r = rng(seed);
  let win = 0;
  for (let i = 0; i < runs; i++) {
    const a1 = samplePoisson(base.ma * A.att * B.def, r);
    const b1 = samplePoisson(base.mh * B.att * A.def, r);
    const a2 = samplePoisson(base.mh * A.att * B.def, r);
    const b2 = samplePoisson(base.ma * B.att * A.def, r);
    const a = a1 + a2;
    const b = b1 + b2;
    if (a > b || (a === b && r() < A.att / B.def / (A.att / B.def + B.att / A.def))) win++;
  }
  return win / runs;
}

/* ---------- honest walk-forward backtest ---------- */
export interface TrackRow {
  fixture: Fixture;
  pr: [number, number, number];
  pick: 0 | 1 | 2;
  out: 0 | 1 | 2;
  hit: boolean;
  brier: number;
  overP: number;
  overHit: boolean;
  /** Most likely exact score before the match ("2-1"). */
  topScore: string;
  /** Second most likely exact score. */
  topScore2: string;
}

/**
 * Each played match is predicted using ONLY the matches played before it
 * (no look-ahead), then compared with the real score.
 */
export function backtest(teams: Team[], fixtures: Fixture[]): TrackRow[] {
  const byId: Record<string, Team> = {};
  for (const t of teams) byId[t.id] = t;
  const played = fixtures.filter(isPlayed).sort((a, b) => (a.date < b.date ? -1 : 1));
  const acc: Record<string, { n: number; gf: number; ga: number }> = {};
  let sh = 0;
  let sa = 0;
  let n = 0;
  const rows: TrackRow[] = [];
  for (const f of played) {
    const H = byId[f.homeId];
    const A = byId[f.awayId];
    if (H && A) {
      const k = 40;
      const base: Base = {
        mh: (sh + DEFAULT_BASE.mh * k) / (n + k),
        ma: (sa + DEFAULT_BASE.ma * k) / (n + k),
        n,
      };
      const rate = (id: string): Rates => {
        const c = acc[id] ?? { n: 0, gf: 0, ga: 0 };
        return { n: c.n, gf: c.n ? c.gf / c.n : 0, ga: c.n ? c.ga / c.n : 0, cs: 0, fts: 0 };
      };
      const eh = strengthFromRates(H, rate(H.id), base);
      const ea = strengthFromRates(A, rate(A.id), base);
      const lh = base.mh * eh.att * ea.def;
      const la = base.ma * ea.att * eh.def;
      const M = scoreMatrix(lh, la);
      const pr: [number, number, number] = [M.pH, M.pD, M.pA];
      const out: 0 | 1 | 2 = f.hs! > f.as! ? 0 : f.hs === f.as ? 1 : 2;
      const pick = pr.indexOf(Math.max(...pr)) as 0 | 1 | 2;
      rows.push({
        fixture: f,
        pr,
        pick,
        out,
        hit: pick === out,
        brier: pr.reduce((s, p, i) => s + (p - (i === out ? 1 : 0)) ** 2, 0),
        overP: M.over["2.5"],
        overHit: M.over["2.5"] >= 0.5 === f.hs! + f.as! > 2.5,
        topScore: M.scores[0]?.s ?? "",
        topScore2: M.scores[1]?.s ?? "",
      });
    }
    for (const [id, gf, ga] of [
      [f.homeId, f.hs!, f.as!],
      [f.awayId, f.as!, f.hs!],
    ] as const) {
      const c = (acc[id] ??= { n: 0, gf: 0, ga: 0 });
      c.n++;
      c.gf += gf;
      c.ga += ga;
    }
    sh += f.hs!;
    sa += f.as!;
    n++;
  }
  return rows;
}

export interface TrackSummary {
  n: number;
  hit: number;
  brier: number;
  over: number;
  calib: { lo: number; hi: number; n: number; pred: number; obs: number }[];
}

export function summarize(rows: TrackRow[]): TrackSummary {
  const n = rows.length;
  const bins = [0.2, 0.35, 0.5, 0.65, 0.8, 1.01];
  const calib = bins.slice(0, -1).map((lo, i) => ({ lo, hi: bins[i + 1], n: 0, pred: 0, obs: 0 }));
  for (const r of rows)
    r.pr.forEach((p, i) => {
      const b = calib.find((c) => p >= c.lo && p < c.hi);
      if (b) {
        b.n++;
        b.pred += p;
        b.obs += i === r.out ? 1 : 0;
      }
    });
  for (const b of calib)
    if (b.n) {
      b.pred /= b.n;
      b.obs /= b.n;
    }
  return {
    n,
    hit: n ? rows.filter((r) => r.hit).length / n : 0,
    brier: n ? rows.reduce((s, r) => s + r.brier, 0) / n : 0,
    over: n ? rows.filter((r) => r.overHit).length / n : 0,
    calib,
  };
}
