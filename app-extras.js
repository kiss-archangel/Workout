(()=>{
'use strict'
// Екран не гасне, поки триває заняття (або йде таймер) і застосунок відкритий.
let lock=null,asking=false
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function training(){
  if(read('w.timer',{}).end>Date.now())return true
  const cur=read('w.cur',''),w=cur&&read('w.list',[]).find(x=>x.id===cur)
  // забуте з учора заняття екран не тримає
  return!!w&&!w.done&&!w.del&&Date.now()-(w.u||0)<3*36e5
}
async function update(){
  if(!('wakeLock' in navigator)||asking)return
  const want=!document.hidden&&training()
  if(want&&!lock){
    asking=true
    try{lock=await navigator.wakeLock.request('screen');lock.addEventListener('release',()=>{lock=null})}catch{}
    asking=false
  }else if(!want&&lock){const l=lock;lock=null;l.release().catch(()=>{})}
}
setInterval(update,2000)
addEventListener('visibilitychange',update)
addEventListener('pointerup',()=>setTimeout(update,300))
// Файли сайту зберігаються на пристрої, щоб він відкривався без інтернету.
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
})()
