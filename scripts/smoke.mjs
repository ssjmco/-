// Optional smoke test of the public, unconfigured installation. No school URL or settings.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const site=process.argv[2]
if(!site||!site.startsWith('https://'))throw Error("Supply the HTTPS origin")
const browser=await chromium.launch()
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true})
 const page=await ctx.newPage()
 page.on('pageerror',e=>console.log("Site error",e.message))
 page.on('console',e=>{if(e.type()==='error')console.log("Site console",e.text().slice(0,200))})
 page.setDefaultTimeout(15000)
 await page.goto(site,{waitUntil:"domcontentloaded"})
 console.log("Site",page.url(),await page.title())
 console.log("Public scripts",await page.evaluate(()=>Array.from(document.scripts,s=>s.src.split('?')[0]||"inline")))
 await page.locator('#today [data-connect]').waitFor()
 const responses=await page.evaluate(async()=>Promise.all(['manifest.json','app.js','style.css','LessonFlow.js','lesson-cache.js','icon-192.png','icon-512.png'].map(async name=>{
   const r=await fetch('./'+name)
   return [name,r.status,r.headers.get('content-type'),(await r.arrayBuffer()).byteLength]
 })))
 console.log("Delivery",responses)
 assert(responses.every(([,status])=>status===200))
 const info=await page.evaluate(async()=>{
    const r=await fetch('./lesson-cache.js')
    const body=await r.text()
    const result={type:r.headers.get("content-type"),head:body.slice(0,320),allowed:r.headers.get("service-worker-allowed")}
    try {
      const reg=await navigator.serviceWorker.register('./lesson-cache.js')
      result.scope=reg.scope
      result.current=reg.active?.scriptURL
    }catch(e){ result.error=e.message }
    return result
 })
 console.log('Cache registration',info)
 await page.waitForFunction(()=>!!navigator.serviceWorker?.controller)
 await ctx.setOffline(true)
 const res=await page.reload()
 assert(res.fromServiceWorker())
 await page.locator('#today [data-connect]').waitFor()
 console.log('PASS HTTPS offline reload')
}finally{await browser.close()}
