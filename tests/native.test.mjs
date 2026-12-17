import test from 'node:test'
import assert from 'node:assert/strict'
import { lfRun } from '../src/native.js'
import { defaults, serialize, deserialize } from '../src/sync.js'
import { refresh } from '../src/source.js'

async function scenario(opts={}) {
  const local=new Map(),notes=[],s=defaults()
  s.settings.source='https://docs.google.com/spreadsheets/d/example0000000000/edit'
  s.settings.grade='8'
  s.settings.biology='Первая'
  s.settings.english='Вторая'
  s.cache={source:s.settings.source,syncedAt:Date.parse('2025-01-13T10:00:00Z'),days:{'2025-01-13':[]}}
  const before=serialize(s)
  local.set('/test/LessonFlow/state.json',before)
  local.set('/test/LessonFlow/reserve.json',before)
  const fm={
    libraryDirectory:()=>'/test',joinPath:(a,b)=>a+'/'+b,
    fileExists:x=>local.has(x),createDirectory:x=>local.set(x,''),
    fileSize:x=>local.get(x).length/1024,readString:x=>local.get(x),
    move:()=>{throw Error('cannot replace file')},
    writeString:(p,v)=>{local.set(p,opts.corrupt&&p.endsWith('/state.json')?'partial':v)}
  }
  const api={
    config:{runsInWidget:false},args:{queryParameters:opts.badLink?{site:'https://example.org/',flow:'broken'}:{}},Script:{},
    Request:class {
      async load(){
        if(opts.timeout)throw Error('timed out')
        if(opts.login)this.onRedirect({url:'https://accounts.google.com/ServiceLogin'})
        this.response={statusCode:opts.status||200}
        return {getBytes:()=>[60,104,116,109,108,62]}
      }
    },
    Alert:class {addAction(){}addCancelAction(){}presentAlert(){notes.push(this.message);return notes.length===1 && opts.action!=null?opts.action:-1}},
    FileManager:{local:()=>{if(opts.noDisk)throw Error('denied');return fm},iCloud:()=>{throw Error('offline')}},
    Notification:{allPending:async()=>[]},
    UUID:{string:()=>'12345678-1234-1234-1234-123456789012'},
    URLScheme:{forRunningScript:()=>''}
  }
  const saved=Object.getOwnPropertyDescriptors(globalThis)
  try {
    for(const [k,v] of Object.entries(api))Object.defineProperty(globalThis,k,{value:v,configurable:true})
    await lfRun(opts.network?refresh:async state=>({...state.cache,syncedAt:state.cache.syncedAt+60000}))
    return {notes,message:notes[0],stored:local.get('/test/LessonFlow/state.json'),backup:local.get('/test/LessonFlow/reserve.json'),before}
  }finally{
    for(const k of Object.keys(api))if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k]
  }
}
test('Scriptable can replace the cached file when moving to an existing path fails',async()=>{
  const r=await scenario()
  assert.match(r.message,/13:01 МСК/)
  assert.doesNotMatch(r.message,/не удалось/i)
  assert.equal(deserialize(r.stored).cache.syncedAt,Date.parse('2025-01-13T10:01:00Z'))
  assert.equal(r.backup,r.before)
})
test('partial write keeps the original timestamp and recoverable schedule',async()=>{
  const r=await scenario({corrupt:true})
  assert.match(r.message,/записать/)
  assert.match(r.message,/13:00 МСК/)
  assert.equal(r.backup,r.before)
})
test('Google login, HTML, timeout and server errors are distinguished',async()=>{
  for(const [settings,pattern] of [[{login:true},/Google требует вход/],[{},/Вместо XLSX/],[{timeout:true},/20 секунд/],[{status:429},/ограничил/],[{status:503},/HTTP 503/]]){
    const r=await scenario({network:true,...settings})
    assert.match(r.message,pattern)
    assert.equal(r.stored,r.before)
  }
})
test('unavailable storage does not prevent the menu from opening',async()=>{
 const r=await scenario({noDisk:true})
 assert.match(r.message,/Работа в памяти/)
 assert.equal(r.stored,r.before)
})
test('unreadable incoming link returns to menu without losing personal data',async()=>{
 const r=await scenario({badLink:true})
 assert.match(r.message,/Передача из приложения/)
})
test('failed preview, clipboard and document picker return to the menu',async()=>{
 for(const [action,pattern] of [[0,/Предпросмотр недоступен/],[1,/Не удалось скопировать/],[2,/Экспорт отменён/]]){
  const r=await scenario({action})
  assert.match(r.notes[1],pattern)
 }
})
