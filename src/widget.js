import { today, plusDays, timestamp, dayEvents, statusAt, formatTimer } from './core.js'

// Scriptable · medium Home Screen widget. All times entering WidgetDate are absolute.
function lfWidgetColor(hex, alpha=1) {
  return new Color(hex, alpha)
}
function lfWidgetMix(a,b,t){
  const rgb = [1,3,5].map(i=>{
    const v = parseInt(a.slice(i,i+2),16)*(1-t) + parseInt(b.slice(i,i+2),16)*t
    return Math.round(v).toString(16).padStart(2,'0')
  })
  return '#'+rgb.join('')
}
function lfWidgetText(host,value,size,color,bold=false,lines=1) {
  const item=host.addText(String(value).replace(/\s+/g,' ').trim())
  item.font=bold?Font.semiboldSystemFont(size):Font.systemFont(size)
  item.textColor=lfWidgetColor(color)
  item.lineLimit=lines
  item.minimumScaleFactor=.73
  return item
}
function lfWidgetRow(host) {
  const stack=host.addStack()
  stack.centerAlignContent()
  return stack
}
function lfWidgetMark(host,symbol,hex) {
  const tile=lfWidgetRow(host)
  tile.size=new Size(32,32)
  tile.backgroundColor=lfWidgetColor(hex,.15)
  tile.cornerRadius=11
  let glyph
  try { glyph=SFSymbol.named(symbol) } catch (_) {}
  if (!glyph) glyph=SFSymbol.named('book')
  tile.addSpacer()
  const mark=tile.addImage(glyph.image)
  mark.tintColor=lfWidgetColor(hex)
  mark.imageSize=new Size(19,19)
  mark.applyFittingContentMode()
  tile.addSpacer()
  host.addSpacer(9)
}
function lfWidgetProgress(host,progress,hex,fg) {
  const p=Math.max(0,Math.min(1,progress||0))
  const track=lfWidgetColor(fg,.14), color=lfWidgetColor(hex)
  if (typeof host.addProgress==='function') {
    try {
      const line=host.addProgress(100*p,{style:'linear',progressColor:color,trackColor:track,thickness:5})
      line.size=new Size(0,5)
      return
    } catch (_) {}
  }
  const draw=new DrawContext()
  draw.size=new Size(360,6)
  draw.opaque=false
  draw.respectScreenScale=true
  draw.setFillColor(track)
  draw.fillRect(new Rect(0,0,360,6))
  if (p>0) {
    draw.setFillColor(color)
    draw.fillRect(new Rect(0,0,360*p,6))
    if(p>.02) {
      draw.setFillColor(lfWidgetColor('#FFFFFF',.27))
      draw.fillEllipse(new Rect(360*p-6,0,6,6))
    }
  }
  const frame=host.addStack()
  frame.size=new Size(0,6)
  const line=frame.addImage(draw.getImage())
  line.resizable=true
  line.cornerRadius=2.5
  line.applyFittingContentMode()
}

function lfWidgetSymbol(e) {
  const icons={book:'book',bio:'leaf',chem:'testtube.2',math:'function',globe:'globe',food:'fork.knife',cup:'cup.and.saucer',sport:'figure.walk',laptop:'laptopcomputer',note:'pencil',clock:'clock',person:'person',star:'star'}
  if(e.manual)return Object.prototype.hasOwnProperty.call(icons,e.icon)?icons[e.icon]:'star'
  if(e.type==='breakfast')return icons.cup
  if(e.type==='lunch')return icons.food
  if(e.type==='meeting')return 'person.2'
  if(e.type==='consultation')return 'bubble.left.and.bubble.right'
  const symbols=[[/биолог/i,'leaf'],[/хими/i,'testtube.2'],[/физик/i,'atom'],[/алгебр|математ/i,'function'],[/геометр/i,'triangle'],[/спорт|физкульт/i,'figure.walk'],[/истори/i,'building.columns'],[/англ|язык/i,'character.bubble'],[/географ/i,'globe'],[/информ/i,'laptopcomputer'],[/музык/i,'music.note']]
  const pair=symbols.find(([re])=>re.test(e.title))
  return pair?pair[1]:'book'
}

