import { bad, guard, json } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";
import { pushSecrets } from "@/lib/push";

/** The public key a phone needs to accept PredictFoot notifications. */
export async function GET() {
  if (!accountsEnabled()) return bad("Notifications indisponibles", 503);
  return guard(async () => json({ key: (await pushSecrets()).publicKey }));
}
