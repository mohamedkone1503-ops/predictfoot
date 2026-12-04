import { provider } from "@/lib/data";
import { bad, compLabel, guard, json, localeOf } from "@/lib/http";
import { templateAnalysis } from "@/lib/narrative";
import { matchReliability, predictFor } from "@/lib/service";
import { aiEnabled } from "@/lib/ai";
import { consumeAnalysis, currentAccount, matchKey } from "@/lib/account";
import { PLANS } from "@/lib/plans";
import { decoyAnalysis, decoyOf } from "@/lib/decoy";
import { translate } from "@/lib/i18n";
import { track } from "@/lib/activity";
import { recordAnalysis } from "@/lib/historyStore";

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
    const analysis = templateAnalysis(P, locale, compName);
    // Reliability index of an upcoming match (pure statistics, no AI); subscribers only.
    const relOf = () => (P.fixture && !P.finished ? matchReliability(P.fixture, P.home, P.away).catch(() => null) : Promise.resolve(null));
    const acc = await currentAccount();
    // Demo mode (no accounts configured): the browser decides what to show, as before.
    if (acc === undefined) return json({ prediction: P, comp, analysis, rel: await relOf(), ai: aiEnabled(), provider: provider().id });
    if (acc === null) return bad("Connecte-toi pour lancer une analyse.", 401);
    // Real accounts: the server decides. Without a plan, or once today's allowance is used,
    // the premium part is replaced by placeholders before it leaves the server.
    // A finished match is a look back, not a tip: subscribers see it in full without using
    // today's allowance.
    const use = P.finished
      ? { ok: PLANS[acc.plan].full, used: acc.usage.used, chat: acc.usage.chat }
      : await consumeAnalysis(acc, matchKey(P.home.id, P.away.id));
    const full = use.ok;
    track("analysis");
    if (full) track("full");
    recordAnalysis(acc, P, full);
    return json({
      prediction: full ? P : decoyOf(P),
      comp,
      rel: full ? await relOf() : null,
      analysis: full ? analysis : decoyAnalysis(analysis, translate(locale, "fakeScen"), translate(locale, "fakeScenD")),
      ai: aiEnabled(),
      provider: provider().id,
      full,
      usage: { day: acc.usage.day, used: use.used, chat: use.chat },
    });
  });
}
