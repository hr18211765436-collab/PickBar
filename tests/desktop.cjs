// Production bundle, synthetic desktop and local Tauri IPC test doubles. No cloud calls.
const puppeteer=require('puppeteer-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
;(async()=>{
const b=await puppeteer.launch({executablePath:process.env.ASKNOW_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--disable-background-networking']})
try{
const p=await b.newPage(),errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
await p.setRequestInterception(true)
p.on('request',req=>{
 const u=new URL(req.url())
 if(u.hostname!=='localhost')return req.abort()
 const file=u.pathname==='/'?'index.html':u.pathname.slice(1)
 if(!/^index\.html$|^assets\/[\w.-]+$/.test(file))return req.abort()
 req.respond({status:200,contentType:file.endsWith('js')?'text/javascript':file.endsWith('css')?'text/css':'text/html',body:fs.readFileSync(path.join(__dirname,'../dist',file))})
})
await p.evaluateOnNewDocument(()=>{
 const listeners={},calls=window.calls=[]
 window.fire=(ev,payload)=>listeners[ev]({payload})
 window.__TAURI_INTERNALS__={transformCallback:f=>f,invoke:async(cmd,a)=>{
  calls.push({cmd,a})
  if(cmd==='plugin:event|listen'){listeners[a.event]=a.handler;return 1}
  if(cmd==='get_effective_theme')return 'light'
  if(cmd==='get_config')return {backend:'doubao',openai:{model:'test'},enabledActions:['ask','translate']}
  if(cmd==='get_capture_session'){
   const c=document.createElement('canvas');c.width=innerWidth;c.height=innerHeight
   c.getContext('2d').fillRect(0,0,c.width,c.height)
   return {originX:0,originY:0,width:c.width,height:c.height,previewUrl:c.toDataURL()}
  }
 }}
})
p.setDefaultTimeout(8000)
const ev=s=>p.evaluate(s)
const view=async(name,width,height)=>{await p.setViewport({width,height});await p.goto('http://localhost/?view='+name)}
await view('toolbar',360,48)
await p.waitForSelector('[title="添加到提问"]')
assert.equal(await ev("document.querySelectorAll('.toolbar-btn .lucide-message-square-text').length"),1)
assert.equal(await ev("document.querySelectorAll('.toolbar-btn .lucide-plus').length"),0)
await view('capture',1024,768)
await p.waitForFunction("calls.some(c=>c.cmd==='show_capture_window')")
const drag=async(x,y,u,v)=>{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(u,v,{steps:7});await p.mouse.up()}
await drag(100,100,700,445)
await p.waitForSelector('canvas')
await drag(140,160,340,280)
await p.click('[title="文字"]');await p.mouse.click(370,200)
await p.keyboard.sendCharacter('标注');await p.keyboard.press('Enter')
assert.deepEqual(await ev("Array.from(document.querySelectorAll('.ask-row:first-child button'),b=>b.title).slice(-5)"),['提取文字','识图翻译','解释','添加到提问','取消'])
assert.equal(await ev("new Set(Array.from(document.querySelectorAll('.ask-row:first-child button svg'),s=>{const r=s.getBoundingClientRect();return r.y+r.height/2})).size"),1)
assert(await p.$('[title="添加到提问"] svg.lucide-message-square-text'))
await p.click('[title="添加到提问"]')
assert.equal(await ev("calls.find(c=>c.cmd==='submit_screen_capture').a.action"),'ask')
const png=await ev("calls.find(c=>c.cmd==='submit_screen_capture').a.composite")
assert(png.startsWith('data:image/png;base64,'))
assert(await p.evaluate(async src=>{
 const img=new Image();img.src=src;await img.decode()
 const c=document.createElement('canvas');c.width=img.width;c.height=img.height
 const g=c.getContext('2d');g.drawImage(img,0,0)
 return img.width===600&&img.height===345&&g.getImageData(40,80,1,1).data[0]>180
},png))
await view('result',400,530)
await p.waitForSelector('.ask-composer')
await ev("fire('ask:add',{kind:'text',value:'示例引用'})")
await p.waitForSelector('.ask-refs span')
await p.type('.ask-composer textarea','Why?')
await p.evaluate(value=>fire('ask:add',{kind:'image',value}),png)
await ev("fire('ask:add',{kind:'text',value:'追加的文字'})")
await p.waitForSelector('.ask-refs img')
assert.equal(await ev("document.querySelector('.ask-composer textarea').value"),'Why?')
assert(!await ev("calls.some(c=>c.cmd==='ask_question')"))
await p.keyboard.press('Enter')
await p.waitForFunction("calls.some(c=>c.cmd==='ask_question')")
const req=await ev("calls.find(c=>c.cmd==='ask_question').a")
assert.equal(req.image,png);assert.match(req.reference,/示例引用.*追加的文字/s)
await p.evaluate(id=>{fire('ai:stream',{requestId:id,kind:'delta',text:'测试回答'});fire('ai:stream',{requestId:id,kind:'done'})},req.requestId)
await p.waitForFunction("document.body.innerText.includes('测试回答')")
await ev("fire('ask:add',{kind:'text',value:'对话中追加'})")
p.on('dialog',d=>d.accept())
await p.select('.ask-bottom select','open_ai_compatible')
await p.type('.ask-composer textarea','more');await p.keyboard.press('Enter')
await p.waitForFunction("calls.filter(c=>c.cmd==='ask_question').length===2")
const second=await ev("calls.filter(c=>c.cmd==='ask_question')[1].a")
assert.match(second.reference,/对话中追加/);assert.match(second.reference,/Why.*测试回答/s);assert.equal(second.backend,'open_ai_compatible')
await ev("fire('ask:reset',{})")
await p.waitForFunction("!document.querySelector('.ask-refs')")
await p.evaluate(value=>fire('ask:add',{kind:'image',value}),png)
await p.waitForSelector('.ask-refs img')
assert.equal(await ev("document.querySelectorAll('.ask-refs>div').length"),1)
assert.equal(await ev("document.querySelectorAll('.ask-question').length"),0)
assert.equal(await ev("calls.filter(c=>c.cmd==='ask_question').length"),2)
assert.deepEqual(errors,[])
console.log('PASS: capture, annotation pixels, delayed send, multi-reference, model switch, context')
} finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
