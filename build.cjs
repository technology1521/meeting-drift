'use strict'
const {readFileSync,writeFileSync,mkdirSync} = require('node:fs')
const {join} = require('node:path')
const {createHash} = require('node:crypto')
const read = name => readFileSync(join(__dirname,name),'utf8').replace(/\r\n?/g,'\n').trimEnd()
const sources = {
  STYLE:'web/style.css', ENGINE:'engine.js', EXPORT:'export.js', FINDER:'finder.js',
  POSTER:'web/poster.js', STATE:'web/state.js', TEXT:'web/text.js', UI:'web/ui.js'
}
const icon = 'data:image/svg+xml;base64,'+Buffer.from(read('web/favicon.svg')).toString('base64')
const hashes = {style:[],script:[]}
const html = read('web/page.html').replace(/\/\*([A-Z]+)\*\//g,(_,key)=>{
  if (key==='ICON') return icon
  const source = '\n'+read(sources[key])+'\n'
  if (/<\/(?:script|style)\b/i.test(source)) throw Error('Unexpected closing tag')
  const hash = createHash('sha256').update(source).digest('base64')
  hashes[key==='STYLE'?'style':'script'].push("'sha256-"+hash+"'")
  return source
}).replace('SCRIPT_HASHES',hashes.script.join(' ')).replace('STYLE_HASHES',hashes.style.join(' '))+'\n'
const file = 'docs/index.html'
if (process.argv.includes('--check')) {
  if (readFileSync(join(__dirname,file),'utf8')!==html) throw Error('Rebuild with node build.cjs')
} else {
  mkdirSync(join(__dirname,'docs'),{recursive:true})
  writeFileSync(join(__dirname,file),html)
}
console.log(file,Buffer.byteLength(html),'bytes')
