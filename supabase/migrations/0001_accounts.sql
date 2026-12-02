-- PredictFoot accounts: one profile per Supabase user, holding the plan and today's usage.
-- Clients can read their own profile; only the server (service role) changes plan and usage.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text,
  plan text not null default 'free' check (plan in ('free', 'starter', 'pro', 'lifetime')),
  created_at timestamptz not null default now(),
  usage_day date not null default ((now() at time zone 'Europe/Paris')::date),
  used integer not null default 0,     -- full analyses unlocked today
  chat integer not null default 0,     -- AI chat messages today
  unlocked text[] not null default '{}' -- matches unlocked today ("teamA|teamB"), reopening one is free
);

alter table public.profiles enable row level security;

drop policy if exists "Read own profile" on public.profiles;
create policy "Read own profile" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

-- A profile is created with every new user (email or Google sign-up).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Atomically use one unit of today's allowance. p_kind is 'used' (full analysis) or 'chat'.
-- For 'used', p_key names the match: a match already unlocked today costs nothing again.
create or replace function public.consume_usage(p_user uuid, p_kind text, p_max integer, p_key text default null)
returns table (ok boolean, used integer, chat integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  p public.profiles%rowtype;
begin
  update public.profiles
     set usage_day = today, used = 0, chat = 0, unlocked = '{}'
   where id = p_user and usage_day <> today;

  select * into p from public.profiles where id = p_user for update;
  if not found then
    return query select false, 0, 0;
    return;
  end if;

  if p_kind = 'used' then
    if p_key is not null and p_key = any (p.unlocked) then
      return query select true, p.used, p.chat;
      return;
    end if;
    if p.used >= p_max then
      return query select false, p.used, p.chat;
      return;
    end if;
    update public.profiles
       set used = used + 1,
           unlocked = case when p_key is null then unlocked else array_append(unlocked, p_key) end
     where id = p_user
     returning true, profiles.used, profiles.chat into ok, used, chat;
    return next;
    return;
  elsif p_kind = 'chat' then
    if p.chat >= p_max then
      return query select false, p.used, p.chat;
      return;
    end if;
    update public.profiles set chat = chat + 1 where id = p_user
     returning true, profiles.used, profiles.chat into ok, used, chat;
    return next;
    return;
  end if;
  return query select false, p.used, p.chat;
end;
$$;

revoke all on function public.consume_usage(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.consume_usage(uuid, text, integer, text) to service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;
