import {connect,adapter} from './postgres.mjs'
import {migrate,source} from './migrate.mjs'
import app from './server.mjs'
import assert from 'node:assert/strict'
const pool=await connect(),client=await pool.connect()
try{
 await client.query('BEGIN')
 await client.query('CREATE TEMP TABLE reports (LIKE public.reports INCLUDING ALL) ON COMMIT DROP')
 for(const table of ['staff_positions','staff_assignments'])await client.query('CREATE TEMP TABLE '+table+' (LIKE public.'+table+' INCLUDING ALL) ON COMMIT DROP')
 const DB=adapter(client)
 const week='2026-12-21', player='5341'
 async function call(op,args={},status=200){
  const r=await app.fetch(new Request('http://localhost/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,week,player,...args})}),{DB})
  assert.equal(r.status,status)
  return r.json()
 }
 const data={14:'120',10:'40',15:'Проверка',8:true}
 await call('save',{data,version:0})
 assert.deepEqual((await call('read')).values[player],data)
 await call('save',{data,version:0},409)
 await call('save',{data,version:1})
 await call('reset',{},403)
 await call('reset',{confirm:'СБРОСИТЬ'})
 assert.equal((await call('list')).weeks.length,0)
 await call('save',{data,version:2},409)
 await client.query('TRUNCATE pg_temp.reports')
 const sample=async op=>op==='list'?{weeks:[week]}:op==='staff'?{positions:[{id:'test',name:'Test'}],assignments:{[player]:'test'}}:{values:{[player]:data},versions:{[player]:1}}
 assert.deepEqual(await migrate(client,sample),{weeks:1,records:1,positions:1,assignments:1})
 assert.deepEqual(await call('staff'),await sample('staff'))
 await client.query('TRUNCATE pg_temp.reports,pg_temp.staff_assignments,pg_temp.staff_positions')
 if(process.env.TEST_MIGRATION==='yes'){
  const counts=await migrate(client,source)
  assert.deepEqual(await migrate(client,source),counts)
  console.log('Verified live migration in temporary table',counts)
 }
 console.log('PostgreSQL checks passed')
}finally{await client.query('ROLLBACK');client.release();await pool.end()}
