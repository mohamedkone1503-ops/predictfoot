-- Referrals: a new account remembers the code of the person who invited it.
-- Codes are 6 characters derived from the inviter's email (lib/share.ts refCode).

alter table public.profiles add column if not exists referred_by text check (referred_by is null or referred_by ~ '^[A-Z0-9]{6}$');
create index if not exists profiles_referred_by on public.profiles (referred_by) where referred_by is not null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ref text := upper(coalesce(new.raw_user_meta_data ->> 'ref', ''));
begin
  insert into public.profiles (id, email, name, referred_by)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case when ref ~ '^[A-Z0-9]{6}$' then ref else null end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
