// Заставка WORKOUT: розпад зображення на частинки та розділ адмін-панелі «Анімація заставки».
(()=>{
const SB_URL='https://qcgpkmjzyurspnqvbbsp.supabase.co',SB_KEY='sb_publishable_EHeEa7K-LbqWFdntBEqqUA_WOYU0J1R'
// Ключ навмисно не починається з «w.», щоб не потрапляти в синхронізацію тренувань і не стиратися при виході.
const CACHE='splash.v1',SKIP='splash.skip',TABLE=SB_URL+'/rest/v1/splash_settings'
const DEF={enabled:false,duration:2000,return_after:30,sync:false,image:null,image_phone:null,video:null,video_phone:null,fit:'cover',fit_phone:'cover',updated_at:null}
// Як і фонове фото: телефон — екран до 767px, усе ширше — ПК.
const phoneQuery=matchMedia('(max-width: 767px)'),device=()=>phoneQuery.matches?'phone':'pc'
// Яку колонку брати для пристрою (якщо своєї картинки немає — береться інша).
const order=(row,dev)=>!row.sync&&dev==='phone'?['image_phone','image']:['image','image_phone']
const okImage=s=>typeof s==='string'&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s)
const okVideo=s=>typeof s==='string'&&/^(https:|blob:)/.test(s)
const videoKey=k=>k.replace('image','video'),fitKey=k=>k.replace('image','fit')
// Способи вписати картинку чи відео: значення → назва та відповідник CSS object-fit.
const FITS={cover:['Заповнити екран (без полів)','cover'],contain:['Вся картинка (з розмитими полями)','contain'],stretch:['Розтягнути (без полів і обрізання)','fill'],original:['Оригінальний розмір (без збільшення)','scale-down']}
const fitOf=v=>Object.hasOwn(FITS,v)?v:'cover'
// Що показувати на пристрої: перший заповнений слот — картинка або відео.
const pick=(row,dev)=>{for(const k of order(row,dev))if(row[k]||row[videoKey(k)])return{image:row[k]||null,video:row[videoKey(k)]||null,fit:fitOf(row[fitKey(k)])};return{image:null,video:null,fit:'cover'}}
// Відео зберігається на пристрої (Cache API), щоб стартувати без очікування мережі.
const MEDIA='splash-media',BUCKET='fitness-splash',PUBLIC=SB_URL+'/storage/v1/object/public/'+BUCKET+'/'
const cachedUrl=async url=>{const r=await(await caches.open(MEDIA)).match(url);return r?URL.createObjectURL(await r.blob()):null}
async function keep(url){
  if(!window.caches)return
  const c=await caches.open(MEDIA)
  for(const k of await c.keys())if(k.url!==url)await c.delete(k)
  if(url&&!await c.match(url)){const r=await fetch(url);if(r.ok)await c.put(url,r)}
}
const load=()=>{try{return{...DEF,...JSON.parse(localStorage.getItem(CACHE))}}catch{return{...DEF}}}
const store=c=>{try{localStorage.setItem(CACHE,JSON.stringify(c))}catch{}}
const active=c=>c.enabled&&(okImage(c.image)||okVideo(c.video))

const css=document.createElement('style')
css.textContent='#splash{position:fixed;inset:0;width:100%;height:100%;min-width:100vw;min-height:100vh;min-height:100dvh;max-width:none;max-height:none;box-sizing:border-box;margin:0;padding:0;border:0;background:transparent;overflow:hidden;z-index:2147483647;cursor:pointer;touch-action:none}#splash canvas,#splash video{display:block;position:absolute;inset:0;width:100%;height:100%;}'
document.head.append(css)

/* ---------- Анімація ---------- */
let current=null // {done: Promise, stop()}

// leave=false: заставка розсипається й відкриває сайт. leave=true: вона накриває сайт і розсипається в темряву.
function play(cfg,{leave=false,fadeIn=0,waitFor,frame:shape,direct=false}={}){
  current?.stop()
  let finish,raf=0,over=false,safety=0,blob=null
  const isVideo=okVideo(cfg.video),fit=fitOf(cfg.fit)
  const done=new Promise(r=>finish=r)
  const box=document.createElement('div');box.id='splash';box.setAttribute('aria-hidden','true')
  if(box.showPopover)box.popover='manual' // верхній шар: поверх вікна входу й адмін-панелі
  const cv=document.createElement('canvas');box.append(cv)
  // Демонстрація іншого пристрою: кадр його пропорцій по центру екрана.
  if(shape){const [a,b]=shape==='phone'?[9,16]:[16,9];box.style.cssText='margin:auto;min-width:0;min-height:0;width:min(100vw,calc(100vh * '+a+' / '+b+'));height:min(100vh,calc(100vw * '+b+' / '+a+'))'}
  const top=()=>{try{box.hidePopover();box.showPopover()}catch{}}
  const stop=()=>{if(over)return;over=true;cancelAnimationFrame(raf);clearTimeout(safety);box.remove();if(blob)URL.revokeObjectURL(blob);removeEventListener('keydown',stop);if(current?.stop===stop)current=null;finish()}
  current={done,stop}
  box.onclick=stop;addEventListener('keydown',stop) // дотик пропускає заставку
  if(fadeIn){box.style.opacity=0;if(isVideo)box.style.transition='opacity '+fadeIn+'ms'}
  else box.style.background=isVideo?'#0b0d0b':'#0b0d0b url("'+cfg.image+'") center/'+(fit==='cover'?'cover':fit==='stretch'?'100% 100%':'contain')+' no-repeat'
  if(fadeIn&&isVideo)box.style.background='#0b0d0b'
  document.body.append(box);top()
  safety=setTimeout(stop,isVideo?8000:cfg.duration+6000) // сайт ніколи не залишиться закритим

  // Розпад зображення або останнього кадру відео.
  const dissolve=(media,mw,mh,{blur,total,hold,fade,wait,started})=>{
    if(over)return
    try{
      const W=box.clientWidth||innerWidth,H=box.clientHeight||innerHeight,dpr=Math.min(devicePixelRatio||1,1.5)
      cv.width=W*dpr;cv.height=H*dpr
      const g=cv.getContext('2d')
      const src=document.createElement('canvas');src.width=cv.width;src.height=cv.height
      const s=src.getContext('2d')
      s.fillStyle='#0b0d0b';s.fillRect(0,0,src.width,src.height)
      // Картинка видна повністю; смуги, якщо пропорції екрана інші, заповнює її ж розмита копія.
      const draw=(ctx,w,h,fit)=>{const k=fit(w/mw,h/mh);ctx.drawImage(media,(w-mw*k)/2,(h-mh*k)/2,mw*k,mh*k)}
      if(blur&&(fit==='contain'||fit==='original')){
        const tiny=document.createElement('canvas');tiny.width=48;tiny.height=Math.max(1,Math.round(48*src.height/src.width))
        draw(tiny.getContext('2d'),tiny.width,tiny.height,Math.max) // зменшення й розтягування дає розмиття в усіх браузерах
        s.drawImage(tiny,0,0,src.width,src.height)
        s.fillStyle='rgba(11,13,11,.45)';s.fillRect(0,0,src.width,src.height)
      }
      if(fit==='stretch')s.drawImage(media,0,0,src.width,src.height)
      else draw(s,src.width,src.height,fit==='cover'?Math.max:fit==='original'?(a,b)=>Math.min(a,b,dpr/(devicePixelRatio||1)):Math.min) // original: піксель у піксель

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
      started?.()

      const run=total-hold
      let t0=0,next=0,first=0
      const frame=now=>{
        if(over)return
        t0||=now
        let t=now-t0
        if(fade){box.style.opacity=Math.min(1,t/fade);if(t<fade){raf=requestAnimationFrame(frame);return}t-=fade}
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
      wait?wait(go):go()
    }catch{stop()}
  }

  if(!isVideo){
    const img=new Image()
    img.onerror=stop
    img.onload=()=>dissolve(img,img.width,img.height,{blur:true,total:cfg.duration,hold:cfg.duration*.18,fade:fadeIn,wait:waitFor})
    img.src=cfg.image
    return done
  }

  // Відео: програється без звуку (інакше браузер не дозволить автозапуск), потім останній кадр розсипається.
  const v=document.createElement('video'),cap=leave?2:60
  v.muted=v.playsInline=true;v.style.objectFit=FITS[fit][1];v.setAttribute('playsinline','');v.preload='auto'
  box.prepend(v)
  let ended=false
  const end=()=>{
    if(over||ended)return
    ended=true;v.pause();box.style.transition=''
    if(!v.videoWidth)return stop()
    dissolve(v,v.videoWidth,v.videoHeight,{total:1500,hold:0,started:()=>v.remove()})
  }
  v.onended=end;v.onerror=stop
  v.ontimeupdate=()=>{if(v.currentTime>=cap)end()}
  v.onplaying=()=>{box.style.opacity=1}
  v.onloadedmetadata=()=>{clearTimeout(safety);safety=setTimeout(stop,(Math.min(v.duration||60,cap)+7.5)*1000)}
  ;(async()=>{
    let url=cfg.video
    if(!direct){url=blob=await cachedUrl(cfg.video);if(!url)return stop()} // ще не завантажене — одразу відкриваємо сайт
    if(over){if(blob)URL.revokeObjectURL(blob);return}
    if(url.startsWith('https:'))v.crossOrigin='anonymous'
    v.src=url;await v.play()
  })().catch(stop)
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
const get=async(cols,table=TABLE,sql='supabase/splash.sql')=>{
  const r=await fetch(table+'?id=eq.1&select='+cols,{cache:'no-store',headers:{apikey:SB_KEY}})
  if(!r.ok)throw Error('Код '+r.status+(r.status===404?'. Виконайте '+sql+' у Supabase.':''))
  return(await r.json())[0]
}
async function refresh(){
  const meta=await get('enabled,duration,return_after,sync,updated_at')
  if(!meta)return
  const old=load(),dev=device()
  let media={image:old.image??null,video:old.video??null,fit:fitOf(old.fit)}
  if(meta.updated_at!==old.updated_at||old.device!==dev){ // на пристрої зберігається лише його картинка чи відео
    const row={sync:meta.sync}
    for(const k of order(meta,dev)){Object.assign(row,await get(k+','+videoKey(k)+','+fitKey(k)));if(row[k]||row[videoKey(k)])break}
    media=pick(row,dev)
  }
  store({...meta,device:dev,...media})
  await keep(meta.enabled?media.video:null)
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
// Приводить будь-яку картинку до невеликого data URL (≤ ~600 КБ тексту).
async function shrink(file){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Підтримуються лише PNG, JPG або WEBP')
  if(file.size>15*1024*1024)throw Error('Файл завеликий (понад 15 МБ)')
  const url=URL.createObjectURL(file)
  try{
    const img=new Image();img.src=url;await img.decode().catch(()=>{throw Error('Не вдалося прочитати зображення')})
    for(let side=2560,q=.85;side>=500;side*=.82,q=Math.max(.6,q-.05)){
      const k=Math.min(1,side/Math.max(img.width,img.height)),c=document.createElement('canvas')
      c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k))
      const g=c.getContext('2d');g.fillStyle='#0b0d0b';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height)
      let data=c.toDataURL('image/webp',q)
      if(!data.startsWith('data:image/webp'))data=c.toDataURL('image/jpeg',q) // Safari не пише WEBP
      if(data.length<=600000)return data
    }
    throw Error('Не вдалося достатньо стиснути зображення')
  }finally{URL.revokeObjectURL(url)}
}

// Відео перевіряється в браузері ще до завантаження.
async function checkVideo(file){
  if(!/^video\/(mp4|webm)$/.test(file.type))throw Error('Підтримуються відео лише MP4 або WEBM')
  if(file.size>25*1024*1024)throw Error('Відео завелике (понад 25 МБ)')
  const url=URL.createObjectURL(file),v=document.createElement('video')
  const ok=await new Promise(r=>{v.onloadedmetadata=()=>r(v.videoWidth>0);v.onerror=()=>r(false);setTimeout(r,8000,false);v.preload='metadata';v.src=url})
  if(!ok){URL.revokeObjectURL(url);throw Error('Браузер не може відтворити це відео. Збережіть його як MP4 (H.264).')}
  return url
}

// panel — вікно адмін-панелі, getToken — свіжий токен, back — повернення до списку користувачів.
// Права перевіряє сама база (RLS): не-адмін не зможе нічого зберегти.
async function adminSection(panel,getToken,back,kind='splash'){
  // Той самий редактор для двох екранів: заставки та завершення тренування.
  const fin=kind==='finish',table=fin?SB_URL+'/rest/v1/finish_settings':TABLE,sql=fin?'supabase/finish.sql':'supabase/splash.sql'
  const cols='enabled,duration,'+(fin?'':'return_after,')+'sync,image,image_phone,video,video_phone,fit,fit_phone,updated_at'
  const el=(tag,props={},kids=[])=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n}
  const css='padding:8px 12px;margin:3px 3px 3px 0;max-width:100%'
  const msg=el('p',{role:'status',style:'font-weight:600;white-space:pre-wrap'})
  const say=(t,bad)=>{msg.style.color=bad?'#b3261e':'#2e7d32';msg.textContent=t}
  const tab=(name,key)=>el('button',{textContent:name,type:'button',disabled:key===kind,style:css+(key===kind?';font-weight:700':''),onclick:()=>adminSection(panel,getToken,back,key)})
  const head=[el('b',{textContent:fin?'Завершення тренування':'Анімація заставки'}),el('button',{textContent:'Закрити',style:'float:right',onclick:()=>panel.close()}),el('br'),el('button',{textContent:'← Користувачі',style:css,onclick:back}),el('div',{},[tab('Заставка','splash'),tab('Завершення тренування','finish')])]
  panel.replaceChildren(...head,msg);say('Завантаження…')
  let draft
  try{draft={...DEF,...(fin?{duration:6000}:{}),...await get(cols,table,sql)}}
  catch(e){return say(e.message,true)}

  const on=el('input',{type:'checkbox',checked:draft.enabled})
  const dur=el('input',{type:'number',min:1,max:60,step:'any',inputMode:'decimal',value:draft.duration/1000,style:css+';width:90px'})
  // Секунди з поля → мілісекунди в межах 1–60 с (порожнє поле — 2 с).
  const ms=()=>Math.round(Math.min(60,Math.max(1,parseFloat(dur.value)||2))*1000)
  dur.onchange=()=>dur.value=ms()/1000
  const ret=el('select',{style:css},[[0,'ніколи'],[5,'5 секунд'],[30,'30 секунд'],[300,'5 хвилин'],[1800,'30 хвилин']].map(([v,t])=>el('option',{value:v,textContent:t})))
  ret.value=draft.return_after
  let busy=0
  const pending={} // вибрані, але ще не завантажені відеофайли
  let stored=[draft.video,draft.video_phone].filter(Boolean)
  const sync=el('input',{type:'checkbox',checked:draft.sync})
  // Одна картка — один слот: картинка (key) або відео (vkey).
  const card=(key,title,hint,shape)=>{
    const vkey=videoKey(key),fkey=fitKey(key)
    // Рамка перегляду має пропорції екрана, щоб було видно поля та обрізання.
    const ratio=shape===device()?innerWidth+'/'+innerHeight:shape==='phone'?'9/19.5':'16/9'
    const look='display:block;width:'+(shape==='phone'?'150px':'100%')+';height:auto;aspect-ratio:'+ratio+';background:#0b0d0b;margin:8px auto;border-radius:12px'
    const preview=el('img',{alt:'Попередній перегляд: '+title,style:look})
    const movie=el('video',{muted:true,controls:true,playsInline:true,preload:'metadata',style:look})
    const empty=el('p',{textContent:'Картинку чи відео ще не завантажено.',style:'color:#666'})
    const file=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp,video/mp4,video/webm',style:css})
    const del=el('button',{textContent:'Видалити',style:css,onclick:()=>{draft[key]=draft[vkey]=null;delete pending[vkey];file.value='';show();say('Прибрано. Натисніть «Зберегти».')}})
    const test=el('button',{textContent:'▶ Тестова демонстрація',style:css,onclick:()=>{panel.close();const cfg={...draft,image:draft[key],video:draft[vkey],fit:draft[fkey],duration:ms()};(fin?window.finishMedia.preview(cfg):play(cfg,{direct:true,fadeIn:200,frame:!sync.checked&&shape!==device()?shape:undefined})).then(()=>{if(!panel.open)panel.showModal()})}})
    const mode=el('select',{style:css},Object.entries(FITS).map(([v,[t]])=>el('option',{value:v,textContent:t})))
    mode.onchange=()=>{draft[fkey]=mode.value;show()}
    const name=el('b',{textContent:title}),size=el('small',{textContent:' '+hint,style:'color:#666'})
    const show=()=>{
      const video=okVideo(draft[vkey]),image=!video&&okImage(draft[key])
      preview.hidden=!image;movie.hidden=!video;del.hidden=!image&&!video;empty.hidden=image||video;test.disabled=!image&&!video
      preview.style.display=image?'block':'none';movie.style.display=video?'block':'none'
      mode.value=fitOf(draft[fkey]);preview.style.objectFit=movie.style.objectFit=FITS[mode.value][1]
      if(image)preview.src=draft[key];else preview.removeAttribute('src')
      if(video){if(movie.getAttribute('src')!==draft[vkey])movie.src=draft[vkey]}else movie.removeAttribute('src')
    }
    file.onchange=async()=>{const f=file.files[0];if(!f)return;say('Обробка…');save.disabled=++busy>0
      try{
        if(f.type.startsWith('video/')){draft[vkey]=await checkVideo(f);draft[key]=null;pending[vkey]=f}
        else{draft[key]=await shrink(f);draft[vkey]=null;delete pending[vkey]}
        show();say('Готово. Перевірте демонстрацію та натисніть «Зберегти».')
      }catch(e){file.value='';say(e.message,true)}
      save.disabled=--busy>0}
    show()
    return{show,name,size,node:el('div',{style:'border:1px solid #ddd;border-radius:14px;padding:10px;margin:8px 0'},[name,size,preview,movie,empty,file,el('label',{style:'display:block'},['Як показувати: ',mode]),el('div',{},[del,test])])}
  }
  const pc=card('image','ПК / Комп’ютер','16:9, 21:9 або інша горизонтальна','pc'),phone=card('image_phone','Телефон','9:16, вертикальне фото або відео','phone')
  const layout=()=>{const one=sync.checked
    phone.node.hidden=one;pc.name.textContent=one?'Усі пристрої':'ПК / Комп’ютер';pc.size.hidden=one}
  sync.onchange=()=>{if(sync.checked&&!draft.image&&!draft.video){draft.image=draft.image_phone;draft.video=draft.video_phone;draft.fit=draft.fit_phone;if(pending.video_phone)pending.video=pending.video_phone;pc.show()}layout()}
  layout()
  const save=el('button',{textContent:'Зберегти',style:css+';font-weight:700',onclick:async()=>{
    save.disabled=true;say('Збереження…')
    try{
      const auth=async()=>({apikey:SB_KEY,Authorization:'Bearer '+await getToken()})
      for(const[vkey,f]of Object.entries(pending)){
        say('Завантаження відео…')
        const name=Date.now()+'-'+vkey+(f.type==='video/webm'?'.webm':'.mp4')
        const up=await fetch(SB_URL+'/storage/v1/object/'+BUCKET+'/'+name,{method:'POST',headers:{...await auth(),'Content-Type':f.type,'cache-control':'max-age=31536000'},body:f})
        if(!up.ok)throw Error('Не вдалося завантажити відео (код '+up.status+'). Перевірте, що виконано '+sql+'.')
        URL.revokeObjectURL(draft[vkey]);draft[vkey]=PUBLIC+name;delete pending[vkey];pc.show();phone.show()
      }
      const row={id:1,enabled:on.checked,duration:ms(),...(fin?{}:{return_after:+ret.value}),sync:sync.checked,image:draft.image,image_phone:draft.image_phone,video:draft.video,video_phone:draft.video_phone,fit:fitOf(draft.fit),fit_phone:fitOf(draft.fit_phone),updated_at:new Date().toISOString()}
      const r=await fetch(table+'?on_conflict=id',{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+await getToken(),'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(row)})
      if(!r.ok)throw Error(r.status===400||r.status===404?'База відхилила значення. Виконайте '+sql+' у Supabase.':r.status===401||r.status===403?'Немає прав: налаштування може змінювати лише адміністратор.':'Помилка збереження (код '+r.status+')')
      const saved=(await r.json())[0]
      if(!saved)throw Error('База не підтвердила збереження')
      const{id,...row2}=saved;draft={...DEF,...row2}
      if(fin)window.finishMedia?.refresh().catch(()=>{})
      else{const dev=device(),media=pick(row2,dev);store({...row2,image_phone:undefined,video_phone:undefined,device:dev,...media})
        keep(row2.enabled?media.video:null).catch(()=>{})}
      // Старі відеофайли, які більше не використовуються, видаляються зі сховища.
      const now=[row2.video,row2.video_phone]
      for(const url of stored)if(!now.includes(url)&&url.startsWith(PUBLIC))fetch(SB_URL+'/storage/v1/object/'+BUCKET+'/'+url.slice(PUBLIC.length),{method:'DELETE',headers:await auth()}).catch(()=>{})
      stored=now.filter(Boolean)
      say('Збережено ✓'+(row.enabled&&![row.image,row.image_phone,row.video,row.video_phone].some(Boolean)?' Без картинки чи відео екран не показується.':''))
    }catch(e){say(e.message,true)}
    save.disabled=false
  }})
  panel.replaceChildren(...head,
    el('label',{style:'display:block;padding:8px 0'},[on,fin?' Показувати всім після тренування':' Увімкнути анімацію']),
    el('label',{style:'display:block'},['Тривалість для картинки, секунд (1–60): ',dur]),
    ...(fin?[]:[el('label',{style:'display:block;padding:6px 0'},['Показувати при поверненні на вкладку, якщо вас не було ',ret])]),
    el('label',{style:'display:block;padding:6px 0'},[sync,fin?' Однаковий файл на всіх пристроях':' Однакова заставка на всіх пристроях']),
    pc.node,phone.node,save,msg)
  say('')
}

window.WorkoutSplash={
  adminSection,leave,
  // Службове перезавантаження (вхід, синхронізація) не повинно повторювати заставку.
  async reload(){await current?.done;try{sessionStorage.setItem(SKIP,'1')}catch{}location.reload()}
}
})()
