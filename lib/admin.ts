// Admin space: access check and the real numbers shown on /admin. Server only.
import type { Account } from "./account";
import { PLANS, PRICES, fcfa, planActive, type PlanId } from "./plans";
import { adminClient } from "./supabase/server";

/** Admins: profiles.is_admin = true, or an email listed in ADMIN_EMAILS (comma-separated). */
export async function isAdmin(acc: Account | null | undefined) {
  if (!acc) return false;
  const list = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (acc.email && acc.emailConfirmed && list.includes(acc.email.toLowerCase())) return true;
  const { data, error } = await adminClient().from("profiles").select("is_admin").eq("id", acc.id).maybeSingle();
  return !error && data?.is_admin === true;
}

const DAY = 864e5;
export const parisDay = (t: number | string | Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));

interface ProfileRow {
  id: string;
  email: string | null;
  name: string | null;
  plan: PlanId;
  plan_until?: string | null;
  created_at: string;
  usage_day: string;
  used: number;
  chat: number;
  referred_by: string | null;
}

export interface AdminStats {
  generatedAt: string;
  users: { total: number; today: number; week: number; month: number; active7: number; confirmed: number; referred: number };
  plans: { plan: PlanId; count: number; price?: string }[];
  signups: { day: string; n: number }[];
  today: { analyses: number; chat: number; usersActive: number };
  activity: { day: string; analysis: number; full: number; chat: number; combo: number; coupon: number; scan: number }[] | null;
  bets: { total: number; week: number } | null;
  latest: { name: string; email: string; plan: PlanId; since: string; referred: boolean }[];
}

async function allProfiles() {
  const out: ProfileRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await adminClient()
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data as ProfileRow[]));
    if (!data || data.length < 1000) return out;
  }
}

async function allAuthUsers() {
  const out: { id: string; last_sign_in_at?: string | null; email_confirmed_at?: string | null }[] = [];
  for (let page = 1; page < 50; page++) {
    const { data, error } = await adminClient().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    out.push(...data.users);
    if (data.users.length < 1000) break;
  }
  return out;
}

export async function adminStats(now = Date.now()): Promise<AdminStats> {
  const sb = adminClient();
  const since30 = parisDay(now - 29 * DAY);
  const [profiles, authUsers, act, betsAll, betsWeek] = await Promise.all([
    allProfiles(),
    allAuthUsers(),
    sb.from("activity_daily").select("day,kind,n").gte("day", since30),
    sb.from("bets").select("id", { count: "exact", head: true }),
    sb.from("bets").select("id", { count: "exact", head: true }).gte("created_at", new Date(now - 7 * DAY).toISOString()),
  ]);
  const today = parisDay(now);
  const days = Array.from({ length: 30 }, (_, i) => parisDay(now - (29 - i) * DAY));
  const created = profiles.map((p) => parisDay(p.created_at));
  const countSince = (d: string) => created.filter((c) => c >= d).length;

  const signups = days.map((day) => ({ day, n: created.filter((c) => c === day).length }));
  // A monthly or annual plan past its end date counts as free.
  const live = (p: ProfileRow): PlanId => (planActive(p.plan, p.plan_until, now) ? p.plan : "free");
  const planCount = (plan: PlanId) => profiles.filter((p) => live(p) === plan).length;
  const PRICE: Partial<Record<PlanId, string>> = {
    monthly: `${fcfa(PRICES.monthly)} (${fcfa(PRICES.affiliate)} via partenaire)`,
    annual: fcfa(PRICES.annual),
  };
  const plans = (Object.keys(PLANS) as PlanId[])
    .map((plan) => ({ plan, count: planCount(plan), price: PRICE[plan] }))
    .filter((p) => p.plan === "free" || p.plan === "monthly" || p.plan === "annual" || p.count > 0);
  const todays = profiles.filter((p) => p.usage_day === today);

  let activity: AdminStats["activity"] = null;
  if (!act.error && act.data) {
    const byDay = new Map(days.map((day) => [day, { day, analysis: 0, full: 0, chat: 0, combo: 0, coupon: 0, scan: 0 }]));
    for (const r of act.data as { day: string; kind: keyof Omit<NonNullable<AdminStats["activity"]>[number], "day">; n: number }[]) {
      const row = byDay.get(r.day);
      if (row && r.kind in row) row[r.kind] += r.n;
    }
    activity = [...byDay.values()];
  }

  return {
    generatedAt: new Date(now).toISOString(),
    users: {
      total: profiles.length,
      today: countSince(today),
      week: countSince(parisDay(now - 6 * DAY)),
      month: countSince(since30),
      active7: authUsers ? authUsers.filter((u) => u.last_sign_in_at && Date.parse(u.last_sign_in_at) >= now - 7 * DAY).length : todays.length,
      confirmed: authUsers ? authUsers.filter((u) => u.email_confirmed_at).length : profiles.length,
      referred: profiles.filter((p) => p.referred_by).length,
    },
    plans,
    signups,
    today: {
      analyses: todays.reduce((s, p) => s + (p.used ?? 0), 0),
      chat: todays.reduce((s, p) => s + (p.chat ?? 0), 0),
      usersActive: todays.filter((p) => p.used > 0 || p.chat > 0).length,
    },
    activity,
    bets: betsAll.error ? null : { total: betsAll.count ?? 0, week: betsWeek.count ?? 0 },
    latest: profiles.slice(0, 12).map((p) => ({
      name: p.name ?? (p.email ?? "").split("@")[0],
      email: p.email ?? "",
      plan: live(p),
      since: p.created_at,
      referred: Boolean(p.referred_by),
    })),
  };
}
