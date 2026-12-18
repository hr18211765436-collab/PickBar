import {useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,GripVertical,Plus,RotateCcw,X} from 'lucide-react'
import {choices,resolveModel,tasks} from '../lib/models'
import {ALL_ACTIONS,AppConfig} from '../types'
import {ACTION_ICON} from '../views/ToolbarView'
import {captureItems,captureOrder} from './Annotation'

const selection=ALL_ACTIONS.map(({id,label})=>({id,label,icon:ACTION_ICON[id]}))
const screenshot=captureItems.map(({id,label,Icon})=>({id,label,icon:<Icon size={16}/>}))
const defaults=['translate','explain','ask','summarize','search','polish','copy']

export function ToolbarSettings({config,save,capture}:{capture:boolean;config:AppConfig;save:(cfg:AppConfig)=>Promise<void>}){
 const c=config.center
 const models=choices(config)
 const [prompt,selectPrompt]=useState('global')
 const [draft,setDraft]=useState('')
 const dialog=useRef<HTMLDialogElement>(null)
 function editPrompt(id:string){
  selectPrompt(id)
  setDraft(c.prompts[id]||'')
  dialog.current?.showModal()
 }
 function controls(id:string){
  const key=capture&&id==='ask'?'image_ask':id
  if(!Object.prototype.hasOwnProperty.call(tasks,key))return null
  const model=models.find(m=>m.id===resolveModel(config,key))
  const invalid=!model||capture&&!model.vision
  const name=tasks[key]
  return <span className="tool-options">
   <select aria-label={name} title={invalid?'当前任务无法发送，请选择可用模型':'当前使用 '+model?.label}
    value={c.routes[key]||''} onChange={e=>void save({...config,center:{...c,routes:{...c.routes,[key]:e.target.value}}})}>
    <option value="">{invalid?'请选择图片模型':'默认 · '+models.find(m=>m.id===(c.defaultModel||config.backend))?.label}</option>
    {models.map(m=><option key={m.id} value={m.id} disabled={capture&&!m.vision}>{m.label}</option>)}
   </select>
   <button className={'btn btn-sm'+(c.prompts[key]?' configured':'')} title={name+'提示词'} onClick={()=>editPrompt(key)}>提示词</button>
  </span>
 }
 const catalog=capture?screenshot:selection
 const ids=capture?captureOrder(config.center.captureActions):config.enabledActions
 const items=ids.flatMap(id=>catalog.filter(a=>a.id===id))
 const extra=catalog.filter(a=>!ids.includes(a.id))
 const [target,setTarget]=useState(-1)
 const origin=useRef(-1)
 const list=useRef<HTMLDivElement>(null)
 function update(next:string[]){
  void save(capture?{...config,center:{...config.center,captureActions:next}}:{...config,enabledActions:next})
 }
 function move(from:number,to:number){
  if(from===to||from<0||to<0||to>=items.length)return
  const next=items.map(a=>a.id)
  next.splice(to,0,...next.splice(from,1))
  update(next)
 }
 function indexAt(y:number){
  const rows=Array.from(list.current!.children)
  const index=rows.findIndex(r=>r.getBoundingClientRect().bottom>y)
  return index<0?rows.length-1:index
 }
 function finish(){origin.current=-1;setTarget(-1)}
 return <>
  <div className="sc-row">
   <button className="btn" onClick={()=>editPrompt('global')}>全局提示词</button>
   <button className="btn" title="恢复工具栏默认布局" onClick={()=>update(capture?captureOrder():defaults)}><RotateCcw size={14}/>恢复默认布局</button>
  </div>
  <div className="bar-sample" aria-label="工具栏预览">
   {items.map(a=><span key={a.id} title={a.label}>{a.icon}</span>)}
   {!capture&&!items.length?'划词工具栏已隐藏':<span title="关闭"><X size={15}/></span>}
  </div>
  <p>拖动左侧手柄调整顺序，或使用左右箭头移动。移除的工具可从下方加回。{capture?'双击选区翻译和 Esc 取消仍可用。':'移除全部工具将隐藏划词栏。'}</p>
  <div className="bar-list" ref={list}>
   {items.map((a,i)=><div key={a.id} className={target===i?'drop':''}>
    <span className="bar-grip" title={'拖动'+a.label}
     onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);origin.current=i;setTarget(i)}}
     onPointerMove={e=>{
      if(origin.current<0)return
      const scroll=list.current!.closest('main')!,bounds=scroll.getBoundingClientRect()
      if(e.clientY>bounds.bottom-28)scroll.scrollTop+=16
      if(e.clientY<bounds.top+28)scroll.scrollTop-=16
      setTarget(indexAt(e.clientY))
     }}
     onPointerCancel={finish} onLostPointerCapture={finish}
     onPointerUp={e=>{move(origin.current,indexAt(e.clientY));finish()}}><GripVertical size={16}/></span>
    {a.icon}<span className="sc-grow">{a.label}</span>
    {controls(a.id)}
    <button className="icon-btn" disabled={!i} title={'左移'+a.label} onClick={()=>move(i,i-1)}><ArrowLeft size={15}/></button>
    <button className="icon-btn" disabled={i===items.length-1} title={'右移'+a.label} onClick={()=>move(i,i+1)}><ArrowRight size={15}/></button>
    <button className="icon-btn" title={'移除'+a.label} onClick={()=>update(ids.filter(id=>id!==a.id))}><X size={16}/></button>
   </div>)}
  </div>
  {!!extra.length&&<><h3>可添加的工具</h3><div className="bar-list">{extra.map(a=><div key={a.id}>
   {a.icon}<span className="sc-grow">{a.label}</span>{controls(a.id)}
   <button title={'添加'+a.label} className="icon-btn" onClick={()=>update([...ids,a.id])}><Plus size={16}/></button>
  </div>)}</div></>}
  <dialog ref={dialog} className="sc-dialog prompt-dialog">
   <h3>{prompt==='global'?'全局':tasks[prompt]}提示词</h3>
   <p>{prompt==='global'?'划词工具和截图工具共用，保存后对两边生效。':'在全局要求和内置指令上追加，留空使用默认要求。'}</p>
   <textarea autoFocus rows={6} value={draft} aria-label="提示词" onChange={e=>setDraft(e.target.value)}/>
   <h3>附加要求预览</h3>
   <p className="sc-preview">{[prompt!=='global'&&c.prompts.global,draft].filter(Boolean).join('\n\n')||'仅使用内置指令'}</p>
   <div className="sc-row">
    <button className="btn" onClick={()=>setDraft('')}>恢复默认</button>
    <span className="sc-grow"/>
    <button className="btn" onClick={()=>dialog.current?.close()}>取消</button>
    <button className="btn sc-dark" onClick={async()=>{
     await save({...config,center:{...c,prompts:{...c.prompts,[prompt]:draft}}})
     dialog.current?.close()
    }}>保存</button>
   </div>
  </dialog>
 </>
}
