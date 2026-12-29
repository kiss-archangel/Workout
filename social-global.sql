-- FITNESS phases 6-7: private messaging, presence, blocking, XP, seasons, teams and group challenges.
-- Run once after schema.sql, social.sql, social-realtime.sql and social-stats.sql.

-- Presence and profile display fields.
alter table public.profiles add column if not exists online_at timestamptz;
grant update (online_at) on public.profiles to authenticated;
grant select (online_at) on public.profiles to authenticated;

-- User blocks.
create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(blocker_id, blocked_id), check(blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
grant select, insert, delete on public.user_blocks to authenticated;
drop policy if exists user_blocks_read on public.user_blocks;
create policy user_blocks_read on public.user_blocks for select to authenticated using(blocker_id=auth.uid());
drop policy if exists user_blocks_add on public.user_blocks;
create policy user_blocks_add on public.user_blocks for insert to authenticated with check(blocker_id=auth.uid());
drop policy if exists user_blocks_remove on public.user_blocks;
create policy user_blocks_remove on public.user_blocks for delete to authenticated using(blocker_id=auth.uid());

-- One direct conversation per pair; membership is kept in a separate table for safe RLS.
create table if not exists public.conversations (
 id uuid primary key default gen_random_uuid(), is_group boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.conversation_members (
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(), last_read_at timestamptz,
 primary key(conversation_id,user_id)
);
create table if not exists public.direct_pairs (
 user_low uuid not null references auth.users(id) on delete cascade,
 user_high uuid not null references auth.users(id) on delete cascade,
 conversation_id uuid not null unique references public.conversations(id) on delete cascade,
 primary key(user_low,user_high), check(user_low < user_high)
);
create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(body) between 1 and 4000), created_at timestamptz not null default now(), read_at timestamptz
);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id,created_at desc);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id,conversation_id);
create or replace function public.is_conversation_member(p_cid uuid,p_uid uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.conversation_members where conversation_id=p_cid and user_id=p_uid) $$;
create or replace function public.is_blocked_between(p_a uuid,p_b uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.user_blocks where (blocker_id=p_a and blocked_id=p_b) or (blocker_id=p_b and blocked_id=p_a)) $$;
revoke all on function public.is_conversation_member(uuid,uuid) from public,anon;
revoke all on function public.is_blocked_between(uuid,uuid) from public,anon;
grant execute on function public.is_conversation_member(uuid,uuid),public.is_blocked_between(uuid,uuid) to authenticated;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.direct_pairs enable row level security;
alter table public.messages enable row level security;
grant select on public.conversations, public.conversation_members, public.direct_pairs, public.messages to authenticated;
grant insert on public.messages to authenticated;
grant update(read_at) on public.messages to authenticated;
drop policy if exists conversations_member_read on public.conversations;
create policy conversations_member_read on public.conversations for select to authenticated using(public.is_conversation_member(id,auth.uid()));
drop policy if exists conversation_members_self_read on public.conversation_members;
create policy conversation_members_self_read on public.conversation_members for select to authenticated using(public.is_conversation_member(conversation_id,auth.uid()));
drop policy if exists direct_pairs_member_read on public.direct_pairs;
create policy direct_pairs_member_read on public.direct_pairs for select to authenticated using(user_low=auth.uid() or user_high=auth.uid());
drop policy if exists messages_member_read on public.messages;
create policy messages_member_read on public.messages for select to authenticated using(
 exists(select 1 from public.conversation_members m where m.conversation_id=messages.conversation_id and m.user_id=auth.uid())
 and not public.is_blocked_between(auth.uid(),(select user_id from public.conversation_members where conversation_id=messages.conversation_id and user_id<>auth.uid() limit 1))
);
drop policy if exists messages_member_insert on public.messages;
create policy messages_member_insert on public.messages for insert to authenticated with check(sender_id=auth.uid()
 and exists(select 1 from public.conversation_members m where m.conversation_id=messages.conversation_id and m.user_id=auth.uid())
 and not public.is_blocked_between(auth.uid(),(select user_id from public.conversation_members where conversation_id=messages.conversation_id and user_id<>auth.uid() limit 1))
);
drop policy if exists messages_read_receipt on public.messages;
create policy messages_read_receipt on public.messages for update to authenticated using(
 sender_id <> auth.uid() and exists(select 1 from public.conversation_members m where m.conversation_id=messages.conversation_id and m.user_id=auth.uid()) and not public.is_blocked_between(auth.uid(),(select user_id from public.conversation_members where conversation_id=messages.conversation_id and user_id<>auth.uid() limit 1))
) with check(read_at is not null and sender_id <> auth.uid());

