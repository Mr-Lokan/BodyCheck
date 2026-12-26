const assert=require('node:assert/strict'),fs=require('node:fs')
const html=fs.readFileSync('index.html','utf8')
const code=html.slice(html.indexOf('async function pool('),html.indexOf('if(new URLSearchParams(location.search)'))
const test=new Function('assert',`
let files=[],done=0,allow=false
const node=()=>({append(){},replaceChildren(){},insertRow(){return {cells:[{},{}]}},textContent:''}),nodes={},$=id=>nodes[id]??=node(),document={createTextNode:node,createElement:node,createDocumentFragment:node}
const attempts=new Map(),loads=new Map(),setTimeout=fn=>fn(),priced=x=>x,summary=()=>{},render=()=>{}
async function api(path,url){
 const count=(attempts.get(url)||0)+1;attempts.set(url,count)
 if(url==='u9'&&!allow||url==='u4'&&count<3)throw Error('timeout')
 return [url+'a',url+'b','shared'].map(key=>({key,image:key}))
}
async function analyze(f){
 let count=(loads.get(f.key)||0)+1;loads.set(f.key,count)
 if(f.key==='u8b'&&!allow||f.key==='u2a'&&count<2)throw Error('network')
 return {points:1}
}
${code}
return async()=>{
 assert.equal(inputLinks('https://a.ru/ahttps://b.ru/b').length,2)
 const links=Array.from({length:120},(_,i)=>'u'+i)
 beginAlbums([...links,'u1'])
 await scanBatch()
 assert.equal(files.length,239)
 assert.equal(files.filter(f=>f.result).length,238)
 assert.equal(albums[9].error,'timeout')
 assert.equal(albums[8].failed,1)
 assert.equal($('retryMissing').hidden,false)
 assert.equal(attempts.get('u4'),3)
 files[0].result.points=17
 allow=true
 await scanBatch()
 assert.equal(files.length,241)
 assert.equal(files.filter(f=>f.result).length,241)
 assert.equal(new Set(files.map(f=>f.key)).size,241)
 assert.equal(files[0].result.points,17)
 assert.equal(loads.get('shared'),1)
 assert.equal(attempts.get('u1'),1)
 assert.equal($('retryMissing').hidden,true)
 console.log('121 links, 241 unique files, automatic and selective retry OK')
}
`)(assert)
test().catch(e=>{console.error(e);process.exitCode=1})
