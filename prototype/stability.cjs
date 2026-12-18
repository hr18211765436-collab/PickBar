const puppeteer=require('puppeteer-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await puppeteer.launch({executablePath:process.env.ASKNOW_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:['--disable-background-networking']})
try{
const p=await b.newPage(),errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.goto(require('url').pathToFileURL(__dirname+'/index.html').href)
const ev=s=>p.evaluate(s),click=s=>p.click('[aria-label="'+s+'"]')
await ev('window.setTimeout=((original)=>(fn,ms,...args)=>original(fn,ms===350?1:ms,...args))(window.setTimeout)')
let jumps=0,count=0,tips=0
for(const width of [464,690,1280]){
await p.setViewport({width,height:621})
for(let n of [0,1,2,3]){
await ev('go('+n+')')
for(const el of await p.$$('button[data-tip]')){
await p.mouse.move(1,1)
await el.evaluate(e=>e.scrollIntoView({block:'nearest'}))
const measure=e=>[...document.querySelectorAll('main,#card,.scroll,.compose,#scene,canvas,#bar')].flatMap(x=>[x.offsetLeft,x.offsetTop,x.clientWidth,x.clientHeight,x.scrollWidth,x.scrollHeight])
const before=await el.evaluate(measure)
await el.hover()
await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
if(await ev("!!$('hoverLabel')"))tips++
const after=await el.evaluate(measure)
count++
if(String(before)!==String(after)){if(jumps<5) console.log(width,n,await el.evaluate(e=>e.dataset.tip),before.filter((x,i)=>x!==after[i]),after.filter((x,i)=>x!==before[i]));jumps++}
}
}}
console.log({count,jumps,tips})
assert.equal(jumps,0)
await p.setViewport({width:690,height:621})
await ev('go(1)')
const box=await (await p.$('canvas')).boundingBox()
const move=(x,y)=>p.mouse.move(box.x+x,box.y+y,{steps:3})
const tap=(x,y,n=1)=>p.mouse.click(box.x+x,box.y+y,{count:n})
const drag=async(x,y,u,v)=>{await move(x,y);await p.mouse.down();await move(u,v);await p.mouse.up()}
await move(40,30);await p.mouse.down();await move(410,220);await move(190,100);await p.mouse.up()
assert(await ev('Math.abs(bounds(shapes[0])[2]*cn.clientWidth/cn.width-150)<2'))
await tap(460,210);await tap(100,30);await drag(190,100,260,120)
assert(await ev('Math.abs(bounds(shapes[0])[2]*cn.clientWidth/cn.width-220)<2'))
await click('文字');await tap(160,160);await p.waitForSelector('#annotation',{timeout:1500})
await p.keyboard.sendCharacter('测试文字');await p.keyboard.press('Enter')
await tap(180,178,2);await p.waitForSelector('#annotation',{timeout:1500})
await p.keyboard.sendCharacter('修改内容');await p.keyboard.press('Enter')
assert(await ev("shapes[1].txt==='修改内容'"))
await drag(370,198,430,230);await drag(190,180,210,200)
assert(await ev("shapes[1].x>175*shapes[1].k && bounds(shapes[1])[2]>260*shapes[1].k"))
await click('箭头');await drag(535,242,490,65)
await click('编号');await tap(450,125)
await p.mouse.move(0,0)

await ev('go(2)')
assert(await ev("getComputedStyle($('input')).outlineStyle==='none' && !!card.querySelector('.compose button + select')"))
await p.keyboard.type('1');await p.keyboard.down('Shift');await p.keyboard.press('Enter');await p.keyboard.up('Shift')
assert(await ev("draft.length===2"))
assert.deepEqual(errors,[])
console.log('PASS')
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
