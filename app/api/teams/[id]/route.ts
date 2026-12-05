import { provider } from "@/lib/data";
import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return guard(async () => {
    if ((await currentAccount()) === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    const team = await provider().getTeam(id);
    return team ? json({ team }) : bad("Équipe introuvable", 404);
  });
}
