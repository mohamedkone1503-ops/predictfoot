import { analysisFor, aiEnabled } from "@/lib/ai";
import { provider } from "@/lib/data";
import { bad, compLabel, guard, json, localeOf } from "@/lib/http";
import { predictFor } from "@/lib/service";
import { currentAccount, matchKey } from "@/lib/account";
import { decoyAnalysis } from "@/lib/decoy";
import { translate } from "@/lib/i18n";
import { templateAnalysis } from "@/lib/narrative";
import { allow, callerId } from "@/lib/scan/limits";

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
    // Free part only (summary and first scenario) unless this match was unlocked today.
    const full = acc === undefined || acc.unlocked.includes(matchKey(P.home.id, P.away.id));
    // Each AI preview costs money. A free preview uses the AI only for a real match still to
    // come (a small, shared and cached set); any other pair of teams gets the built-in text,
    // so nobody can run up the AI bill by asking for thousands of made-up matches.
    if (!full && !allow(`analysis:${callerId(req, acc?.id)}`, 30, 10 * 60_000)) return bad("rate_limited", 429);
    // Free accounts only read the summary: a few AI previews a day each, then the built-in text.
    const freeAI = !full && Boolean(P.fixture && !P.finished) && allow(`freeai:${acc?.id ?? callerId(req)}`, 15, 24 * 3600e3);
    const useAI = full || freeAI;
    const name = compLabel(comp, locale);
    const analysis = useAI ? await analysisFor(P, locale, name) : templateAnalysis(P, locale, name);
    return json({ analysis: full ? analysis : decoyAnalysis(analysis, translate(locale, "fakeScen"), translate(locale, "fakeScenD")) });
  });
}
