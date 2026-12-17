import {today,dayEvents,overlaps,plusDays} from './core.js'
import {init,showTab,drawToday,preview,icon,esc,applyTheme} from './ui.js'
import {serialize,deserialize,defaults,merge,bridge} from './sync.js'
import {sheetURL,refresh,fromFile} from './source.js'
const $=s=>document.querySelector(s)
const on=(id,fn)=>{$('#'+id).onclick=fn}
const currentDevice=/iPad/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'ipad':'iphone'
let device=currentDevice,tab='today',date=today(),state=defaults(),db,warning='',storageError='',loading=false,lastTry=0,toastTask,swWarning=''
const modal=document.createElement('dialog'),notice=document.createElement('div')
notice.id='toast'
notice.setAttribute('role','status')
document.body.append(modal,notice)
function toast(text){
  notice.textContent=text;notice.hidden=false
  clearTimeout(toastTask);toastTask=setTimeout(()=>notice.hidden=true,4500)
}
const tick=()=>drawToday(state,Date.now(),state.settings[currentDevice],{warning:[storageError,swWarning,navigator.onLine?warning:'Нет интернета. Данные могут устареть.'].filter(Boolean).join(' '),loading})
function connect(){
  return new Promise((ok,no)=>{
    const req=indexedDB.open('lesson-flow',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('local')
    req.onsuccess=()=>ok(req.result)
    req.onerror=req.onblocked=()=>no()
  })
}
async function readDB(key){
  return new Promise((ok,no)=>{
    const r=db.transaction('local').objectStore('local').get(key)
    r.onsuccess=()=>ok(r.result);r.onerror=no
  })
}
async function commit(){
  if(!db)throw Error('Хранилище недоступно')
  const snapshot=serialize(state)
  await new Promise((ok,no)=>{
    const tx=db.transaction('local','readwrite'),os=tx.objectStore('local')
    tx.oncomplete=ok;tx.onabort=no
    const req=os.get('state')
    req.onsuccess=()=>{
      let stored
      try{if(req.result)stored=deserialize(req.result)}catch{}
      let payload=snapshot
      if(stored){
        os.put(req.result,'backup')
        const combined=merge(stored,deserialize(snapshot))
        payload=serialize(combined)
        if(serialize(state)===snapshot)state=combined
      }
      os.put(payload,'state')
    }
  })
}
function save(){
  state.updatedAt=Date.now()
  commit().catch(()=>{storageError='Не удалось сохранить данные. Экспортируйте копию в «Файлы».';toast(storageError)})
  tick()
}
function connection(){
  return [loading?'Проверяем расписание…':warning||(!navigator.onLine?'Нет интернета':state.settings.source?'Источник подключён':'Таблица не подключена'),state.cache.syncedAt?'Обновлено '+new Date(state.cache.syncedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК':'Нет сохранённых недель',storageError,swWarning].filter(Boolean).join(' · ')
}
function syncStatus(){tick();if($('#connection'))$('#connection').textContent=connection()}
function signature(){const {source,grade,biology,english}=state.settings;return JSON.stringify({source,grade,biology,english})}
async function sync(force=false){
  if(loading||!state.settings.source||!navigator.onLine||(!force&&Date.now()-lastTry<60000)){syncStatus();return}
  loading=true;lastTry=Date.now();syncStatus()
  const key=signature(),stamp=state.cache.syncedAt
  try{
    const cache=await refresh(state)
    if(key===signature()&&state.cache.syncedAt===stamp){
      serialize({...state,cache});state.cache=cache;warning='';save()
      if(tab==='events')eventsPage()
      if(force)toast('Расписание обновлено')
    }
  }catch(e){if(key===signature())warning=e.message}
  finally{loading=false;syncStatus();if(key!==signature())sync(true)}
}
function navigate(id){
  tab=id
  if(id==='events')eventsPage()
  if(id==='settings')settingsPage()
  showTab(id);tick()
}
function dialog(title,content,submit,button='Сохранить'){
  modal.innerHTML=`<form class="stack"><div class="row"><h2>${title}</h2><button class="round" type="button" aria-label="Закрыть" id="close">✕</button></div>${content}<p role="alert" class="error"></p><button class="primary" type="submit">${button}</button></form>`
  on('close',()=>modal.close())
  modal.querySelector('form').onsubmit=async ev=>{
    ev.preventDefault()
    const form=ev.currentTarget
    try{if(await submit(Object.fromEntries(new FormData(form)))!==false)modal.close()}
    catch(e){form.querySelector('.error').textContent=e.message}
  }
  modal.showModal()
}
const field=(label,key,value='',type='text',extra='')=>`<label class="stack">${label}<input type="${type}" name="${key}" maxlength="140" value="${esc(value)}" ${extra}></label>`
const info=e=>`<div class="grow"><b>${esc(e.title)}</b><small>${[e.start+'–'+e.end,e.room,e.teacher,e.weekly?'Каждую неделю':''].filter(Boolean).map(esc).join(' · ')}</small></div>`
const conflict=e=>{
  const dates=new Set([e.date])
  if(e.weekly)Object.keys(state.cache.days).filter(d=>d>=e.date&&new Date(d).getUTCDay()===new Date(e.date).getUTCDay()).forEach(d=>dates.add(d))
  const other=[...Array.from(dates).flatMap(d=>dayEvents(state,d)),...state.events].find(x=>x.id!==e.id&&overlaps(e,x))
  return !other||confirm(`Пересечение с занятием «${other.title}» (${other.start}–${other.end}). Сохранить оба?`)
}
function edit(id){
  const existing=state.events.find(e=>e.id===id)
  const e=existing||{date,start:'13:30',end:'14:15',icon:'book'}
  const icons={book:'Книга',bio:'Природа',chem:'Химия',math:'Математика',globe:'Мир',food:'Еда',sport:'Спорт',laptop:'Компьютер',note:'Музыка',person:'Встреча',star:'Звезда'}
  dialog(existing?'Изменить занятие':'Новое занятие',field('Название','title',e.title,'text','required')+field('Дата','date',e.date,'date','required')+`<div class="row">${field('Начало','start',e.start,'time','required')}${field('Конец','end',e.end,'time','required')}</div>`+
    field('Преподаватель','teacher',e.teacher)+field('Кабинет или место','room',e.room)+
    `<label>Значок<select name="icon">${Object.entries(icons).map(([v,name])=>`<option value="${v}" ${v===e.icon?'selected':''}>${name}</option>`).join('')}</select></label><label class="row">Повторять еженедельно<input type="checkbox" name="weekly" ${e.weekly?'checked':''}></label>${existing?'<button class="danger" id="remove" type="button">Удалить занятие</button>':''}`,values=>{
      if(!values.title.trim()||values.start>=values.end)throw Error('Укажите название и время окончания позже начала.')
      const item={...values,title:values.title.trim(),weekly:!!values.weekly,id:id||'m-'+crypto.randomUUID(),manual:true,changed:false,cancelled:false,profile:false,type:'manual',source:'Личное',updatedAt:Date.now()}
      if(!conflict(item))return false
      state.events=state.events.filter(x=>x.id!==id).concat(item);date=item.date;save();eventsPage()
    })
  if(existing)on('remove',()=>{
    if(!confirm(existing.weekly?'Удалить всю серию занятий?':'Удалить занятие?'))return
    state.events=state.events.map(item=>item.id===id?{...item,deleted:true,updatedAt:Date.now()}:item);save();eventsPage();modal.close()
  })
}
function eventsPage(){
  const personal=state.events.filter(e=>!e.deleted).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))
  const school=dayEvents(state,date).filter(e=>!e.manual&&e.type!=='consultation')
  const options=(state.cache.days[date]||[]).filter(e=>e.type==='consultation'&&!e.cancelled)
  const cards=(list,action,empty)=>list.length?list.map((e,i)=>`<div class="row entry">${info(e)}${action(e,i)}</div>`).join(''):`<p class="muted">${empty}</p>`
  $('#events').innerHTML=`<div class="row"><h1>Занятия</h1><button id="add" class="primary">${icon('plus',18)} Добавить</button></div>
  <section class="section panel stack"><h2>Мои занятия</h2>${cards(personal,(e,i)=>`<button data-edit="${i}" aria-label="Изменить">${icon('edit',18)}</button>`.replace('>',` title="${e.date}">`),'Здесь появятся ваши разовые и еженедельные занятия.')}</section>
  <div class="row section"><h2>Школа</h2><input aria-label="Дата занятий" id="school-date" type="date" value="${date}"></div>
  <section class="panel section stack"><h3>Консультации</h3>${cards(options,(e,i)=>`<button data-consult="${i}">${state.overrides[e.id]?.selected?'Убрать':'Добавить'}</button>`,'На эту дату нет доступных консультаций.')}</section>
  <section class="section panel stack"><h3>Уроки и встречи</h3>${cards(school,(e,i)=>e.cancelled&&!e.personalCancelled?'<small>Отменено</small>':`<button data-rule="${i}">${e.personalCancelled?'Вернуть':'Отменить'}</button>`,state.cache.days[date]?'Нет занятий':'Нет опубликованных данных на эту дату.')}</section>`
  document.querySelectorAll('[data-edit]').forEach((el,i)=>{const small=el.previousElementSibling.querySelector('small');small.textContent=personal[i].date.split('-').reverse().join('.')+' · '+small.textContent})
  on('add',()=>edit())
  $('#school-date').onchange=e=>{if(e.target.value){date=e.target.value;eventsPage()}}
  $('#events').onclick=ev=>{
    const b=ev.target.closest('button')?.dataset
    if(!b)return
    if('edit' in b)return edit(personal[b.edit].id)
    const consultation='consult' in b,e=consultation?options[b.consult]:school[b.rule]
    if(!e)return
    const selected=consultation&&!state.overrides[e.id]?.selected
    if(selected&&!conflict(e))return
    state.overrides[e.id]={selected,cancelled:!consultation&&!e.personalCancelled,updatedAt:Date.now()}
    save();eventsPage()
  }
}
function configure(){
  const s=state.settings
  dialog('Подключение',`<p class="muted">Вставьте личный код или данные из Scriptable. Если есть файл LessonFlow.json, откройте его в «Настройки» → «Импорт из Файлов».</p>
    <textarea name="code" rows="3" placeholder="Код подключения" aria-label="Код подключения" autocapitalize="off" spellcheck="false"></textarea>
    <details><summary>Источник и группы</summary><div class="stack">${field('Ссылка на таблицу','source',s.source)}${field('Класс','grade',s.grade)}${field('Профильная биология · фамилия','biology',s.biology)}${field('Английский · фамилия','english',s.english)}</div></details>`,async v=>{
    let {source,grade,biology,english}=v
    if(v.code.trim().startsWith('{'))return accept(v.code)
    if(v.code.trim()){
      const [tag,id,g,b,en]=v.code.trim().split(/\s*\|\s*/)
      if(tag!=='LF1'||!/^[\w-]{15,150}$/.test(id)||!g||!b||!en)throw Error('Скопируйте код целиком, начиная с LF1.')
      source='https://docs.google.com/spreadsheets/d/'+id+'/edit';grade=g;biology=b;english=en
    }
    source=source.trim();sheetURL(source)
    if(!/\d/.test(grade)||!biology.trim()||!english.trim())throw Error('Укажите класс и обе фамилии.')
    const before=signature(),settings={...s,source,grade,biology,english,updatedAt:Date.now()}
    const next={...state,settings,cache:defaults().cache}
    serialize(next)
    if(s.source&&JSON.stringify({source,grade,biology,english})!==before&&!confirm('Заменить источник или группы? Останутся личные занятия. Сохраните JSON, если нужна копия старой недели.'))return false
    if(JSON.stringify({source,grade,biology,english})===before)next.cache=state.cache
    state=next;warning='';save();navigate('settings');sync(true)
  },'Подключить')
}
function download(text,name,mime){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:mime}))
  a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function scriptText(){
  const url=location.origin+location.pathname
  const result=await fetch('./LessonFlow.js')
  const template=await result.text()
  if(!result.ok||!template.startsWith('// Variables')||!template.includes('const PRIVATE_CONFIG=null;'))throw Error('Не удалось получить скрипт. Обновите приложение.')
  const privateData=JSON.parse(signature())
  return template.replace('const APP_URL="";',()=>`const APP_URL=${JSON.stringify(url)};`)
    .replace('const PRIVATE_CONFIG=null;',()=>`const PRIVATE_CONFIG=${JSON.stringify(privateData)};`)
}
function accept(text){
  const incoming=deserialize(text.trim())
  const combined=merge(state,incoming)
  const removed=state.events.filter(e=>!e.deleted&&combined.events.some(y=>y.id===e.id&&y.deleted)).length
  if(!confirm(`Применить более свежие данные? Личных занятий после объединения — ${combined.events.filter(e=>!e.deleted).length}. Будет удалено по отметкам другого устройства — ${removed}. Импортируйте только собственные данные.`))return false
  state=combined;warning='';lastTry=Date.now();save();navigate('today');toast('Данные объединены')
}
const notifications={ten:'За 10 минут',five:'За 5 минут',start:'В начале',end:'В конце',changes:'При изменении расписания'}
const demos={active:'Урок',before:'До начала',early:'До 08:00',break:'Перемена',gap:'Окно',breakfast:'Завтрак',lunch:'Обед',done:'После занятий',weekend:'Выходной',unknown:'Нет данных'}
const toggle=(key,name,value)=>`<label class="row">${name}<input type="checkbox" data-key="${key}" ${value?'checked':''}></label>`
function settingsPage(){
  const s=state.settings,t=s[device]
  const color=(key,label,value)=>`<label class="row">${label}<input type="color" data-color="${key}" value="${value}"></label>`
  $('#settings').innerHTML=`<h1>Настройки</h1>
   <section class="section panel stack"><div class="row"><h2>${esc(s.grade)||'Расписание'}</h2><button id="configure">${s.source?'Изменить':'Подключить'}</button></div>
   ${s.source?`<p>${esc(s.biology)} · ${esc(s.english)}</p>`:''}
   <p class="muted" id="connection">${esc(connection())}</p>
   ${s.source?`<button id="resync">${icon('refresh',18)} Проверить таблицу</button>`:''}
   <button id="paste">Вставить данные из Scriptable</button>
   <button id="import">Импорт из «Файлов» · JSON / XLSX</button>
   <input type="file" id="incoming" accept=".json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
   </section>
   <section class="section panel stack">
   <h2>Виджет Scriptable</h2>
   <p class="muted">Установите <a href="https://scriptable.app/" rel="noreferrer" target="_blank">Scriptable</a>. Сохраните скрипт в iCloud Drive → Scriptable и запустите LessonFlow. Для ручной установки скопируйте код и вставьте в новый скрипт с этим именем.</p>
   <button id="script">Скачать LessonFlow.js · 1.0.1</button><button id="copy">Скопировать скрипт</button>
   <button id="send" class="primary">Передать в Scriptable ${icon('arrow',18)}</button>
   <p class="muted">Передаются настройки и личные занятия. Чтобы вернуть расписание, выберите «Скопировать для PWA» в скрипте и вставьте данные здесь. Для больших объёмов используйте JSON.</p>
   </section>
   <details class="section panel" id="look"><summary>Оформление и макет виджета</summary>
   <div class="stack"><select aria-label="Устройство" id="device"><option value="iphone">iPhone</option><option value="ipad">iPad</option></select>
   <div class="demo"><small>Демо · вымышленные занятия</small><div id="mock"></div></div>
   <select aria-label="Сценарий" id="demoKind">${Object.entries(demos).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select>
   <input type="range" min="0" max="100" value="47" id="demoRange" aria-label="Прогресс">
   ${color('background','Фон',t.background)}${color('accent','Акцент',t.accent)}
   ${['До 50%','50–80%','80–95%','Последние 5%'].map((l,i)=>color(i,l,t.colors[i])).join('')}
   ${toggle('glass','Эффект стекла',t.glass)}${toggle('reduced','Уменьшить движение',t.reduced)}
   </div></details>
   <details class="section panel"><summary>Уведомления</summary><div class="stack">
   ${Object.entries(notifications).map(([k,l])=>toggle(k,l,s.notifications[k])).join('')}
   <small>Передайте настройки в Scriptable, запустите скрипт и разрешите уведомления. О заменах сообщаем после получения данных.</small>
   <button id="send2">Передать настройки</button></div></details>
   <details class="section panel"><summary>Данные и приложение</summary><div class="stack">
   <button id="backup">Экспорт JSON</button>
   <button id="update">Проверить обновления приложения</button>
   <button class="danger" id="reset">Сбросить оформление и уведомления</button>
   <p class="muted">Оба устройства используют московское время. Проверяем расписание каждые 8 минут на открытом экране. iCloud синхронизирует данные скрипта. Веб-приложение хранит свою копию.</p>
   </div></details>`
  on('configure',configure)
  if(s.source)on('resync',()=>sync(true))
  on('paste',()=>dialog('Из Scriptable','<textarea name="data" rows="5" aria-label="Данные" placeholder="Вставьте скопированный JSON" required spellcheck="false"></textarea>',v=>accept(v.data),'Объединить'))
  on('import',()=>$('#incoming').click())
  $('#incoming').onchange=async e=>{
    const f=e.target.files[0];if(!f)return
    try{
      if(f.size>8388608)throw Error('Файл больше 8 МБ.')
      if(/\.xlsx$/i.test(f.name)){
        if(!state.settings.source)throw Error('Сначала подключите профиль.')
        const cache=fromFile(state,new Uint8Array(await f.arrayBuffer()))
        serialize({...state,cache});state.cache=cache;warning='Загружено из XLSX. Проверьте дату файла.';save();navigate('today')
      }else accept(await f.text())
    }catch(err){alert(err.message)}
    e.target.value=''
  }
  on('backup',()=>download(serialize(state),'LessonFlow.json','application/json'))
  const send=()=>{try{location.href=bridge(state)}catch(e){alert(e.message)}}
  on('send',send);on('send2',send)
  on('script',async()=>{try{download(await scriptText(),'LessonFlow.js','application/octet-stream')}catch(e){alert(e.message)}})
  on('copy',async()=>{try{
    if(window.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/plain':scriptText().then(x=>new Blob([x],{type:'text/plain'}))})])
    else await navigator.clipboard.writeText(await scriptText())
    toast('Скрипт скопирован')
  }catch{toast('Не удалось скопировать. Скачайте файл скрипта.') }})
  const mock=()=>{$('#mock').innerHTML=preview(state.settings[device],$('#demoKind').value,+$('#demoRange').value/100)}
  $('#device').value=device
  $('#device').onchange=e=>{device=e.target.value;settingsPage();$('#look').open=true}
  $('#demoKind').onchange=$('#demoRange').oninput=mock;mock()
  function themeEdit(input){
    const t=state.settings[device],{key,color}=input.dataset
    if(key)t[key]=input.checked
    else if(/^\d$/.test(color))t.colors[+color]=input.value
    else t[color]=input.value
    t.updatedAt=Date.now();applyTheme(state.settings[currentDevice]);mock()
  }
  for(const input of document.querySelectorAll('#look [data-color],#look [data-key]')){
    input.oninput=()=>themeEdit(input)
    input.onchange=()=>{themeEdit(input);save()}
  }
  for(const input of document.querySelectorAll('#settings details:not(#look) [data-key]')){
    input.onchange=()=>{state.settings.notifications[input.dataset.key]=input.checked;state.settings.updatedAt=Date.now();save()}
  }
  on('reset',()=>{
    if(!confirm('Сбросить оформление обоих устройств и отключить уведомления? Профиль и занятия сохранятся.'))return
    const base=defaults().settings
    base.updatedAt=base.iphone.updatedAt=base.ipad.updatedAt=Date.now()
    state.settings={...base,...JSON.parse(signature())};save();settingsPage()
  })
  on('update',async()=>{
    try{const r=await navigator.serviceWorker.getRegistration();await r.update();toast(r.installing?'Обновление загружается. Откройте приложение заново.':'Проверка выполнена')}
    catch{toast('Не удалось проверить обновления. Проверьте интернет.')}
  })
}
async function boot(){
  try{
    db=await connect()
    const saved=await readDB('state')
    if(saved)try{state=deserialize(saved)}catch{
      storageError='Основная копия повреждена. Восстановлены резервные данные.'
      state=deserialize(await readDB('backup'))
    }
  }catch{storageError='Нет доступа к локальным данным. Импортируйте резервный JSON.'}
  init({navigate,refresh:()=>sync(true),setup:configure})
  tick()
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('./lesson-cache.js',{updateViaCache:'none'}).catch(()=>{swWarning='Офлайн-запуск недоступен. Проверьте сеть.';syncStatus()})
  }else swWarning='Этот браузер не поддерживает офлайн-запуск.'
  let timer
  function loop(){
    clearTimeout(timer)
    if(document.hidden)return
    if(tab==='today')tick()
    if(Date.now()-lastTry>=480000&&state.settings.source&&navigator.onLine&&!loading)sync()
    timer=setTimeout(loop,1010-Date.now()%1000)
  }
  document.addEventListener('visibilitychange',()=>{loop();if(!document.hidden){sync();if(tab==='today')tick()}})
  window.addEventListener('online',()=>sync(true));window.addEventListener('offline',syncStatus)
  window.addEventListener('pageshow',()=>sync())
  loop()
}
boot()