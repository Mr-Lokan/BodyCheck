import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
let html=read('index.html','utf8').replace('/*REPORT_XLSX*/',()=>read('report-xlsx.js','utf8')).replace("const onPages=location.hostname==='mr-lokan.github.io'","const onPages=false").replace(/const backend=onPages.*?\r?\n/,"const backend=''\n").replace('/*ENGINE*/',()=>read('engine.js','utf8'))
mkdirSync('dist/server',{recursive:true})
const server=read('server.mjs','utf8')
html=html.replace('/*IMGUR*/',()=>server.slice(server.indexOf('const imgurFile='),server.indexOf('async function get(url)')))
write('dist/server/index.js',read('server.mjs','utf8').replace('/*PAGE*/""',()=>JSON.stringify(html)))
