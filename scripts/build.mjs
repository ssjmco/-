import {readFileSync,readdirSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
function bundle(files,names){
  return names.map(n=>{
    const names=[]
    const body=files['src/'+n+'.js']
      .replace(/^import\s*{([^}]+)}\s*from\s*['"]\.\/(\w+)\.js['"];?/gm,(_,what,dep)=>'const {' + what + '}=LF_'+dep+';')
      .replace(/^export ((?:async )?(?:function|const|let|class) (\w+))/gm,(_,decl,k)=>{names.push(k);return decl})
    return 'const LF_'+n+'=(()=>{\n'+body+'\nreturn {'+names.join(',')+'}\n})();\n'
  }).join('')
}
function compile(files){
  const common=['core','xlsx','parser','source','sync']
  const dist={'index.html':files['web/index.html'],'style.css':files['web/style.css'],'manifest.json':files['web/manifest.webmanifest']}
  dist['app.js']=bundle(files,common.concat(['ui','app']))
  dist['LessonFlow.js']='// Variables used by Scriptable.\n// icon-color: deep-purple; icon-glyph: book;\nconst APP_URL="";\nconst PRIVATE_CONFIG=null;\nconst PRIVATE_SEED=null;\n'+bundle(files,common.concat(['widget','native']))+'await LF_native.main();\n'
  for(const n of [192,512])dist['icon-'+n+'.png']=files['web/icon-'+n+'.png']
  let id=2166136261
  for(const ch of Object.values(dist).join('')+files['web/sw.js']) id=Math.imul(id^ch.charCodeAt(0),16777619)
  dist['lesson-cache.js']=files['web/sw.js'].replace('__REVISION__',(id>>>0).toString(16)).replace('__ASSETS__',JSON.stringify(Object.keys(dist).map(n=>'./'+n)))
  return dist
}
const files={}
for(const dir of ['src','web']) for(const name of readdirSync(dir)){
  if(!/^[a-z0-9-]+\.(js|css|html|webmanifest|png)$/.test(name))continue
  const path=dir+'/'+name
  files[path]=readFileSync(path,name.endsWith('.png')?'base64':'utf8')
}
const dist=compile(files)
rmSync('dist',{recursive:true,force:true})
mkdirSync('dist')
for(const [path,value] of Object.entries(dist))writeFileSync('dist/'+path,value,path.endsWith('.png')?'base64':'utf8')
console.log('Built',Object.keys(dist).join(', '))
