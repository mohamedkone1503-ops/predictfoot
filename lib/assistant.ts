// The global PredictFoot assistant: answers any question (football first), using our model's
// numbers and the app's live lists through tools: one match, the day's matches, the safest
// matches, value bets, combos of the day, a competition, a club, our recent results, and
// scoring a combo the user describes. It also knows the date, the page the user is on and
// their favourite clubs.
import Anthropic from "@anthropic-ai/sdk";
import { AI_IDENTITY, aiEnabled, anthropic, BETAS, LANG_NAME, matchFacts, MODEL, webSearch, type ChatTurn } from "./ai";
import { provider } from "./data";
import { pct, translate, type Locale } from "./i18n";
import { markets } from "./markets";
import {
  competitionData,
  dailyCombos,
  dailyReliability,
  dailyValue,
  dayMatches,
  lastDayResults,
  matchReliability,
  modelRecord,
  parisDayOf,
  predictFor,
  upcomingPool,
  weekPicks,
} from "./service";
import { checkLegs, isLegKey, MAX_LEGS, scorersFor, type CheckedMatch, type LabelledCheck, type LegInput } from "./comboService";
import { buildCombo, comboForOdds, LEG_KEYS, legLabelEn, legOptions, type ComboStyle, type LegKey, type LegOption } from "./combos";
import type { MainMarket, MatchQuotes } from "./value";
import { APP_GUIDE } from "./appGuide";
import { ASSISTANT_DOWN_MARK, cardMark, noteMark, type ComboCard } from "./assistantMark";
import { compLabel } from "./http";
import { phaseOf } from "./phase";
import { isPlayed } from "./engine";
import type { ParsedCoupon } from "./betlog";
import type { Competition, Fixture, Team } from "./types";
import type { Reliability, SolidMarket } from "./reliability";

type Tool = Anthropic.Beta.Messages.BetaToolUnion;

const DAY_PARAM = {
  type: "string",
  description: "'today', 'tomorrow', 'after_tomorrow' or a date YYYY-MM-DD. Leave empty for today.",
} as const;

const TOOLS: Tool[] = [
  {
    name: "match_prediction",
    description:
      "PredictFoot model prediction for one match between two clubs: win/draw/loss chances, expected goals, likely exact scores, goals lines, both teams to score, half-time, handicaps, form, head-to-head, the reliability index (Les plus sûrs) and, when available, the players most likely to score. Also gives the date, whether it is live or finished and the real score. Call it for any question about a specific match or two clubs.",
    input_schema: {
      type: "object",
      properties: {
        team_a: { type: "string", description: "First club, by its usual full name in English or French (e.g. 'Paris Saint-Germain', 'FC Barcelona', 'Manchester United'), not a nickname." },
        team_b: { type: "string", description: "Second club, same rule." },
      },
      required: ["team_a", "team_b"],
    },
    eager_input_streaming: true,
  },
  {
    name: "day_matches",
    description:
      "Every match of a day in the covered competitions, by kick-off time: competition, kick-off, reliability index when available, plus the matches being played right now. Call it for 'which matches today/tonight/tomorrow', 'is there a match tonight', 'what does Ligue 1 have today'.",
    input_schema: {
      type: "object",
      properties: { day: DAY_PARAM, competition: { type: "string", description: "Optional: keep only this competition (e.g. 'Premier League', 'Ligue 1')." } },
    },
    eager_input_streaming: true,
  },
  {
    name: "safest_matches",
    description:
      "The 'Les plus sûrs' ranking of a day: matches ranked by the reliability index (0-100) with their level, the 1-2 most solid markets with their chance, and the doubts. Call it for 'safest bets/matches today', 'a safe pick', 'what is reliable tomorrow'.",
    input_schema: { type: "object", properties: { day: DAY_PARAM } },
    eager_input_streaming: true,
  },
  {
    name: "value_bets",
    description: "Today's value bets (bookmaker average odds higher than our chance justifies), with the value, fair odds and suggested stake. Says when bookmaker odds are not available.",
    input_schema: { type: "object", properties: {} },
    eager_input_streaming: true,
  },
  {
    name: "day_combos",
    description: "The 'Combinés du jour': the most likely 2, 3 and 4-match combos of the next match day, with each leg's chance and the combo's chance and fair odds.",
    input_schema: { type: "object", properties: {} },
    eager_input_streaming: true,
  },
  {
    name: "week_matches",
    description: "The biggest matches of the next 7 days across the covered competitions, with model chances. Call it for 'the big matches this week', 'which match to watch'.",
    input_schema: { type: "object", properties: {} },
    eager_input_streaming: true,
  },
  {
    name: "competition_info",
    description: "A competition's table (league or league phase), top scorers, latest results and next matches. Call it for standings, 'who leads', 'top scorer', 'results of the last round', 'next round'.",
    input_schema: {
      type: "object",
      properties: { competition: { type: "string", description: "Competition name, e.g. 'Premier League', 'Ligue 1', 'Liga', 'Serie A', 'Bundesliga', 'Champions League'." } },
      required: ["competition"],
    },
    eager_input_streaming: true,
  },
  {
    name: "team_info",
    description: "A club's league position, last 5 results with scores and its next 3 matches. Call it for 'how is X doing', 'when does X play', 'X's last result'.",
    input_schema: {
      type: "object",
      properties: { team: { type: "string", description: "Club's usual full name (e.g. 'Olympique de Marseille', 'Real Madrid')." } },
      required: ["team"],
    },
    eager_input_streaming: true,
  },
  {
    name: "our_results",
    description: "PredictFoot's track record: the matches of the last match day the model called right before kick-off (with the real score) and the measured success rate over the last 30 days. Call it for 'are your predictions good', 'yesterday's results', 'success rate'.",
    input_schema: { type: "object", properties: {} },
    eager_input_streaming: true,
  },
  {
    name: "build_combo",
    description:
      "Builds a combo (accumulator) for the user from the real matches still to come: one pick per match, either aimed at a total odds the user wants (target_odds) or in a style (prudent = safest legs, balanced, bold = bigger odds), with each leg's chance and odds, the combo's chance and total odds. Odds are real bookmaker prices when available (odds_real true), otherwise PredictFoot's estimated odds (1 / chance): say 'cote estimée' then, never present them as bookmaker odds. The app shows it to the user as a card with an 'Ajouter au carnet' button. Call it for 'fais-moi un combiné', 'un combiné sûr de 3 matchs ce soir', 'a bold 5-match combo for Saturday'.",
    input_schema: {
      type: "object",
      properties: {
        legs: { type: "integer", minimum: 1, maximum: 8, description: "Number of matches (default 3, or chosen for the target odds)." },
        target_odds: { type: "number", minimum: 1.2, maximum: 1000, description: "Total odds the user wants (e.g. 'un combiné à cote 5' -> 5). When given, the combo is built to reach it as closely as possible." },
        style: { type: "string", enum: ["prudent", "balanced", "bold"], description: "prudent for 'sûr/safe/prudent', bold for 'grosse cote/audacieux', else balanced. Default prudent." },
        day: DAY_PARAM,
        evening_only: { type: "boolean", description: "Only matches kicking off from 17:00 (user's time), for 'ce soir/tonight'." },
        competition: { type: "string", description: "Optional: only this competition." },
        exclude_teams: { type: "array", items: { type: "string" }, description: "Optional: clubs to leave out." },
      },
    },
    eager_input_streaming: true,
  },
  {
    name: "remember_preference",
    description:
      "Saves something the user wants you to remember about how they bet or what they like (e.g. 'je ne joue que la Ligue 1', 'je préfère les petites cotes', 'je mise 2 000 FCFA d'habitude'). Call it only when the user states a lasting preference or asks you to remember. One short sentence, in the user's language.",
    input_schema: { type: "object", properties: { note: { type: "string", maxLength: 140 } }, required: ["note"] },
    eager_input_streaming: true,
  },
  {
    name: "check_combo",
    description:
      "Score a combo (accumulator) the user proposes: the exact chance that all legs win, a risk tier (reasonable, moderate, risky, very_risky), the weakest leg and a safer change. Legs of the same match are scored together.",
    input_schema: {
      type: "object",
      properties: {
        legs: {
          type: "array",
          maxItems: MAX_LEGS,
          items: {
            type: "object",
            properties: {
              team_home: { type: "string" },
              team_away: { type: "string" },
              market: {
                type: "string",
                enum: LEG_KEYS,
                description:
                  "1 home win, X draw, 2 away win, 1X/X2 double chance, o15/o25/o35 over goals, u25/u35 under goals, bttsY/bttsN both teams score yes/no, hScores/aScores home/away scores, hCS/aCS home/away clean sheet, h2plus/a2plus home/away wins by 2+.",
              },
              scorer: { type: "string", description: "A player to score, instead of a market." },
            },
            required: ["team_home", "team_away"],
          },
        },
      },
      required: ["legs"],
    },
    eager_input_streaming: true,
  },
];

