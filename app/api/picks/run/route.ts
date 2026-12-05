import { timingSafeEqual } from "node:crypto";
import { bad, guard, json } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";
import { pushSecrets } from "@/lib/push";
import { freezePicks, settlePicks } from "@/lib/pickLog";

export const maxDuration = 60;

/** Called every 30 minutes by Supabase (pg_cron, migration 0009) with the token stored in app_secrets. */
export async function POST(req: Request) {
  if (!accountsEnabled()) return bad("Indisponible", 503);
  return guard(async () => {
    const given = Buffer.from(req.headers.get("x-cron-token") ?? "");
    const token = (await pushSecrets()).cronToken;
    const want = Buffer.from(token ?? "");
    if (!token || given.length !== want.length || !timingSafeEqual(given, want)) return bad("Interdit", 403);
    const settled = await settlePicks();
    const frozen = await freezePicks();
    return json({ frozen, settled });
  });
}
