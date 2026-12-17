import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSchedule} from '../src/parser.js'
const prefs={grade:'8',biology:'Первая',english:'Вторая'}
const now=Date.parse('2026-12-17T14:00:00+03:00')
const another='Биология (профиль)\nДругой Р.\n200'
function example(name='14 - 18 дек',day='Понедельник',bio=another) {
  const sheets=[
    {name:'Расписание на год',rows:[]},{name:'Субботы с Миксом',rows:[]},
    {name:'7-11 дек',hidden:true,rows:[]},
    {name,merges:[[3,3,3,5]],rows:[
      [null,null,null,'Расписание\n'+day],
      ['7 класс',null,null,'8 класс',null,null,'9 класс'],
      ['Урок',null,'Время','Урок',null,null,'Урок'],
      ['Лишний',null,'09.00 - 09.40','Биология\nПервый А.\n202',null,null,'Лишний'],
      [null,null,'09:50 – 10:30','Математика\nУчитель А.\n307А (центр)'],
      [null,null,'10.40 - 11.20','Консультация по физике\nУчитель П.\n301','Английский язык смеш. группа\nВторая М.\n404','Английский язык\nПервая А., Вторая М.\n300, 401'],
      [null,null,'11.20 - 11.50','Завтрак'],
      [null,null,'11:50 - 12:30','География'],
      [null,null,'12:40 - 13:20',{text:'Русский язык',red:true}],
      [null,null,'13:30 - 14:10','КДЖ','Французский язык','Английский язык\nПервый А.\n405'],
      [null,null,'14:10 - 14:40','Обед'],
      [null,null,'14:40 - 15:20',{text:'История',strike:true}],
      [null,null,'15:30 - 16:10','Литература\nперенос на 17:20'],
      [null,null,'16:20 - 17:00','Физика\nОтмена']
    ]},
    {name:'8-9 + профили и практикумы',merges:[[0,3,0,4]],rows:[
      [null,'Расписание\n'+day,null,'Расписание профилей\n'+day],
      [null,'8 класс',null,null,null,null,'9 класс'],
      ['Время','Урок',null,null,null,'Время','Урок'],
      ['11:50 - 12:30','География',null,'Физика (профиль)',bio,'11:50 - 12:30',another]
    ]}
  ]
  return sheets
}
const read=(...args)=>parseSchedule(example(...args),prefs,now)
test('Select visible weeks across months, calendar and school years',()=>{
  const sheets=example()
  sheets.push(example('30 нояб - 4 дек')[3],example('28 дек – 1 янв')[3],example('11-15 янв')[3])
  const result=parseSchedule(sheets,prefs,now)
  assert.deepEqual(Object.keys(result).sort(),['2026-11-30','2026-12-14','2026-12-28','2027-01-11'])
  sheets.title='Расписание 25/26'
  assert.throws(()=>parseSchedule(sheets,prefs,now))
  assert.throws(()=>read('30 - 31 фев'))
})
test('Select grade using headers, filter simultaneous groups and ordinary biology',()=>{
  const list=read()['2026-12-14']
  assert.equal(list.filter(e=>/Биология/.test(e.title)).length,1)
  assert.equal(list.some(e=>/Лишний|Француз|КДЖ|Географ|смеш/.test(e.title)),false)
  assert.equal(list.find(e=>e.profile).teacher,'Другой Р.')
  assert.equal(list.find(e=>e.type==='consultation').room,'301')
  assert.equal(list.find(e=>e.title==='Математика').room,'307А (центр)')
  assert.deepEqual(list.filter(e=>/Англ/.test(e.title)).map(e=>[e.teacher,e.room]),[['Вторая М.','401']])
  assert.equal(list.some(e=>e.type==='breakfast'),true)
  assert.equal(list.some(e=>e.type==='lunch'),true)
})
test('Cancelled profile does not restore ordinary biology, flags and moved event',()=>{
  const list=read(undefined,undefined,{text:another,strike:true})['2026-12-14']
  assert.equal(list.some(e=>/Биология/.test(e.title)&&!e.cancelled),false)
  assert.equal(list.find(e=>e.title==='История').cancelled,true)
  assert.equal(list.find(e=>e.title==='Физика').cancelled,true)
  const red=list.find(e=>e.title==='Русский язык')
  assert.equal(red.changed&&!red.cancelled,true)
  const moved=list.find(e=>e.title==='Литература')
  assert.deepEqual([moved.start,moved.end,moved.change],['17:20','18:00','Перенос'])
})
test('Stable keys, changed teachers, holiday, corrupt data',()=>{
  const days=read()['2026-12-14']
  const alt=read(undefined,undefined,another.replace('Другой','Первая'))['2026-12-14']
  assert.equal(days.find(e=>e.profile).id,alt.find(e=>e.profile).id)
  const sheets=example()
  sheets[3].rows[3][3]='Каникулы'
  assert.deepEqual(parseSchedule(sheets,prefs,now)['2026-12-14'],[])
  sheets[3].rows=[]
  assert.throws(()=>parseSchedule(sheets,prefs,now))
})
test('Merged cells, shared English room, ambiguous rooms and red text',()=>{
  const sheets=example()
  const week=sheets[3]
  week.merges.push([4,3,5,3])
  week.rows[5][5]={text:'Английский язык\nПервая А., Вторая М.\n108 (около входа)',red:true}
  const parsed=parseSchedule(sheets,prefs,now)['2026-12-14']
  assert.equal(parsed.find(e=>e.title==='Математика').end,'11:20')
  const english=parsed.find(e=>e.title==='Английский язык')
  assert.equal(english.room,'108 (около входа)')
  assert.equal(english.changed&&!english.cancelled,true)
  week.rows[5][5].text='Английский язык\nПервая А., Вторая М.\n101, 102, 103'
  assert.equal(parseSchedule(sheets,prefs,now)['2026-12-14'].find(e=>e.title==='Английский язык').room,'')
})
test('Same school year after New Year, ignore stale workbook without title',()=>{
  const sheets=example('11-15 янв')
  assert.equal(!!parseSchedule(sheets,prefs,Date.parse('2027-01-11T00:00:00+03:00'))['2027-01-11'],true)
  assert.throws(()=>parseSchedule(sheets,prefs,Date.parse('2028-01-11T00:00:00+03:00')))
})
