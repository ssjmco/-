function weekRange(title, schoolYear) {
  const match=title.toLowerCase().trim().match(/^(\d{1,2})\s*([а-яё]+)?\.?\s*[-–—]\s*(\d{1,2})\s*([а-яё]+)\.?$/)
  if(!match) return null
  const months=['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек']
  const month=s=>months.indexOf(s.slice(0,3).replace('мая','май'))
  const from=month(match[2]||match[4]), to=month(match[4])
  if(from<0||to<0) return null
  const start=Date.UTC(schoolYear+(from<8),from,+match[1])
  const end=Date.UTC(schoolYear+(to<8),to,+match[3])
  if (new Date(start).getUTCMonth()!==from||new Date(end).getUTCMonth()!==to||end<start||end-start>6*86400000) return null
  return [start,end]
}
function parseSlot(value) {
  const m=value.match(/(?:^|\s)([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-—–]\s*([01]?\d|2[0-3])[:.]([0-5]\d)(?:$|\s)/)
  if(!m)return null
  const start=m[1].padStart(2,'0')+':'+m[2],end=m[3].padStart(2,'0')+':'+m[4]
  return end>start ? {start,end} : null
}

const pDay = 86400000
function pText(cell) {
  return String(typeof cell==='string'?cell:cell&&cell.text||'').replace(/\u00a0/g,' ').trim()
}
const pDays=['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота']
const pGrade=/^(\d{1,2})\s*(?:класс|[а-яa-z]{1,3}(?:\s+класс)?)$/i
function pBlocks(sheet, grade, profile) {
  const rows=sheet.rows
  if(!Array.isArray(rows)||rows.length>3000) throw Error('Размер листа расписания изменился')
  const blocks={}
  let day=-1, layout
  const merges=new Map()
  for(const [r,c,b,d] of sheet.merges||[]) merges.set(r+':'+c,[b,d])
  for(let i=0;i<rows.length;i++){
    const row=rows[i]||[], values=row.map(pText)
    const match=values.join(' ').toLowerCase().match(/понедельник|вторник|среда|четверг|пятница|суббота|воскресенье/)
    if(match&&(/расписание/i.test(values.join(' '))||values.some(v=>v===match[0]||v.toLowerCase()===match[0]))) {
      day=pDays.indexOf(match[0]); layout=null
      continue
    }
    const group=values.findIndex(v=>pGrade.test(v)&&Number(v.match(pGrade)[1])===grade)
    if(group>=0){
      if(layout){layout=null; day=-1}
      const heads=(rows[i+1]||[]).map(pText)
      const prev=(rows[i-1]||[]).map(pText)
      let time=group-1
      while(time>=0 && !/^время/i.test(heads[time]||''))time--
      if(day<0||time<0) {layout=null;continue}
      const next=values.findIndex((v,j)=>j>group&&pGrade.test(v)&&v!==values[group])
      const limit=next>=0?next:Math.max(...rows.map(r=>r?r.length:0))
      let first=group,last=limit
      if(profile) {
        first=prev.findIndex((v,j)=>j>group&&j<limit&&/профил/i.test(v))
        if (first<0) {layout=null;continue}
        const span=merges.get((i-1)+':'+first)
        last=span?Math.min(limit,span[1]+1):limit
        for(let j=first+1;j<last;j++) if(/^(?:№|время)/i.test(heads[j]||'')){last=j;break}
      }
      layout={time,first,last}
      if(!blocks[day]) blocks[day]={items:[],holiday:false,slots:0}
      continue
    }
    if(!layout) continue
    const slot=parseSlot(values[layout.time]||'')
    if(!slot)continue
    const block=blocks[day]
    block.slots++
    const seen=new Set()
    for(let c=layout.first;c<layout.last;c++){
      const text=values[c]
      if (!text || seen.has(text) || /^[-—–]+$/.test(text)) continue
      seen.add(text)
      if(/^(?:каникулы|праздничный день|выходной|занятий нет|нет занятий)(?:$|[! .])/i.test(text)){
        block.holiday=true
        continue
      }
      const span=merges.get(i+':'+c)
      let end=slot.end
      if(span && span[0]>i){
        const last=parseSlot(pText((rows[span[0]]||[])[layout.time]))
        if(last&&last.end>end)end=last.end
      }
      block.items.push({...slot,end,text,red:!!(row[c].red||row[layout.time].red),strike:row[c].strike===true})
    }
  }
  return blocks
}

function pNorm(str) {
  return String(str||'').toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'')
}
function pCell(raw,settings,fromProfile) {
  const {text,red,strike}=raw
  if(text.length>1000)throw Error('Слишком длинная запись в расписании')
  const lines=text.split(/[\n\r]+/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean)
  const title=lines.shift().replace(/^(?:отмена|замена|перенос)\s*[:!–—-]\s*/i,'')
  const consultation=/консультац/i.test(title)
  const bio=/биолог/i.test(title)
  const profile=bio && !consultation && (/профил/i.test(title)||fromProfile&&!/практикум|спецкурс/i.test(title))
  if (fromProfile&&!profile) return
  if (/француз|кдж|смеш\.?|спецкурс|практикум|международный английск/i.test(title)) return
  if (!consultation&&!profile&&(/профил/i.test(title)||bio)) return
  const type=consultation?'consultation':/завтрак/i.test(title)?'breakfast':/обед/i.test(title)?'lunch':
    /куратор|ассамбле/i.test(title)?'meeting':'lesson'
  const details=lines.filter(x=>!/^(отмен|замена$|перен[оеё]|не будет|занятия нет)/i.test(x)).map(x=>x.replace(/^замена\s*[:–—-]?\s+/i,''))
  const roomIndex=details.findIndex(x=>/^(?:\d|[а-яa-zА-ЯA-Z]{1,3}[- ]?\d|каб[. 0-9]|кабинет|ауд[. 0-9]|зал(?:$| )|тз|сз|онлайн|библиотек|стадион|спорт|дистанц|актов|столова|корпус|zoom)/i.test(x))
  const split=roomIndex>=0?roomIndex:details.length>=2?details.length-1:details.length
  let teacher=details.slice(0,split).join(', '),room=details.slice(split).join(' ')
  if(/английск/i.test(title)){
    const selected=pNorm(String(settings.english||'').trim().split(/\s+/)[0])
    const teachers=teacher.split(/\s*[,;/]\s*/).filter(Boolean)
    const rooms=room.split(/\s*[,;/]\s*(?![^()]*\))/).filter(Boolean)
    const ix=teachers.findIndex(t=>pNorm(t.split(/\s+/)[0])===selected)
    if(!selected||ix<0)return
    teacher=teachers[ix]
    room=rooms.length===teachers.length?rooms[ix]:rooms.length===1?rooms[0]:''
  }
  const moving=/перен[оеё]с/i.test(text)
  const movedTime=moving&&text.match(/перен[оеё]с[а-яё]*\s+на\s+([01]?\d|2[0-3]):([0-5]\d)/i)
  const assigned=moving&&/перен[оеё]с[а-яё]*\s+с\s+/i.test(text)
  const replacement=/замен[аёе]/i.test(text)
  const cancelled=!!(strike||/отмен|не состоится|не будет|занятия нет/i.test(text)||moving&&!assigned&&!movedTime)
  let start=raw.start,end=raw.end
  if(movedTime&&!cancelled) {
    const mins=s=>60*Number(s.slice(0,2))+Number(s.slice(3))
    const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
    const newStart=60*Number(movedTime[1])+Number(movedTime[2])
    const newEnd=newStart+mins(end)-mins(start)
    if(newEnd<1440) { start=fmt(newStart);end=fmt(newEnd) }
  }
  const change=moving?'Перенос':cancelled?'Отмена':replacement?'Замена':red?'Изменено':null
  return {title,teacher,room,start,end,type,profile,source:fromProfile?'profile':'school',
    manual:false,weekly:false,cancelled,changed:!!change,...(change?{change}:{})}
}
function pIdKey(e) {
  const name=e.profile?'profile':e.type+':'+pNorm(e.title.replace(/отмен.*|замен.*|перен[оеё]с.*/i,''))
  let h=2166136261
  for(let i=0;i<name.length;i++)h=Math.imul(h^name.charCodeAt(i),16777619)
  return (h>>>0).toString(36)
}
function pPersonal(items,profileItems,settings,date) {
  const regular=items.map(x=>pCell(x,settings,false)).filter(Boolean)
  const weekly=regular.filter(e=>e.profile)
  const profile=weekly.length?weekly:profileItems.map(x=>pCell(x,settings,true)).filter(Boolean)
  const others=regular.filter(e=>!e.profile&&
    (e.type==='consultation'||!profile.some(p=>!p.cancelled&&p.start<e.end&&p.end>e.start)))
  const chosen=pNorm(String(settings.biology||'').trim().split(/\s+/)[0])
  const picked=profile.filter(p=>!profile.some(other=>other!==p&&other.start===p.start&&
    chosen&&pNorm(other.teacher).includes(chosen)&&!pNorm(p.teacher).includes(chosen)))
  const counters={}
  return [...others,...picked].sort((a,b)=>a.start.localeCompare(b.start)).map(e=>{
    const key=pIdKey(e)
    counters[key]=(counters[key]||0)+1
    return {...e,date,id:'s-'+date+'-'+key+'-'+counters[key]}
  })
}

