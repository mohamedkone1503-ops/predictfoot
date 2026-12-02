import { aiEnabled } from "@/lib/ai";
import { provider } from "@/lib/data";
import { json } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";

export async function GET() {
  return json({ provider: provider().id, ai: aiEnabled(), extra: Boolean(process.env.API_FOOTBALL_KEY), accounts: accountsEnabled() });
}
