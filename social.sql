-- FITNESS social extension. Run once in Supabase SQL Editor after schema.sql.
alter table public.profiles add column if not exists display_name text not null default '';
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists cover_url text;
alter table public.profiles add column if not exists trophy_sound boolean not null default true;

-- Public profile directory exposes only the columns granted below.
drop policy if exists "read profile" on public.profiles;
create policy "profiles visible to signed in members" on public.profiles for select to authenticated using (public.is_member());
revoke select on public.profiles from authenticated;
grant select (id, login, role, display_name, bio, avatar_url, cover_url) on public.profiles to authenticated;
grant update (display_name, bio, avatar_url, cover_url, trophy_sound) on public.profiles to authenticated;
create policy "edit own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create table if not exists public.friend_requests (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 receiver_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(sender_id <> receiver_id), unique(sender_id, receiver_id)
);
alter table public.friend_requests enable row level security;
grant select, insert, update, delete on public.friend_requests to authenticated;
drop policy if exists friend_requests_read on public.friend_requests;
create policy friend_requests_read on public.friend_requests for select to authenticated using (sender_id=auth.uid() or receiver_id=auth.uid());
drop policy if exists friend_requests_insert on public.friend_requests;
create policy friend_requests_insert on public.friend_requests for insert to authenticated with check(sender_id=auth.uid() and status='pending');
drop policy if exists friend_requests_update on public.friend_requests;
create policy friend_requests_update on public.friend_requests for update to authenticated using(receiver_id=auth.uid()) with check(receiver_id=auth.uid() and status in ('accepted','rejected'));
drop policy if exists friend_requests_delete on public.friend_requests;
create policy friend_requests_delete on public.friend_requests for delete to authenticated using(sender_id=auth.uid() or receiver_id=auth.uid());

create or replace function public.are_friends(a uuid,b uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.friend_requests where status='accepted' and ((sender_id=a and receiver_id=b) or (sender_id=b and receiver_id=a)))
$$;

create table if not exists public.activity_posts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('workout_started','workout_completed','status')), workout_id text unique,
 body text not null default '', workout_date date, workout_count integer, created_at timestamptz not null default now()
);
alter table public.activity_posts enable row level security;
grant select,insert,delete on public.activity_posts to authenticated;
create policy activity_read on public.activity_posts for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.friend_requests f where f.status='accepted' and ((f.sender_id=auth.uid() and f.receiver_id=user_id) or (f.receiver_id=auth.uid() and f.sender_id=user_id))));
create policy activity_insert on public.activity_posts for insert to authenticated with check(user_id=auth.uid());
create policy activity_delete on public.activity_posts for delete to authenticated using(user_id=auth.uid());

create table if not exists public.activity_reactions (
 id uuid primary key default gen_random_uuid(), post_id uuid not null references public.activity_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade, reaction text not null check(reaction in ('💪','🔥','❤️','👏','😂')),
 created_at timestamptz not null default now(), unique(post_id,user_id)
);
alter table public.activity_reactions enable row level security;
grant select,insert,delete on public.activity_reactions to authenticated;
create policy reactions_read on public.activity_reactions for select to authenticated using(exists(select 1 from public.activity_posts p where p.id=post_id and (p.user_id=auth.uid() or public.are_friends(p.user_id,auth.uid()))));
create policy reactions_insert on public.activity_reactions for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.activity_posts p where p.id=post_id and public.are_friends(p.user_id,auth.uid())));
create policy reactions_delete on public.activity_reactions for delete to authenticated using(user_id=auth.uid());

create table if not exists public.activity_comments (
 id uuid primary key default gen_random_uuid(), post_id uuid not null references public.activity_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade, body text not null check(length(body) between 1 and 500), created_at timestamptz not null default now()
);
alter table public.activity_comments enable row level security;
grant select,insert,delete on public.activity_comments to authenticated;
create policy comments_read on public.activity_comments for select to authenticated using(exists(select 1 from public.activity_posts p where p.id=post_id and (p.user_id=auth.uid() or public.are_friends(p.user_id,auth.uid()))));
create policy comments_insert on public.activity_comments for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.activity_posts p where p.id=post_id and public.are_friends(p.user_id,auth.uid())));
create policy comments_delete on public.activity_comments for delete to authenticated using(user_id=auth.uid());

create table if not exists public.achievements (
 id text primary key, title text not null, description text not null, tier text not null check(tier in ('bronze','silver','gold','platinum')),
 category text not null default 'Тренування', target integer not null default 1, metric text not null default 'workouts', secret boolean not null default false, sort_order integer not null default 0
);
create table if not exists public.user_achievements (
 user_id uuid not null references auth.users(id) on delete cascade, achievement_id text not null references public.achievements(id) on delete cascade,
 earned_at timestamptz not null default now(), primary key(user_id,achievement_id)
);
alter table public.achievements enable row level security; alter table public.user_achievements enable row level security;
grant select on public.achievements to authenticated;
grant select,insert on public.user_achievements to authenticated;
create policy achievements_catalog_read on public.achievements for select to authenticated using(true);
create policy user_achievements_read on public.user_achievements for select to authenticated using(user_id=auth.uid());
create policy user_achievements_insert on public.user_achievements for insert to authenticated with check(user_id=auth.uid());

