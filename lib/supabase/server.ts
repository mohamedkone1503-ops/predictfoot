import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SB_ANON, SB_SERVICE, SB_URL } from "./env";

/** Supabase client acting as the signed-in visitor (session from cookies). */
export async function userClient() {
  const store = await cookies();
  return createServerClient(SB_URL, SB_ANON, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a server component: the middleware-less app refreshes on the next route call.
        }
      },
    },
  });
}

/** Server-only client with full rights: plan and usage are changed only through it. */
export function adminClient() {
  return createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
}
