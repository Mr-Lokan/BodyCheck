import {sharedArchive} from './shared-archive.mjs'
import './build.mjs'
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
const {default:app}=await import('./dist/server/index.js')
const railway=Boolean(process.env.RAILWAY_SERVICE_ID)
const host=railway?'0.0.0.0':process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8080)
const base='http://'+host+':'+port
const {BODYCHECK_PASSWORD,BODYCHECK_SESSION_KEY}=process.env
const checksOnly=(railway||process.env.CHECKS_ONLY==="yes")&&!process.env.DATABASE_URL&&!process.env.PGHOST
const domain=railway?process.env.RAILWAY_PUBLIC_DOMAIN:process.env.RENDER_EXTERNAL_HOSTNAME
const shared=checksOnly&&(railway?/^[a-z0-9-]+[.]up[.]railway[.]app$/.test(domain):domain==='bodycheck-lokan.onrender.com')
if(!checksOnly&&(!BODYCHECK_PASSWORD||!BODYCHECK_SESSION_KEY||BODYCHECK_SESSION_KEY.length<32))throw Error('Configure BODYCHECK_PASSWORD and BODYCHECK_SESSION_KEY (32+ characters)')
let pool,DB
if(process.env.DATABASE_URL||process.env.PGHOST){
 const {connect,adapter}=await import('./postgres.mjs')
 pool=await connect()
 if(process.env.IMPORT_D1_ONCE==='yes'){
  const {bootstrap}=await import('./migrate.mjs')
  await bootstrap(pool)
 }
 DB=adapter(pool)
}
const server=createServer(async(req,res)=>{
 try{
  // Render probes must not keep an idle Neon compute running.
  if(req.url==='/live'){res.writeHead(200).end('OK');return}
  if(req.url==='/health'){
   if(pool)await pool.query('SELECT 1')
   res.writeHead(pool?200:503).end(pool?'OK':'PostgreSQL not configured');return
  }
  if(checksOnly&&!shared&&new URL(req.url,base).pathname==='/archive'){
   res.writeHead(503,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify({error:'Архив пока не подключён. Используйте основной сайт для отчётов.'}))
   return
  }
  const parts=[]
  let size=0
  for await(const chunk of req){
   size+=chunk.length
   if(size>2000000){res.writeHead(413).end();return}
   parts.push(chunk)
  }
  if(shared&&sharedArchive(req,res,new URL(req.url,base).pathname,Buffer.concat(parts),domain))return
  delete req.headers['cf-connecting-ip']
  const request=new Request(base+req.url,{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(parts):undefined})
  const response=await app.fetch(request,{DB,BODYCHECK_PASSWORD,BODYCHECK_SESSION_KEY,BODYCHECK_CLIENT_IP:req.socket.remoteAddress,FOTORA_RELAY:shared})
  res.writeHead(response.status,Object.fromEntries(response.headers))
  if(response.body)Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res)
  else res.end()
 }catch{res.writeHead(503).end()}
}).listen(port,host,()=>console.log('BodyCheck  '+base))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>pool?.end()))
