-- Захист прогресу викликів. Виконати один раз після social-stats.sql (безпечно повторювати).
-- Прогрес рахує лише сервер; клієнт може тільки приєднатися до виклику. Дані не змінюються.
revoke insert, update on public.challenge_members from anon, authenticated;
grant insert (challenge_id, user_id) on public.challenge_members to authenticated;
