// Value bets: a bookmaker price that pays more than the real chance of the outcome deserves.
// Our model gives PSG 50% -> the fair price is 2.00. A bookmaker paying 2.40 is "value":
// 0.50 x 2.40 = 1.20, so +20%. Pure functions, no AI: the numbers come from the
// statistical engine and from bookmaker odds (API-Football), nothing is ever made up.
import { scoreMatrix } from "./engine.ts";

/** One market's price across the bookmakers that publish it. */
export interface Quote {
  /** Median price across bookmakers ("market average"): the value is measured on it. */
  avg: number;
  /** Highest price found, and the bookmaker paying it. */
  best: number;
  book: string;
  /** How many bookmakers priced it. */
  n: number;
}

/** Market keys: 1X2, total goals, both teams score, anytime scorer (`sc:<player>`). */
export const MAIN_MARKETS = ["1", "N", "2", "o15", "u15", "o25", "u25", "o35", "u35", "btts_y", "btts_n"] as const;
export type MainMarket = (typeof MAIN_MARKETS)[number];

/** Every price we have for one match. */
export interface MatchQuotes {
  /** API-Football fixture number, used to settle the bet once the match is over. */
  af: number;
  markets: Partial<Record<MainMarket, Quote>>;
  /** Anytime goalscorer prices, by the bookmakers' player name. */
  scorers: Record<string, Quote>;
}

export type Level = "strong" | "good" | "light";

export interface ValueBet {
  market: string; // MainMarket or `sc:<player>`
  /** Our model's chance. */
  p: number;
  quote: Quote;
  /** Fair price according to the model: 1 / p. */
  fair: number;
  /** p x market price - 1: +0.20 means the price pays 20% more than it should. */
  value: number;
  /** Advised stake, share of the bankroll (0.01 = 1%). */
  stake: number;
  level: Level;
  /** How much we trust the model on this match, 0.5 to 1 (data available). */
  conf: number;
}

export const VALUE = {
  min: 0.05, // below +5%, the bookmaker's margin and model error eat the edge
  max: 0.6, // above +60%, the model is more likely wrong than the bookmakers
  minScorer: 0.1, // scorer prices are cruder on both sides: ask for more
  minP: 0.12,
  minOdds: 1.3,
  maxOdds: 7,
  maxScorerOdds: 8,
  strong: 0.15,
  good: 0.08,
  kelly: 0.25, // a quarter of the Kelly stake
  modelWeight: 0.5, // the stake trusts the model half and the market half
  cap: 0.03, // never more than 3% of the bankroll on one bet
  capScorer: 0.01,
};

