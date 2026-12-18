import {useEffect,useRef,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {
  Check,Clock,Copy,Languages,Loader2,MoreHorizontal,Pin,QrCode,Replace,
  RotateCcw,Settings,ShieldAlert,Star,Volume2,VolumeX,X
} from 'lucide-react'
import {Composer,AskRef,combine,imageTasks,textTasks} from '../components/Composer'
import {SimpleMarkdown} from '../lib/markdown'
import {speakText,stopSpeaking} from '../lib/speech'
import {AppConfig,BackendKind,HistoryItem,ResultOpenPayload,StreamEventPayload,TARGET_LANGUAGES,applyResolvedTheme} from '../types'

const labels:Record<string,string>={...textTasks,...imageTasks}
const channels:Record<string,string>={
 doubao_http:'豆包直连',doubao_vision:'豆包识图',doubao_webview:'豆包网页通道',
 cache:'本地缓存',history:'查词历史',openai:'自定义兼容 API',doubao:'豆包'
}
type Turn={id:string;question:string;answer:string;action:string;lang:string;channel:string}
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
 const [backend,setBackend]=useState<BackendKind>('doubao')
 const config=useRef<AppConfig>()
 const previous=useRef<BackendKind>()
 const [model,setModel]=useState('自定义 API')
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
  setRefs(s?initialRefs(s):[])
  // Raw content belongs only to removable reference cards.
  setSession(s?{...s,text:'',imageDataUrl:null}:null)
  const initial=s&&s.action!=='ask'&&(s.mode!=='input'||s.text)
  setTurns(initial?[{id:s.requestId,question:'',answer:history?.resultText||'',action:s.action,
    lang:s.targetLang,channel:history?'history':''}]:[])
  track(initial&&!history?s.requestId:'')
  setBackend(config.current?.backend||'doubao')
  previous.current=undefined
  if(!s)setPinned(false)
 }
 useEffect(()=>{
  document.body.className='view-transparent'
  void invoke<string>('get_effective_theme').then(applyResolvedTheme)
  function configure(cfg:AppConfig){
   if(!config.current||config.current.backend!==cfg.backend)setBackend(cfg.backend)
   config.current=cfg;setModel(cfg.openai.model||'自定义 API')
  }
  void invoke<AppConfig>('get_config').then(configure)
  const listeners=[
   listen<string>('theme:resolved',e=>applyResolvedTheme(e.payload)),
   listen<AppConfig>('config:changed',e=>configure(e.payload)),
   listen<ResultOpenPayload>('result:open',e=>open(e.payload)),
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
  const images=refs.filter(r=>r.kind==='image').map(r=>r.value)
  const texts=refs.filter(r=>r.kind==='text').map(r=>r.value)
  if(!chat&&!refs.length&&draft)texts.push(draft)
  if(chat&&!draft.trim())return false
  if(!chat&&(!texts.length&&!images.length||action.startsWith('ocr_')!==!!images.length)){
   setErrorInfo({code:'reference',message:'引用已改变，请从 ＋ 菜单选择适合当前材料的操作。'})
   return false
  }
  if((previous.current||config.current?.backend||'doubao')!==backend&&!confirm('即将把本次材料发送给切换后的服务商，继续吗？'))return false
  const id=crypto.randomUUID()
  const lang=language||(config.current?.defaultTargetLang&&config.current.defaultTargetLang!=='auto'
    ?config.current.defaultTargetLang:!images.length&&sourceLang(texts.join(''))==='中文'?'en':'zh')
  const turn:Turn={id,action,question:chat?draft:'',answer:'',lang,channel:''}
  const context=chat?turns.slice(0,index).filter(t=>t.answer).map(t=>'用户：'+(t.question||labels[t.action]||t.action)+'\n助手：'+t.answer):[]
  const reference=[...texts,...context].join('\n\n')
  setMore('');setErrorInfo(null);track(id)
  try{
   const image=await combine(images)
   if(current.current!==id)return false
   if(!chat&&!refs.length&&draft)setRefs([{kind:'text',value:draft}])
   setTurns(old=>index===old.length?[...old,turn]:old.map((t,i)=>i===index?turn:t))
   previous.current=backend
   await invoke('ask_question',{requestId:id,question:turn.question,reference,image,backend,action,targetLang:lang})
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
  const text=refs.find(r=>r.kind==='text')?.value||''
  return <div className="answer-turn" key={t.id}>
   {t.question?<div className="ask-question">{t.question}</div>:<div className="task-title">
    {isTranslation&&<Languages size={15}/>}
    {labels[t.action]||'即问'}
    {isTranslation&&<> · {t.action==='ocr_translate'?'自动检测':sourceLang(text)} →
     <select title="切换目标语言" value={t.lang} disabled={streaming||!refs.length} onChange={e=>rerun(i,e.target.value)}>
      {TARGET_LANGUAGES.filter(l=>l.code!=='auto').map(l=><option key={l.code} value={l.code}>{l.label}</option>)}
     </select></>}
   </div>}
   {t.answer&&<SimpleMarkdown content={t.answer}/>}
   {t.id===active?(t.answer?<span className="streaming-dot"/>:<div className="loading-state"><Loader2 size={15} className="spin"/>{status||'正在思考…'}</div>):
    t.answer&&<div className="answer-tools">
     <button className="icon-btn" title="复制" onClick={async()=>{await invoke('copy_text',{text:t.answer.trim()});setCopied(t.id);setTimeout(()=>setCopied(''),1200)}}>
      {copied===t.id?<Check size={15}/>:<Copy size={15}/>}</button>
     <button className="icon-btn" title="重新生成" disabled={streaming} onClick={()=>rerun(i)}><RotateCcw size={15}/></button>
     <button className="icon-btn" title={speaking===t.id?'停止朗读':'朗读'} onClick={()=>speak(t.id,t.answer)}>
      {speaking===t.id?<VolumeX size={16}/>:<Volume2 size={16}/>}</button>
     {session?.editable&&<button className="icon-btn" title="原位替换" onClick={()=>void invoke('replace_selection_text',{text:t.answer.trim()})}><Replace size={15}/></button>}
     <button className="icon-btn" title="更多" aria-expanded={more===t.id} onClick={()=>setMore(more===t.id?'':t.id)}><MoreHorizontal size={17}/></button>
     {more===t.id&&<span className="channel-detail">{channels[t.channel]||t.channel||'渠道未提供'}</span>}
    </div>}
  </div>
 }
 return <div className="result-shell">
  <div className="result-card">
   <div className="result-header" data-tauri-drag-region>
    <strong data-tauri-drag-region>即问</strong>
    <div className="result-tools">
     <button className={historyOpen?'icon-btn active':'icon-btn'} title="最近查词历史与收藏" onClick={()=>{if(!historyOpen)void refreshHistory();setHistoryOpen(!historyOpen)}}><Clock size={14}/></button>
     <button className={pinned?'icon-btn active':'icon-btn'} title={pinned?'取消固定窗口':'固定窗口'} onClick={()=>{void invoke('set_result_pinned',{pinned:!pinned});setPinned(!pinned)}}><Pin size={14}/></button>
     <button className="icon-btn" title="关闭 (Esc)" onClick={()=>{stopSpeaking();void invoke('hide_result_window')}}><X size={15}/></button>
    </div>
   </div>
   <div className="result-body" ref={body}>
    {historyOpen?(
            <div className="history-drawer">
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
    <Composer session={session} refs={refs} setRefs={setRefs} streaming={streaming} answered={!!turns.length}
     backend={backend} model={model} setBackend={setBackend} lookup={lookup} onSend={send} onStop={stop}
     onFail={message=>setErrorInfo({code:'api_error',message})} onSpeak={text=>speak('source',text)}/>
   </div>
  </div>
 </div>
}
