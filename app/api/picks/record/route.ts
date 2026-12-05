import { bad, guard, publicJson } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";
import { pickRecord, type PickRule } from "@/lib/pickLog";

const RULES: PickRule[] = ["select90", "sure"];

/** Public record of the picks frozen before kick-off: every pick, right or wrong. */
export async function GET(req: Request) {
  if (!accountsEnabled()) return bad("Indisponible", 503);
  const q = new URL(req.url).searchParams;
  const rule = (q.get("rule") ?? "select90") as PickRule;
  if (!RULES.includes(rule)) return bad("Règle inconnue");
  const days = Math.min(Math.max(Number(q.get("days")) || 30, 1), 90);
  return guard(async () => publicJson(await pickRecord(rule, days), 600));
}
