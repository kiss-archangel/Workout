// Картинка або відео на весь екран після «Завершити тренування».
// Налаштовує адміністратор (адмін-панель → заставка → «Завершення тренування»), бачать усі.
(()=>{
'use strict'
const SB_URL='https://qcgpkmjzyurspnqvbbsp.supabase.co',SB_KEY='sb_publishable_EHeEa7K-LbqWFdntBEqqUA_WOYU0J1R'
const CACHE='finish.v1',MEDIA='finish-media',VIDEO_CAP=30000
const FITS={cover:'cover',contain:'contain',stretch:'fill',original:'scale-down'}
const phone=matchMedia('(max-width: 767px)')
let config={},blob=null,box=null,done=null
const okImage=s=>typeof s==='string'&&/^data:image\/(webp|jpeg|png);base64,/.test(s)
const okVideo=s=>typeof s==='string'&&/^(https:|blob:)/.test(s)

// Що показувати на цьому пристрої (якщо свого файла немає — береться інший).
function pick(row){
  const keys=!row.sync&&phone.matches?['_phone','']:['','_phone']
  for(const k of keys)if(row['image'+k]||row['video'+k])
    return{enabled:!!row.enabled,duration:row.duration||6000,image:row['image'+k],video:row['video'+k],fit:row['fit'+k]}
  return{enabled:false}
}
// Відео заздалегідь кладеться на пристрій, щоб стартувати без очікування.
async function prepare(){
  const url=config.video
  if(blob){URL.revokeObjectURL(blob);blob=null}
  if(!window.caches)return
  const cache=await caches.open(MEDIA)
  for(const k of await cache.keys())if(k.url!==url)await cache.delete(k)
  if(!config.enabled||!okVideo(url))return
  if(!await cache.match(url)){const r=await fetch(url);if(!r.ok)return;await cache.put(url,r)}
  const hit=await cache.match(url)
  if(hit&&config.video===url)blob=URL.createObjectURL(await hit.blob())
}
async function refresh(){
  const r=await fetch(SB_URL+'/rest/v1/finish_settings?id=eq.1&select=enabled,duration,sync,image,image_phone,video,video_phone,fit,fit_phone',{cache:'no-store',headers:{apikey:SB_KEY}})
  if(!r.ok)return
  const row=(await r.json())[0]
  config=row?pick(row):{}
  try{localStorage.setItem(CACHE,JSON.stringify(config))}catch{}
  await prepare()
}
try{config=JSON.parse(localStorage.getItem(CACHE))||{}}catch{}
prepare().catch(()=>{})
addEventListener('load',()=>setTimeout(()=>refresh().catch(()=>{}),900))
addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{})})
phone.addEventListener?.('change',()=>refresh().catch(()=>{}))

function close(){
  if(!box)return
  clearTimeout(box.timer);box.querySelector('video')?.pause();box.remove();box=null;done?.();done=null
}
// Викликати прямо з натискання, інакше iPhone не дозволить відео зі звуком.
function open(cfg,url){
  close()
  const video=okVideo(url)
  if(!video&&!okImage(cfg.image))return Promise.resolve()
  if(!document.getElementById('finish-css')){
    const style=document.createElement('style');style.id='finish-css'
    style.textContent='#finish{position:fixed;inset:0;width:100%;height:100dvh;z-index:2147483000;background:#000;cursor:pointer;touch-action:none;animation:finishin .3s ease both}'
      +'#finish>img,#finish>video{width:100%;height:100%;display:block}'
      +'#finish>button{position:absolute;right:14px;top:calc(14px + env(safe-area-inset-top,0px));width:44px;height:44px;border-radius:99px;border:1px solid #fff6;background:#0007;color:#fff;font-size:20px}'
      +'@keyframes finishin{from{opacity:0}}'
    document.head.append(style)
  }
  box=document.createElement('div');box.id='finish';box.setAttribute('role','dialog');box.setAttribute('aria-label','Тренування завершено')
  const el=document.createElement(video?'video':'img'),x=document.createElement('button')
  x.type='button';x.textContent='✕';x.setAttribute('aria-label','Закрити')
  el.style.objectFit=FITS[cfg.fit]||'cover'
  box.append(el,x);box.onclick=close;document.body.append(box)
  box.timer=setTimeout(close,video?VIDEO_CAP:cfg.duration||6000)
  const closed=new Promise(r=>done=r)
  if(video){
    el.setAttribute('playsinline','');el.playsInline=true;el.onended=close;el.onerror=close;el.src=url
    el.play().catch(()=>{el.muted=true;el.play().catch(close)})
  }else{el.alt='';el.onerror=close;el.src=cfg.image}
  return closed
}
window.finishMedia={
  show(){if(config.enabled)open(config,config.video?blob||config.video:null)},
  preview:cfg=>open(cfg,cfg.video),
  refresh,close
}
})()
