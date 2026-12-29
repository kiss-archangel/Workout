import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: { user } } = await db.auth.getUser((req.headers.get('Authorization') ?? '').replace('Bearer ', ''))
    if (!user) return reply({ error: 'Увійдіть знову' }, 401)
    const { data: me } = await db.from('profiles').select('role').eq('id', user.id).single()
    if (me?.role !== 'admin') return reply({ error: 'Лише для адміністратора' }, 403)
    const { action, id, login, password, role } = await req.json()
    if (action === 'list') {
      const { data, error } = await db.from('profiles').select('id,login,role').order('login')
      return error ? reply({ error: error.message }, 400) : reply(data)
    }
    if (action === 'delete') {
      if (id === user.id) return reply({ error: 'Не можна видалити себе' }, 400)
      const { error } = await db.auth.admin.deleteUser(id)
      return error ? reply({ error: error.message }, 400) : reply({})
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(login) || !['admin', 'user'].includes(role)) return reply({ error: 'Логін: 3–32 символи a-z, 0-9, . _ -' }, 400)
    if ((action === 'create' || password) && String(password ?? '').length < 8) return reply({ error: 'Пароль: щонайменше 8 символів' }, 400)
    const email = `${login}@workout.local`
    if (action === 'create') {
      const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
      if (error) return reply({ error: error.message }, 400)
      const res = await db.from('profiles').insert({ id: data.user.id, login, role })
      if (res.error) { await db.auth.admin.deleteUser(data.user.id); return reply({ error: res.error.message }, 400) }
      return reply({})
    }
    if (action === 'update') {
      if (id === user.id && role !== 'admin') return reply({ error: 'Не можна зняти свою роль' }, 400)
      const { error } = await db.auth.admin.updateUserById(id, { email, email_confirm: true, ...(password ? { password } : {}) })
      if (error) return reply({ error: error.message }, 400)
      const res = await db.from('profiles').update({ login, role }).eq('id', id)
      return res.error ? reply({ error: res.error.message }, 400) : reply({})
    }
    return reply({ error: 'Невідома дія' }, 400)
  } catch {
    return reply({ error: 'Помилка сервера' }, 500)
  }
})
