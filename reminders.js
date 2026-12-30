// Нагадування в обрані дні: push-сповіщення через Supabase (див. supabase/reminders.sql).
(()=>{
'use strict'
const SB='https://qcgpkmjzyurspnqvbbsp.supabase.co',KEY='sb_publishable_EHeEa7K-LbqWFdntBEqqUA_WOYU0J1R'
const DAYS=['Пн','Вт','Ср','Чт','Пт','Сб','Нд']
let panel=null
const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
const EMPTY={on:false,chat:false,ach:false,muted:[],days:[1,3,5],time:'18:00'}
const read=()=>{try{return{...EMPTY,...JSON.parse(localStorage.getItem('rm.cfg'))}}catch{return{...EMPTY}}}
const active=c=>c.on||c.chat||c.ach
const me=()=>{try{return JSON.parse(localStorage.getItem('gh.cfg')).id}catch{return''}}
const write=c=>localStorage.setItem('rm.cfg',JSON.stringify(c))
const token=()=>{try{return JSON.parse(localStorage.getItem('gh.cfg')).token}catch{return''}}
const headers=extra=>({apikey:KEY,Authorization:'Bearer '+token(),'Content-Type':'application/json',...extra})
const rest=(query,opt)=>fetch(SB+'/rest/v1/push_reminders'+query,{...opt,headers:headers(opt.headers)})
const current=async()=>(await navigator.serviceWorker.ready).pushManager.getSubscription()
const say=text=>{const n=panel?.querySelector('[data-note]');if(n)n.textContent=text}

async function subscribe(){
  const reg=await navigator.serviceWorker.ready
  const r=await fetch(SB+'/functions/v1/remind',{headers:{apikey:KEY}}).catch(()=>null)
  if(!r?.ok)throw Error('Серверна функція «remind» ще не налаштована або немає інтернету.')
  const bytes=Uint8Array.from(atob((await r.json()).key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
  return await reg.pushManager.getSubscription()||reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes})
}
async function save(sub,cfg,reschedule){
  const k=sub.toJSON().keys
  const r=await rest('?on_conflict=endpoint',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},
    body:JSON.stringify({endpoint:sub.endpoint,p256dh:k.p256dh,auth:k.auth,days:cfg.days,time:cfg.time,tz:Intl.DateTimeFormat().resolvedOptions().timeZone,
      remind:cfg.on,chat:cfg.chat,ach:cfg.ach,muted:cfg.muted,...(reschedule?{last_sent:null}:{})})})
  if(!r.ok)throw Error(r.status===404?'Виконайте supabase/reminders.sql у Supabase.':r.status===400?'Виконайте supabase/push-events.sql у Supabase.':'Не вдалося зберегти (помилка '+r.status+').')
}
async function disable(){
  const sub=await current();if(!sub)return
  await rest('?endpoint=eq.'+encodeURIComponent(sub.endpoint),{method:'DELETE'}).catch(()=>{})
  await sub.unsubscribe()
}
// увімкнути чи вимкнути один із видів сповіщень: on (розклад), chat, ach
async function toggle(key,value){
  // дозвіл треба просити прямо з дотику, до будь-якого очікування
  if(value&&await Notification.requestPermission()!=='granted')throw Error('Сповіщення заборонені. Дозвольте їх у налаштуваннях телефона.')
  say(value?'Вмикаю…':'Вимикаю…')
  const cfg={...read(),[key]:value}
  if(!active(cfg))await disable()
  else{const sub=value?await subscribe():await current();if(!sub)throw Error('Увімкніть сповіщення ще раз.');await save(sub,cfg,key==='on')}
  write(cfg);say(value?'Увімкнено на цьому пристрої.':'Вимкнено.')
}
async function change(patch,reschedule){
  const cfg={...read(),...patch};write(cfg);draw()
  if(!active(cfg))return
  try{const sub=await current();if(!sub)throw Error('Увімкніть сповіщення ще раз.');await save(sub,cfg,reschedule);say('Збережено.')}
  catch(e){say(e.name==='TypeError'?'Немає інтернету: зміни не збережені на сервері.':e.message)}
}
// вимкнені друзі спільні для всіх пристроїв
async function mute(id,off){
  const muted=read().muted.filter(x=>x!==id);if(off)muted.push(id)
  write({...read(),muted})
  try{const r=await rest('?user_id=eq.'+me(),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({muted})});if(!r.ok)throw Error();say('Збережено.')}
  catch{say('Не вдалося зберегти. Перевірте інтернет.')}
}
async function friends(){
  const box=panel?.querySelector('.rm-friends');if(!box)return
  box.hidden=!read().chat
  if(box.hidden||box.dataset.loaded)return
  box.dataset.loaded='1';box.textContent='Завантажую друзів…'
  try{
    const get=async path=>{const r=await fetch(SB+'/rest/v1/'+path,{headers:headers()});if(!r.ok)throw Error();return r.json()},my=me()
    const links=await get('friend_requests?select=sender_id,receiver_id&status=eq.accepted&or=(sender_id.eq.'+my+',receiver_id.eq.'+my+')')
    const ids=links.map(x=>x.sender_id===my?x.receiver_id:x.sender_id)
    const people=ids.length?await get('profiles?select=id,login,display_name&id=in.('+ids.join(',')+')'):[]
    const mine=await get('push_reminders?select=muted&user_id=eq.'+my+'&limit=1').catch(()=>[])
    if(mine[0]?.muted)write({...read(),muted:mine[0].muted})
    box.textContent=people.length?'':'Друзів поки немає.'
    for(const p of people){
      const row=document.createElement('label'),name=document.createElement('span'),input=document.createElement('input')
      row.className='ts-bg';name.className='flex-1';name.textContent=p.display_name||p.login
      input.type='checkbox';input.checked=!read().muted.includes(p.id);input.setAttribute('aria-label','Сповіщення від '+name.textContent)
      input.onchange=()=>mute(p.id,!input.checked)
      row.append(name,input);box.append(row)
    }
  }catch{box.textContent='Не вдалося завантажити друзів.';delete box.dataset.loaded}
}
async function test(){
  say('Надсилаю…')
  try{
    const sub=await current();if(!sub)throw Error('Спершу увімкніть сповіщення.')
    const r=await fetch(SB+'/functions/v1/remind',{method:'POST',headers:headers(),body:JSON.stringify({test:true,endpoint:sub.endpoint})})
    say(r.ok?'Надіслано. Сповіщення має прийти за кілька секунд.':(await r.json().catch(()=>({}))).error||'Помилка '+r.status)
  }catch(e){say(e.message)}
}
function draw(){
  if(!panel)return
  const cfg=read()
  for(const input of panel.querySelectorAll('input[data-key]'))input.checked=cfg[input.dataset.key]
  panel.querySelector('[type=time]').value=cfg.time
  for(const b of panel.querySelectorAll('.rm-day'))b.setAttribute('aria-pressed',cfg.days.includes(+b.dataset.day))
  panel.querySelector('[data-test]').disabled=!active(cfg)
  friends()
}
const option=(key,title,text)=>`<label class="ts-bg"><span class="flex-1"><b class="block">${title}</b><span class="text-sm mute">${text}</span></span><input type="checkbox" data-key="${key}" aria-label="${title}"></label>`
function mount(el){
  if(!el||el===panel&&el.firstChild)return
  panel=el
  el.innerHTML=option('on','Нагадування про тренування','Сповіщення в обрані дні, навіть коли застосунок закритий.')
    +'<div class="rm-days">'+DAYS.map((d,i)=>`<button type="button" class="rm-day" data-day="${i+1}">${d}</button>`).join('')+'</div>'
    +'<label class="rm-time">Час <input type="time" class="field" step="300"></label>'
    +option('chat','Повідомлення від друзів','Сповіщення про нові повідомлення в чаті.')
    +'<div class="rm-friends" hidden></div>'
    +option('ach','Досягнення та рекорди','Сповіщення про нові трофеї й особисті рекорди.')
    +'<button type="button" class="btn" data-test>Пробне сповіщення</button><span class="text-sm mute" data-note aria-live="polite" style="width:100%"></span>'
  for(const input of el.querySelectorAll('input[data-key]')){
    if(!supported)input.disabled=true
    input.onchange=async()=>{try{await toggle(input.dataset.key,input.checked)}catch(e){say(e.message)}draw()}
  }
  if(!supported)say('На iPhone: додайте сайт на головний екран (iOS 16.4 або новіша) і відкрийте його звідти.')
  for(const b of el.querySelectorAll('.rm-day'))b.onclick=()=>{const d=+b.dataset.day,days=read().days;change({days:days.includes(d)?days.filter(x=>x!==d):[...days,d].sort()},true)}
  el.querySelector('[type=time]').onchange=e=>e.target.value&&change({time:e.target.value},true)
  el.querySelector('[data-test]').onclick=test
  draw()
}
// під час виходу з акаунта нагадування на цьому пристрої вимикаються
window.reminders={mount,leave:async()=>{if(!supported||!active(read()))return;await Promise.race([disable().catch(()=>{}),new Promise(r=>setTimeout(r,4000))])}}
})()
