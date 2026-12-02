-- PredictFoot bet log ("carnet de paris"): each user records their own bets, sets a
-- monthly budget and sees their real results. Users read and write only their own rows.

create table if not exists public.bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  placed_on date not null default ((now() at time zone 'Europe/Paris')::date),
  label text not null check (char_length(label) between 1 and 300),
  stake numeric(14, 2) not null check (stake > 0),
  odds numeric(10, 2) not null check (odds >= 1),
  status text not null default 'pending' check (status in ('pending', 'won', 'lost', 'void')),
  bookmaker text check (bookmaker is null or char_length(bookmaker) <= 60)
);

create index if not exists bets_user_day on public.bets (user_id, placed_on desc);

alter table public.bets enable row level security;

drop policy if exists "Own bets: read" on public.bets;
create policy "Own bets: read" on public.bets for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Own bets: add" on public.bets;
create policy "Own bets: add" on public.bets for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Own bets: change" on public.bets;
create policy "Own bets: change" on public.bets for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Own bets: delete" on public.bets;
create policy "Own bets: delete" on public.bets for delete to authenticated using ((select auth.uid()) = user_id);

-- Monthly budget and the currency the user counts in (euro or CFA franc).
alter table public.profiles add column if not exists budget_month numeric(14, 2) check (budget_month is null or budget_month > 0);
alter table public.profiles add column if not exists currency text not null default 'EUR' check (currency in ('EUR', 'XOF'));
