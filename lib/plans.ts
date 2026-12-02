export type PlanId = "free" | "starter" | "pro" | "lifetime";
export const PLANS: Record<PlanId, { daily: number; full: boolean; chat: number; price?: string }> = {
  free: { daily: 0, full: false, chat: 0 },
  starter: { daily: 1, full: true, chat: 0, price: "10 €" },
  pro: { daily: Infinity, full: true, chat: 5, price: "19 €" },
  lifetime: { daily: Infinity, full: true, chat: Infinity, price: "99 €" },
};