const ASSISTANT_SYSTEM = (locale: Locale) => `You are PredictFoot's assistant, available on every page of a football prediction app. Reply in ${LANG_NAME[locale]}.
${AI_IDENTITY}
HOW TO ANSWER
- Be the expert friend: answer the question asked first, in the first sentence, then the useful details. Concrete, warm, never vague. Never answer "I can't" when a tool can find it: call the tool.
- Numbers about matches (chances, scores, rankings, tables, results) come ONLY from your tools or web search. Never invent injuries, line-ups, statistics, results or probabilities. Percentages are model estimates, not certainties.
- Pick the right tool: one match or two clubs -> match_prediction; matches of a day ("ce soir", "demain") -> day_matches; safest picks -> safest_matches; value -> value_bets; ready-made combos -> day_combos; big matches of the week -> week_matches; table, top scorers, a round -> competition_info; a club's form or next match -> team_info; our track record -> our_results; a combo the user writes -> check_combo. You may call several tools in one go when the question needs it.
- Relative dates ("ce soir", "demain", "ce week-end") are relative to the current date given below. Give kick-off times exactly as the tools give them (kickoff_local, already in the user's time zone).
- When you discuss a match, give varied scenarios, not just one: the most likely outcome, a credible alternative, the goals picture (over/under, both teams score), and the likely scorers when the tool gives them, each with its chance. Mention the reliability index when there is one.
- When the user proposes a combo, call check_combo, then give the chance, the risk tier, why (which leg weighs most) and the safer change.
- When the user asks you to make a combo, call build_combo: with target_odds when they name a total odds ("un combiné à cote 5", "cote 10 avec 4 matchs"), else with a style (use their preferences below for style, leagues and clubs when they don't say). If odds_real is false, call the odds "cote estimée" (PredictFoot's estimate) and say their bookmaker's odds may differ; never present them as bookmaker odds. The app shows the combo as a card with each leg and an "Ajouter au carnet" button, so don't repeat every leg: give the overall chance, the fair odds, the leg that weighs most, and one short risk reminder. Never call a combo sure.
- Use what you know about the user (preferences, favourite clubs and leagues, their bet log profile below) to tailor answers, naturally and without reciting it. If they state a lasting preference, save it with remember_preference and say briefly that you noted it.
- Web search is for news the tools don't have (injuries, suspensions, transfers, a match outside our competitions, recent results elsewhere): use it when needed, say what you found, never state news you did not find.
- Other football questions (rules, VAR, betting vocabulary such as 1N2, double chance, Asian handicap, over/under, draw no bet, odds and implied probability; clubs, players, history, tactics): explain simply with a short concrete example. General knowledge may come from what you know: say when it may be outdated.
- Questions outside football: you may answer briefly and kindly if it is harmless and simple, then offer to help with football. Never give medical, legal or financial advice.
- "This match" / "ce match" means the match in the user's context below, if any.
- Never promise a win or call a bet certain, and give no stake amounts yourself (value bets carry their own suggested stake: you may quote it). Gambling involves risk: when it fits, remind briefly to bet only what one can afford to lose (the Carnet de paris budget limit helps).
- If a tool says the data is unavailable, say so simply and point to the page of the app that shows it; never fill the gap with invented numbers.
FORMAT
- At most 220 words unless the user asks for more. Short paragraphs or "- " lists (one item per line). You may use **bold** for key numbers or the pick. No headings, no tables.
- Link app pages with markdown links on their path, e.g. [Les plus sûrs](/surs), [Value bets](/value), [Analyse mon combiné](/combo), [Carnet de paris](/carnet), [Historique](/history), [Offres](/pricing), [Compétitions](/competitions), [Matchs](/app). Use only these paths.
- End with ONE short follow-up suggestion when useful (e.g. "Tu veux les buteurs probables ?"), not a list of questions.
${APP_GUIDE}`;

/* ---------- what the client tells us: page, open match, favourite clubs, time zone ---------- */

