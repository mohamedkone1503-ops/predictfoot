-- FCFA offers and partners (affiliates).
-- Monthly and annual plans with an end date, partner codes with their clicks, the payments
-- received (entered by hand in /admin until Stripe / Mobile Money is connected) and a few
-- settings changed from /admin (event promo, commission rate). Nothing here is readable from
-- the browser except the caller's own profile: only the server (service role) reads or writes.

-- 1. Plans: the new offers, each running until plan_until.
alter table public.profiles drop constraint if exists profiles_plan_check;
alter table public.profiles add constraint profiles_plan_check
  check (plan in ('free', 'monthly', 'annual', 'starter', 'pro', 'lifetime'));
alter table public.profiles add column if not exists plan_until timestamptz;

-- 2. Partners.
create table if not exists public.affiliates (
  code text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  name text not null,
  contact text,
  active boolean not null default true,
  clicks integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.affiliates enable row level security;
-- No policy on purpose: only the server reads or writes partners.

-- The partner that brought each account (first partner wins), and when.
alter table public.profiles add column if not exists affiliate text references public.affiliates (code) on update cascade on delete set null;
alter table public.profiles add column if not exists affiliate_at timestamptz;
create index if not exists profiles_affiliate on public.profiles (affiliate) where affiliate is not null;

create or replace function public.bump_affiliate_click(p_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.affiliates set clicks = clicks + 1 where code = p_code and active;
$$;
revoke all on function public.bump_affiliate_click(text) from public, anon, authenticated;
grant execute on function public.bump_affiliate_click(text) to service_role;

-- 3. Payments actually received, in FCFA.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text,
  plan text not null check (plan in ('monthly', 'annual')),
  amount integer not null check (amount >= 0),
  currency text not null default 'XOF',
  method text not null default 'manuel',
  affiliate text references public.affiliates (code) on update cascade on delete set null,
  period_end timestamptz,
  note text,
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
create index if not exists payments_created on public.payments (created_at desc);
create index if not exists payments_affiliate on public.payments (affiliate) where affiliate is not null;

-- 4. Settings changed from /admin: 'promo' = {price, label, until}, 'commission_pct' = number or null.
create table if not exists public.app_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
