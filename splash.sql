-- Налаштування заставки. Виконайте цей файл (повторний запуск безпечний): Supabase → SQL Editor (після schema.sql).
create table if not exists public.splash_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  duration int not null default 2000 check (duration between 1000 and 60000),
  return_after int not null default 30 check (return_after between 0 and 86400),
  image text check (image is null or (length(image) <= 700000 and image ~ '^data:image/(webp|jpeg|png);base64,')),
  updated_at timestamptz not null default now()
);
-- Окремі картинки: image — для ПК, image_phone — для телефона.
alter table public.splash_settings add column if not exists sync boolean not null default false;
alter table public.splash_settings add column if not exists image_phone text check (image_phone is null or (length(image_phone) <= 700000 and image_phone ~ '^data:image/(webp|jpeg|png);base64,'));
-- Тривалість: від 1 до 60 секунд.
alter table public.splash_settings drop constraint if exists splash_settings_duration_check;
alter table public.splash_settings add constraint splash_settings_duration_check check (duration between 1000 and 60000);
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

-- Відео-заставки (MP4/WEBM до 25 МБ) лежать у Storage; читають усі, змінює лише адміністратор.
alter table public.splash_settings add column if not exists video text check (video is null or video like 'https://%');
alter table public.splash_settings add column if not exists video_phone text check (video_phone is null or video_phone like 'https://%');
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fitness-splash', 'fitness-splash', true, 26214400, array['video/mp4','video/webm'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists splash_files_admin on storage.objects;
create policy splash_files_admin on storage.objects for all to authenticated
  using (bucket_id = 'fitness-splash' and public.is_admin())
  with check (bucket_id = 'fitness-splash' and public.is_admin());

-- Як вписувати заставку: заповнити, вся картинка, розтягнути, оригінальний розмір.
alter table public.splash_settings add column if not exists fit text not null default 'cover' check (fit in ('cover','contain','stretch','original'));
alter table public.splash_settings add column if not exists fit_phone text not null default 'cover' check (fit_phone in ('cover','contain','stretch','original'));
