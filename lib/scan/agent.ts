// Scanner IA, conversational agent: turns the computed report into a personal verdict.
// Claude receives ONLY the facts computed by our engines and may not add any number,
// injury or news. Without AI (or if the call fails) a written template says the same.

import { aiEnabled, anthropic, BETAS, LANG_NAME, MODEL } from "../ai";
import type { Locale } from "../locale";
import type { ScanReport } from "./analyze";

const RISK_FR = { low: "faible", moderate: "modéré", high: "élevé", insufficient: "données insuffisantes" };
const RISK_EN = { low: "low", moderate: "moderate", high: "high", insufficient: "not enough data" };
const pc = (p: number) => (p < 0.001 ? "< 0,1" : p < 0.1 ? (p * 100).toFixed(1).replace(".", ",") : String(Math.round(p * 100)));
const NUM_FR = ["zéro", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"];

const matchOf = (r: ScanReport, i: number) => {
  const l = r.legs[i];
  return l.home && l.away ? `${l.home.name} – ${l.away.name}` : l.raw;
};

export function templateVerdict(r: ScanReport, locale: Locale): string {
  const fav = r.legs.filter((l) => l.risk === "low").length;
  const w = r.weakest != null ? r.legs[r.weakest] : null;
  const s = r.strongest != null ? r.legs[r.strongest] : null;
  if (locale !== "fr") {
    const parts = [`Your coupon has ${r.n} selection${r.n > 1 ? "s" : ""}. ${fav} show${fav === 1 ? "s" : ""} relatively favourable statistical indicators.`];
    if (r.p != null) parts.push(r.complete ? `Computed together (linked bets on the same match included), the model gives it about ${pc(r.p)}% to come in: ${RISK_EN[r.risk]} risk.` : `The selections we could analyse give at most ${pc(r.p)}%; the others can't be measured.`);
    else parts.push("We don't have enough data to put a reliable figure on the whole coupon.");
    if (w && w.p != null) parts.push(`The main risk factor is ${matchOf(r, w.index)}, on “${w.label}” (${pc(w.p)}% according to the model).`);
    if (s && s.p != null && s !== w) parts.push(`The most solid selection is “${s.label}” (${pc(s.p)}%).`);
    parts.push("Here is what we found and the alternatives you can look at. These are model estimates, never certainties.");
    return parts.join(" ");
  }
  const n = NUM_FR[r.n] ?? String(r.n);
  const f = NUM_FR[fav] ?? String(fav);
  const parts = [`Ton combiné comporte ${n} sélection${r.n > 1 ? "s" : ""}. ${fav === 0 ? "Aucune ne présente" : fav === 1 ? "Une présente" : `${f[0].toUpperCase()}${f.slice(1)} présentent`} des indicateurs statistiques relativement favorables.`];
  if (r.p != null)
    parts.push(
      r.complete
        ? `Calculé dans son ensemble (en tenant compte des paris liés sur un même match), le modèle lui donne environ ${pc(r.p)} % de chances de passer : risque ${RISK_FR[r.risk]}.`
        : `Les sélections que nous avons pu analyser donnent au mieux ${pc(r.p)} % ; les autres ne peuvent pas être mesurées.`,
    );
  else parts.push("Nous n'avons pas assez de données pour chiffrer le coupon de façon fiable.");
  if (w && w.p != null) parts.push(`Le principal facteur de risque de ton coupon se situe sur ${matchOf(r, w.index)}, avec « ${w.label} » (${pc(w.p)} % selon le modèle).`);
  if (s && s.p != null && s !== w) parts.push(`La sélection la plus solide est « ${s.label} » (${pc(s.p)} %).`);
  parts.push("Voici les éléments que nous avons identifiés et les alternatives que tu peux examiner. Ce sont des estimations du modèle, jamais des certitudes.");
  return parts.join(" ");
}

/** Only computed facts go to the model. */
export function verdictFacts(r: ScanReport) {
  const p = (x: number | null) => (x == null ? null : +(x * 100).toFixed(1));
  return {
    selections: r.n,
    analysed: r.analysed,
    combo_chance_pct: p(r.p),
    combo_chance_is_upper_bound: !r.complete,
    naive_product_pct: p(r.naiveP),
    combo_risk: r.risk,
    total_odds: r.totalOdds,
    bookmaker_implied_pct: p(r.impliedCombo),
    weakest: r.weakest != null ? r.legs[r.weakest].label : null,
    strongest: r.strongest != null ? r.legs[r.strongest].label : null,
    legs: r.legs.map((l) => ({
      match: l.home && l.away ? `${l.home.name} – ${l.away.name}` : l.raw,
      bet: l.label,
      odds: l.odds,
      model_pct: p(l.p),
      bookmaker_implied_pct: p(l.implied),
      risk: l.risk,
      data_reliability: l.reliability,
      not_analysable_because: l.why,
      favourable: l.pros,
      unfavourable: l.cons,
      alternatives: l.alternatives.map((a) => ({ bet: a.label, model_pct: p(a.p), coupon_pct_after_change: p(a.comboP) })),
    })),
    risk_factors: r.factors,
    limitations: r.limitations,
    versions: r.variants.map((v) => ({ profile: v.profile, chance_pct: p(v.p), risk: v.risk })),
  };
}

export async function verdict(r: ScanReport, locale: Locale): Promise<{ text: string; source: "claude" | "template" }> {
  const fallback = { text: templateVerdict(r, locale), source: "template" as const };
  if (!aiEnabled()) return fallback;
  try {
    const res = await anthropic().beta.messages.create(
      {
        model: MODEL,
        max_tokens: 3000,
        betas: BETAS,
        fallbacks: "default",
        output_config: { effort: "low" },
        system: `You are PredictFoot's betting-slip analyst. Reply in ${LANG_NAME[locale]}${locale === "fr" ? ", using 'tu'" : ""}.
- Use ONLY the facts given. Never invent statistics, injuries, line-ups or news, and never round a number differently from the facts.
- Percentages are model estimates, never certainties. Never call a bet sure, never suggest a stake.
- If the combo chance is an upper bound or missing, say so plainly.
- Plain text, no markdown, no lists, no emojis, 90-160 words, warm and direct, like a sharp friend.`,
        messages: [
          {
            role: "user",
            content: `Write the verdict on this coupon: how many selections and how many look favourable, the overall chance and risk (if the naive product differs much from the combo chance, say the linked bets were computed together), where the main risk is and why (using the favourable/unfavourable facts), then point to the alternatives. Keep bet labels exactly as given.

Facts:
${JSON.stringify(verdictFacts(r))}`,
          },
        ],
      },
      { timeout: 40_000 },
    );
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return res.stop_reason === "refusal" || !text ? fallback : { text, source: "claude" };
  } catch (err) {
    console.error("[scan] verdict failed:", err instanceof Error ? err.message : err);
    return fallback;
  }
}
