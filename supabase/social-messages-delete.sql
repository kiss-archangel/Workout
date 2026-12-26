-- Особисте очищення історії чату та видалення власних повідомлень.
-- Запустити один раз у Supabase SQL Editor після social-global.sql.
alter table public.conversation_members add column if not exists cleared_at timestamptz;
grant delete on public.messages to authenticated;
drop policy if exists messages_sender_delete on public.messages;
create policy messages_sender_delete on public.messages for delete to authenticated
using (sender_id = auth.uid() and exists (
  select 1 from public.conversation_members cm
  where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
));
-- Очищення приховує старі повідомлення лише для того, хто натиснув кнопку.
drop policy if exists messages_member_read on public.messages;
create policy messages_member_read on public.messages for select to authenticated
using (
  exists (select 1 from public.conversation_members cm
    where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
      and (cm.cleared_at is null or messages.created_at > cm.cleared_at))
  and not public.is_blocked_between(auth.uid(),
    (select cm2.user_id from public.conversation_members cm2
     where cm2.conversation_id = messages.conversation_id and cm2.user_id <> auth.uid() limit 1))
);
create or replace function public.clear_my_direct_conversation(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.conversation_members set cleared_at = now()
  where conversation_id = p_conversation_id and user_id = auth.uid();
  if not found then raise exception 'Переписку не знайдено'; end if;
end;
$$;
revoke all on function public.clear_my_direct_conversation(uuid) from public, anon;
grant execute on function public.clear_my_direct_conversation(uuid) to authenticated;
