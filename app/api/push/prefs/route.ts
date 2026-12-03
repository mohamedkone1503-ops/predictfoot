import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { adminClient } from "@/lib/supabase/server";

const COLS = "notif_daily,notif_kickoff,notif_results,notif_max";
// notif_value exists once the 0006 migration (value bets) is applied.
const COLS_V = `${COLS},notif_value`;
const MAX_CHOICES = [0, 1, 3, 10];

/** What the user wants to receive, and how often. */
export async function GET() {
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi.", 401);
    const sb = adminClient();
    let { data, error } = await sb.from("profiles").select(COLS_V).eq("id", acc.id).maybeSingle();
    if (error) ({ data, error } = (await sb.from("profiles").select(COLS).eq("id", acc.id).maybeSingle()) as unknown as { data: typeof data; error: typeof error });
    if (error) return json({ setup: true });
    return json({ prefs: data });
  });
}

export async function PUT(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return bad("Préférences invalides");
  const prefs: Record<string, boolean | number> = {};
  for (const k of ["notif_daily", "notif_kickoff", "notif_results", "notif_value"]) if (typeof b[k] === "boolean") prefs[k] = b[k];
  if (typeof b.notif_max === "number" && MAX_CHOICES.includes(b.notif_max)) prefs.notif_max = b.notif_max;
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi.", 401);
    const sb = adminClient();
    let { data, error } = await sb.from("profiles").update(prefs).eq("id", acc.id).select(COLS_V).maybeSingle();
    if (error) {
      // Before the 0006 migration: save the other choices.
      delete prefs.notif_value;
      ({ data, error } = (await sb.from("profiles").update(prefs).eq("id", acc.id).select(COLS).maybeSingle()) as unknown as { data: typeof data; error: typeof error });
    }
    if (error) throw error;
    return json({ prefs: data });
  });
}
