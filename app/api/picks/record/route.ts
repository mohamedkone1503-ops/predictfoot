import { bad, guard, json } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";
import { currentAccount, isPaid } from "@/lib/account";
import { pickRecord, type PickRule } from "@/lib/pickLog";

const RULES: PickRule[] = ["select90", "sure"];

/** Public record of the picks frozen before kick-off: every pick, right or wrong (today's markets: subscribers). */
export async function GET(req: Request) {
  if (!accountsEnabled()) return bad("Indisponible", 503);
  const q = new URL(req.url).searchParams;
  const rule = (q.get("rule") ?? "select90") as PickRule;
  if (!RULES.includes(rule)) return bad("Règle inconnue");
  const days = Math.min(Math.max(Number(q.get("days")) || 30, 1), 90);
  return guard(async () => {
    const [rec, acc] = await Promise.all([pickRecord(rule, days), currentAccount()]);
    if (isPaid(acc)) return json({ ...rec, locked: false });
    // A pick still to be played is subscriber content: everyone sees the match and the time it
    // was saved, never the market. Settled picks stay fully public (that is the proof).
    return json({ ...rec, locked: true, picks: rec.picks.map((x) => (x.hit == null ? { ...x, market: null, p: null } : x)) });
  });
}
