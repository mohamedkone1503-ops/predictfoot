// Scanner IA, risk engine. The rules are fixed, written here and shown to the user
// ("Comment on classe le risque"). The AI never decides a risk level.
//
// A SELECTION
//   1. "Données insuffisantes" when the market is not covered by our model, the match
//      can't be found, or one of the teams has fewer than MIN_MATCHES played matches
//      in our data.
//   2. Otherwise, from the model's probability p:
//        p >= 65 %  -> risque faible
//        45-65 %    -> risque modéré
//        p < 45 %   -> risque élevé
//   3. One level higher (never above "élevé") when either:
//        - the data is fragile: a team has fewer than FRAGILE_MATCHES played matches;
//        - signals disagree: the bet's real record on both teams' last 10 matches is more
//          than DISAGREE points away from the model (and at least 8 matches are known).
//
// THE COMBO
//   The probability is computed by the combo engine (lib/comboCheck): legs of one match
//   are scored together on the score grid (they are correlated), different matches are
//   independent. Then:
//        p >= 50 %  -> risque faible
//        25-50 %    -> risque modéré
//        p < 25 %   -> risque élevé
//   When some legs can't be analysed, the probability of the other legs is an upper bound
//   (adding a leg can only lower a combo's chance): if that bound is already under 25 %
//   the combo is "élevé", otherwise "données insuffisantes".

export type Risk = "low" | "moderate" | "high" | "insufficient";

export const RULES = {
  low: 0.65,
  moderate: 0.45,
  comboLow: 0.5,
  comboModerate: 0.25,
  MIN_MATCHES: 5,
  FRAGILE_MATCHES: 8,
  DISAGREE: 0.25,
  DISAGREE_MIN_N: 8,
} as const;

export type Reliability = "good" | "fair" | "poor";

export interface LegRiskInput {
  p: number | null; // null: market not covered or match not found
  sample: number; // fewest played matches of the two teams in our data
  recent: { hits: number; n: number } | null; // bet's record on both teams' last 10 matches
}

export interface LegRisk {
  risk: Risk;
  base: Risk;
  /** Why the level was raised. */
  raised: ("fragile" | "disagree")[];
  reliability: Reliability;
}

const UP: Record<Risk, Risk> = { low: "moderate", moderate: "high", high: "high", insufficient: "insufficient" };

export function reliabilityOf(sample: number): Reliability {
  if (sample >= 12) return "good";
  if (sample >= RULES.FRAGILE_MATCHES) return "fair";
  return "poor";
}

export function baseRisk(p: number): Risk {
  if (p >= RULES.low) return "low";
  if (p >= RULES.moderate) return "moderate";
  return "high";
}

export function legRisk({ p, sample, recent }: LegRiskInput): LegRisk {
  const reliability = reliabilityOf(sample);
  if (p == null || sample < RULES.MIN_MATCHES) return { risk: "insufficient", base: "insufficient", raised: [], reliability: "poor" };
  const base = baseRisk(p);
  const raised: LegRisk["raised"] = [];
  if (sample < RULES.FRAGILE_MATCHES) raised.push("fragile");
  if (recent && recent.n >= RULES.DISAGREE_MIN_N && Math.abs(recent.hits / recent.n - p) > RULES.DISAGREE) raised.push("disagree");
  // Two reasons still raise by one level only: the rules stay easy to read.
  return { risk: raised.length ? UP[base] : base, base, raised, reliability };
}

export function comboRisk(p: number | null, complete: boolean): Risk {
  if (p == null) return "insufficient";
  if (!complete) return p < RULES.comboModerate ? "high" : "insufficient";
  if (p >= RULES.comboLow) return "low";
  if (p >= RULES.comboModerate) return "moderate";
  return "high";
}

/** Probability implied by a bookmaker's odds (margin included). */
export const implied = (odds: number | null | undefined) => (odds && odds > 1 ? 1 / odds : null);

/** Model minus market, in probability points. Positive: our model sees it more likely than the price says. */
export const edgeOf = (p: number | null, odds: number | null | undefined) => {
  const q = implied(odds);
  return p != null && q != null ? p - q : null;
};

export const RISK_ORDER: Record<Risk, number> = { low: 0, moderate: 1, high: 2, insufficient: 3 };