function lfWidgetRefresh(state,now,s) {
  const day=today(now)
  const times=[now+7*60000,timestamp(plusDays(day,1),'00:00'),timestamp(day,'08:00'),s.end]
  if(s.end>=now+3600000)times.push(s.end-3599000)
  if(s.end>now&&s.start>0){
    for(const fraction of [.5,.8,.95])times.push(Math.ceil(s.start+(s.end-s.start)*fraction))
  }
  for(const e of dayEvents(state,day)){
    if(!e.cancelled&&!e.personalCancelled)times.push(timestamp(day,e.start),timestamp(day,e.end))
  }
  return new Date(Math.min(...times.filter(t=>t>now)))
}
function lfWidgetClock(host,s,now,fg) {
  // A relative date displays hours and minutes in the system locale.
  // Timer style is absolute-distance and can tick upward past zero.
  // The actual interval is always printed next to it, even when iOS defers refresh.
  const long=s.end-now>=3600000
  if(typeof host.addDate==='function') {
    const clock=host.addDate(new Date(s.end))
    if(long&&typeof clock.applyRelativeStyle==='function')clock.applyRelativeStyle()
    else if(typeof clock.applyTimerStyle==='function')clock.applyTimerStyle()
    else if(typeof clock.applyRelativeStyle==='function')clock.applyRelativeStyle()
    clock.font=Font.semiboldMonospacedSystemFont(long?25:35)
    clock.textColor=lfWidgetColor(fg)
    clock.minimumScaleFactor=.57
    clock.lineLimit=1
  }else{
    lfWidgetText(host,formatTimer(s.remaining),long?23:33,fg,true)
  }
}

export async function renderWidget(state,now,theme,appUrl,warningString='') {
  now=+now
  const s=statusAt(state,now)
  const w=new ListWidget()
  w.setPadding(10,14,10,14)
  w.refreshAfterDate=lfWidgetRefresh(state,now,s)
  if(typeof appUrl==='string'&&appUrl.startsWith('https://'))w.url=appUrl
  else if(typeof URLScheme!=='undefined'&&typeof URLScheme.forRunningScript==='function')w.url=URLScheme.forRunningScript()
  const background=theme.background
  const luminance=hex=>{
    const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4))
    return .2126*r+.7152*g+.0722*b
  }
  const light=luminance(background)>.179
  const fg=light?'#000000':'#FFFFFF'
  function contrast(a,b){
    const x=luminance(a)+.05,y=luminance(b)+.05
    return Math.max(x/y,y/x)
  }
  const shade=(hex,t)=>{
    const tint=lfWidgetMix(background,hex,t)
    return contrast(fg,tint)>6?tint:background
  }
  const edge=shade(theme.accent,.20)
  const visible=(hex,min=4.5)=>{
    for(let i=0;i<10;i++){
      const c=i?lfWidgetMix(hex,fg,i/10):hex
      if(contrast(c,edge)>=min&&contrast(c,background)>=min)return c
    }
    return fg
  }
  const muted=visible(lfWidgetMix(fg,background,.24))
  const accent=visible(lfWidgetMix(theme.accent,fg,.21))
  const warn=visible(light?'#673704':'#FFD196')
  w.backgroundColor=lfWidgetColor(background)
  if(theme.glass){
    const gradient=new LinearGradient()
    gradient.colors=[lfWidgetColor(edge),lfWidgetColor(shade(fg,.045)),lfWidgetColor(background)]
    gradient.locations=[0,.58,1]
    gradient.startPoint=new Point(0,0)
    gradient.endPoint=new Point(1,.85)
    w.backgroundGradient=gradient
  }
  const stale=state.cache.syncedAt&&now-state.cache.syncedAt>15*60000
  const warning=(warningString||stale)? (state.cache.syncedAt?'Данные могут устареть':'Нет связи с таблицей'):''
  const empty={done:['checkmark.circle','Уроки закончились'],weekend:['sun.max','Выходной'],unknown:['calendar','Расписание пока не опубликовано']}[s.kind]
  if(empty){
    w.addSpacer()
    const row=lfWidgetRow(w)
    lfWidgetMark(row,empty[0],accent)
    lfWidgetText(row,empty[1],20,fg,true,2)
    if(warning){
      w.addSpacer(8)
      lfWidgetText(w,warning,11,warn)
    }
    w.addSpacer()
    return w
  }
  const gap=s.kind==='break'||s.kind==='gap'
  const event=s.current
  const heading=gap?(s.kind==='break'?'Перемена':'Окно'):event.title
  const icon=gap?(s.kind==='break'?'cup.and.saucer':'clock'):lfWidgetSymbol(event)
  const top=lfWidgetRow(w)
  lfWidgetMark(top,icon,accent)
  const info=top.addStack()
  info.layoutVertically()
  lfWidgetText(info,heading,17,fg,true)
  const meta=gap?Math.round((s.end-s.start)/60000)+' мин':[event.manual?'Личное':'',event.teacher].filter(Boolean).join(' · ')
  if(meta)lfWidgetText(info,meta,11,muted)
  top.addSpacer()
  if(event&&event.room){
    top.addSpacer(5)
    const badge=lfWidgetRow(top)
    badge.setPadding(5,8,5,8)
    badge.cornerRadius=9
    badge.backgroundColor=lfWidgetColor(theme.accent,.14)
    const room=event.room
    if(room.length>8)badge.size=new Size(90,31)
    lfWidgetText(badge,room,room.length>8?11:15,accent,true,room.length>8?2:1)
  }
  w.addSpacer()
  const main=lfWidgetRow(w)
  if(s.kind==='early')lfWidgetText(main,event.start,34,fg,true)
  else lfWidgetClock(main,s,now,fg)
  main.addSpacer(8)
  const details=main.addStack()
  details.layoutVertically()
  function detail(value,color,bold=false) {
    const row=lfWidgetRow(details)
    row.addSpacer()
    lfWidgetText(row,value,11,color,bold)
  }
  const caption=s.kind==='early'?'Первое занятие':s.kind==='before'?'Начало':gap?'До занятия':event.type==='breakfast'||event.type==='lunch'?'Перерыв':'Занятие'
  detail(caption,muted)
  if(s.kind!=='early')detail(gap?new Date(s.start+10800000).toISOString().slice(11,16)+'–'+s.next.start:event.start+'–'+event.end,fg,true)
  else detail('до '+event.end,fg,true)
  if(warning)detail(warning,warn)
  else if(s.kind!=='early')detail('На '+new Date(now+10800000).toISOString().slice(11,16)+' МСК',muted)
  if(s.end>now){
    w.addSpacer(3)
    const p=s.progress
    lfWidgetProgress(w,p,visible(theme.colors[p<.5?0:p<.8?1:p<.95?2:3],2),fg)
  }
  if(s.next){
    w.addSpacer()
    const next=s.next
    const row=lfWidgetRow(w)
    lfWidgetText(row,'→',15,accent,true)
    row.addSpacer(6)
    const body=row.addStack()
    body.layoutVertically()
    lfWidgetText(body,next.title,13,fg,true)
    if(next.teacher)lfWidgetText(body,next.teacher,10,muted)
    row.addSpacer()
    row.addSpacer(6)
    const tail=row.addStack()
    tail.layoutVertically()
    const time=lfWidgetRow(tail)
    time.addSpacer()
    lfWidgetText(time,next.start,13,fg,true)
    if(next.room) {
      const room=lfWidgetRow(tail)
      room.addSpacer()
      lfWidgetText(room,next.room,11,accent,true)
    }
  }else w.addSpacer()
  return w
}

