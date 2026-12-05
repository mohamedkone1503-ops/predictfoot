-- Security lockdown (defense in depth). Row level security already blocks every table below;
-- this also removes the table rights the browser roles never need, so a future mistake in a
-- policy can't open them. Only the server (service role) reads and writes these tables.
-- Safe to run again. Changes nothing for the app.

-- Server-only tables: no right at all for visitors (anon) or signed-in users (authenticated).
revoke all on table public.activity_daily, public.affiliates, public.app_secrets, public.app_settings,
  public.payments, public.push_subscriptions, public.value_bets
  from anon, authenticated;

-- Profiles and analyses: a signed-in user may only read their own row (policy). Plan, admin flag,
-- usage and partner are changed by the server only.
revoke all on table public.profiles, public.analyses from anon;
revoke insert, update, delete, truncate, references, trigger on table public.profiles, public.analyses from authenticated;

-- Bet log: signed-in users manage their own bets (policies); visitors have no right.
revoke all on table public.bets from anon;
revoke truncate, references, trigger on table public.bets from authenticated;
