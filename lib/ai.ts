// Claude-powered texts: match analysis (structured output) and the match chat (streaming).
// Everything degrades to the template engine when ANTHROPIC_API_KEY is not set or a call fails.
import Anthropic from "@anthropic-ai/sdk";
import { unstable_cache } from "next/cache";
import type { Prediction } from "./engine";
import { pct, type Locale } from "./locale";
import { templateAnalysis, type Analysis } from "./narrative";
import { parseSections } from "./sections";
import { legLabelEn, suggestCombos } from "./combos";

// Costs: every text is short and built from our own numbers, so the cheapest model does the job.
// Claude Haiku 5.5 costs $0.10 / $0.50 per million tokens, 40x less than Opus 5.5.
// AI_MODEL / AI_MODEL_ANALYSIS (Vercel env vars) switch to a stronger model without a code change.
export const MODEL = process.env.AI_MODEL || "claude-haiku-5-5";
/** The match analysis (the flagship text). Cached per match, so its cost is shared by every user. */
export const MODEL_ANALYSIS = process.env.AI_MODEL_ANALYSIS || MODEL;
export const BETAS = ["server-side-fallback-2026-07-01"];
/** Haiku has no web search with dynamic filtering; the basic version is enough for a few news checks. */
export const webSearch = (model: string, maxUses: number) =>
  ({ type: model.startsWith("claude-haiku") ? "web_search_20250305" : "web_search_20260209", name: "web_search", max_uses: maxUses }) as const;
export const LANG_NAME: Record<Locale, string> = { fr: "French", en: "English", es: "Spanish" };

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);
let client: Anthropic | null = null;
export const anthropic = () => (client ??= new Anthropic());

/** The only facts Claude may use. Numbers come from our model, never from Claude. */
export function matchFacts(P: Prediction, compName: string | null) {
  const f = (x: Prediction["form"]["h"]) => ({ last5: x.rs.join(""), pts: x.pts, season_wdl: `${x.season.w}-${x.season.d}-${x.season.l}` });
  return {
    match: `${P.home.name} vs ${P.away.name}`,
    competition: compName,
    kickoff: P.fixture?.date ?? null,
    neutral_ground: P.neutral,
    final_score: P.finished ? `${P.finished.hs}-${P.finished.as}` : null,
    expected_goals: { home: +P.lh.toFixed(2), away: +P.la.toFixed(2) },
    probabilities_pct: { home: pct(P.pH), draw: pct(P.pD), away: pct(P.pA), both_score: pct(P.btts), over_2_5: pct(P.over["2.5"]), over_1_5: pct(P.over["1.5"]), over_3_5: pct(P.over["3.5"]) },
    top_scores: P.scores.slice(0, 4).map((s) => `${s.s} (${pct(s.p)}%)`),
    model_confidence: P.conf,
    form: { home: f(P.form.h), away: f(P.form.a) },
    season_rates: {
      home: { played: P.rates.h.n, scored_pg: +P.rates.h.gf.toFixed(2), conceded_pg: +P.rates.h.ga.toFixed(2), clean_sheets: P.rates.h.cs },
      away: { played: P.rates.a.n, scored_pg: +P.rates.a.gf.toFixed(2), conceded_pg: +P.rates.a.ga.toFixed(2), clean_sheets: P.rates.a.cs },
    },
    head_to_head: P.h2h.map((g) => ({ date: g.date.slice(0, 10), score: `${g.homeId === P.home.id ? P.home.name : P.away.name} ${g.hs}-${g.as} ${g.homeId === P.home.id ? P.away.name : P.home.name}` })),
    comparison_home_share_pct: { attack: pct(P.cmp.att), defence: pct(P.cmp.def), form: pct(P.cmp.form), h2h: pct(P.cmp.h2h) },
    suggested_combos: suggestCombos(P.lh, P.la).map((c) => ({
      profile: c.profile,
      legs: c.legs.map((l) => legLabelEn(l.key, P.home.name, P.away.name)),
      chance_pct: pct(c.p),
    })),
  };
}

/** How the assistant names itself to users. Visible labels live in lib/dict.json (ai_name, ai_done). */
export const AI_IDENTITY = `You are PredictFoot's AI (in French: "l'IA PredictFoot"). You have no other name. When you introduce yourself or are asked who you are, say you are PredictFoot's AI. If asked which underlying model or company powers you, say you run on a general-purpose language model from a third-party provider, combined with PredictFoot's own statistical model; never claim PredictFoot trained the language model.`;

const SYSTEM = `You are PredictFoot's match analyst. You write short, concrete football previews for fans.
Rules:
- Use ONLY the facts in the JSON you are given. Never invent injuries, line-ups, transfers, quotes or statistics.
- Every number you mention must appear in the facts. Percentages are model probabilities, not certainties.
- No betting advice, no odds, no stake suggestions.
- Plain, lively sentences. No markdown, no emojis, no bullet characters.
${AI_IDENTITY}`;

