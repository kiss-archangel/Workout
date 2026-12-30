-- Сповіщення про повідомлення, досягнення та рекорди. Виконайте ПІСЛЯ reminders.sql (повторний запуск безпечний).
alter table public.push_reminders
  add column if not exists remind boolean not null default true,
  add column if not exists chat boolean not null default false,
  add column if not exists ach boolean not null default false,
  add column if not exists muted uuid[] not null default '{}';
alter table public.notifications add column if not exists pushed_at timestamptz;

create or replace function public.push_new_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('message', 'achievement', 'personal_record')
     and exists (select 1 from public.push_reminders r where r.user_id = new.user_id and (r.chat or r.ach)) then
    perform net.http_post(
      url := 'https://qcgpkmjzyurspnqvbbsp.supabase.co/functions/v1/remind',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('notify', new.id),
      timeout_milliseconds := 10000);
  end if;
  return new;
exception when others then
  return new;  -- збій сповіщення не має заважати надсиланню повідомлення
end $$;
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.push_new_notification();
