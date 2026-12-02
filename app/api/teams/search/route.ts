import { provider } from "@/lib/data";
import { guard, json } from "@/lib/http";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (q.trim().length < 2) return json({ teams: [] });
  return guard(async () => json({ teams: await provider().searchTeams(q.slice(0, 60)) }));
}
