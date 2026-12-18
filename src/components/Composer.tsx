import {useEffect,useRef,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {ArrowUp,Plus,X,ScanLine,ImagePlus,Square,TextCursorInput} from 'lucide-react'
import {AppConfig,BackendKind,ResultOpenPayload} from '../types'
import {Annotation} from './Annotation'

type Ref={kind:'text'|'image';value:string}
export type Turn={question:string;answer:string}
type Props={
 session:ResultOpenPayload|null
 question:string
 content:string
 turns:Turn[]
 streaming:boolean
 onSend:(id:string,question:string)=>void
 onFail:(error:string)=>void
 onStop:()=>void
}
async function loadImage(src:string){
 const img=new Image()
 img.src=src
 await img.decode()
 return img
}
// Both backends accept one image. Stack only the user-selected flattened images.
async function combine(images:string[]){
 if(!images.length)return null
 if(images.length===1)return images[0]
 const all=await Promise.all(images.map(loadImage))
 const c=document.createElement('canvas')
 const width=Math.max(...all.map(im=>im.width)),height=all.reduce((n,im)=>n+im.height+8,0)
 const scale=Math.min(1,10000/height,8192/width,Math.sqrt(20000000/(height*width)))
 c.width=Math.ceil(width*scale);c.height=Math.ceil(height*scale)
 const ctx=c.getContext('2d')!
 ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
 ctx.scale(scale,scale)
 let y=0
 for(const im of all){ctx.drawImage(im,0,y);y+=im.height+8}
 return c.toDataURL()
}
export function Composer({session,content,question:priorQuestion,turns,streaming,onSend,onFail,onStop}:Props){
 const [refs,setRefs]=useState<Ref[]>([])
 const [draft,setDraft]=useState('')
 const [menu,setMenu]=useState(false)
 const [busy,setBusy]=useState(false)
 const [backend,setBackend]=useState<BackendKind>('doubao')
 const configured=useRef<BackendKind>('doubao')
 const [model,setModel]=useState('自定义 API')
 const [editing,setEditing]=useState<{image:HTMLImageElement;index:number;rect:{x:number;y:number;w:number;h:number}}>()
 const input=useRef<HTMLTextAreaElement>(null)
 const file=useRef<HTMLInputElement>(null)
 const previous=useRef<BackendKind>()
 const generation=useRef(0)
 useEffect(()=>{
  const configure=(cfg:AppConfig)=>{configured.current=cfg.backend;setBackend(cfg.backend);setModel(cfg.openai.model||'自定义 API')}
  void invoke<AppConfig>('get_config').then(configure)
  const add=(kind:Ref['kind'],value:string)=>{setRefs(old=>[...old,{kind,value}]);setMenu(false);input.current?.focus()}
  const listeners=[
   listen('ask:reset',()=>{setDraft('');setRefs([]);setEditing(undefined);setMenu(false);generation.current++}),
   listen<AppConfig>('config:changed',e=>configure(e.payload)),
   listen<string>('ask:image',e=>add('image',e.payload)),
   listen<string>('ask:append',e=>add('text',e.payload)),
  ]
  return ()=>listeners.forEach(l=>void l.then(f=>f()))
 },[])
 useEffect(()=>{
  generation.current++
  setDraft('');setRefs([]);setMenu(false);setEditing(undefined);previous.current=undefined;setBackend(configured.current)
  if(session?.action==='ask')input.current?.focus()
 },[session?.requestId])
 async function addImage(blob:Blob){
  const epoch=generation.current
  try{
   const im=await createImageBitmap(blob)
   const c=document.createElement('canvas')
   const k=Math.min(1,4096/Math.max(im.width,im.height))
   c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k))
   c.getContext('2d')!.drawImage(im,0,0,c.width,c.height);im.close()
   const value=c.toDataURL()
   if(epoch===generation.current)setRefs(old=>[...old,{kind:'image',value}])
  }catch{onFail('无法读取图片')}
 }
 async function edit(index:number){
  const im=await loadImage(refs[index].value)
  const k=Math.min((innerWidth-28)/im.width,(innerHeight-115)/im.height,2)
  const w=im.width*k,h=im.height*k
  setEditing({image:im,index,rect:{w,h,x:(innerWidth-w)/2,y:(innerHeight-h-94)/2}})
 }
 useEffect(()=>{
  const paste=(e:ClipboardEvent)=>{
   if(editing||!e.clipboardData)return
   const images=Array.from(e.clipboardData.files).filter(f=>f.type.startsWith('image/'))
   if(images.length){e.preventDefault();images.forEach(im=>void addImage(im))}
  }
  const escape=(e:KeyboardEvent)=>{
   if(e.key!=='Escape'||e.target instanceof HTMLTextAreaElement&&(e.target as HTMLElement).id==='annotation')return
   if(editing||menu||streaming){e.stopImmediatePropagation();if(editing)setEditing(undefined);else if(menu)setMenu(false);else onStop()}
  }
  window.addEventListener('paste',paste);window.addEventListener('keydown',escape,true)
  return ()=>{window.removeEventListener('paste',paste);window.removeEventListener('keydown',escape,true)}
 })
 async function send(){
  if(!draft.trim()||streaming||busy)return
  const epoch=generation.current
  const question=draft.trim()
  if((previous.current||configured.current)!==backend&&!confirm('即将把本次引用和对话发给切换后的服务商，继续吗？'))return
  setBusy(true);setMenu(false)
  try{
   const images=refs.filter(r=>r.kind==='image').map(r=>r.value)
   if(session?.imageDataUrl)images.unshift(session.imageDataUrl)
   const image=await combine(images)
   if(epoch!==generation.current)return
   const reference=[session?.text,...refs.filter(r=>r.kind==='text').map(r=>r.value),
    ...turns.map(t=>'用户：'+t.question+'\n助手：'+t.answer),priorQuestion?'用户：'+priorQuestion:'',content?'助手：'+content:''].filter(Boolean).join('\n\n')
   const requestId=crypto.randomUUID()
   previous.current=backend
   onSend(requestId,question)
   await invoke('ask_question',{requestId,question,reference,image,backend})
   if(epoch===generation.current)setDraft('')
  }catch(e){onFail(String(e))}finally{setBusy(false)}
 }
 return <div className="ask-composer">
  {!!refs.length&&<div className="ask-refs">{refs.map((r,i)=><div key={i}>
   {r.kind==='image'?<button title="继续标注" onClick={()=>void edit(i)}><img src={r.value} alt="引用图片"/></button>:<span title={r.value}>{r.value}</span>}
   <button title="移除引用" onClick={()=>setRefs(old=>old.filter((_,j)=>j!==i))}><X size={13}/></button>
  </div>)}</div>}
  <textarea ref={input} rows={2} value={draft} placeholder={turns.length||content?'继续提问…':'有什么想问的？'}
   onChange={e=>setDraft(e.target.value)}
   onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send()}}}/>
  <div className="ask-bottom">
   <button title="添加引用" onClick={()=>setMenu(!menu)}><Plus size={18}/></button>
   <select aria-label="切换模型" value={backend} onChange={e=>setBackend(e.target.value as BackendKind)}>
    <option value="doubao">豆包</option><option value="open_ai_compatible">{model}</option>
   </select>
   <button className="chosen" disabled={!streaming&&(!draft.trim()||busy)} onClick={streaming?onStop:()=>void send()} title={streaming?'停止':'发送'}>{streaming?<Square size={14}/>:<ArrowUp size={18}/>}</button>
  </div>
  <input hidden ref={file} type="file" multiple accept="image/*" onChange={e=>{Array.from(e.target.files||[]).forEach(f=>void addImage(f));e.target.value=''}}/>
  {menu&&<div className="ask-menu">
   <button onClick={()=>{setMenu(false);void invoke('start_screen_capture',{hideSettings:false}).catch(e=>onFail(String(e)))}}><ScanLine size={16}/>截图后点 ＋ 追加</button>
   <button onClick={()=>{setMenu(false);file.current?.click()}}><ImagePlus size={16}/>添加图片</button>
   <button onClick={()=>{setMenu(false);if(draft.trim()){setRefs(old=>[...old,{kind:'text',value:draft}]);setDraft('')}input.current?.focus()}}><TextCursorInput size={16}/>将输入内容转为引用</button>
  </div>}
  {editing&&<div className="ask-edit">
   <Annotation standalone image={editing.image} rect={editing.rect} onCancel={()=>setEditing(undefined)}
    onSubmit={(_,value)=>{setRefs(old=>old.map((r,i)=>i===editing.index?{kind:'image',value}:r));setEditing(undefined)}}/>
  </div>}
 </div>
}