create or replace function public.start_direct_conversation(p_other uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare me uuid:=auth.uid(); lo uuid; hi uuid; cid uuid;
begin
 if me is null or p_other is null or me=p_other then raise exception 'Invalid participant'; end if;
 if not public.are_friends(me,p_other) then raise exception 'Особисті повідомлення доступні лише друзям'; end if;
 if exists(select 1 from public.user_blocks where (blocker_id=me and blocked_id=p_other) or (blocker_id=p_other and blocked_id=me)) then raise exception 'Повідомлення недоступні: один із користувачів заблокував іншого'; end if;
 lo:=least(me,p_other); hi:=greatest(me,p_other);
 select conversation_id into cid from public.direct_pairs where user_low=lo and user_high=hi;
 if cid is not null then return cid; end if;
 insert into public.conversations default values returning id into cid;
 insert into public.conversation_members(conversation_id,user_id) values(cid,me),(cid,p_other);
 insert into public.direct_pairs(user_low,user_high,conversation_id) values(lo,hi,cid);
 return cid;
end $$;
revoke all on function public.start_direct_conversation(uuid) from public, anon;
grant execute on function public.start_direct_conversation(uuid) to authenticated;

-- Notifications for incoming messages.
create or replace function public.notify_new_direct_message() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 insert into public.notifications(user_id,actor_id,kind,entity_id,body)
 select m.user_id,new.sender_id,'message',new.conversation_id,'Нове особисте повідомлення'
 from public.conversation_members m where m.conversation_id=new.conversation_id and m.user_id<>new.sender_id;
 update public.conversations set updated_at=new.created_at where id=new.conversation_id;
 return new;
end $$;
drop trigger if exists messages_notify_recipient on public.messages;
create trigger messages_notify_recipient after insert on public.messages for each row execute function public.notify_new_direct_message();

-- XP ledger and user level. XP is granted server-side for newly completed workouts.
create table if not exists public.user_levels (
 user_id uuid primary key references auth.users(id) on delete cascade,
 xp bigint not null default 0 check(xp>=0), level integer not null default 1 check(level>=1), updated_at timestamptz not null default now()
);
create table if not exists public.xp_ledger (
 id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
 source text not null, source_id text not null, xp integer not null check(xp>0), created_at timestamptz not null default now(), unique(user_id,source,source_id)
);
alter table public.user_levels enable row level security;
alter table public.xp_ledger enable row level security;
grant select on public.user_levels to authenticated;
grant select on public.xp_ledger to authenticated;
drop policy if exists user_levels_read on public.user_levels;
create policy user_levels_read on public.user_levels for select to authenticated using(true);
drop policy if exists xp_ledger_read on public.xp_ledger;
create policy xp_ledger_read on public.xp_ledger for select to authenticated using(user_id=auth.uid());
create or replace function public.recalculate_user_level(p_uid uuid) returns void
language plpgsql security definer set search_path=public as $$
declare total bigint;
begin
 select coalesce(sum(xp),0) into total from public.xp_ledger where user_id=p_uid;
 insert into public.user_levels(user_id,xp,level,updated_at) values(p_uid,total,(floor(total/500.0)+1)::integer,now())
 on conflict(user_id) do update set xp=excluded.xp,level=excluded.level,updated_at=now();
end $$;
create or replace function public.grant_fitness_xp(p_uid uuid,p_source text,p_source_id text,p_xp integer) returns void
language plpgsql security definer set search_path=public as $$
begin
 if p_uid is null or p_xp<=0 then return; end if;
 insert into public.xp_ledger(user_id,source,source_id,xp) values(p_uid,p_source,p_source_id,p_xp) on conflict(user_id,source,source_id) do nothing;
 perform public.recalculate_user_level(p_uid);
end $$;
revoke all on function public.grant_fitness_xp(uuid,text,text,integer) from public,anon,authenticated;
revoke all on function public.recalculate_user_level(uuid) from public,anon,authenticated;
create or replace function public.award_workout_xp() returns trigger
language plpgsql security definer set search_path=public as $$
declare w jsonb; oldmap jsonb:='{}'::jsonb; wid text;
begin
 if tg_op='UPDATE' then
   select coalesce(jsonb_object_agg(x->>'id',x),'{}'::jsonb) into oldmap from jsonb_array_elements(coalesce(old.data->'list','[]'::jsonb)) x where x ? 'id';
 end if;
 for w in select value from jsonb_array_elements(coalesce(new.data->'list','[]'::jsonb)) loop
   wid:=w->>'id';
   if wid is not null and coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false)
      and (not (oldmap ? wid) or not coalesce((oldmap->wid->>'done')::boolean,false)) then
      perform public.grant_fitness_xp(new.user_id,'workout',wid,25);
   end if;
 end loop;
 return new;
