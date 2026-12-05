import { bad, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { parseCoupon } from "@/lib/betlog";
import { parseCouponAI } from "@/lib/assistant";
import { track } from "@/lib/activity";
import { allow, callerId } from "@/lib/scan/limits";

export const maxDuration = 30;

// Reads a pasted bet slip: Claude when available, otherwise the built-in reader.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.slice(0, 4000) : "";
  if (!text.trim()) return bad("Coupon vide");
  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi d'abord.", 401);
  // The AI reader is free to use, so each account gets a ceiling (bursts and abuse).
  if (!allow(`coupon:${callerId(req, acc?.id)}`, 15, 10 * 60_000)) return bad("rate_limited", 429);
  track("coupon");
  const ai = await parseCouponAI(text).catch(() => null);
  return json({ coupon: ai ?? parseCoupon(text), source: ai ? "claude" : "template" });
}
