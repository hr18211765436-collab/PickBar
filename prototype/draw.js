let cn,ctx,base,shapes=[],undo=[],redo=[],active=-1,tool=0,color='#fa574e',weight=4
const names=['矩形','箭头','直线','画笔','文字','马赛克','编号','移动'],ids=['Square','ArrowUpRight','Minus','Pencil','Type','Grid3X3','ListOrdered','Move']
function capture(url){
card.innerHTML='';scene.className='capture';shapes=[];undo=[];redo=[];active=-1;tool=0
scene.innerHTML='<div class="row" style="justify-content:space-between;margin-bottom:10px"><small>'+(url?'编辑引用图片':'模拟截图 · 终端')+'</small><small>Ctrl + Z 撤销　·　Esc 取消</small></div><canvas width="1440" height="720"></canvas><div id="bar" class="bar"></div><div class="row props" id="props"></div>'
cn=scene.querySelector('canvas');ctx=cn.getContext('2d');base=document.createElement('canvas');base.width=1440;base.height=720
if(url){let image=new Image();image.onload=()=>{cn.width=base.width=image.width;cn.height=base.height=image.height;cn.style.maxWidth=Math.min(760,innerHeight*.58*image.width/image.height)+'px';cn.style.margin='auto';base.getContext('2d').drawImage(image,0,0);paint()};image.src=url}
else{
let b=base.getContext('2d');b.fillStyle='#1a1c23';b.fillRect(0,0,1440,720);b.fillStyle='#282b34';b.fillRect(0,0,1440,88);b.font='28px Segoe UI';b.fillStyle='#e2e6ee';b.fillText('〉_     Windows PowerShell                      ×       ＋',38,55)
let lines=['PS C:\\Workspace\\demo> npm run dev','> demo@1.0.0 dev','> vite','','Error: Cannot find module “vite”','    at Module._resolveFilename (node:internal/modules)','    at Module._load (node:internal/modules)','    code: MODULE_NOT_FOUND','','Node.js v24.22.3']
b.font='31px Consolas';lines.forEach((s,i)=>{b.fillStyle=i===4?'#ff9089':i===0?'#a2e5cb':i===7?'#fad08d':'#ccd1df';b.fillText(s,52,162+53*i)});paint()}
bar()
let start=null,old
const pt=e=>{let r=cn.getBoundingClientRect();return [(e.clientX-r.x)*cn.width/r.width,(e.clientY-r.y)*cn.height/r.height]}
cn.onpointerdown=e=>{
if(e.button)return
let [x,y]=pt(e),k=cn.width/cn.clientWidth
if(tool===7){active=shapes.findLastIndex(s=>{let [a,b,w,h]=bounds(s);return x>=a-12*k&&x<=a+w+12*k&&y>=b-12*k&&y<=b+h+12*k});paint();if(active<0)return;old=structuredClone(shapes[active])}
else{
let txt=tool===4?prompt('标注文字'):tool===6?String(shapes.filter(s=>s.t===6).length+1):''
if(tool===4&&!txt)return
backup();shapes.push({x,y,X:x,Y:y,k,t:tool,c:color,w:weight*k,txt,p:[[x,y]]});active=shapes.length-1;paint();if(tool===4||tool===6)return
}
if(tool===7)backup()
start=[x,y];cn.setPointerCapture(e.pointerId)}
cn.onpointermove=e=>{if(!start)return;let [x,y]=pt(e),s=shapes[active]
if(tool===7){let dx=x-start[0],dy=y-start[1];Object.assign(s,{x:old.x+dx,y:old.y+dy,X:old.X+dx,Y:old.Y+dy,p:old.p.map(([a,b])=>[a+dx,b+dy])})}
else{s.X=x;s.Y=y;s.p.push([x,y])}paint()}
cn.onpointerup=cn.onpointercancel=()=>{if(!start)return;start=null;let s=shapes[active];if(tool!==7&&s&&s.p.length<2){shapes=undo.pop();active=-1}paint()}
cn.ondblclick=()=>{if(tool!==4&&tool!==7&&dbl!=='无操作')finish(dbl)}
}
function bar(){
$('bar').innerHTML=ids.map((x,i)=>btn(x,names[i],'tool='+i+';active=-1;bar();paint()',tool===i?'active':'')).join('')+'<i></i>'+btn('Undo2','撤销','step(false)')+btn('Redo2','重做','step(true)')+btn('Trash2','删除所选','del()')+'<i></i>'+(adding?btn('Check','完成标注','finish()','primary'):['翻译','提取文字','解释','提问'].map((x,i)=>btn(['Languages','ScanLine','Sparkles','MessageSquareText'][i],x,"finish('"+x+"')",i===3?'primary':'')).join(''))+btn('X','取消','cancelDraw()')
$('props').innerHTML='<small>'+names[tool]+'　</small>'+['#fa574e','#fdb52b','#21bf87','#4986ff','#ffffff'].map(c=>`<button aria-label="${c}" class="dot" style="background:${c};border:1px solid #8885" onclick="color='${c}';bar()"></button>`).join('')+`<input aria-label="颜色" type="color" value="${color}" oninput="color=this.value"><input aria-label="粗细" type="range" min="1" max="12" value="${weight}" oninput="weight=+this.value">`
}
function backup(){undo.push(structuredClone(shapes));redo=[]}
function step(forward){let a=forward?redo:undo;if(a.length){(forward?undo:redo).push(shapes);shapes=a.pop();active=-1;paint()}}
function del(){if(active>=0){backup();shapes.splice(active,1);active=-1;paint()}}
function bounds(s){let xs=[s.x,s.X,...s.p.map(p=>p[0])],ys=[s.y,s.Y,...s.p.map(p=>p[1])];if(s.txt)return [s.x,s.y-15*s.k,s.t===4?s.txt.length*20*s.k:0,25*s.k];return [Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]}
function paint(clean=false){
ctx.clearRect(0,0,cn.width,cn.height);ctx.drawImage(base,0,0)
shapes.forEach((s,i)=>{let {x,y,X,Y,c,w,t,k,txt}=s,b=bounds(s),a=Math.atan2(Y-y,X-x),d=7*k+2*w
ctx.save();ctx.strokeStyle=ctx.fillStyle=c;ctx.lineWidth=w;ctx.lineJoin=ctx.lineCap='round';ctx.beginPath()
if(!t)ctx.strokeRect(...b)
if(t===1||t===2){ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();if(t===1){ctx.beginPath();ctx.moveTo(X,Y);for(let j of [-.5,.5])ctx.lineTo(X-d*Math.cos(a+j),Y-d*Math.sin(a+j));ctx.fill()}}
if(t===3){s.p.forEach(p=>ctx.lineTo(...p));ctx.stroke()}
if(t===5&&b[2]&&b[3]){let m=document.createElement('canvas');m.width=Math.max(1,b[2]/(w+7*k));m.height=Math.max(1,b[3]/(w+7*k));m.getContext('2d').drawImage(cn,...b,0,0,m.width,m.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(m,...b)}
if(txt){ctx.font='bold '+(13*k+w)+'px Segoe UI';ctx.textBaseline='middle';if(t===6){ctx.arc(x,y,11*k+w,0,Math.PI*2);ctx.fill();ctx.fillStyle='white';ctx.textAlign='center'}ctx.fillText(txt,x,y)}
ctx.restore()})
if(!clean&&tool===7&&active>=0){ctx.save();ctx.strokeStyle='#58aaff';ctx.setLineDash([6,6]);ctx.strokeRect(...bounds(shapes[active]));ctx.restore()}
}
function leave(){scene.innerHTML='';scene.className='';cn=base=ctx=null;shapes=[];undo=[];redo=[];page=2;chromeUI();$('hint').textContent='点击引用图片继续标注'}
function finish(t){paint(true);let img=cn.toDataURL();leave();if(adding){if(editing>=0)refs[editing]=img;else refs.push(img);editing=-1;adding=false;render(true)}else action(t,img)}
function cancelDraw(){leave();if(adding){adding=false;editing=-1;render(true)}else go(0)}
document.onkeydown=e=>{if(modal.open||!scene.querySelector('canvas'))return;if(e.key==='Escape')cancelDraw();if(e.key==='Delete')del();if(e.ctrlKey&&['z','y'].includes(e.key)){e.preventDefault();step(e.key==='y'||e.shiftKey)}}
go(0)

