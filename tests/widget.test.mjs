import test from 'node:test'
import assert from 'node:assert/strict'
import { renderWidget, notify } from '../src/widget.js'
import { timestamp } from '../src/core.js'

// Mocks exercise the Scriptable API calls and state transitions. Device-specific
// rendering, notification permissions and refresh timing require a real iPhone.
const date='2026-12-17',tomorrow='2026-12-18'
const at=t=>timestamp(date,t)
const theme={accent:'#9C8CFF',background:'#0A0A0C',glass:true,colors:['#47E480','#4371FE','#FB8B12','#F43145']}
const url='https://example.org/app/'
function stateWidget(){
  const event={id:'a',date,start:'12:00',end:'12:40',title:'Химия',teacher:'Педагог с двойной фамилией',room:'Б-123 (лаборатория)',type:'lesson',manual:false,source:'test',weekly:false,cancelled:false,changed:false,profile:false}
  const next={...event,id:'b',start:'12:50',end:'13:10',title:'Обед',type:'lunch'}
  const other={...event,id:'c',date:tomorrow,title:'История'}
  return {version:1,settings:{source:'test',notifications:{ten:true,five:true,start:true,end:true,changes:true},iphone:theme,ipad:theme},events:[],overrides:{},cache:{days:{[date]:[event,next],[tomorrow]:[other]},syncedAt:at('07:00'),source:'test'}}
}
function scriptableMock(){
  const foreign={identifier:'lessonflow.reminders.v1.foreign',userInfo:{owner:'foreign'}}
  const pending=new Map([[foreign.identifier,foreign]]),sent=[],memo={}
  class NativeNotification{
    static async allPending(){return Array.from(pending.values())}
    static async removePending(ids){for(const id of ids)pending.delete(id)}
    setTriggerDate(d){this.date=d}
    async schedule(){sent.push(this);if(this.date)pending.set(this.identifier,this)}
  }
  class NativeStack{
    constructor(){this.text=[];this.dates=[];this.bars=[];this.pictures=[]}
    addStack(){return Object.assign(new NativeStack(),{text:this.text,dates:this.dates,bars:this.bars,pictures:this.pictures})}
    addText(value){this.text.push(value);return {}}
    addDate(date){const d={date,applyTimerStyle(){this.timer=true},applyRelativeStyle(){this.relative=true}};this.dates.push(d);return d}
    addImage(image){this.pictures.push(image);return {applyFittingContentMode(){}}}
    addProgress(value,options){this.bars.push({value,options});return {}}
    setPadding(){} addSpacer(){} layoutVertically(){} centerAlignContent(){}
  }
  class Value {constructor(...values){this.values=values}}
  class Draw {setFillColor(){} fillRect(){} fillEllipse(){} getImage(){return 'fallback'}}
  const types={ListWidget:NativeStack,Font:{systemFont:Number,semiboldSystemFont:Number,semiboldMonospacedSystemFont:Number},Size:Value,Point:Value,Color:Value,Rect:Value,DrawContext:Draw,LinearGradient:Value,SFSymbol:{named:s=>({image:s})},Notification:NativeNotification,FileManager:{local:()=>({libraryDirectory:()=>'',joinPath:(x,y)=>x+y,fileExists:f=>!!memo[f],readString:f=>memo[f],writeString:(f,s)=>{memo[f]=s}})}}
  const before=Object.getOwnPropertyDescriptors(globalThis)
  for(const key of Object.keys(types))Object.defineProperty(globalThis,key,{value:types[key],configurable:true})
  const restore=()=>{for(const key of Object.keys(types)){if(before[key])Object.defineProperty(globalThis,key,before[key]);else delete globalThis[key]}}
  return {pending,sent,foreign,NativeStack,restore}
}
test('Scriptable renders absolute intervals and switches at zero',async()=>{
  const mock=scriptableMock()
  try{
    const state=stateWidget()
    const draw=(now,warning='')=>renderWidget(state,now,theme,url,warning)
    const early=await draw(at('07:59'))
    assert.equal(early.dates.length,0)
    assert.equal(+early.refreshAfterDate,at('08:00'))
    assert.equal((await draw(at('09:00'))).dates[0].relative,true)
    const before=await draw(at('11:59'))
    assert.equal(+before.dates[0].date,at('12:00'))
    const w=await draw(at('12:20'),'offline')
    assert.equal(w.url,url)
    assert.ok(w.text.includes('Данные могут устареть'))
    assert.equal(w.bars[0].value,50)
    assert.equal(w.bars[0].options.progressColor.values[0],theme.colors[1])
    assert.equal(w.dates[0].timer,true)
    assert.equal(+w.dates[0].date,at('12:40'))
    assert.ok(w.text.includes('12:00–12:40'))
    const previous=await draw(at('12:40')-1000)
    assert.equal(+previous.refreshAfterDate,at('12:40'))
    const transition=await draw(at('12:40'))
    assert.ok(transition.text.includes('Перемена'))
    assert.equal(+transition.dates[0].date,at('12:50'))
    assert.ok((await draw(at('12:50'))).text.includes('Обед'))
    const done=await draw(at('13:10'))
    assert.equal(done.dates.length,0)
    assert.ok(done.text.includes('Уроки закончились'))
    delete mock.NativeStack.prototype.addProgress
    assert.ok((await draw(at('12:04'))).pictures.includes('fallback'))
    state.cache.days[date][1].cancelled=true
    assert.ok(!(await draw(at('12:04'))).text.includes('Обед'))
    delete state.cache.days[date]
    assert.ok((await draw(at('12:04'))).text.includes('Расписание пока не опубликовано'))
  }finally{mock.restore()}
})

