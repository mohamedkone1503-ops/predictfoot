import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { weekPicks } from "@/lib/service";

// The week's matches with their 1N2 percentages: signed-in accounts only (not cached at the edge).
export async function GET() {
  return guard(async () => {
    if ((await currentAccount()) === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    return json({ picks: await weekPicks(15) });
  });
}
