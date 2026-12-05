// The global PredictFoot assistant: answers any football question, using our model's
// numbers through tools (match predictions with several scenarios and likely scorers,
// the week's big matches, and scoring a combo the user describes).
import type Anthropic from "@anthropic-ai/sdk";
import { AI_IDENTITY, aiEnabled, anthropic, BETAS, LANG_NAME, matchFacts, MODEL, webSearch, type ChatTurn } from "./ai";
import { provider } from "./data";
import { pct, translate, type Locale } from "./i18n";
import { markets } from "./markets";
import { predictFor, weekPicks } from "./service";
import { checkLegs, isLegKey, MAX_LEGS, scorersFor, type CheckedMatch, type LabelledCheck, type LegInput } from "./comboService";
import { LEG_KEYS } from "./combos";
import { APP_GUIDE } from "./appGuide";
import { compLabel } from "./http";
import type { ParsedCoupon } from "./betlog";

type Tool = Anthropic.Beta.Messages.BetaToolUnion;

const TOOLS: Tool[] = [
  {
    name: "match_prediction",
    description:
      "PredictFoot model prediction for one match between two clubs: win/draw/loss chances, expected goals, likely exact scores, goals lines, both teams to score, half-time, handicaps, form, head-to-head and, when available, the players most likely to score. Call it for any question about a specific match or two clubs.",
    input_schema: {
      type: "object",
      properties: {
        team_a: { type: "string", description: "First club, as the user wrote it (e.g. 'PSG', 'FC Barcelone')." },
        team_b: { type: "string", description: "Second club." },
      },
      required: ["team_a", "team_b"],
    },
    eager_input_streaming: true,
  },
  {
    name: "week_matches",
    description: "The biggest matches of the next 7 days across the covered competitions, with model chances. Call it for 'what are the matches this week', 'which match to watch', etc.",
    input_schema: { type: "object", properties: {} },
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
- Numbers about matches come ONLY from your tools. Never invent injuries, line-ups, statistics or probabilities. Percentages are model estimates, not certainties.
- Never promise a win or call a bet certain, and give no stake amounts yourself. You may explain chances and risk. Explaining PredictFoot's own sections (Les plus sûrs, value bets, etc.) is always allowed.
- You answer any football question: matches, teams, competitions, rules, tactics, betting markets explained, and how PredictFoot works.
- For anything about a specific match, ALWAYS call match_prediction first, and use only its numbers. Never make up a probability.
- When you discuss a match, give varied scenarios, not just one: the most likely outcome, a credible alternative, the goals picture (over/under, both teams score), and the likely scorers when the tool gives them. Give each its chance.
- When the user proposes a combo, call check_combo, then give the chance, the risk tier, why (which leg weighs most) and the safer change. Remind them it is a model estimate, never a certainty.
- You may use web search for recent news (injuries, suspensions, results) and say what you found; never state news you did not find.
- General football questions are welcome: rules (offside, VAR, extra time, penalties), betting vocabulary (1N2, double chance, handicap, Asian handicap, over/under, both teams score, draw no bet, half-time/full-time, accumulators, odds and implied probability), clubs, players, competitions, history, tactics. Explain simply with a short concrete example.
- For a club's form, stats or next match, use match_prediction or week_matches; for very recent news, web search. General knowledge may come from what you know: say when you are not sure or when it may be outdated, and never invent numbers.
- If the question has nothing to do with football or PredictFoot, say briefly that you only cover football and the app.
- Gambling involves risk: when it fits, remind briefly to bet only what one can afford to lose (the Carnet de paris budget limit helps).
- At most 200 words. Short paragraphs; you may use simple "- " lists. No markdown headings, no bold.
${APP_GUIDE}`;

async function team(name: string) {
  const found = await provider().searchTeams(String(name).slice(0, 60));
  return found[0] ?? null;
}

async function matchTool(input: { team_a?: unknown; team_b?: unknown }, locale: Locale) {
  if (typeof input.team_a !== "string" || typeof input.team_b !== "string") return { error: "team_a and team_b required" };
  const [a, b] = await Promise.all([team(input.team_a), team(input.team_b)]);
  if (!a || !b) return { error: `club not found: ${!a ? input.team_a : input.team_b}` };
  const P = await predictFor(a.id, b.id);
  if (!P) return { error: "no prediction for this pair" };
  const comp = P.fixture ? await provider().getCompetition(P.fixture.compId) : null;
  const m = markets(P.lh, P.la);
  const scorers = await scorersFor(P).catch(() => null);
  return {
    ...matchFacts(P, compLabel(comp, locale)),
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
      : "not available with the current data plan",
  };
}

async function weekTool(locale: Locale) {
  const w = await weekPicks(15);
  return w.map((x) => ({
    match: `${x.home.name} vs ${x.away.name}`,
    competition: compLabel(x.comp, locale),
    kickoff: x.fixture.date,
    chances_pct: { home: pct(x.pr[0]), draw: pct(x.pr[1]), away: pct(x.pr[2]) },
  }));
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
    };
  } catch (e) {
    return { error: e instanceof Error && e.message === "unknown_scorer" ? "player not found among this match's likely scorers" : "could not score this combo" };
  }
}

async function runTool(name: string, input: Record<string, unknown>, locale: Locale) {
  try {
    if (name === "match_prediction") return await matchTool(input, locale);
    if (name === "week_matches") return await weekTool(locale);
    if (name === "check_combo") return await comboTool(input, locale);
    return { error: "unknown tool" };
  } catch (err) {
    console.error("[assistant] tool failed:", err instanceof Error ? err.message : err);
    return { error: "data unavailable right now" };
  }
}

/** Streams the assistant's answer as plain text. Tool calls run between turns. */
export function assistantStream(locale: Locale, history: ChatTurn[], message: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [...history.slice(-10), { role: "user", content: message }];
      try {
        for (let turn = 0; turn < 6; turn++) {
          const stream = anthropic().beta.messages.stream({
            model: MODEL,
            max_tokens: 3000,
            betas: BETAS,
            fallbacks: "default",
            output_config: { effort: "low" },
            system: ASSISTANT_SYSTEM(locale),
            tools: [...TOOLS, webSearch(MODEL, 1)],
            messages,
          });
          let wrote = false;
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
              controller.enqueue(enc.encode(ev.delta.text));
              wrote = true;
            }
          }
          const final = await stream.finalMessage();
          if (final.stop_reason === "refusal") {
            controller.enqueue(enc.encode("…"));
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
          const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
          for (const b of final.content) {
            if (b.type !== "tool_use") continue;
            const input = b.input && typeof b.input === "object" ? (b.input as Record<string, unknown>) : null;
            const out = input ? await runTool(b.name, input, locale) : { error: "INVALID_JSON" };
            results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out), is_error: "error" in out });
          }
          messages.push({ role: "user", content: results });
        }
      } catch (err) {
        console.error("[assistant] failed:", err instanceof Error ? err.message : err);
        controller.enqueue(enc.encode("\n[erreur IA]"));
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
