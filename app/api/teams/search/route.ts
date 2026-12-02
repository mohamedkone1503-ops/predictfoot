import { provider } from "@/lib/data";
import { guard, json } from "@/lib/http";
import type { Team } from "@/lib/types";

// Nicknames people type that are not part of the official club name.
const ALIASES: Record<string, string> = {
  psg: "Paris Saint-Germain",
  om: "Marseille",
  ol: "Lyon",
  losc: "Lille",
  barca: "Barcelona",
  "man utd": "Manchester United",
  "man united": "Manchester United",
  manu: "Manchester United",
  "man city": "Manchester City",
  city: "Manchester City",
  spurs: "Tottenham",
  juve: "Juventus",
  bvb: "Dortmund",
  atleti: "Atletico",
  "inter milan": "Inter",
  "ac milan": "Milan",
  gladbach: "Monchengladbach",
};
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 60);
  if (q.trim().length < 2) return json({ teams: [] });
  return guard(async () => {
    const p = provider();
    const alias = ALIASES[norm(q)];
    const lists = await Promise.all([alias ? p.searchTeams(alias) : Promise.resolve([] as Team[]), p.searchTeams(q)]);
    const seen = new Set<string>();
    const teams = lists.flat().filter((t) => !seen.has(t.id) && seen.add(t.id));
    return json({ teams: teams.slice(0, 12) });
  });
}