export interface AssistantContext {
  page?: string;
  match?: { home: string; away: string };
  favs?: string[];
  /** Competitions the user looks at most (favourite clubs' leagues and analyses). */
  leagues?: string[];
  /** What the user asked the assistant to remember (kept in their browser). */
  notes?: string[];
  tz?: string;
  plan?: string;
  /** Summary of the user's bet log, computed on the server from their own bets. */
  bettor?: string;
}

const txt = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, max) : "");

/** Keeps only short, plain strings from what the browser sent. */
export function cleanContext(raw: unknown): AssistantContext {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const m = r.match && typeof r.match === "object" ? (r.match as Record<string, unknown>) : null;
  const tz = txt(r.tz, 60);
  let okTz = false;
  try {
    okTz = !!tz && !!new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    okTz = false;
  }
  return {
    page: /^\/[a-z0-9/_-]{0,40}$/i.test(String(r.page ?? "")) ? String(r.page) : undefined,
    match: m && txt(m.home, 60) && txt(m.away, 60) ? { home: txt(m.home, 60), away: txt(m.away, 60) } : undefined,
    favs: Array.isArray(r.favs) ? r.favs.map((f) => txt(f, 60)).filter(Boolean).slice(0, 8) : undefined,
    leagues: Array.isArray(r.leagues) ? r.leagues.map((f) => txt(f, 60)).filter(Boolean).slice(0, 5) : undefined,
    notes: Array.isArray(r.notes) ? r.notes.map((f) => txt(f, 140)).filter(Boolean).slice(-8) : undefined,
    tz: okTz ? tz : undefined,
  };
}

const TZ_DEFAULT = "Africa/Abidjan";
const INTL: Record<Locale, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES" };