const SYSTEM_ANALYSIS = `${SYSTEM}
- Exception: you may also use recent news you found with web search (injuries, suspensions, returns). Never state a news item you did not find.
- Model numbers (probabilities, expected goals, form) always come from the facts, never from the web.`;

const ANALYSIS_FORMAT = `Answer with exactly these sections and nothing else, keeping the markers in English:
[SUMMARY]
Quick summary in 3 sentences: context of the match, the latest news that matters (only if you found it), and the form of both sides.
[SCENARIO_1]
The most likely scenario, as one vivid paragraph of 90-140 words: how the game should unfold tactically, which side controls it, where the goals come from, and the outcome the model's numbers point to.
[SCENARIO_2]
A 3-6 word title on the first line, then one paragraph of 40-70 words for the second most likely course of the match, with its probability.
[SCENARIO_3]
A 3-6 word title on the first line, then one paragraph of 40-70 words for a third scenario built around the goals line or both teams scoring, with its probability.
[COMBOS]
One line per entry of suggested_combos, in the same order, numbered "1.", "2.", "3.": one sentence (15-30 words) on why those legs fit this match, using the facts. Do not change the legs or their chances, and do not tell the reader to bet.`;

/** How long one match analysis is reused for everyone (news can move within a day). */
const ANALYSIS_TTL = 6 * 3600;

/**
 * The match analysis, shared by every user who opens the same match in the same language for 6 hours.
 * Only Claude's texts are cached: a failure falls back to the template and is retried next time.
 */
export async function analysisFor(P: Prediction, locale: Locale, compName: string | null): Promise<Analysis> {
  const fallback = () => templateAnalysis(P, locale, compName);
  if (!aiEnabled()) return fallback();
  const key = ["analysis", MODEL_ANALYSIS, P.home.id, P.away.id, locale, P.fixture?.date ?? "", P.finished ? `${P.finished.hs}-${P.finished.as}` : ""];
  try {
    return await unstable_cache(() => claudeAnalysis(P, locale, compName), key, { revalidate: ANALYSIS_TTL })();
  } catch (err) {
    console.error("[ai] analysis failed, using template:", err instanceof Error ? err.message : err);
    return fallback();
  }
}

/** Throws instead of returning the template, so a failure is never cached. */
async function claudeAnalysis(P: Prediction, locale: Locale, compName: string | null): Promise<Analysis> {
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    {
      role: "user",
      content: `Write the preview in ${LANG_NAME[locale]}.

First, use web search (at most 2 searches) to check the latest news for this match: injuries, suspensions, returns, coach comments, recent results. Use only news from the last 3 weeks that you actually found; if you find nothing reliable, say nothing about news.

${ANALYSIS_FORMAT}

Model facts:
${JSON.stringify(matchFacts(P, compName))}`,
    },
  ];
  let usedWeb = false;
  let text = "";
  for (let turn = 0; turn < 3; turn++) {
    const res = await anthropic().beta.messages.create(
      {
        model: MODEL_ANALYSIS,
        max_tokens: 8000,
        betas: BETAS,
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: SYSTEM_ANALYSIS,
        tools: [webSearch(MODEL_ANALYSIS, 2)],
        messages,
      },
      { timeout: 120_000 },
    );
    if (res.stop_reason === "refusal") throw new Error("refusal");
    for (const b of res.content) {
      if (b.type === "server_tool_use") usedWeb = true;
      if (b.type === "text") text += b.text;
    }
    if (res.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: res.content });
  }
  // Keep only what follows the first marker (Claude may narrate its searches first).
  const at = text.indexOf("[SUMMARY]");
  const parsed = at >= 0 ? parseSections(text.slice(at)) : null;
  if (!parsed) throw new Error("unparsable analysis");
  return { ...parsed, source: "claude", news: usedWeb };
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

/** Streams the assistant's answer as plain text chunks. */
export function chatStream(P: Prediction, locale: Locale, compName: string | null, history: ChatTurn[], message: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      try {
        const stream = anthropic().beta.messages.stream({
          model: MODEL,
          max_tokens: 1500,
          betas: BETAS,
          fallbacks: "default",
          output_config: { effort: "low" },
          system: `${SYSTEM}
- You answer questions about one match. Reply in ${LANG_NAME[locale]}, in at most 120 words.
- If the question is not about this match or football, say briefly that you only cover this match.
- If the facts do not contain the answer, say so plainly.

Facts:
${JSON.stringify(matchFacts(P, compName))}`,
          messages: [...history.slice(-10), { role: "user", content: message }],
        });
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") controller.enqueue(enc.encode(ev.delta.text));
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(enc.encode("…"));
      } catch (err) {
        console.error("[ai] chat failed:", err instanceof Error ? err.message : err);
        controller.enqueue(enc.encode("\n[erreur IA]"));
      } finally {
        controller.close();
      }
    },
  });
}
