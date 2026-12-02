import { bad, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { parseCoupon } from "@/lib/betlog";
import { parseCouponAI } from "@/lib/assistant";
import { track } from "@/lib/activity";

export const maxDuration = 30;

// Reads a pasted bet slip: Claude when available, otherwise the built-in reader.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.slice(0, 4000) : "";
  if (!text.trim()) return bad("Coupon vide");
  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi d'abord.", 401);
  track("coupon");
  const ai = await parseCouponAI(text).catch(() => null);
  return json({ coupon: ai ?? parseCoupon(text), source: ai ? "claude" : "template" });
}