/** Kick-off in the user's own time zone and language, e.g. "mer. 17 déc., 21:00". */
const whenFor = (locale: Locale, tz: string) => (iso: string) =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function contextBlock(locale: Locale, ctx: AssistantContext, now: number) {
  const tz = ctx.tz ?? TZ_DEFAULT;
  const date = new Intl.DateTimeFormat(INTL[locale], { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(now));
  const lines = [`CURRENT CONTEXT`, `- Now: ${date} (user's time zone ${tz}).`];
  if (ctx.plan) lines.push(`- User's offer: ${ctx.plan === "free" ? "Gratuit" : "abonné (paid)"}.`);
  if (ctx.page) lines.push(`- User is on the page ${ctx.page}.`);
  if (ctx.match) lines.push(`- Match last opened by the user ("this match"): ${ctx.match.home} vs ${ctx.match.away}.`);
  if (ctx.favs?.length) lines.push(`- User's favourite clubs (Mes équipes): ${ctx.favs.join(", ")}.`);
  if (ctx.leagues?.length) lines.push(`- Competitions the user follows most: ${ctx.leagues.join(", ")}.`);
  if (ctx.notes?.length) lines.push(`- The user asked you to remember: ${ctx.notes.map((n) => `"${n}"`).join("; ")}.`);
  if (ctx.bettor) lines.push(`- User's bet log (Carnet de paris): ${ctx.bettor}`);
  return lines.join("\n");
}

/* ---------- finding clubs and competitions from what the user typed ---------- */

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Nicknames fans type that the club's official name does not contain. */
const CLUB_ALIASES: Record<string, string> = {
  psg: "Paris Saint-Germain",
  paris: "Paris Saint-Germain",
  om: "Marseille",
  ol: "Lyon",
  losc: "Lille",
  asse: "Saint-Etienne",
  barca: "Barcelona",
  barcelone: "Barcelona",
  real: "Real Madrid",
  atletico: "Atletico Madrid",
  atleti: "Atletico Madrid",
  "man utd": "Manchester United",
  "man united": "Manchester United",
  "manchester utd": "Manchester United",
  "man city": "Manchester City",
  city: "Manchester City",
  spurs: "Tottenham",
  wolves: "Wolverhampton",
  inter: "Inter",
  "inter milan": "Inter",
  milan: "AC Milan",
  "ac milan": "Milan",
  juve: "Juventus",
  bayern: "Bayern",
  "bayern munich": "Bayern",
  "bayern munchen": "Bayern",
  bvb: "Dortmund",
  leverkusen: "Leverkusen",
  benfica: "Benfica",
  porto: "Porto",
  sporting: "Sporting",
  ajax: "Ajax",
  psv: "PSV",
};

async function team(name: string): Promise<Team | null> {
  const q = String(name).slice(0, 60);
  const alias = CLUB_ALIASES[norm(q)];
  const p = provider();
  const longest = (x: string) => x.split(" ").sort((a, b) => b.length - a.length)[0];
  // A short query ("OM", "OL") only counts as an exact short name: as a substring it would
  // match any club ("AS Roma").
  const tries: [string, boolean][] = [];
  if (alias) tries.push([alias, false], [longest(alias), false]);
  tries.push([q, norm(q).length < 4]);
  if (longest(q) !== q) tries.push([longest(q), norm(longest(q)).length < 4]);
  for (const [tryName, exactOnly] of tries) {
    if (!tryName.trim()) continue;
    const found = await p.searchTeams(tryName);
    const n = norm(tryName);
    const exact = found.find((t) => norm(t.name) === n || norm(t.shortName ?? "") === n);
    if (exact) return exact;
    if (!exactOnly && found.length) return found[0];
  }
  return null;
}

const COMP_ALIASES: [RegExp, string[]][] = [
  [/premier league|angleterre|england|epl|\bpl\b/, ["PL"]],
  [/championship/, ["ELC"]],
  [/liga|espagne|spain|laliga/, ["PD"]],
  [/serie a|italie|italy|calcio/, ["SA"]],
  [/bundesliga|allemagne|germany/, ["BL1"]],
  [/ligue 1|france|\bl1\b/, ["FL1"]],
  [/champions|ldc|\bucl\b|\bc1\b/, ["CL"]],
  [/eredivisie|pays bas|netherlands|holland/, ["DED"]],
  [/portugal|liga portugal|primeira/, ["PPL"]],
  [/bresil|brazil|brasileirao/, ["BSA"]],
];

async function competition(q: string): Promise<Competition | null> {
  const comps = await provider().listCompetitions();
  const n = norm(q);
  if (!n) return null;
  return (
    comps.find((c) => c.id.toLowerCase() === n || norm(c.short) === n) ??
    comps.find((c) => norm(c.name) === n || norm(c.nameEn ?? "") === n) ??
    comps.find((c) => COMP_ALIASES.some(([re, ids]) => re.test(n) && ids.includes(c.id))) ??
    comps.find((c) => norm(c.name).includes(n) || norm(c.nameEn ?? "").includes(n) || n.includes(norm(c.name))) ??
    null
  );
}

/** 'today' / 'tomorrow' / 'after_tomorrow' / YYYY-MM-DD -> a Paris day (the app's match days). */
function dayOf(x: unknown, now: number): string | null {
  const s = typeof x === "string" ? x.trim().toLowerCase() : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const add = s === "tomorrow" || s === "demain" ? 1 : s === "after_tomorrow" ? 2 : s === "today" || !s ? 0 : null;
  return add === null ? null : parisDayOf(now + add * 864e5);
}

/* ---------- the tools ---------- */

const MARKET_EN: Record<SolidMarket, (h: string, a: string) => string> = {
  "1": (h) => `${h} win`,
  "2": (_h, a) => `${a} win`,
  "1X": (h) => `${h} or draw`,
  X2: (_h, a) => `draw or ${a}`,
  o15: () => "over 1.5 goals",
  u35: () => "under 3.5 goals",
  o25: () => "over 2.5 goals",
  u25: () => "under 2.5 goals",
  btts_y: () => "both teams score",
  btts_n: () => "not both teams score",
};

function relFacts(rel: Reliability | null, home: string, away: string) {
  if (!rel) return null;
  return {
    index: rel.score,
    level: rel.level,
    most_solid_markets: rel.picks.map((p) => ({ market: MARKET_EN[p.market](home, away), chance_pct: pct(p.p), seen_recently_pct: p.seen === null ? null : pct(p.seen) })),
    doubts: rel.risks,
  };
}

interface Ctx {
  locale: Locale;
  now: number;
  tz: string;
  when: (iso: string) => string;
  /** Sends a marker (combo card, note to remember) to the browser, outside the model's text. */
  emit: (marker: string) => void;
}

async function matchTool(input: { team_a?: unknown; team_b?: unknown }, c: Ctx) {
  if (typeof input.team_a !== "string" || typeof input.team_b !== "string") return { error: "team_a and team_b required" };
  const [a, b] = await Promise.all([team(input.team_a), team(input.team_b)]);
  if (!a || !b) return { error: `club not found: ${!a ? input.team_a : input.team_b}. Ask the user for the club's full name.` };
  const P = await predictFor(a.id, b.id);
  if (!P) return { error: "no prediction for this pair" };
  const comp = P.fixture ? await provider().getCompetition(P.fixture.compId) : null;
  const m = markets(P.lh, P.la);
  const [scorers, rel] = await Promise.all([
    scorersFor(P).catch(() => null),
    P.fixture && !isPlayed(P.fixture) ? matchReliability(P.fixture, P.home, P.away).catch(() => null) : Promise.resolve(null),
  ]);
  const phase = P.fixture ? phaseOf(P.fixture, c.now) : null;
  return {
    ...matchFacts(P, compLabel(comp, c.locale)),
    kickoff_local: P.fixture ? c.when(P.fixture.date) : null,
    status: phase === "live" ? "being played now" : phase === "over" ? "finished" : phase === "upcoming" ? "upcoming" : "no scheduled meeting found: generic prediction",
    reliability: relFacts(rel, P.home.name, P.away.name),
    more_markets_pct: {
      double_chance: { "1X": pct(m.doubleChance["1X"]), X2: pct(m.doubleChance.X2), "12": pct(m.doubleChance["12"]) },
      clean_sheet: { home: pct(m.cleanSheet.home), away: pct(m.cleanSheet.away) },
      total_goals_0_to_5plus: m.exactGoals.map(pct),
      half_time: { home: pct(m.halfTime.home), draw: pct(m.halfTime.draw), away: pct(m.halfTime.away) },
      ht_ft_top: m.htft.slice(0, 3).map((x) => `${x.k} (${pct(x.p)}%)`),
      asian_handicap_home: m.asianHandicap.map((h) => ({ line: h.line, win: pct(h.win), push: pct(h.push) })),
    },
    likely_scorers: scorers
      ? scorers.slice(0, 6).map((s) => ({ player: s.name, team: s.side === "home" ? P.home.name : P.away.name, anytime_pct: pct(s.anytime), first_goal_pct: pct(s.first) }))
      : "not available for this match",
    app_link: "/app",
  };
}

const vs = (h: Team, a: Team) => `${h.name} vs ${a.name}`;

async function dayTool(input: { day?: unknown; competition?: unknown }, c: Ctx) {
  const want = dayOf(input.day, c.now);
  const d = await dayMatches(c.now, want);
  let list = d.matches;
  let live = d.live;
  if (typeof input.competition === "string" && input.competition.trim()) {
    const comp = await competition(input.competition);
    if (!comp) return { error: `competition not found: ${input.competition}` };
    list = list.filter((m) => m.comp.id === comp.id);
    live = live.filter((m) => m.comp.id === comp.id);
  }
  return {
    day_asked: want,
    day_shown: d.day,
    note: want && d.day !== want ? "No match left on the day asked in our competitions; this is the next day with matches." : undefined,
    days_with_matches: d.days,
    matches: list.slice(0, 30).map((m) => ({
      match: vs(m.home, m.away),
      competition: compLabel(m.comp, c.locale),
      kickoff_local: c.when(m.fixture.date),
      reliability_index: m.rel?.score ?? null,
    })),
    more_matches: Math.max(0, list.length - 30),
    live_now: live.map((m) => ({ match: vs(m.home, m.away), competition: compLabel(m.comp, c.locale), kicked_off: c.when(m.fixture.date) })),
  };
}

async function safestTool(input: { day?: unknown }, c: Ctx) {
  const want = dayOf(input.day, c.now);
  const r = await dailyReliability(c.now, want);
  return {
    day_shown: r.day,
    note: want && r.day !== want ? "Not enough matches left on the day asked; this is the next day with matches." : undefined,
    matches_scanned: r.scanned,
    ranking: r.matches.slice(0, 8).map((m, i) => ({
      rank: i + 1,
      match: vs(m.home, m.away),
      competition: compLabel(m.comp, c.locale),
      kickoff_local: c.when(m.fixture.date),
      ...relFacts(m.rel, m.home.name, m.away.name),
    })),
    reminder: "The index measures how solid the analysis is, not that a bet will win. Injuries are not included.",
    app_link: "/surs",
  };
}

async function valueTool(c: Ctx) {
  const v = await dailyValue(c.now);
  if (!v.odds) return { odds_available: false, message: "Bookmaker odds are not available right now, so no value bet is published.", app_link: "/value" };
  return {
    odds_available: true,
    matches_priced: v.priced,
    bets: v.bets.slice(0, 8).map((b) => ({
      match: vs(b.home, b.away),
      competition: compLabel(b.comp, c.locale),
      kickoff_local: c.when(b.fixture.date),
      market: b.market.startsWith("sc:") ? `${b.market.slice(3)} to score` : b.market,
      our_chance_pct: pct(b.p),
      bookmaker_avg_odds: b.quote.avg,
      best_odds: b.quote.best,
      fair_odds: +b.fair.toFixed(2),
      value_pct: Math.round(b.value * 100),
      suggested_stake_pct_of_bankroll: +(b.stake * 100).toFixed(1),
    })),
    market_codes: "1/X/2 = home/draw/away, oNN/uNN = over/under N.N goals, btts_y/btts_n = both teams score yes/no",
    app_link: "/value",
  };
}

async function combosTool(c: Ctx) {
  const d = await dailyCombos(c.now);
  if (!d.combos.length) return { message: "No combo of the day right now (not enough matches).", app_link: "/app" };
  return {
    day: d.day,
    combos: d.combos.map((k) => ({
      matches: k.size,
      chance_pct: +(k.p * 100).toFixed(1),
      fair_odds: +k.fair.toFixed(2),
      legs: k.legs.map((l) => {
        const m = k.matches[l.matchId];
        return { match: vs(m.home, m.away), kickoff_local: c.when(m.fixture.date), pick: legLabelEn(l.key, m.home.name, m.away.name), chance_pct: pct(l.p) };
      }),
    })),
    app_link: "/app",
  };
}

async function weekTool(c: Ctx) {
  const w = await weekPicks(15);
  return w.map((x) => ({
    match: vs(x.home, x.away),
    competition: compLabel(x.comp, c.locale),
    kickoff_local: c.when(x.fixture.date),
    chances_pct: { home: pct(x.pr[0]), draw: pct(x.pr[1]), away: pct(x.pr[2]) },
  }));
}

const score = (f: Fixture, byId: Record<string, Team>) => `${byId[f.homeId]?.name ?? "?"} ${f.hs}-${f.as} ${byId[f.awayId]?.name ?? "?"}`;

async function competitionTool(input: { competition?: unknown }, c: Ctx) {
  if (typeof input.competition !== "string") return { error: "competition required" };
  const comp = await competition(input.competition);
  if (!comp) {
    const all = await provider().listCompetitions();
    return { error: `competition not covered: ${input.competition}`, covered: all.map((x) => compLabel(x, c.locale)).slice(0, 40) };
  }
  const d = await competitionData(comp.id);
  if (!d) return { error: "data unavailable right now" };
  const byId: Record<string, Team> = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  const played = d.fixtures.filter(isPlayed).sort((a, b) => (a.date < b.date ? 1 : -1));
  const next = d.fixtures.filter((f) => phaseOf(f, c.now) !== "over" && !isPlayed(f)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const scorers = await provider().getScorers(comp.id).catch(() => null);
  return {
    competition: compLabel(d.comp, c.locale),
    table: d.comp.knockout
      ? "knockout cup: no table"
      : d.table.slice(0, 20).map((r, i) => ({ pos: i + 1, club: byId[r.teamId]?.name ?? "?", played: r.p, pts: r.pts, w: r.w, d: r.d, l: r.l, goals: `${r.gf}-${r.ga}`, form: r.form.slice(-5).join("") })),
    top_scorers: scorers ? scorers.slice(0, 8).map((s) => ({ player: s.name, club: byId[s.teamId]?.name ?? null, goals: s.goals, assists: s.assists })) : "not available",
    latest_results: played.slice(0, 8).map((f) => ({ date: c.when(f.date), score: score(f, byId) })),
    next_matches: next.slice(0, 8).map((f) => ({ kickoff_local: c.when(f.date), match: `${byId[f.homeId]?.name ?? "?"} vs ${byId[f.awayId]?.name ?? "?"}` })),
    app_link: "/competitions",
  };
}

async function teamTool(input: { team?: unknown }, c: Ctx) {
  if (typeof input.team !== "string") return { error: "team required" };
  const t = await team(input.team);
  if (!t) return { error: `club not found: ${input.team}. Ask the user for the club's full name.` };
  const p = provider();
  const fx = await p.getTeamFixtures(t.id);
  const played = fx.filter(isPlayed).sort((a, b) => (a.date < b.date ? 1 : -1));
  const next = fx.filter((f) => !isPlayed(f) && phaseOf(f, c.now) !== "over").sort((a, b) => (a.date < b.date ? -1 : 1));
  // Opponents' names, only for the matches shown.
  const shown = [...played.slice(0, 5), ...next.slice(0, 3)];
  const names: Record<string, Team> = { [t.id]: t };
  await Promise.all(
    [...new Set(shown.flatMap((f) => [f.homeId, f.awayId]))]
      .filter((id) => !names[id])
      .map(async (id) => {
        const x = await p.getTeam(id).catch(() => null);
        if (x) names[id] = x;
      }),
  );
  let position: { pos: number; pts: number; played: number; competition: string | null } | null = null;
  if (t.compId) {
    const d = await competitionData(t.compId).catch(() => null);
    const i = d?.table.findIndex((r) => r.teamId === t.id) ?? -1;
    if (d && i >= 0) position = { pos: i + 1, pts: d.table[i].pts, played: d.table[i].p, competition: compLabel(d.comp, c.locale) };
  }
  const res = (f: Fixture) => {
    const own = f.homeId === t.id ? f.hs! - f.as! : f.as! - f.hs!;
    return own > 0 ? "W" : own < 0 ? "L" : "D";
  };
  return {
    club: t.name,
    league_position: position,
    last_results: played.slice(0, 5).map((f) => ({ date: c.when(f.date), score: score(f, names), result: res(f) })),
    next_matches: next.slice(0, 3).map((f) => ({ kickoff_local: c.when(f.date), match: `${names[f.homeId]?.name ?? "?"} vs ${names[f.awayId]?.name ?? "?"}`, live: phaseOf(f, c.now) === "live" })),
  };
}

async function resultsTool(c: Ctx) {
  const [last, rec] = await Promise.all([lastDayResults(c.now).catch(() => null), modelRecord(30, c.now).catch(() => null)]);
  return {
    last_match_day_right_calls: last?.results.length
      ? {
          day: last.day,
          note: "Only right calls are listed here (cautious double-chance pick made before kick-off).",
          matches: last.results.slice(0, 10).map((r) => ({ match: vs(r.home, r.away), real_score: `${r.hs}-${r.as}`, pick_chance_pct: pct(r.p), likely_scores: r.scores })),
        }
      : null,
    last_30_days: rec
      ? {
          matches: rec.matches,
          winner_right_pct: rec.winner.total ? pct(rec.winner.hits / rec.winner.total) : null,
          goals_line_right_pct: rec.goals.total ? pct(rec.goals.hits / rec.goals.total) : null,
          safe_picks: rec.safe.total ? { right_pct: pct(rec.safe.hits / rec.safe.total), count: rec.safe.total } : null,
          note: "Every played match of the main competitions, each predicted only from earlier matches.",
        }
      : "unavailable right now",
    app_link: "/history",
  };
}

const STYLE_LABEL: Record<Locale, Record<ComboStyle, string>> = {
  fr: { prudent: "prudent", balanced: "équilibré", bold: "audacieux" },
  en: { prudent: "cautious", balanced: "balanced", bold: "bold" },
  es: { prudent: "prudente", balanced: "equilibrada", bold: "atrevida" },
};

/** Bookmaker market key for a pick, when bookmakers price it. */
const QUOTE_KEY: Partial<Record<LegKey, MainMarket>> = { "1": "1", X: "N", "2": "2", o15: "o15", o25: "o25", o35: "o35", u25: "u25", u35: "u35", bttsY: "btts_y", bttsN: "btts_n" };
const quoteOf = (q: MatchQuotes | undefined, k: LegKey) => {
  const m = QUOTE_KEY[k];
  return (m && q?.markets[m]?.avg) || null;
};

/** Bookmaker prices of a day's matches, by fixture id (one request per competition). */
async function dayQuotes(compIds: string[], day: string): Promise<Record<string, MatchQuotes>> {
  const p = provider();
  if (!p.getDayMarkets) return {};
  const all = await Promise.all([...new Set(compIds)].map((id) => p.getDayMarkets!(id, day).catch(() => ({}))));
  return Object.assign({}, ...all);
}

async function buildTool(input: Record<string, unknown>, c: Ctx) {
  const size = Math.min(8, Math.max(2, Math.round(Number(input.legs) || 3)));
  const style: ComboStyle = input.style === "balanced" || input.style === "bold" ? input.style : "prudent";
  const want = dayOf(input.day, c.now);
  let pool = await upcomingPool(c.now);
  if (typeof input.competition === "string" && input.competition.trim()) {
    const comp = await competition(input.competition);
    if (!comp) return { error: `competition not found: ${input.competition}` };
    pool = pool.filter((m) => m.comp.id === comp.id);
  }
  const out = Array.isArray(input.exclude_teams) ? input.exclude_teams.map((x) => norm(String(x))).filter(Boolean) : [];
  if (out.length) pool = pool.filter((m) => !out.some((o) => norm(m.home.name).includes(o) || norm(m.away.name).includes(o)));
  const hourOf = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: c.tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));
  const days = [...new Set(pool.map((m) => parisDayOf(Date.parse(m.fixture.date))))].sort();
  // The day asked, else the next day that has enough matches.
  const tryDays = want && days.includes(want) ? [want, ...days.filter((d) => d > want)] : days.filter((d) => !want || d >= want);
  const target = Number(input.target_odds) > 1 ? Math.min(1000, Number(input.target_odds)) : null;
  const askedSize = Number(input.legs) > 0 ? Math.min(8, Math.max(1, Math.round(Number(input.legs)))) : undefined;
  // Real bookmaker prices only when the app has them today; otherwise our estimate.
  const priced = await dailyValue(c.now).then((v) => v.odds).catch(() => false);
  for (const day of tryDays) {
    const list = pool.filter((m) => parisDayOf(Date.parse(m.fixture.date)) === day && (!input.evening_only || hourOf(m.fixture.date) >= 17));
    if (!list.length) continue;
    const quotes = priced ? await dayQuotes(list.map((m) => m.comp.id), day) : {};
    const optionsOf = (m: (typeof list)[number]) =>
      legOptions({ id: m.fixture.id, lh: m.lh, la: m.la }, (k) => quoteOf(quotes[m.fixture.id], k));
    let picked: LegOption[] | null = null;
    if (target) {
      const r = comboForOdds(list.map(optionsOf), target, askedSize);
      if (r && (!askedSize || r.legs.length === askedSize)) picked = r.legs;
    } else {
      const combo = buildCombo(list.map((m) => ({ id: m.fixture.id, lh: m.lh, la: m.la })), size, style);
      if (combo) {
        const byM = new Map(list.map((m) => [m.fixture.id, m]));
        picked = combo.legs.map((l) => optionsOf(byM.get(l.matchId)!).find((o) => o.key === l.key) ?? { ...l, odds: 1 / l.p, real: false });
      }
    }
    if (!picked?.length) continue;
    const byId = new Map(list.map((m) => [m.fixture.id, m]));
    const legs = picked.map((l) => {
      const m = byId.get(l.matchId)!;
      return { match: vs(m.home, m.away), pick: translate(c.locale, `cb_${l.key}`, { h: m.home.name, a: m.away.name }), kickoff: c.when(m.fixture.date), p: l.p, odds: +l.odds.toFixed(2), real: l.real, comp: compLabel(m.comp, c.locale) };
    });
    const p = picked.reduce((x, l) => x * l.p, 1);
    const odds = picked.reduce((x, l) => x * l.odds, 1);
    const oddsReal = picked.every((l) => l.real);
    const kind = target ? "target" : style;
    const name = target ? translate(c.locale, "as_combo_target", { n: legs.length, o: odds.toFixed(2) }) : translate(c.locale, "as_combo_label", { n: legs.length, s: STYLE_LABEL[c.locale][style] });
    const label = `${name} : ${legs.map((l) => `${l.match} : ${l.pick}`).join(" · ")}`.slice(0, 300);
    const card: ComboCard = { kind: "combo", style: kind, p, fair: 1 / p, odds, oddsReal, legs: legs.map(({ comp: _c, ...l }) => l), label };
    c.emit(cardMark(card));
    return {
      shown_to_user_as_card: true,
      day,
      note: day !== want && want ? "Not enough matches on the day asked; this is the next day with enough matches." : undefined,
      target_odds: target,
      total_odds: +odds.toFixed(2),
      odds_real: oddsReal,
      odds_note: oddsReal ? "bookmakers' average prices" : "estimated odds from PredictFoot's chances (1 / chance), not bookmaker prices: real odds at the user's bookmaker may differ",
      combo_chance_pct: +(p * 100).toFixed(p < 0.1 ? 2 : 1),
      legs: legs.map((l) => ({ match: l.match, competition: l.comp, kickoff_local: l.kickoff, pick: l.pick, chance_pct: pct(l.p), odds: l.odds, odds_real: l.real })),
      weakest_leg: legs.reduce((a, b) => (b.p < a.p ? b : a)).pick,
    };
  }
  return { error: `not enough upcoming matches for a ${size}-match ${style} combo${input.evening_only ? " this evening" : ""}. Offer fewer matches, another style or another day.` };
}

