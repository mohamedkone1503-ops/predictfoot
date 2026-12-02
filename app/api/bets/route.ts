import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { adminClient, userClient } from "@/lib/supabase/server";
import { parisDay, type BetStatus } from "@/lib/betlog";

// Bet log: each user reads and writes only their own bets (row level security).
// In demo mode (no accounts) the page keeps the log in the browser instead.

const STATUSES: BetStatus[] = ["pending", "won", "lost", "void"];
const FIELDS = "id, placed_on, label, stake, odds, status, bookmaker";

async function who() {
  const acc = await currentAccount();
  if (acc === undefined) return { err: bad("demo", 409) };
  if (!acc) return { err: bad("Connecte-toi pour utiliser ton carnet.", 401) };
  return { acc };
}

export async function GET() {
  return guard(async () => {
    const { acc, err } = await who();
    if (!acc) return err;
    const sb = await userClient();
    const [{ data: bets, error }, { data: prof }] = await Promise.all([
      sb.from("bets").select(FIELDS).order("placed_on", { ascending: false }).order("created_at", { ascending: false }).limit(500),
      adminClient().from("profiles").select("budget_month, currency").eq("id", acc.id).maybeSingle(),
    ]);
    if (error) throw error;
    return json({
      bets: (bets ?? []).map((b) => ({ ...b, stake: Number(b.stake), odds: Number(b.odds) })),
      budget: prof?.budget_month != null ? Number(prof.budget_month) : null,
      currency: prof?.currency ?? "EUR",
    });
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const label = typeof body?.label === "string" ? body.label.trim().slice(0, 300) : "";
  const stake = Number(body?.stake);
  const odds = Number(body?.odds);
  const day = typeof body?.placed_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.placed_on) ? body.placed_on : parisDay();
  const bookmaker = typeof body?.bookmaker === "string" && body.bookmaker.trim() ? body.bookmaker.trim().slice(0, 60) : null;
  if (!label || !(stake > 0 && stake < 1e10) || !(odds >= 1 && odds < 1e6)) return bad("Pari invalide");
  return guard(async () => {
    const { acc, err } = await who();
    if (!acc) return err;
    const sb = await userClient();
    const { data, error } = await sb
      .from("bets")
      .insert({ user_id: acc.id, label, stake: +stake.toFixed(2), odds: +odds.toFixed(2), placed_on: day, bookmaker })
      .select(FIELDS)
      .single();
    if (error) throw error;
    return json({ bet: { ...data, stake: Number(data.stake), odds: Number(data.odds) } });
  });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !STATUSES.includes(body?.status)) return bad("Statut invalide");
  return guard(async () => {
    const { acc, err } = await who();
    if (!acc) return err;
    const sb = await userClient();
    const { error } = await sb.from("bets").update({ status: body.status }).eq("id", body.id);
    if (error) throw error;
    return json({ ok: true });
  });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return bad("id requis");
  return guard(async () => {
    const { acc, err } = await who();
    if (!acc) return err;
    const sb = await userClient();
    const { error } = await sb.from("bets").delete().eq("id", id);
    if (error) throw error;
    return json({ ok: true });
  });
}
