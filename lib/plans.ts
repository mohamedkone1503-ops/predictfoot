// Offers and prices. Pure: used by the browser and the server alike.
// Prices are in FCFA (XOF). Monthly is shown at 12 000; through a partner (affiliate) code it
// drops to 10 000; an event promo set in /admin can take it lower, never below 7 500.

export type PlanId = "free" | "monthly" | "annual" | "starter" | "pro" | "lifetime";
/** Offers sold today. starter/pro/lifetime are older test plans, still honoured for accounts that have them. */
export const SOLD = ["monthly", "annual"] as const;
export type SoldPlan = (typeof SOLD)[number];

export const PLANS: Record<PlanId, { daily: number; full: boolean; chat: number }> = {
  free: { daily: 0, full: false, chat: 0 },
  monthly: { daily: Infinity, full: true, chat: Infinity },
  annual: { daily: Infinity, full: true, chat: Infinity },
  starter: { daily: 1, full: true, chat: 0 },
  pro: { daily: Infinity, full: true, chat: 5 },
  lifetime: { daily: Infinity, full: true, chat: Infinity },
};

export const PRICES = {
  currency: "FCFA",
  monthly: 12000,
  affiliate: 10000,
  annual: 75000,
  /** Lowest monthly price an event promo may set. */
  promoFloor: 7500,
} as const;

/** Months a paid plan lasts once paid. */
export const PERIOD_MONTHS: Record<SoldPlan, number> = { monthly: 1, annual: 12 };

export interface Promo {
  price: number;
  label: string;
  /** Last day (YYYY-MM-DD, Paris) or null for no end. */
  until: string | null;
}

/** A promo set in /admin, cleaned: null when absent, out of range or over. */
export function activePromo(p: Partial<Promo> | null | undefined, now = Date.now()): Promo | null {
  const price = Math.round(Number(p?.price));
  if (!p || !Number.isFinite(price) || price < PRICES.promoFloor || price >= PRICES.monthly) return null;
  const until = typeof p.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.until) ? p.until : null;
  if (until && Date.parse(until + "T23:59:59+01:00") < now) return null;
  return { price, label: String(p.label ?? "").trim().slice(0, 40), until };
}

export interface Offer {
  currency: string;
  monthly: { price: number; was: number | null; why: "base" | "affiliate" | "promo" };
  annual: { price: number; perMonth: number; saving: number };
}

/** The offer as sent to the browser by /api/offer. */
export interface VisitorOffer extends Offer {
  affiliate: { code: string; name: string } | null;
  promoLabel: string | null;
  promoUntil: string | null;
}

/** What a visitor pays: the best of the partner price and an active promo. The annual price is the same for all. */
export function offerFor(o: { affiliate?: boolean; promo?: Promo | null }): Offer {
  let monthly: Offer["monthly"] = { price: PRICES.monthly, was: null, why: "base" };
  if (o.affiliate) monthly = { price: PRICES.affiliate, was: PRICES.monthly, why: "affiliate" };
  if (o.promo && o.promo.price < monthly.price) monthly = { price: o.promo.price, was: PRICES.monthly, why: "promo" };
  return {
    currency: PRICES.currency,
    monthly,
    annual: {
      price: PRICES.annual,
      perMonth: Math.round(PRICES.annual / 12 / 50) * 50,
      saving: Math.max(0, monthly.price * 12 - PRICES.annual),
    },
  };
}

/** Partner codes: 3 to 20 letters or digits, stored upper case. */
export const cleanAffCode = (x: unknown) => {
  const c = String(x ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{3,20}$/.test(c) ? c : null;
};

/** "12 000 FCFA", same spacing whatever the visitor's language. */
export const fcfa = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} FCFA`;

/** Paid plan still running? Plans without an end date (older plans set by hand) never lapse. */
export const planActive = (plan: PlanId, until: string | null | undefined, now = Date.now()) =>
  plan !== "free" && (!until || Date.parse(until) > now);

/** New end date after a payment: added after the current end when the plan is still running. */
export function extendUntil(current: string | null | undefined, months: number, now = Date.now()) {
  const from = new Date(current && Date.parse(current) > now ? Date.parse(current) : now);
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + months);
  // 31 January + 1 month must end on the last day of February, not in March.
  if (d.getUTCDate() !== from.getUTCDate()) d.setUTCDate(0);
  return d.toISOString();
}

/** Commission owed on what was paid, once a rate is set in /admin (null = not decided yet). */
export const commission = (paid: number, pct: number | null) => (pct == null ? null : Math.round((paid * pct) / 100));
