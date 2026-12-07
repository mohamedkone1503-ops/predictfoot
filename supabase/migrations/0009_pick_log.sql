-- Public record of the picks: every pick the app publishes is written here BEFORE kick-off,
-- with its time, then marked right or wrong by the server from the real score. A pick can
-- never be written after kick-off, never changed, never deleted: the success rate shown to
-- visitors is computed only from this table. Run once in the Supabase SQL editor. Safe to run again.

create table if not exists public.pick_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  rule text not null,              -- 'select90' (Sélection 90), 'sure' (Les plus sûrs), 'fav' (1N2 favourite)
  rule_version smallint not null default 1,
  day date not null,               -- match day, Paris time
  fixture_id text not null,
  comp_id text not null,
  kickoff timestamptz not null,
  home_name text not null,
  away_name text not null,
  market text not null,            -- 1, N, 2, 1X, X2, o15, o25, u25, u35, btts_y, btts_n
  p real not null,                 -- model chance when frozen
  rel smallint,                    -- reliability index when frozen
  result_hs smallint,
  result_as smallint,
  hit boolean,
  settled_at timestamptz,
  unique (rule, fixture_id, market),
  constraint pick_before_kickoff check (created_at < kickoff)
);
create index if not exists pick_log_open on public.pick_log (kickoff) where hit is null;
create index if not exists pick_log_rule_day on public.pick_log (rule, day desc);

-- Only the result can be filled in, once. Everything said before the match stays as it was.
create or replace function public.pick_log_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'pick_log: picks are never deleted';
  end if;
  if new.rule is distinct from old.rule or new.rule_version is distinct from old.rule_version
     or new.day is distinct from old.day or new.fixture_id is distinct from old.fixture_id
     or new.kickoff is distinct from old.kickoff or new.market is distinct from old.market
     or new.p is distinct from old.p or new.rel is distinct from old.rel
     or new.created_at is distinct from old.created_at then
    raise exception 'pick_log: a frozen pick cannot be changed';
  end if;
  if old.hit is not null then
    raise exception 'pick_log: already settled';
  end if;
  return new;
end;
$$;
drop trigger if exists pick_log_guard on public.pick_log;
create trigger pick_log_guard before update or delete on public.pick_log
  for each row execute function public.pick_log_guard();

-- Anyone can read the record (it is the proof); only the server writes.
alter table public.pick_log enable row level security;
drop policy if exists "Pick log: public read" on public.pick_log;
create policy "Pick log: public read" on public.pick_log for select to anon, authenticated using (true);

-- Every 30 minutes: freeze the picks of the coming matches and settle the finished ones.
select cron.unschedule(jobid) from cron.job where jobname = 'predictfoot-picks';
select cron.schedule(
  'predictfoot-picks',
  '7,37 * * * *',
  $$
  select net.http_post(
    url := 'https://predictfoot-six.vercel.app/api/picks/run',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select value from public.app_secrets where name = 'cron_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
