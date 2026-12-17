import {today,timestamp,dayEvents,statusAt,formatTimer} from './core.js'
const symbols={
  calendar:'M7 3v4m10-4v4M3 10h18M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3M8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1',
  list:'M10 6h11M10 12h11M10 18h11M3 5.5l1.5 1.4L7 4M3 11.5l1.5 1.4L7 10M3 17.5l1.5 1.4L7 16',
  settings:'M3 6h3m5 0h10M3 18h10m5 0h3M3 12h13m5 0h.1M6 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M16 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M13 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  refresh:'M20 5v5h-5m5 0a8 8 0 1 0-.5 6',
  book:'M12 6q-4-3-10-1v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  bio:'M6 18C-2 6 14 7 20 3c1 12-4 19-14 15Zm-3 3 12-11',
  chem:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8m-4 3h.1',
  math:'M3 7h7M6.5 3.5v7M14 7h7M4 15l5 5m0-5-5 5m10-4h7m-7 3h7',
  globe:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18Z',
  food:'M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12 0V3q-5 2-5 11h5',
  cup:'M4 10h13v6q0 5-6 5h-1q-6 0-6-5ZM17 11h2q5 0 1 5h-3M8 3v3m5-3v3',
  sport:'M2 10v4m3-8v12m14-12v12m3-8v4M5 12h14',
  laptop:'M4 16V6q0-2 2-2h12q2 0 2 2v10ZM2 20h20',
  note:'M9 17V5l11-2v12M9 17a3.5 2.5 0 1 0-7 0 3.5 2.5 0 1 0 7 0M20 15a3.5 2.5 0 1 0-7 0 3.5 2.5 0 1 0 7 0',
  clock:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2',
  sun:'M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  check:'M4 12l5 5L20 6',
  plus:'M4 12h16M12 4v16',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  person:'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21q0-7 8-7t8 7z',
  offline:'M2 2l20 20M2 8l3-2m4-1q8-1 13 3M5 12l4-2m5 0 5 2M8 16q4-3 8 0m-4 4h.1',
  star:'m12 3 3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 10l6-1z'
}
export function icon(name,size=22){
  const d=Object.prototype.hasOwnProperty.call(symbols,name)?symbols[name]:symbols.book
  return '<svg aria-hidden="true" width="'+Number(size)+'" height="'+Number(size)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'
}