end $$;
drop trigger if exists app_data_award_workout_xp on public.app_data;
create trigger app_data_award_workout_xp after insert or update of data on public.app_data for each row execute function public.award_workout_xp();

-- Seasonal competitions and teams.
create table if not exists public.fitness_seasons (
 id text primary key, title text not null, starts_at date not null, ends_at date not null, active boolean not null default false, check(ends_at>=starts_at)
);
insert into public.fitness_seasons(id,title,starts_at,ends_at,active) values('winter-2026','Зимовий сезон 2026/27','2026-12-01','2027-02-28',true) on conflict(id) do nothing;
create table if not exists public.fitness_teams (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 3 and 40), description text not null default '', captain_id uuid not null references auth.users(id) on delete cascade, invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)), created_at timestamptz not null default now()
);
create table if not exists public.fitness_team_members (
 team_id uuid not null references public.fitness_teams(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, role text not null default 'member' check(role in ('captain','member')), joined_at timestamptz not null default now(), primary key(team_id,user_id)
);
create table if not exists public.team_challenges (
 id uuid primary key default gen_random_uuid(), team_id uuid not null references public.fitness_teams(id) on delete cascade, creator_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(title) between 3 and 80), metric text not null check(metric in ('workouts','reps')), target integer not null check(target>0), starts_at date not null, ends_at date not null, created_at timestamptz not null default now(), check(ends_at>=starts_at)
);
create table if not exists public.team_challenge_progress (
 challenge_id uuid not null references public.team_challenges(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, progress integer not null default 0 check(progress>=0), updated_at timestamptz not null default now(), primary key(challenge_id,user_id)
);
alter table public.fitness_seasons enable row level security;
alter table public.fitness_teams enable row level security;
alter table public.fitness_team_members enable row level security;
alter table public.team_challenges enable row level security;
alter table public.team_challenge_progress enable row level security;
grant select on public.fitness_seasons,public.fitness_teams,public.fitness_team_members,public.team_challenges,public.team_challenge_progress to authenticated;
grant insert on public.fitness_teams,public.fitness_team_members,public.team_challenges to authenticated;
grant update,delete on public.fitness_teams,public.team_challenges to authenticated;
grant select on public.team_challenge_progress to authenticated;
drop policy if exists seasons_read on public.fitness_seasons;
create policy seasons_read on public.fitness_seasons for select to authenticated using(true);
drop policy if exists teams_read on public.fitness_teams;
create policy teams_read on public.fitness_teams for select to authenticated using(true);
drop policy if exists teams_create on public.fitness_teams;
create policy teams_create on public.fitness_teams for insert to authenticated with check(captain_id=auth.uid());
drop policy if exists teams_update_captain on public.fitness_teams;
create policy teams_update_captain on public.fitness_teams for update to authenticated using(captain_id=auth.uid()) with check(captain_id=auth.uid());
drop policy if exists teams_delete_captain on public.fitness_teams;
create policy teams_delete_captain on public.fitness_teams for delete to authenticated using(captain_id=auth.uid());
drop policy if exists team_members_read on public.fitness_team_members;
create policy team_members_read on public.fitness_team_members for select to authenticated using(true);
drop policy if exists team_members_join_self on public.fitness_team_members;
create policy team_members_join_self on public.fitness_team_members for insert to authenticated with check(user_id=auth.uid() and (role='member' or exists(select 1 from public.fitness_teams t where t.id=team_id and t.captain_id=auth.uid())));
drop policy if exists team_members_leave_self on public.fitness_team_members;
create policy team_members_leave_self on public.fitness_team_members for delete to authenticated using(user_id=auth.uid());
drop policy if exists team_challenges_read on public.team_challenges;
create policy team_challenges_read on public.team_challenges for select to authenticated using(exists(select 1 from public.fitness_team_members m where m.team_id=team_challenges.team_id and m.user_id=auth.uid()));
drop policy if exists team_challenges_create on public.team_challenges;
create policy team_challenges_create on public.team_challenges for insert to authenticated with check(creator_id=auth.uid() and exists(select 1 from public.fitness_team_members m where m.team_id=team_challenges.team_id and m.user_id=auth.uid()));
drop policy if exists team_challenge_progress_read on public.team_challenge_progress;
create policy team_challenge_progress_read on public.team_challenge_progress for select to authenticated using(exists(select 1 from public.team_challenges c join public.fitness_team_members m on m.team_id=c.team_id where c.id=challenge_id and m.user_id=auth.uid()));
revoke insert,update,delete on public.team_challenge_progress from authenticated;

-- Calculate each member's group-challenge progress from canonical synced workout data.
create or replace function public.refresh_team_challenge_progress_for_user(p_uid uuid) returns void
language plpgsql security definer set search_path=public as $$
declare v_list jsonb; ch record; val integer;
begin
 select coalesce(data->'list','[]'::jsonb) into v_list from public.app_data where user_id=p_uid;
 if v_list is null or jsonb_typeof(v_list)<>'array' then v_list:='[]'::jsonb; end if;
 for ch in select c.id,c.metric,c.starts_at,c.ends_at from public.team_challenges c join public.fitness_team_members m on m.team_id=c.team_id where m.user_id=p_uid loop
  if ch.metric='workouts' then
   select count(*)::integer into val from jsonb_array_elements(v_list) w where coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false) and case when (w->>'date') ~ '^\d{4}-\d{2}-\d{2}$' then (w->>'date')::date between ch.starts_at and ch.ends_at else false end;
  else
   select coalesce(sum(case when (s->>'reps') ~ '^\d+(\.\d+)?$' then (s->>'reps')::numeric else 0 end),0)::integer into val
   from jsonb_array_elements(v_list) w cross join lateral jsonb_array_elements(case when jsonb_typeof(w->'items')='array' then w->'items' else '[]'::jsonb end) e cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'sets')='array' then e->'sets' else '[]'::jsonb end) s
   where coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false) and coalesce((s->>'done')::boolean,false) and case when (w->>'date') ~ '^\d{4}-\d{2}-\d{2}$' then (w->>'date')::date between ch.starts_at and ch.ends_at else false end;
  end if;
  insert into public.team_challenge_progress(challenge_id,user_id,progress,updated_at) values(ch.id,p_uid,greatest(0,coalesce(val,0)),now()) on conflict(challenge_id,user_id) do update set progress=excluded.progress,updated_at=now();
 end loop;
