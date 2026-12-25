import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import app from './server.mjs'
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync('drizzle/0000_archive.sql','utf8'))
db.exec(fs.readFileSync('drizzle/0001_staff_positions.sql','utf8'))
const DB={prepare(sql){
 const stmt=db.prepare(sql)
 let params=[]
 return {bind(...a){params=a;return this},first(){return stmt.get(...params)},all(){return {results:stmt.all(...params)}},run(){return {meta:stmt.run(...params)}}}
},batch(q){return q.map(x=>x.run())}}
const week='2026-12-21',player='5341'
async function call(op,args={},status=200){
 const r=await app.fetch(new Request('https://localhost/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,week,player,...args})}),{DB})
 assert.equal(r.status,status,op)
 return r.json()
}
const data={14:'120',10:'40'}
await call('save',{data,version:0})
assert.deepEqual((await call('read')).values[player],data)
await call('save',{data,version:0},409)
const confirm='СБРОСИТЬ'
await call('reset',{},403)
await call('reset',{confirm:'ошибка'},403)
assert.equal((await call('list')).weeks.length,1)
await call('reset',{confirm})
assert.equal((await call('list')).weeks.length,0)
await call('save',{data,version:1},409)
await call('save',{data,version:2})
const position=await call('addPosition',{data:' Старший  врач '},201)
assert.deepEqual(position,{id:'старший врач',name:'Старший врач'})
await call('addPosition',{data:'СТАРШИЙ ВРАЧ'},409)
await call('assignPosition',{data:'нет такой должности'},404)
await call('assignPosition',{data:position.id})
await call('reset',{week:'all',confirm})
assert.equal((await call('list')).weeks.length,0)
assert.deepEqual(await call('staff'),{positions:[position],assignments:{[player]:position.id}})
await call('assignPosition',{data:''})
assert.deepEqual(await call('staff'),{positions:[position],assignments:{}})
console.log('Public archive checks passed')

for(const [origin,status] of [['https://mr-lokan.github.io',200],['https://other.example',400]]){
 const r=await app.fetch(new Request('https://localhost/archive',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({op:'list'})}),{DB})
 assert.equal(r.status,status)
}
const gated={DB,BODYCHECK_PASSWORD:'test-only-password',BODYCHECK_SESSION_KEY:'test-only-session-key-0123456789'}
const request=(path,init)=>app.fetch(new Request('https://localhost'+path,init),gated)
const login=(password,client='198.51.100.1')=>request('/login',{
 method:'POST',headers:{'cf-connecting-ip':client,'sec-fetch-site':'same-origin'},body:new URLSearchParams({password})
})
assert.match(await (await request('/')).text(),/Пароль доступа/)
assert.equal((await request('/archive',{method:'POST',body:'{}'})).status,401)
for(const path of ['/image','/list'])assert.equal((await request(path,{method:'POST',headers:{origin:'https://mr-lokan.github.io','sec-fetch-site':'cross-site'},body:'{}'})).status,200)
assert.equal((await login('wrong')).status,401)
const loggedIn=await login(gated.BODYCHECK_PASSWORD)
assert.equal(loggedIn.status,303)
const session=loggedIn.headers.get('set-cookie')
assert.match(session,/^__Host-bodycheck=.*; HttpOnly; SameSite=Strict; Secure$/)
const cookie=session.split(';')[0]
const archiveRequest=(cookie,site='same-origin')=>request('/archive',{
 method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','Sec-Fetch-Site':site},body:'{"op":"list"}'
})
assert.equal((await archiveRequest(cookie)).status,200)
assert.equal((await archiveRequest(cookie.slice(0,-1)+(cookie.endsWith('a')?'b':'a'))).status,401)
assert.equal((await archiveRequest(cookie,'cross-site')).status,401)
const loggedOut=await request('/bodycheck-logout',{method:'POST',headers:{Cookie:cookie,'Sec-Fetch-Site':'same-origin'}})
assert.match(loggedOut.headers.get('set-cookie'),/Max-Age=0/)
for(let i=0;i<15;i++)assert.equal((await login('wrong','198.51.100.2')).status,401)
assert.equal((await login(gated.BODYCHECK_PASSWORD,'198.51.100.2')).status,429)
console.log('Password gate, session cookie, and login throttling checks passed')
