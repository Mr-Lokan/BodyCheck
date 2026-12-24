import assert from 'node:assert/strict'
import {connect} from './postgres.mjs'
import {pathToFileURL} from 'node:url'
export async function migrate(client,source){
 const weeks=async()=>[...(await source('list')).weeks].sort()
 const list=await weeks()
 let count=0
 for(const week of list){
  assert.match(week,/^\d{4}-\d{2}-\d{2}$/)
  const {values,versions}=await source('read',week)
  for(const [player,row] of Object.entries(values)){
   assert.match(player,/^(notes|\d{1,12})$/)
   await client.query('INSERT INTO reports VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[week,player,JSON.stringify(row),versions[player]])
   count++
  }
  const actual=await client.query('SELECT * FROM reports WHERE week=$1',[week])
  const check={values:{},versions:{}}
  for(const r of actual.rows){check.values[r.player]=JSON.parse(r.payload);check.versions[r.player]=r.version}
  assert.deepEqual(check,{values,versions})
  assert.deepEqual(await source('read',week),check)
 }
 assert.deepEqual(await weeks(),list)
 return {weeks:list.length,records:count}
}
export async function source(op,week){
 const res=await fetch('https://bodycheck-lokan.transparenttoast1024.chatgpt.site/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,week}),signal:AbortSignal.timeout(30000)})
 if(!res.ok)throw Error('Source unavailable')
 return res.json()
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=await connect()
 const client=await pool.connect()
 try{
  await client.query('BEGIN')
  await client.query('LOCK TABLE reports IN SHARE ROW EXCLUSIVE MODE')
  const counts=await migrate(client,source)
  await client.query('COMMIT')
  console.log('Verified',counts)
 }catch(err){
  await client.query('ROLLBACK')
  console.error('Import rolled back. Check conflicting records and source availability.',err.code)
  process.exitCode=1
 }finally{client.release();await pool.end()}
}
