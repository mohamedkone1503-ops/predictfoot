// Scanner IA, analysis pipeline (server only), after the user has checked the coupon:
//   match data (lib/service.loadMatch, cached sources) -> statistics (./stats)
//   -> model probabilities (lib/combos score grid) -> risk (./risk)
//   -> combo probability with correlation (./recommend.comboChance) -> recommendations
//   (./recommend) -> AI verdict (./agent), which only puts the computed facts into words.

import { marginKeep, type CheckLeg } from "../comboCheck";
import { jointChance, type LegKey } from "../combos";
import { flipKey, isLegKey, legLabel, scorersFor } from "../comboService";
import type { Prediction } from "../engine";
import type { Locale } from "../locale";
import { loadMatch } from "../service";
import type { Fixture, Team } from "../types";
import { alternativesFor, comboChance, variants, type RecLeg, type RecMatch, type Profile } from "./recommend";
import { comboRisk, edgeOf, implied, legRisk, RISK_ORDER, type Reliability, type Risk } from "./risk";
import { combinedRecord, h2hRecord, marketRecord, pastMatches, venueRecord, type Record as Rec } from "./stats";
import { tx } from "./text";

export interface AnalyzeLegInput {
  team1Id: string; // first team as printed on the coupon
  team2Id: string;
  key?: LegKey | "other";
  scorer?: string;
  odds: number | null;
  raw: string; // the selection as printed, shown next to our label
}

export interface AnalyzeInput {
  legs: AnalyzeLegInput[];
  stake: number | null;
  totalOdds: number | null;
  potentialWin: number | null;
  bookmaker: string | null;
  currency: string | null;
}

export interface Stat {
  label: string;
  value: string;
}

export interface LegOut {
  index: number;
  match: string;
  home: Team | null;
  away: Team | null;
  date: string | null;
  neutral: boolean;
  raw: string;
  label: string;
  odds: number | null;
  p: number | null;
  implied: number | null;
  edge: number | null;
  fair: number | null;
  risk: Risk;
  raised: ("fragile" | "disagree")[];
  reliability: Reliability;
  sample: number;
  why: string | null; // why the data is insufficient
  pros: string[];
  cons: string[];
  stats: Stat[];
  alternatives: { key: LegKey; label: string; p: number; fair: number; record: Rec; comboP: number | null }[];
}

export interface ScanReport {
  n: number;
  analysed: number;
  bookmaker: string | null;
  currency: string | null;
  stake: number | null;
  potentialWin: number | null;
  totalOdds: number | null;
  totalOddsComputed: boolean;
  impliedCombo: number | null;
  p: number | null;
  naiveP: number | null;
  complete: boolean;
  risk: Risk;
  weakest: number | null; // leg index
  strongest: number | null;
  factors: string[];
  limitations: string[];
  keep: number;
  legs: LegOut[];
  variants: { profile: Profile; p: number; fair: number; risk: Risk; skipped: number; legs: { index: number; match: string; key: LegKey | null; label: string; p: number; changed: boolean }[] }[];
  verdict?: { text: string; source: "claude" | "template" };
}

interface Loaded {
  P: Prediction;
  homeFixtures: Fixture[];
  awayFixtures: Fixture[];
}

const pc = (p: number) => Math.round(p * 100);

