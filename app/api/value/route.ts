import { after } from "next/server";
import { bad, guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { dailyValue } from "@/lib/service";
import { recordValueBets } from "@/lib/valueStore";

/**
 * Value bets of the next 36 hours, best first. Subscribers only: everyone else gets just the
 * match and the strength of each one (the price, the market and the stake never leave the
 * server for them).
 */
export async function GET() {
  return guard(async () => {
    const [data, acc] = await Promise.all([dailyValue(), currentAccount()]);
    // Save new bets for the public record even if the scheduled job is late.
    try { after(() => recordValueBets(data.bets).catch(() => 0)); } catch { /* outside a request */ }
    if (acc === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    if (isPaid(acc)) return json({ ...data, locked: false, free: null });
    return json({
      ...data,
      locked: true,
      free: null,
      bets: data.bets.map((b) => ({ key: b.key, fixture: b.fixture, home: b.home, away: b.away, comp: b.comp, level: b.level, locked: true })),
    });
  });
}
