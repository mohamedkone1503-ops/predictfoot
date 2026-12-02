import { bad, guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { predictFor } from "@/lib/service";
import { scorersFor } from "@/lib/comboService";

// The scorers a user can add to their combo for one match (when the data plan has player stats).
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const a = u.get("team1");
  const b = u.get("team2");
  if (!a || !b || a === b) return bad("team1 et team2 requis");
  const acc = await currentAccount();
  if (acc === null) return bad("Connexion requise", 401);
  if (!isPaid(acc)) return bad("upgrade_required", 403);
  return guard(async () => {
    const P = await predictFor(a, b);
    if (!P) return bad("Équipe introuvable", 404);
    const s = await scorersFor(P).catch(() => null);
    return json({
      home: { id: P.home.id, name: P.home.name },
      away: { id: P.away.id, name: P.away.name },
      date: P.fixture?.date ?? null,
      scorers: s ? s.slice(0, 10).map((x) => ({ name: x.name, side: x.side, p: x.anytime })) : null,
    });
  });
}
