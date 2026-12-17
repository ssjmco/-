const version='lesson-flow-__REVISION__'
const assets=__ASSETS__
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(version)
  await cache.addAll(assets.map(path=>new Request(path,{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('lesson-flow-')&&key!==version) await caches.delete(key)
  await clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(url.origin!==location.origin||e.request.method!=='GET')return
  const path=e.request.mode==='navigate'?'./index.html':e.request.url
  e.respondWith(caches.open(version).then(async cache=>(await cache.match(path,{ignoreSearch:true}))||fetch(e.request)))
})