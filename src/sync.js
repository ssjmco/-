// Checksum detects accidental corruption, not authenticity. Import only trusted files.
function lfDigest(s) {
  let n = 2166136261
  for (let i=0;i<s.length;i++) n=Math.imul(n^s.charCodeAt(i),16777619)
  return (n>>>0).toString(16)
}
function lfRequire(ok) {
  if(!ok) throw Error('Файл Lesson Flow повреждён или имеет неподдерживаемый формат.')
}
function lfParse(s) {
  lfRequire(typeof s==='string' && s.length<=3000000)
  return JSON.parse(s,(k,v)=>{
    lfRequire(k!=='__proto__' && k!=='prototype' && k!=='constructor')
    return v
  })
}
function lfPack(data) {
  const payload = JSON.stringify(data)
  lfRequire(payload.length<=2999800)
  return JSON.stringify({format:'LessonFlow',version:1,digest:lfDigest(payload),data})
}
function lfRead(s) {
  let x
  try{x=lfParse(s)}catch(_){lfRequire(false)}
  lfRequire(x && x.format==='LessonFlow' && x.version===1 && x.data && lfDigest(JSON.stringify(x.data))===x.digest)
  return x.data
}
function lfText(s,max=500) {
  return typeof s==='string' && s.length<=max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)
}
function lfStamp(n) {
  return Number.isSafeInteger(n) && n>=0 && n<=Date.now()+600000
}
function lfDate(s) {
  return typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s
}
function lfObj(o) { return o!=null && typeof o==='object' && !Array.isArray(o) }
function lfWebLink(s) {
  // Avoid credentials, ports, IPs, query strings, fragments, encoded separators and ambiguous paths.
  return lfText(s,400) && /^https:\/\/(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}(?:\/[a-zA-Z0-9_.~-]*)*$/.test(s) && !s.includes('..')
}
function lfTheme() {
  return {accent:'#9C8CFF',colors:['#45DB9D','#419FFF','#FFA846','#FF636B'],glass:true,reduced:false,background:'#0A0A0C',updatedAt:0}
}
function lfNoCache(){return {days:{},syncedAt:0,source:''}}
export function defaults() {
  return {
    version:1,updatedAt:0,
    settings:{source:'',grade:'',biology:'',english:'',updatedAt:0,
      notifications:{ten:false,five:false,start:false,end:false,changes:false},
      iphone:lfTheme(),ipad:lfTheme()},
    events:[],overrides:{},cache:lfNoCache()
  }
}
function lfSource(s) {
  return s==='' || (lfText(s,800) && /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{10,150}(?:[/?#][^\s\\]*)?$/.test(s))
}
function lfFlag(v){return typeof v==='boolean'}
function lfId(s){return lfText(s,320)&&s.length>0&&!(s in Object.prototype)&&s!=='prototype'}
function lfCheckEvent(e,manual) {
  const hour=s=>typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)
  lfRequire(lfObj(e) && lfId(e.id) && lfDate(e.date) && lfText(e.title,1000) && e.title.trim() &&
    hour(e.start) && hour(e.end) && e.start<e.end && e.manual===manual &&
    [e.teacher,e.room,e.source].every(v=>lfText(v,2000)) &&
    [e.profile,e.changed,e.cancelled,e.weekly].every(lfFlag) &&
    [e.deleted,e.personalCancelled].every(v=>v===undefined||lfFlag(v)) &&
    (e.updatedAt===undefined?!manual:lfStamp(e.updatedAt)) &&
    (e.icon===undefined||lfText(e.icon,120)) &&
    (e.change===undefined||lfText(e.change,120)) &&
    (manual?e.type==='manual':['lesson','consultation','breakfast','lunch','meeting'].includes(e.type)))
}
function lfValidate(x) {
  const hex=v=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)
  lfRequire(lfObj(x)&&x.version===1&&lfStamp(x.updatedAt)&&lfObj(x.settings)&&lfObj(x.cache)&&lfObj(x.overrides)&&Array.isArray(x.events))
  const s=x.settings, c=x.cache
  lfRequire(lfStamp(s.updatedAt)&&lfSource(s.source)&&[s.grade,s.biology,s.english].every(v=>lfText(v,160))&&lfObj(s.notifications))
  lfRequire(['five','ten','start','end','changes'].every(k=>lfFlag(s.notifications[k])))
  for(const t of [s.iphone,s.ipad]){
    lfRequire(lfObj(t)&&lfStamp(t.updatedAt)&&hex(t.background)&&hex(t.accent)&&Array.isArray(t.colors)&&
      t.colors.length===4&&t.colors.every(hex)&&lfFlag(t.reduced)&&lfFlag(t.glass))
  }
  lfRequire(x.events.length<=4000 && Object.keys(x.overrides).length<=12000)
  const ids=new Set()
  for(const e of x.events){lfCheckEvent(e,true); lfRequire(!ids.has(e.id)); ids.add(e.id)}
  for(const [id,v] of Object.entries(x.overrides)) {
    lfRequire(lfId(id)&&lfObj(v)&&lfStamp(v.updatedAt)&&lfFlag(v.cancelled)&&lfFlag(v.selected))
  }
  lfRequire(lfObj(c.days)&&lfSource(c.source)&&lfStamp(c.syncedAt)&&Object.keys(c.days).length<=730)
  for(const [d,events] of Object.entries(c.days)){
    lfRequire(lfDate(d)&&Array.isArray(events)&&events.length<=300&&c.source===s.source&&c.source!=='')
    for(const e of events){lfCheckEvent(e,false); lfRequire(e.date===d)}
  }
  return x
}
export function serialize(state){return lfPack(lfValidate(state))}
export function deserialize(text){return lfValidate(lfRead(text))}

// Merge per record. Missing items never mean deletion. A retained tombstone
// propagates only an explicit newer removal. Equal timestamps converge even
// when clients insert object properties in different order.
function lfLatest(a,b) {
  if(!a||!b) return a||b
  if(a.updatedAt!==b.updatedAt) return a.updatedAt>b.updatedAt?a:b
  if(!!a.deleted!==!!b.deleted) return a.deleted?b:a
  return JSON.stringify(a)>JSON.stringify(b)?a:b
}
function lfMatches(a,b){return ['source','grade','biology','english'].every(k=>a[k]===b[k])}
export function merge(a,b) {
  lfValidate(a);lfValidate(b)
  const base=({iphone,ipad,...other})=>other
  const settings={...lfLatest(base(a.settings),base(b.settings))}
  for(const device of ['iphone','ipad']) settings[device]=lfLatest(a.settings[device],b.settings[device])
  const overrides={...a.overrides}
  for(const [id,v] of Object.entries(b.overrides)) overrides[id]=lfLatest(overrides[id],v)
  const events=new Map()
  for(const e of a.events.concat(b.events)) events.set(e.id,lfLatest(events.get(e.id),e))
  let cache=lfNoCache()
  for(const item of [a,b].sort((x,y)=>x.cache.syncedAt-y.cache.syncedAt)) {
    const c=item.cache
    if(lfMatches(settings,item.settings)&&c.source===settings.source&&Object.keys(c.days).length) {
      cache={...c,days:{...cache.days,...c.days}}
    }
  }
  const combined={version:1,updatedAt:Math.max(a.updatedAt,b.updatedAt),settings,overrides,events:[...events.values()].sort((x,y)=>x.id===y.id?0:x.id<y.id?-1:1),cache}
  return lfValidate(lfParse(JSON.stringify(combined)))
}
export function personalState(state){return {...state,cache:lfNoCache()}}
export function validAppUrl(url){return lfWebLink(url)}
export function bridge(state,url) {
  const origin=url===undefined?location.origin+location.pathname:url
  if(!lfWebLink(origin))throw Error('Для связи с виджетом откройте приложение по HTTPS. Можно также передать файл JSON.')
  const link='scriptable:///run/LessonFlow?site='+encodeURIComponent(origin)+'&flow='+encodeURIComponent(serialize(personalState(state)))
  if(link.length>6000) throw Error('Для передачи большого расписания экспортируйте JSON в «Файлы». В LessonFlow выберите «Импорт из Файлов».')
  return link
}
