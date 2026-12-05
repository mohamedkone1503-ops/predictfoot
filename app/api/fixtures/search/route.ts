import { provider } from "@/lib/data";
import { phaseOf } from "@/lib/phase";
import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";

export async function GET(req: Request) {
  const teamId = new URL(req.url).searchParams.get("teamId");
  if (!teamId) return bad("teamId requis");
  return guard(async () => {
    if ((await currentAccount()) === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    const p = provider();
    const fx = (await p.getTeamFixtures(teamId)).filter((f) => phaseOf(f) !== "over").sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 10);
    const ids = [...new Set(fx.flatMap((f) => [f.homeId, f.awayId]))];
    const teams = (await Promise.all(ids.map((id) => p.getTeam(id)))).filter(Boolean);
    return json({ fixtures: fx, teams });
  });
}
