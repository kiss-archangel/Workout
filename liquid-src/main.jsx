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
  if(!m){const host=document.createElement('span');host.className=cls;if(cls==='lg-nav')document.body.append(host);else el.after(host);el.dataset.lgSrc='';m={host,root:createRoot(host)};live.set(el,m)}
  if(m.key!==key){m.key=key;flushSync(()=>m.root.render(view()))}
}
const socialOpen=()=>!!document.getElementById('fit-social')?.classList.contains('open')
const navButtons=()=>[...document.querySelectorAll('#root nav.fixed button:not([data-opt])')]
// -1 = жодна вкладка не вибрана (сторінка «Опції»), тож будь-яку можна натиснути
const current=()=>{
  const name=document.body.dataset.fs==='me'?'Мій профіль':'Спільнота'
  return navButtons().findIndex(b=>socialOpen()?b.dataset.s===name:b.hasAttribute('aria-current'))
}
let scrolled=false,sx=0,sy=0,held=false
document.addEventListener('pointerdown',e=>{scrolled=false;held=!!e.target.closest?.('.lg-nav');sx=e.clientX;sy=e.clientY},true)
document.addEventListener('pointermove',e=>{if(held){const dx=Math.abs(e.clientX-sx),dy=Math.abs(e.clientY-sy);if(dy>12&&dy>dx)scrolled=true}},true)
for(const type of ['pointerup','pointercancel'])addEventListener(type,()=>{held=false;if(scrolled)setTimeout(()=>{scrolled=false},300)},true)
function Nav({cur,items}){
  const [v,setV]=useState(cur),pending=useRef(null),t=useRef(0)
  useEffect(()=>{
    const p=pending.current
    if(p===null||p===cur){pending.current=null;clearTimeout(t.current);setV(cur)}
  },[cur])
  const pick=next=>{
    if(scrolled){setV(-1);requestAnimationFrame(()=>setV(cur));return}
    const n=Number(next);setV(n);pending.current=n
    // важке перемальовування сторінки — після першого кадру руху лінзи
    requestAnimationFrame(()=>requestAnimationFrame(()=>navButtons()[n]?.click()))
    clearTimeout(t.current)
    // якщо розділ так і не відкрився, повертаємо індикатор
    t.current=setTimeout(()=>{pending.current=null;setV(current())},1500)
  }
  return <GlassTabBar aria-label="Розділи" value={String(v)} onValueChange={pick} items={items}/>
}
let page
// лише transform: прозорість на батьках скла давала спалах
function slide(cur){
  const el=socialOpen()&&document.querySelector('#fit-social .fs-wrap')
  const key=socialOpen()?cur+'|'+document.querySelector('#fs-title')?.textContent:''
  if(el&&page!==key)el.animate([{transform:'translateY(10px)'},{transform:'none'}],{duration:340,easing:'cubic-bezier(.22,1,.36,1)'})
  page=key
}
function sync(){
  for(const [el,m] of live) if(!el.isConnected){m.root.unmount();m.host.remove();live.delete(el)}
  document.querySelectorAll('button.btn:not([data-lg]), #gate button[id], .ft-sub button, #fit-social button.fs-btn').forEach(b=>{
    if(b.closest('.lg-host,.lg-nav'))return
    // тренування: CSS-скло, бо створення WebGL-кнопок на кожній вкладці гальмувало перемикання
    if(b.closest('#root main')&&document.querySelector('.ft-sub'))return
    if(b.closest('#gate,.ft-sub,.fs-nav,[style*="overflow-x"]'))return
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
  if(nav)document.body.classList.toggle('lg-noselect',cur<0)
  slide(cur)
}
let q=0
const run=()=>{if(!q)q=requestAnimationFrame(()=>{q=0;sync()})}
// власні анімації скла не повинні запускати повторний обхід сторінки (це й спричиняло ривки)
const own=r=>(r.target.nodeType===1?r.target:r.target.parentElement)?.closest('.lg-host,.lg-nav')
const noise=r=>own(r)||r.type==='attributes'&&r.attributeName==='style'&&/^(HTML|BODY|CANVAS)$/.test(r.target.nodeName)
new MutationObserver(rs=>{if(!rs.every(noise))run()}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','disabled','aria-current','style','hidden','data-fs','aria-pressed']})
let calm=0
const skip=on=>document.querySelectorAll('#root main,#fit-social').forEach(e=>e.toggleAttribute('data-glass-skip',on))
document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('.lg-nav'))return;clearTimeout(calm);skip(true)},true)
for(const type of ['pointerup','pointercancel'])addEventListener(type,()=>{clearTimeout(calm);calm=setTimeout(()=>skip(false),900)},true)
document.addEventListener('change',run,true);setInterval(run,2000);run()
