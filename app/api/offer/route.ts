import { currentAccount } from "@/lib/account";
import { bad, guard, json } from "@/lib/http";
import { claimAffiliate, findAffiliate, setAffCookie, visitorOffer } from "@/lib/offer";

// The prices this visitor sees (partner price, event promo). Depends on the visitor: never cached.
export async function GET() {
  return guard(async () => json(await visitorOffer(await currentAccount())));
}

/** A partner code typed by the visitor on the offers page. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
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