function statsFor(L: Loaded, key: LegKey | null, locale: Locale): { stats: Stat[]; pros: string[]; cons: string[]; recent: Rec | null } {
  const { P, homeFixtures: hf, awayFixtures: af } = L;
  const H = P.home;
  const A = P.away;
  const stats: Stat[] = [];
  const pros: string[] = [];
  const cons: string[] = [];
  const wdl = (r: { w: number; d: number; l: number }) => tx(locale, "wdl", r);
  stats.push({ label: tx(locale, "form"), value: `${H.shortName ?? H.name} ${P.form.h.rs.join("") || "–"} · ${A.shortName ?? A.name} ${P.form.a.rs.join("") || "–"}` });
  const hv = venueRecord(H.id, hf, "home");
  const av = venueRecord(A.id, af, "away");
  if (hv.n) stats.push({ label: tx(locale, "homeAtHome", { t: H.name, n: hv.n }), value: wdl(hv) });
  if (av.n) stats.push({ label: tx(locale, "awayAway", { t: A.name, n: av.n }), value: wdl(av) });
  if (P.rates.h.n) stats.push({ label: tx(locale, "goals", { t: H.name, f: P.rates.h.gf.toFixed(1), a: P.rates.h.ga.toFixed(1) }), value: "" });
  if (P.rates.a.n) stats.push({ label: tx(locale, "goals", { t: A.name, f: P.rates.a.gf.toFixed(1), a: P.rates.a.ga.toFixed(1) }), value: "" });
  stats.push({ label: tx(locale, "xg"), value: `${P.lh.toFixed(2)} – ${P.la.toFixed(2)}` });

  let recent: Rec | null = null;
  if (key) {
    const rh = marketRecord(key, H.id, hf, "h");
    const ra = marketRecord(key, A.id, af, "a");
    recent = combinedRecord(key, H.id, A.id, hf, af);
    for (const [t, r] of [[H, rh], [A, ra]] as const) {
      if (!r.n) continue;
      stats.push({ label: tx(locale, "rec", { t: t.name, h: r.hits, n: r.n }), value: `${pc(r.hits / r.n)} %` });
      if (r.n >= 5 && r.hits / r.n >= 0.6) pros.push(tx(locale, "pro_rec", { t: t.name, h: r.hits, n: r.n }));
      if (r.n >= 5 && r.hits / r.n <= 0.4) cons.push(tx(locale, "con_rec", { t: t.name, h: r.hits, n: r.n }));
    }
    const hh = h2hRecord(key, H.id, P.h2h);
    if (hh.n >= 3) {
      stats.push({ label: tx(locale, "h2h", { h: hh.hits, n: hh.n }), value: `${pc(hh.hits / hh.n)} %` });
      if (hh.hits / hh.n >= 0.6) pros.push(tx(locale, "pro_h2h", { h: hh.hits, n: hh.n }));
      if (hh.hits / hh.n <= 0.4) cons.push(tx(locale, "con_h2h", { h: hh.hits, n: hh.n }));
    }
    // Result bets: the backed side's form and venue record.
    const backsHome = ["1", "1X", "h2plus", "hCS"].includes(key);
    const backsAway = ["2", "X2", "a2plus", "aCS"].includes(key);
    const side = backsHome ? { t: H, f: P.form.h, v: hv, w: tx(locale, "atHome") } : backsAway ? { t: A, f: P.form.a, v: av, w: tx(locale, "away") } : null;
    if (side && side.f.rs.length >= 4) {
      if (side.f.pts >= 10) pros.push(tx(locale, "pro_form", { t: side.t.name, p: side.f.pts }));
      if (side.f.pts <= 5) cons.push(tx(locale, "con_form", { t: side.t.name, p: side.f.pts }));
    }
    if (side && side.v.n >= 4) {
      if (side.v.w / side.v.n >= 0.6) pros.push(tx(locale, "pro_venue", { t: side.t.name, w: side.v.w, n: side.v.n, v: side.w }));
      if (side.v.w / side.v.n <= 0.25) cons.push(tx(locale, "con_venue", { t: side.t.name, w: side.v.w, n: side.v.n, v: side.w }));
    }
  }
  if (P.conf === "low") cons.push(tx(locale, "con_conf"));
  return { stats, pros, cons, recent };
}