// Notification identifiers are scoped to this project. Never clear all Scriptable notifications.
function lfWidgetDigest(value) {
  const s=JSON.stringify(value)
  let a=2166136261,b=5381
  for(let i=0;i<s.length;i++){
    a=Math.imul(a^s.charCodeAt(i),16777619)
    b=Math.imul(b,33)^s.charCodeAt(i)
  }
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36)
}
async function lfWidgetSchedule(plan,url,changes) {
  const owner='lessonflow.reminders.v1'
  const pending=await Notification.allPending()
  const mine=pending.filter(n=>String(n.identifier).startsWith(owner+'.')&&n.userInfo&&n.userInfo.owner===owner)
  const foreign=new Set(pending.filter(n=>!mine.includes(n)).map(n=>n.identifier))
  const desired=new Map()
  // Keep the nearest reminders and leave room for other scripts.
  const limit=Math.min(48,Math.max(0,60-foreign.size))
  for(const item of plan.sort((a,b)=>a.at-b.at)){
    if(desired.size>=limit)break
    const id=owner+'.'+lfWidgetDigest(item.key)
    if(!foreign.has(id))desired.set(id,item)
  }
  const stale=mine.filter(n=>!desired.has(n.identifier)&&!(changes&&n.userInfo.change)).map(n=>n.identifier)
  if(stale.length)await Notification.removePending(stale)
  const sent=[]
  const link=typeof url==='string'&&url.startsWith('https://')?url:''
  for(const [id,item] of desired) {
    const sig=lfWidgetDigest([item.at,item.title,item.body,link])
    if(item.change)sent.push(item.change)
    if(mine.some(n=>n.identifier===id&&n.userInfo.sig===sig))continue
    const n=new Notification()
    n.identifier=id
    n.threadIdentifier=owner
    n.userInfo={owner,sig,change:Boolean(item.change)}
    n.title=item.title
    n.body=item.body
    n.sound='default'
    if(!item.change)n.setTriggerDate(new Date(item.at))
    if(link)n.openURL=link
    await n.schedule()
  }
  return sent
}

