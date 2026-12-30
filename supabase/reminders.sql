-- Нагадування про тренування. Виконайте в Supabase → SQL Editor (повторний запуск безпечний).
create table if not exists public.push_reminders (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|mozilla\.com|mozaws\.net|notify\.windows\.com)/'),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  days int[] not null default '{1,3,5}',            -- 1 = понеділок … 7 = неділя
  time text not null default '18:00' check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  tz text not null default 'Europe/Kyiv',
  last_sent date
);
alter table public.push_reminders enable row level security;
revoke all on public.push_reminders from anon, authenticated;
grant select, insert, update, delete on public.push_reminders to authenticated;
grant all on public.push_reminders to service_role;
drop policy if exists reminders_own on public.push_reminders;
create policy reminders_own on public.push_reminders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Ключі push-сповіщень: створює сама функція, доступні лише їй.
create table if not exists public.push_keys (
  id int primary key check (id = 1), public_key text not null, private_key text not null
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;
grant all on public.push_keys to service_role;

-- Перевірка кожні 5 хвилин.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('workout-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://qcgpkmjzyurspnqvbbsp.supabase.co/functions/v1/remind',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 10000)
$$);
