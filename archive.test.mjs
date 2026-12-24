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
const env={DB,ARCHIVE_TEAM:'test-team',ARCHIVE_OWNER:'test-owner'}
const week='2026-12-21',player='5341'
async function call(op,auth,args={},status=200){
 const r=await app.fetch(new Request('https://localhost/archive',{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+auth},body:JSON.stringify({op,week,player,...args})}),env)
 assert.equal(r.status,status,op)
 return r.json()
}
await call('read','',{},401)
const team=(await call('login','',{password:env.ARCHIVE_TEAM})).token
const owner=(await call('login','',{password:env.ARCHIVE_OWNER})).token
const data={14:'120',10:'40'}
await call('save',team,{data,version:0})
assert.deepEqual((await call('read',owner)).values[player],data)
await call('save',owner,{data,version:0},409)
const confirm='СБРОСИТЬ'
await call('reset',team,{password:env.ARCHIVE_TEAM,confirm},403)
await call('reset',owner,{password:env.ARCHIVE_TEAM,confirm},403)
await call('reset',owner,{password:env.ARCHIVE_OWNER},403)
assert.equal((await call('list',team)).weeks.length,1)
await call('reset',owner,{password:env.ARCHIVE_OWNER,confirm})
assert.equal((await call('list',owner)).weeks.length,0)
await call('read',team,{},401)
await call('save',owner,{data,version:1},409)
await call('save',owner,{data,version:2})
await call('reset',owner,{week:'all',password:env.ARCHIVE_OWNER,confirm})
assert.equal((await call('list',owner)).weeks.length,0)
console.log('Archive checks passed')