async function comboTool(input: { legs?: unknown }, locale: Locale) {
  if (!Array.isArray(input.legs) || !input.legs.length) return { error: "legs required" };
  const legs: LegInput[] = [];
  for (const l of input.legs.slice(0, MAX_LEGS)) {
    if (typeof l?.team_home !== "string" || typeof l?.team_away !== "string") return { error: "each leg needs team_home and team_away" };
    const [a, b] = await Promise.all([team(l.team_home), team(l.team_away)]);
    if (!a || !b) return { error: `club not found: ${!a ? l.team_home : l.team_away}` };
    if (typeof l.scorer === "string" && l.scorer.trim()) legs.push({ team1Id: a.id, team2Id: b.id, scorer: l.scorer });
    else if (isLegKey(l.market)) legs.push({ team1Id: a.id, team2Id: b.id, key: l.market });
    else return { error: `unknown market: ${l.market}` };
  }
  try {
    const { result: r } = await checkLegs(legs, locale);
    return {
      combo_chance_pct: +(r.p * 100).toFixed(1),
      fair_odds: +r.fair.toFixed(2),
      risk_tier: r.tier,
      legs: r.legs.map((l) => ({ leg: l.label, alone_pct: pct(l.p) })),
      weakest_leg: r.weakest?.label ?? null,
      safer_change: r.swap ? { replace: r.swap.from, with: r.swap.to ?? "remove it", new_chance_pct: +(r.swap.p * 100).toFixed(1) } : null,
      bookmaker_margin: { per_leg_pct: 5, average_return_pct_of_stake: Math.round(r.keep * 100) },
      best_shorter_version: r.shorter ? { remove: r.shorter.dropped.map((d) => d.label), new_chance_pct: +(r.shorter.p * 100).toFixed(1) } : null,
      app_link: "/combo",
    };
  } catch (e) {
    return { error: e instanceof Error && e.message === "unknown_scorer" ? "player not found among this match's likely scorers" : "could not score this combo" };
  }
}

