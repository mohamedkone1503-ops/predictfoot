// Server side of "Analyse mon combiné" and of the assistant's tools: loads each match,
// scores the user's legs with our model and returns labelled results.
import { provider } from "./data";
import { checkCombo, marginKeep, type CheckLeg, type CheckMatch, type CheckResult } from "./comboCheck";
import { LEG_KEYS, type LegKey } from "./combos";
import type { Prediction } from "./engine";
import { translate, type Locale } from "./i18n";
import { matchProps, type PlayerProp } from "./props";
import { predictFor } from "./service";
import { matchKey } from "./account";
import type { Team } from "./types";

export { MAX_LEGS } from "./comboCheck";

export interface LegInput {
  team1Id: string;
  team2Id: string;
  key?: string; // a market (LegKey)
  scorer?: string; // or a player's name
}

/** The same bet seen from the other side, for a user who listed the away team first. */
const FLIP: Partial<Record<LegKey, LegKey>> = { "1": "2", "2": "1", "1X": "X2", X2: "1X", hScores: "aScores", aScores: "hScores", hCS: "aCS", aCS: "hCS", h2plus: "a2plus", a2plus: "h2plus" };
export const flipKey = (k: LegKey): LegKey => FLIP[k] ?? k;

export const isLegKey = (k: unknown): k is LegKey => typeof k === "string" && (LEG_KEYS as string[]).includes(k);

/** Top scorers of a match, from season player stats, when the data source has them. */
export async function scorersFor(P: Prediction): Promise<PlayerProp[] | null> {
  const p = provider();
  if (!p.getTeamSeason) return null;
  const [h, a] = await Promise.all([p.getTeamSeason(P.home.id).catch(() => null), p.getTeamSeason(P.away.id).catch(() => null)]);
  return h && a ? matchProps(h, a, P.lh, P.la).scorers : null;
}

export interface CheckedMatch {
  id: string;
  home: Team;
  away: Team;
  date: string | null;
  P: Prediction;
}

export interface LabelledCheck extends Omit<CheckResult, "legs" | "weakest" | "swap" | "shorter"> {
  matches: Omit<CheckedMatch, "P">[];
  legs: { match: string; label: string; p: number; leg: CheckLeg }[];
  weakest: { match: string; label: string; p: number } | null;
  swap: { match: string; from: string; to: string | null; toKey: LegKey | null; p: number } | null;
  shorter: { dropped: { match: string; label: string; p: number }[]; p: number; legs: number } | null;
  /** Share of the stake given back on average at typical bookmaker odds (margins multiply). */
  keep: number;
}

export function legLabel(leg: CheckLeg, P: Prediction, locale: Locale) {
  if (leg.kind === "scorer") return translate(locale, "cc_scorer", { n: leg.name });
  return translate(locale, `cb_${leg.key}`, { h: P.home.name, a: P.away.name });
}

/** Scores a combo. Throws "unknown_match" or "unknown_scorer" when an input can't be resolved. */
export async function checkLegs(inputs: LegInput[], locale: Locale): Promise<{ result: LabelledCheck; byId: Map<string, CheckedMatch> }> {
  const byId = new Map<string, CheckedMatch>();
  const scorers = new Map<string, PlayerProp[] | null>();
  const groups = new Map<string, CheckLeg[]>();
  const flipped = new WeakSet<CheckLeg>();
  for (const l of inputs) {
    const id = matchKey(l.team1Id, l.team2Id);
    if (!byId.has(id)) {
      const P = await predictFor(l.team1Id, l.team2Id);
      if (!P) throw new Error("unknown_match");
      byId.set(id, { id, home: P.home, away: P.away, date: P.fixture?.date ?? null, P });
    }
    const m = byId.get(id)!;
    let leg: CheckLeg;
    if (l.scorer) {
      if (!scorers.has(id)) scorers.set(id, await scorersFor(m.P));
      const want = l.scorer.trim().toLowerCase();
      const hit = scorers.get(id)?.find((s) => s.name.toLowerCase() === want) ?? scorers.get(id)?.find((s) => s.name.toLowerCase().includes(want));
      if (!hit) throw new Error("unknown_scorer");
      leg = { kind: "scorer", name: hit.name, p: hit.anytime };
    } else if (isLegKey(l.key)) {
      // "1" means the first team the user picked; our model's home side may be the other one.
      const flip = l.team1Id !== m.P.home.id;
      leg = { kind: "market", key: flip ? flipKey(l.key) : l.key };
      if (flip) flipped.add(leg);
    } else continue;
    const list = groups.get(id) ?? [];
    // The same leg twice adds nothing.
    if (!list.some((x) => JSON.stringify(x) === JSON.stringify(leg))) list.push(leg);
    groups.set(id, list);
  }
  const matches: CheckMatch[] = [...groups].map(([id, legs]) => ({ id, lh: byId.get(id)!.P.lh, la: byId.get(id)!.P.la, legs }));
  const r = checkCombo(matches);
  const lab = (match: string, leg: CheckLeg) => legLabel(leg, byId.get(match)!.P, locale);
  return {
    byId,
    result: {
      p: r.p,
      fair: r.fair,
      tier: r.tier,
      score: r.score,
      matches: [...byId.values()].filter((m) => groups.has(m.id)).map(({ P: _P, ...m }) => m),
      legs: r.legs.map((l) => ({ match: l.match, label: lab(l.match, l.leg), p: l.p, leg: l.leg })),
      weakest: r.weakest ? { match: r.weakest.match, label: lab(r.weakest.match, r.weakest.leg), p: r.weakest.p } : null,
      swap: r.swap
        ? {
            match: r.swap.match,
            from: lab(r.swap.match, r.swap.from),
            to: r.swap.to ? lab(r.swap.match, r.swap.to) : null,
            // Given back in the user's own orientation, so the page can apply it.
            toKey: r.swap.to?.kind === "market" ? (flipped.has(r.swap.from) ? flipKey(r.swap.to.key) : r.swap.to.key) : null,
            p: r.swap.p,
          }
        : null,
      shorter: r.shorter ? { dropped: r.shorter.dropped.map((d) => ({ match: d.match, label: lab(d.match, d.leg), p: d.p })), p: r.shorter.p, legs: r.shorter.legs } : null,
      keep: marginKeep(r.legs.length),
    },
  };
}
