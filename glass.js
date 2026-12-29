(()=>{
'use strict'
// 1. Верхні кнопки — в одному flex-рядку, тому вони не накладаються і не «стрибають».
const bar=document.createElement('div');bar.id='topbar';document.body.append(bar)
const adopt=()=>['fit-notify-btn','optbtn','themebtn','cloudbtn'].forEach(id=>{const e=document.getElementById(id);if(e&&e.parentNode!==bar)bar.append(e)})
new MutationObserver(adopt).observe(document.body,{childList:true});adopt()

// 2. Один індикатор нижнього меню, що рухається тільки через transform.
const lens=document.createElement('i');lens.className='navlens still';lens.setAttribute('aria-hidden','true')
let nav,pending=null,expire=0,sub='',queued=0
const tabs=()=>[...nav.querySelectorAll(':scope>button:not([data-opt])')]
const actual=list=>{
  const fs=document.body.dataset.fs
  if(fs){const name=fs==='me'?'Мій профіль':'Спільнота';return list.find(b=>b.dataset.s===name)}
  return list.find(b=>b.hasAttribute('aria-current'))
}
function place(target){
  if(!target||!target.offsetWidth){lens.classList.remove('on');return}
  const hidden=!lens.classList.contains('on')
  if(hidden)lens.classList.add('still')
  lens.style.width=target.offsetWidth+'px';lens.style.height=target.offsetHeight+'px'
  lens.style.transform=`translate3d(${target.offsetLeft}px,${target.offsetTop}px,0)`
  if(lens.classList.contains('still')){lens.offsetWidth;lens.classList.remove('still')}
  lens.classList.add('on')
}
// повзунок під активною вкладкою тренувань
const slider=document.createElement('i');slider.setAttribute('aria-hidden','true')
function slideSub(){
  const strip=document.querySelector('.ft-sub'),on=strip?.querySelector('[aria-pressed=true]')
  if(!on||!on.offsetWidth)return
  const fresh=slider.parentNode!==strip
  if(fresh){slider.className='sublens still';strip.append(slider)}
  slider.style.width=on.offsetWidth+'px';slider.style.height=on.offsetHeight+'px'
  slider.style.transform=`translate3d(${on.offsetLeft}px,${on.offsetTop}px,0)`
  if(fresh){slider.offsetWidth;slider.classList.remove('still')}
}
addEventListener('resize',()=>requestAnimationFrame(slideSub))
const resize=new ResizeObserver(()=>{lens.classList.add('still');sync()})
function sync(){
  queued=0
  const found=document.querySelector('#root nav.fixed')
  if(!found)return
  if(found!==nav){nav=found;resize.disconnect();resize.observe(nav);nav.append(lens)}
  const now=actual(tabs())
  if(pending&&(pending===now||Date.now()>expire||!pending.isConnected))pending=null
  place(pending||now)
  slideSub()
  // активний підрозділ завжди видно в горизонтальній стрічці
  const on=document.querySelector('.ft-sub [aria-pressed=true]'),name=on?on.textContent:''
  if(name!==sub){sub=name;if(on){const s=on.parentNode;requestAnimationFrame(()=>{const el=on.nextElementSibling?.classList.contains('lg-host')?on.nextElementSibling:on;s.scrollTo({left:el.offsetLeft-(s.clientWidth-el.offsetWidth)/2,behavior:'smooth'})})}}
}
const run=()=>{if(!queued)queued=requestAnimationFrame(sync)}
addEventListener('click',e=>{
  const b=e.target.closest?.('#root nav button,#optbtn');if(!b||!nav)return
  if(b.id==='optbtn'||b.dataset.opt){pending=null}
  else{pending=b;expire=Date.now()+1500;place(b);setTimeout(run,1600)}
  run()
},true)
new MutationObserver(run).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-current','aria-pressed','data-fs']})
document.fonts?.ready.then(()=>{lens.classList.add('still');run()})
run()

// 3. Після перезавантаження (синхронізація, нестача пам’яті) — той самий розділ і те саме місце
const read=k=>{try{return sessionStorage.getItem(k)}catch{return null}}
const save=(k,v)=>{try{sessionStorage.setItem(k,v)}catch{}}
const place0={fs:read('ui.fs'),y:+read('ui.y')||0}
let restoring=true,timer=0,tries=0
history.scrollRestoration='manual'
const remember=()=>{if(restoring)return;save('ui.fs',document.body.dataset.fs||'');save('ui.y',Math.round(scrollY))}
addEventListener('scroll',()=>{clearTimeout(timer);timer=setTimeout(remember,150)},{passive:true})
new MutationObserver(remember).observe(document.body,{attributes:true,attributeFilter:['data-fs']})
addEventListener('pagehide',remember)
addEventListener('pointerdown',()=>{restoring=false},{once:true,capture:true})
;(function restore(){
  if(!restoring)return
  const ready=document.querySelector('#root nav button[data-s]')&&(!place0.fs||window.fitSocial)
  if(!ready){if(++tries<100)setTimeout(restore,100);else restoring=false;return}
  if(place0.fs)document.querySelector(`#root nav button[data-s="${place0.fs==='me'?'Мій профіль':'Спільнота'}"]`)?.click()
  setTimeout(()=>{if(!restoring)return;scrollTo(0,place0.y);restoring=false},900)
})()
})()
