-- FITNESS social notifications + Realtime migration (run after social.sql)
-- Safe to run repeatedly.

create index if not exists notifications_user_created_idx
  on public.notifications(user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications(user_id) where read_at is null;

-- Allow a signed-in user to mark only their own notifications as read.
drop policy if exists notifications_own_read on public.notifications;
create policy notifications_own_read on public.notifications
  for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_own_update on public.notifications;
create policy notifications_own_update on public.notifications
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid());
grant select, update on public.notifications to authenticated;

create or replace function public.fitness_push_notification(
  p_user_id uuid, p_actor_id uuid, p_kind text, p_entity_id uuid, p_body text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user_id is null or p_actor_id is null or p_user_id = p_actor_id then return; end if;
  insert into public.notifications(user_id, actor_id, kind, entity_id, body)
  values (p_user_id, p_actor_id, p_kind, p_entity_id, left(coalesce(p_body,''), 300));
end;
$$;
revoke all on function public.fitness_push_notification(uuid,uuid,text,uuid,text) from public, anon, authenticated;

create or replace function public.fitness_notify_friend_request()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.fitness_push_notification(new.receiver_id,new.sender_id,'friend_request',new.id,'Надіслано запит у друзі');
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.fitness_push_notification(new.sender_id,new.receiver_id,'friend_accepted',new.id,'Ваш запит у друзі прийнято');
  end if;
  return new;
end;
$$;
drop trigger if exists fitness_friend_request_notification on public.friend_requests;
create trigger fitness_friend_request_notification
after insert or update of status on public.friend_requests
for each row execute function public.fitness_notify_friend_request();

create or replace function public.fitness_notify_reaction()
returns trigger language plpgsql security definer set search_path=public as $$
declare owner_id uuid;
begin
  select user_id into owner_id from public.activity_posts where id = new.post_id;
  perform public.fitness_push_notification(owner_id,new.user_id,'reaction',new.post_id,'Ваша публікація отримала реакцію '||new.reaction);
  return new;
end;
$$;
drop trigger if exists fitness_reaction_notification on public.activity_reactions;
create trigger fitness_reaction_notification after insert on public.activity_reactions
for each row execute function public.fitness_notify_reaction();

create or replace function public.fitness_notify_comment()
returns trigger language plpgsql security definer set search_path=public as $$
declare owner_id uuid;
begin
  select user_id into owner_id from public.activity_posts where id = new.post_id;
  perform public.fitness_push_notification(owner_id,new.user_id,'comment',new.post_id,'Новий коментар: '||left(new.body,180));
  return new;
end;
$$;
drop trigger if exists fitness_comment_notification on public.activity_comments;
create trigger fitness_comment_notification after insert on public.activity_comments
for each row execute function public.fitness_notify_comment();

create or replace function public.fitness_notify_friend_workout()
returns trigger language plpgsql security definer set search_path=public as $$
declare friend_id uuid; msg text;
begin
  if new.kind not in ('workout_started','workout_completed') then return new; end if;
  msg := case when new.kind='workout_started' then 'Друг почав тренування' else 'Друг завершив тренування 💪' end;
  for friend_id in
    select case when f.sender_id=new.user_id then f.receiver_id else f.sender_id end
    from public.friend_requests f
    where f.status='accepted' and (f.sender_id=new.user_id or f.receiver_id=new.user_id)
  loop
    perform public.fitness_push_notification(friend_id,new.user_id,new.kind,new.id,msg);
  end loop;
  return new;
end;
$$;
drop trigger if exists fitness_workout_notification on public.activity_posts;
create trigger fitness_workout_notification after insert on public.activity_posts
for each row execute function public.fitness_notify_friend_workout();

-- Realtime event delivery. The table's RLS still limits visible rows to their owner.
do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='friend_requests') then
    alter publication supabase_realtime add table public.friend_requests;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_posts') then
    alter publication supabase_realtime add table public.activity_posts;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_comments') then
    alter publication supabase_realtime add table public.activity_comments;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_reactions') then
    alter publication supabase_realtime add table public.activity_reactions;
  end if;
end $$;
