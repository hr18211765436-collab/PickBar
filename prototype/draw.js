let cn,ctx,base,shapes=[],undo=[],redo=[],active=-1,tool=0,color='#fa574e',weight=4
const names=['矩形','箭头','直线','画笔','文字','马赛克','编号','移动'],ids=['Square','ArrowUpRight','Minus','Pencil','Type','Grid3X3','CircleNumber','Move']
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
let drag=null,frame=0
const scale=()=>cn.width/cn.getBoundingClientRect().width
const pt=e=>{let r=cn.getBoundingClientRect();return [(e.clientX-r.x)*scale(),(e.clientY-r.y)*scale()]}
function queue(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(cn&&cn.isConnected)paint()})}
cn.onpointerdown=e=>{
 if(e.button||drag)return
 if($('annotation')){$('annotation').blur();return}
 const [x,y]=pt(e),k=scale(),hit=target(x,y,k)

 if(hit){active=hit.i;drag={...hit,old:structuredClone(shapes[active]),x,y}}
 else{
  active=-1
  if(tool===7){paint();return}
  const s={x,y,X:x,Y:y,k,t:tool,c:color,w:weight*k,txt:'',p:[[x,y]]}
  if(tool===4){
   s.font=13*k+s.w;s.x=Math.max(0,Math.min(x,cn.width-105*k));s.y=Math.max(0,Math.min(y,cn.height-42*k))
   s.X=Math.min(cn.width,s.x+210*k);s.Y=s.y+38*k
   e.preventDefault();shapes.push(s);active=shapes.length-1;editText(true);return
  }
  if(tool===6){backup();s.txt=String(1+Math.max(0,...shapes.filter(z=>z.t===6).map(z=>+z.txt)));shapes.push(s);active=shapes.length-1;paint();return}
  drag={fresh:s,x,y}
 }
 cn.setPointerCapture(e.pointerId);paint()
}
function update(e){
 const [x,y]=pt(e),k=scale()
 if(!drag){cn.style.cursor=target(x,y,k)?.cursor||(tool===4?'text':'crosshair');return}
 const d=drag,dx=x-d.x,dy=y-d.y
 if(!d.changed){
  if(Math.hypot(dx,dy)<2*k)return
  backup();d.changed=true
  if(d.fresh){shapes.push(d.fresh);active=shapes.length-1}
 }
 const s=shapes[active],o=d.old
 if(d.fresh){s.X=x;s.Y=y;if(s.t===3)s.p.push([x,y])}
 else if(d.handle){
  const h=d.handle,[a,b,w,height]=bounds(o),min=s.t===4?32*k:4*k
  s.x=h.includes('w')?Math.min(a+dx,a+w-min):a
  s.X=h.includes('e')?Math.max(a+w+dx,a+min):a+w
  s.y=h.includes('n')?Math.min(b+dy,b+height-min):b
  s.Y=h.includes('s')?Math.max(b+height+dy,b+min):b+height
  if(s.t===4){
   if(h.length===2)s.font=Math.max(9*k,Math.min(100*k,o.font*(s.Y-s.y)/height))
   fit(s)
  }
 }else Object.assign(s,{x:o.x+dx,y:o.y+dy,X:o.X+dx,Y:o.Y+dy,p:o.p.map(([a,b])=>[a+dx,b+dy])})
 queue()
}
cn.onpointermove=update
cn.onpointerup=e=>{if(!drag)return;update(e);drag=null;paint()}
cn.onpointercancel=cn.onlostpointercapture=()=>{drag=null}
cn.ondblclick=e=>{
 const hit=target(...pt(e),scale())
 if(hit&&shapes[hit.i].t===4){active=hit.i;editText(false);return}
 if(tool!==4&&tool!==7&&!hit&&dbl!=='无操作')finish(dbl)
}
}
function handles(s){
 if(![0,4,5].includes(s.t))return []
 const [x,y,w,h]=bounds(s)
 return ['nw','n','ne','e','se','s','sw','w'].map((id,i)=>[id,x+w*[0,.5,1,1,1,.5,0,0][i],y+h*[0,0,0,.5,1,1,1,.5][i]])
}
function target(x,y,k){
 if(active>=0){
  for(const [h,a,b] of handles(shapes[active]))if(Math.abs(x-a)<7*k&&Math.abs(y-b)<7*k)return {i:active,handle:h,cursor:h+'-resize'}
 }
 for(let i=shapes.length-1;i>=0;i--){
  const s=shapes[i],[a,b,w,h]=bounds(s),pad=6*k
  if(x<a-pad||x>a+w+pad||y<b-pad||y>b+h+pad)continue
  if(tool===7||s.t===4||s.t===0&&Math.min(x-a,a+w-x,y-b,b+h-y)<pad||s.t===5&&tool===5)return {i,cursor:'move'}
 }
}
function lines(s){
 ctx.font='600 '+s.font+'px "Segoe UI","Microsoft YaHei",sans-serif'
 return s.txt.split('\n').flatMap(line=>{
  const out=[];let part=''
  for(const ch of line){if(part&&ctx.measureText(part+ch).width>s.X-s.x){out.push(part);part=''}part+=ch}
  return [...out,part]
 })
}
function fit(s){s.Y=Math.max(s.Y,s.y+lines(s).length*s.font*1.35)}
function editText(fresh){
 const s=shapes[active],old=structuredClone(s),input=document.createElement('textarea')
 input.id='annotation';input.setAttribute('aria-label','编辑标注文字')
 input.value=s.txt;input.spellcheck=false
 document.body.append(input)
 function layout(){
  const r=cn.getBoundingClientRect(),k=r.width/cn.width
  Object.assign(input.style,{left:r.x+s.x*k+'px',top:r.y+s.y*k+'px',width:(s.X-s.x)*k+'px',height:(s.Y-s.y)*k+'px',font:'600 '+s.font*k+'px/1.35 "Segoe UI","Microsoft YaHei",sans-serif',color:s.c})
 }
 input.oninput=()=>{s.txt=input.value;fit(s);layout()}
 window.addEventListener('resize',layout);window.addEventListener('scroll',layout,true)
 let cancel=false
 input.onkeydown=e=>{
  e.stopPropagation()
  if(e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey){e.preventDefault();cancel=e.key==='Escape';input.blur()}
 }
 input.onblur=()=>{
  window.removeEventListener('resize',layout);window.removeEventListener('scroll',layout,true);input.remove()
  const next=structuredClone(s)
  if(fresh)shapes.pop();else shapes[active]=old
  if(!cancel&&next.txt.trim()&&(fresh||next.txt!==old.txt)){backup();shapes[active]=next}
  else if(fresh)active=-1
  paint()
 }
 paint();layout();input.focus({preventScroll:true});input.select()
}
icons.CircleNumber='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="m10 9 2.5-1.5V17"/></svg>'
function bar(){
$('bar').innerHTML=ids.map((x,i)=>btn(x,names[i],'tool='+i+';active=-1;bar();paint()',tool===i?'active':'')).join('')+'<i></i>'+btn('Undo2','撤销','step(false)')+btn('Redo2','重做','step(true)')+btn('Trash2','删除所选','del()')+'<i></i>'+(adding?btn('Check','完成标注','finish()','primary'):['翻译','提取文字','解释','提问'].map((x,i)=>btn(['Languages','ScanLine','Sparkles','MessageSquareText'][i],x,"finish('"+x+"')",i===3?'primary':'')).join(''))+btn('X','取消','cancelDraw()')
$('props').innerHTML='<small>'+names[tool]+'　</small>'+['#fa574e','#fdb52b','#21bf87','#4986ff','#ffffff'].map(c=>`<button aria-label="${c}" class="dot" style="background:${c};border:1px solid #8885" onclick="color='${c}';bar()"></button>`).join('')+`<input aria-label="颜色" type="color" value="${color}" oninput="color=this.value"><input aria-label="粗细" type="range" min="1" max="12" value="${weight}" oninput="weight=+this.value">`
}
function backup(){undo.push(structuredClone(shapes));redo=[]}
function step(forward){let a=forward?redo:undo;if(a.length){(forward?undo:redo).push(shapes);shapes=a.pop();active=-1;paint()}}
function del(){if(active>=0){backup();shapes.splice(active,1);active=-1;paint()}}
function bounds(s){
 if(s.t===6){let r=11*s.k+s.w;return [s.x-r,s.y-r,2*r,2*r]}
 let a=Math.min(s.x,s.X),b=Math.min(s.y,s.Y),u=Math.max(s.x,s.X),v=Math.max(s.y,s.Y)
 if(s.t===3)for(let [x,y] of s.p){a=Math.min(a,x);b=Math.min(b,y);u=Math.max(u,x);v=Math.max(v,y)}
 return [a,b,u-a,v-b]
}
function paint(clean=false){
ctx.clearRect(0,0,cn.width,cn.height);ctx.drawImage(base,0,0)
shapes.forEach((s,i)=>{let {x,y,X,Y,c,w,t,k,txt}=s,b=bounds(s),a=Math.atan2(Y-y,X-x)
ctx.save();ctx.strokeStyle=ctx.fillStyle=c;ctx.lineWidth=w;ctx.lineJoin=ctx.lineCap='round';ctx.beginPath()
if(!t)ctx.strokeRect(...b)
if(t===2){ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()}
if(t===1){
 const len=Math.hypot(X-x,Y-y),head=Math.min(len*.45,Math.max(4*w,Math.min(9*w,len*.128))),neck=Math.min(w,head*.15)
 ctx.translate(x,y);ctx.rotate(a)
 ctx.moveTo(0,-neck*.12);ctx.lineTo(len-head*.9,-neck)
 ctx.lineTo(len-head,-head*.4);ctx.lineTo(len,0)
 ctx.lineTo(len-head,head*.4);ctx.lineTo(len-head*.9,neck)
 ctx.lineTo(0,neck*.12);ctx.closePath();ctx.fill()
}
if(t===3){s.p.forEach(p=>ctx.lineTo(...p));ctx.stroke()}
if(t===5&&b[2]&&b[3]){let m=document.createElement('canvas');m.width=Math.max(1,b[2]/(w+7*k));m.height=Math.max(1,b[3]/(w+7*k));m.getContext('2d').drawImage(cn,...b,0,0,m.width,m.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(m,...b)}
if(t===4&&!(i===active&&$('annotation'))){
 ctx.textBaseline='middle'
 lines(s).forEach((line,j)=>ctx.fillText(line,x,y+(j+.5)*s.font*1.35))
}
if(t===6){ctx.font='bold '+(13*k+w)+'px Segoe UI';ctx.textBaseline='middle';if(t===6){ctx.arc(x,y,11*k+w,0,Math.PI*2);ctx.fill();ctx.fillStyle='white';ctx.textAlign='center'}ctx.fillText(txt,x,y)}
ctx.restore()})
if(!clean&&active>=0&&shapes[active]&&!$('annotation')){
 const s=shapes[active],k=cn.width/cn.getBoundingClientRect().width
 if(!handles(s).length&&tool!==7)return
 ctx.save();ctx.lineWidth=k;ctx.strokeStyle='#418bff';ctx.fillStyle='white'
 if(s.t!==0){ctx.setLineDash([4*k,3*k]);ctx.strokeRect(...bounds(s));ctx.setLineDash([])}
 for(let [,x,y] of handles(s)){ctx.beginPath();ctx.arc(x,y,3.7*k,0,2*Math.PI);ctx.fill();ctx.stroke()}
 ctx.restore()
}
}
function leave(){scene.innerHTML='';scene.className='';cn=base=ctx=null;shapes=[];undo=[];redo=[];page=2;chromeUI();$('hint').textContent='点击引用图片继续标注'}
function finish(t){paint(true);let img=cn.toDataURL();leave();if(adding){if(editing>=0)refs[editing]=img;else refs.push(img);editing=-1;adding=false;render(true)}else action(t,img)}
function cancelDraw(){leave();if(adding){adding=false;editing=-1;render(true)}else go(0)}
document.onkeydown=e=>{if(modal.open||!scene.querySelector('canvas'))return;if(e.key==='Escape')cancelDraw();if(e.key==='Delete')del();if(e.ctrlKey&&['z','y'].includes(e.key)){e.preventDefault();step(e.key==='y'||e.shiftKey)}}
go(0)

