import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
let html=read('index.html','utf8').replace('/*ENGINE*/',()=>read('engine.js','utf8'))
mkdirSync('dist/server',{recursive:true})
write('dist/server/index.js',read('server.mjs','utf8').replace('/*PAGE*/""',()=>JSON.stringify(html)))
