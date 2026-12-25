import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
mkdirSync('docs',{recursive:true})
writeFileSync('docs/.nojekyll','')
let page=readFileSync('index.html','utf8').replace('/*REPORT_XLSX*/',()=>readFileSync('report-xlsx.js','utf8'))
if(process.env.BODYCHECK_API){
 const api=new URL(process.env.BODYCHECK_API)
 if(api.protocol!=='https:'||api.href!==api.origin+'/')throw Error('Expected an HTTPS origin')
 page=page.replace(/const backend=onPages.*$/m,()=> 'const backend=onPages?'+JSON.stringify(api.origin)+":''")
}
writeFileSync('docs/index.html',page.replace('/*ENGINE*/',()=>readFileSync('engine.js','utf8')))
