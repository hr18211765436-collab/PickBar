// Windows integration probe. Only queries the isolated test browser's process.
const puppeteer=require('puppeteer-core'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const output=execFileSync('cargo',['test','--manifest-path','src-tauri/Cargo.toml','--release','--locked','--lib','--no-run','--message-format=json'],{encoding:'utf8',maxBuffer:16*1024*1024})
const test=output.trim().split('\n').map(s=>JSON.parse(s)).find(o=>o.executable&&o.target.name==='pickbar_lib').executable
;(async()=>{
 const electron=process.env.ASKNOW_ELECTRON
 const b=await puppeteer.launch({executablePath:electron||process.env.ASKNOW_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:false,defaultViewport:null,
  args:electron?[path.join(__dirname,'electron-capture.cjs')]:['--disable-background-networking','--window-position=-6000,-4000','--window-size=960,700','--app=about:blank']})
 try{
  const [p]=await b.pages()
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>
   body{margin:0;font:16px/26px "Microsoft YaHei";background:white}
   main{margin:70px 80px;width:710px}p{margin:14px 0}a{color:#2255aa}
   td{padding:10px 0;width:320px}
  </style><main>
   <p>已完成第三轮精细化优化，并更新了桌面上的 <a href="#example">即问 AskNow.exe</a></p>
   <p>这次重点解决了你截图中体现的识别差距。</p>
   <table><tr><td>按住 Alt</td><td>暂停识别</td></tr></table>
  </main>`)
  const samples=await p.evaluate(async()=>{
   // Nested wrappers similar to a long conversation in a virtualised editor.
   for(let n=0;n<36;n++){
    const wrapper=document.createElement('div')
    wrapper.setAttribute('role','group')
    wrapper.append(document.body.firstElementChild)
    document.body.append(wrapper)
   }
   await document.fonts.ready
   function sample(node,offset){
    const range=document.createRange()
    range.selectNodeContents(node)
    const r=node.nodeType===3?range.getBoundingClientRect():node.getBoundingClientRect()
    return {point:[r.x+(offset??r.width/2),r.y+r.height/2].map(v=>Math.round(v*devicePixelRatio)),
     rect:[r.x,r.y,r.width,r.height].map(v=>Math.round(v*devicePixelRatio))}
   }
   const first=document.querySelector('p'),cell=document.querySelector('td')
   return [sample(first.firstChild),sample(first.firstChild),sample(first.querySelector('a')),sample(first.nextElementSibling,500),sample(cell.firstChild),sample(cell,180),sample(first,610)]
  })
  const points=[samples[0].point,...samples.map(s=>s.point)]
  const raw=execFileSync(test,['browser_geometry','--ignored','--nocapture'],{encoding:'utf8',timeout:20000,
   env:{...process.env,ASKNOW_TEST_PID:String(b.process().pid),ASKNOW_POINTS:JSON.stringify(points)}})
  const hits=raw.split(/\r?\n/).filter(s=>s.startsWith('HIT ')).map(s=>JSON.parse(s.slice(s.indexOf('['))))
  const initial=hits.shift()
  assert.equal(hits.length,samples.length)
  if(process.env.TRACE_CAPTURE)console.log(raw)
  for(let i=1;i<samples.length;i++){
   assert(hits[i].some(r=>[r.x,r.y,r.w,r.h].every((v,j)=>Math.abs(v-samples[i].rect[j])<=2)),
    'Missing native rectangle '+samples[i].rect+' in '+JSON.stringify(hits[i]))
  }
  // Replay only the synthetic page and its measured Windows geometry in the
  // production overlay. Force one cold result even on pre-warmed machines.
  const shot=await p.screenshot({encoding:'base64'})
  const scale=await p.evaluate(()=>devicePixelRatio)
  await p.setRequestInterception(true)
  p.on('request',req=>{
   const u=new URL(req.url()),file=u.pathname==='/'?'index.html':u.pathname.slice(1)
   if(u.hostname!=='localhost'||!/^index\.html$|^assets\/[\w.-]+$/.test(file))return req.abort()
   req.respond({status:200,contentType:file.endsWith('js')?'text/javascript':file.endsWith('css')?'text/css':'text/html',body:fs.readFileSync(path.join(__dirname,'../dist',file))})
  })
  await p.evaluateOnNewDocument(({shot,samples,hits,initial})=>{
   const rect={x:0,y:0,w:Math.round(innerWidth*devicePixelRatio),h:Math.round(innerHeight*devicePixelRatio)}
   window.probes=0
   window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'capture'}},transformCallback:f=>f,invoke:async(cmd,a)=>{
    if(cmd==='get_config')return {center:{}}
    if(cmd==='get_effective_theme')return 'light'
    if(cmd==='get_capture_session')return {originX:0,originY:0,width:rect.w,height:rect.h,previewUrl:'data:image/png;base64,'+shot,
     scene:{screens:[rect],initial:[0,initial.filter(r=>r.h>rect.h*.75)],cursor:samples[0].point,windows:[{rect,children:[]}]}}
    if(cmd==='inspect_capture'){
     if(++window.probes===1)return hits[0].filter(r=>r.h>rect.h*.75)
     const i=samples.findIndex((s,i)=>i>0&&Math.abs(s.point[0]-a.x)<4&&Math.abs(s.point[1]-a.y)<4)
     return hits[i]||[]
    }
    return null
   }}
  },{shot,samples,hits,initial})
  await p.goto('http://localhost/?view=capture')
  async function check(i){
   const target=samples[i].rect
   function matches(target){
    const r=document.querySelector('.capture-marquee')?.getBoundingClientRect()
    return r&&[r.x,r.y,r.width,r.height].every((v,j)=>Math.abs(v*devicePixelRatio-target[j])<=2)
   }
   try{
    await p.waitForFunction(matches,{timeout:2000},target)
    await new Promise(resolve=>setTimeout(resolve,180))
    assert(await p.evaluate(matches,target))
   }catch(e){
    throw new Error('Expected '+target+' got '+await p.evaluate(()=>document.querySelector('.capture-marquee')?.style.cssText+' probes '+window.probes),{cause:e})
   }
  }
  const move=i=>p.mouse.move(...samples[i].point.map(n=>n/scale))
  await check(1)
  assert.equal(await p.evaluate(()=>window.probes),2)
  assert(await p.$('.crop-lens'))
  await move(1)
  await p.mouse.wheel({deltaY:-100});await check(6)
  await p.mouse.wheel({deltaY:100});await check(1)
  for(const i of [2,6,3,4,5,1]){await move(i);await check(i)}
  await p.keyboard.press('Tab')
  await p.waitForFunction(()=>document.querySelector('.capture-marquee').getBoundingClientRect().width===innerWidth,{timeout:1500})
  await p.keyboard.press('Tab');await check(1)
  console.log('PASS: '+(electron?'Electron':'Edge')+' raw geometry and capture overlay at '+scale+'x, cold hover, plain text, link, paragraph, cell, wheel and Tab')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
