import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { userClient } from "@/lib/supabase/server";

// Landing page of the links Supabase sends (sign-up confirmation, sign-in) and of Google sign-in.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next");
  // Only a page of this site: "/\\evil.com" or "//evil.com" would send the visitor elsewhere.
  let dest = new URL("/app", url.origin);
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) {
    const d = new URL(next, url.origin);
    if (d.origin === url.origin) dest = d;
  }
  const sb = await userClient();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  if (!ok) dest.searchParams.set("auth", "error");
  else dest.searchParams.set("auth", "ok");
  return NextResponse.redirect(dest);
}
