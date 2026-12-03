// Matches to watch today: our statistical engine flags the matches of the day that stand
// out (prolific attacks, strong goal trends, leaky defences, a model far from the market).
// Pure functions, computed once a day on the server and shared by every visitor. No AI.
import { scoreMatrix } from "./engine.ts";

/** A team's recent record: goals scored and conceded per match over its last played matches. */
export interface Recent {
  n: number;
  gf: number;
  ga: number;
}

export interface WatchMatch {
  id: string;
  lh: number; // expected home goals (model)
  la: number; // expected away goals (model)
  home: Recent;
  away: Recent;
  /** Bookmaker 1X2 odds, when the data source has them. */
  odds?: [number, number, number] | null;
}

export type WatchKind = "attack" | "goals" | "tight" | "leaky" | "value";

export interface WatchTag {
  kind: WatchKind;
  side?: "home" | "away";
  /** attack/leaky: goals per match; goals/tight: probability; value: model minus market (0-1). */
  value: number;
  /** value only: the outcome (0 home, 1 draw, 2 away), the model's and the market's chance. */
  pick?: 0 | 1 | 2;
  model?: number;
  market?: number;
}

export const WATCH = {
  minGames: 4, // a team record counts from 4 played matches
  attack: 2.0, // goals scored per match
  leaky: 1.8, // goals conceded per match
  goals: 0.62, // chance of 3 goals or more
  tight: 0.6, // chance of 2 goals or fewer
  value: 0.08, // model chance above the market's, in points
  maxOdds: 6, // ignore long shots for the value tag
};

/** Market chances from 1X2 odds, without the bookmaker's margin. */
export function impliedProbs(odds: [number, number, number]): [number, number, number] | null {
  if (odds.some((o) => !(o > 1))) return null;
  const raw = odds.map((o) => 1 / o);
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / sum) as [number, number, number];
}

/** Why this match stands out today, strongest reason first. Empty when it does not. */
export function watchTags(m: WatchMatch): WatchTag[] {
  const tags: WatchTag[] = [];
  const M = scoreMatrix(m.lh, m.la);
  for (const side of ["home", "away"] as const) {
    const r = m[side];
    if (r.n < WATCH.minGames) continue;
    if (r.gf >= WATCH.attack) tags.push({ kind: "attack", side, value: r.gf });
    if (r.ga >= WATCH.leaky) tags.push({ kind: "leaky", side, value: r.ga });
  }
  const over = M.over["2.5"];
  if (over >= WATCH.goals) tags.push({ kind: "goals", value: over });
  else if (1 - over >= WATCH.tight) tags.push({ kind: "tight", value: 1 - over });
  const market = m.odds ? impliedProbs(m.odds) : null;
  if (market && m.odds) {
    const model = [M.pH, M.pD, M.pA];
    let best: WatchTag | null = null;
    for (const i of [0, 1, 2] as const) {
      const gap = model[i] - market[i];
      if (gap >= WATCH.value && m.odds[i] <= WATCH.maxOdds && (!best || gap > best.value)) best = { kind: "value", value: gap, pick: i, model: model[i], market: market[i] };
    }
    if (best) tags.push(best);
  }
  return tags.sort((a, b) => strength(b) - strength(a));
}

/** How far past its threshold a tag is, so different tags can be ranked together. */
function strength(t: WatchTag): number {
  switch (t.kind) {
    case "attack": return t.value / WATCH.attack;
    case "leaky": return t.value / WATCH.leaky;
    case "goals": return t.value / WATCH.goals;
    case "tight": return t.value / WATCH.tight;
    case "value": return 1 + t.value / WATCH.value / 2; // the rarest signal ranks first
  }
}

/** The matches that stand out, most remarkable first: more reasons, then stronger ones. */
export function pickWatch<T extends WatchMatch>(matches: T[], limit = 12): (T & { tags: WatchTag[] })[] {
  return matches
    .map((m) => ({ ...m, tags: watchTags(m) }))
    .filter((m) => m.tags.length > 0)
    .map((m) => ({ m, score: m.tags.reduce((s, t) => s + strength(t), 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.m);
}

/** Goals per match over a team's last `n` played matches in `fixtures`. */
export function recentRecord(teamId: string, fixtures: { homeId: string; awayId: string; hs: number | null; as: number | null; date: string }[], n = 6): Recent {
  const ps = fixtures
    .filter((f) => f.hs != null && f.as != null && (f.homeId === teamId || f.awayId === teamId))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, n);
  let gf = 0;
  let ga = 0;
  for (const f of ps) {
    const home = f.homeId === teamId;
    gf += home ? f.hs! : f.as!;
    ga += home ? f.as! : f.hs!;
  }
  return { n: ps.length, gf: ps.length ? gf / ps.length : 0, ga: ps.length ? ga / ps.length : 0 };
}
