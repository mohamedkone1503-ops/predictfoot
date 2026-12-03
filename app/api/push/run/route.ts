import { timingSafeEqual } from "node:crypto";
import { bad, guard, json } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";
import { dispatch, pushSecrets } from "@/lib/push";

export const maxDuration = 60;

/** Called every 15 minutes by Supabase (pg_cron) with the token stored in app_secrets. */
export async function POST(req: Request) {
  if (!accountsEnabled()) return bad("Indisponible", 503);
  return guard(async () => {
    const given = Buffer.from(req.headers.get("x-cron-token") ?? "");
    const token = (await pushSecrets()).cronToken;
    const want = Buffer.from(token ?? "");
    if (!token || given.length !== want.length || !timingSafeEqual(given, want)) return bad("Interdit", 403);
    return json(await dispatch());
  });
}
