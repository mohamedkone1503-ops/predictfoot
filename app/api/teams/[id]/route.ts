import { provider } from "@/lib/data";
import { bad, guard, json } from "@/lib/http";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return guard(async () => {
    const team = await provider().getTeam(id);
    return team ? json({ team }) : bad("Équipe introuvable", 404);
  });
}