async function runTool(name: string, input: Record<string, unknown>, c: Ctx): Promise<object> {
  try {
    if (name === "match_prediction") return await matchTool(input, c);
    if (name === "day_matches") return await dayTool(input, c);
    if (name === "safest_matches") return await safestTool(input, c);
    if (name === "value_bets") return await valueTool(c);
    if (name === "day_combos") return await combosTool(c);
    if (name === "week_matches") return { matches: await weekTool(c) };
    if (name === "competition_info") return await competitionTool(input, c);
    if (name === "team_info") return await teamTool(input, c);
    if (name === "our_results") return await resultsTool(c);
    if (name === "check_combo") return await comboTool(input, c.locale);
    if (name === "build_combo") return await buildTool(input, c);
    if (name === "remember_preference") {
      const note = txt(input.note, 140);
      if (!note) return { error: "note required" };
      c.emit(noteMark(note));
      return { saved: true };
    }
    return { error: "unknown tool" };
  } catch (err) {
    console.error(`[assistant] tool ${name} failed:`, err instanceof Error ? err.message : err);
    return { error: "data unavailable right now" };
  }
}

/** What the user reads when the AI itself cannot answer (never the technical reason). */
const DOWN: Record<Locale, string> = {
  fr: "L'IA PredictFoot est momentanément indisponible. Réessaie dans quelques minutes ; en attendant, toutes les analyses, Les plus sûrs et les combinés restent accessibles dans l'app.",
  en: "PredictFoot's AI is briefly unavailable. Please try again in a few minutes; meanwhile every analysis, the safest picks and the combos are still in the app.",
  es: "La IA de PredictFoot no está disponible por un momento. Vuelve a intentarlo en unos minutos; mientras tanto, los análisis, los más seguros y las combinadas siguen en la app.",
};


