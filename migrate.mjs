import assert from 'node:assert/strict'
import {connect} from './postgres.mjs'
import {pathToFileURL} from 'node:url'
export async function migrate(client,source){
 const weeks=async()=>[...(await source('list')).weeks].sort()
 const staff=await source('staff')
 for(const {id,name} of staff.positions)await client.query('INSERT INTO staff_positions(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,name])
 for(const [player,id] of Object.entries(staff.assignments))await client.query('INSERT INTO staff_assignments(player,position) VALUES($1,$2) ON CONFLICT DO NOTHING',[player,id])
 const positions=(await client.query('SELECT id,name FROM staff_positions')).rows
 const assignments=Object.fromEntries((await client.query('SELECT player,position FROM staff_assignments')).rows.map(r=>[r.player,r.position]))
 assert.deepEqual(assignments,staff.assignments)
 assert.deepEqual(Object.fromEntries(positions.map(r=>[r.id,r.name])),Object.fromEntries(staff.positions.map(r=>[r.id,r.name])))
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
 assert.deepEqual((await source('staff')).assignments,assignments)
 return {weeks:list.length,records:count,positions:positions.length,assignments:Object.keys(assignments).length}
}
let session
export async function source(op,week){
 if(!session){
  const password=process.env.IMPORT_PASSWORD
  if(!password)throw Error('Set IMPORT_PASSWORD for the current site')
  const login=await fetch('https://bodycheck-lokan.transparenttoast1024.chatgpt.site/login',{method:'POST',body:new URLSearchParams({password}),redirect:'manual',signal:AbortSignal.timeout(30000)})
  if(login.status!==303||!login.headers.get('set-cookie'))throw Error('Source login failed')
  session=login.headers.get('set-cookie').split(';')[0]
 }
 const res=await fetch('https://bodycheck-lokan.transparenttoast1024.chatgpt.site/archive',{method:'POST',headers:{cookie:session,'Content-Type':'application/json'},body:JSON.stringify({op,week}),signal:AbortSignal.timeout(30000)})
 if(!res.ok)throw Error('Source unavailable')
 return res.json()
}
// Render Free has no pre-deploy hook. Only bootstrap a new, empty target.
export async function bootstrap(pool,read=source){
 const client=await pool.connect()
 try{
  await client.query('BEGIN')
  await client.query('LOCK TABLE reports, staff_positions, staff_assignments IN SHARE ROW EXCLUSIVE MODE')
  await client.query('CREATE TABLE IF NOT EXISTS bodycheck_imports (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
  const claimed=await client.query("INSERT INTO bodycheck_imports(name) VALUES('d1-v1') ON CONFLICT DO NOTHING")
  if(claimed.rowCount){
   const existing=await client.query('SELECT 1 FROM reports LIMIT 1')
   if(existing.rowCount)throw Error('Target not empty. Disable IMPORT_D1_ONCE and verify manually.')
   const counts=await migrate(client,read)
   if(!counts.records)throw Error('Empty source. Review before publishing.')
   console.log('Verified initial archive',counts)
  }
  await client.query('COMMIT')
 }catch(e){
  await client.query('ROLLBACK')
  throw Error('Initial import aborted: '+(e.code||'check source and target'))
 }finally{client.release()}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const pool=await connect()
 const client=await pool.connect()
 try{
  await client.query('BEGIN')
  await client.query('LOCK TABLE reports, staff_positions, staff_assignments IN SHARE ROW EXCLUSIVE MODE')
  const counts=await migrate(client,source)
  await client.query('COMMIT')
  console.log('Verified',counts)
 }catch(err){
  await client.query('ROLLBACK')
  console.error('Import rolled back. Check conflicting records and source availability.',err.code)
  process.exitCode=1
 }finally{client.release();await pool.end()}
}