export const levelOf = (value: number): Level => (value >= VALUE.strong ? "strong" : value >= VALUE.good ? "good" : "light");

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Builds a Quote from one price per bookmaker. */
export function quoteOf(prices: { book: string; odd: number }[]): Quote | null {
  const ok = prices.filter((x) => Number.isFinite(x.odd) && x.odd > 1);
  if (!ok.length) return null;
  const top = ok.reduce((a, b) => (b.odd > a.odd ? b : a));
  return { avg: +median(ok.map((x) => x.odd)).toFixed(2), best: top.odd, book: top.book, n: ok.length };
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const OU: Record<string, MainMarket> = { "Over 1.5": "o15", "Under 1.5": "u15", "Over 2.5": "o25", "Under 2.5": "u25", "Over 3.5": "o35", "Under 3.5": "u35" };

/**
 * Reads API-Football `/odds` bookmakers into per-market quotes. Bets are found by name
 * (with their usual id as a fallback): Match Winner, Goals Over/Under, Both Teams Score,
 * Anytime Goal Scorer.
 */
export function parseBookmakers(af: number, bookmakers: Json[]): MatchQuotes {
  const main = new Map<MainMarket, { book: string; odd: number }[]>();
  const sc = new Map<string, { book: string; odd: number }[]>();
  const add = <K>(m: Map<K, { book: string; odd: number }[]>, k: K, book: string, odd: unknown) => {
    const o = Number(odd);
    if (!(o > 1)) return;
    const list = m.get(k) ?? [];
    if (!list.some((x) => x.book === book)) list.push({ book, odd: o });
    m.set(k, list);
  };
  for (const b of bookmakers) {
    const book = String(b.name ?? "?");
    for (const bet of (b.bets ?? []) as Json[]) {
      const name = String(bet.name ?? "");
      const values = (bet.values ?? []) as Json[];
      if (name === "Match Winner" || bet.id === 1) {
        for (const v of values) {
          const k = v.value === "Home" ? "1" : v.value === "Draw" ? "N" : v.value === "Away" ? "2" : null;
          if (k) add(main, k as MainMarket, book, v.odd);
        }
      } else if (name === "Goals Over/Under" || bet.id === 5) {
        for (const v of values) if (OU[String(v.value)]) add(main, OU[String(v.value)], book, v.odd);
      } else if (name === "Both Teams Score" || bet.id === 8) {
        for (const v of values) if (v.value === "Yes" || v.value === "No") add(main, v.value === "Yes" ? "btts_y" : "btts_n", book, v.odd);
      } else if (/^anytime goal ?scorer$/i.test(name)) {
        for (const v of values) {
          const who = String(v.value ?? "").trim();
          if (who && !/no goal ?scorer/i.test(who)) add(sc, who, book, v.odd);
        }
      }
    }
  }
  const markets: MatchQuotes["markets"] = {};
  for (const [k, list] of main) {
    const q = quoteOf(list);
    if (q) markets[k] = q;
  }
  const scorers: Record<string, Quote> = {};
  for (const [k, list] of sc) {
    const q = quoteOf(list);
    if (q) scorers[k] = q;
  }
  return { af, markets, scorers };
}

/** The model's chance for each main market, from the expected goals of both teams. */
export function modelChances(lh: number, la: number): Record<MainMarket, number> {
  const M = scoreMatrix(lh, la);
  return {
    "1": M.pH,
    N: M.pD,
    "2": M.pA,
    o15: M.over["1.5"],
    u15: 1 - M.over["1.5"],
    o25: M.over["2.5"],
    u25: 1 - M.over["2.5"],
    o35: M.over["3.5"],
    u35: 1 - M.over["3.5"],
    btts_y: M.btts,
    btts_n: 1 - M.btts,
  };
}

const PAIRS: MainMarket[][] = [["1", "N", "2"], ["o15", "u15"], ["o25", "u25"], ["o35", "u35"], ["btts_y", "btts_n"]];

/** The market's own chance for a main market, without the bookmakers' margin. */
function marketChance(k: MainMarket, q: MatchQuotes["markets"]): number | null {
  const group = PAIRS.find((g) => g.includes(k))!;
  const prices = group.map((x) => q[x]?.avg);
  if (prices.some((x) => !x)) return null;
  const raw = prices.map((x) => 1 / x!);
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw[group.indexOf(k)] / sum;
}

/**
 * Prudent Kelly stake: the model's chance is blended with the market's, then a quarter of
 * the Kelly fraction, scaled by our confidence, capped. Rounded to 0.5% of the bankroll.
 */
export function stakeOf(p: number, market: number | null, odds: number, conf: number, cap = VALUE.cap): number {
  const pm = market ?? 1 / odds / 1.06; // no pair to remove the margin from: assume ~6%
  const q = VALUE.modelWeight * p + (1 - VALUE.modelWeight) * pm;
  const kelly = (q * odds - 1) / (odds - 1);
  if (kelly <= 0) return 0;
  const s = Math.min(cap, kelly * VALUE.kelly * conf);
  return Math.max(0.005, Math.round(s * 200) / 200);
}

/** Confidence in the model from how many matches both teams have played: 0.5, 0.75 or 1. */
export const confOf = (gamesHome: number, gamesAway: number) => {
  const n = Math.min(gamesHome, gamesAway);
  return n >= 10 ? 1 : n >= 6 ? 0.75 : 0.5;
};

/** Every value bet of one match on the main markets, best first. */
export function findValues(chances: Record<MainMarket, number>, q: MatchQuotes, conf: number): ValueBet[] {
  const out: ValueBet[] = [];
  for (const k of MAIN_MARKETS) {
    const quote = q.markets[k];
    const p = chances[k];
    if (!quote || !(p >= VALUE.minP)) continue;
    const odds = quote.avg;
    if (odds < VALUE.minOdds || odds > VALUE.maxOdds) continue;
    const value = p * odds - 1;
    if (value < VALUE.min || value > VALUE.max) continue;
    const stake = stakeOf(p, marketChance(k, q.markets), odds, conf);
    if (!stake) continue;
    out.push({ market: k, p, quote, fair: 1 / p, value, stake, level: levelOf(value), conf });
  }
  // One bet per family (the strongest): "over 1.5" and "over 2.5" would say the same thing twice.
  const fam = (m: string) => (m === "1" || m === "N" || m === "2" ? "1x2" : m.startsWith("btts") ? "btts" : "goals");
  const seen = new Set<string>();
  return out.sort((a, b) => b.value - a.value).filter((v) => !seen.has(fam(v.market)) && seen.add(fam(v.market)));
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]+/g, " ").trim();

