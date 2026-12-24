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
export default {async fetch(request){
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
