import {useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {GlassButton} from '@/liquid-glass/glass-button'
import {GlassTabBar} from '@/liquid-glass/glass-tab-bar'
import {Checkbox} from '@/liquid-glass/controls/Checkbox'

const live=new Map()
const dark=()=>document.documentElement.classList.contains('dark')
function mount(el,key,view,cls){
  let m=live.get(el)
  if(!m){const host=document.createElement('span');host.className=cls;el.after(host);el.dataset.lgSrc='';m={host,root:createRoot(host)};live.set(el,m)}
  if(m.key!==key){m.key=key;flushSync(()=>m.root.render(view()))}
}
const socialOpen=()=>!!document.getElementById('fit-social')?.classList.contains('open')
const navButtons=()=>[...document.querySelectorAll('#root nav.fixed button:not([data-opt])')]
// -1 = жодна вкладка не вибрана (сторінка «Опції»), тож будь-яку можна натиснути
const current=()=>{
  const name=document.body.dataset.fs==='me'?'Мій профіль':'Спільнота'
  return navButtons().findIndex(b=>socialOpen()?b.dataset.s===name:b.hasAttribute('aria-current'))
}
function Nav({cur,items}){
  const [v,setV]=useState(cur),t=useRef(0)
  useEffect(()=>setV(cur),[cur])
  const pick=n=>{
    n=Number(n);setV(n);clearTimeout(t.current)
    // спершу лінза починає рух, потім перемальовується сторінка: без ривків
    t.current=setTimeout(()=>{navButtons()[n]?.click();t.current=setTimeout(()=>setV(current()),450)},140)
  }
  return <GlassTabBar aria-label="Розділи" value={String(v)} onValueChange={pick} items={items}/>
}
let page
function fade(cur){
  const el=document.querySelector(socialOpen()?'#fit-social .fs-wrap':'#root main')
  const key=cur+'|'+document.querySelector('.ft-sub [aria-pressed=true]')?.textContent
  if(page!==undefined&&page!==key&&el&&!matchMedia('(prefers-reduced-motion:reduce)').matches)
    el.animate([{opacity:0},{opacity:1}],{duration:320,easing:'cubic-bezier(.22,1,.36,1)'})
  page=key
}
function sync(){
  for(const [el,m] of live) if(!el.isConnected){m.root.unmount();m.host.remove();live.delete(el)}
  document.querySelectorAll('button.btn:not([data-lg]), #gate button[id], .ft-sub button, #fit-social button.fs-btn').forEach(b=>{
    if(b.closest('.lg-host,.lg-nav'))return
    const main=/(^| )(main|active)( |$)/.test(b.className)||b.getAttribute('aria-pressed')==='true'||/!bg-lime|bg-lime/.test(b.className)
    const off=getComputedStyle(b).display==='none'
    const sub=!!b.closest('.ft-sub')
    b.tabIndex=-1
    const key=[b.innerHTML,b.disabled,b.className,off,main,dark()].join('|')
    mount(b,key,()=>off?null:
      <GlassButton size={sub?'md':'lg'} disabled={b.disabled} material={main?'tinted':'clear'}
        className={(main?'bg-[#a4e66b] text-[#171917] ':'')+(/w-full/.test(b.className)||b.closest('#gate')?'w-full':'')}
        aria-label={b.getAttribute('aria-label')||undefined}
        onClick={()=>b.click()}><span className="lg-label" dangerouslySetInnerHTML={{__html:b.innerHTML}}/></GlassButton>,
      'lg-host '+(sub?'flex-1 ':'')+(b.closest('#gate')?'w-full ':'')+(b.className.match(/(^| )(flex-1|w-full|mt-\d+|col-span-\d)(?= |$)/g)||[]).join(' '))
  })
  document.querySelectorAll('input[type=checkbox]').forEach(i=>{
    if(i.closest('.lg-host'))return
    mount(i,[i.checked,i.disabled,dark()].join(),()=><Checkbox label="" size="lg" color="#5fae2e" theme={dark()?'dark':'light'}
      checked={i.checked} disabled={i.disabled} onChange={v=>{if(v!==i.checked)i.click()}}/>,'lg-host lg-check')
  })
  const nav=document.querySelector('#root nav.fixed'),cur=current()
  if(nav){
    const bs=navButtons()
    mount(nav,[cur,dark(),...bs.map(b=>b.textContent)].join(),()=>
      <Nav cur={cur} items={bs.map((b,n)=>({value:String(n),label:b.textContent.trim(),icon:<span className="lg-ic" dangerouslySetInnerHTML={{__html:b.querySelector('svg')?.outerHTML||''}}/>}))}/>,'lg-nav')
  }
  fade(cur)
}
let q=0
const run=()=>{if(!q)q=requestAnimationFrame(()=>{q=0;sync()})}
// власні анімації скла не повинні запускати повторний обхід сторінки (це й спричиняло ривки)
const own=r=>(r.target.nodeType===1?r.target:r.target.parentElement)?.closest('.lg-host,.lg-nav')
new MutationObserver(rs=>{if(!rs.every(own))run()}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','disabled','aria-current','style','hidden','data-fs','aria-pressed']})
document.addEventListener('change',run,true);setInterval(run,2000);run()
