import type { Analysis } from "./narrative";

/** Parse the fixed section markers the analysis prompt asks for. */
export function parseSections(text: string): Pick<Analysis, "summary" | "scenario" | "alternatives" | "combos"> | null {
  const grab = (tag: string) => {
    const m = text.match(new RegExp(`\\[${tag}\\]\\s*([\\s\\S]*?)(?=\\n\\s*\\[[A-Z_0-9]+\\]|$)`));
    return m ? m[1].trim() : "";
  };
  const clean = (x: string) => x.replace(/[*#_`]/g, "").replace(/\s+\n/g, "\n").trim();
  const summary = clean(grab("SUMMARY"));
  const s1 = clean(grab("SCENARIO_1"));
  const alt = ["SCENARIO_2", "SCENARIO_3"].map((k) => {
    const body = clean(grab(k));
    const [first, ...rest] = body.split("\n");
    const title = first.replace(/^(titre|title|título)\s*:\s*/i, "").trim();
    return { title, detail: rest.join(" ").trim() };
  });
  if (!summary || !s1 || alt.some((a) => !a.title || !a.detail)) return null;
  // Optional: one line per suggested combo, "1. ...", "2. ...", "3. ...".
  const combos = clean(grab("COMBOS"))
    .split("\n")
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
  return { summary, scenario: [s1.replace(/\n+/g, " ")], alternatives: alt, ...(combos.length ? { combos } : {}) };
}
