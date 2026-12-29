-- FITNESS phase 4: workout statistics, streak trophies and automatic challenge progress.
-- Run after schema.sql, social.sql and social-realtime.sql.

-- Recalculate progress from the authenticated user's canonical Supabase app_data.
create or replace function public.refresh_challenge_progress_for_user(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_list jsonb;
  v_ch record;
  v_progress integer;
begin
  if p_uid is null then return; end if;
  select coalesce(data->'list','[]'::jsonb) into v_list
  from public.app_data where user_id = p_uid;
  if v_list is null or jsonb_typeof(v_list) <> 'array' then v_list := '[]'::jsonb; end if;

  for v_ch in
    select cm.challenge_id, c.metric, c.starts_at, c.ends_at
    from public.challenge_members cm
    join public.challenges c on c.id = cm.challenge_id
    where cm.user_id = p_uid
  loop
    if v_ch.metric = 'workouts' then
      select count(*)::integer into v_progress
      from jsonb_array_elements(v_list) w
      where coalesce((w->>'done')::boolean, false)
        and not coalesce((w->>'del')::boolean, false)
        and case when (w->>'date') ~ '^\d{4}-\d{2}-\d{2}$' then (w->>'date')::date between v_ch.starts_at and v_ch.ends_at else false end;
    else
      select coalesce(sum(case when (s->>'reps') ~ '^\d+(\.\d+)?$' then (s->>'reps')::numeric else 0 end),0)::integer
      into v_progress
      from jsonb_array_elements(v_list) w
      cross join lateral jsonb_array_elements(case when jsonb_typeof(w->'items')='array' then w->'items' else '[]'::jsonb end) e
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'sets')='array' then e->'sets' else '[]'::jsonb end) s
      where coalesce((w->>'done')::boolean, false)
        and not coalesce((w->>'del')::boolean, false)
        and coalesce((s->>'done')::boolean, false)
        and case when (w->>'date') ~ '^\d{4}-\d{2}-\d{2}$' then (w->>'date')::date between v_ch.starts_at and v_ch.ends_at else false end;
    end if;
    update public.challenge_members
      set progress = greatest(0, coalesce(v_progress,0))
      where challenge_id = v_ch.challenge_id and user_id = p_uid;
  end loop;
end;
$$;
revoke all on function public.refresh_challenge_progress_for_user(uuid) from public, anon, authenticated;

create or replace function public.refresh_my_challenge_progress()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform public.refresh_challenge_progress_for_user(auth.uid());
end;
$$;
grant execute on function public.refresh_my_challenge_progress() to authenticated;

create or replace function public.on_app_data_refresh_challenges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.refresh_challenge_progress_for_user(new.user_id);
  return new;
end;
$$;
drop trigger if exists app_data_refresh_challenges on public.app_data;
create trigger app_data_refresh_challenges
after insert or update of data on public.app_data
for each row execute function public.on_app_data_refresh_challenges();

-- Extend the existing award function with 7-day and 30-day consistency trophies.
create or replace function public.award_my_achievements()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  workout_total integer := 0;
  rep_total integer := 0;
  streak_days integer := 0;
  added integer := 0;
  v_list jsonb;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  select coalesce(data->'list','[]'::jsonb) into v_list from public.app_data where user_id=uid;
  if v_list is null or jsonb_typeof(v_list) <> 'array' then v_list := '[]'::jsonb; end if;

  select count(*)::integer into workout_total
  from jsonb_array_elements(v_list) w
  where coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false);

  select coalesce(sum(case when (s->>'reps') ~ '^\d+(\.\d+)?$' then (s->>'reps')::numeric else 0 end),0)::integer into rep_total
  from jsonb_array_elements(v_list) w
  cross join lateral jsonb_array_elements(case when jsonb_typeof(w->'items')='array' then w->'items' else '[]'::jsonb end) e
  cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'sets')='array' then e->'sets' else '[]'::jsonb end) s
  where coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false)
    and coalesce((s->>'done')::boolean,false);

  with workout_days as (
    select distinct (w->>'date')::date as d
    from jsonb_array_elements(v_list) w
    where coalesce((w->>'done')::boolean,false)
      and not coalesce((w->>'del')::boolean,false)
      and case when (w->>'date') ~ '^\d{4}-\d{2}-\d{2}$' then true else false end
  ), grouped as (
    select d, d - (row_number() over(order by d))::integer as grp from workout_days
  ), runs as (
    select count(*)::integer as n from grouped group by grp
  )
  select coalesce(max(n),0)::integer into streak_days from runs;

  insert into public.user_achievements(user_id,achievement_id)
  select uid,a.id from public.achievements a
  where not a.secret and (
    (a.metric='workouts' and workout_total>=a.target)
    or (a.metric='reps' and rep_total>=a.target)
    or (a.metric='streak' and streak_days>=a.target)
  )
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;
revoke insert on public.user_achievements from authenticated;
grant execute on function public.award_my_achievements() to authenticated;

insert into public.achievements(id,title,description,tier,category,target,metric,secret,sort_order) values
('streak_7','Тиждень сили','Тренуйся 7 днів поспіль.','silver','Регулярність',7,'streak',false,20),
('streak_30','Залізна дисципліна','Тренуйся 30 днів поспіль.','platinum','Регулярність',30,'streak',false,21)
on conflict(id) do update set title=excluded.title,description=excluded.description,tier=excluded.tier,category=excluded.category,target=excluded.target,metric=excluded.metric,secret=excluded.secret,sort_order=excluded.sort_order;

-- Recalculate current challenge progress once for every existing membership.
do $$
declare r record;
begin
  for r in select distinct user_id from public.challenge_members loop
    perform public.refresh_challenge_progress_for_user(r.user_id);
  end loop;
end $$;
