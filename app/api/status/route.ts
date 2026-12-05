import { aiEnabled } from "@/lib/ai";
import { provider } from "@/lib/data";
import { publicJson } from "@/lib/http";
import { accountsEnabled } from "@/lib/supabase/env";

export async function GET() {
  return publicJson({ provider: provider().id, ai: aiEnabled(), extra: Boolean(process.env.API_FOOTBALL_KEY), accounts: accountsEnabled() }, 300);
}
