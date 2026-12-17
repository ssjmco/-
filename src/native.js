import { defaults, merge, serialize, deserialize, personalState, validAppUrl } from './sync.js'
import { refresh } from './source.js'
import { renderWidget, notify } from './widget.js'
function lfRequireDisk(ok){if(!ok) throw Error('Ошибка чтения данных Lesson Flow.')}
// FileManager.local().libraryDirectory() survives app launches. Each device owns
// its iCloud file, preventing simultaneous offline writes to the same path.
function lfDisk(fm, cloud=false) {
  const dir=fm.joinPath(cloud?fm.documentsDirectory():fm.libraryDirectory(),'LessonFlow')
  if(!fm.fileExists(dir)) fm.createDirectory(dir,true)
  const path=n=>fm.joinPath(dir,n)
  return {
    entries(){return fm.listContents(dir)},
    async read(name){
      const p=path(name)
      if(!fm.fileExists(p)) return null
      if(cloud && !fm.isFileDownloaded(p)){
        if(config.runsInWidget) return null
        await fm.downloadFileFromiCloud(p)
      }
      lfRequireDisk(fm.fileSize(p)<=6000)
      return fm.readString(p)
    },
    write(name,text){
      const p=path(name),tmp=path('tmp-'+UUID.string())
      try{
        fm.writeString(tmp,text)
        lfRequireDisk(fm.readString(tmp)===text)
        fm.move(tmp,p)
      }finally{if(fm.fileExists(tmp)) fm.remove(tmp)}
    }
  }
}
async function lfPrompt(title,message,choices) {
  const a=new Alert()
  a.title=title
  a.message=message
  for(const name of choices) a.addAction(name)
  a.addCancelAction(choices.length?'Отмена':'Закрыть')
  return a.presentAlert()
}

