import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { adminClient } from "@/lib/supabase/server";

const COLS = "notif_daily,notif_kickoff,notif_results,notif_max";
const MAX_CHOICES = [0, 1, 3, 10];

/** What the user wants to receive, and how often. */
export async function GET() {
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi.", 401);
    const { data, error } = await adminClient().from("profiles").select(COLS).eq("id", acc.id).maybeSingle();
    if (error) return json({ setup: true });
    return json({ prefs: data });
  });
}

export async function PUT(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return bad("Préférences invalides");
  const prefs: Record<string, boolean | number> = {};
  for (const k of ["notif_daily", "notif_kickoff", "notif_results"]) if (typeof b[k] === "boolean") prefs[k] = b[k];
  if (typeof b.notif_max === "number" && MAX_CHOICES.includes(b.notif_max)) prefs.notif_max = b.notif_max;
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi.", 401);
    const { data, error } = await adminClient().from("profiles").update(prefs).eq("id", acc.id).select(COLS).maybeSingle();
    if (error) throw error;
    return json({ prefs: data });
  });
}
