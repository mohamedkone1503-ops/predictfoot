-- Admin space: who may open /admin, and a daily activity counter (analyses, chat, combos...).
-- Nothing here is readable from the browser: only the server (service role) reads or writes it.

alter table public.profiles add column if not exists is_admin boolean not null default false;

create table if not exists public.activity_daily (
  day date not null,
  kind text not null check (kind in ('analysis', 'full', 'chat', 'combo', 'coupon', 'scan')),
  n integer not null default 0,
  primary key (day, kind)
);

alter table public.activity_daily enable row level security;
-- No policy on purpose: anon and authenticated users cannot read or write it.

create or replace function public.bump_activity(p_kind text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_daily (day, kind, n)
  values ((now() at time zone 'Europe/Paris')::date, p_kind, 1)
  on conflict (day, kind) do update set n = public.activity_daily.n + 1;
$$;

revoke all on function public.bump_activity(text) from public, anon, authenticated;
grant execute on function public.bump_activity(text) to service_role;

-- To make yourself admin, run once with your own email:
--   update public.profiles set is_admin = true where email = 'ton@email';
