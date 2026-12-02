import { analysisFor, aiEnabled } from "@/lib/ai";
import { provider } from "@/lib/data";
import { bad, compLabel, guard, json, localeOf } from "@/lib/http";
import { predictFor } from "@/lib/service";
import { currentAccount, matchKey } from "@/lib/account";
import { decoyAnalysis } from "@/lib/decoy";
import { translate } from "@/lib/i18n";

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
    const acc = await currentAccount();
    if (acc === null) return bad("Connecte-toi pour lancer une analyse.", 401);
    const analysis = await analysisFor(P, locale, compLabel(comp, locale));
    // Free part only (summary and first scenario) unless this match was unlocked today.
    const full = acc === undefined || acc.unlocked.includes(matchKey(P.home.id, P.away.id));
    return json({ analysis: full ? analysis : decoyAnalysis(analysis, translate(locale, "fakeScen"), translate(locale, "fakeScenD")) });
  });
}