end $$;
create or replace function public.refresh_my_team_challenge_progress() returns void
language plpgsql security definer set search_path=public as $$ begin if auth.uid() is null then raise exception 'Authentication required'; end if; perform public.refresh_team_challenge_progress_for_user(auth.uid()); end $$;
revoke all on function public.refresh_team_challenge_progress_for_user(uuid) from public,anon,authenticated;
grant execute on function public.refresh_my_team_challenge_progress() to authenticated;
create or replace function public.on_app_data_refresh_team_challenges() returns trigger language plpgsql security definer set search_path=public as $$ begin perform public.refresh_team_challenge_progress_for_user(new.user_id); return new; end $$;
drop trigger if exists app_data_refresh_team_challenges on public.app_data;
create trigger app_data_refresh_team_challenges after insert or update of data on public.app_data for each row execute function public.on_app_data_refresh_team_challenges();

-- XP for achievements and completed friend/group challenges is server-issued and deduplicated.
create or replace function public.award_achievement_xp() returns trigger language plpgsql security definer set search_path=public as $$ begin perform public.grant_fitness_xp(new.user_id,'achievement',new.achievement_id,100); return new; end $$;
drop trigger if exists user_achievement_award_xp on public.user_achievements;
create trigger user_achievement_award_xp after insert on public.user_achievements for each row execute function public.award_achievement_xp();
create or replace function public.award_friend_challenge_xp() returns trigger language plpgsql security definer set search_path=public as $$ declare target integer; begin select c.target into target from public.challenges c where c.id=new.challenge_id; if target is not null and new.progress>=target and (tg_op='INSERT' or coalesce(old.progress,0)<target) then perform public.grant_fitness_xp(new.user_id,'friend_challenge',new.challenge_id::text,75); end if; return new; end $$;
drop trigger if exists challenge_member_award_xp on public.challenge_members;
create trigger challenge_member_award_xp after insert or update of progress on public.challenge_members for each row execute function public.award_friend_challenge_xp();
create or replace function public.award_team_challenge_xp() returns trigger language plpgsql security definer set search_path=public as $$ declare target integer; begin select c.target into target from public.team_challenges c where c.id=new.challenge_id; if target is not null and new.progress>=target and (tg_op='INSERT' or coalesce(old.progress,0)<target) then perform public.grant_fitness_xp(new.user_id,'team_challenge',new.challenge_id::text,100); end if; return new; end $$;
drop trigger if exists team_challenge_award_xp on public.team_challenge_progress;
create trigger team_challenge_award_xp after insert or update of progress on public.team_challenge_progress for each row execute function public.award_team_challenge_xp();


