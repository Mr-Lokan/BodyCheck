import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
mkdirSync('docs',{recursive:true})
writeFileSync('docs/.nojekyll','')
writeFileSync('docs/index.html',readFileSync('index.html','utf8').replace('/*ENGINE*/',()=>readFileSync('engine.js','utf8')))
