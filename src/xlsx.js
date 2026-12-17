// Read-only OOXML subset for school schedules. No filesystem, DOM or network.
function requireValid(value) {
  if (!value) throw new Error('Файл расписания повреждён или имеет неподдерживаемый формат.')
}
function huffman(lengths) {
  let bits=0
  const counts=new Uint16Array(16), next=new Uint16Array(16)
  lengths.forEach(n=>{ if(n){counts[n]++;bits=Math.max(bits,n)} })
  const table=new Uint16Array(1<<bits)
  let code=0
  for(let n=1;n<=bits;n++){
    code=(code+counts[n-1])*2
    requireValid(code+counts[n] <= (1<<n))
    next[n]=code
  }
  lengths.forEach((n,symbol)=>{
    if(!n)return
    let x=next[n]++,v=0
    for(let i=0;i<n;i++){v=(v<<1)|(x&1);x>>>=1}
    for(;v<table.length;v+=1<<n)table[v]=(symbol<<4)|n
  })
  return table
}
function inflate(data, size) {
  const out=new Uint8Array(size)
  let pos=0, bit=0, last
  function peek(){
    const i=bit>>>3
    return (data[i]|data[i+1]<<8|data[i+2]<<16)>>>(bit&7)
  }
  function take(n){
    const val=peek()&((1<<n)-1)
    bit+=n
    requireValid(bit<=data.length*8)
    return val
  }
  function decode(table){
    const x=table[peek()&(table.length-1)]
    requireValid(x&15)
    bit+=x&15
    return x>>>4
  }
  const lenBase=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258]
  const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]
  let blocks=0
  do{
    requireValid(++blocks<4096)
    last=take(1)
    const type=take(2)
    if(type===0){
      bit=(bit+7)&~7
      const n=take(16),inv=take(16),start=bit>>>3
      requireValid(n+inv===65535&&pos+n<=size&&start+n<=data.length)
      out.set(data.subarray(start,start+n),pos)
      pos+=n;bit+=8*n
      continue
    }
    let lit,dist
    if(type===1){
      lit=huffman(Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8))
      dist=huffman(Array(32).fill(5))
    }else{
      requireValid(type===2)
      const nl=257+take(5),nd=1+take(5),nc=4+take(4),cl=Array(19).fill(0)
      for(let j=0;j<nc;j++)cl[order[j]]=take(3)
      const codes=huffman(cl), lens=[]
      while(lens.length<nl+nd){
        const c=decode(codes)
        if(c<=15)lens.push(c)
        else {
          requireValid(c!==16||lens.length)
          const n=c===16?3+take(2):c===17?3+take(3):11+take(7)
          for(let k=0;k<n;k++)lens.push(c===16?lens[lens.length-1]:0)
        }
      }
      requireValid(nl<=286&&lens.length===nl+nd&&lens[256])
      lit=huffman(lens.slice(0,nl))
      dist=huffman(lens.slice(nl))
    }
    for(;;){
      const s=decode(lit)
      if(s===256)break
      if(s<256){requireValid(pos<size);out[pos++]=s;continue}
      const i=s-257
      requireValid(i<29)
      const len=lenBase[i]+take(i<8||i===28?0:(i>>2)-1)
      const d=decode(dist), extra=(d>>1)-1
      const back=d<4?d+1:1+((2+(d&1))<<extra)+take(extra)
      requireValid(d<=29&&back<=pos&&pos+len<=size)
      for(let n=0;n<len;n++){out[pos]=out[pos-back];pos++}
    }
  }while(!last)
  requireValid(pos===size&&bit<=data.length*8)
  return out
}
function utf8(data) {
  let text='', chunk=[]
  for(let i=0;i<data.length;){
    let c=data[i++]
    if(c>=128){
      requireValid(c>=194&&c<=244)
      const n=c<224?1:c<240?2:3
      c &= 127>>(n+1)
      for(let j=0;j<n;j++){
        const d=data[i++]
        requireValid((d&192)===128)
        c=c*64+(d&63)
      }
      requireValid((n===1||c>=(n===2?2048:65536))&&c<=1114111&&(c<55296||c>57343))
      if(c>=65536){c-=65536;chunk.push(55296+(c>>10));c=56320+(c&1023)}
    }
    chunk.push(c)
    if(chunk.length>=2048){text+=String.fromCharCode.apply(null,chunk);chunk=[]}
  }
  return text+String.fromCharCode.apply(null,chunk)
}
function archive(bytes){
  const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
  const u16=i=>b[i]|b[i+1]<<8, u32=i=>(u16(i)|u16(i+2)<<16)>>>0
  requireValid(b.length>=22&&b.length<=8*1024*1024&&u32(0)===0x04034b50)
  let end=b.length-22
  while(end>=0&&end>b.length-65558&&u32(end)!==0x06054b50)end--
  requireValid(end>=0&&u32(end)===0x06054b50&&end+22+u16(end+20)===b.length)
  const count=u16(end+10), files=new Map()
  requireValid(count<=1024)
  let p=u32(end+16),budget=24*1024*1024
  for(let n=0;n<count;n++){
    requireValid(p+46<=end&&u32(p)===0x02014b50)
    const name=utf8(b.subarray(p+46,p+46+u16(p+28)))
    requireValid(!files.has(name))
    files.set(name,p)
    p+=46+u16(p+28)+u16(p+30)+u16(p+32)
  }
  const crcTable=Array.from({length:256},(_,c)=>{
    for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)
    return c
  })
  return function(path,optional=false){
    if(optional&&!files.has(path))return ''
    const ix=files.get(path)
    requireValid(ix>=0)
    const offset=u32(ix+42),method=u16(ix+10),size=u32(ix+24)
    const start=offset+30+u16(offset+26)+u16(offset+28),stop=start+u32(ix+20)
    budget-=size
    requireValid(u32(offset)===0x04034b50&&stop<=end&&budget>=0&&size<=6000000&&(method===0||method===8)&&!(u16(ix+8)&1))
    const data=b.subarray(start,stop),raw=method===8?inflate(data,size):data
    requireValid(raw.length===size)
    let crc=-1
    for(let i=0;i<raw.length;i++)crc=(crc>>>8)^crcTable[(crc^raw[i])&255]
    requireValid((~crc>>>0)===u32(ix+16))
    const xml=utf8(raw)
    requireValid(!/<!DOCTYPE|<!ENTITY/i.test(xml))
    return xml
  }
}
function entities(s){
  return s.replace(/&(#x[\da-fA-F]+|#\d+|amp|lt|gt|apos|quot);/g,(_,name)=>{
    if(name[0]!=='#')return {amp:'&',lt:'<',gt:'>',apos:"'",quot:'"'}[name]
    const n=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1))
    requireValid(n<=1114111)
    return String.fromCodePoint(n)
  }).replace(/_x000[dD]_/g,'\r').replace(/_x000[aA]_/g,'\n')
}
function attr(tag,key){
  const m=new RegExp('\\s'+key+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)').exec(tag)
  return m?entities(m[1]===undefined?m[2]:m[1]):''
}
// For non-nested elements of the same name in SpreadsheetML.
function elements(xml,name,visit){
  const begin=new RegExp('<'+name+'(?=[\\s/>])[^<>]*>','g'),end='</'+name+'>'
  let m
  while((m=begin.exec(xml))){
    if(/\/>$/.test(m[0]))visit(m[0],'')
    else{
      const k=xml.indexOf(end,begin.lastIndex)
      requireValid(k!==-1)
      visit(m[0],xml.slice(begin.lastIndex,k))
      begin.lastIndex=k+end.length
    }
  }
}
function content(xml,name){
  let s=''
  elements(xml,name,(_,body)=>{s+=body})
  return s
}
function red(xml){
  const m=/<(?:color|fgColor)(?=[\s/>])[^<>]*>/.exec(xml)
  if(!m)return false
  if(/^(?:2|10)$/.test(attr(m[0],'indexed')))return true
  const rgb=attr(m[0],'rgb').slice(-6)
  if(!/^[a-f0-9]{6}$/i.test(rgb))return false
  const r=parseInt(rgb.slice(0,2),16),g=parseInt(rgb.slice(2,4),16),b=parseInt(rgb.slice(4),16)
  return r>=155&&r-g>=75&&r-b>=60&&g<=155
}
function strike(xml){
  const tag=/<strike(?=[\s/>])[^<>]*>/.exec(xml)
  return !!tag&&!/^(?:false|0)$/.test(attr(tag[0],'val'))
}
function rich(xml){
  let runs=0,allStruck=true,changed=false
  elements(xml,'r',(_,body)=>{
    if(!content(body,'t').trim())return
    runs++
    if(red(body))changed=true
    if(!strike(body))allStruck=false
  })
  return {text:entities(content(xml,'t')),red:changed,strike:runs>0&&allStruck}
}
function styles(xml){
  const fonts=[],fills=[],formats=[],clock=new Set([18,19,20,21,45,46,47])
  elements(xml,'numFmt',tag=>{
    if(/h+[^a-z]*m+/i.test(attr(tag,'formatCode')))clock.add(+attr(tag,'numFmtId'))
  })
  elements(content(xml,'fonts'),'font',(_,body)=>fonts.push({red:red(body),strike:strike(body)}))
  elements(content(xml,'fills'),'fill',(_,body)=>fills.push(red(body)))
  elements(content(xml,'cellXfs'),'xf',tag=>{
    const f=fonts[+attr(tag,'fontId')]||{}
    formats.push({red:!!(f.red||fills[+attr(tag,'fillId')]),strike:!!f.strike,clock:clock.has(+attr(tag,'numFmtId'))})
  })
  return formats
}
function coord(ref){
  const m=/^([A-Z]{1,3})(\d{1,6})$/i.exec(ref)
  requireValid(m)
  let c=0
  for(const ch of m[1].toUpperCase())c=c*26+ch.charCodeAt(0)-64
  const r=Number(m[2])
  requireValid(c<=512&&r>0&&r<=5000)
  return [r-1,c-1]
}
function worksheet(xml,shared,formats,budget){
  const rows=[],merges=[]
  let width=0
  requireValid(/<sheetData[\s/>]/.test(xml)&&/<\/worksheet>/.test(xml))
  elements(xml,'c',(tag,body)=>{
    if(!body)return
    const type=attr(tag,'t'),fmt=formats[+attr(tag,'s')]||{}
    let text=entities(content(body,'v')),item
    if(type==='inlineStr')item=rich(body)
    else if(type==='s'){
      requireValid(/^\d+$/.test(text)&&shared[+text])
      item=shared[+text]
    }else if(type==='e')return
    else if(fmt.clock&&text&&Number(text)>=0&&Number.isFinite(+text)){
      const minutes=Math.round((+text%1)*1440)%1440
      text=('0'+Math.floor(minutes/60)).slice(-2)+':'+('0'+minutes%60).slice(-2)
    }
    if(item)text=item.text
    if(!text)return
    const [r,c]=coord(attr(tag,'r'))
    requireValid(text.length<=32768&&(budget.chars-=text.length)>=0)
    if(!rows[r])rows[r]=[]
    rows[r][c]={text,red:!!(fmt.red||(item&&item.red)),strike:!!(fmt.strike||(item&&item.strike))}
    width=Math.max(width,c+1)
  })
  elements(xml,'mergeCell',tag=>{
    const refs=attr(tag,'ref').split(':')
    if(refs.length!==2)return
    const [r,c]=coord(refs[0]),[y,x]=coord(refs[1])
    requireValid(y>=r&&x>=c&&(budget.merged-=(y-r+1)*(x-c+1))>=0)
    merges.push([r,c,y,x])
    width=Math.max(width,x+1)
    if(y>=rows.length)rows.length=y+1
  })
  requireValid((budget.cells-=width*rows.length)>=0)
  for(let r=0;r<rows.length;r++){
    const row=rows[r]||(rows[r]=[])
    for(let i=0;i<width;i++)if(!row[i])row[i]=null
  }
  return {rows,merges}
}
export function decodeXlsx(bytes){
  const read=archive(bytes),sheets=[],targets=new Map(),shared=[]
  const meta=read('xl/workbook.xml'),rels=read('xl/_rels/workbook.xml.rels')
  const formats=styles(read('xl/styles.xml',true))
  const budget={chars:4000000,cells:650000,merged:650000}
  sheets.title=entities(content(read('docProps/core.xml',true),'dc:title'))
  elements(rels,'Relationship',tag=>{
    const path=attr(tag,'Target').replace(/^\/?xl\//,'')
    if(/^worksheets\/[\w.-]+\.xml$/.test(path))targets.set(attr(tag,'Id'),'xl/'+path)
  })
  elements(read('xl/sharedStrings.xml',true),'si',(_,body)=>{
    requireValid(shared.length<60000)
    shared.push(rich(body))
  })
  elements(meta,'sheet',tag=>{
    const name=attr(tag,'name'),hidden=/hidden/i.test(attr(tag,'state'))
    const path=targets.get(attr(tag,'r:id'))
    requireValid(name&&sheets.length<256)
    let data={rows:[],merges:[]}
    if(!hidden&&path&&!/субботы\s+с\s+миксом|расписание\s+на\s+год/i.test(name)){
      data=worksheet(read(path),shared,formats,budget)
    }
    sheets.push({name,hidden,rows:data.rows,merges:data.merges})
  })
  requireValid(sheets.some(s=>s.rows.length))
  return sheets
}
