-- History of analyses with their real results, and phone notifications (Web Push).
-- Run once in the Supabase SQL editor. Safe to run again.

-- 1. Every analysis a user runs on a match still to be played, with what the model said.
--    The real score is filled in by the server once the match is over.
create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  fixture_id text not null,
  comp_id text not null,
  kickoff timestamptz not null,
  home_id text not null,
  away_id text not null,
  home_name text not null,
  away_name text not null,
  home_crest text,
  away_crest text,
  p_home real not null,
  p_draw real not null,
  p_away real not null,
  over25 real not null,
  top_score text not null,
  "full" boolean not null default false, -- the user saw the full analysis
  result_hs smallint,
  result_as smallint,
  kickoff_notified boolean not null default false,
  result_notified boolean not null default false,
  unique (user_id, fixture_id)
);
create index if not exists analyses_user on public.analyses (user_id, kickoff desc);
create index if not exists analyses_open on public.analyses (kickoff) where result_hs is null;

alter table public.analyses enable row level security;
drop policy if exists "Own analyses: read" on public.analyses;
create policy "Own analyses: read" on public.analyses for select to authenticated using ((select auth.uid()) = user_id);
-- Written only by the server (service role).

-- 2. Phone notifications: one row per phone or browser that accepted them.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  locale text not null default 'fr',
  created_at timestamptz not null default now()
);
create index if not exists push_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- No policy: only the server reads and writes it.

-- What each user wants to receive, and how many per day at most (0 = paused).
alter table public.profiles add column if not exists notif_daily boolean not null default true;
alter table public.profiles add column if not exists notif_kickoff boolean not null default true;
alter table public.profiles add column if not exists notif_results boolean not null default true;
alter table public.profiles add column if not exists notif_max smallint not null default 3 check (notif_max between 0 and 20);
alter table public.profiles add column if not exists notif_day date;
alter table public.profiles add column if not exists notif_sent smallint not null default 0;
alter table public.profiles add column if not exists notif_daily_on date; -- last day the daily digest went out

-- Count one notification for today; false when the user's daily maximum is reached.
create or replace function public.take_notif(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  ok boolean;
begin
  update public.profiles
     set notif_day = today,
         notif_sent = case when notif_day = today then notif_sent + 1 else 1 end
   where id = p_user
     and notif_max > 0
     and (notif_day is distinct from today or notif_sent < notif_max)
  returning true into ok;
  return coalesce(ok, false);
end;
$$;
revoke all on function public.take_notif(uuid) from public, anon, authenticated;
grant execute on function public.take_notif(uuid) to service_role;

-- 3. Server secrets created by the app itself (notification keys, scheduler token).
create table if not exists public.app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
-- No policy: only the server reads it.

insert into public.app_secrets (name, value)
values ('cron_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

-- 4. Every 15 minutes, Supabase asks the site to send the notifications that are due.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'predictfoot-notifications';
select cron.schedule(
  'predictfoot-notifications',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://predictfoot-six.vercel.app/api/push/run',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select value from public.app_secrets where name = 'cron_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
