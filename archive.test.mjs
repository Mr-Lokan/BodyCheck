import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import app from './server.mjs'
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync('drizzle/0000_archive.sql','utf8'))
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
await call('reset',{week:'all',confirm})
assert.equal((await call('list')).weeks.length,0)
console.log('Public archive checks passed')

for(const [origin,status] of [['https://mr-lokan.github.io',200],['https://other.example',400]]){
 const r=await app.fetch(new Request('https://localhost/archive',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({op:'list'})}),{DB})
 assert.equal(r.status,status)
}
