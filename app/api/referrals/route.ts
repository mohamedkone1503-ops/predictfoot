import { guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { adminClient } from "@/lib/supabase/server";
import { refCode } from "@/lib/share";

// How many accounts signed up with the caller's referral link (a real count, never made up).
export async function GET() {
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return json({ code: null, count: null });
    const code = refCode(acc.email);
    const { count, error } = await adminClient().from("profiles").select("id", { count: "exact", head: true }).eq("referred_by", code);
    return json({ code, count: error ? null : count ?? 0 });
  });
}
