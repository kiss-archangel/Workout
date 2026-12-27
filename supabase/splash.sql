-- Налаштування заставки. Виконайте цей файл (повторний запуск безпечний): Supabase → SQL Editor (після schema.sql).
create table if not exists public.splash_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  duration int not null default 2000 check (duration between 1000 and 3000),
  return_after int not null default 30 check (return_after between 0 and 86400),
  image text check (image is null or (length(image) <= 700000 and image ~ '^data:image/(webp|jpeg|png);base64,')),
  updated_at timestamptz not null default now()
);
-- Окремі картинки: image — для ПК, image_phone — для телефона.
alter table public.splash_settings add column if not exists sync boolean not null default false;
alter table public.splash_settings add column if not exists image_phone text check (image_phone is null or (length(image_phone) <= 700000 and image_phone ~ '^data:image/(webp|jpeg|png);base64,'));
insert into public.splash_settings (id) values (1) on conflict (id) do nothing;

alter table public.splash_settings enable row level security;
revoke all on public.splash_settings from anon, authenticated;
-- Читають усі (заставка показується ще до входу), змінює лише адміністратор.
grant select on public.splash_settings to anon, authenticated;
grant insert, update on public.splash_settings to authenticated;
grant all on public.splash_settings to service_role;

drop policy if exists splash_read on public.splash_settings;
create policy splash_read on public.splash_settings for select to anon, authenticated using (true);
drop policy if exists splash_admin_insert on public.splash_settings;
create policy splash_admin_insert on public.splash_settings for insert to authenticated with check (public.is_admin());
drop policy if exists splash_admin_update on public.splash_settings;
create policy splash_admin_update on public.splash_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
