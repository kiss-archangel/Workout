// Нагадування в обрані дні: push-сповіщення через Supabase (див. supabase/reminders.sql).
(()=>{
'use strict'
const SB='https://qcgpkmjzyurspnqvbbsp.supabase.co',KEY='sb_publishable_EHeEa7K-LbqWFdntBEqqUA_WOYU0J1R'
const DAYS=['Пн','Вт','Ср','Чт','Пт','Сб','Нд']
let panel=null
const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
const read=()=>{try{return{on:false,days:[1,3,5],time:'18:00',...JSON.parse(localStorage.getItem('rm.cfg'))}}catch{return{on:false,days:[1,3,5],time:'18:00'}}}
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
async function save(sub,cfg){
  const k=sub.toJSON().keys
  const r=await rest('?on_conflict=endpoint',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},
    body:JSON.stringify({endpoint:sub.endpoint,p256dh:k.p256dh,auth:k.auth,days:cfg.days,time:cfg.time,tz:Intl.DateTimeFormat().resolvedOptions().timeZone,last_sent:null})})
  if(!r.ok)throw Error(r.status===404?'Виконайте supabase/reminders.sql у Supabase.':'Не вдалося зберегти (помилка '+r.status+').')
}
async function enable(){
  // дозвіл треба просити прямо з дотику, до будь-якого очікування
  if(await Notification.requestPermission()!=='granted')throw Error('Сповіщення заборонені. Дозвольте їх у налаштуваннях телефона.')
  say('Вмикаю…')
  await save(await subscribe(),read());write({...read(),on:true});say('Увімкнено на цьому пристрої.')
}
async function disable(){
  write({...read(),on:false})
  const sub=await current();if(!sub)return
  await rest('?endpoint=eq.'+encodeURIComponent(sub.endpoint),{method:'DELETE'}).catch(()=>{})
  await sub.unsubscribe()
}
async function change(patch){
  const cfg={...read(),...patch};write(cfg);draw()
  if(!cfg.on)return
  try{const sub=await current();if(!sub)throw Error('Увімкніть нагадування ще раз.');await save(sub,cfg);say('Збережено.')}
  catch(e){say(e.message==='Failed to fetch'||e.name==='TypeError'?'Немає інтернету: зміни не збережені на сервері.':e.message)}
}
async function test(){
  say('Надсилаю…')
  try{
    const sub=await current();if(!sub)throw Error('Спершу увімкніть нагадування.')
    const r=await fetch(SB+'/functions/v1/remind',{method:'POST',headers:headers(),body:JSON.stringify({test:true,endpoint:sub.endpoint})})
    say(r.ok?'Надіслано. Сповіщення має прийти за кілька секунд.':(await r.json().catch(()=>({}))).error||'Помилка '+r.status)
  }catch(e){say(e.message)}
}
function draw(){
  if(!panel)return
  const cfg=read()
  panel.querySelector('.ts-bg input').checked=cfg.on
  panel.querySelector('[type=time]').value=cfg.time
  for(const b of panel.querySelectorAll('.rm-day'))b.setAttribute('aria-pressed',cfg.days.includes(+b.dataset.day))
  panel.querySelector('[data-test]').disabled=!cfg.on
}
function mount(el){
  if(!el||el===panel&&el.firstChild)return
  panel=el
  el.innerHTML='<label class="ts-bg"><span class="flex-1"><b class="block">Нагадування про тренування</b><span class="text-sm mute">Сповіщення в обрані дні, навіть коли застосунок закритий.</span></span><input type="checkbox" aria-label="Нагадування про тренування"></label>'
    +'<div class="rm-days">'+DAYS.map((d,i)=>`<button type="button" class="rm-day" data-day="${i+1}">${d}</button>`).join('')+'</div>'
    +'<label class="rm-time">Час <input type="time" class="field" step="300"></label><button type="button" class="btn" data-test>Пробне сповіщення</button>'
    +'<span class="text-sm mute" data-note aria-live="polite" style="width:100%"></span>'
  const on=el.querySelector('.ts-bg input')
  if(!supported){on.disabled=true;say('На iPhone: додайте сайт на головний екран (iOS 16.4 або новіша) і відкрийте його звідти.')}
  on.onchange=async()=>{
    try{await(on.checked?enable():disable());if(!read().on)say('Вимкнено.')}
    catch(e){write({...read(),on:false});say(e.message)}
    draw()
  }
  for(const b of el.querySelectorAll('.rm-day'))b.onclick=()=>{const d=+b.dataset.day,days=read().days;change({days:days.includes(d)?days.filter(x=>x!==d):[...days,d].sort()})}
  el.querySelector('[type=time]').onchange=e=>e.target.value&&change({time:e.target.value})
  el.querySelector('[data-test]').onclick=test
  draw()
}
// під час виходу з акаунта нагадування на цьому пристрої вимикаються
window.reminders={mount,leave:async()=>{if(!supported||!read().on)return;await Promise.race([disable().catch(()=>{}),new Promise(r=>setTimeout(r,4000))])}}
})()
