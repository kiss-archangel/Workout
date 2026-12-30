// Спершу мережа (оновлення приходять одразу), без зв’язку — збережена копія.
const CACHE='workout-app'
const own=url=>url.origin===location.origin||url.hostname==='cdn.jsdelivr.net'
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(CACHE),page=await fetch('./',{cache:'no-store'}),html=await page.clone().text()
  await cache.put('./',page)
  const files=[...html.matchAll(/<(?:script|link)[^>]+?(?:src|href)="([^"]+\.(?:js|css)[^"]*)"/g)].map(m=>m[1])
  if(html.includes('liquid.js?v='))files.push(html.match(/liquid\.js\?v=\d+/)[0])
  await Promise.all(files.map(f=>cache.add(new URL(f,location.href)).catch(()=>{})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url)
  if(req.method!=='GET'||!own(url)||req.headers.has('range'))return
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE),key=req.mode==='navigate'?'./':req
    try{
      const res=await Promise.race([fetch(req),new Promise((_,no)=>setTimeout(no,4000))])
      if(res.ok||res.type==='opaque')cache.put(key,res.clone())
      return res
    }catch{
      return await cache.match(key)||await cache.match(req,{ignoreSearch:true})||fetch(req)
    }
  })())
})

// Нагадування про тренування
self.addEventListener('push',e=>{
  let data={title:'Workout',body:'Час тренуватися'}
  try{data={...data,...e.data.json()}}catch{}
  e.waitUntil(self.registration.showNotification(data.title,{body:data.body,tag:'workout-reminder'}))
})
self.addEventListener('notificationclick',e=>{
  e.notification.close()
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>list.length?list[0].focus():self.clients.openWindow('./')))
})