/**
 * The player of our list a bookmaker name refers to ("Kylian Mbappe" -> "K. Mbappé"):
 * same last name and same first initial, and only one such player. Null otherwise.
 */
export function matchPlayer<T extends { name: string }>(bookName: string, players: T[]): T | null {
  const b = plain(bookName).split(/\s+/);
  if (!b.length || !b[0]) return null;
  const last = b[b.length - 1];
  const hits = players.filter((p) => {
    const w = plain(p.name).split(/\s+/);
    return w[w.length - 1] === last && (w.length === 1 || b.length === 1 || w[0][0] === b[0][0]);
  });
  return hits.length === 1 ? hits[0] : null;
}

/** Anytime scorer value bets of one match: our chance from the player model, their price. */
export function scorerValues(players: { name: string; anytime: number }[], q: MatchQuotes, conf: number): ValueBet[] {
  const out: ValueBet[] = [];
  for (const [bookName, quote] of Object.entries(q.scorers)) {
    const pl = matchPlayer(bookName, players);
    if (!pl || !(pl.anytime >= VALUE.minP)) continue;
    const odds = quote.avg;
    if (odds < VALUE.minOdds || odds > VALUE.maxScorerOdds) continue;
    const value = pl.anytime * odds - 1;
    if (value < VALUE.minScorer || value > VALUE.max) continue;
    const stake = stakeOf(pl.anytime, null, odds, conf, VALUE.capScorer);
    if (!stake) continue;
    out.push({ market: `sc:${pl.name}`, p: pl.anytime, quote, fair: 1 / pl.anytime, value, stake, level: levelOf(value), conf });
  }
  return out.sort((a, b) => b.value - a.value).slice(0, 1);
}

/* ---------- settling and the public record ---------- */

export type Outcome = "won" | "lost" | "void";

/** Whether a bet won, from the final score (and the goalscorers for scorer bets). */
export function outcomeOf(market: string, hs: number, as: number, scorers: string[] | null): Outcome | null {
  const t = hs + as;
  switch (market) {
    case "1": return hs > as ? "won" : "lost";
    case "N": return hs === as ? "won" : "lost";
    case "2": return as > hs ? "won" : "lost";
    case "o15": return t > 1.5 ? "won" : "lost";
    case "u15": return t < 1.5 ? "won" : "lost";
    case "o25": return t > 2.5 ? "won" : "lost";
    case "u25": return t < 2.5 ? "won" : "lost";
    case "o35": return t > 3.5 ? "won" : "lost";
    case "u35": return t < 3.5 ? "won" : "lost";
    case "btts_y": return hs > 0 && as > 0 ? "won" : "lost";
    case "btts_n": return hs > 0 && as > 0 ? "lost" : "won";
  }
  if (market.startsWith("sc:")) {
    if (!scorers) return null; // goal list unknown yet: wait
    const who = market.slice(3);
    return scorers.some((s) => matchPlayer(s, [{ name: who }])) ? "won" : "lost";
  }
  return null;
}

export interface RecordRow {
  odds: number;
  stake: number;
  level: Level;
  result: Outcome | null;
}

/**
 * The record of every published value bet: flat 1-unit stakes (ROI) and the advised
 * stakes (bankroll growth in %). Nothing is left out: every settled bet counts.
 */
export function recordOf(rows: RecordRow[]) {
  const done = rows.filter((r) => r.result === "won" || r.result === "lost");
  const won = done.filter((r) => r.result === "won");
  const units = done.reduce((s, r) => s + (r.result === "won" ? r.odds - 1 : -1), 0);
  const bank = done.reduce((s, r) => s + (r.result === "won" ? r.stake * (r.odds - 1) : -r.stake), 0);
  const staked = done.reduce((s, r) => s + r.stake, 0);
  const by = (l: Level) => {
    const d = done.filter((r) => r.level === l);
    const u = d.reduce((s, r) => s + (r.result === "won" ? r.odds - 1 : -1), 0);
    return { bets: d.length, won: d.filter((r) => r.result === "won").length, roi: d.length ? u / d.length : 0 };
  };
  return {
    bets: done.length,
    won: won.length,
    pending: rows.filter((r) => !r.result).length,
    avgOdds: done.length ? done.reduce((s, r) => s + r.odds, 0) / done.length : 0,
    units,
    roi: done.length ? units / done.length : 0,
    /** Bankroll change with the advised stakes: +0.05 = +5%. */
    bank,
    yieldStaked: staked ? bank / staked : 0,
    levels: { strong: by("strong"), good: by("good"), light: by("light") },
  };
}
