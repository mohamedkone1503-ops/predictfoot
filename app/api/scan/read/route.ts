import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { bad, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { aiEnabled } from "@/lib/ai";
import { identifyAll } from "@/lib/scan/identify";
import { IMAGE_TYPES, MAX_IMAGE_B64, MAX_IMAGES, ReadError, readImages, readText, type ImageType } from "@/lib/scan/reader";
import { allow, callerId, READ_LIMIT, sniff } from "@/lib/scan/limits";
import type { ScannedCoupon } from "@/lib/scan/coupon";

export const maxDuration = 60;

// Scanner IA, step 1: reads a coupon (image or typed text) into JSON and finds its matches.
// Nothing is analysed here: the user checks and corrects the result first.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  // One image ({ image }) or several captures of the same coupon ({ images: [...] }).
  const images = (Array.isArray(body?.images) ? body.images : body?.image ? [body.image] : []) as { data?: unknown; type?: unknown }[];
  const image = images.length > 0;
  const text = typeof body?.text === "string" ? body.text.slice(0, 4000) : "";
  if (!image && !text.trim()) return bad("empty");

  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi pour scanner un coupon.", 401);
  if (!isPaid(acc)) return bad("upgrade_required", 403);
  if (!allow(`read:${callerId(req, acc?.id)}`, READ_LIMIT.max, READ_LIMIT.ms)) return bad("rate_limited", 429);

  let coupon: ScannedCoupon;
  let source: "claude" | "template" = "claude";
  try {
    if (image) {
      if (images.length > MAX_IMAGES) return bad("too_many", 413);
      const list: { data: string; type: ImageType }[] = [];
      let total = 0;
      for (const im of images) {
        const data = typeof im?.data === "string" ? im.data.replace(/^data:[^,]+,/, "") : "";
        if (!(IMAGE_TYPES as readonly string[]).includes(im?.type as string)) return bad("bad_format", 415);
        total += data.length;
        if (!data || total > MAX_IMAGE_B64) return bad("too_big", 413);
        if (!/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 2000))) return bad("bad_format", 415);
        // The bytes must really be the declared kind of image.
        const real = sniff(data);
        if (!real) return bad("bad_format", 415);
        list.push({ data, type: real });
      }
      if (!aiEnabled()) return bad("ai_off", 503);
      // The same pictures are read once: the result is cached for a day.
      const h = createHash("sha256");
      for (const im of list) h.update(im.data).update("|");
      coupon = await unstable_cache(() => readImages(list), ["scan-read", h.digest("hex")], { revalidate: 86_400 })();
    } else {
      const r = await readText(text);
      coupon = r.coupon;
      source = r.source;
      if (!coupon.selections.length) throw new ReadError("unreadable");
    }
  } catch (e) {
    const code = e instanceof ReadError ? e.code : "failed";
    return bad(code, code === "unreadable" ? 422 : code === "ai_off" ? 503 : 502);
  }

  try {
    const matches = await identifyAll(coupon.selections);
    return json({ coupon, source, matches });
  } catch (e) {
    console.error("[scan] identify failed:", e);
    // The reading is still useful: the user picks the teams by hand.
    return json({ coupon, source, matches: coupon.selections.map(() => ({ status: "missing", home: null, away: null, date: null, compId: null })) });
  }
}
