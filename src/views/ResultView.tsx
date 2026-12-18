import {useEffect,useRef,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {
  Check,Clock,Copy,Languages,Loader2,MoreHorizontal,Pin,QrCode,Replace,
  RotateCcw,Trash2,Settings,ShieldAlert,Star,Volume2,VolumeX,X
} from 'lucide-react'
import {Composer,AskRef,combine,imageTasks,textTasks} from '../components/Composer'
import {SimpleMarkdown} from '../lib/markdown'
import {speakText,stopSpeaking} from '../lib/speech'
import {choices,resolveModel} from '../lib/models'
import {Turn,Summary,saveConversation,loadConversation,listConversations,watchHistory} from '../lib/conversations'
import {AppConfig,HistoryItem,ResultOpenPayload,StreamEventPayload,TARGET_LANGUAGES,applyResolvedTheme} from '../types'

const labels:Record<string,string>={...textTasks,...imageTasks}
const channels:Record<string,string>={
 doubao_http:'豆包直连',doubao_vision:'豆包识图',doubao_webview:'豆包网页通道',
 cache:'本地缓存',history:'查词历史',openai:'自定义兼容 API',doubao:'豆包'
}

const translation=(task:string)=>task==='translate'||task==='ocr_translate'
function sourceLang(text:string){
 if(/[ぁ-ヿ]/.test(text))return '日语'
 if(/[가-힣]/.test(text))return '韩语'
 if(/[\u4e00-\u9fff]/.test(text))return '中文'
 if(/^[\x00-\x7F]+$/.test(text)&&/[a-z]/i.test(text))return '英语'
 return '自动检测'
}
function initialRefs(s:ResultOpenPayload):AskRef[]{
 if(s.imageDataUrl)return [{kind:'image',value:s.imageDataUrl}]
 return s.text?[{kind:'text',value:s.text}]:[]
}
export function ResultView(){
 const [session,setSession]=useState<ResultOpenPayload|null>(null)
 const [refs,setRefs]=useState<AskRef[]>([])
 const [turns,setTurns]=useState<Turn[]>([])
 const [active,setActive]=useState('')
 const current=useRef('')
 const [status,setStatus]=useState('')
 const [errorInfo,setErrorInfo]=useState<{code:string;message:string;id?:string}|null>(null)
 const [historyOpen,setHistoryOpen]=useState(false)
 const [historyItems,setHistoryItems]=useState<HistoryItem[]>([])
 const [pinned,setPinned]=useState(false)
 const [copied,setCopied]=useState('')
 const [more,setMore]=useState('')
 const [speaking,setSpeaking]=useState('')
 const [backend,setBackend]=useState('')
 const config=useRef<AppConfig>()
 const previous=useRef<string>()
 const [enabled,setEnabled]=useState<string[]>([])
 const [expanded,setExpanded]=useState('')
 const [settings,setSettings]=useState<AppConfig>()
 const [conversations,setConversations]=useState<Summary[]>([])
 const conversation=useRef({id:crypto.randomUUID() as string,saved:false,dirty:false})
 const historyError=()=>setErrorInfo({code:'history',message:'无法读写本地对话，请检查磁盘空间。'})
 function refreshConversations(){
  void listConversations(config.current?.center?.days??30).then(setConversations).catch(historyError)
 }
 async function restore(id:string){
  try{
   const rows=await loadConversation(id)
   if(!rows?.length){refreshConversations();return}
   if((current.current||document.querySelector<HTMLTextAreaElement>('.ask-composer textarea')?.value||document.querySelector('.ask-refs'))&&!confirm('恢复对话将替换当前草稿或中止生成，继续吗？'))return
   if(current.current)stop()
   open({requestId:crypto.randomUUID(),mode:'text',action:'ask',text:'',targetLang:'auto',editable:false,isWord:false})
   conversation.current={id,saved:true,dirty:false}
   setTurns(rows);previous.current=rows.at(-1)?.modelId
  }catch{historyError()}
 }
 useEffect(()=>{
  const log=conversation.current
  if(active||!log.dirty)return
  log.dirty=false
  const entries=turns.filter(t=>t.answer&&t.recordable!==false)
  if(!log.saved&&!entries.some(t=>t.question)&&entries.length<2)return
  const create=!log.saved
  if(!config.current?.center?.record)return
  log.saved=!!entries.length
  void saveConversation(log.id,entries,create).catch(()=>{log.saved=false;historyError()})
 },[active,turns])
 useEffect(()=>watchHistory(refreshConversations),[])

 const body=useRef<HTMLDivElement>(null)
 const streaming=!!active
 const lookup=session?.mode==='input'&&!turns.length&&!refs.length
 const refreshHistory=async()=>setHistoryItems(await invoke<HistoryItem[]>('list_history',{limit:30}))
 function track(id:string){current.current=id;setActive(id);setStatus('')}
 function stop(){
  track('')
  void invoke('cancel_ai_stream')
 }
 function speak(id:string,text:string){
  stopSpeaking()
  if(speaking===id){setSpeaking('');return}
  setSpeaking(id)
  speakText(text,{onEnd:()=>setSpeaking('')})
 }
 function open(s:ResultOpenPayload|null,history?:HistoryItem){
  stopSpeaking();setSpeaking('');setHistoryOpen(false);setErrorInfo(null);setMore('')
  setExpanded('')
  setSession(s?{...s,text:'',imageDataUrl:null}:null)
  const initial=s&&s.action!=='ask'&&(s.mode!=='input'||s.text)
  setRefs(s&&!initial?initialRefs(s):[])
  setTurns(initial?[{recordable:config.current?.center?.record,modelId:resolveModel(config.current,s.action),refs:initialRefs(s),id:s.requestId,question:'',answer:history?.resultText||'',action:s.action,
    lang:s.targetLang,channel:history?'history':''}]:[])
  track(initial&&!history?s.requestId:'')
  setBackend('')
  conversation.current={id:crypto.randomUUID(),saved:false,dirty:false}
  previous.current=initial?resolveModel(config.current,s.action):undefined
  if(!s)setPinned(false)
 }
 useEffect(()=>{
  document.body.className='view-transparent'
  void invoke<string>('get_effective_theme').then(applyResolvedTheme)
  function configure(cfg:AppConfig){
   setSettings(cfg)

   setEnabled(cfg.enabledActions);config.current=cfg;refreshConversations()
  }
  void invoke<AppConfig>('get_config').then(configure)
  const listeners=[
   listen<string>('theme:resolved',e=>applyResolvedTheme(e.payload)),
   listen<AppConfig>('config:changed',e=>configure(e.payload)),
   listen<ResultOpenPayload>('result:open',e=>open(e.payload)),
   listen<string>('conversation:restore',e=>void restore(e.payload)),
   listen('ask:reset',()=>open(null)),
   listen<AskRef>('ask:add',({payload})=>{
    setHistoryOpen(false)
    setRefs(old=>[...old,payload])
    setSession(old=>old??{requestId:crypto.randomUUID(),action:'ask',mode:'text',text:'',targetLang:'zh',editable:false,isWord:false})
   }),
   listen<StreamEventPayload>('ai:stream',({payload:p})=>{
    if(!current.current||p.requestId!==current.current)return
    if(p.channel||p.kind==='delta'){
     setTurns(old=>old.map(t=>t.id===p.requestId?{...t,channel:p.channel||t.channel,
       answer:t.answer+(p.kind==='delta'?p.text||'':'')}:t))
    }
    if(p.kind==='status')setStatus(p.text||'')
    if(p.kind==='delta')setStatus('')
    if(p.kind==='done'&&config.current?.center?.record)conversation.current.dirty=true
    if(p.kind==='done'||p.kind==='error')track('')
    if(p.kind==='error')setErrorInfo({code:p.errorCode||'api_error',message:p.error||'请求失败',id:p.requestId})
   })
  ]
  return ()=>listeners.forEach(l=>void l.then(remove=>remove()))
 },[])
 useEffect(()=>{
  const escape=(e:KeyboardEvent)=>{
   if(e.key!=='Escape')return
   if(more)setMore('')
   else if(historyOpen)setHistoryOpen(false)
   else {stopSpeaking();void invoke('hide_result_window')}
  }
  window.addEventListener('keydown',escape)
  return ()=>window.removeEventListener('keydown',escape)
 },[historyOpen,more])
 useEffect(()=>{
  if(active&&active===turns.at(-1)?.id&&body.current)body.current.scrollTop=body.current.scrollHeight
 },[turns,active])
 const loadFromHistory=(item:HistoryItem)=>{
  if(current.current)stop()
  open({requestId:crypto.randomUUID(),mode:'text',action:item.action,text:item.sourceText,
   targetLang:item.targetLang||'zh',editable:false,isWord:false},item)
 }
 async function send(action:string,draft:string,index=turns.length,language?:string):Promise<boolean>{
  if(current.current)return false
  const chat=action==='ask'
  const retry=turns[index]
  const materials=retry?retry.refs:[...refs]
  if(!retry&&!chat&&draft)materials.push({kind:'text',value:draft})
  if(chat&&!draft.trim())return false
  const prior=chat?turns.slice(0,index).filter(t=>t.answer):[]
  const images=[...prior.flatMap(t=>t.refs),...materials].filter(r=>r.kind==='image').map(r=>r.value)
  const texts=materials.filter(r=>r.kind==='text').map(r=>r.value)
  if(!chat&&(!materials.length||action.startsWith('ocr_')!==!!images.length)){
   setErrorInfo({code:'reference',message:'请先添加此模式需要的材料。'})
   return false
  }
  const task=chat&&images.length?'image_ask':action
  const assigned=resolveModel(config.current,task)
  const modelId=backend||assigned
  const profile=choices(config.current).find(m=>m.id===modelId)
  if(!profile||(images.length&&!profile.vision)){
   setErrorInfo({code:'model',message:'请先选择可用的模型，图片对话需要支持图片输入。'})
   return false
  }
  if((previous.current||assigned)!==modelId&&!confirm('即将把本次材料发送给切换后的服务商，继续吗？'))return false
  const id=crypto.randomUUID()
  const lang=language||(config.current?.defaultTargetLang&&config.current.defaultTargetLang!=='auto'
    ?config.current.defaultTargetLang:action==='ocr_translate'?'auto':!images.length&&sourceLang(texts.join(''))==='中文'?'en':'zh')
  const turn:Turn={recordable:config.current?.center?.record,modelId,refs:materials,id,action,question:chat?draft:'',answer:'',lang,channel:''}
  const context=prior.map(t=>[
   ...t.refs.filter(r=>r.kind==='text').map(r=>r.value),
   '用户：'+(t.question||labels[t.action]||t.action),'助手：'+t.answer
  ].join('\n'))
  const reference=[...texts,...context].join('\n\n')
  setMore('');setErrorInfo(null);track(id)
  try{
   const image=await combine(images)
   if(current.current!==id)return false
   setTurns(old=>index===old.length?[...old,turn]:old.map((t,i)=>i===index?turn:t))
   previous.current=modelId
   await invoke('ask_question',{requestId:id,question:turn.question,reference,image,modelId,backend:modelId==='doubao'?'doubao':'open_ai_compatible',action,targetLang:lang})
   if(!retry)setRefs(old=>old.filter(ref=>!materials.includes(ref)))
   return true
  }catch(e){
   if(current.current===id){track('');setErrorInfo({code:'api_error',message:String(e),id})}
   return false
  }
 }
 function rerun(i:number,lang?:string){
  const t=turns[i]
  if(t)void send(t.action,t.question,i,lang||t.lang)
 }
 function renderTurn(t:Turn,i:number){
  const isTranslation=translation(t.action)
  const text=t.refs.find(r=>r.kind==='text')?.value||''
  return <div className="answer-turn" key={t.id}>
   {!!t.refs.length&&<div className="sent-refs">
    {t.refs.map((ref,j)=>{
     const key=t.id+'-'+j
     const open=expanded===key
     return <div key={key} className={open?'expanded':''}>
      <button className="sent-card" title={open?'收起引用':'展开引用'} aria-expanded={open} onClick={()=>setExpanded(open?'':key)}>
       {ref.kind==='image'?<img src={ref.value} alt="已发送图片"/>:<span>{ref.value}</span>}
      </button>
      {open&&ref.kind==='text'&&<button className="icon-btn" title="朗读原文" onClick={()=>speak(key,ref.value)}><Volume2 size={15}/></button>}
     </div>
    })}
   </div>}
   {t.question?<div className="ask-question">{t.question}</div>:<div className="task-title">
    {isTranslation&&<Languages size={15}/>}
    {labels[t.action]||'即问'}
    {isTranslation&&<> · {t.action==='ocr_translate'?(t.lang==='auto'?'':'自动检测 →'):sourceLang(text)+' →'}
     <select title="切换目标语言" value={t.lang} disabled={streaming||!t.refs.length} onChange={e=>rerun(i,e.target.value)}>
      {TARGET_LANGUAGES.filter(l=>t.action==='ocr_translate'||l.code!=='auto').map(l=><option key={l.code} value={l.code}>{l.label}</option>)}
     </select></>}
   </div>}
   {t.answer&&<SimpleMarkdown content={t.answer}/>}
   {t.id===active?(t.answer?<span className="streaming-dot"/>:<div className="loading-state"><Loader2 size={15} className="spin"/>{status||'正在思考…'}</div>):
    <div className="answer-tools">
     {t.answer&&<button className="icon-btn" title="复制" onClick={async()=>{await invoke('copy_text',{text:t.answer.trim()});setCopied(t.id);setTimeout(()=>setCopied(''),1200)}}>
      {copied===t.id?<Check size={15}/>:<Copy size={15}/>}</button>}
     <button className="icon-btn" title="重新生成" disabled={streaming} onClick={()=>rerun(i)}><RotateCcw size={15}/></button>
     {t.answer&&<button className="icon-btn" title={speaking===t.id?'停止朗读':'朗读'} onClick={()=>speak(t.id,t.answer)}>
      {speaking===t.id?<VolumeX size={16}/>:<Volume2 size={16}/>}</button>}
     {t.answer&&session?.editable&&<button className="icon-btn" title="原位替换" onClick={()=>void invoke('replace_selection_text',{text:t.answer.trim()})}><Replace size={15}/></button>}
     <button className="icon-btn delete-answer" title="删除本轮问答" aria-label="删除本轮问答" disabled={streaming} onClick={()=>{
      if(speaking===t.id||speaking.startsWith(t.id+'-')){stopSpeaking();setSpeaking('')}
      setMore('')
      if(errorInfo?.id===t.id)setErrorInfo(null)
      if(expanded.startsWith(t.id+'-'))setExpanded('')
      if(!config.current?.center?.record&&conversation.current.saved){
       const id=conversation.current.id
       void loadConversation(id).then(saved=>saved&&saveConversation(id,saved.filter(row=>row.id!==t.id),false)).catch(historyError)
      }else conversation.current.dirty=true
      setTurns(old=>old.filter(v=>v.id!==t.id))
     }}><Trash2 size={15}/></button>
     <button className="icon-btn" title="更多"  aria-expanded={more===t.id} onClick={()=>setMore(more===t.id?'':t.id)}><MoreHorizontal size={17}/></button>
     {more===t.id&&<span className="channel-detail">{channels[t.channel]||t.channel||'渠道未提供'}</span>}
    </div>}
  </div>
 }
 return <div className="result-shell">
  <div className="result-card">
   <div className="result-header" data-tauri-drag-region>
    <strong data-tauri-drag-region>即问</strong>
    <div className="result-tools">
     <button className={historyOpen?'icon-btn active':'icon-btn'} title="最近对话与查词历史" onClick={()=>{if(!historyOpen){void refreshHistory();refreshConversations()};setHistoryOpen(!historyOpen)}}><Clock size={14}/></button>
     <button className={pinned?'icon-btn active':'icon-btn'} title={pinned?'取消固定窗口':'固定窗口'} onClick={()=>{void invoke('set_result_pinned',{pinned:!pinned});setPinned(!pinned)}}><Pin size={14}/></button>
     <button className="icon-btn" title="关闭 (Esc)" onClick={()=>{stopSpeaking();void invoke('hide_result_window')}}><X size={15}/></button>
    </div>
   </div>
   <div className="result-body" ref={body}>
    {historyOpen?(
            <div className="history-drawer">
              {conversations.length>0&&<><div className="history-drawer-head">最近对话</div>
               {conversations.slice(0,10).map(c=><div className="history-mini-item" key={c.id} onClick={()=>void restore(c.id)}>
                <div className="history-mini-main"><div className="history-mini-src">{c.title}</div>
                 <div className="history-mini-res">{c.count} 轮 · {new Date(c.updated).toLocaleString()}</div></div>
                {c.star&&<Star size={14}/>}</div>)}</>}
              <div className="history-drawer-head">
                <span>最近查词与收藏（点击回看）</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void invoke('open_settings')}
                >
                  打开完整生词本
                </button>
              </div>
              {historyItems.length === 0 ? (
                <div className="empty-hint">暂无历史记录，划词或按 Alt+Q 查词后自动记录。</div>
              ) : (
                historyItems.map((it) => (
                  <div
                    key={it.id}
                    className="history-mini-item"
                    onClick={() => loadFromHistory(it)}
                  >
                    <div className="history-mini-main">
                      <div className="history-mini-src">{it.sourceText || '[截图识图]'}</div>
                      <div className="history-mini-res">{it.resultText}</div>
                    </div>
                    <button
                      type="button"
                      className={`icon-btn ${it.starred ? 'star-on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        void invoke('toggle_history_star', { id: it.id }).then(() => refreshHistory())
                      }}
                      title={it.starred ? '取消生词收藏' : '加入生词收藏'}
                    >
                      <Star size={13} fill={it.starred ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                ))
              )}
            </div>
    ):<>
     {turns.map(renderTurn)}
     {!turns.length&&!errorInfo&&<div className="empty-hint">{lookup?'输入单词或段落，按回车翻译。':'输入问题，或粘贴图片后提问。'}</div>}
     {errorInfo&&(
            <div
              className={`error-box ${
                errorInfo.code === 'not_logged_in' || errorInfo.code === 'auth_expired' ? 'auth' : ''
              }`}
            >
              <div>{errorInfo.message}</div>
              <div className="error-actions">
                <button className="btn btn-sm" onClick={()=>document.querySelector<HTMLButtonElement>('.picker.model>button')?.click()}>切换模型</button>
                {(errorInfo.code === 'not_logged_in' || errorInfo.code === 'auth_expired') && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      void invoke('open_settings')
                      void invoke('start_inline_doubao_qr', { forceFresh: errorInfo.code === 'auth_expired' })
                    }}
                  >
                    <QrCode size={13} />
                    扫码登录豆包
                  </button>
                )}
                {errorInfo.code === 'risk_control' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void invoke('open_doubao_captcha')}
                  >
                    <ShieldAlert size={13} />
                    打开验证窗
                  </button>
                )}
                <button type="button" className="btn btn-sm" disabled={streaming||!errorInfo.id} onClick={()=>rerun(turns.findIndex(t=>t.id===errorInfo.id))}>
                  <RotateCcw size={12} />
                  重试
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void invoke('open_settings')}
                >
                  <Settings size={12} />
                  设置
                </button>
              </div>
            </div>
     )}
    </>}
   </div>
   <div className="result-footer" style={historyOpen?{display:'none'}:undefined}>
    <Composer enabled={enabled} session={session} refs={refs} setRefs={setRefs} streaming={streaming} answered={!!turns.length}
     backend={backend} config={settings} priorImage={turns.some(t=>!!t.answer&&t.refs.some(r=>r.kind==='image'))} setBackend={setBackend} lookup={lookup} onSend={send} onStop={stop}
     onFail={message=>setErrorInfo({code:'api_error',message})} onSpeak={text=>speak('source',text)}/>
   </div>
  </div>
 </div>
}
