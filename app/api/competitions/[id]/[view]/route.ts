import { provider } from "@/lib/data";
import { bad, guard, json } from "@/lib/http";
import { competitionBracket, competitionData, competitionProjection } from "@/lib/service";
import { currentAccount, isPremium } from "@/lib/account";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; view: string }> }) {
  const { id, view } = await ctx.params;
  return guard(async () => {
    const acc = await currentAccount();
    if (acc === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    if (view === "projection") {
      if (!isPremium(acc)) return bad("Réservé aux abonnés", 403);
      const p = await competitionProjection(id);
      return p ? json(p) : bad("Compétition inconnue", 404);
    }
    if (view === "bracket") {
      const b = await competitionBracket(id);
      if (!b) return bad("Pas de tableau pour cette compétition", 404);
      // Everyone sees the bracket; only Pro and Lifetime get its probabilities.
      if (b.bracket && !isPremium(acc)) {
        const hide = <T extends { win: number }>(x: T) => ({ ...x, win: 0 });
        b.bracket = { ...b.bracket, teams: [], rounds: b.bracket.rounds.map((r) => ({ ...r, slots: r.slots.map((sl) => ({ ...sl, a: hide(sl.a), b: hide(sl.b) })) })) };
      }
      return json(b);
    }
    const d = await competitionData(id);
    if (!d) return bad("Compétition inconnue", 404);
    switch (view) {
      case "standings":
        return json({ comp: d.comp, teams: d.teams, table: d.table });
      case "fixtures":
        return json({ comp: d.comp, teams: d.teams, fixtures: d.fixtures });
      case "teams":
        return json({ comp: d.comp, teams: d.teams });
      case "top-players":
        return json({ comp: d.comp, teams: d.teams, players: await provider().getScorers(id), demo: provider().id === "demo" });
      default:
        return bad("Vue inconnue", 404);
    }
  });
}
