// Supabase settings. The Vercel Supabase integration sets these variables; without them
// the app keeps its local demo accounts (stored in the browser).
export const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
export const SB_ANON =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";
export const SB_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "";

/** Real accounts are on when the server can reach Supabase. */
export const accountsEnabled = () => Boolean(SB_URL && SB_ANON && SB_SERVICE);
