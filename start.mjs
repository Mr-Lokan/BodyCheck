import './build.mjs'
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
const {default:app}=await import('./dist/server/index.js')
const host='127.0.0.1',port=Number(process.env.PORT||8080)
const base='http://'+host+':'+port
createServer(async(req,res)=>{
 try{
  let body=''
  for await(const chunk of req){body+=chunk;if(body.length>32000){res.writeHead(413).end();return}}
  const request=new Request(base+req.url,{method:req.method,body:req.method==='POST'?body:undefined})
  const response=await app.fetch(request)
  res.writeHead(response.status,Object.fromEntries(response.headers))
  if(response.body)Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res)
  else res.end()
 }catch{res.writeHead(400).end()}
}).listen(port,host,()=>console.log('BodyCheck  '+base))