test('Only personal reminders are updated; changed tomorrow produces one alert',async()=>{
  const mock=scriptableMock()
  try{
    const {pending,sent,foreign}=mock
    const a=stateWidget(),b=stateWidget()
    await notify(a,a,at('10:00'),url)
    assert.equal(sent.length,12)
    await notify(a,a,at('10:01'),url)
    assert.equal(sent.length,12)
    assert.equal(+sent[0].date,at('11:50'))
    b.cache.days[tomorrow][0].room='201'
    b.cache.syncedAt=at('10:02')
    await notify(a,b,at('10:02'),url)
    await notify(a,b,at('10:03'),url)
    assert.equal(sent.filter(n=>n.title.startsWith('Завтра')).length,1)
    assert.equal(pending.size,13)
    assert.equal(Array.from(pending.values()).filter(n=>n.body&&n.body.includes('201')).length,4)
    b.overrides.a={cancelled:true,selected:false,updatedAt:at('10:04')}
    await notify(b,b,at('10:04'),url)
    assert.equal(pending.size,9)
    b.settings.notifications={ten:false,five:false,start:false,end:false,changes:false}
    await notify(b,b,at('10:05'),url)
    assert.equal(pending.size,1)
    assert.equal(pending.get(foreign.identifier),foreign)
  }finally{mock.restore()}
})

test('Mock of unpaused WidgetKit timer counts upward past the target; refresh replaces it',async()=>{
  const mock=scriptableMock()
  try{
    const state=stateWidget()
    const old=await renderWidget(state,at('12:40')-1000,theme,url)
    const target=+old.dates[0].date
    // Date.timer displays the absolute distance to a point, per Apple docs.
    const displayed=now=>Math.abs(now-target)/1000
    assert.equal(displayed(at('12:40')-1000),1)
    assert.equal(displayed(at('12:40')),0)
    assert.equal(displayed(at('12:40')+2000),2)
    assert.ok(old.text.includes('12:00–12:40'))
    const refreshed=await renderWidget(state,at('12:40')+2000,theme,url)
    assert.equal(+refreshed.dates[0].date,at('12:50'))
    assert.ok(refreshed.text.includes('Перемена'))
  }finally{mock.restore()}
})

test('Gap, custom theme, overlapping personal event and boundary refresh',async()=>{
  const mock=scriptableMock()
  try{
    const state=stateWidget()
    const event=state.cache.days[date][0], next=state.cache.days[date][1]
    next.start='13:20'
    next.end='13:40'
    state.events.push({...event,id:'me',manual:true,start:'12:16',end:'12:23',type:'manual',icon:'star'})
    const alt={...theme,background:'#FFFFFF',glass:false}
    const draw=t=>renderWidget(state,at(t),alt,url)
    assert.equal(+(await draw('12:15')).refreshAfterDate,at('12:16'))
    assert.ok((await draw('12:17')).text.some(x=>x.startsWith('Личное')))
    const gap=await draw('13:00')
    assert.ok(gap.text.includes('Окно'))
    assert.equal(gap.bars[0].value,50)
    assert.equal(gap.backgroundGradient,undefined)
    assert.equal(+gap.dates[0].date,at('13:20'))
    const sat=await renderWidget(state,timestamp('2026-12-19','10:00'),theme,url)
    assert.ok(sat.text.includes('Выходной'))
  }finally{mock.restore()}
})

test('Unselected consultations and manually cancelled lessons stay silent',async()=>{
  const mock=scriptableMock()
  try{
    const state=stateWidget(),items=state.cache.days[date]
    items[0].type='consultation'
    items[1].cancelled=true
    state.overrides.c={cancelled:true,updatedAt:at('09:00')}
    state.events.push({...items[0],id:'personal',type:'manual',manual:true,weekly:true})
    state.settings.notifications={five:true,changes:true}
    await notify(state,state,at('10:05'),url)
    assert.equal(mock.sent.length,2)
    state.overrides.a={selected:true,cancelled:false,updatedAt:at('10:07')}
    await notify(state,state,at('10:07'),url)
    assert.equal(mock.sent.length,3)
    assert.equal(mock.sent.filter(x=>x.userInfo.change).length,0)
  }finally{mock.restore()}
})
