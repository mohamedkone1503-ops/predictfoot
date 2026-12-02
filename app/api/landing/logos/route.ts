import { provider } from "@/lib/data";
import { NextResponse } from "next/server";
import { guard } from "@/lib/http";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(fc|cf|sc|ac|as|afc|ssc)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Official crests and competition emblems for the landing page's phone screenshots:
 * ?t=Team A|Team B&c=UCL|L1 -> { teams: { name: url }, comps: { short: url } }.
 * Same sources as the app (football-data.org / API-Football); a name with no official crest is left out.
 */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const names = [...new Set((u.get("t") ?? "").split("|").map((s) => s.trim()).filter(Boolean))].slice(0, 40);
  const shorts = [...new Set((u.get("c") ?? "").split("|").map((s) => s.trim()).filter(Boolean))].slice(0, 20);
  return guard(async () => {
    const p = provider();
    const teams: Record<string, string> = {};
    await Promise.all(
      names.map(async (n) => {
        const found = await p.searchTeams(n.slice(0, 60)).catch(() => []);
        const withCrest = found.filter((t) => t.crestUrl);
        const best = withCrest.find((t) => norm(t.name) === norm(n)) ?? withCrest.find((t) => norm(t.name).includes(norm(n)) || norm(n).includes(norm(t.name))) ?? withCrest[0];
        if (best?.crestUrl) teams[n] = best.crestUrl;
      }),
    );
    const comps: Record<string, string> = {};
    if (shorts.length) {
      const list = await p.listCompetitions().catch(() => []);
      for (const s of shorts) {
        const c = list.find((x) => x.short === s && x.emblemUrl);
        if (c?.emblemUrl) comps[s] = c.emblemUrl;
      }
    }
    return NextResponse.json({ teams, comps }, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
  });
}
