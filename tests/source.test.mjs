import test from 'node:test'
import assert from 'node:assert/strict'
import {sheetURL,fromFile,refresh} from '../src/source.js'
import {defaults} from '../src/sync.js'
test('reject non-Sheets links and error pages',()=>{
  assert.throws(()=>sheetURL('https://docs.google.com.invalid/sheet'))
  assert.throws(()=>sheetURL('http://127.0.0.1'))
  assert.throws(()=>fromFile(defaults(),new TextEncoder().encode('<html>')))
  assert.throws(()=>fromFile(defaults(),new Uint8Array([80,75,1,2,3])))
})
test('CORS, HTTP and login errors cannot overwrite the last cache',async()=>{
  const s=defaults()
  s.settings.source='https://docs.google.com/spreadsheets/d/example0000000000/edit'
  s.cache.syncedAt=42
  const original=globalThis.fetch
  try{
    for(const status of [0,401,404,200]){
      globalThis.fetch=async(url,params)=>{
        assert.equal(params.credentials,'omit')
        assert.equal(url,'https://docs.google.com/spreadsheets/d/example0000000000/export?format=xlsx')
        if(!status)throw new TypeError('CORS')
        return new Response('login',{status})
      }
      await assert.rejects(refresh(s),/браузера|Google|Таблица|XLSX/)
      assert.equal(s.cache.syncedAt,42)
    }
  }finally{globalThis.fetch=original}
})
