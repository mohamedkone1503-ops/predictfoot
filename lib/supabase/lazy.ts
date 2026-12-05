"use client";
// The Supabase browser library is large (~70 KB compressed). Pages don't need it to show
// anything, so it is downloaded only when an account action needs it, or once the page
// is idle (to keep the session fresh).

/** Real accounts are configured (no download needed to know it). */
export const accountsConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY));

type Client = NonNullable<ReturnType<typeof import("./browser").browserClient>>;
let pending: Promise<Client | null> | null = null;

/** The browser Supabase client, downloaded on first use; null when accounts are off. */
export function supabase(): Promise<Client | null> {
  if (!accountsConfigured()) return Promise.resolve(null);
  pending ??= import("./browser").then((m) => m.browserClient());
  pending.catch(() => (pending = null)); // a failed download can be retried
  return pending;
}
