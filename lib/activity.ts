// Daily activity counter for the admin space. Runs after the response is sent and never
// breaks the request it counts: without the 0004 migration (or without accounts) it does nothing.
import { after } from "next/server";
import { accountsEnabled } from "./supabase/env";
import { adminClient } from "./supabase/server";

export type ActivityKind = "analysis" | "full" | "chat" | "combo" | "coupon" | "scan";

export function track(kind: ActivityKind) {
  if (!accountsEnabled()) return;
  try {
    after(async () => {
      await adminClient().rpc("bump_activity", { p_kind: kind });
    });
  } catch {
    // outside a request scope: skip
  }
}
