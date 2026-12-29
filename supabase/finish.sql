-- Екран після завершення тренування. Виконайте цей файл (повторний запуск безпечний):
-- Supabase → SQL Editor. Спочатку мають бути виконані schema.sql і splash.sql.
create table if not exists public.finish_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  duration int not null default 6000 check (duration between 1000 and 60000),
  sync boolean not null default false,
  image text check (image is null or (length(image) <= 700000 and image ~ '^data:image/(webp|jpeg|png);base64,')),
  image_phone text check (image_phone is null or (length(image_phone) <= 700000 and image_phone ~ '^data:image/(webp|jpeg|png);base64,')),
  video text check (video is null or video like 'https://%'),
  video_phone text check (video_phone is null or video_phone like 'https://%'),
  fit text not null default 'cover' check (fit in ('cover','contain','stretch','original')),
  fit_phone text not null default 'cover' check (fit_phone in ('cover','contain','stretch','original')),
  updated_at timestamptz not null default now()
);
insert into public.finish_settings (id) values (1) on conflict (id) do nothing;

alter table public.finish_settings enable row level security;
revoke all on public.finish_settings from anon, authenticated;
grant select on public.finish_settings to anon, authenticated;
grant insert, update on public.finish_settings to authenticated;
grant all on public.finish_settings to service_role;

drop policy if exists finish_read on public.finish_settings;
create policy finish_read on public.finish_settings for select to anon, authenticated using (true);
drop policy if exists finish_admin_insert on public.finish_settings;
create policy finish_admin_insert on public.finish_settings for insert to authenticated with check (public.is_admin());
drop policy if exists finish_admin_update on public.finish_settings;
create policy finish_admin_update on public.finish_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
-- Відео лежать у тому самому сховищі fitness-splash, що й відео-заставки.
