-- Value bets: the public record of every value bet the app publishes, and the alert
-- "big value on a match you follow". Run once in the Supabase SQL editor. Safe to run again.

-- 1. Every value bet published, saved before kick-off with the price of that moment,
--    then settled by the server on the real result. Nothing is ever deleted.
create table if not exists public.value_bets (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  day date not null,
  fixture_id text not null,
  af_fixture bigint not null,
  comp_id text not null,
  kickoff timestamptz not null,
  home_name text not null,
  away_name text not null,
  market text not null,           -- 1, N, 2, o25, u25, btts_y, ... or sc:<player>
  odds numeric(6,2) not null,     -- market average price when published
  book text,                      -- bookmaker paying the best price
  model_p real not null,          -- our model's chance
  value real not null,            -- model chance x price - 1
  stake real not null,            -- advised stake, share of the bankroll
  level text not null check (level in ('strong', 'good', 'light')),
  result text check (result in ('won', 'lost', 'void')),
  result_hs smallint,
  result_as smallint,
  settled_at timestamptz,
  unique (fixture_id, market)
);
create index if not exists value_bets_open on public.value_bets (kickoff) where result is null;
create index if not exists value_bets_kickoff on public.value_bets (kickoff desc);

alter table public.value_bets enable row level security;
-- No policy: read and written only by the server (service role). The record is public
-- through /api/value/record.

-- 2. Alert once per followed match when a big value appears on it.
alter table public.analyses add column if not exists value_notified boolean not null default false;
alter table public.profiles add column if not exists notif_value boolean not null default true;
