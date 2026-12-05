// Partners (affiliates), payments and offer settings for /admin. Server only.
import type { Account } from "./account";
import { isAdmin, parisDay } from "./admin";
import { settings, saveSetting } from "./offer";
import { PERIOD_MONTHS, PRICES, cleanAffCode, commission, extendUntil, offerFor, planActive, type PlanId, type SoldPlan } from "./plans";
import { adminClient } from "./supabase/server";

export interface AffiliateRow {
  code: string;
  name: string;
  contact: string | null;
  active: boolean;
  clicks: number;
  createdAt: string;
  signups: number;
  subscribers: number;
  payments: number;
  paid: number;
  commission: number | null;
}

export interface PaymentRow {
  id: string;
  email: string | null;
  plan: SoldPlan;
  amount: number;
  method: string;
  affiliate: string | null;
  createdAt: string;
  periodEnd: string | null;
}

export interface PartnerStats {
  affiliates: AffiliateRow[];
  payments: PaymentRow[];
  revenue: { today: number; month: number; total: number; count: number; viaPartners: number };
  commissionPct: number | null;
  promo: { price: number | null; label: string; until: string | null; running: boolean };
}

async function all<T>(table: string, cols: string) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await adminClient().from(table).select(cols).range(from, from + 999);
    if (error) return null;
    out.push(...(data as T[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Real numbers per partner. Null while migration 0007 is not applied. */
export async function partnerStats(now = Date.now()): Promise<PartnerStats | null> {
  const [affs, pays, profs, s] = await Promise.all([
    all<{ code: string; name: string; contact: string | null; active: boolean; clicks: number; created_at: string }>("affiliates", "code,name,contact,active,clicks,created_at"),
    all<{ id: string; email: string | null; plan: SoldPlan; amount: number; method: string; affiliate: string | null; created_at: string; period_end: string | null }>(
      "payments",
      "id,email,plan,amount,method,affiliate,created_at,period_end",
    ),
    all<{ affiliate: string | null; plan: PlanId; plan_until: string | null }>("profiles", "affiliate,plan,plan_until"),
    settings(true),
  ]);
  if (!affs || !pays || !profs) return null;
  const pct = s.commissionPct;
  const today = parisDay(now);
  const month = today.slice(0, 7);
  const sum = (xs: { amount: number }[]) => xs.reduce((n, p) => n + p.amount, 0);

  const affiliates = affs
    .map((a) => {
      const mine = pays.filter((p) => p.affiliate === a.code);
      const people = profs.filter((p) => p.affiliate === a.code);
      const paid = sum(mine);
      return {
        code: a.code,
        name: a.name,
        contact: a.contact,
        active: a.active,
        clicks: a.clicks,
        createdAt: a.created_at,
        signups: people.length,
        subscribers: people.filter((p) => planActive(p.plan, p.plan_until, now)).length,
        payments: mine.length,
        paid,
        commission: commission(paid, pct),
      };
    })
    .sort((x, y) => y.paid - x.paid || y.signups - x.signups || x.code.localeCompare(y.code));

  const sorted = [...pays].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    affiliates,
    payments: sorted.slice(0, 15).map((p) => ({
      id: p.id,
      email: p.email,
      plan: p.plan,
      amount: p.amount,
      method: p.method,
      affiliate: p.affiliate,
      createdAt: p.created_at,
      periodEnd: p.period_end,
    })),
    revenue: {
      today: sum(pays.filter((p) => parisDay(p.created_at) === today)),
      month: sum(pays.filter((p) => parisDay(p.created_at).startsWith(month))),
      total: sum(pays),
      count: pays.length,
      viaPartners: sum(pays.filter((p) => p.affiliate)),
    },
    commissionPct: pct,
    promo: {
      price: Number(s.promoSaved?.price) || null,
      label: String(s.promoSaved?.label ?? ""),
      until: s.promoSaved?.until ?? null,
      running: Boolean(s.promo),
    },
  };
}

/* ---------- changes made from /admin (each one checks the caller again) ---------- */

export async function requireAdmin(acc: Account | null | undefined) {
  if (!(await isAdmin(acc))) throw new Error("forbidden");
}

export async function addAffiliate(input: { code: unknown; name: unknown; contact: unknown }) {
  const code = cleanAffCode(input.code);
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (!code) return "Code invalide : 3 à 20 lettres ou chiffres, sans espace.";
  if (!name) return "Indique le nom du partenaire.";
  const contact = String(input.contact ?? "").trim().slice(0, 120) || null;
  const { error } = await adminClient().from("affiliates").insert({ code, name, contact });
  if (error) return error.code === "23505" ? `Le code ${code} existe déjà.` : "Enregistrement impossible (la mise à jour 0007 de la base est-elle appliquée ?).";
  return null;
}

export async function setAffiliateActive(code: unknown, active: boolean) {
  const c = cleanAffCode(code);
  if (!c) return "Code invalide.";
  const { error } = await adminClient().from("affiliates").update({ active }).eq("code", c);
  return error ? "Modification impossible." : null;
}

export async function setCommission(raw: unknown) {
  const txt = String(raw ?? "").trim().replace(",", ".");
  if (!txt) {
    await saveSetting("commission_pct", null);
    return null;
  }
  const n = Number(txt);
  if (!Number.isFinite(n) || n < 0 || n > 100) return "Le pourcentage doit être entre 0 et 100.";
  await saveSetting("commission_pct", Math.round(n * 10) / 10);
  return null;
}

export async function setPromo(input: { price: unknown; label: unknown; until: unknown; off?: boolean }) {
  if (input.off) {
    await saveSetting("promo", null);
    return null;
  }
  const price = Math.round(Number(String(input.price ?? "").replace(/\s/g, "")));
  if (!Number.isFinite(price) || price < PRICES.promoFloor || price >= PRICES.monthly)
    return `Le prix promo doit être entre ${PRICES.promoFloor} et ${PRICES.monthly - 1} FCFA.`;
  const until = String(input.until ?? "").trim();
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return "Date de fin invalide.";
  await saveSetting("promo", { price, label: String(input.label ?? "").trim().slice(0, 40), until: until || null });
  return null;
}

/**
 * A payment received outside the site (Mobile Money, cash...): activates or extends the plan of
 * the account with this e-mail, and records the amount for the partner that brought it.
 */
export async function recordPayment(input: { email: unknown; plan: unknown; amount: unknown; method: unknown; note: unknown }) {
  const email = String(input.email ?? "").trim().toLowerCase();
  const plan = input.plan === "annual" ? "annual" : input.plan === "monthly" ? "monthly" : null;
  if (!email || !plan) return "Indique l'e-mail du compte et l'offre.";
  const sb = adminClient();
  // Exact address: ilike would read "_" and "%" in an address as wildcards and could pick another account.
  const { data: p, error } = await sb.from("profiles").select("id,email,plan,plan_until,affiliate").eq("email", email).maybeSingle();
  if (error || !p) return `Aucun compte avec l'e-mail ${email}.`;
  // A lifetime account must never be turned into a 1-month plan by mistake.
  if (p.plan === "lifetime") return `Le compte ${email} a déjà un accès à vie : rien à activer.`;
  const s = await settings(true);
  const expected = plan === "annual" ? PRICES.annual : offerFor({ affiliate: Boolean(p.affiliate), promo: s.promo }).monthly.price;
  const typed = String(input.amount ?? "").replace(/\s/g, "");
  const amount = typed ? Math.round(Number(typed)) : expected;
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return "Montant invalide.";
  // Paying for the same plan adds to the time left; another plan starts now.
  const running = p.plan === plan && planActive(p.plan as PlanId, p.plan_until) ? p.plan_until : null;
  const until = extendUntil(running, PERIOD_MONTHS[plan]);
  const method = String(input.method ?? "manuel").trim().slice(0, 30) || "manuel";
  const note = String(input.note ?? "").trim().slice(0, 200) || null;
  const ins = await sb.from("payments").insert({ user_id: p.id, email: p.email, plan, amount, method, affiliate: p.affiliate, period_end: until, note });
  if (ins.error) return "Enregistrement impossible (la mise à jour 0007 de la base est-elle appliquée ?).";
  const up = await sb.from("profiles").update({ plan, plan_until: until }).eq("id", p.id);
  if (up.error) return "Paiement noté, mais l'offre n'a pas pu être activée : réessaie.";
  return null;
}
