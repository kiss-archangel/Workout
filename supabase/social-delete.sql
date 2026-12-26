-- Видалення сповіщень і групових викликів. Безпечно повторювати.
grant delete on public.notifications to authenticated;
drop policy if exists notifications_own_delete on public.notifications;
create policy notifications_own_delete on public.notifications
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists team_challenges_delete_own on public.team_challenges;
create policy team_challenges_delete_own on public.team_challenges
  for delete to authenticated using (creator_id = auth.uid());
