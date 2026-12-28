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
function sync(){
  for(const [el,m] of live) if(!el.isConnected){m.root.unmount();m.host.remove();live.delete(el)}
  document.querySelectorAll('button.btn:not([data-lg]), #gate button[id]').forEach(b=>{
    if(b.closest('.lg-host,.lg-nav'))return
    const main=/(^| )main( |$)/.test(b.className)||/!bg-lime|bg-lime/.test(b.className)
    const had=b.dataset.lgSrc;delete b.dataset.lgSrc
    const off=getComputedStyle(b).display==='none';if(had!==undefined)b.dataset.lgSrc=''
    const key=[b.innerHTML,b.disabled,b.className,off,dark()].join('|')
    mount(b,key,()=>off?null:
      <GlassButton size="lg" disabled={b.disabled} material={main?'tinted':'clear'}
        className={(main?'bg-[#a4e66b] text-[#171917] ':'')+(/w-full/.test(b.className)||b.closest('#gate')?'w-full':'')}
        aria-label={b.getAttribute('aria-label')||undefined}
        onClick={()=>b.click()}><span className="lg-label" dangerouslySetInnerHTML={{__html:b.innerHTML}}/></GlassButton>,
      'lg-host '+(b.closest('#gate')?'w-full ':'')+(b.className.match(/(^| )(flex-1|w-full|mt-\d+|col-span-\d)(?= |$)/g)||[]).join(' '))
  })
  document.querySelectorAll('input[type=checkbox]').forEach(i=>{
    if(i.closest('.lg-host'))return
    mount(i,[i.checked,i.disabled,dark()].join(),()=><Checkbox label="" size="lg" color="#5fae2e" theme={dark()?'dark':'light'}
      checked={i.checked} disabled={i.disabled} onChange={v=>{if(v!==i.checked)i.click()}}/>,'lg-host lg-check')
  })
  const nav=document.querySelector('#root nav.fixed')
  if(nav){
    const bs=[...nav.querySelectorAll('button')].filter(b=>!b.hasAttribute('data-opt'))
    const cur=Math.max(0,bs.findIndex(b=>b.hasAttribute('aria-current')))
    mount(nav,[cur,dark(),...bs.map(b=>b.textContent)].join(),()=>
      <GlassTabBar aria-label="Розділи" value={String(cur)} onValueChange={v=>bs[v]?.click()}
        items={bs.map((b,n)=>({value:String(n),label:b.textContent.trim(),icon:<span className="lg-ic" dangerouslySetInnerHTML={{__html:b.querySelector('svg')?.outerHTML||''}}/>}))}/>,'lg-nav')
  }
}
let q=0
const run=()=>{if(!q)q=requestAnimationFrame(()=>{q=0;sync()})}
new MutationObserver(run).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','disabled','aria-current','style','hidden']})
document.addEventListener('change',run,true);setInterval(run,600);run()
