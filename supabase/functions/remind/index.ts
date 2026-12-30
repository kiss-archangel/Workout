// Edge Function «remind». Під час створення вимкніть «Verify JWT».
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import webpush from 'npm:web-push@3.6.7'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function keys() {
  const read = () => db.from('push_keys').select('public_key,private_key').eq('id', 1).maybeSingle()
  let { data, error } = await read()
  if (error) throw new Error('Виконайте supabase/reminders.sql')
  if (!data) {
    const k = webpush.generateVAPIDKeys()
    await db.from('push_keys').insert({ id: 1, public_key: k.publicKey, private_key: k.privateKey })
    data = (await read()).data
  }
  webpush.setVapidDetails('https://kiss-archangel.github.io', data!.public_key, data!.private_key)
  return data!
}

async function send(row: any, title: string, body: string, tag?: string) {
  try {
    await webpush.sendNotification(
      { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
      JSON.stringify({ title, body, tag }), { TTL: 3600, urgency: 'high' })
    return true
  } catch (e: any) {
    // підписки вже не існує
    if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_reminders').delete().eq('endpoint', row.endpoint)
    console.error('push', e.statusCode, e.body ?? e.message)
    return false
  }
}

// дата, день тижня (1–7) і хвилини від півночі у часовому поясі користувача
function local(tz: string, now = new Date()) {
  let parts: Intl.DateTimeFormatPart[]
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
  try { parts = new Intl.DateTimeFormat('en-US', { ...options, timeZone: tz }).formatToParts(now) }
  catch { parts = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'Europe/Kyiv' }).formatToParts(now) }
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]))
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  }
}

async function due() {
  const { data, error } = await db.from('push_reminders').select('*')
  if (error) throw error
  let sent = 0
  for (const row of data ?? []) {
    const now = local(row.tz), [h, m] = row.time.split(':').map(Number), late = now.minutes - (h * 60 + m)
    if (row.remind === false || !row.days.includes(now.day) || late < 0 || late >= 60 || row.last_sent === now.date) continue
    // спершу «займаємо» сьогоднішнє нагадування, щоб два запуски не надіслали двічі
    const claim = await db.from('push_reminders').update({ last_sent: now.date }).eq('endpoint', row.endpoint)
      .or(`last_sent.is.null,last_sent.neq.${now.date}`).select('endpoint')
    if (claim.data?.length && await send(row, 'Час тренуватися 💪', 'Сьогодні день тренування за твоїм розкладом.', 'workout-reminder')) sent++
  }
  return sent
}

// повідомлення, досягнення, рекорд: викликає тригер бази одразу після появи сповіщення
async function notify(id: string) {
  // кожне сповіщення надсилається лише раз і лише свіже
  const { data: claimed } = await db.from('notifications').update({ pushed_at: new Date().toISOString() })
    .eq('id', id).is('pushed_at', null).gt('created_at', new Date(Date.now() - 600000).toISOString())
    .select('user_id,actor_id,kind,entity_id,body')
  const n = claimed?.[0]
  if (!n) return 0
  const chat = n.kind === 'message'
  const { data: all } = await db.from('push_reminders').select('*').eq('user_id', n.user_id)
  const rows = (all ?? []).filter((r: any) => chat ? r.chat && !r.muted.includes(n.actor_id) : r.ach)
  if (!rows.length) return 0
  let title = n.kind === 'personal_record' ? 'Новий рекорд 🏆' : 'Нове досягнення 🏆', body = n.body
  if (chat) {
    const [{ data: from }, { data: last }] = await Promise.all([
      db.from('profiles').select('login,display_name').eq('id', n.actor_id).maybeSingle(),
      db.from('messages').select('body').eq('conversation_id', n.entity_id).eq('sender_id', n.actor_id).order('created_at', { ascending: false }).limit(1),
    ])
    title = from?.display_name || from?.login || 'Нове повідомлення'
    body = (last?.[0]?.body ?? 'Нове особисте повідомлення').slice(0, 140)
  }
  let sent = 0
  for (const row of rows) if (await send(row, title, body)) sent++
  return sent
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const k = await keys()
    if (req.method === 'GET') return reply({ key: k.public_key })
    const body = await req.json().catch(() => ({}))
    if (body.test) {
      const token = req.headers.get('authorization')?.replace('Bearer ', '') ?? ''
      const { data: auth } = await db.auth.getUser(token)
      if (!auth.user) return reply({ error: 'Увійдіть в акаунт' }, 401)
      const { data: row } = await db.from('push_reminders').select('*').eq('endpoint', body.endpoint).eq('user_id', auth.user.id).maybeSingle()
      if (!row) return reply({ error: 'Нагадування не ввімкнене' }, 404)
      return await send(row, 'Workout', 'Пробне нагадування працює.') ? reply({ ok: true }) : reply({ error: 'Не вдалося надіслати' }, 502)
    }
    if (typeof body.notify === 'string') return reply({ sent: await notify(body.notify) })
    return reply({ sent: await due() })
  } catch (e: any) {
    console.error(e)
    return reply({ error: e.message }, 500)
  }
})
