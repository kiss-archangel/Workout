// Заставка WORKOUT: розпад зображення на частинки та розділ адмін-панелі «Анімація заставки».
(()=>{
const SB_URL='https://qcgpkmjzyurspnqvbbsp.supabase.co',SB_KEY='sb_publishable_EHeEa7K-LbqWFdntBEqqUA_WOYU0J1R'
// Ключ навмисно не починається з «w.», щоб не потрапляти в синхронізацію тренувань і не стиратися при виході.
const CACHE='splash.v1',SKIP='splash.skip',TABLE=SB_URL+'/rest/v1/splash_settings'
const DEF={enabled:false,duration:2000,return_after:30,sync:false,image:null,image_phone:null,updated_at:null}
// Як і фонове фото: телефон — екран до 767px, усе ширше — ПК.
const phoneQuery=matchMedia('(max-width: 767px)'),device=()=>phoneQuery.matches?'phone':'pc'
// Яку колонку брати для пристрою (якщо своєї картинки немає — береться інша).
const order=(row,dev)=>!row.sync&&dev==='phone'?['image_phone','image']:['image','image_phone']
const okImage=s=>typeof s==='string'&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s)
const load=()=>{try{return{...DEF,...JSON.parse(localStorage.getItem(CACHE))}}catch{return{...DEF}}}
const store=c=>{try{localStorage.setItem(CACHE,JSON.stringify(c))}catch{}}
const active=c=>c.enabled&&okImage(c.image)

const css=document.createElement('style')
css.textContent='#splash{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;overflow:hidden;z-index:2147483647;cursor:pointer;touch-action:none}#splash canvas{display:block;width:100%;height:100%}'
document.head.append(css)

/* ---------- Анімація ---------- */
let current=null // {done: Promise, stop()}

// leave=false: заставка розсипається й відкриває сайт. leave=true: вона накриває сайт і розсипається в темряву.
function play(cfg,{leave=false,fadeIn=0,waitFor,frame:shape}={}){
  current?.stop()
  let finish,raf=0,over=false,safety=0
  const done=new Promise(r=>finish=r)
  const box=document.createElement('div');box.id='splash';box.setAttribute('aria-hidden','true')
  if(box.showPopover)box.popover='manual' // верхній шар: поверх вікна входу й адмін-панелі
  const cv=document.createElement('canvas');box.append(cv)
  // Демонстрація іншого пристрою: кадр його пропорцій по центру екрана.
  if(shape){const [a,b]=shape==='phone'?[9,16]:[16,9];box.style.cssText='margin:auto;width:min(100vw,calc(100vh * '+a+' / '+b+'));height:min(100vh,calc(100vw * '+b+' / '+a+'))'}
  const top=()=>{try{box.hidePopover();box.showPopover()}catch{}}
  const stop=()=>{if(over)return;over=true;cancelAnimationFrame(raf);clearTimeout(safety);box.remove();removeEventListener('keydown',stop);if(current?.stop===stop)current=null;finish()}
  current={done,stop}
  box.onclick=stop;addEventListener('keydown',stop) // дотик пропускає заставку
  if(!fadeIn)box.style.background='#0b0d0b url("'+cfg.image+'") center/cover'
  else box.style.opacity=0
  document.body.append(box);top()
  safety=setTimeout(stop,cfg.duration+6000) // сайт ніколи не залишиться закритим

  const img=new Image()
  img.onerror=stop
  img.onload=()=>{
    if(over)return
    try{
      const W=box.clientWidth||innerWidth,H=box.clientHeight||innerHeight,dpr=Math.min(devicePixelRatio||1,1.5)
      cv.width=W*dpr;cv.height=H*dpr
      const g=cv.getContext('2d')
      const src=document.createElement('canvas');src.width=cv.width;src.height=cv.height
      const s=src.getContext('2d')
      s.fillStyle='#0b0d0b';s.fillRect(0,0,src.width,src.height)
      const k=Math.max(src.width/img.width,src.height/img.height)
      s.drawImage(img,(src.width-img.width*k)/2,(src.height-img.height*k)/2,img.width*k,img.height*k)

      // Частинки: близько 7000, щоб було плавно й на телефоні.
      const cell=Math.max(5,Math.ceil(Math.sqrt(cv.width*cv.height/7000)))
      const list=[]
      for(let y=0;y<cv.height;y+=cell)for(let x=0;x<cv.width;x+=cell){
        const rnd=Math.random()
        // хвиля розпаду йде зліва направо з нерівним краєм
        const wave=x/cv.width*.8+(1-y/cv.height)*.2
        const ragged=.06*Math.sin(y/cell*.23)+.04*Math.sin(x/cell*.31+y/cell*.11)
        list.push({x,y,at:Math.max(0,Math.min(.55,wave*.45+ragged+rnd*.1)),
          vx:(.08+Math.random()*.3)*cv.width,vy:(-.25+Math.random()*.3)*cv.height*.6,
          ph:Math.random()*6.28,size:.5+Math.random()*.7,ember:rnd>.93})
      }
      list.sort((a,b)=>a.at-b.at)

      // base — ще ціла частина зображення; з неї поступово вирізаються клітинки.
      const base=document.createElement('canvas');base.width=cv.width;base.height=cv.height
      const b=base.getContext('2d');b.drawImage(src,0,0)
      g.drawImage(base,0,0)
      box.style.background='transparent'

      const total=cfg.duration,hold=total*.18,run=total-hold
      let t0=0,next=0,first=0
      const frame=now=>{
        if(over)return
        t0||=now
        let t=now-t0
        if(fadeIn){box.style.opacity=Math.min(1,t/fadeIn);if(t<fadeIn){raf=requestAnimationFrame(frame);return}t-=fadeIn}
        if(leave)box.style.background='#0b0d0b'
        const p=Math.max(0,(t-hold)/run)
        g.clearRect(0,0,cv.width,cv.height)
        while(next<list.length&&list[next].at<=p){const q=list[next++];b.clearRect(q.x,q.y,cell,cell)}
        g.drawImage(base,0,0)
        for(let i=first;i<next;i++){
          const q=list[i],a=(p-q.at)/.45 // життя частинки; останні зникають рівно при p=1
          if(a>=1){if(i===first)first++;continue}
          const e=a*a,size=cell*(1-a*(1-q.size*.35))
          const x=q.x+q.vx*e+Math.sin(q.ph+a*7)*cell*2.5*a
          const y=q.y+q.vy*e+Math.cos(q.ph+a*5)*cell*2*a
          g.globalAlpha=1-e
          g.drawImage(src,q.x,q.y,cell,cell,x,y,size,size)
          if(q.ember&&a<.6){g.fillStyle='#ffb36b';g.globalAlpha=(.6-a);g.fillRect(x,y,size*.7,size*.7)}
        }
        g.globalAlpha=1
        if(p>=1)return stop()
        raf=requestAnimationFrame(frame)
      }
      const go=()=>{if(over)return;top();raf=requestAnimationFrame(frame)}
      waitFor?waitFor(go):go()
    }catch{stop()}
  }
  img.src=cfg.image
  return done
}

/* ---------- Відкриття сайту ---------- */
// Чекаємо, доки застосунок намалюється під заставкою (але не довше 1,5 с).
const siteReady=go=>{const start=performance.now();(function wait(){
  const root=document.getElementById('root')
  if((root?.firstChild&&document.readyState!=='loading')||performance.now()-start>1500)requestAnimationFrame(go)
  else requestAnimationFrame(wait)
})()}
let skip=false
try{skip=sessionStorage.getItem(SKIP)==='1';sessionStorage.removeItem(SKIP)}catch{}
const boot=load()
if(!skip&&active(boot)&&!document.hidden)play(boot,{waitFor:siteReady})

/* ---------- Оновлення налаштувань у фоні (застосуються з наступного відкриття) ---------- */
const get=async cols=>{
  const r=await fetch(TABLE+'?id=eq.1&select='+cols,{cache:'no-store',headers:{apikey:SB_KEY}})
  if(!r.ok)throw Error('Код '+r.status+(r.status===404?'. Виконайте supabase/splash.sql у Supabase.':''))
  return(await r.json())[0]
}
async function refresh(){
  const meta=await get('enabled,duration,return_after,sync,updated_at')
  if(!meta)return
  const old=load(),dev=device()
  let image=old.image
  if(meta.updated_at!==old.updated_at||old.device!==dev){ // на пристрої зберігається лише його картинка
    image=null
    for(const col of order(meta,dev))if(image=(await get(col))?.[col])break
  }
  store({...meta,device:dev,image})
}
phoneQuery.addEventListener?.('change',()=>refresh().catch(()=>{}))
addEventListener('load',()=>setTimeout(()=>refresh().catch(()=>{}),800))

/* ---------- Закриття / перехід / повернення ---------- */
let hiddenAt=0
addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  const c=load(),away=Date.now()-hiddenAt
  if(hiddenAt&&active(c)&&c.return_after>0&&away>=c.return_after*1000)play(c,{fadeIn:180})
  hiddenAt=0
  refresh().catch(()=>{})
})
const leave=()=>{const c=load();return active(c)?play(c,{leave:true,fadeIn:250}):Promise.resolve()}
addEventListener('pageshow',e=>{if(e.persisted)current?.stop()})
// Перехід за посиланням на інший сайт у цій самій вкладці.
addEventListener('click',e=>{
  const a=e.target.closest?.('a[href]')
  if(!a||e.defaultPrevented||e.button||e.ctrlKey||e.metaKey||e.shiftKey||a.target&&a.target!=='_self'||a.hasAttribute('download'))return
  if(!/^https?:$/.test(a.protocol)||a.origin===location.origin||!active(load()))return
  e.preventDefault();leave().then(()=>location.assign(a.href))
})

