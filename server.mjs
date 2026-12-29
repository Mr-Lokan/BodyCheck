const page=/*PAGE*/""
const json=x=>Response.json(x,{headers:{"Cache-Control":"no-store","Access-Control-Allow-Origin":"https://mr-lokan.github.io"}})
const fmPage=/^https:\/\/(?:ru\.)?files\.fm\/[uf]\/[a-z0-9_-]{4,80}$/i
const fmPreview=/^https:\/\/fv\d+-\d+\.files\.fm\/thumb_show\.php\?i=[a-z0-9_-]{4,80}&view&v=1$/i
async function filesFmList(u,add){
 const path=u.pathname.replace(/\/$/,'')
 const page='https://ru.files.fm'+path
 if(!fmPage.test(page))throw Error('Вставьте публичную ссылку Files.fm на альбом или файл.')
 const html=await (await get(page)).text()
 // Parse only the public JSON arrays, without executing page scripts.
 function array(name){
  const value=html.match(new RegExp('\\bvar\\s+arr'+name+'\\s*=\\s*(\\[[^\\r\\n]*?\\])\\s*;'))?.[1]
  if(!value)throw Error('Files.fm не показал список файлов. Проверьте доступ по ссылке.')
  return JSON.parse(value)
 }
 const hashes=array('Hashes'),hosts=array('FileHost'),types=array('MimeTypes'),names=array('DisplayNames')
 if([hosts,types,names].some(a=>a.length!==hashes.length))throw Error('Files.fm вернул неполный список файлов.')
 for(let i=0;i<hashes.length;i++){
  if(!/^image\/(?:png|jpeg|webp|avif|gif)$/i.test(types[i]))continue
  const hash=hashes[i],image='https://'+hosts[i]+'/thumb_show.php?i='+hash+'&view&v=1'
  if(!fmPreview.test(image))throw Error('Files.fm вернул неизвестный адрес изображения.')
  if(path.startsWith('/f/')&&path.slice(3)!==hash)continue
  add('fm:'+hash,names[i]||'Files.fm','https://ru.files.fm/f/'+hash,image)
 }
}
const imgurFile=/^https:\/\/i\.imgur\.com\/[a-zA-Z0-9]{5,12}\.(?:png|jpe?g|webp|gif)$/i
async function imgurList(u,add){
 const path=u.pathname.replace(/\/$/,'')
 const album=path.match(/^\/(?:a|gallery)\/(?:[\w-]+-)?([a-zA-Z0-9]{5,12})$/)
 const single=path.match(/^\/([a-zA-Z0-9]{5,12})(\.(?:png|jpe?g|webp|gif))?$/i)
 const seen=new Set()
 function photo(id,ext){
  const image='https://i.imgur.com/'+id+ext
  if(!imgurFile.test(image)||seen.has(id))return
  seen.add(id)
  add('imgur:'+id,'Imgur',image,image)
 }
 if(single)return photo(single[1],single[2]||'.jpg')
 if(!album)throw Error('Вставьте ссылку Imgur на альбом или снимок.')
 const response=await fetch('https://imgur.com/a/'+album[1]+'/embed?pub=true',{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)})
 if(!response.ok)throw Error('Imgur недоступен ('+response.status+').')
 const html=await response.text()
 const match=html.match(/\bvar\s+images\s*=\s*(\{[^\r\n]*\})\s*[,;]/)
 if(!match)throw Error('Imgur не показал список снимков. Проверьте доступ к альбому.')
 const data=JSON.parse(match[1])
 if(!Array.isArray(data.images)||data.images.length!==Number(data.count))throw Error('Imgur вернул неполный список снимков.')
 for(const item of data.images)photo(item.hash,item.ext)
}
async function get(url){
 for(let j=0;j<6;j++){
  const u=new URL(url)
  const mail=(u.hostname==='cloud.mail.ru'&&u.pathname.startsWith('/public/'))||
   (/^cloclo\d+\.cloud\.mail\.ru$/.test(u.hostname)&&u.pathname.startsWith('/weblink/view/'))||
   (/^cloclo\d+\.datacloudmail\.ru$/.test(u.hostname)&&u.pathname.startsWith('/public/view/'))
  if(u.protocol!=="https:"||u.port||u.username||u.password||!(imgurFile.test(u.href)||fmPage.test(u.href)||fmPreview.test(u.href)||mail||/^(drive\.google\.com|(?:[\w-]+\.)*googleusercontent\.com|(?:s\.)?fotora\.ru|(?:cdn\.)?pixsafe\.online|cloud-api\.yandex\.net|(?:[\w-]+\.)?disk\.yandex\.(ru|com)|[\w.-]+\.storage\.yandex\.net)$/.test(u.hostname)))throw Error("Неподдерживаемая ссылка")
  const r=await fetch(u.href,{redirect:'manual'})
  if(r.status>=300&&r.status<400&&r.headers.has('location')){url=new URL(r.headers.get('location'),u);continue}
  if(!r.ok)throw Error("Источник недоступен ("+r.status+"). Проверьте доступ по ссылке.")
  return r
 }
 throw Error("Слишком много перенаправлений")
}
function mailObject(html,key){
 const match=new RegExp('"'+key+'"\\s*:\\s*\\{').exec(html)
 if(!match)return null
 const start=match.index+match[0].length-1
 let quoted=false,depth=0
 for(let i=start;i<html.length;i++){
  const c=html[i]
  if(quoted&&c==='\\'){i++;continue}
  if(c==='"')quoted=!quoted
  if(quoted)continue
  if(c==='{')depth++
  if(c==='}'&&--depth===0)return JSON.parse(html.slice(start,i+1))
 }
 return null
}
async function mailList(u,add){
 const root=u.pathname.match(/^\/public\/([\w-]+\/[\w-]+)(?:\/|$)/)?.[1]
 if(!root)throw Error('Вставьте публичную ссылку Облака Mail')
 const html=await (await get('https://cloud.mail.ru'+u.pathname)).text()
 const item=mailObject(html,'serverSideFolders')
 const view=mailObject(html,'weblink_view')?.url
 if(!item||!/^https:\/\/cloclo\d+\.cloud\.mail\.ru\/weblink\/view\/$/.test(view))
  throw Error('Облако Mail не открыло снимки. Проверьте публичный доступ к ссылке.')
 const entries=item.type==='file'?[item]:item.list||[]
 for(const f of entries){
  if(f.type!=='file'||!/[.](png|jpe?g|webp|avif)$/i.test(f.name))continue
  if(f.weblink!==root&&!f.weblink?.startsWith(root+'/'))continue
  const parts=f.weblink.split('/')
  if(parts.some(part=>!part||part==='.'||part==='..'))continue
  const path=parts.map(encodeURIComponent).join('/')
  add('mail:'+f.weblink,f.name,'https://cloud.mail.ru/public/'+path,view+path)
 }
 if(item.count?.files>entries.filter(f=>f.type==='file').length)
  throw Error('Облако Mail вернуло неполный список. Разделите папку на несколько ссылок.')
}
async function list(link){
 const u=new URL(link),h=u.hostname
 let result=[]
 const add=(key,name,open,image)=>result.push({key,name,open,image})
 if(['imgur.com','www.imgur.com','m.imgur.com','i.imgur.com'].includes(h))await imgurList(u,add)
 else if(['ru.files.fm','files.fm','www.files.fm'].includes(h))await filesFmList(u,add)
 else if(h==='drive.google.com'){
  const file=id=>add('g:'+id,'Google Диск','https://drive.google.com/file/d/'+id+'/view','https://drive.google.com/thumbnail?id='+id+'&sz=w1920')
  const folder=u.pathname.match(/folders\/([\w-]+)/)
  if(folder){
   const queue=[[folder[1],u.searchParams.get('resourcekey')]],seen=new Set([folder[1]]),files=new Set()
   for(let i=0;i<queue.length;){
    const batch=queue.slice(i,i+4)
    i+=batch.length
    const pages=await Promise.all(batch.map(async ([id,key])=>{
     const url='https://drive.google.com/embeddedfolderview?id='+id+(key?'&resourcekey='+encodeURIComponent(key):'')
     return (await get(url)).text()
    }))
    for(const html of pages){
     for(const m of html.matchAll(/https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\//g))files.add(m[1])
     for(const m of html.matchAll(/href="https:\/\/drive\.google\.com\/drive\/folders\/([\w-]+)([^"]*)"/g)){
      if(seen.has(m[1]))continue
      if(seen.size>=100)throw Error('Слишком много вложенных папок. Добавьте ссылки на подпапки отдельно.')
      seen.add(m[1])
      queue.push([m[1],new URLSearchParams(m[2].replaceAll('&amp;','&')).get('resourcekey')])
     }
    }
   }
   files.forEach(file)
  }else{const id=u.pathname.match(/\/d\/([\w-]+)/)?.[1]||u.searchParams.get('id');if(id&&/^[\w-]+$/.test(id))file(id)}
 }else if(['pixsafe.online','www.pixsafe.online'].includes(h)&&/^\/i\/[\w-]+\/?$/.test(u.pathname)){
  const id=u.pathname.split('/')[2]
  const html=await (await get('https://pixsafe.online/i/'+id)).text()
  const photos=new Map()
  for(const m of html.matchAll(/\b(?:data-src|data-fallback-src|src|href)\s*=\s*["'](https:\/\/(?:cdn\.pixsafe\.online|pixsafe\.online\/s3)\/pixsafe\/albums\/([\w-]+)\/[^"'<>]+)["']/gi)){
   if(m[2]!==id)continue
   const image=new URL(m[1].replaceAll('&amp;','&'))
   if(!/\.(png|jpe?g|webp|avif)$/i.test(image.pathname))continue
   const key=image.pathname.replace(/^\/s3/,'')
   if(!photos.has(key)||image.hostname==='cdn.pixsafe.online')photos.set(key,image.href)
  }
  for(const [k,url] of photos)add('pix:'+k,'Pixsafe',url,url)
 }else if(h==='cdn.pixsafe.online'&&u.pathname.startsWith('/pixsafe/albums/'))add('pix:'+u.pathname,'Pixsafe',u.href,u.href)
 else if(['fotora.ru','www.fotora.ru'].includes(h)&&u.pathname.startsWith('/uploaded')){
  const s=await (await get('https://fotora.ru/uploaded/?ID='+encodeURIComponent(u.searchParams.get('ID')))).text()
  for(const m of s.matchAll(/href=["'](https:\/\/s\.fotora\.ru\/[^"']+)["']/g))add(m[1],'Fotora',m[1],m[1])
 }else if(h==='cloud.mail.ru'){
  await mailList(u,add)
 }else if(['disk.yandex.ru','disk.yandex.com','disk.360.yandex.ru','yadi.sk'].includes(h)){
  let offset=0
  while(true){
   const data=await (await get('https://cloud-api.yandex.net/v1/disk/public/resources?limit=100&offset='+offset+'&public_key='+encodeURIComponent(u.origin+u.pathname))).json()
   const items=data._embedded?.items||[data]
   for(const f of items)if(f.file&&/\.(png|jpe?g|webp)$/i.test(f.name))add('y:'+(f.resource_id||f.file),f.name,f.file,f.file)
   offset+=items.length
   if(!data._embedded||!items.length||offset>=data._embedded.total)break
  }
 }else if(h==='s.fotora.ru'||h.endsWith('.googleusercontent.com'))add(link,h,link,link)
 else throw Error("Нужна ссылка Google Диска, Яндекс Диска, Облака Mail, Fotora, Files.fm, Imgur или Pixsafe")
 if(!result.length)throw Error("Нет доступных снимков. Проверьте права доступа.")
 return result
}
const archiveHeaders={'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://mr-lokan.github.io','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}
const requirePassword=false
const authHeaders={'Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff'}
const authEncoder=new TextEncoder()
const sessionDuration=12*60*60
const attemptWindow=15*60*1000
const hex=bytes=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('')
const hmacKey=(secret,usage)=>crypto.subtle.importKey('raw',authEncoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,usage)
const sign=(key,data)=>crypto.subtle.sign('HMAC',key,authEncoder.encode(data))
export function loginPage(message='',status=200){
 return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BodyChek СМП</title>
 <style>*{box-sizing:border-box}body{margin:0;background:#f5f8f6;color:#17302a;font:16px/1.5 system-ui,sans-serif}
 .development{text-align:center;background:#fff1cb;color:#63470b;padding:.4rem;font-weight:650}
 main{width:min(92vw,430px);margin:clamp(2rem,12vh,7rem) auto;padding:1.6rem;border:1px solid #dce6e0;border-radius:12px;background:white}
 h1{margin:0 0 .6rem;font-size:1.8rem}label,input,button{display:block;width:100%}
 input,button{font:inherit;border-radius:8px;padding:.7rem;margin-top:.4rem}input{border:1px solid #8ba79b}
 button{margin-top:1rem;background:#176550;color:white;border:0;font-weight:650;cursor:pointer}
 p{color:#932f25}</style>
 <div class="development">В разработке</div><main><h1>BodyChek СМП</h1>
 <form method="post" action="/login"><label for="password">Пароль доступа</label>
 <input id="password" name="password" type="password" required maxlength="128" autocomplete="current-password" autofocus>
 <button>Войти</button></form>${message?`<p role="alert">${message}</p>`:''}</main></html>`,
 {status,headers:{...authHeaders,'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}})
}
function authCookie(request,value,age){
 const secure=new URL(request.url).protocol==='https:'||request.headers.get('x-forwarded-proto')==='https'
 const name=secure?'__Host-bodycheck':'bodycheck_session'
 return {name,header:name+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')}
}
async function readPassword(request){
 if(request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||!request.body)return ''
 const reader=request.body.getReader(),decoder=new TextDecoder()
 let size=0,body=''
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>1024){await reader.cancel();return ''}
   body+=decoder.decode(value,{stream:true})
  }
 }finally{reader.releaseLock()}
 const password=new URLSearchParams(body+decoder.decode()).get('password')||''
 return password.length<=128?password:''
}
async function guard(request,env,path){
 const enabled=requirePassword||env.BODYCHECK_PASSWORD||env.BODYCHECK_SESSION_KEY
 if(!enabled)return
 const denied=()=>Response.json({error:'Сессия закончилась. Обновите страницу и войдите снова.'},{status:401,headers:{...archiveHeaders,...authHeaders}})
 if(request.method==='OPTIONS')return denied()
 const password=env.BODYCHECK_PASSWORD,secret=env.BODYCHECK_SESSION_KEY
 if(!password||!secret||!env.DB){
  return request.method==='GET'?loginPage('Вход временно недоступен.',503):new Response(null,{status:503,headers:authHeaders})
 }
 const site=request.headers.get('sec-fetch-site')
 if(request.method==='POST'&&site&&site!=='same-origin'&&site!=='none')return denied()
 const key=await hmacKey(secret+'\n'+password,['sign','verify'])
 const cookie=authCookie(request,'',0)
 const redirect=header=>new Response(null,{status:303,headers:{...authHeaders,Location:'/','Set-Cookie':header}})
 if(path==='/login'&&request.method==='POST'){
  const submitted=await readPassword(request)
  const now=Date.now()
  const client=hex(await sign(key,'login:'+String(request.headers.get('cf-connecting-ip')||env.BODYCHECK_CLIENT_IP||'unknown')))
  const {results}=await env.DB.prepare(`INSERT INTO archive_limits(client,attempts,until_ms) VALUES(?,1,?)
   ON CONFLICT(client) DO UPDATE SET attempts=CASE WHEN archive_limits.until_ms<=? THEN 1 ELSE archive_limits.attempts+1 END,
   until_ms=CASE WHEN archive_limits.until_ms<=? THEN excluded.until_ms ELSE archive_limits.until_ms END
   RETURNING attempts`).bind(client,now+attemptWindow,now,now).all()
  if(results[0].attempts>15)return loginPage('Слишком много попыток. Повторите вход через 15 минут.',429)
  if(!submitted)return loginPage('Неверный пароль.',401)
  const expected=await sign(await hmacKey(password,['sign']),'BodyChek sign in')
  if(!await crypto.subtle.verify('HMAC',await hmacKey(submitted,['verify']),expected,authEncoder.encode('BodyChek sign in')))return loginPage('Неверный пароль.',401)
  await env.DB.prepare('DELETE FROM archive_limits WHERE client=?').bind(client).run()
  const expires=Math.floor(now/1000)+sessionDuration
  const payload=expires+'.'+hex(crypto.getRandomValues(new Uint8Array(16)))
  const value=payload+'.'+hex(await sign(key,payload))
  return redirect(authCookie(request,value,sessionDuration).header)
 }
 if(path==='/bodycheck-logout'&&request.method==='POST')return redirect(cookie.header)
 const value=request.headers.get('cookie')?.split(';').map(item=>item.trim()).find(item=>item.startsWith(cookie.name+'='))?.slice(cookie.name.length+1)
 const match=value?.match(/^(\d{10,12}\.[0-9a-f]{32})\.([0-9a-f]{64})$/)
 if(match&&Number(match[1].split('.')[0])>Date.now()/1000){
  const signature=Uint8Array.from(match[2].match(/../g),byte=>parseInt(byte,16))
  if(await crypto.subtle.verify('HMAC',key,signature,authEncoder.encode(match[1])))return
 }
 return request.method==='GET'&&(path==='/'||path==='/login')?loginPage():denied()
}
async function archive(request,env){
 const out=(body,status=200)=>Response.json(body,{status,headers:archiveHeaders})
 const fail=(error,status=400)=>out({error},status)
 if(request.method==='OPTIONS')return new Response(null,{headers:archiveHeaders})
 const origin=request.headers.get('origin')
 const mime=request.headers.get('content-type')?.split(';')[0]
 const trusted=origin===archiveHeaders['Access-Control-Allow-Origin']||origin===new URL(request.url).origin
 if(request.method!=='POST'||!(mime==='application/json'||(mime==='text/plain'&&trusted)))return fail('Неверный запрос')
 const db=env.DB
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 const {op,week,player,data,version,confirm}=await request.json()
 if(op==='staff'){
  const [positions,assignments]=await Promise.all([
   db.prepare('SELECT id,name FROM staff_positions').all(),
   db.prepare('SELECT player,position FROM staff_assignments').all()
  ])
  return out({positions:positions.results,assignments:Object.fromEntries(assignments.results.map(r=>[r.player,r.position]))})
 }
 if(op==='addPosition'){
  const name=typeof data==='string'?data.normalize('NFKC').trim().replace(/\s+/g,' '):''
  if(!name||name.length>80)return fail('Введите название должности до 80 символов')
  const id=name.toLocaleLowerCase('ru')
  const result=await sql('INSERT INTO staff_positions(id,name) VALUES(?,?) ON CONFLICT(id) DO NOTHING',id,name).run()
  if(!result.meta.changes)return fail('Такая должность уже есть',409)
  return out({id,name},201)
 }
 if(op==='assignPosition'){
  if(typeof player!=='string'||!/^\d{1,12}$/.test(player)||typeof data!=='string'||data.length>160)return fail('Некорректное назначение')
  if(!data){
   await sql('DELETE FROM staff_assignments WHERE player=?',player).run()
  }else{
   const result=await sql('INSERT INTO staff_assignments(player,position) SELECT ?,id FROM staff_positions WHERE id=? ON CONFLICT(player) DO UPDATE SET position=excluded.position',player,data).run()
   if(!result.meta.changes)return fail('Должность не найдена',404)
  }
  return out({ok:true})
 }
 if(op==='reset'){
  if(confirm!=='СБРОСИТЬ')return fail('Подтвердите сброс',403)
  if(week!=='all'&&!/^\d{4}-\d\d-\d\d$/.test(week))return fail('Выберите неделю')
  await sql("UPDATE reports SET payload='{}',version=version+1 WHERE week=? OR ?='all'",week,week).run()
  return out({ok:true})
 }
 if(op==='list')return out({weeks:(await db.prepare("SELECT DISTINCT week FROM reports WHERE payload<>'{}' ORDER BY week DESC").all()).results.map(r=>r.week)})
 if(!/^\d{4}-\d\d-\d\d$/.test(week))return fail('Неверная неделя')
 if(op==='read'){
  const rows=await sql('SELECT player,payload,version FROM reports WHERE week=?',week).all()
  const values={},versions={}
  for(const r of rows.results){values[r.player]=JSON.parse(r.payload);versions[r.player]=r.version}
  return out({values,versions})
 }
 if(op!=='save'||typeof player!=='string'||! /^(?:[0-9]{1,12}|notes)$/.test(player)||!Number.isSafeInteger(version)||!data||typeof data!=='object'||Array.isArray(data))return fail('Ошибка записи')
 if(Object.keys(data).some(k=>!(/^(?:[0-9]|1[0-5]|imports)$/.test(k))))return fail('Неизвестное поле')
 for(const [k,v] of Object.entries(data)){
  if(k==='imports'){
   if(!Array.isArray(v)||v.some(x=>!x||typeof x.action!=='string'||typeof x.clock!=='string'||typeof x.period!=='string'||typeof x.open!=='string'||typeof x.date!=='string'||typeof x.key!=='string'||!Number.isSafeInteger(x.points)||!/^https?:\/\//i.test(x.open)||!/^\d{4}-\d\d-\d\d$/.test(x.date)))return fail('Ошибка списка снимков')
  }else if(!['string','boolean','number'].includes(typeof v))return fail('Неверный формат')
 }
 const payload=JSON.stringify(data)
 if(new TextEncoder().encode(payload).length>1800000)return fail('Слишком большой отчёт')
 const result=await (version===0?sql('INSERT INTO reports VALUES(?,?,?,1) ON CONFLICT(week,player) DO NOTHING',week,player,payload):sql('UPDATE reports SET payload=?,version=version+1 WHERE week=? AND player=? AND version=?',payload,week,player,version)).run()
 if(!result.meta.changes)return fail('Запись уже изменена. Обновите неделю и повторите.',409)
 return out({version:version+1})
}
// Only the shared Render deployment uses the existing BodyCheck worker.
// Forward public Fotora identifiers only, never browser cookies or headers.
async function fotoraRelay(path,url){
 const album=path==='/list'&&/^https:\/\/(?:www\.)?fotora\.ru\/uploaded\/?\?/.test(url)
 const image=/^https:\/\/s\.fotora\.ru\/[\w-]+\.(?:png|jpe?g|webp|gif|avif)$/i
 if(!album&&!(path==='/image'&&image.test(url)))return null
 if(album){
  const id=new URL(url).searchParams.get('ID')
  if(!id||!/^[\w-]{1,100}$/.test(id))return null
  url='https://fotora.ru/uploaded/?ID='+id
 }
 const r=await fetch('https://bodycheck-lokan.transparenttoast1024.chatgpt.site'+path,{
  method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({url}),
  redirect:'error',signal:AbortSignal.timeout(album?18000:30000)
 })
 if(!r.ok)return null
 if(!album)return r.headers.get('content-type')?.startsWith('application/octet-stream')?r:null
 const rows=await r.json()
 if(!Array.isArray(rows)||!rows.length||!rows.every(x=>typeof x?.image==='string'&&image.test(x.image)))return null
 return rows.map(({image})=>({key:image,name:'Fotora',open:image,image}))
}
export default {async fetch(request,env){
 const path=new URL(request.url).pathname
 try{
  const publicCheck=request.method==='POST'&&(path==='/list'||path==='/image')
  const blocked=publicCheck?null:await guard(request,env,path)
  if(blocked)return blocked
 }catch{
  return request.method==='GET'?loginPage('Вход временно недоступен.',503):new Response(null,{status:503,headers:authHeaders})
 }
 if(path==='/archive'){
  try{return await archive(request,env)}catch(err){console.error(err.message);return Response.json({error:'База временно недоступна'},{status:503,headers:archiveHeaders})}
 }
 if(path==='/')return new Response(requirePassword||env.BODYCHECK_PASSWORD?page.replace('action="/bodycheck-logout" hidden','action="/bodycheck-logout"'):page,
  {headers:{...authHeaders,'Content-Type':'text/html;charset=utf-8'}})
 if(request.method!=='POST')return new Response(null,{status:404})
 try{
  const {url}=await request.json()
  const relay=env.FOTORA_RELAY&&typeof url==='string'?await fotoraRelay(path,url).catch(()=>null):null
  if(path==='/list')return json(relay||await list(url))
  if(path==='/image'){
   let r
   try{r=relay||await get(url)}catch(err){
    if(!url.startsWith('https://cdn.pixsafe.online/pixsafe/albums/'))throw err
    r=await get(url.replace('https://cdn.pixsafe.online/','https://pixsafe.online/s3/'))
   }
   const type=r.headers.get('content-type')||''
   if(!/^image\/(png|jpe?g|webp|avif|gif)/i.test(type)&&!type.includes('octet-stream'))throw Error("Нет доступа к изображению")
   return new Response(r.body,{headers:{'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Access-Control-Allow-Origin':'https://mr-lokan.github.io'}})
  }
 }catch(e){return json({error:e.message})}
 return new Response(null,{status:404})
}}
