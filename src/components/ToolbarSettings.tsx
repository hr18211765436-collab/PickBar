import {useRef,useState} from 'react'
import {GripVertical,RotateCcw,X} from 'lucide-react'
import {defaults as captureDefaults,switches} from '../lib/capture'
import {choices,resolveModel,tasks} from '../lib/models'
import {DEFAULT_SELECTION_ACTIONS,ALL_ACTIONS,AppConfig} from '../types'
import {ACTION_ICON} from '../views/ToolbarView'
import {captureItems,captureOrder} from './Annotation'

const selection=ALL_ACTIONS.map(({id,label})=>({id,label,icon:ACTION_ICON[id]}))
const screenshot=captureItems.map(({id,label,Icon})=>({id,label,icon:<Icon size={16}/>}))


export function ToolbarSettings({config,save,capture}:{capture:boolean;config:AppConfig;save:(cfg:AppConfig)=>Promise<void>}){
 const c=config.center
 const models=choices(config)
 const defaultId=c.defaultModel||config.backend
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
    value={invalid?'':model.id} onChange={e=>void save({...config,center:{...c,routes:{...c.routes,[key]:e.target.value===defaultId?'':e.target.value}}})}>
    {invalid&&<option value="" hidden disabled>{!model?(c.disabled?.includes(resolveModel(config,key))?'模型已停用':'模型已删除'):capture?'请选择图片模型':'请选择模型'}</option>}
    {models.map(m=><option key={m.id} value={m.id} disabled={capture&&!m.vision}>{m.label}{m.id===defaultId?'（默认）':''}</option>)}
   </select>
   <button className={'btn btn-sm'+(c.prompts[key]?' configured':'')} title={name+'提示词'} onClick={()=>editPrompt(key)}>提示词</button>
  </span>
 }
 const catalog=capture?screenshot:selection
 const ids=capture?captureOrder(config.center.captureActions):config.enabledActions
 const items=ids.flatMap(id=>catalog.filter(a=>a.id===id))
 const isAI=(id:string)=>id==='ask'||id.startsWith('ocr_')
 const [tab,setTab]=useState(0)
 const annotation=tab===1
 const prefs={...captureDefaults,...c.captureSettings}
 function setPref(key:string,value:boolean|string){
  void save({...config,center:{...c,captureSettings:{...prefs,[key]:value}}})
 }
 // Older configurations contain only visible tools. Keep their relative order.
 const savedOrder=capture?c.captureLayout:c.selectionLayout
 const layout=[...new Set([...(savedOrder||[]),...ids,...catalog.map(a=>a.id)])]
  .filter(id=>catalog.some(a=>a.id===id))
 const [target,setTarget]=useState('')
 const origin=useRef(-1)

 function update(next:string[],order=next){
  void save(capture?{...config,center:{...c,captureActions:next,captureLayout:order}}:{...config,enabledActions:next,center:{...c,selectionLayout:order}})
 }
 function group(){
  const matches=(id:string)=>!capture||isAI(id)!==annotation
  const rows=layout.filter(matches).flatMap(id=>catalog.filter(a=>a.id===id))
  function move(from:number,to:number){
   if(from===to||from<0||to<0||to>=rows.length)return
   const sorted=rows.map(a=>a.id)
   sorted.splice(to,0,...sorted.splice(from,1))
   let cursor=0
   const order=layout.map(id=>matches(id)?sorted[cursor++]:id)
   update(order.filter(id=>ids.includes(id)),order)
  }
  function indexAt(handle:HTMLElement,y:number){
   const rows=Array.from(handle.closest('.bar-list')!.children)
   const index=rows.findIndex(r=>r.getBoundingClientRect().bottom>y)
   return index<0?rows.length-1:index
  }
  function finish(){origin.current=-1;setTarget('')}
  function toggle(id:string,label:string){
   const on=ids.includes(id)
   return <button className={'switch'+(on?' on':'')} role="switch" aria-label={'启用'+label} aria-checked={on}
    title={(on?'关闭':'启用')+label} onClick={()=>update(layout.filter(v=>v===id?!on:ids.includes(v)),layout)}/>
  }
  return <>
  <div className="bar-list">
   {rows.map((a,i)=><div key={a.id} className={target===a.id?'drop':''}>
    <span className="bar-grip" title={'拖动'+a.label}
     onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);origin.current=i;setTarget(a.id)}}
     onPointerMove={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId)||origin.current<0)return
      const scroll=e.currentTarget.closest('main')!,bounds=scroll.getBoundingClientRect()
      if(e.clientY>bounds.bottom-28)scroll.scrollTop+=16
      if(e.clientY<bounds.top+28)scroll.scrollTop-=16
      setTarget(rows[indexAt(e.currentTarget,e.clientY)].id)
     }}
     onPointerCancel={finish} onLostPointerCapture={finish}
     onPointerUp={e=>{move(origin.current,indexAt(e.currentTarget,e.clientY));finish()}}><GripVertical size={16}/></span>
    {a.icon}<span className="sc-grow">{a.label}</span>
    {controls(a.id)}
    {toggle(a.id,a.label)}
   </div>)}
  </div>
  </>
 }
 return <>
  {capture&&<div className="capture-title"><h2>截图工具</h2>
  <div className="segment capture-tabs" role="group" aria-label="截图工具分类">
   {['AI 工具','标注工具','截图设置'].map((name,i)=><button key={name} className={'segment-btn'+(tab===i?' active':'')}
    aria-pressed={tab===i} onClick={()=>setTab(i)}>{name}</button>)}
  </div></div>}
  {capture&&tab===2?<section className="card sc-list">
   {(Object.keys(switches) as (keyof typeof switches)[]).map(k=><div key={k}>
    <span>{switches[k]}</span>
    <button role="switch" aria-checked={prefs[k]} aria-label={switches[k]} className={'switch'+(prefs[k]?' on':'')} onClick={()=>setPref(k,!prefs[k])}/>
   </div>)}
   <div>双击选区执行动作<select aria-label="双击选区执行动作" value={prefs.double} onChange={e=>setPref('double',e.target.value)}>
    <option value="ocr_translate">翻译</option><option value="ocr_extract">OCR</option><option value="ocr_explain">解释</option><option value="ask">引用</option><option value="none">无操作</option>
   </select></div>
  </section>:<>
  <div className="sc-row">
   <button className="btn" onClick={()=>editPrompt('global')}>全局提示词</button>
   <button className="btn" title="恢复工具栏默认布局" onClick={()=>update(capture?captureOrder():DEFAULT_SELECTION_ACTIONS)}><RotateCcw size={14}/>恢复默认布局</button>
  </div>
  <div className={capture?'bar-sample':'bar-sample selection-sample'} aria-label="工具栏预览">
   {!capture&&items.length>0&&<GripVertical size={15} aria-hidden="true"/>}
   {items.map(a=><span key={a.id} title={a.label}>{a.icon}{!capture&&a.label}</span>)}
   {!capture&&!items.length?'划词工具栏已隐藏':<span title="关闭"><X size={15}/></span>}
  </div>
  {!capture&&<p>拖动左侧手柄调整顺序。关闭全部工具将隐藏划词栏。</p>}
  {group()}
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
  </dialog></>}
 </>
}