async function lfImportFile() {
  const paths=await DocumentPicker.open(['public.json','public.plain-text'])
  if(!paths || !paths.length) return null
  const fm=FileManager.local(),p=paths[0]
  await fm.downloadFileFromiCloud(p)
  lfRequireDisk(fm.fileSize(p)<=6000)
  return deserialize(fm.readString(p))
}
function lfSchoolLink(s){
  return s.source ? s.source.split(/[?#]/)[0].slice(0,120) : 'без школьной таблицы'
}
async function lfConfirmSync(state,incoming,site){
  const next=merge(state,incoming)
  const active=new Set(next.events.filter(e=>!e.deleted).map(e=>e.id))
  const removed=state.events.filter(e=>!e.deleted&&!active.has(e.id)).length
  const count=active.size
  const message=(site?'Сайт виджета\n'+site+'\n\n':'')+
    lfSchoolLink(next.settings)+'\nЛичных занятий после объединения — '+count+
    (removed?'\nБудут удалены по отметкам на другом устройстве — '+removed:'')+
    '\nПрименятся более свежие изменения. Доверяйте только своим данным.'
  return await lfPrompt('Объединить данные?',message,['Применить'])===0 ? next : null
}
function lfTime(ms){
  return ms?new Date(ms+10800000).toISOString().slice(0,16).replace('T',' ')+' МСК':'данных пока нет'
}
async function lfRun(){
  const widget=!!config.runsInWidget, local=lfDisk(FileManager.local())
  let damage=false, localState=null, saved=null, site='', device=''
  for(const name of ['state.json','reserve.json']) {
    try {
      const file=await local.read(name)
      if(!file) continue
      localState=deserialize(file)
      saved=file
      break
    } catch(_){damage=true}
  }
  try {
    const link=await local.read('site.txt')
    if(validAppUrl(link)) site=link
    device=await local.read('device.txt')
  }catch(_){}
  if(!site && typeof APP_URL==='string' && validAppUrl(APP_URL))site=APP_URL
  if(!localState) {
    localState=defaults()
    if(typeof PRIVATE_CONFIG!=='undefined' && PRIVATE_CONFIG && PRIVATE_CONFIG.source) {
      const {source,grade,biology,english}=PRIVATE_CONFIG
      Object.assign(localState.settings,{source,grade,biology,english})
    }
  }
  let old=localState
  let state=localState, cloud=null, cloudStatus='Только на этом устройстве',mine='',mineData=null
  try {
    if(!device || !/^[a-f0-9-]{36}$/i.test(device)){
      device=UUID.string()
      local.write('device.txt',device)
    }
    cloud=lfDisk(FileManager.iCloud(),true)
    mine='personal-'+device+'.json'
    const names=cloud.entries().filter(n=>/^personal-[0-9a-f-]{36}\.json$/i.test(n))
    let incomplete=false
    for(const n of names) {
      try {
        const text=await cloud.read(n)
        if(!text){incomplete=true;continue}
        state=merge(state,personalState(deserialize(text)))
        if(n===mine) mineData=text
      }catch(_){incomplete=true}
    }
    // Never replace an unread, stale or damaged file with local defaults.
    if(names.includes(mine)&&!mineData) cloud=null
    cloudStatus=incomplete?'Часть файлов iCloud недоступна':'iCloud Drive'
  }catch(_){cloud=null}
  let requested=false, incoming=null, pendingSite=''
  if(!widget){
    const params=args.queryParameters||{}
    try{
      if(params.flow){
        lfRequireDisk(typeof params.flow==='string' && params.flow.length<=6000 && validAppUrl(params.site))
        incoming=personalState(deserialize(params.flow))
        pendingSite=params.site
      } else if(params.import==='1') incoming=await lfImportFile()
    } catch(_){
      await lfPrompt('Не удалось прочитать данные','Экспортируйте новый JSON из Lesson Flow и откройте его через «Импорт из Файлов».',[])
      return
    }
    if(incoming){
      const combined=await lfConfirmSync(state,incoming,pendingSite)
      if(!combined) return
      state=combined
      if(pendingSite) {site=pendingSite;local.write('site.txt',site)}
      requested=true
    }
  }
  let feedback=''
  async function save(){
    const text=serialize(state)
    if(text!==saved) {
      const backup=serialize(personalState(saved?deserialize(saved):state))
      if(await local.read('reserve.json').catch(()=>null)!==backup) local.write('reserve.json',backup)
      local.write('state.json',text)
      saved=text
    }
    if(cloud && (state.updatedAt || state.settings.source || state.events.length)){
      const compact=serialize(personalState(state))
      if(mineData!==compact) {
        try{cloud.write(mine,compact);mineData=compact}
        catch(_){cloudStatus='Локально, iCloud не обновлён'}
      }
    }
  }
  function launch(){return site || URLScheme.forRunningScript()}
  async function update(force){
    feedback=''
    // Persist accepted personal changes first. A failed request or widget
    // timeout cannot revert an already accepted import.
    await save()
    if(!state.settings.source) feedback='Подключите таблицу в Lesson Flow'
    else if(force || !state.cache.syncedAt || Date.now()-state.cache.syncedAt>=300000){
      try{
        const cache=await refresh(state)
        lfRequireDisk(cache && cache.source===state.settings.source && cache.syncedAt && Object.keys(cache.days).length)
        const next={...state,cache}
        serialize(next)
        state=next
        await save()
      }catch(err){
        const info=String(err && err.message || '')
        feedback=!widget && /^[А-ЯЁ][а-яёА-ЯЁ0-9 .,!–«»—()-]{3,170}$/.test(info) ? info : 'Не удалось обновить расписание'
      }
    }
    try{await notify(old,state,Date.now(),launch());old=state}
    catch(_){feedback+=(feedback?' · ':'')+'Проверьте уведомления'}
  }
  async function preview() {
    const theme=state.settings[Device.isPad()?'ipad':'iphone']
    return await renderWidget(state,Date.now(),theme,launch(),feedback||(damage?'Проверьте резервные данные':''))
  }
  await update(!widget || requested)
  if(widget) {Script.setWidget(await preview());return}
  for(;;) {
    const details=[feedback,damage?'Найдена повреждённая копия данных':'',cloudStatus,
      'Школа · '+lfTime(state.cache.syncedAt),
      site?'':'Чтобы связать виджет с сайтом, отправьте данные из настроек PWA.'].filter(Boolean).join('\n')
    const choices=['Предпросмотр виджета','Скопировать для PWA','Экспорт в Файлы','Импорт из Файлов','Обновить расписание']
    if(site) choices.push('Открыть Lesson Flow')
    const i=await lfPrompt(requested?'Данные объединены':'Lesson Flow',details,choices)
    requested=false
    if(i<0) return
    if(i===0) await (await preview()).presentMedium()
    else if(i===1){
      Pasteboard.copyString(serialize(state))
      await lfPrompt('Скопировано','Вставьте данные в Lesson Flow. Буфер обмена может быть доступен другим приложениям и вашим устройствам.',[])
      return
    }else if(i===2){
      await DocumentPicker.exportString(serialize(state),'LessonFlow.json')
      return
    }else if(i===3){
      try{
        const data=await lfImportFile()
        if(!data) continue
        const next=await lfConfirmSync(state,data,'')
        if(!next) continue
        state=next
        requested=true
      }catch(_){
        await lfPrompt('Импорт не выполнен','Выберите неповреждённый файл JSON, экспортированный из Lesson Flow.',[])
        continue
      }
      await update(true)
    }else if(i===4) await update(true)
    else if(i===5 && site){Safari.open(site);return}
  }
}
export async function main(){
  try{await lfRun()}
  catch(_){
    if(config.runsInWidget){
      const fallback=new ListWidget()
      fallback.addText('Откройте LessonFlow в Scriptable для проверки данных')
      fallback.url=URLScheme.forRunningScript()
      fallback.refreshAfterDate=new Date(Date.now()+480000)
      Script.setWidget(fallback)
    }else await lfPrompt('Lesson Flow','Не удалось открыть или сохранить данные. Проверьте свободное место и доступ к Файлам.',[])
  }
  finally{Script.complete()}
}
