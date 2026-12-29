// Сигнал таймера. На iPhone JavaScript у фоні засинає, а звичайний <audio> продовжує грати,
// тому на старті таймера вмикається доріжка: тиша на час відпочинку + сигнал у кінці.
(()=>{
'use strict'
const RATE=22050,MAX_WAIT=1800,MAX_SOUND=10,MAX_FILE=15*1024*1024
const audio=new Audio();audio.preload='auto';audio.setAttribute('playsinline','')
let custom=null,name='',armedEnd=0,offset=0,url='',panel=null

const background=()=>{try{return localStorage.getItem('ts.bg')!=='0'}catch{return true}}
const beep=(()=>{const a=new Int16Array(Math.round(RATE*1.1))
  for(let i=0;i<a.length;i++){const t=i/RATE;if(t%0.4<0.25)a[i]=Math.sin(2*Math.PI*880*t)*22000}
  return a})()

function wav(wait,sound){
  const lead=Math.round(wait*RATE),n=lead+sound.length,buf=new ArrayBuffer(44+n*2),v=new DataView(buf)
  const text=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)))
  text(0,'RIFF');v.setUint32(4,36+n*2,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
  v.setUint32(24,RATE,true);v.setUint32(28,RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,n*2,true)
  new Int16Array(buf,44).set(sound,lead)
  return new Blob([buf],{type:'audio/wav'})
}
function session(type){try{if(navigator.audioSession)navigator.audioSession.type=type}catch{}}
function play(wait){
  if(url)URL.revokeObjectURL(url)
  url=URL.createObjectURL(wav(wait,custom||beep));offset=wait
  session(background()?'playback':'transient')
  audio.src=url
  if('mediaSession' in navigator&&window.MediaMetadata)navigator.mediaSession.metadata=new MediaMetadata({title:'Відпочинок',artist:'Workout'})
  return audio.play()
}
function stop(){armedEnd=0;audio.pause();session('auto')}
audio.addEventListener('ended',()=>{armedEnd=0;session('auto')})

function arm(end){
  const wait=(end-Date.now())/1000
  if(!background()||wait<=0||wait>MAX_WAIT){armedEnd=0;return}
  armedEnd=end
  play(wait).catch(()=>{
    // після перезавантаження iPhone дозволяє звук лише з дотику
    addEventListener('pointerdown',()=>{if(armedEnd===end&&Date.now()<end)arm(end)},{once:true})
  })
}
// пауза або скидання зупиняють доріжку, завершення таймера — ні
function cancel(end){if(Date.now()<end-500)stop()}
function fire(){
  // фонова доріжка сама зіграла (або грає) сигнал
  if(armedEnd&&(!audio.paused||audio.currentTime>=offset))return
  if(document.hidden)return
  play(0).catch(()=>{})
}

async function decode(bytes){
  const Ctx=window.OfflineAudioContext||window.webkitOfflineAudioContext
  const src=await new Promise((ok,fail)=>new Ctx(1,1,RATE).decodeAudioData(bytes.slice(0),ok,fail))
  const length=Math.ceil(Math.min(src.duration,MAX_SOUND)*RATE),off=new Ctx(1,length,RATE),node=off.createBufferSource()
  node.buffer=src;node.connect(off.destination);node.start()
  const data=(await off.startRendering()).getChannelData(0)
  return Int16Array.from(data,x=>Math.max(-1,Math.min(1,x))*32767)
}
const store=mode=>new Promise((ok,fail)=>{const r=indexedDB.open('workout-sound',1)
  r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onerror=()=>fail(r.error)
  r.onsuccess=()=>ok(r.result.transaction('s',mode).objectStore('s'))})
const req=r=>new Promise((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})
store('readonly').then(s=>req(s.get('timer'))).then(async saved=>{if(saved){custom=await decode(saved.bytes);name=saved.name;draw()}}).catch(()=>{})

async function choose(file,note){
  if(!file)return
  if(file.size>MAX_FILE){note.textContent='Файл завеликий: до 15 МБ.';return}
  note.textContent='Обробляю…'
  try{
    const bytes=await file.arrayBuffer(),sound=await decode(bytes);custom=sound;name=file.name
    try{await req((await store('readwrite')).put({name,bytes},'timer'));draw()}
    catch{note.textContent='Звук працює, але не зберігся на цьому пристрої.'}
  }catch{note.textContent='Не вдалося прочитати файл. Спробуйте MP3, M4A або WAV.'}
}
async function reset(){custom=null;name='';draw();try{await req((await store('readwrite')).delete('timer'))}catch{}}

function draw(){
  if(!panel)return
  panel.querySelector('[data-name]').textContent=name?`${name} (до ${MAX_SOUND} с)`:'Стандартний сигнал'
  panel.querySelector('[data-reset]').hidden=!custom
}
function mount(el){
  if(!el||el===panel&&el.firstChild)return
  panel=el
  el.innerHTML='<span class="flex-1" style="min-width:100%"><b class="block">Звук таймера</b><span class="text-sm mute" data-name aria-live="polite"></span></span>'
    +'<button type="button" class="btn" data-pick>Завантажити звук</button><button type="button" class="btn" data-test>Прослухати</button><button type="button" class="btn" data-reset>Стандартний</button>'
    +'<input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" hidden>'
    +'<label class="ts-bg"><span class="flex-1"><b class="block">Грати у фоні</b><span class="text-sm mute">Сигнал пролунає, коли застосунок згорнуто або екран заблоковано. Музика з іншого застосунку на цей час зупиняється.</span></span><input type="checkbox" aria-label="Грати у фоні"></label>'
  const file=el.querySelector('input[type=file]'),bg=el.querySelector('.ts-bg input'),note=el.querySelector('[data-name]')
  el.querySelector('[data-pick]').onclick=()=>file.click()
  el.querySelector('[data-test]').onclick=()=>{armedEnd=0;play(0).catch(()=>{note.textContent='iPhone не дозволив відтворити звук.'})}
  el.querySelector('[data-reset]').onclick=reset
  file.onchange=()=>{choose(file.files[0],note);file.value=''}
  bg.checked=background();bg.onchange=()=>{try{localStorage.setItem('ts.bg',bg.checked?'1':'0')}catch{};if(!bg.checked)stop()}
  draw()
}
window.timerSound={arm,cancel,fire,stop,mount}
})()
