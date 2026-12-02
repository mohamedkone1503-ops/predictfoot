import { provider } from "@/lib/data";
import { bad, guard, json } from "@/lib/http";
import { matchProps } from "@/lib/props";
import { currentAccount, matchKey } from "@/lib/account";

// Player and team prop markets (scorers, assists, shots on target, cards, corners).
// Needs a data source with player statistics (API-Football on a paid plan);
// otherwise answers { props: null } and the page hides the section.
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const home = u.get("home");
  const away = u.get("away");
  const lh = Number(u.get("lh"));
  const la = Number(u.get("la"));
  if (!home || !away || !(lh >= 0 && lh < 10) || !(la >= 0 && la < 10)) return bad("home, away, lh et la requis");
  return guard(async () => {
    const acc = await currentAccount();
    if (acc === null || (acc && !acc.unlocked.includes(matchKey(home, away)))) return bad("Analyse complète requise", 403);
    const p = provider();
    if (!p.getTeamSeason) return json({ props: null });
    const [h, a] = await Promise.all([p.getTeamSeason(home).catch(() => null), p.getTeamSeason(away).catch(() => null)]);
    return json({ props: h && a ? matchProps(h, a, lh, la) : null });
  });
}
