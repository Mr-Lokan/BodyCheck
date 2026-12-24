import pg from 'pg'
export async function connect(){
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:8,connectionTimeoutMillis:8000})
 pool.on('error',err=>console.error('PostgreSQL',err.code))
 await pool.query(`CREATE TABLE IF NOT EXISTS reports(
   week text NOT NULL, player text NOT NULL, payload text NOT NULL,
   version integer NOT NULL CHECK(version>0), PRIMARY KEY(week,player))`)
 return pool
}
// Only the archive's fixed SQL templates use question marks as parameters.
export function adapter(client){
 return {prepare(sql){
  let n=0,params=[]
  const query=sql.replaceAll('?',()=>'$'+(++n))
  return {
   bind(...args){params=args;return this},
   async all(){return {results:(await client.query(query,params)).rows}},
   async run(){return {meta:{changes:(await client.query(query,params)).rowCount}}}
  }
 }}
}
