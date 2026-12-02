import { analysisFor, aiEnabled } from "@/lib/ai";
import { provider } from "@/lib/data";
import { bad, compLabel, guard, json, localeOf } from "@/lib/http";
import { predictFor } from "@/lib/service";

export const maxDuration = 120;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { team1Id, team2Id } = body ?? {};
  if (typeof team1Id !== "string" || typeof team2Id !== "string") return bad("team1Id et team2Id requis");
  if (!aiEnabled()) return bad("IA non configurée", 503);
  const locale = localeOf(body?.locale);
  return guard(async () => {
    const P = await predictFor(team1Id, team2Id);
    if (!P) return bad("Équipe introuvable", 404);
    const comp = P.fixture ? await provider().getCompetition(P.fixture.compId) : null;
    return json({ analysis: await analysisFor(P, locale, compLabel(comp, locale)) });
  });
}
