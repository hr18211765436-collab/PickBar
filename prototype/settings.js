const tabs=['外观与主题','划词工具栏','截图设置','AI 模型','提示词管理','自定义操作','快捷键','历史记录','关于即问']
let promptText='优先回答用户的问题，结合引用内容和图片标注，用简体中文解释。',period='30 天'
function row(a,b){return '<div class="item"><div>'+a+'</div>'+b+'</div>'}
function settings(i){
if(!modal.open)modal.showModal()
let html=''
if(i===0)html=row('主题','<select onchange="dark(this.value)">'+opts(['浅色','深色','跟随系统'],theme)+'</select>')+row('结果窗口','<button onclick="card.removeAttribute(\'style\');toast(\'尺寸已重置\')">重置尺寸</button>')+'<h4>应用图标 · 候选</h4><div class="row logos">'+['墨黑蓝','瓷白绿','墨黑橙'].map((s,i)=>`<button class="${brand===i+1?'active':''}" onclick="brand=${i+1};chromeUI();settings(0)"><img src="brand/${i+1}.svg">${s}</button>`).join('')+'</div>'
if(i===1)html=row('显示文字',`<input type="checkbox" ${word?'checked':''} onchange="word=this.checked;refreshBar()">`)+order.map((j,k)=>row(esc(tools[j]),btn('ArrowUp','上移','up('+k+')')+`<input type="checkbox" ${disabled.includes(j)?'':'checked'} onchange="disabled=this.checked?disabled.filter(x=>x!==${j}):[...disabled,${j}];refreshBar()">`)).join('')
if(i===2)html=row('双击选区','<select onchange="dbl=this.value">'+opts(['翻译','提问','解释','无操作'],dbl)+'</select>')+row('图片处理','仅发送标注后画面')+row('标注工具','矩形、箭头、直线、画笔、文字、马赛克、编号')
if(i===3)html='<small>此处仅模拟配置名称，请勿填写真实凭据。</small>'+models.map((m,j)=>row(esc(m),`<button onclick="model=models[${j}];settings(3);if(card.innerHTML)render()">${m===model?'当前模型':'切换'}</button>`)).join('')+'<div class="item"><input id="newModel" placeholder="模型名称"><button onclick="addModel()">添加模型</button></div>'
if(i===4)html='<h4>全局提示词</h4><textarea rows="6" oninput="promptText=this.value">'+esc(promptText)+'</textarea><small>仅预览编辑体验，模拟回答不调用模型。</small>'
if(i===5)html='<p>新建操作后，可在划词工具栏试用。</p><input id="op" placeholder="操作名称，如总结"><p><textarea id="optext" rows="4" placeholder="输入提示词"></textarea></p><button class="primary" onclick="addOp()">添加到工具栏</button>'+custom.map(x=>row(esc(x.name),esc(x.p))).join('')
if(i===6)html='<small>快捷键示意，不会注册系统热键。</small>'+[['截图','Alt + S'],['独立查词','Alt + Q'],['独立提问','Alt + A'],['发送','Enter'],['换行','Shift + Enter']].map(a=>row(...a)).join('')
if(i===7)html='<input placeholder="搜索会话" oninput="historyList(this.value)"><div id="history"></div>'+row('记录主动对话',`<input type="checkbox" ${record?'checked':''} onchange="record=this.checked">`)+row('保留期限','<select onchange="period=this.value">'+opts(['7 天','30 天','90 天','永久'],period)+'</select>')+'<small>样稿仅在当前页面内存保留会话，刷新后重置。</small><button onclick="if(confirm(\'清空样稿会话？\')){saved=[];historyList()}">清空历史</button>'
if(i===8)html='<img src="brand/'+brand+'.svg"><h2>即问 AskNow</h2><p>随手一划，随时一问。</p><p>基于 PickBar · 本地交互原型</p><p>划词、截图和回答使用演示材料。粘贴的图片在当前页面内处理。</p>'
modal.innerHTML='<div class="top"><b>即问 · 设置</b>'+btn('X','关闭设置','modal.close()')+'</div><div class="split"><aside>'+tabs.map((x,j)=>btn(['Palette','MousePointer2','ScanLine','Sparkles','FileText','SlidersHorizontal','Settings','History','CircleHelp'][j],x,'settings('+j+')',i===j?'active':'',true)).join('')+'</aside><section><h2>'+tabs[i]+'</h2>'+html+'</section></div>'
if(i===7)historyList()
}
function historyList(q=''){$('history').innerHTML=saved.filter(x=>x.name.includes(q)).sort((a,b)=>+!!b.star- +!!a.star).map(x=>row(`<button style="white-space:normal;text-align:left" onclick="restore(${x.id})">${esc(x.name)}</button>`,btn('Star','收藏','star('+x.id+')',x.star?'primary':'')+btn('Trash2','删除','saved=saved.filter(x=>x.id!=='+x.id+');historyList()'))).join('')||'<p>暂无会话</p>'}
function star(id){let x=saved.find(x=>x.id===id);x.star=!x.star;historyList()}
function restore(id){modal.close();go(2);title='对话';session=id;turns=structuredClone(saved.find(x=>x.id===id).turns);render()}
function addModel(){let s=$('newModel').value.trim();if(s&&!models.includes(s)){models.push(s);settings(3);if(card.innerHTML)render()}}
function addOp(){let s=$('op').value.trim();if(!s)return;custom.push({name:s,p:$('optext').value});order.push(tools.length);tools.push(s);symbols.push('Sparkles');refreshBar();settings(1)}
function refreshBar(){if($('wordbar'))article()}
function up(k){if(k){[order[k-1],order[k]]=[order[k],order[k-1]];settings(1);refreshBar()}}