export function esc(value){
  return String(value??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
}
const colors=['#45DB9D','#419FFF','#FFA846','#FF636B']
const hex=(s,fallback)=>typeof s==='string' && /^#[\da-f]{6}$/i.test(s)?s:fallback
const readable=(s,threshold=0.25)=>{
  const channels=s.slice(1).match(/../g).map(a=>parseInt(a,16)/255).map(n=>n<.04045?n/12.92:((n+.055)/1.055)**2.4)
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>threshold
}
const variables=theme=>{
  const accent=hex(theme?.accent,'#9C8CFF')
  const bg=hex(theme?.background,'#0A0A0C')
  return {
    '--accent':accent,'--ink':readable(accent,.18)?'#05050a':'#ffffff',
    '--glint':readable(accent,.24)?accent:'#d7d4ee',
    '--bg':bg,'--shade':readable(bg,.045)?'#07070bb5':'transparent'
  }
}
export function applyTheme(theme){
  const root=document.documentElement
  const vars=variables(theme)
  for(const [k,v] of Object.entries(vars)) if(root.style.getPropertyValue(k)!==v) root.style.setProperty(k,v)
  root.classList.toggle('solid',theme?.glass===false)
  root.classList.toggle('reduced',!!theme?.reduced)
  const meta=document.querySelector('meta[name=theme-color]')
  if(meta && meta.content!==vars['--bg']) meta.content=vars['--bg']
}
function subject(e){
  if(e?.icon && Object.prototype.hasOwnProperty.call(symbols,e.icon))return e.icon
  if(e?.manual)return 'star'
  const t=(e?.title||'').toLowerCase()
  if(e?.type==='breakfast'||e?.type==='lunch'||/завтрак|обед/.test(t))return 'food'
  if(e?.type==='meeting'||/куратор|ассамбле/.test(t))return 'person'
  return /биол|экол/.test(t)?'bio':/хим/.test(t)?'chem':/матем|геом|алгеб|физик|статист/.test(t)?'math':/англ|геогр|истор/.test(t)?'globe':/физк|физическ|спорт/.test(t)?'sport':/информ/.test(t)?'laptop':/музык/.test(t)?'note':'book'
}
const flowNames={early:'Первое занятие',before:'До начала',active:'До конца',break:'Перемена',gap:'Окно',done:'Уроки закончились',weekend:'Выходной',unknown:'Расписание пока не опубликовано'}
const clamp=n=>Math.min(1,Math.max(0,Number(n)||0))
function progressColor(theme,n){
  const i=n<.5?0:n<.8?1:n<.95?2:3
  return hex(theme?.colors?.[i],colors[i])
}
function moscowClock(t){
  return new Date(t+10800000).toISOString().slice(11,16)
}
function face(s,theme,mini=false){
  const {kind,current:e,next}=s
  const timed=!!s.end
  const name=e?.title||flowNames[kind]||flowNames.unknown
  const iconName=e?subject(e):kind==='break'?'cup':kind==='gap'?'clock':kind==='weekend'?'sun':kind==='done'?'check':'calendar'
  const p=clamp(s.progress)
  const timer=timed?formatTimer(s.remaining):''
  const range=e?`${esc(e.start)}–${esc(e.end)}`:timed?`${moscowClock(s.start)}–${moscowClock(s.end)}`:''
  const endCaption=kind==='break'||kind==='gap'?'До занятия':flowNames[kind]||''
  const style=mini?Object.entries(variables(theme)).map(([k,v])=>`${k}:${v}`).join(';'):''
  return `<section class="lf-face${mini?' mini':''}${theme?.glass===false?' opaque':''}${timed?'':' quiet'}" style="${style}" aria-label="${mini?'Пример виджета':'Сейчас'}">
    <div class="lf-top">
      <span class="lf-glyph">${icon(iconName,26)}</span>
      <div class="grow"><h2>${esc(name)}</h2>${e?.teacher?`<p>${esc(e.teacher)}</p>`:''}</div>
      ${e?.room?`<span class="lf-room${e.room.length>6?' extended':''}">${esc(e.room)}</span>`:''}
    </div>
    ${timed?`<div class="lf-clock">
      <div role="timer" aria-label="${esc(timer)}" class="lf-numbers${s.remaining>=3600?' long':''}">${digits(timer)}</div>
      <div class="lf-caption">${esc(endCaption)}<b>${range}</b></div></div>
      <div role="progressbar" aria-label="Прошло" aria-valuenow="${Math.round(p*100)}" class="lf-track"><div style="transform:scaleX(${p});color:${progressColor(theme,p)}"></div></div>`
    :kind==='early'?`<div class="lf-start"><span>Первое занятие</span><strong>${range}</strong></div>`:''}
    ${next?`<div class="lf-next">${icon('arrow',18)}<div class="grow"><b>${esc(next.title)}</b>${next.teacher||next.room?`<p>${esc([next.teacher,next.room].filter(Boolean).join(' · '))}</p>`:''}</div><time>${esc(next.start)}</time></div>`:''}
    </section>`
}
function digits(txt){return Array.from(txt,c=>`<span>${esc(c)}</span>`).join('')}
export function preview(theme,kind='active',progress=.46){
  const p=clamp(progress)
  if(!Object.prototype.hasOwnProperty.call(flowNames,kind)&&!['lunch','breakfast'].includes(kind))kind='active'
  const first={title:'Алгебра',teacher:'Педагог А. Б.',room:'302',start:'13:30',end:'14:15'}
  const second={title:'География',teacher:'Педагог В. Г.',room:'207',start:'14:25',end:'15:10'}
  const active=['active','lunch','breakfast'].includes(kind)
  const pause=['break','gap'].includes(kind)
  const before=kind==='early'||kind==='before'
  const duration=kind==='before'?330:kind==='gap'?55:kind==='break'?10:45
  const start=Date.UTC(2026,0,1,kind==='before'?5:kind==='break'?11:10,kind==='before'?0:kind==='break'?15:30)
  const current=kind==='lunch'||kind==='breakfast'?{...first,type:kind,title:kind==='lunch'?'Обед':'Завтрак',teacher:'',room:'Столовая'}:active||before?first:null
  if(kind==='gap'){second.start='14:25';second.end='15:10'}
  const end=(active||pause||kind==='before')?start+duration*60000:0
  return face({kind:active?'active':kind,current,next:active||pause?second:null,start,end,progress:p,remaining:Math.round((1-p)*duration*60)},theme,true)
}
const byId=id=>document.getElementById('lf-'+id)
const tabs=[['today','calendar','Расписание'],['events','list','Занятия'],['settings','settings','Настройки']]
export function init({navigate,refresh,setup}){
  byId('nav').innerHTML=tabs.map(([id,g,label])=>`<button data-tab="${id}" type="button">${icon(g,21)}${label}</button>`).join('')
  byId('nav').onclick=e=>{const target=e.target.closest('button[data-tab]');if(target)navigate(target.dataset.tab)}
  byId('refresh').innerHTML=icon('refresh')
  byId('refresh').onclick=()=>refresh()
  byId('day').onclick=e=>{if(e.target.closest('[data-connect]'))setup()}
  showTab('today')
}
export function showTab(tab){
  for(const [id] of tabs){
    const page=document.getElementById(id)
    const b=byId('nav').querySelector(`[data-tab="${id}"]`)
    if(page.hidden && id===tab) window.scrollTo(0,0)
    page.hidden=id!==tab
    if(id===tab)b.setAttribute('aria-current','page')
    else b.removeAttribute('aria-current')
  }
}
function lesson(e,s,now){
  const done=timestamp(e.date,e.end)<=now
  const active=!e.cancelled&&s.kind==='active'&&e.id===s.current?.id
  const tag=e.cancelled?'Отмена':e.changed?e.change||'Изменено':e.profile?'Профиль':''
  return `<li class="lf-lesson${active?' live':''}${done?' past':''}${e.cancelled?' cancelled':''}${e.changed?' changed':''}">
    <div class="lf-time">${esc(e.start)}<small>${esc(e.end)}</small></div>
    <div class="lf-mark">${icon(subject(e),19)}${e.manual?`<i>${icon('plus',12)}</i>`:''}</div>
    <div class="grow"><b>${esc(e.title)}</b>${tag?` <em>${esc(tag)}</em>`:''}${e.teacher?`<small>${esc(e.teacher)}</small>`:''}</div>
    ${e.room?`<span class="lf-room${e.room.length>6?' extended':''}">${esc(e.room)}</span>`:''}
    </li>`
}
function introduction(){
  const lines=Array.from({length:18},(_,i)=>`<path d="M-20 ${49+i*2.7}C115 ${-48+i*7.7} 217 ${162-i*8} 420 ${26+i*2.9}" opacity="${.28+i*.025}"/>`).join('')
  return `<section class="lf-welcome"><svg aria-hidden="true" viewBox="0 0 400 126" fill="none" stroke="currentColor" stroke-width="1">${lines}</svg>
    <h2>Lesson Flow</h2><p>Подключите расписание, чтобы видеть текущий урок, кабинет и время до перемены.</p>
    <button class="primary" data-connect>Подключить расписание ${icon('arrow',18)}</button></section>`
}
let previous=''
const formatter=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',weekday:'long',month:'long',day:'numeric'})
export function drawToday(state,now=Date.now(),theme,{warning='',loading=false}={}){
  applyTheme(theme)
  const date=today(now)
  const events=dayEvents(state,date)
  const s=statusAt(state,now)
  const stamp=state.cache?.syncedAt
  const setup=!state.settings?.source
  const dateLabel=formatter.format(now)
  const setText=(id,text)=>{if(byId(id).textContent!==text)byId(id).textContent=text}
  setText('date',dateLabel[0].toUpperCase()+dateLabel.slice(1))
  setText('sync',stamp?`Обновлено ${today(stamp)===date?'':today(stamp).split('-').reverse().join('.')+' '}в ${moscowClock(stamp)} · МСК`:'Время московское')
  byId('refresh').disabled=loading
  byId('refresh').hidden=setup
  byId('refresh').classList.toggle('loading',loading)
  byId('warning').hidden=!warning
  setText('warning',warning||'')
  const box=byId('day')
  const key=JSON.stringify([date,setup,s.kind,s.current?.id,s.next?.id,s.end,events,events.map(e=>timestamp(e.date,e.end)<=now)])
  if(key!==previous||!box.childElementCount){
    previous=key
    const list=events.length?`<section class="lf-list"><h2>Занятия на сегодня</h2><ol>${events.map(e=>lesson(e,s,now)).join('')}</ol></section>`:''
    box.innerHTML=(setup&&!events.length?'':face(s,theme))+list+(setup?introduction():'')
  }
  const card=box.querySelector('.lf-face')
  if(!card)return
  card.classList.toggle('opaque',theme?.glass===false)
  if(!s.end)return
  const clock=card.querySelector('.lf-numbers')
  const text=formatTimer(s.remaining)
  if(clock.getAttribute('aria-label')!==text){
    clock.classList.toggle('long',s.remaining>=3600)
    clock.setAttribute('aria-label',text)
    if(clock.children.length!==text.length)clock.innerHTML=digits(text)
    else Array.from(text,(c,i)=>{if(clock.children[i].textContent!==c)clock.children[i].outerHTML=digits(c)})
  }
  const track=card.querySelector('.lf-track')
  const p=clamp(s.progress)
  track.setAttribute('aria-valuenow',String(Math.round(p*100)))
  const fill=track.firstElementChild
  fill.style.transform=`scaleX(${p})`
  fill.style.color=progressColor(theme,p)
}
