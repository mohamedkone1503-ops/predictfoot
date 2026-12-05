import { currentAccount } from "@/lib/account";
import { bad, guard, json } from "@/lib/http";
import { allow, callerId } from "@/lib/scan/limits";
import { claimAffiliate, findAffiliate, setAffCookie, visitorOffer } from "@/lib/offer";

// The prices this visitor sees (partner price, event promo). Depends on the visitor: never cached.
export async function GET() {
  return guard(async () => json(await visitorOffer(await currentAccount())));
}

/** A partner code typed by the visitor on the offers page. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  // A few tries per visitor: partner codes can't be guessed by trying thousands of them.
  if (!allow(`offer:${callerId(req)}`, 10, 10 * 60_000)) return bad("rate_limited", 429);
  return guard(async () => {
    const aff = await findAffiliate(body?.code);
    if (!aff) return bad("code_invalid", 404);
    const acc = await currentAccount();
    if (acc?.affiliate && acc.affiliate !== aff.code) return bad("code_taken", 409);
    await setAffCookie(aff.code);
    if (acc) await claimAffiliate(acc, aff.code);
    return json(await visitorOffer(acc, aff.code));
  });
}
