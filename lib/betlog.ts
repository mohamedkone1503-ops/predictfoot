// Bet log ("carnet de paris"): the user's own bets, their real results and a monthly
// budget with alerts. Pure functions, shared by the page and the server, and tested.

export type BetStatus = "pending" | "won" | "lost" | "void";
export type Currency = "EUR" | "XOF";

export interface Bet {
  id: string;
  placed_on: string; // YYYY-MM-DD
  label: string;
  stake: number;
  odds: number;
  status: BetStatus;
  bookmaker?: string | null;
}

export interface BetStats {
  count: number;
  settled: number;
  won: number;
  pending: number;
  staked: number; // settled bets only
  returned: number;
  profit: number;
  roi: number | null; // profit / staked
  winRate: number | null;
  monthStaked: number; // every bet placed this month, settled or not
  monthProfit: number;
  pendingStake: number;
}

export const BUDGET_WARN = 0.8;

const returnOf = (b: Bet) => (b.status === "won" ? b.stake * b.odds : b.status === "void" ? b.stake : 0);

/** Results over all bets, plus this month's spend for the budget. `month` is "YYYY-MM". */
export function betStats(bets: Bet[], month: string): BetStats {
  const settled = bets.filter((b) => b.status !== "pending");
  const staked = settled.reduce((s, b) => s + b.stake, 0);
  const returned = settled.reduce((s, b) => s + returnOf(b), 0);
  const decided = settled.filter((b) => b.status !== "void");
  const inMonth = bets.filter((b) => b.placed_on.startsWith(month));
  return {
    count: bets.length,
    settled: settled.length,
    won: decided.filter((b) => b.status === "won").length,
    pending: bets.length - settled.length,
    staked,
    returned,
    profit: returned - staked,
    roi: staked > 0 ? (returned - staked) / staked : null,
    winRate: decided.length ? decided.filter((b) => b.status === "won").length / decided.length : null,
    monthStaked: inMonth.reduce((s, b) => s + b.stake, 0),
    monthProfit: inMonth.filter((b) => b.status !== "pending").reduce((s, b) => s + returnOf(b) - b.stake, 0),
    pendingStake: bets.filter((b) => b.status === "pending").reduce((s, b) => s + b.stake, 0),
  };
}

export type BudgetLevel = "none" | "ok" | "warn" | "over";

/** Where this month's spend stands against the budget (warn from 80 %). */
export function budgetLevel(spent: number, budget: number | null | undefined): BudgetLevel {
  if (!budget || budget <= 0) return "none";
  if (spent >= budget) return "over";
  if (spent >= budget * BUDGET_WARN) return "warn";
  return "ok";
}

/** The level a new stake would bring, so the page can warn before it is added. */
export const levelAfter = (spent: number, stake: number, budget: number | null | undefined) => budgetLevel(spent + stake, budget);

export const parisMonth = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(d);
export const parisDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));

export interface ParsedCoupon {
  label: string;
  stake: number | null;
  odds: number | null;
  legs: string[];
}

/**
 * Reads a pasted bet slip without AI: the total odds ("cote totale", "total odds"),
 * the stake ("mise", "stake") and the lines that look like selections.
 * Good enough for most slips; the server uses Claude when it is available.
 */
export function parseCoupon(text: string): ParsedCoupon {
  const t = text.replace(/\r/g, "");
  const grab = (re: RegExp) => {
    const m = t.match(re);
    return m ? num(m[1]) : null;
  };
  let odds = grab(/(?:cote\s*(?:totale|combin[ée]e|globale)?|total\s*odds|odds|cuota\s*total)\s*[:=]?\s*@?\s*(\d+(?:[.,]\d+)?)/i);
  const stake = grab(/(?:mise(?:\s*totale)?|stake|apuesta|montant)\s*[:=]?\s*(?:€|fcfa|xof|cfa)?\s*(\d[\d\s]*(?:[.,]\d+)?)/i);
  const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
  const legs = lines.filter((l) => /\s(?:-|–|vs\.?|v)\s/i.test(l) && !/mise|stake|cote totale|total/i.test(l)).slice(0, 20);
  if (!odds) {
    // No total given: multiply the selection odds ("@ 1.85" or a number at the end of a line).
    const per = lines.map((l) => l.match(/(?:@|\s)(\d{1,2}[.,]\d{1,2})\s*$/)).filter(Boolean).map((m) => num(m![1])).filter((x) => x > 1 && x < 100);
    if (per.length) odds = +per.reduce((p, x) => p * x, 1).toFixed(2);
  }
  const label = legs.length ? (legs.length === 1 ? legs[0] : `Combiné ${legs.length} sélections : ${legs.join(" · ")}`) : lines[0] ?? "";
  return { label: label.slice(0, 300), stake: stake && stake > 0 ? stake : null, odds: odds && odds >= 1 ? odds : null, legs };
}

export function money(x: number, cur: Currency, locale = "fr-FR") {
  return new Intl.NumberFormat(locale, { style: "currency", currency: cur, maximumFractionDigits: cur === "XOF" ? 0 : 2 }).format(x);
}

/**
 * A short, factual summary of a bettor's own log for the assistant (counts, results, usual stake and
 * odds, budget, open bets). Only from the user's own bets; null when the log is empty.
 */
export function bettorSummary(bets: Bet[], budget: number | null, cur: Currency, month = parisMonth()): string | null {
  if (!bets.length) return null;
  const s = betStats(bets, month);
  const med = (xs: number[]) => {
    const v = [...xs].sort((a, b) => a - b);
    return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0;
  };
  const unit = cur === "XOF" ? "FCFA" : "EUR";
  const combos = bets.filter((b) => /^(combin|combo)/i.test(b.label)).length;
  const parts = [
    `${s.count} bets noted (${combos} combos)`,
    s.winRate !== null ? `win rate ${Math.round(s.winRate * 100)}% over ${s.settled} settled` : null,
    s.roi !== null ? `ROI ${Math.round(s.roi * 100)}%, balance ${Math.round(s.profit)} ${unit}` : null,
    `usual stake ${Math.round(med(bets.map((b) => b.stake)))} ${unit}, usual odds ${med(bets.map((b) => b.odds)).toFixed(2)}`,
    budget ? `monthly budget ${Math.round(budget)} ${unit}, ${Math.round(s.monthStaked)} already staked this month` : null,
    s.pending ? `open bets: ${bets.filter((b) => b.status === "pending").slice(0, 3).map((b) => b.label.slice(0, 80)).join(" | ")}` : null,
  ];
  return parts.filter(Boolean).join("; ") + ".";
}
