// Scanner IA: the structured JSON of a coupon, shared by the reader, the verification
// screen and the analysis. A missing value stays null: we never fill a gap with a guess.

import { LEG_KEYS, type LegKey } from "../combos.ts";

export type SelKey = LegKey | "scorer" | "other";
export const SEL_KEYS: SelKey[] = [...LEG_KEYS, "scorer", "other"];

export interface ScannedSelection {
  home: string | null;
  away: string | null;
  competition: string | null;
  kickoff: string | null; // as written on the ticket
  market: string | null; // as written
  pick: string | null; // as written
  key: SelKey | null; // our market, oriented on the home team as written on the ticket
  scorer: string | null;
  odds: number | null;
  legible: boolean;
}

export interface ScannedCoupon {
  readable: boolean;
  bookmaker: string | null;
  currency: string | null;
  stake: number | null;
  totalOdds: number | null;
  potentialWin: number | null;
  /** Number of selections printed on the ticket, when it says so. */
  shownCount: number | null;
  selections: ScannedSelection[];
  issues: string[];
}

export const MAX_SELECTIONS = 20;

const str = (x: unknown, n = 80) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
const pos = (x: unknown, max = 1e10) => (typeof x === "number" && Number.isFinite(x) && x > 0 && x < max ? x : null);
const odd = (x: unknown) => {
  const v = pos(x, 1e6);
  return v != null && v >= 1.01 ? +v.toFixed(2) : null;
};

/** Cleans what the reader (or the user) sent: unknown fields dropped, types and ranges checked. */
export function cleanCoupon(raw: unknown): ScannedCoupon {
  const j = (raw ?? {}) as Record<string, unknown>;
  const sels = Array.isArray(j.selections) ? j.selections : [];
  return {
    readable: j.readable !== false,
    bookmaker: str(j.bookmaker, 40),
    currency: str(j.currency, 8),
    stake: pos(j.stake),
    totalOdds: odd(j.totalOdds ?? j.total_odds),
    potentialWin: pos(j.potentialWin ?? j.potential_win),
    shownCount: typeof (j.shownCount ?? j.shown_count) === "number" ? Math.round(Number(j.shownCount ?? j.shown_count)) : null,
    selections: sels.slice(0, MAX_SELECTIONS).map((s) => {
      const x = (s ?? {}) as Record<string, unknown>;
      const key = typeof x.key === "string" && (SEL_KEYS as string[]).includes(x.key) ? (x.key as SelKey) : null;
      return {
        home: str(x.home),
        away: str(x.away),
        competition: str(x.competition),
        kickoff: str(x.kickoff, 40),
        market: str(x.market),
        pick: str(x.pick),
        key,
        scorer: key === "scorer" ? str(x.scorer, 60) : null,
        odds: odd(x.odds),
        legible: x.legible !== false,
      };
    }),
    issues: (Array.isArray(j.issues) ? j.issues : []).filter((i): i is string => typeof i === "string").slice(0, 6).map((i) => i.slice(0, 160)),
  };
}

/** Product of the selection odds, when every selection has one (null otherwise: never a partial guess). */
export function productOdds(sels: { odds: number | null }[]): number | null {
  if (!sels.length || sels.some((s) => s.odds == null)) return null;
  return +sels.reduce((p, s) => p * (s.odds as number), 1).toFixed(2);
}

/**
 * Reads a typed coupon without AI: one selection per line "Team A - Team B : pick @ 1.85".
 * Only the teams and odds are taken; the market is left for the user to choose, unless
 * it is one of the plain words we recognise.
 */
export function parseTypedCoupon(text: string): ScannedCoupon {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
  const grab = (re: RegExp) => {
    const m = text.match(re);
    return m ? num(m[1]) : null;
  };
  const selections: ScannedSelection[] = [];
  for (const l of lines) {
    const m = l.match(/^(.+?)\s+(?:-|–|vs\.?|v)\s+(.+?)(?:\s*[:|]\s*(.+?))?(?:\s*@?\s*(\d{1,3}[.,]\d{1,2}))?$/i);
    if (!m || /mise|stake|cote totale|total/i.test(l)) continue;
    const pick = m[3]?.trim() ?? null;
    selections.push({ home: m[1].trim().slice(0, 80), away: m[2].trim().slice(0, 80), competition: null, kickoff: null, market: null, pick, key: guessKey(pick), scorer: null, odds: m[4] ? odd(num(m[4])) : null, legible: true });
  }
  return {
    readable: selections.length > 0,
    bookmaker: null,
    currency: null,
    stake: pos(grab(/(?:mise|stake)\s*[:=]?\s*(\d[\d\s]*(?:[.,]\d+)?)/i)),
    totalOdds: odd(grab(/(?:cote\s*totale|total\s*odds)\s*[:=]?\s*@?\s*(\d+(?:[.,]\d+)?)/i)),
    potentialWin: pos(grab(/(?:gain(?:s)?\s*(?:potentiel)?|potential\s*win)\s*[:=]?\s*(\d[\d\s]*(?:[.,]\d+)?)/i)),
    shownCount: null,
    selections: selections.slice(0, MAX_SELECTIONS),
    issues: [],
  };
}

/** Plain words only; anything else is left for the user to choose. */
export function guessKey(pick: string | null): SelKey | null {
  if (!pick) return null;
  const p = pick.toLowerCase().replace(/\s+/g, " ").trim();
  const T: [RegExp, SelKey][] = [
    [/^(1|victoire domicile|home)$/, "1"],
    [/^(x|n|nul|match nul|draw)$/, "X"],
    [/^(2|victoire extérieur|victoire exterieur|away)$/, "2"],
    [/^(1x|1n)$/, "1X"],
    [/^(x2|n2)$/, "X2"],
    [/^(\+|plus de |over )1[.,]5( buts?| goals?)?$/, "o15"],
    [/^(\+|plus de |over )2[.,]5( buts?| goals?)?$/, "o25"],
    [/^(\+|plus de |over )3[.,]5( buts?| goals?)?$/, "o35"],
    [/^(-|moins de |under )2[.,]5( buts?| goals?)?$/, "u25"],
    [/^(-|moins de |under )3[.,]5( buts?| goals?)?$/, "u35"],
    [/^(btts|les deux équipes marquent|les 2 équipes marquent)( ?: ?oui)?$/, "bttsY"],
    [/^(btts|les deux équipes marquent|les 2 équipes marquent) ?: ?non$/, "bttsN"],
  ];
  return T.find(([re]) => re.test(p))?.[1] ?? null;
}
