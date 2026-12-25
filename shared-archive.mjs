import {request as httpsRequest} from 'node:https'

// Only the existing BodyCheck archive and its own sign-in routes are shared.
// The browser stays on the Render origin. No redirects to the storage host.
const upstream='bodycheck-lokan.transparenttoast1024.chatgpt.site'
const routes=new Set(['GET /login','POST /login','POST /archive','POST /bodycheck-logout'])
export function sharedArchive(req,res,path,body){
 if(!routes.has(req.method+' '+path))return false
 const origin=req.headers.origin
 if(req.method==='POST'&&((origin&&origin!=='https://bodycheck-lokan.onrender.com')||
    !['same-origin','none',undefined].includes(req.headers['sec-fetch-site']))){
  res.writeHead(403).end()
  return true
 }
 const headers={'content-length':body.length}
 if(req.headers['content-type'])headers['content-type']=req.headers['content-type']
 if(req.headers.cookie&&path!=='/login')headers.cookie=req.headers.cookie
 const fail=()=>{
  if(res.headersSent){res.destroy();return}
  res.writeHead(502,{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}).end(JSON.stringify({error:'Нет связи с общим архивом. Обновите страницу и проверьте данные.'}))
 }
 const remote=httpsRequest({hostname:upstream,path,method:req.method,headers,signal:AbortSignal.timeout(30000)},reply=>{
  const out={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
  for(const key of ['content-type','content-security-policy','set-cookie'])if(reply.headers[key])out[key]=reply.headers[key]
  if(reply.statusCode===303)out.location=path==='/login'?'/#weekly':'/'
  res.writeHead(reply.statusCode,out)
  reply.on('error',()=>res.destroy()).pipe(res)
 })
 remote.on('error',fail)
 remote.end(body)
 return true
}
