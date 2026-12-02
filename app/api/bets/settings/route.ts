import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { adminClient } from "@/lib/supabase/server";

// Monthly budget and currency of the bet log.
export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const budget = body?.budget === null ? null : Number(body?.budget);
  const currency = body?.currency;
  if (budget !== null && !(budget > 0 && budget < 1e10)) return bad("Budget invalide");
  if (currency !== "EUR" && currency !== "XOF") return bad("Devise invalide");
  return guard(async () => {
    const acc = await currentAccount();
    if (acc === undefined) return bad("demo", 409);
    if (!acc) return bad("Connecte-toi d'abord.", 401);
    const { error } = await adminClient().from("profiles").update({ budget_month: budget, currency }).eq("id", acc.id);
    if (error) throw error;
    return json({ ok: true });
  });
}