export function parseSchedule(sheets,settings,now=Date.now()) {
  const local=new Date(now+10800000)
  const year=local.getUTCFullYear()-Number(local.getUTCMonth()<8)
  const stated=String(sheets.title||'').match(/(?:^|\D)(?:20)?(\d\d)\s*\/\s*(?:20)?(\d\d)(?:\D|$)/)
  if(stated&&Number(stated[1])+2000!==year) throw Error('Таблица относится к другому учебному году')
  const grade=Number((String(settings.grade).match(/\d+/)||[])[0])
  if(!grade||!settings.biology||!settings.english)throw Error('Сначала подключите личный профиль')
  const visible=sheets.filter(s=>!s.hidden)
  const profile=visible.find(s=>/профил/i.test(s.name)&&/практикум|8\s*[-–—]\s*9/i.test(s.name))
  if(!profile)throw Error('Не найдена вкладка профилей')
  const profiles=pBlocks(profile,grade,true)
  if(!Object.values(profiles).some(b=>b.slots)) throw Error('Не распознаны заголовки профилей')
  const days={}
  // Without a workbook title, full school weeks provide a year sanity check.
  const fullWeeks=visible.map(s=>weekRange(s.name,year)).filter(range=>range&&range[1]-range[0]===4*pDay)
  if(!stated&&fullWeeks.length&&!fullWeeks.some(range=>new Date(range[0]).getUTCDay()===1))
    throw Error('Проверьте учебный год таблицы')
  for(const sheet of visible){
    const range=weekRange(sheet.name,year)
    if(!range)continue
    const blocks=pBlocks(sheet,grade,false)
    for(let d=range[0];d<=range[1];d+=pDay){
      const iso=new Date(d).toISOString().slice(0,10)
      const day=new Date(d).getUTCDay()
      const block=blocks[day]
      if(!block||!block.slots)continue
      if(block.holiday){days[iso]=[];continue}
      if(!block.items.length||!profiles[day]||!profiles[day].slots)continue
      const events=pPersonal(block.items,profiles[day].items,settings,iso)
      if(events.length)days[iso]=events
    }
  }
  if(!Object.keys(days).length)throw Error('Нет опубликованных дней или изменилась структура таблицы')
  if(Object.values(days).every(row=>!row.length))Object.defineProperty(days,'schoolHolidays',{value:true})
  return days
}
