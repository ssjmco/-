import {decodeXlsx} from './xlsx.js'
import {parseSchedule} from './parser.js'
import {updateCache} from './core.js'
export function sheetURL(source) {
  const match = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{15,180})(?:[/?#]|$)/.exec(source)
  if(!match) throw Error('Нужна ссылка на Google Таблицу.')
  return 'https://docs.google.com/spreadsheets/d/'+match[1]+'/export?format=xlsx'
}
const sizeLimit = 8*1024*1024
function checkStatus(status){
  if([401,403].includes(status)) throw Error('Google требует вход. Сохраните таблицу в XLSX и откройте её в настройках.')
  if(status===429) throw Error('Google временно ограничил запросы. Повторите позже.')
  if(status!==200) throw Error('Таблица недоступна. HTTP '+Number(status||0)+'. Проверьте ссылку и права чтения.')
}
export function fromFile(state,bytes,now=Date.now()){
  if(!bytes || bytes[0]!==80 || bytes[1]!==75) throw Error('Вместо XLSX получена другая страница. Проверьте доступ к таблице.')
  if(bytes.length>sizeLimit) throw Error('Файл больше 8 МБ.')
  let days
  try {
    const sheets=decodeXlsx(bytes)
    days=parseSchedule(sheets,state.settings,now)
  } catch(e) {throw Error('Не удалось прочитать листы. Проверьте класс, вкладки и формат XLSX.')}
  if(!Object.keys(days).length) throw Error('Подходящие недели не найдены. Сохранённые данные доступны.')
  return updateCache(state.cache,days,state.settings.source,now)
}
export async function refresh(state){
  const url=sheetURL(state.settings.source)
  let bytes
  if(typeof Request!=='undefined' && typeof Script!=='undefined' && typeof FileManager!=='undefined'){
    const request=new Request(url)
    request.timeoutInterval=20
    let login=false,redirectBlocked=false
    request.onRedirect=r=>{
      const target=String(r.url||'')
      if(/^https:\/\/(?:docs\.google\.com|(?:[\w-]+\.)+googleusercontent\.com)\//i.test(target))return r
      login=/^https:\/\/accounts\.google\.com\//i.test(target)
      redirectBlocked=true
      return null
    }
    let data
    try {data=await request.load()} catch(e){
      if(login)checkStatus(401)
      if(redirectBlocked)throw Error('Google перенаправил запрос за пределы экспорта таблицы.')
      const status=request.response && request.response.statusCode
      if(status>=400)checkStatus(status)
      if(/timeout|timed out|истек|времени|-1001/i.test(String(e)))throw Error('Google не ответил за 20 секунд. Повторите позже.')
      throw Error('Не удалось скачать XLSX. Проверьте интернет или доступ к таблице.')
    }
    if(login)checkStatus(401)
    if(redirectBlocked)throw Error('Google перенаправил запрос за пределы экспорта таблицы.')
    if(request.response && request.response.statusCode)checkStatus(request.response.statusCode)
    try{bytes=new Uint8Array(data.getBytes())}catch(_){throw Error('Scriptable не смог прочитать ответ Google.')}
  } else {
    const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),16000)
    try{
      const res=await fetch(url,{signal:ctl.signal,mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-cache'})
      checkStatus(res.status)
      if(Number(res.headers.get('Content-Length'))>sizeLimit) throw Error('Файл больше 8 МБ.')
      bytes=new Uint8Array(await res.arrayBuffer())
    }catch(e){
      if(ctl.signal.aborted)throw Error('Google не ответил вовремя. Повторите позже.')
      if(e instanceof TypeError)throw Error('Нет доступа к Google из браузера. Обновите через Scriptable или импортируйте XLSX.')
      throw e
    }finally{clearTimeout(timeout)}
  }
  return fromFile(state,bytes)
}