create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete cascade, kind text not null, entity_id uuid, body text not null default '', read_at timestamptz, created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
grant select,update on public.notifications to authenticated;
create policy notifications_own_read on public.notifications for select to authenticated using(user_id=auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create table if not exists public.challenges (
 id uuid primary key default gen_random_uuid(), creator_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(title) between 3 and 80), description text not null default '', metric text not null default 'workouts' check(metric in ('workouts','reps')),
 target integer not null check(target>0), starts_at date not null, ends_at date not null, created_at timestamptz not null default now(), check(ends_at>=starts_at)
);
create table if not exists public.challenge_members (
 challenge_id uuid not null references public.challenges(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
 progress integer not null default 0 check(progress>=0), joined_at timestamptz not null default now(), primary key(challenge_id,user_id)
);
alter table public.challenges enable row level security; alter table public.challenge_members enable row level security;
grant select,insert,update,delete on public.challenges,public.challenge_members to authenticated;
create policy challenge_read on public.challenges for select to authenticated using(creator_id=auth.uid() or exists(select 1 from public.challenge_members m where m.challenge_id=id and m.user_id=auth.uid()) or public.are_friends(creator_id,auth.uid()));
create policy challenge_create on public.challenges for insert to authenticated with check(creator_id=auth.uid());
create policy challenge_update on public.challenges for update to authenticated using(creator_id=auth.uid()) with check(creator_id=auth.uid());
create policy challenge_delete on public.challenges for delete to authenticated using(creator_id=auth.uid());
create or replace function public.can_view_challenge_members(cid uuid, uid uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.challenges c where c.id=cid and (c.creator_id=uid or public.are_friends(c.creator_id,uid))) $$;
create policy challenge_members_read on public.challenge_members for select to authenticated using(user_id=auth.uid() or public.can_view_challenge_members(challenge_id,auth.uid()));
create policy challenge_members_join on public.challenge_members for insert to authenticated with check(user_id=auth.uid());
create policy challenge_members_progress on public.challenge_members for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

insert into public.achievements(id,title,description,tier,category,target,metric,secret,sort_order) values
('first_workout','Перший крок','Заверши своє перше тренування.','bronze','Тренування',1,'workouts',false,1),
('workouts_10','У ритмі','Заверши 10 тренувань.','bronze','Тренування',10,'workouts',false,2),
('workouts_30','Сила звички','Заверши 30 тренувань.','silver','Тренування',30,'workouts',false,3),
('workouts_50','Незламний','Заверши 50 тренувань.','gold','Тренування',50,'workouts',false,4),
('workouts_100','Легенда залу','Заверши 100 тренувань.','platinum','Тренування',100,'workouts',false,5),
('reps_100','Перші 100','Виконай 100 повторень.','bronze','Повторення',100,'reps',false,6),
('reps_1000','Тисяча повторень','Виконай 1000 повторень.','gold','Повторення',1000,'reps',false,7),
('secret_early','Ранній старт','Секретне досягнення.','silver','Секретні',1,'early',true,8)
on conflict(id) do update set title=excluded.title,description=excluded.description,tier=excluded.tier,category=excluded.category,target=excluded.target,metric=excluded.metric,secret=excluded.secret,sort_order=excluded.sort_order;

-- Supabase Realtime: publish social tables (safe to run repeatedly).
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_posts') then alter publication supabase_realtime add table public.activity_posts; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_reactions') then alter publication supabase_realtime add table public.activity_reactions; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then alter publication supabase_realtime add table public.notifications; end if;
end $$;

-- Storage bucket for profile pictures and covers.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('fitness-profiles','fitness-profiles',true,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
drop policy if exists "fitness profile images public read" on storage.objects;
create policy "fitness profile images public read" on storage.objects for select using(bucket_id='fitness-profiles');
drop policy if exists "fitness profile images own upload" on storage.objects;
create policy "fitness profile images own upload" on storage.objects for insert to authenticated with check(bucket_id='fitness-profiles' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "fitness profile images own update" on storage.objects;
create policy "fitness profile images own update" on storage.objects for update to authenticated using(bucket_id='fitness-profiles' and (storage.foldername(name))[1]=auth.uid()::text) with check(bucket_id='fitness-profiles' and (storage.foldername(name))[1]=auth.uid()::text);

-- Award trophies from the server-side synced workout history; clients cannot mint trophies.
create or replace function public.award_my_achievements() returns integer
language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); workout_total integer := 0; rep_total integer := 0; added integer := 0;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 select count(*) into workout_total
 from jsonb_array_elements(coalesce((select data->'list' from public.app_data where user_id=uid),'[]'::jsonb)) w
 where coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false);
 select coalesce(sum((s->>'reps')::integer),0) into rep_total
 from jsonb_array_elements(coalesce((select data->'list' from public.app_data where user_id=uid),'[]'::jsonb)) w
 cross join lateral jsonb_array_elements(coalesce(w->'items','[]'::jsonb)) e
 cross join lateral jsonb_array_elements(coalesce(e->'sets','[]'::jsonb)) s
 where coalesce((w->>'done')::boolean,false) and not coalesce((w->>'del')::boolean,false) and coalesce((s->>'done')::boolean,false);
 insert into public.user_achievements(user_id,achievement_id)
 select uid,a.id from public.achievements a
 where not a.secret and ((a.metric='workouts' and workout_total>=a.target) or (a.metric='reps' and rep_total>=a.target))
 on conflict do nothing;
 get diagnostics added = row_count;
 return added;
end $$;
revoke insert on public.user_achievements from authenticated;
grant execute on function public.award_my_achievements() to authenticated;
