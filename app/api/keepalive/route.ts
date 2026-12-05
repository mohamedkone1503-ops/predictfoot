import { bad, json } from "@/lib/http";
import { adminClient } from "@/lib/supabase/server";
import { accountsEnabled } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Called once a day by Vercel Cron (vercel.json). Supabase pauses free projects after
 * about 7 days without activity: one tiny real query through its API keeps it awake.
 * Vercel sends "Authorization: Bearer $CRON_SECRET" when that variable is set; without it,
 * only Vercel's cron user agent is accepted. The answer says nothing about the data.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const allowed = secret
    ? req.headers.get("authorization") === `Bearer ${secret}`
    : (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!allowed) return bad("Interdit", 403);
  if (!accountsEnabled()) return bad("Indisponible", 503);
  const { error } = await adminClient().from("profiles").select("id", { head: true, count: "exact" }).limit(1);
  if (error) {
    console.error("keepalive", error);
    return bad("Supabase injoignable", 502);
  }
  return json({ ok: true, at: new Date().toISOString() });
}
