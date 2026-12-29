create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  login text unique not null,
  role text not null default 'user' check (role in ('admin','user'))
);
create table if not exists public.app_data (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null
);
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create or replace function public.is_member() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists(select 1 from public.profiles where id = auth.uid()) $$;
alter table public.profiles enable row level security;
alter table public.app_data enable row level security;
drop policy if exists "own data" on public.app_data;
revoke all on public.profiles, public.app_data from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.app_data to authenticated;
grant all on public.profiles, public.app_data to service_role;
create policy "read profile" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "read data" on public.app_data for select to authenticated using ((user_id = auth.uid() and public.is_member()) or public.is_admin());
create policy "insert own" on public.app_data for insert to authenticated with check (user_id = auth.uid() and public.is_member());
create policy "update own" on public.app_data for update to authenticated using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid());
