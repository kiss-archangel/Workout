-- Дозволяє переглядати список друзів профілю, якщо цей профіль є вашим другом.
-- Виконати один раз у Supabase SQL Editor після social-friends.sql.

drop policy if exists friend_requests_friends_of_friends_read on public.friend_requests;
create policy friend_requests_friends_of_friends_read
on public.friend_requests
for select
to authenticated
using (
  status = 'accepted'
  and (
    public.are_friends(auth.uid(), sender_id)
    or public.are_friends(auth.uid(), receiver_id)
  )
);
