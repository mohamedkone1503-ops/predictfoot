import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AFF_COOKIE, AFF_DAYS, findAffiliate } from "@/lib/offer";
import { adminClient } from "@/lib/supabase/server";

// Partner link: predictfoot.../p/CODE remembers the partner for 30 days (partner price on the
// offers, and the account created is counted for them), then opens the home page.
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const url = new URL(req.url);
  const res = NextResponse.redirect(new URL("/", url.origin));
  try {
    const aff = await findAffiliate(code);
    // A visitor who already carries this partner's cookie is not counted again (no click inflation).
    const already = (await cookies()).get(AFF_COOKIE)?.value === aff?.code;
    if (aff) {
      res.cookies.set(AFF_COOKIE, aff.code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: AFF_DAYS * 86400 });
      if (!already) await adminClient().rpc("bump_affiliate_click", { p_code: aff.code });
    }
  } catch (err) {
    console.error(err);
  }
  return res;
}
