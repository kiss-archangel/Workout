-- Виконати після social-realtime.sql та social-stats.sql. Безпечно повторювати.
drop policy if exists user_achievements_friends_read on public.user_achievements;
create policy user_achievements_friends_read on public.user_achievements
  for select to authenticated using (public.are_friends(auth.uid(), user_id));

create or replace function public.fitness_notify_achievement() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into public.notifications(user_id,actor_id,kind,body)
  select new.user_id,new.user_id,'achievement','Новий трофей: '||a.title
  from public.achievements a where a.id=new.achievement_id;
  return new;
end $$;
drop trigger if exists fitness_achievement_notification on public.user_achievements;
create trigger fitness_achievement_notification after insert on public.user_achievements
for each row execute function public.fitness_notify_achievement();

-- Статистика друга: лише дати, вправи та підходи, без решти app_data.
create or replace function public.friend_workouts(p_friend uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('done',true,'date',w->'date','items',w->'items')),'[]'::jsonb)
  from public.app_data d
  cross join lateral jsonb_array_elements(case when jsonb_typeof(d.data->'list')='array' then d.data->'list' else '[]'::jsonb end) w
  where d.user_id=p_friend and public.are_friends(auth.uid(),p_friend)
    and w->>'done'='true' and coalesce(w->>'del','false')<>'true';
$$;
revoke all on function public.friend_workouts(uuid) from public, anon;
grant execute on function public.friend_workouts(uuid) to authenticated;

-- Захист: отримувач запиту може змінити лише статус, а не учасників.
revoke update on public.friend_requests from authenticated;
grant update(status, updated_at) on public.friend_requests to authenticated;

-- Захист: писати в чат можна лише поки ви друзі.
drop policy if exists messages_member_insert on public.messages;
create policy messages_member_insert on public.messages for insert to authenticated with check(
  sender_id=auth.uid()
  and exists(select 1 from public.conversation_members m
    where m.conversation_id=messages.conversation_id and m.user_id<>auth.uid()
      and public.is_conversation_member(messages.conversation_id,auth.uid())
      and public.are_friends(auth.uid(),m.user_id)
      and not public.is_blocked_between(auth.uid(),m.user_id))
);
