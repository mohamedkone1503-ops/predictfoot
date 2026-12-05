import { bad, guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { dailyWatch } from "@/lib/service";

/**
 * Matches to watch today, computed once a day by the statistical engine and shared by
 * everyone. The gap with the bookmakers is for subscribers: others see that a match has one.
 */
export async function GET() {
  return guard(async () => {
    const [data, acc] = await Promise.all([dailyWatch(), currentAccount()]);
    if (acc === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    if (isPaid(acc)) return json({ ...data, locked: false });
    return json({
      ...data,
      locked: true,
      matches: data.matches.map((m) => ({
        ...m,
        pr: null,
        tags: m.tags.map((t) => (t.kind === "value" ? { kind: "value", value: 0 } : t)),
      })),
    });
  });
}
