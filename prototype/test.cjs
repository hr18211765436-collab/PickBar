const puppeteer=require('puppeteer-core'),assert=require('node:assert'),path=require('node:path')
;(async()=>{
const b=await puppeteer.launch({executablePath:process.env.ASKNOW_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--disable-background-networking']})
try{
const p=await b.newPage(),errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.setViewport({width:1280,height:820})
await p.goto(require('url').pathToFileURL(path.resolve(__dirname,'index.html')).href)
const click=s=>p.click('[aria-label="'+s+'"]'),ev=s=>p.evaluate(s)
console.log(errors)
await p.screenshot({path:path.join(__dirname,'asknow-start.png')})
await click('截图')
let box=await (await p.$('canvas')).boundingBox()
async function draw(){await p.mouse.move(box.x+15,box.y+173);await p.mouse.down();await p.mouse.move(box.x+335,box.y+209,{steps:10});await p.mouse.up()}
await draw();await click('撤销');assert.equal(await ev('shapes.length'),0);await click('重做')
await p.mouse.move(5,5);await p.screenshot({path:path.join(__dirname,'asknow-shot.png')})
await ev('paint(true);window.expected=cn.toDataURL()');await p.click('#bar .primary');assert(await ev('refs[0]===expected'));assert(await ev('refs[0]!==undefined && pic(refs[0])'))
await p.type('#input','Why?');await click('添加引用');await click('再次划词');await click('追加引用');assert(await ev('refs.length===2&&draft==="Why?"'))
await click('发送');await p.type('#input','next');await p.keyboard.press('Enter');assert.equal(await ev('turns.length'),2)
await click('历史记录');await p.click('#history .item:last-child button');assert.equal(await ev('turns.length'),2)
await click('设置');for(let j=0;j<9;j++)await ev('settings('+j+')')
await click('关闭设置');await click('切换主题')
await ev('go(2);more()');await click('再次截图');await click('完成标注');await p.click('.chip button');await p.waitForFunction('base.width===1440');await click('箭头');await draw();await click('完成标注')
assert.equal(await ev('refs.length'),1)
await p.setViewport({width:390,height:844});await ev('go(0)');console.log(await ev('document.documentElement.scrollWidth'))
assert.deepEqual(errors,[]);console.log('PASS')
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})