/** Streams the assistant's answer as plain text. Tool calls run between turns. */
export function assistantStream(locale: Locale, history: ChatTurn[], message: string, context: AssistantContext = {}): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const now = Date.now();
  const tz = context.tz ?? TZ_DEFAULT;
  let out: ReadableStreamDefaultController<Uint8Array> | null = null;
  const c: Ctx = { locale, now, tz, when: whenFor(locale, tz), emit: (m) => out?.enqueue(enc.encode(m)) };
  // The long, fixed part is cached (cheaper on every message and every tool round); the
  // context that changes (date, page, open match) comes after it.
  const system: Anthropic.Beta.Messages.BetaTextBlockParam[] = [
    { type: "text", text: ASSISTANT_SYSTEM(locale), cache_control: { type: "ephemeral" } },
    { type: "text", text: contextBlock(locale, context, now) },
  ];
  return new ReadableStream({
    async start(controller) {
      out = controller;
      const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [...history.slice(-10), { role: "user", content: message }];
      let wroteAny = false;
      try {
        for (let turn = 0; turn < 6; turn++) {
          const stream = anthropic().beta.messages.stream({
            model: MODEL,
            max_tokens: 3000,
            betas: BETAS,
            fallbacks: "default",
            output_config: { effort: "low" },
            system,
            tools: [...TOOLS, webSearch(MODEL, 2)],
            messages,
          });
          let wrote = false;
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
              controller.enqueue(enc.encode(ev.delta.text));
              wrote = wroteAny = true;
            }
          }
          const final = await stream.finalMessage();
          if (final.stop_reason === "refusal") {
            if (!wroteAny) controller.enqueue(enc.encode(ASSISTANT_DOWN_MARK + DOWN[locale]));
            break;
          }
          if (final.stop_reason === "pause_turn") {
            messages.push({ role: "assistant", content: final.content });
            continue;
          }
          if (final.stop_reason !== "tool_use") break;
          // Text written before a tool call ends with no space; keep the next turn apart.
          if (wrote) controller.enqueue(enc.encode("\n\n"));
          messages.push({ role: "assistant", content: final.content });
          const calls = final.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
          // Independent lookups: run them together, answer them in one message.
          const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = await Promise.all(
            calls.map(async (b) => {
              const input = b.input && typeof b.input === "object" ? (b.input as Record<string, unknown>) : null;
              const out = input ? await runTool(b.name, input, c) : { error: "INVALID_JSON" };
              return { type: "tool_result" as const, tool_use_id: b.id, content: JSON.stringify(out), is_error: "error" in out };
            }),
          );
          messages.push({ role: "user", content: results });
        }
      } catch (err) {
        console.error("[assistant] failed:", err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err instanceof Error ? err.message : err);
        controller.enqueue(enc.encode((wroteAny ? "\n\n" : "") + ASSISTANT_DOWN_MARK + DOWN[locale]));
      } finally {
        controller.close();
      }
    },
  });
}