export async function analyzeCoupon(input: AnalyzeInput, locale: Locale): Promise<ScanReport> {
  const loads = new Map<string, Promise<Loaded | null>>();
  const load = (a: string, b: string) => {
    const k = `${a}|${b}`;
    if (!loads.has(k)) loads.set(k, loadMatch(a, b).catch(() => null));
    return loads.get(k)!;
  };
  const scorerCache = new Map<string, ReturnType<typeof scorersFor>>();

  const recLegs: RecLeg[] = [];
  const recMatches = new Map<string, RecMatch>();
  const loadedById = new Map<string, Loaded>();
  const legs: LegOut[] = [];
  const limitations: string[] = [];

  for (const [index, l] of input.legs.entries()) {
    const L = await load(l.team1Id, l.team2Id);
    const base: Omit<LegOut, "label" | "p" | "implied" | "edge" | "fair" | "risk" | "raised" | "reliability" | "sample" | "why" | "pros" | "cons" | "stats" | "alternatives"> = {
      index,
      match: L ? `${L.P.home.id}|${L.P.away.id}` : `${l.team1Id}|${l.team2Id}`,
      home: L?.P.home ?? null,
      away: L?.P.away ?? null,
      date: L?.P.fixture?.date ?? null,
      neutral: L ? !L.P.fixture || !!L.P.finished : false,
      raw: l.raw.slice(0, 120),
      odds: l.odds,
    };
    const empty = { p: null, implied: implied(l.odds), edge: null, fair: null, raised: [], reliability: "poor" as const, pros: [], cons: [], stats: [], alternatives: [] };
    if (!L) {
      legs.push({ ...base, ...empty, label: l.raw, risk: "insufficient", sample: 0, why: tx(locale, "why_match") });
      recLegs.push({ index, match: base.match, leg: null, p: null, risk: "insufficient" });
      continue;
    }
    const { P } = L;
    loadedById.set(base.match, L);
    if (!recMatches.has(base.match))
      recMatches.set(base.match, {
        id: base.match,
        lh: P.lh,
        la: P.la,
        record: (k) => combinedRecord(k, P.home.id, P.away.id, L.homeFixtures, L.awayFixtures),
      });
    const sample = Math.min(pastMatches(P.home.id, L.homeFixtures).length, pastMatches(P.away.id, L.awayFixtures).length);

    let leg: CheckLeg | null = null;
    let why: string | null = null;
    if (l.scorer) {
      if (!scorerCache.has(base.match)) scorerCache.set(base.match, scorersFor(P).catch(() => null));
      const list = await scorerCache.get(base.match)!;
      const want = l.scorer.trim().toLowerCase();
      const hit = list?.find((s) => s.name.toLowerCase() === want) ?? list?.find((s) => s.name.toLowerCase().includes(want) || want.includes(s.name.toLowerCase().split(" ").pop() ?? "~"));
      if (hit) leg = { kind: "scorer", name: hit.name, p: hit.anytime };
      else why = tx(locale, "why_scorer");
    } else if (isLegKey(l.key)) {
      // The coupon's first team may be our away side: the bet is turned around.
      leg = { kind: "market", key: l.team1Id === P.home.id ? l.key : flipKey(l.key) };
    } else why = tx(locale, "why_market");

    const key = leg?.kind === "market" ? leg.key : null;
    const p = leg ? (leg.kind === "market" ? jointChance(P.lh, P.la, [leg.key]) : leg.p) : null;
    const { stats, pros, cons, recent } = statsFor(L, key, locale);
    const r = legRisk({ p, sample, recent });
    if (p != null && sample < 5) why = tx(locale, "why_sample");
    const edge = edgeOf(p, l.odds);
    const q = implied(l.odds);
    if (edge != null && q != null && p != null) {
      if (edge >= 0.05) pros.push(tx(locale, "pro_edge", { p: pc(p), q: pc(q) }));
      if (edge <= -0.05) cons.push(tx(locale, "con_edge", { p: pc(p), q: pc(q) }));
    }
    if (leg?.kind === "scorer") pros.push(tx(locale, "pro_scorer", { n: leg.name }));
    if (r.raised.includes("fragile")) cons.push(tx(locale, "con_fragile", { n: sample }));
    if (r.raised.includes("disagree") && recent && p != null) cons.push(tx(locale, "con_disagree", { p: pc(p), r: pc(recent.hits / recent.n) }));
    legs.push({
      ...base,
      label: leg ? legLabel(leg, P, locale) : l.raw,
      p: r.risk === "insufficient" ? null : p,
      implied: q,
      edge: r.risk === "insufficient" ? null : edge,
      fair: p && r.risk !== "insufficient" ? 1 / p : null,
      risk: r.risk,
      raised: r.raised,
      reliability: r.reliability,
      sample,
      why,
      pros: pros.slice(0, 4),
      cons: cons.slice(0, 4),
      stats,
      alternatives: [],
    });
    recLegs.push({ index, match: base.match, leg: r.risk === "insufficient" ? null : leg, p: r.risk === "insufficient" ? null : p, risk: r.risk });
  }

  // Alternatives, now that every leg is known (they depend on the rest of the coupon).
  for (const rl of recLegs) {
    if (rl.risk === "low" || !rl.leg) continue;
    const L = loadedById.get(rl.match)!;
    legs[rl.index].alternatives = alternativesFor(rl, recLegs, recMatches).map((a) => ({ ...a, label: legLabel({ kind: "market", key: a.key }, L.P, locale) }));
  }

  const ok = recLegs.filter((l): l is RecLeg & { leg: CheckLeg; p: number } => l.leg !== null && l.p !== null);
  const complete = ok.length === recLegs.length;
  const p = ok.length ? comboChance(ok, recMatches) : null;
  const naiveP = ok.length ? ok.reduce((s, l) => s * l.p, 1) : null;
  const computed = input.totalOdds == null;
  const odds = input.legs.map((l) => l.odds);
  const totalOdds = input.totalOdds ?? (odds.every((o) => o != null) && odds.length ? +odds.reduce((s, o) => s * (o as number), 1).toFixed(2) : null);

  const byRisk = [...legs].filter((l) => l.p != null).sort((a, b) => RISK_ORDER[b.risk] - RISK_ORDER[a.risk] || (a.p as number) - (b.p as number));
  const weakest = byRisk[0]?.index ?? null;
  const strongest = byRisk.length > 1 ? byRisk[byRisk.length - 1].index : null;

  // Main risk factors, most serious first.
  const name = (l: LegOut) => (l.home && l.away ? `${l.home.name} – ${l.away.name}` : l.raw);
  const factors: string[] = [];
  for (const l of legs) if (l.risk === "high" && l.p != null) factors.push(tx(locale, "fac_high", { l: l.label, m: name(l), p: pc(l.p) }));
  for (const l of legs) if (l.risk === "insufficient") factors.push(tx(locale, "fac_insuf", { l: l.label }));
  for (const l of legs) if (l.raised.includes("disagree")) factors.push(tx(locale, "fac_disagree", { l: l.label }));
  for (const l of legs) if (l.edge != null && l.edge <= -0.08) factors.push(tx(locale, "fac_edge", { l: l.label }));
  const perMatch = new Map<string, LegOut[]>();
  for (const l of legs) if (l.home && l.p != null) perMatch.set(l.match, [...(perMatch.get(l.match) ?? []), l]);
  for (const ls of perMatch.values()) if (ls.length > 1) factors.push(tx(locale, "fac_same", { m: name(ls[0]) }));
  const keep = marginKeep(legs.length);
  if (legs.length >= 3) factors.push(tx(locale, "fac_margin", { n: legs.length, k: pc(keep) }));

  limitations.push(tx(locale, "lim_injuries"));
  if (!complete) limitations.push(tx(locale, "lim_partial", { k: recLegs.length - ok.length, n: recLegs.length }));
  if (ok.some((l) => l.leg.kind === "scorer")) limitations.push(tx(locale, "lim_scorer"));
  for (const ls of perMatch.values()) if (ls[0].neutral && ls[0].p != null) limitations.push(tx(locale, "lim_neutral", { m: name(ls[0]) }));

  const vs = variants(recLegs, recMatches).map((v) => ({
    profile: v.profile,
    p: v.p,
    fair: v.fair,
    risk: v.risk,
    skipped: v.skipped,
    legs: v.legs.map((x) => {
      const L = loadedById.get(x.match)!;
      return { index: x.index, match: x.match, key: x.leg.kind === "market" ? x.leg.key : null, label: legLabel(x.leg, L.P, locale), p: x.p, changed: x.changed };
    }),
  }));

  return {
    n: legs.length,
    analysed: ok.length,
    bookmaker: input.bookmaker,
    currency: input.currency,
    stake: input.stake,
    potentialWin: input.potentialWin,
    totalOdds,
    totalOddsComputed: computed && totalOdds != null,
    impliedCombo: implied(totalOdds),
    p,
    naiveP,
    complete,
    risk: comboRisk(p, complete),
    weakest,
    strongest,
    factors: factors.slice(0, 6),
    limitations,
    keep,
    legs,
    variants: vs,
  };
}
