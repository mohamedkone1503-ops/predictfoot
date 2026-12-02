import { provider } from "@/lib/data";
import { bad, compLabel, guard, json, localeOf } from "@/lib/http";
import { templateAnalysis } from "@/lib/narrative";
import { predictFor } from "@/lib/service";
import { aiEnabled } from "@/lib/ai";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { team1Id, team2Id } = body ?? {};
  if (typeof team1Id !== "string" || typeof team2Id !== "string") return bad("team1Id et team2Id requis");
  if (team1Id === team2Id) return bad("Choisis deux équipes différentes.");
  const locale = localeOf(body?.locale);
  return guard(async () => {
    const P = await predictFor(team1Id, team2Id);
    if (!P) return bad("Équipe introuvable", 404);
    const comp = P.fixture ? await provider().getCompetition(P.fixture.compId) : null;
    const compName = compLabel(comp, locale);
    return json({ prediction: P, comp, analysis: templateAnalysis(P, locale, compName), ai: aiEnabled(), provider: provider().id });
  });
}
