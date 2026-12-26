-- Лічильники в профілі: бачить сам користувач та його друзі. Виконати після social-friends.sql.
create or replace function public.profile_counts(p_user uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select case when auth.uid()=p_user or public.are_friends(auth.uid(),p_user) then jsonb_build_object(
    'workouts',(select count(*) from public.app_data d
       cross join lateral jsonb_array_elements(case when jsonb_typeof(d.data->'list')='array' then d.data->'list' else '[]'::jsonb end) w
       where d.user_id=p_user and w->>'done'='true' and coalesce(w->>'del','false')<>'true'),
    'friends',(select count(*) from public.friend_requests f where f.status='accepted' and p_user in (f.sender_id,f.receiver_id)),
    'trophies',(select count(*) from public.user_achievements a where a.user_id=p_user)
  ) end;
$$;
revoke all on function public.profile_counts(uuid) from public, anon;
grant execute on function public.profile_counts(uuid) to authenticated;