-- Seasonal XP standings: public totals, while the detailed XP ledger remains private.
create table if not exists public.season_scores (
 season_id text not null references public.fitness_seasons(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 xp bigint not null default 0 check(xp>=0), updated_at timestamptz not null default now(),
 primary key(season_id,user_id)
);
alter table public.season_scores enable row level security;
grant select on public.season_scores to authenticated;
drop policy if exists season_scores_read on public.season_scores;
create policy season_scores_read on public.season_scores for select to authenticated using(true);
create or replace function public.add_season_xp_from_ledger() returns trigger language plpgsql security definer set search_path=public as $$
declare s record;
begin
 for s in select id from public.fitness_seasons where new.created_at::date between starts_at and ends_at loop
  insert into public.season_scores(season_id,user_id,xp,updated_at) values(s.id,new.user_id,new.xp,now())
  on conflict(season_id,user_id) do update set xp=public.season_scores.xp+excluded.xp,updated_at=now();
 end loop;
 return new;
end $$;
drop trigger if exists xp_ledger_season_score on public.xp_ledger;
create trigger xp_ledger_season_score after insert on public.xp_ledger for each row execute function public.add_season_xp_from_ledger();

-- Automatic personal-record detection from synced, completed workouts.
create table if not exists public.personal_records (
 user_id uuid not null references auth.users(id) on delete cascade,
 exercise_name text not null, metric text not null check(metric in ('weight','reps','volume')),
 record_value numeric not null, workout_id text, achieved_at timestamptz not null default now(),
 primary key(user_id,exercise_name,metric)
);
alter table public.personal_records enable row level security;
grant select on public.personal_records to authenticated;
drop policy if exists personal_records_read on public.personal_records;
create policy personal_records_read on public.personal_records for select to authenticated using(user_id=auth.uid() or public.are_friends(user_id,auth.uid()));
create or replace function public.detect_personal_records() returns trigger language plpgsql security definer set search_path=public as $$
declare w jsonb; e jsonb; st jsonb; nm text; wid text; kg numeric; reps numeric; vol numeric; oldv numeric; metric_name text; metric_val numeric; changed boolean;
begin
 for w in select value from jsonb_array_elements(case when jsonb_typeof(new.data->'list')='array' then new.data->'list' else '[]'::jsonb end) loop
  if not coalesce((w->>'done')::boolean,false) or coalesce((w->>'del')::boolean,false) then continue; end if;
  wid:=coalesce(w->>'id','');
  for e in select value from jsonb_array_elements(case when jsonb_typeof(w->'items')='array' then w->'items' else '[]'::jsonb end) loop
   nm:=left(trim(coalesce(e->>'name','')),120); if nm='' then continue; end if;
   for st in select value from jsonb_array_elements(case when jsonb_typeof(e->'sets')='array' then e->'sets' else '[]'::jsonb end) loop
    if not coalesce((st->>'done')::boolean,false) then continue; end if;
    kg:=case when coalesce(st->>'kg',st->>'pkg') ~ '^\d+(\.\d+)?$' then coalesce(st->>'kg',st->>'pkg')::numeric else 0 end;
    reps:=case when coalesce(st->>'reps','') ~ '^\d+(\.\d+)?$' then (st->>'reps')::numeric else 0 end;
    vol:=kg*reps;
    foreach metric_name in array array['weight','reps','volume'] loop
     metric_val:=case metric_name when 'weight' then kg when 'reps' then reps else vol end;
     if metric_val<=0 then continue; end if;
     oldv:=null; select record_value into oldv from public.personal_records where user_id=new.user_id and exercise_name=nm and metric=metric_name;
     if oldv is null or metric_val>oldv then
      insert into public.personal_records(user_id,exercise_name,metric,record_value,workout_id,achieved_at) values(new.user_id,nm,metric_name,metric_val,wid,now())
      on conflict(user_id,exercise_name,metric) do update set record_value=excluded.record_value,workout_id=excluded.workout_id,achieved_at=now()
      where public.personal_records.record_value<excluded.record_value;
      changed:=found;
      if changed then
       insert into public.notifications(user_id,actor_id,kind,body) values(new.user_id,new.user_id,'personal_record','Новий особистий рекорд: '||nm||' ('||metric_name||') — '||metric_val);
       perform public.grant_fitness_xp(new.user_id,'personal_record',nm||':'||metric_name||':'||metric_val::text,50);
      end if;
     end if;
    end loop;
   end loop;
  end loop;
 end loop;
 return new;
end $$;
drop trigger if exists app_data_detect_personal_records on public.app_data;
create trigger app_data_detect_personal_records after insert or update of data on public.app_data for each row execute function public.detect_personal_records();

-- Add the new tables to Supabase Realtime publication, idempotently.
do $$ declare t text; begin
 foreach t in array array['messages','conversation_members','user_levels','fitness_teams','fitness_team_members','team_challenges','team_challenge_progress','season_scores','personal_records'] loop
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then execute format('alter publication supabase_realtime add table public.%I',t); end if;
 end loop;
end $$;