/* ---------- Розділ адмін-панелі ---------- */
// Приводить будь-яку картинку до невеликого data URL (≤ ~500 КБ тексту).
async function shrink(file){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Підтримуються лише PNG, JPG або WEBP')
  if(file.size>15*1024*1024)throw Error('Файл завеликий (понад 15 МБ)')
  const url=URL.createObjectURL(file)
  try{
    const img=new Image();img.src=url;await img.decode().catch(()=>{throw Error('Не вдалося прочитати зображення')})
    for(let side=1600,q=.85;side>=500;side*=.82,q=Math.max(.6,q-.05)){
      const k=Math.min(1,side/Math.max(img.width,img.height)),c=document.createElement('canvas')
      c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k))
      const g=c.getContext('2d');g.fillStyle='#0b0d0b';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height)
      let data=c.toDataURL('image/webp',q)
      if(!data.startsWith('data:image/webp'))data=c.toDataURL('image/jpeg',q) // Safari не пише WEBP
      if(data.length<=500000)return data
    }
    throw Error('Не вдалося достатньо стиснути зображення')
  }finally{URL.revokeObjectURL(url)}
}

// panel — вікно адмін-панелі, getToken — свіжий токен, back — повернення до списку користувачів.
// Права перевіряє сама база (RLS): не-адмін не зможе нічого зберегти.
async function adminSection(panel,getToken,back){
  const el=(tag,props={},kids=[])=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n}
  const css='padding:8px 12px;margin:3px 3px 3px 0;max-width:100%'
  const msg=el('p',{role:'status',style:'font-weight:600;white-space:pre-wrap'})
  const say=(t,bad)=>{msg.style.color=bad?'#b3261e':'#2e7d32';msg.textContent=t}
  const head=[el('b',{textContent:'Анімація заставки'}),el('button',{textContent:'Закрити',style:'float:right',onclick:()=>panel.close()}),el('br'),el('button',{textContent:'← Користувачі',style:css,onclick:back})]
  panel.replaceChildren(...head,msg);say('Завантаження…')
  let draft
  try{draft={...DEF,...await get('enabled,duration,return_after,sync,image,image_phone,updated_at')}}
  catch(e){return say(e.message,true)}

  const on=el('input',{type:'checkbox',checked:draft.enabled})
  const dur=el('input',{type:'range',min:1000,max:3000,step:100,value:draft.duration,style:'width:100%'})
  const durText=el('span'),showDur=()=>durText.textContent=(dur.value/1000).toFixed(1)+' с'
  dur.oninput=showDur;showDur()
  const ret=el('select',{style:css},[[0,'ніколи'],[5,'5 секунд'],[30,'30 секунд'],[300,'5 хвилин'],[1800,'30 хвилин']].map(([v,t])=>el('option',{value:v,textContent:t})))
  ret.value=draft.return_after
  let busy=0
  const sync=el('input',{type:'checkbox',checked:draft.sync})
  // Одна картка — одна картинка: key — колонка в базі.
  const card=(key,title,hint,shape)=>{
    const preview=el('img',{alt:'Попередній перегляд: '+title,style:'display:block;width:100%;aspect-ratio:'+(shape==='phone'?'9/16':'16/9')+';max-width:'+(shape==='phone'?'150px':'320px')+';object-fit:cover;margin:8px auto;border-radius:12px'})
    const empty=el('p',{textContent:'Зображення ще не завантажено.',style:'color:#666'})
    const file=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',style:css})
    const del=el('button',{textContent:'Видалити зображення',style:css,onclick:()=>{draft[key]=null;file.value='';show();say('Зображення прибрано. Натисніть «Зберегти».')}})
    const test=el('button',{textContent:'▶ Тестова демонстрація',style:css,onclick:()=>play({...draft,image:draft[key],duration:+dur.value},{fadeIn:200,frame:!sync.checked&&shape!==device()?shape:undefined})})
    const name=el('b',{textContent:title}),size=el('small',{textContent:' '+hint,style:'color:#666'})
    const show=()=>{const has=okImage(draft[key]);preview.hidden=del.hidden=!has;empty.hidden=has;test.disabled=!has;if(has)preview.src=draft[key];else preview.removeAttribute('src')}
    file.onchange=async()=>{if(!file.files[0])return;say('Обробка…');save.disabled=++busy>0
      try{draft[key]=await shrink(file.files[0]);show();say('Зображення готове. Перевірте демонстрацію та натисніть «Зберегти».')}
      catch(e){file.value='';say(e.message,true)}
      save.disabled=--busy>0}
    show()
    return{show,name,size,node:el('div',{style:'border:1px solid #ddd;border-radius:14px;padding:10px;margin:8px 0'},[name,size,preview,empty,file,el('div',{},[del,test])])}
  }
  const pc=card('image','ПК / Комп’ютер','16:9 або ширше','pc'),phone=card('image_phone','Телефон','9:16, вертикальне фото','phone')
  const layout=()=>{const one=sync.checked
    phone.node.hidden=one;pc.name.textContent=one?'Усі пристрої':'ПК / Комп’ютер';pc.size.hidden=one}
  sync.onchange=()=>{if(sync.checked&&!draft.image){draft.image=draft.image_phone;pc.show()}layout()}
  layout()
  const save=el('button',{textContent:'Зберегти',style:css+';font-weight:700',onclick:async()=>{
    save.disabled=true;say('Збереження…')
    try{
      const row={id:1,enabled:on.checked,duration:+dur.value,return_after:+ret.value,sync:sync.checked,image:draft.image,image_phone:draft.image_phone,updated_at:new Date().toISOString()}
      const r=await fetch(TABLE+'?on_conflict=id',{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+await getToken(),'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(row)})
      if(!r.ok)throw Error(r.status===401||r.status===403?'Немає прав: налаштування може змінювати лише адміністратор.':'Помилка збереження (код '+r.status+')')
      const saved=(await r.json())[0]
      if(!saved)throw Error('База не підтвердила збереження')
      const{id,...row2}=saved;draft={...DEF,...row2}
      const dev=device();store({...row2,image_phone:undefined,device:dev,image:order(row2,dev).map(k=>row2[k]).find(Boolean)||null})
      say('Збережено ✓'+(row.enabled&&!row.image&&!row.image_phone?' Без зображення заставка не показується.':''))
    }catch(e){say(e.message,true)}
    save.disabled=false
  }})
  panel.replaceChildren(...head,
    el('label',{style:'display:block;padding:8px 0'},[on,' Увімкнути анімацію']),
    el('label',{style:'display:block'},['Тривалість: ',durText,dur]),
    el('label',{style:'display:block;padding:6px 0'},['Показувати при поверненні на вкладку, якщо вас не було ',ret]),
    el('label',{style:'display:block;padding:6px 0'},[sync,' Однакова картинка на всіх пристроях']),
    pc.node,phone.node,save,msg)
  say('')
}

window.WorkoutSplash={
  adminSection,leave,
  // Службове перезавантаження (вхід, синхронізація) не повинно повторювати заставку.
  async reload(){await current?.done;try{sessionStorage.setItem(SKIP,'1')}catch{}location.reload()}
}
})()
