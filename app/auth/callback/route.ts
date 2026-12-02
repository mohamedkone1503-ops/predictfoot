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
  const dest = new URL(next && next.startsWith("/") && !next.startsWith("//") ? next : "/app", url.origin);
  const sb = await userClient();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  if (!ok) dest.searchParams.set("auth", "error");
  else dest.searchParams.set("auth", "ok");
  return NextResponse.redirect(dest);
}
