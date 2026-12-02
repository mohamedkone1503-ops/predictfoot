// Claude-powered texts: match analysis (structured output) and the match chat (streaming).
// Everything degrades to the template engine when ANTHROPIC_API_KEY is not set or a call fails.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Prediction } from "./engine";
import { pct, type Locale } from "./i18n";
import { templateAnalysis, type Analysis } from "./narrative";

export const MODEL = "claude-opus-5-5";
const BETAS = ["server-side-fallback-2026-07-01"];
const LANG_NAME: Record<Locale, string> = { fr: "French", en: "English", es: "Spanish" };

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);
let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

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
  };
}

const SYSTEM = `You are PredictFoot's match analyst. You write short, concrete football previews for fans.
Rules:
- Use ONLY the facts in the JSON you are given. Never invent injuries, line-ups, transfers, quotes or statistics.
- Every number you mention must appear in the facts. Percentages are model probabilities, not certainties.
- No betting advice, no odds, no stake suggestions.
- Plain, lively sentences. No markdown, no emojis, no bullet characters.`;

const AnalysisSchema = z.object({
  summary: z.string().describe("2-3 sentences: context, form of both sides, who the model favours and why"),
  scenario: z.array(z.string()).describe("Exactly 3 short paragraphs describing the most likely course of the match"),
  alternatives: z
    .array(z.object({ title: z.string().describe("3-6 words"), detail: z.string().describe("One sentence with its probability") }))
    .describe("Exactly 3 alternative scenarios: second most likely result, goals line, both teams to score"),
});

export async function analysisFor(P: Prediction, locale: Locale, compName: string | null): Promise<Analysis> {
  const fallback = templateAnalysis(P, locale, compName);
  if (!aiEnabled()) return fallback;
  try {
    const res = await anthropic().beta.messages.parse(
      {
        model: MODEL,
        max_tokens: 16000,
        betas: BETAS,
        fallbacks: "default",
        output_config: { effort: "medium", format: betaZodOutputFormat(AnalysisSchema) },
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: `Write the preview in ${LANG_NAME[locale]}.\n\nFacts:\n${JSON.stringify(matchFacts(P, compName))}`,
          },
        ],
      },
      { timeout: 90_000 },
    );
    if (res.stop_reason === "refusal" || !res.parsed_output) return fallback;
    const o = res.parsed_output;
    return {
      summary: o.summary,
      scenario: o.scenario.slice(0, 4),
      alternatives: o.alternatives.slice(0, 3),
      source: "claude",
    };
  } catch (err) {
    console.error("[ai] analysis failed, using template:", err instanceof Error ? err.message : err);
    return fallback;
  }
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
          max_tokens: 4000,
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
