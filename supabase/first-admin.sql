-- Спочатку створіть користувача admin@workout.local в Authentication → Users (Auto Confirm)
insert into public.profiles (id, login, role)
select id, 'admin', 'admin' from auth.users where email = 'admin@workout.local';
