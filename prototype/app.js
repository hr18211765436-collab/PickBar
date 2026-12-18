const $=id=>document.getElementById(id), scene=$('scene'),card=$('card'),modal=$('modal')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(icon,label,fn,cl='',show=false)=>`<button class="${cl}" aria-label="${esc(label)}" ${show?'':'data-tip="'+esc(label)+'"'} onclick="${fn}">${icons[icon]||''}${show?esc(label):''}</button>`
const opts=(a,v)=>a.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('')
const original='Retrieval practice strengthens memory by asking learners to recall information, rather than simply rereading it.'
let selected=original,theme='浅色',model='豆包',models=['豆包','自定义 API','本地模型'],page=0,refs=[],draft='',turns=[],pinned=false,record=true,tid=0,session=0,word=false,brand=1,editing=-1,adding=false,custom=[],dbl='翻译',title='翻译',timer
const pages=['划词','截图','提问','对话'],tools=['翻译','解释','提问','朗读','复制','追加引用'],symbols=['Languages','Sparkles','MessageSquareText','Volume2','Copy','Plus']
let order=[0,1,2,3,4,5],disabled=[],saved=[{id:-1,name:'如何用主动回忆复习？',star:true,turns:[{q:'如何用主动回忆复习？',a:'读完一段后合上书，试着用自己的话复述。再打开书，核对遗漏的内容。',refs:[]}]}]
function toast(t){let el=$('toast');(modal.open?modal:document.body).append(el);el.innerText=t;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,2400)}
function chromeUI(){
$('nav').innerHTML=pages.map((x,i)=>btn(['MousePointer2','ScanLine','MessageSquareText','MessagesSquare'][i],x,'go('+i+')',i===page?'active':'',true)).join('')
$('tools').innerHTML=btn('History','历史记录','settings(7)')+btn(document.body.classList.contains('dark')?'Sun':'Moon','切换主题','dark()')+btn('Settings','设置','settings(0)')
$('logo').src='brand/'+brand+'.svg'
}
function dark(v){theme=v||(theme==='浅色'?'深色':'浅色');document.body.classList.toggle('dark',theme==='深色'||theme==='跟随系统'&&matchMedia('(prefers-color-scheme:dark)').matches);chromeUI()}
function go(n){cn=base=ctx=null;shapes=[];undo=[];redo=[];
page=n;chromeUI();scene.className='';scene.innerHTML=card.innerHTML='';card.removeAttribute('style');draft='';turns=[];refs=[];pinned=false;session=0;adding=false;editing=-1
$('hint').textContent=['拖选英文体验划词，或直接点击浮栏','在图上拖动标注，双击翻译','可粘贴文字或图片','尝试追问或切换模型'][n]
if(n===0){selected=original;article();action('翻译')}
if(n===1)capture()
if(n===2){title='提问';render(true)}
if(n===3){title='对话';turns=[{q:'这段话对复习有什么启发？',refs:[original],a:'尝试把重读换成主动回忆。读完后先合上书，再试着复述。'},{q:'能举个例子吗？',refs:[],a:'学完一个新概念，先写下它的定义和一个例子，再对照原文检查遗漏。第二天重复一次。'}];render()}
}
function article(){
scene.innerHTML=`<article><div class="row label">${icons.BookOpen} FIELD NOTES　 /　 08</div><h1>How we remember<br>what we learn</h1><small>Learning science　 ·　 4 min read</small><hr><div id="text"><p>Familiarity can be misleading. A page may look familiar even when its ideas are hard to recall.</p><p><mark>${original}</mark></p></div><div class="bar" id="wordbar"></div><p>One simple approach is to close the book and write down what you remember.</p></article>`
$('wordbar').innerHTML=order.filter(i=>!disabled.includes(i)).map(i=>btn(symbols[i],tools[i],'pick('+i+')',i===2?'primary':'',word)).join('')
scene.querySelector('article').onmouseup=e=>{if(e.target.closest('button'))return;let s=getSelection().toString().trim();if(s){selected=s;scene.querySelector('mark').style.background='transparent';toast('已选中 '+s.length+' 个字符')}}
}
function pick(i){if(i===3)return speak(selected);if(i===4)return copy(selected);if(i===5||adding){adding=false;refs.push(selected);render(true);return}action(tools[i])}
const pic=v=>v.startsWith('data:image/png;base64,')
function copy(s){navigator.clipboard.writeText(s).then(()=>toast('已复制')).catch(()=>toast('浏览器未允许复制'))}
function speak(s){speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(s);const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith(/[一-鿿]/.test(s)?'zh':'en'));if(!voice)return toast('没有可用的本地语音');u.voice=voice;speechSynthesis.speak(u)}
function action(t,v=selected){
if(!v)return
title=t;session=0;refs=[v];turns=[];draft=''
if(t!=='提问'){turns.push({refs,m:model,q:'',a:response(t,refs)});refs=[]}
render(t==='提问')
}
function response(t,r){
if(r.some(pic)||turns.some(x=>x.refs.some(pic))){
if(t==='提取文字')return 'npm run dev\nError: Cannot find module “vite”\ncode: MODULE_NOT_FOUND'
if(t==='翻译')return '错误：找不到模块 “vite”。请检查当前项目中是否已安装所需依赖。'
return '示例中的终端找不到 vite。先确认当前目录包含 package.json，再按项目锁文件安装依赖。\n\npnpm install\npnpm dev'
}
if(t==='翻译')return '提取练习让学习者主动回忆信息，而非简单地反复阅读，从而加深记忆。'
return turns.length?'可以从一个两分钟的小练习开始。合上书，写出三个要点，再打开书核对。隔天重新尝试，看看哪些部分还需要复习。':'这段话讲的是「主动回忆」。尝试自己找回知识的过程，能帮助你巩固记忆。比如读完一章后，先不看书，用自己的话概括核心观点。'
}
function render(focus=false){
card.innerHTML=`<div class="top"><b>${esc(title)}</b><div class="row">${btn('Pin','置顶','pinned=!pinned;render()',pinned?'active':'')}${btn('X','关闭','closeCard()')}</div></div>
<div class="scroll">${turns.map((x,i)=>`<div>${x.refs.map(v=>`<div class="quote">${pic(v)?'<img src="'+esc(v)+'">':esc(v)}</div>`).join('')}${x.q?'<div class="bubble">'+esc(x.q)+'</div>':''}<div class="answer"><div class="row muted"><img src="brand/${brand}.svg" width="19">${esc(x.m||model)} · 示例</div><h3>${i===0&&!x.q?esc(title)+'结果':''}</h3>${esc(x.a).replace(/\n\npnpm install\npnpm dev/,'<pre>pnpm install<br>pnpm dev</pre>').replaceAll('\n','<br>')}</div><div class="row tight actions">${btn('Copy','复制','copy(turns['+i+'].a)')+btn('RotateCcw','重新生成','regen('+i+')')+btn('Volume2','朗读','speak(turns['+i+'].a)')+btn('Trash2','删除','turns.splice('+i+',1);render()')}</div></div>`).join('')}</div>
<div class="compose"><div class="chips">${refs.map((v,i)=>`<div class="chip row tight"><button title="点击图片继续标注" onclick="editRef(${i})">${pic(v)?'<img src="'+esc(v)+'">':esc(v.slice(0,30))}</button>${btn('X','移除','refs.splice('+i+',1);render(true)')}</div>`).join('')}</div>
<textarea id="input" rows="${turns.length?1:3}" placeholder="${turns.length?'继续提问…':'有什么想问的？'}"></textarea><div class="row">${btn('Plus','添加引用','more()')}<select aria-label="切换模型" onchange="model=this.value;toast('模拟切换 · 保留上下文')">${opts(models,model)}</select>${btn('ArrowUp','发送','send()','primary')}</div></div>`
let el=$('input');el.value=draft;el.oninput=()=>draft=el.value;el.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();send()}}
if(focus)el.focus()
let s=card.querySelector('.scroll');s.scrollTop=s.scrollHeight
card.querySelector('.top').onpointerdown=e=>{if(e.target.closest('button,select'))return;let r=card.getBoundingClientRect();let move=p=>Object.assign(card.style,{position:'fixed',left:Math.max(0,Math.min(innerWidth-r.width,r.left+p.clientX-e.clientX))+'px',top:Math.max(0,Math.min(innerHeight-r.height,r.top+p.clientY-e.clientY))+'px'});window.addEventListener('pointermove',move);window.addEventListener('pointerup',()=>window.removeEventListener('pointermove',move),{once:true})}
}
function closeCard(){if(draft&&!confirm('放弃草稿？'))return;card.innerHTML='';if(!scene.innerHTML)go(0)}
function regen(i){let x=turns[i];x.m=model;x.a=x.a.startsWith('换个角度看')?response(title,x.refs):'换个角度看，'+x.a;render()}
function more(){let p=card.querySelector('.pop');if(p)return p.remove();card.querySelector('.compose').insertAdjacentHTML('beforeend','<div class="pop">'+btn('ScanLine','再次截图','adding=true;capture()', '',true)+btn('MousePointer2','再次划词','adding=true;scene.className=\'\';article();render();toast(\'选中文字后点击浮栏加号\')','',true)+btn('Image','导入图片','upload()','',true)+'</div>')}
function send(){
if(!draft.trim())return toast('请输入问题')
if(turns.length&&turns.at(-1).m&&turns.at(-1).m!==model&&!confirm('模拟切换服务商，继续使用已有上下文？'))return
let a=response('提问',refs);turns.push({q:draft,refs,a,m:model});refs=[];draft='';title='对话'
if(record){if(!session)session=++tid;let prev=saved.find(x=>x.id===session);saved=saved.filter(x=>x!==prev);saved.unshift({id:session,name:turns.find(x=>x.q).q,star:prev?.star,turns:structuredClone(turns)})}render(true)
}
function upload(){let el=document.createElement('input');el.type='file';el.accept='image/*';el.onchange=()=>loadFile(el.files[0]);el.click()}
async function loadFile(file){try{let im=await createImageBitmap(file),c=document.createElement('canvas'),k=Math.min(1,2048/Math.max(im.width,im.height));c.width=im.width*k;c.height=im.height*k;c.getContext('2d').drawImage(im,0,0,c.width,c.height);im.close();refs.push(c.toDataURL());render(true)}catch{toast('无法打开图片')}}
document.onpaste=e=>{if(modal.open||scene.querySelector('canvas'))return;let f=e.clipboardData.files[0];if(f?.type.startsWith('image/')){e.preventDefault();if(!card.innerHTML)go(2);loadFile(f)}}
function editRef(i){if(pic(refs[i])){editing=i;adding=true;capture(refs[i])}else{let s=prompt('引用文字',refs[i]);if(s){refs[i]=s;render(true)}}}


// Keep hover labels out of scrollable panels, including modal dialogs.
const tip=document.createElement('div')
tip.id='hoverLabel'
let tipTimer
function hideTip(){clearTimeout(tipTimer);tip.remove()}
document.addEventListener('pointerover',e=>{
 const button=e.target.closest('[data-tip]')
 if(!button||button.contains(e.relatedTarget))return
 hideTip()
 tipTimer=setTimeout(()=>{
  if(!button.isConnected||!button.matches(':hover'))return
  tip.textContent=button.dataset.tip
  ;(button.closest('dialog')||document.body).append(tip)
  const r=button.getBoundingClientRect()
  tip.style.left=Math.max(5,Math.min(document.documentElement.clientWidth-tip.offsetWidth-5,r.x+(r.width-tip.offsetWidth)/2))+'px'
  tip.style.top=(r.top>tip.offsetHeight+10?r.top-tip.offsetHeight-7:r.bottom+7)+'px'
 },350)
})
document.addEventListener('pointerout',e=>{
 const b=e.target.closest('[data-tip]')
 if(b&&!b.contains(e.relatedTarget))hideTip()
})
for(const name of ['pointerdown','scroll','resize','blur','keydown'])window.addEventListener(name,hideTip,true)
