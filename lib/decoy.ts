// What sits under the blur for users without a subscription: placeholders, never real numbers.
import { scoreMatrix, type Prediction } from "./engine.ts";
import type { Analysis } from "./narrative";

/** Placeholder numbers shown under the blur, so the real ones never reach a free user's screen. */
export function decoyOf(P: Prediction): Prediction {
  const lh = 1.7;
  const la = 0.9;
  return {
    ...P,
    ...scoreMatrix(lh, la),
    lh,
    la,
    conf: "moderate",
    cmp: { att: 0.64, def: 0.41, form: 0.58, h2h: 0.5, overall: 0.61 },
    h2h: [],
    why: { ...P.why, h: { ...P.why.h, att: 1.2, def: 0.9, form: 1 }, a: { ...P.why.a, att: 0.9, def: 1.1, form: 1 } },
  };
}

export function decoyAnalysis(N: Analysis, title: string, detail: string): Analysis {
  // The main scenario is for subscribers too: only the summary stays readable.
  return { ...N, scenario: [detail, detail], alternatives: [1, 2, 3].map(() => ({ title, detail })), combos: undefined };
}
