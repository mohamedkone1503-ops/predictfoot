// Scanner IA, recommendations: safer alternatives for the risky selections and three
// versions of the coupon (prudente, équilibrée, audacieuse). Every probability comes from
// the model's score grid; every alternative must also hold on real past matches.
// Pure functions, so they can be tested without any API.

import { matchChance, type CheckLeg } from "../comboCheck.ts";
import { jointChance, type LegKey } from "../combos.ts";
import { comboRisk, type Risk } from "./risk.ts";
import { rate, type Record as Rec } from "./stats.ts";

export interface RecMatch {
  id: string;
  lh: number;
  la: number;
  /** The bet's real record on both teams' last 10 matches. */
  record(key: LegKey): Rec;
}

export interface RecLeg {
  index: number; // position on the coupon
  match: string;
  leg: CheckLeg | null; // null: not analysable
  p: number | null;
  risk: Risk;
}

/** Safer bets in the same spirit, best first (double chance, goals lines, both teams score...). */
export const SAFER_ALTS: Record<LegKey, LegKey[]> = {
  "1": ["1X", "hScores", "o15"],
  "2": ["X2", "aScores", "o15"],
  X: ["1X", "X2", "u35"],
  "1X": ["u35", "o15"],
  X2: ["u35", "o15"],
  h2plus: ["1", "1X"],
  a2plus: ["2", "X2"],
  o35: ["o25", "o15"],
  o25: ["o15", "bttsY"],
  o15: ["hScores", "aScores"],
  u25: ["u35", "bttsN"],
  u35: ["bttsN"],
  bttsY: ["o15", "o25"],
  bttsN: ["u35", "u25"],
  hScores: ["o15", "1X"],
  aScores: ["o15", "X2"],
  hCS: ["1X", "bttsN"],
  aCS: ["X2", "bttsN"],
};

/** A bolder bet in the same spirit (for the "audacieuse" version). */
export const BOLDER: Partial<Record<LegKey, LegKey>> = { "1X": "1", X2: "2", "1": "h2plus", "2": "a2plus", o15: "o25", o25: "o35", u35: "u25", bttsN: "u25" };

/** An alternative counts only if it beats the original by this much... */
export const MIN_GAIN = 0.05;
/** ...and won at least this often on at least VERIFY_MIN_N real past matches. */
export const VERIFY_RATE = 0.5;
export const VERIFY_MIN_N = 6;

export interface Alternative {
  key: LegKey;
  p: number;
  fair: number;
  record: Rec;
  comboP: number | null; // the whole coupon's chance with this change
}

const verified = (r: Rec) => r.n >= VERIFY_MIN_N && (rate(r) ?? 0) >= VERIFY_RATE;

/** Chance of a list of legs, scored with correlation inside each match. */
export function comboChance(legs: { match: string; leg: CheckLeg }[], matches: Map<string, RecMatch>): number {
  const groups = new Map<string, CheckLeg[]>();
  for (const l of legs) groups.set(l.match, [...(groups.get(l.match) ?? []), l.leg]);
  let p = 1;
  for (const [id, ls] of groups) {
    const m = matches.get(id)!;
    p *= matchChance({ lh: m.lh, la: m.la, legs: ls });
  }
  return p;
}

const analysable = (legs: RecLeg[]) => legs.filter((l): l is RecLeg & { leg: CheckLeg; p: number } => l.leg !== null && l.p !== null);

/** Up to two safer alternatives for one selection, each checked on real past matches. */
export function alternativesFor(target: RecLeg, legs: RecLeg[], matches: Map<string, RecMatch>): Alternative[] {
  if (!target.leg || target.leg.kind !== "market" || target.p == null) return [];
  const m = matches.get(target.match)!;
  const others = analysable(legs).filter((l) => l !== target);
  const taken = new Set(others.filter((l) => l.match === target.match && l.leg.kind === "market").map((l) => (l.leg as { key: LegKey }).key));
  const complete = analysable(legs).length === legs.length;
  const out: Alternative[] = [];
  for (const key of SAFER_ALTS[target.leg.key]) {
    if (taken.has(key)) continue;
    const p = jointChance(m.lh, m.la, [key]);
    if (p < target.p + MIN_GAIN) continue;
    const record = m.record(key);
    if (!verified(record)) continue;
    const swapped = [...others.map((l) => ({ match: l.match, leg: l.leg })), { match: target.match, leg: { kind: "market", key } as CheckLeg }];
    out.push({ key, p, fair: 1 / p, record, comboP: complete ? comboChance(swapped, matches) : null });
    if (out.length === 2) break;
  }
  return out;
}

export type Profile = "prudent" | "balanced" | "bold";

export interface VariantLeg {
  index: number;
  match: string;
  leg: CheckLeg;
  p: number;
  changed: boolean;
}

export interface Variant {
  profile: Profile;
  legs: VariantLeg[];
  p: number;
  fair: number;
  risk: Risk;
  /** Selections left out because they can't be analysed. */
  skipped: number;
}

/**
 * Three versions of the coupon, on the same matches:
 * - prudente: each market selection replaced by its safest verified alternative when that is safer;
 * - équilibrée: only the high-risk selections (after the risk engine's adjustments) are replaced (by their best verified alternative);
 * - audacieuse: the safe selections (65 %+) are made bolder when the bolder bet stays at 50 %+
 *   and is verified on real matches; the others are kept.
 * Selections that can't be analysed are left out and counted in `skipped`.
 */
export function variants(legs: RecLeg[], matches: Map<string, RecMatch>): Variant[] {
  const ok = analysable(legs);
  const skipped = legs.length - ok.length;
  if (!ok.length) return [];
  const build = (profile: Profile, pick: (l: (typeof ok)[number]) => CheckLeg): Variant | null => {
    const seen = new Set<string>();
    const vl: VariantLeg[] = [];
    for (const l of ok) {
      const leg = pick(l);
      const sig = l.match + JSON.stringify(leg);
      if (seen.has(sig)) continue; // two selections that became the same bet
      seen.add(sig);
      const m = matches.get(l.match)!;
      vl.push({ index: l.index, match: l.match, leg, p: leg.kind === "market" ? jointChance(m.lh, m.la, [leg.key]) : l.p, changed: JSON.stringify(leg) !== JSON.stringify(l.leg) });
    }
    const p = comboChance(vl, matches);
    return { profile, legs: vl, p, fair: 1 / p, risk: comboRisk(p, true), skipped };
  };
  const safest = (l: (typeof ok)[number]): CheckLeg => {
    const alts = alternativesFor(l, legs, matches);
    const best = alts.sort((a, b) => b.p - a.p)[0];
    return best ? { kind: "market", key: best.key } : l.leg;
  };
  const prudent = build("prudent", safest);
  const balanced = build("balanced", (l) => (l.risk === "high" ? safest(l) : l.leg));
  const bold = build("bold", (l) => {
    if (l.leg.kind !== "market" || l.p < 0.65) return l.leg;
    const k = BOLDER[l.leg.key];
    if (!k) return l.leg;
    const m = matches.get(l.match)!;
    const taken = ok.some((o) => o !== l && o.match === l.match && o.leg.kind === "market" && o.leg.key === k);
    return !taken && jointChance(m.lh, m.la, [k]) >= 0.5 && verified(m.record(k)) ? { kind: "market", key: k } : l.leg;
  });
  return [prudent, balanced, bold].filter((v): v is Variant => v !== null);
}
