import { provider } from "@/lib/data";
import { bad, guard, json } from "@/lib/http";
import { competitionBracket, competitionData, competitionProjection } from "@/lib/service";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; view: string }> }) {
  const { id, view } = await ctx.params;
  return guard(async () => {
    if (view === "projection") {
      const p = await competitionProjection(id);
      return p ? json(p) : bad("Compétition inconnue", 404);
    }
    if (view === "bracket") {
      const b = await competitionBracket(id);
      return b ? json(b) : bad("Pas de tableau pour cette compétition", 404);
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
