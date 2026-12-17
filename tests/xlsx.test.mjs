import test from 'node:test'
import assert from 'node:assert/strict'
import {decodeXlsx} from '../src/xlsx.js'

// Tiny synthetic OOXML, no dependency on the network or a real timetable.
function fixture() {
  const members={
    'xl/workbook.xml':'<workbook><sheets><sheet name="Week" r:id="w"/><sheet name="Archive" state="veryHidden" r:id="h"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="w" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/styles.xml':'<styleSheet><fonts><font/><font><color rgb="FFFF0000"/><strike/></font></fonts><cellXfs><xf/><xf fontId="1"/><xf numFmtId="20"/></cellXfs></styleSheet>',
    'xl/sharedStrings.xml':'<sst><si><r><t>Зал &amp; </t></r><r><t>Б&#10;🚀</t></r></si></sst>',
    'xl/worksheets/sheet1.xml':'<worksheet><sheetData><row><c r="A1"/><c r="B1" t="s" s="1"><v>0</v></c><c r="D1" s="2"><v>0.5</v></c></row></sheetData><mergeCells><mergeCell ref="B1:C2"/></mergeCells></worksheet>'
  }
  const bytes=s=>Array.from(encodeURIComponent(s).match(/%..|./g),c=>c[0]==='%'?parseInt(c.slice(1),16):c.charCodeAt(0))
  const u=n=>[n&255,n>>>8&255], x=n=>[...u(n),...u(n>>>16)]
  const local=[],central=[]
  for(const [name,xml] of Object.entries(members)){
    const raw=bytes(xml),path=bytes(name),packed=[1,...u(raw.length),...u(~raw.length),...raw]
    let crc=-1
    for(const b of raw){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
    const fields=[...u(20),...u(0),...u(8),...x(0),...x(~crc),...x(packed.length),...x(raw.length),...u(path.length),...u(0)]
    central.push(...x(0x02014b50),...u(20),...fields,...x(0),...u(0),...x(0),...x(local.length),...path)
    local.push(...x(0x04034b50),...fields,...path,...packed)
  }
  const n=Object.keys(members).length
  return Uint8Array.from([...local,...central,...x(0x06054b50),...x(0),...u(n),...u(n),...x(central.length),...x(local.length),...u(0)])
}
test('XLSX merges, hidden sheets, shared strings, styles, numeric clock',()=>{
  const [w,h]=decodeXlsx(fixture())
  assert.equal(h.hidden,true)
  assert.deepEqual(w.merges,[[0,1,1,2]])
  assert.equal(w.rows[0][0],null)
  assert.deepEqual(w.rows[0][1],{text:'Зал & Б\n🚀',red:true,strike:true})
  assert.equal(w.rows[0][3].text,'12:00')
})
test('XLSX rejects bad CRC, truncated data, bogus content and oversized entries',()=>{
  const b=fixture(),old=b.slice()
  b[60]^=1
  assert.throws(()=>decodeXlsx(b))
  assert.throws(()=>decodeXlsx(old.slice(0,-1)))
  assert.throws(()=>decodeXlsx(Uint8Array.of(60,104,116,109,108,62)))
  const ix=new DataView(old.buffer).getUint32(old.length-6,true)
  old[ix+27]=127
  assert.throws(()=>decodeXlsx(old))
})
