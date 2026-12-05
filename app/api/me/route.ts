import { currentAccount } from "@/lib/account";
import { isAdmin } from "@/lib/admin";
import { claimAffiliate } from "@/lib/offer";
import { bad, guard, json } from "@/lib/http";
import { adminClient } from "@/lib/supabase/server";

/** The signed-in account: plan and today's usage come from the server, never from the browser. */
export async function GET() {
  return guard(async () => {
    const acc = await currentAccount();
    if (acc === undefined) return json({ accounts: false, user: null });
    if (!acc) return json({ accounts: true, user: null });
    // A partner link opened before signing up (or Google sign-in) is tied to the account here.
    if (!acc.affiliate) acc.affiliate = await claimAffiliate(acc).catch(() => null);
    const { id: _id, unlocked: _u, ...user } = acc;
    return json({ accounts: true, user: (await isAdmin(acc)) ? { ...user, admin: true } : user });
  });
}

/** Rename. Plan changes are not accepted here: they will come from the payment provider. */
export async function PATCH(req: Request) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (!name) return bad("Nom invalide");
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi d'abord.", 401);
    const { error } = await adminClient().from("profiles").update({ name }).eq("id", acc.id);
    if (error) throw error;
    return json({ ok: true });
  });
}