// Only small digests of the last announced changes are persisted on this device.
function lfWidgetReadMemo(){
  try {
    const fm=FileManager.local()
    const path=fm.joinPath(fm.libraryDirectory(),'lessonflow.alerts.v1.json')
    let memo={}
    if(fm.fileExists(path)){
      try {
        const data=JSON.parse(fm.readString(path))
        if(data&&typeof data==='object'&&!Array.isArray(data))memo=data
      }catch(_){}
    }
    return {memo,write:data=>fm.writeString(path,JSON.stringify(data))}
  }catch(_){return {memo:{},write:()=>{}}}
}
function lfWidgetDiff(previous,current,date,now){
  // Use today's selection for both snapshots. A personal cancellation or a
  // newly selected consultation is not a change to the school timetable.
  const snapshot=state=>dayEvents(state,date)
    .filter(e=>!e.manual&&!e.cancelled&&!e.personalCancelled&&!e.deleted)
    .map(e=>[e.start,e.end,e.title,e.room,e.teacher])
    .map(fields=>JSON.stringify(fields)).sort()
  const a=snapshot(previous),b=snapshot(current)
  if(JSON.stringify(a)===JSON.stringify(b))return null
  const added=b.filter(x=>!a.includes(x)).map(x=>JSON.parse(x))
  const removed=a.filter(x=>!b.includes(x)).map(x=>JSON.parse(x))
  const item=added[0]||removed[0]
  if(!item)return null
  const label=date===today(now)?'Сегодня':date===plusDays(today(now),1)?'Завтра':date.slice(8)+'.'+date.slice(5,7)
  const hint=added.length?[item[0]+'–'+item[1],item[2],item[3],item[4]].filter(Boolean).join(' · '):'Отменено · '+item[0]+' · '+item[2]
  return {key:['change',date],change:[date,lfWidgetDigest([current.cache.source,b])],at:now,title:label+' · Изменение расписания',body:hint}
}

export async function notify(oldState,newState,now,appUrl='') {
  now=+now
  const options=newState.settings.notifications
  const start=today(now)
  const enabled=options.ten||options.five||options.start||options.end
  const previous=oldState&&oldState.cache
  const compare=options.changes&&previous&&previous.syncedAt&&previous.source===newState.cache.source
  const saved=lfWidgetReadMemo()
  const plan=[]
  const dates=new Set(Object.keys(newState.cache.days).filter(d=>d>=start))
  // Also cover user events beyond published school weeks.
  if(enabled){
    for(let i=0;i<14;i++)dates.add(plusDays(start,i))
    for(const e of newState.events)if(!e.deleted&&e.date>=start)dates.add(e.date)
  }
  for(const date of dates) {
    if(compare&&newState.cache.days[date]&&(previous.days[date]||date===plusDays(start,1))){
      const diff=lfWidgetDiff({...newState,cache:previous},newState,date,now)
      if(diff&&saved.memo[date]!==diff.change[1])plan.push(diff)
    }
    if(!enabled)continue
    for(const event of dayEvents(newState,date)){
      if(event.cancelled||event.personalCancelled||event.deleted)continue
      const begin=timestamp(date,event.start),end=timestamp(date,event.end)
      const triggers=[['ten',begin-600000,'Через 10 мин'],['five',begin-300000,'Через 5 мин'],['start',begin,'Начало'],['end',end,'Окончание']]
      for(const [key,at,prefix] of triggers){
        if(!options[key]||at<=now)continue
        const title=prefix+' · '+event.title
        const body=[event.start+'–'+event.end,event.room,event.teacher].filter(Boolean).join(' · ')
        plan.push({key:[date,event.id,key],title,body,at})
      }
    }
  }
  const sent=await lfWidgetSchedule(plan,appUrl,options.changes)
  if(sent.length){
    const memo={}
    for(const date of Object.keys(saved.memo))if(date>=start&&/^\d{4}-\d{2}-\d{2}$/.test(date))memo[date]=saved.memo[date]
    for(const [date,hash] of sent)memo[date]=hash
    saved.write(memo)
  }
}
