const page=/*PAGE*/""
const json=x=>Response.json(x,{headers:{"Cache-Control":"no-store","Access-Control-Allow-Origin":"https://mr-lokan.github.io"}})
async function get(url){
 for(let j=0;j<6;j++){
  const u=new URL(url)
  if(u.protocol!=="https:"||u.port||u.username||u.password||!(/^(drive\.google\.com|(?:[\w-]+\.)*googleusercontent\.com|(?:s\.)?fotora\.ru|(?:cdn\.)?pixsafe\.online|cloud-api\.yandex\.net|(?:[\w-]+\.)?disk\.yandex\.(ru|com)|[\w.-]+\.storage\.yandex\.net)$/.test(u.hostname)))throw Error("Неподдерживаемая ссылка")
  const r=await fetch(u.href,{redirect:'manual'})
  if(r.status>=300&&r.status<400&&r.headers.has('location')){url=new URL(r.headers.get('location'),u);continue}
  if(!r.ok)throw Error("Источник недоступен ("+r.status+"). Проверьте доступ по ссылке.")
  return r
 }
 throw Error("Слишком много перенаправлений")
}
async function list(link){
 const u=new URL(link),h=u.hostname
 let result=[]
 const add=(key,name,open,image)=>result.push({key,name,open,image})
 if(h==='drive.google.com'){
  const file=id=>add('g:'+id,'Google Диск','https://drive.google.com/file/d/'+id+'/view','https://drive.google.com/thumbnail?id='+id+'&sz=w1920')
  const folder=u.pathname.match(/folders\/([\w-]+)/)
  if(folder){
   const s=await (await get('https://drive.google.com/embeddedfolderview?id='+folder[1]+(u.searchParams.has('resourcekey')?'&resourcekey='+encodeURIComponent(u.searchParams.get('resourcekey')):''))).text()
   for(const m of s.matchAll(/https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\//g))file(m[1])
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
 else throw Error("Нужна ссылка Google Диска, Яндекс Диска, Fotora или Pixsafe")
 if(!result.length)throw Error("Нет доступных снимков. Проверьте права доступа.")
 return result
}
const archiveHeaders={'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://mr-lokan.github.io','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}
async function archive(request,env){
 const out=(body,status=200)=>Response.json(body,{status,headers:archiveHeaders})
 const fail=(error,status=400)=>out({error},status)
 if(request.method==='OPTIONS')return new Response(null,{headers:archiveHeaders})
 if(request.method!=='POST'||!request.headers.get('content-type')?.startsWith('application/json'))return fail('Неверный запрос')
 const db=env.DB,now=Date.now()
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 const {op,password,week,player,data,version,confirm}=await request.json()
 const token=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1]
 const session=token&&await sql('SELECT role FROM archive_sessions WHERE token=? AND expires>?',token,now).first()
 if(op!=='login'&&!session)return fail('Войдите в архив',401)
 if(op==='login'||op==='reset'){
  const client=(request.headers.get('cf-connecting-ip')||'default')+':'+op
  const counter=await sql('INSERT INTO archive_limits VALUES(?,1,?) ON CONFLICT(client) DO UPDATE SET attempts=CASE WHEN until_ms<=? THEN 1 ELSE attempts+1 END, until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END RETURNING attempts',client,now+300000,now,now).first()
  if(counter.attempts>6)return fail('Слишком много попыток. Повторите через 5 минут.',429)
  const role=typeof password==='string'&&password&&(password===env.ARCHIVE_OWNER?'owner':password===env.ARCHIVE_TEAM?'team':'')
  if(!role)return fail('Неверный пароль',403)
  if(op==='reset'){
   if(role!=='owner'||session.role!=='owner'||confirm!=='СБРОСИТЬ')return fail('Только для владельца',403)
   if(week!=='all'&&!/^\d{4}-\d\d-\d\d$/.test(week))return fail('Выберите неделю')
   await db.batch([sql("UPDATE reports SET payload='{}',version=version+1 WHERE week=? OR ?='all'",week,week),sql('DELETE FROM archive_sessions WHERE token<>?',token)])
   return out({ok:true})
  }
  const auth=crypto.randomUUID()+crypto.randomUUID()
  await db.batch([sql('DELETE FROM archive_limits WHERE client=? OR until_ms<=?',client,now),sql('DELETE FROM archive_sessions WHERE expires<=?',now),sql('INSERT INTO archive_sessions VALUES(?,?,?)',auth,role,now+43200000)])
  return out({token:auth,role})
 }
 if(op==='logout'){await sql('DELETE FROM archive_sessions WHERE token=?',token).run();return out({ok:true})}
 if(op==='list')return out({role:session.role,weeks:(await db.prepare("SELECT DISTINCT week FROM reports WHERE payload<>'{}' ORDER BY week DESC").all()).results.map(r=>r.week)})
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
   if(!Array.isArray(v)||v.some(x=>!x||typeof x.key!=='string'||!Number.isSafeInteger(x.points)||!/^https?:\/\//i.test(x.open)||!/^\d{4}-\d\d-\d\d$/.test(x.date)))return fail('Ошибка списка снимков')
  }else if(!['string','boolean','number'].includes(typeof v))return fail('Неверный формат')
 }
 const payload=JSON.stringify(data)
 if(new TextEncoder().encode(payload).length>1800000)return fail('Слишком большой отчёт')
 const result=await (version===0?sql('INSERT OR IGNORE INTO reports VALUES(?,?,?,1)',week,player,payload):sql('UPDATE reports SET payload=?,version=version+1 WHERE week=? AND player=? AND version=?',payload,week,player,version)).run()
 if(!result.meta.changes)return fail('Запись уже изменена. Обновите неделю и повторите.',409)
 return out({version:version+1})
}
export default {async fetch(request,env){
 if(new URL(request.url).pathname==='/archive'){
  try{return await archive(request,env)}catch(err){console.error(err.message);return Response.json({error:'База временно недоступна'},{status:503,headers:archiveHeaders})}
 }
 const path=new URL(request.url).pathname
 if(path==='/')return new Response(page,{headers:{'content-type':'text/html;charset=utf-8','referrer-policy':'no-referrer'}})
 if(request.method!=='POST')return new Response(null,{status:404})
 try{
  const {url}=await request.json()
  if(path==='/list')return json(await list(url))
  if(path==='/image'){
   let r
   try{r=await get(url)}catch(err){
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
