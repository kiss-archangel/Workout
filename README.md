# WORKOUT: налаштування
1. supabase.com → New project. SQL Editor → виконайте `supabase/schema.sql`.
2. Authentication → Users → Add user: `admin@workout.local`, надійний пароль, Auto Confirm User. Це службова адреса, листи не надсилаються.
3. SQL Editor → виконайте `supabase/first-admin.sql`.
4. Authentication → Sign In / Providers → вимкніть "Allow new users to sign up".
5. Edge Functions → Deploy a new function → назва `admin-users` → вставте `supabase/functions/admin-users/index.ts` → Deploy.
   Якщо функція відхиляє запити з кодом 401, вимкніть у її налаштуваннях перевірку JWT (функція сама перевіряє користувача).
6. Project Settings → API Keys: впишіть Project URL і publishable (anon) ключ у `index.html`: `SB_URL='…',SB_KEY='…'`.
   НІКОЛИ не вставляйте secret / service_role ключ.
7. GitHub: завантажте всі файли в репозиторій; Settings → Pages → Deploy from a branch → main → / (root).

Вхід на сайті: логін `admin` і ваш пароль.
