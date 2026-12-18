import {useEffect,useRef,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {ArrowUp,Plus,X,ScanLine,ImagePlus,Square,TextCursorInput,Volume2,Check} from 'lucide-react'
import {ALL_ACTIONS,AppConfig,ResultOpenPayload} from '../types'
import {choices,resolveModel} from '../lib/models'
import {Annotation,captureOrder} from './Annotation'

export type AskRef={kind:'text'|'image';value:string}
const tasks=ALL_ACTIONS.filter(a=>!['ask','speak','copy'].includes(a.id))
export const textTasks=Object.fromEntries(tasks.map(a=>[a.id,a.label]))
export const imageTasks={ocr_extract:'OCR',ocr_translate:'翻译',ocr_explain:'解释'}
type Props={
 refs:AskRef[]
 setRefs:React.Dispatch<React.SetStateAction<AskRef[]>>
 session:ResultOpenPayload|null
 enabled:string[]
 lookup:boolean
 answered:boolean
 streaming:boolean
 backend:string
 setBackend:(value:string)=>void
 config?:AppConfig
 priorImage:boolean
 onSend:(task:string,draft:string)=>Promise<boolean>
 onSpeak:(text:string)=>void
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
export async function combine(images:string[]){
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
export function Composer({enabled,refs,setRefs,session,lookup,answered,streaming,backend,setBackend,config,priorImage,onSend,onSpeak,onFail,onStop}:Props){
 const [draft,setDraft]=useState('')
 const [menu,setMenu]=useState<'model'|'mode'|'add'|null>(null)
 const [preview,setPreview]=useState('')
 const [chosen,setChosen]=useState('')
 const hasImage=refs.some(r=>r.kind==='image')
 const modes=[{id:'ask',label:'对话'},...(hasImage?
  captureOrder(config?.center?.captureActions).flatMap(id=>Object.entries(imageTasks).filter(([key])=>key===id).map(([key,label])=>({id:key,label}))):
  enabled.flatMap(id=>tasks.filter(a=>a.id===id)))]
 const mode=modes.find(m=>m.id===(chosen||(lookup?'translate':'ask')))||modes[0]
 const needsVision=hasImage||(priorImage&&mode.id==='ask')
 const selected=backend||resolveModel(config,needsVision&&mode.id==='ask'?'image_ask':mode.id)
 const available=choices(config).filter(m=>!needsVision||m.vision)
 const toggle=(name:typeof menu)=>setMenu(old=>old===name?null:name)
 const canSend=!!draft.trim()||(mode.id!=='ask'&&refs.length>0)
 function picker(name:'model'|'mode',label:string,items:{id:string;label:string}[],value:string){
  const open=menu===name
  return <div className={'picker '+name}>
   <button type="button" aria-label={label} title={label} aria-expanded={open} aria-haspopup="menu"
    onClick={()=>toggle(name)}><span>{items.find(i=>i.id===value)?.label||'选择模型'}</span></button>
   {open&&<div className="picker-list" role="menu" aria-label={label}>
    {items.map(item=><button type="button" role="menuitemradio" key={item.id} aria-checked={item.id===value}
     onClick={()=>{
      if(name==='model')setBackend(item.id)
      else setChosen(item.id)
      setMenu(null);input.current?.focus()
     }}><span>{item.label}</span>{item.id===value&&<Check size={14}/>}</button>)}
   </div>}
  </div>
 }
 const [editing,setEditing]=useState<{image:HTMLImageElement;index:number;rect:{x:number;y:number;w:number;h:number}}>()
 const input=useRef<HTMLTextAreaElement>(null)
 const file=useRef<HTMLInputElement>(null)
 const generation=useRef(0)
 useEffect(()=>{
  generation.current++
  setChosen('');setDraft('');setMenu(null);setEditing(undefined);setPreview('')
  if(session?.action==='ask'||session?.mode==='input')input.current?.focus()
  return ()=>{generation.current++}
 },[session?.requestId])
 useEffect(()=>{
  if(refs.length){setMenu(null);input.current?.focus()}
 },[refs.length])
 useEffect(()=>{
  if(!menu)return
  const close=(e:PointerEvent)=>{if(!(e.target as HTMLElement).closest('.picker,.ask-menu,[title="添加引用"]'))setMenu(null)}
  document.addEventListener('pointerdown',close)
  return ()=>document.removeEventListener('pointerdown',close)
 },[menu])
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
   if(editing||preview||menu||streaming){e.stopImmediatePropagation();if(preview)setPreview('');else if(editing)setEditing(undefined);else if(menu)setMenu(null);else onStop()}
  }
  window.addEventListener('paste',paste);window.addEventListener('keydown',escape,true)
  return ()=>{window.removeEventListener('paste',paste);window.removeEventListener('keydown',escape,true)}
 })
 async function send(){
  if(streaming||!canSend)return
  setMenu(null)
  const epoch=generation.current
  if(await onSend(mode.id,draft.trim())&&epoch===generation.current)
   setDraft(current=>current===draft?'':current)
 }
 return <div className="ask-composer">
  {!!refs.length&&<div className="ask-refs">{refs.map((r,i)=><div key={i}>
   {r.kind==='image'?<button title="继续标注" onClick={()=>void edit(i)}><img src={r.value} alt="引用图片"/></button>:<button className="text-chip" title="查看原文" onClick={()=>setPreview(r.value)}><span>{r.value}</span></button>}
   <button title="移除引用" onClick={()=>setRefs(old=>old.filter((_,j)=>j!==i))}><X size={13}/></button>
  </div>)}</div>}
  <textarea ref={input} rows={2} value={draft} placeholder={mode.id!=='ask'?(refs.length?'可补充文字，按回车'+mode.label+'…':'输入要'+mode.label+'的内容…'):answered?'继续提问…':'有什么想问的？'}
   onChange={e=>setDraft(e.target.value)}
   onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send()}}}/>
  <div className="ask-bottom">
   <button title="添加引用" onClick={()=>toggle('add')}><Plus size={18}/></button>
   {picker('model','切换模型',available,selected)}
   {picker('mode','工作模式',modes,mode.id)}
   <button className="chosen" disabled={!streaming&&!canSend} onClick={streaming?onStop:()=>void send()} title={streaming?'停止':'发送'}>{streaming?<Square size={14}/>:<ArrowUp size={18}/>}</button>
  </div>
  {preview&&<div className="ref-preview">
   <div>引用原文<button title="朗读原文" onClick={()=>onSpeak(preview)}><Volume2 size={15}/></button>
    <button title="关闭预览" onClick={()=>setPreview('')}><X size={16}/></button></div>
   <p>{preview}</p>
  </div>}
  <input hidden ref={file} type="file" multiple accept="image/*" onChange={e=>{Array.from(e.target.files||[]).forEach(f=>void addImage(f));e.target.value=''}}/>
  {menu==='add'&&<div className="ask-menu">
   <button onClick={()=>{setMenu(null);void invoke('start_screen_capture',{hideSettings:false}).catch(e=>onFail(String(e)))}}><ScanLine size={16}/>截图后点气泡添加</button>
   <button onClick={()=>{setMenu(null);file.current?.click()}}><ImagePlus size={16}/>添加图片</button>
   {draft.trim()&&<button onClick={()=>onSpeak(draft)}><Volume2 size={16}/>朗读输入内容</button>}
   <button disabled={!draft.trim()} onClick={()=>{setMenu(null);if(draft.trim()){setRefs(old=>[...old,{kind:'text',value:draft}]);setDraft('')}input.current?.focus()}}><TextCursorInput size={16}/>将输入内容转为引用</button>
  </div>}
  {editing&&<div className="ask-edit">
   <Annotation order={config?.center?.captureActions} standalone image={editing.image} rect={editing.rect} onCancel={()=>setEditing(undefined)}
    onSubmit={(_,value)=>{setRefs(old=>old.map((r,i)=>i===editing.index?{kind:'image',value}:r));setEditing(undefined)}}/>
  </div>}
 </div>
}
