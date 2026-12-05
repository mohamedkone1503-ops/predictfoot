import { bad, guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { weekPicks } from "@/lib/service";

// The week's matches: signed-in accounts only (not cached at the edge). The 1N2 chances are
// for subscribers: free accounts get the matches without them.
export async function GET() {
  return guard(async () => {
    const acc = await currentAccount();
    if (acc === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    const picks = await weekPicks(15);
    return json({ picks: isPaid(acc) ? picks : picks.map((p) => ({ ...p, pr: null })) });
  });
}
