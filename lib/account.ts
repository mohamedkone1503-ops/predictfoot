// Who is calling and what their plan allows, checked on the server for every paid feature.
import { PLANS, planActive, type PlanId } from "./plans";
import { accountsEnabled } from "./supabase/env";
import { adminClient, userClient } from "./supabase/server";

export interface Account {
  id: string;
  email: string;
  /** The email address was confirmed (link, code or Google). */
  emailConfirmed?: boolean;
  name: string;
  /** The plan in force: a monthly or annual plan past its end date counts as free. */
  plan: PlanId;
  /** End of the paid period, null for free or older plans without an end. */
  planUntil: string | null;
  /** Partner code that brought this account, if any. */
  affiliate: string | null;
  since: string;
  usage: { day: string; used: number; chat: number };
  unlocked: string[];
}

const parisToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

/** The signed-in account, or null. Undefined when real accounts are off (demo mode). */
export async function currentAccount(): Promise<Account | null | undefined> {
  if (!accountsEnabled()) return undefined;
  const sb = await userClient();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u) return null;
  const { data: p } = await adminClient().from("profiles").select("*").eq("id", u.id).maybeSingle();
  const today = parisToday();
  const fresh = p && p.usage_day === today;
  return {
    id: u.id,
    email: u.email ?? p?.email ?? "",
    emailConfirmed: Boolean(u.email_confirmed_at),
    name: p?.name ?? (u.email ?? "").split("@")[0],
    plan: p?.plan && planActive(p.plan as PlanId, p.plan_until) ? (p.plan as PlanId) : "free",
    planUntil: p?.plan_until ?? null,
    affiliate: p?.affiliate ?? null,
    since: p?.created_at ?? u.created_at,
    usage: { day: today, used: fresh ? p.used : 0, chat: fresh ? p.chat : 0 },
    unlocked: fresh ? p.unlocked ?? [] : [],
  };
}

// "Unlimited" plans get a fair-use ceiling per day, far above normal use, so one account can't run up the AI bill.
const FAIR_USE = { used: 100, chat: 40 };
const limit = (n: number, kind: keyof typeof FAIR_USE) => (Number.isFinite(n) ? n : FAIR_USE[kind]);

/** Match key, the same whichever team was picked first. */
export const matchKey = (a: string, b: string) => [a, b].sort().join("|");

/** Use one full analysis of today's allowance (free when this match was already unlocked today). */
export async function consumeAnalysis(acc: Account, key: string) {
  if (!PLANS[acc.plan].full) return { ok: false, used: acc.usage.used, chat: acc.usage.chat };
  const { data, error } = await adminClient().rpc("consume_usage", { p_user: acc.id, p_kind: "used", p_max: limit(PLANS[acc.plan].daily, "used"), p_key: key });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { ok: boolean; used: number; chat: number } | undefined;
  return row ?? { ok: false, used: acc.usage.used, chat: acc.usage.chat };
}

/** Use one AI chat message of today's allowance. */
export async function consumeChat(acc: Account) {
  const max = PLANS[acc.plan].chat;
  if (!max) return { ok: false, used: acc.usage.used, chat: acc.usage.chat };
  const { data, error } = await adminClient().rpc("consume_usage", { p_user: acc.id, p_kind: "chat", p_max: limit(max, "chat") });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { ok: boolean; used: number; chat: number } | undefined;
  return row ?? { ok: false, used: acc.usage.used, chat: acc.usage.chat };
}

/** Paid plans see the full analysis of the matches they unlocked; Pro and Lifetime also see projections. */
export const isPaid = (acc: Account | null | undefined) => acc === undefined || (acc !== null && PLANS[acc.plan].full);
export const isPremium = (acc: Account | null | undefined) => acc === undefined || (acc !== null && PLANS[acc.plan].full && acc.plan !== "starter");
