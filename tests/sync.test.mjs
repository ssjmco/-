import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, serialize, deserialize, bridge, merge, validAppUrl, personalState } from '../src/sync.js'
function lfSample(id='one',updatedAt=10){
  return {id,date:'2026-10-12',title:'Пример',teacher:'',room:'',start:'12:00',end:'13:10',manual:true,weekly:true,changed:false,profile:false,cancelled:false,source:'local',type:'manual',updatedAt}
}
function lfSampleState(){
  const s=defaults()
  s.settings.source='https://docs.google.com/spreadsheets/d/example-test-12345/edit'
  s.settings.updatedAt=10
  s.cache={syncedAt:10,source:s.settings.source,days:{'2026-10-12':[{...lfSample('class'),title:'Только в кэше',manual:false,weekly:false,type:'lesson'}]}}
  s.events.push(lfSample())
  return s
}
test('Данные проходят круговой перенос без потерь',()=>{
  const s=lfSampleState()
  assert.deepEqual(deserialize(serialize(s)),s)
  assert.deepEqual(merge(s,s),s)
})
test('Отклоняет обрыв, порчу файла, смену версии и опасные ключи',()=>{
  const file=serialize(lfSampleState())
  for(const bad of [file.slice(0,-1),file.replace('Пример','Другой'),file.replace('"version":1','"version":2'),file.replace('{','{"__proto__":{},'),'<html>',null]){
    assert.throws(()=>deserialize(bad))
  }
})
test('Проверяет время, дату, дубликаты, ссылку и цвета',()=>{
  for(const mutate of [s=>s.events[0].start='24:00',s=>s.events[0].date='2026-02-29',s=>s.events.push(lfSample()),s=>s.settings.source='https://docs.google.com.evil.example/d/fake', s=>s.settings.ipad.accent='url(bad)',s=>s.settings.updatedAt=Date.now()+86400000]){
    const s=lfSampleState(); mutate(s);assert.throws(()=>serialize(s))
  }
})
test('Объединяет личные события независимо от оформления устройств и выбора консультации',()=>{
  const a=lfSampleState(), b=defaults()
  b.events.push(lfSample('two',20))
  b.settings.iphone={...b.settings.iphone,accent:'#111122',updatedAt:30}
  a.settings.ipad={...a.settings.ipad,accent:'#112222',updatedAt:20}
  a.overrides.class={selected:false,cancelled:false,updatedAt:10}
  b.overrides.class={selected:true,cancelled:false,updatedAt:20}
  const out=merge(a,b)
  assert.deepEqual(out,merge(b,a))
  assert.equal(out.events.length,2)
  assert.equal(out.settings.iphone.accent,'#111122')
  assert.equal(out.settings.ipad.accent,'#112222')
  assert.equal(out.overrides.class.selected,true)
  assert.equal(out.cache.syncedAt,10)
})
test('Удаление требует явной и более свежей отметки',()=>{
  const a=lfSampleState(), b=defaults()
  b.updatedAt=50
  assert.equal(merge(a,b).events.length,1)
  b.events=[{...lfSample(),deleted:true}]
  assert.equal(!!merge(a,b).events[0].deleted,false)
  b.events[0].updatedAt=30
  assert.equal(merge(a,b).events[0].deleted,true)
  assert.equal(merge(merge(a,b),a).events[0].deleted,true)
})
test('При смене профиля отбрасывает прежний школьный кэш',()=>{
  const a=lfSampleState(), b=personalState(lfSampleState())
  b.settings.biology='Другая группа'
  b.settings.updatedAt=40
  assert.equal(merge(a,b).cache.syncedAt,0)
})
test('В ссылку Scriptable не попадает школьное расписание, длинные данные передаются файлом',()=>{
  const s=lfSampleState(),site='https://lesson-flow.example.org/app/'
  const url=bridge(s,site)
  assert.ok(url.startsWith('scriptable:///run/LessonFlow?'))
  assert.deepEqual(deserialize(decodeURIComponent(url.split('&flow=')[1])),personalState(s))
  for(let i=0;i<30;i++) s.events.push(lfSample('x'+i))
  assert.throws(()=>bridge(s,site))
  assert.deepEqual(deserialize(serialize(s)),s)
})
test('Для виджета разрешён только обычный адрес HTTPS',()=>{
  for(const url of ['scriptable:///run/Another','javascript:alert(1)','https://example.org@bad.com/','http://example.org/','https://example.org/?token=oops','https://example.org/../abc','https://example.org\\@evil.org']){
    assert.equal(validAppUrl(url),false)
  }
})
