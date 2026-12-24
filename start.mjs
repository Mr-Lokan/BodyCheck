import './build.mjs'
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
const {default:app}=await import('./dist/server/index.js')
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8080)
const base='http://'+host+':'+port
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
  const parts=[]
  let size=0
  for await(const chunk of req){
   size+=chunk.length
   if(size>2000000){res.writeHead(413).end();return}
   parts.push(chunk)
  }
  const request=new Request(base+req.url,{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(parts):undefined})
  const response=await app.fetch(request,{DB})
  res.writeHead(response.status,Object.fromEntries(response.headers))
  if(response.body)Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res)
  else res.end()
 }catch{res.writeHead(503).end()}
}).listen(port,host,()=>console.log('BodyCheck  '+base))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>pool?.end()))
