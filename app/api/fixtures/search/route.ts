import { provider } from "@/lib/data";
import { isPlayed } from "@/lib/engine";
import { bad, guard, json } from "@/lib/http";

export async function GET(req: Request) {
  const teamId = new URL(req.url).searchParams.get("teamId");
  if (!teamId) return bad("teamId requis");
  return guard(async () => {
    const p = provider();
    const fx = (await p.getTeamFixtures(teamId)).filter((f) => !isPlayed(f)).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 10);
    const ids = [...new Set(fx.flatMap((f) => [f.homeId, f.awayId]))];
    const teams = (await Promise.all(ids.map((id) => p.getTeam(id)))).filter(Boolean);
    return json({ fixtures: fx, teams });
  });
}