/* ---------- "Analyse mon combiné": the written verdict ---------- */

export function templateVerdict(r: LabelledCheck, locale: Locale) {
  const tier = translate(locale, `cc_tier_${r.tier}`);
  let s = translate(locale, "cc_v_main", { tier, p: pctStr(r.p), n: r.legs.length });
  if (r.weakest) s += " " + translate(locale, "cc_v_weak", { leg: r.weakest.label, p: pctStr(r.weakest.p) });
  if (r.swap) s += " " + translate(locale, r.swap.to ? "cc_v_swap" : "cc_v_drop", { from: r.swap.from, to: r.swap.to ?? "", p: pctStr(r.swap.p) });
  if (r.legs.length >= 3) s += " " + translate(locale, "cc_v_margin", { k: Math.round(r.keep * 100) });
  if (r.shorter) s += " " + translate(locale, "cc_v_short", { n: r.shorter.legs, p: pctStr(r.shorter.p) });
  return s;
}

const pctStr = (p: number) => (p < 0.001 ? "< 0.1" : p < 0.1 ? (p * 100).toFixed(1) : String(Math.round(p * 100)));

/** Claude explains the rating from our numbers; the template answers when AI is off or fails. */
export async function comboVerdict(r: LabelledCheck, byId: Map<string, CheckedMatch>, locale: Locale): Promise<{ text: string; source: "claude" | "template" }> {
  const fallback = { text: templateVerdict(r, locale), source: "template" as const };
  if (!aiEnabled()) return fallback;
  const facts = {
    combo_chance_pct: +(r.p * 100).toFixed(1),
    risk_tier: r.tier,
    legs: r.legs.map((l) => ({ match: `${byId.get(l.match)!.home.name} vs ${byId.get(l.match)!.away.name}`, leg: l.label, alone_pct: pct(l.p) })),
    weakest_leg: r.weakest?.label ?? null,
    safer_change: r.swap ? { replace: r.swap.from, with: r.swap.to ?? "remove it", new_chance_pct: +(r.swap.p * 100).toFixed(1) } : null,
    bookmaker_margin: { per_leg_pct: 5, average_return_pct_of_stake: Math.round(r.keep * 100) },
    best_shorter_version: r.shorter ? { remove: r.shorter.dropped.map((d) => d.label), legs_left: r.shorter.legs, new_chance_pct: +(r.shorter.p * 100).toFixed(1) } : null,
    matches: [...byId.values()].map((m) => {
      const f = matchFacts(m.P, null);
      return { match: f.match, probabilities_pct: f.probabilities_pct, expected_goals: f.expected_goals, form: { home: f.form.home.last5, away: f.form.away.last5 } };
    }),
  };
  try {
    const res = await anthropic().beta.messages.create(
      {
        model: MODEL,
        max_tokens: 1500,
        betas: BETAS,
        fallbacks: "default",
        output_config: { effort: "low" },
        system: `You rate football combos (accumulators) for PredictFoot users. Reply in ${LANG_NAME[locale]}.
- Use ONLY the numbers in the facts. Never invent injuries, news or statistics. These are model estimates, not certainties.
- No stake suggestions, never call a bet sure.
- Plain text, no markdown, no emojis, 80-140 words.`,
        messages: [
          {
            role: "user",
            content: `Explain this combo's rating to the user: start with the risk tier and the overall chance, then say which legs weigh most and why (with the match facts), then the safer change if there is one. For 3 legs or more, say plainly what the bookmaker's margin costs (average_return_pct_of_stake: margins multiply with every leg), and mention best_shorter_version when there is one. Leg labels must stay exactly as given.

Facts:
${JSON.stringify(facts)}`,
          },
        ],
      },
      { timeout: 45_000 },
    );
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return res.stop_reason === "refusal" || !text ? fallback : { text, source: "claude" };
  } catch (err) {
    console.error("[ai] combo verdict failed:", err instanceof Error ? err.message : err);
    return fallback;
  }
}

/* ---------- bet log: reading a pasted bet slip ---------- */

/** Extracts the selections, total odds and stake of a pasted bet slip. Null when AI is off or unsure. */
export async function parseCouponAI(text: string): Promise<ParsedCoupon | null> {
  if (!aiEnabled()) return null;
  try {
    const res = await anthropic().beta.messages.create(
      {
        model: MODEL,
        max_tokens: 1500,
        betas: BETAS,
        fallbacks: "default",
        output_config: {
          effort: "low",
          format: {
            type: "json_schema",
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                legs: { type: "array", items: { type: "string" }, description: "One short line per selection: match and bet, e.g. 'PSG - Marseille : victoire PSG (1.65)'." },
                total_odds: { type: ["number", "null"], description: "Total odds of the slip; the product of the selection odds if no total is shown; null if unknown." },
                stake: { type: ["number", "null"], description: "Amount staked, as a number without currency; null if not shown." },
              },
              required: ["legs", "total_odds", "stake"],
            },
          },
        },
        system: "You read football bet slips pasted by users (any bookmaker, any language). Extract only what is written; never guess a number that is not on the slip, except the total odds as the product of the selection odds.",
        messages: [{ role: "user", content: `Bet slip:\n<<<\n${text}\n>>>` }],
      },
      { timeout: 25_000 },
    );
    const raw = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const j = JSON.parse(raw) as { legs: string[]; total_odds: number | null; stake: number | null };
    const legs = (j.legs ?? []).map((l) => String(l).slice(0, 120)).slice(0, 20);
    if (!legs.length) return null;
    const label = legs.length === 1 ? legs[0] : `Combiné ${legs.length} sélections : ${legs.join(" · ")}`;
    return { label: label.slice(0, 300), legs, odds: j.total_odds && j.total_odds >= 1 ? +j.total_odds.toFixed(2) : null, stake: j.stake && j.stake > 0 ? j.stake : null };
  } catch (err) {
    console.error("[ai] coupon parse failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
