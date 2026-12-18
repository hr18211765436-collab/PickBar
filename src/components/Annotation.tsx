import {useLayoutEffect,useRef,useState} from 'react'
import {Box,Point,clamp} from '../lib/capture'
import {GripVertical,Square,Pencil,Type,Grid3X3,Move,Undo2,Redo2,Trash2,Languages,Lightbulb,MessageSquareText,X,Check} from 'lucide-react'
import {createEditor} from '../lib/editor'

// One optical grid for the custom marks and Lucide's 24-unit icons.
function mark(path:string,strokeWidth=2){
 return function Mark({size}:{size:number}){
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d={path}/>
  </svg>
 }
}
const Arrow=mark('M3 21 21 3 M9 3h12v12')
const Line=mark('M2 12h20')
const Numbered=mark('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9.5 9l3-2v10 M9.5 17h6',1.8)
const Ocr=mark('M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M7 17l5-11 5 11 M9 13.5h6',2.3)
const tools=[Square,Arrow,Line,Pencil,Type,Grid3X3,Numbered,Move]
const names=['矩形','箭头','直线','画笔','文字','马赛克','编号','移动']
const actions=[
 {id:'ocr_extract',label:'OCR',Icon:Ocr},
 {id:'ocr_translate',label:'翻译',Icon:Languages},
 {id:'ocr_explain',label:'解释',Icon:Lightbulb},
 {id:'ask',label:'引用',Icon:MessageSquareText}
]
const toolIds=['rect','arrow','line','pen','text','mosaic','number','move']
export const captureItems=[
 ...tools.map((Icon,i)=>({id:toolIds[i],label:names[i],Icon})),
 {id:'undo',label:'撤销',Icon:Undo2},{id:'redo',label:'重做',Icon:Redo2},{id:'delete',label:'删除',Icon:Trash2},
 ...actions
]
export function captureOrder(order?:string[]|null){
 const ids=captureItems.map(t=>t.id)
 return order?[...new Set(order)].filter(id=>ids.includes(id)):ids
}
export type Surface={editor:ReturnType<typeof createEditor>;idle:boolean;submit:(id:string)=>void}
type Props={
 crop?:Box
 screen?:Box
 handle?:React.MutableRefObject<Surface|null>
 onCrop?:(r:Box)=>void
 double?:string
 moving?:boolean

 order?:string[]|null
 rect:{x:number;y:number;w:number;h:number}
 image:HTMLImageElement
 disabled?:boolean
 standalone?:boolean
 onSubmit:(action:string,png:string)=>void
 onCancel:()=>void
}
export function Annotation({order,rect,image,disabled,standalone,onSubmit,onCancel,crop,screen,handle,onCrop,double='ocr_translate',moving}:Props){
 const canvas=useRef<HTMLCanvasElement>(null)
 const editor=useRef<ReturnType<typeof createEditor>|null>(null)
 const items=captureOrder(order).filter(id=>!standalone||!actions.some(a=>a.id===id))
 const draw=items.filter(id=>toolIds.includes(id))
 const [selected,setTool]=useState('')
 const tool=toolIds.indexOf(draw.includes(selected)?selected:standalone?draw[0]||'move':'')
 const [manual,place]=useState<Point>()
 const offset=useRef<Point>()
 const [color,setColor]=useState('#ff514b')
 const [size,setSize]=useState(4)
 const [error,setError]=useState('')
 const submit=(id:string)=>{
  if(disabled||!editor.current||id==='none')return
  try{onSubmit(id,editor.current.exportPNG())}catch{setError('合成失败，请重新框选')}
 }
 const trigger=useRef(submit)
 trigger.current=submit
 useLayoutEffect(()=>{
  const c=canvas.current!,base=document.createElement('canvas')
  const frame=crop||{x:0,y:0,w:image.naturalWidth,h:image.naturalHeight}
  base.width=c.width=frame.w
  base.height=c.height=frame.h
  base.getContext('2d')!.drawImage(image,frame.x,frame.y,c.width,c.height,0,0,c.width,c.height)
  const instance=createEditor(c,base,()=>trigger.current(standalone?'done':double),image,crop,onCrop)
  editor.current=instance
  const key=(e:KeyboardEvent)=>{
   if(e.defaultPrevented||e.target instanceof HTMLTextAreaElement||instance.drawing())return
   if(e.key==='Enter'&&!(e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible'))){e.preventDefault();trigger.current(standalone?'done':'ocr_translate')}
   if(e.key==='Delete')instance.del()
   if(e.ctrlKey&&['y','z'].includes(e.key)){e.preventDefault();instance.step(e.shiftKey||e.key==='y')}
  }
  window.addEventListener('keydown',key)
  return ()=>{instance.dispose();editor.current=null;if(handle)handle.current=null;window.removeEventListener('keydown',key)}
 },[image,standalone])
 useLayoutEffect(()=>editor.current?.select(tool,color,size),[tool,color,size])
 useLayoutEffect(()=>{
  if(handle&&editor.current)handle.current={editor:editor.current,idle:tool<0,submit}
 })
 const bounds=screen||{x:0,y:0,w:innerWidth,h:innerHeight}
 const width=Math.min(bounds.w-16,Math.min(580,Math.max(draw.length?310:72,items.length*31+84)))
 const left=manual?clamp(manual.x,0,innerWidth-width):clamp(rect.x+rect.w-width,bounds.x+8,bounds.x+bounds.w-width-8)
 const bottom=rect.y+rect.h
 const autoTop=bottom+98<=bounds.y+bounds.h?bottom+6:rect.y>=bounds.y+98?rect.y-94:bottom-94
 const top=manual?clamp(manual.y,0,innerHeight-92):clamp(autoTop,bounds.y+4,bounds.y+bounds.h-96)
 return <div className="editor-area" onMouseDown={e=>e.stopPropagation()} style={{visibility:moving?'hidden':undefined}}>
  <canvas ref={canvas} style={{position:'fixed',left:rect.x,top:rect.y,width:rect.w,height:rect.h,touchAction:'none',cursor:tool<0?'move':undefined}}/>
  <div className="ask-tools" style={{left,top,width}}>
   <div className="ask-row">
   {!standalone&&<button title="拖动截图工具栏" className="crop-grip"
    onPointerDown={e=>{if(!e.button){offset.current={x:e.clientX-left,y:e.clientY-top};e.currentTarget.setPointerCapture(e.pointerId)}}}
    onPointerMove={e=>{if(offset.current)place({x:e.clientX-offset.current.x,y:e.clientY-offset.current.y})}}
    onLostPointerCapture={()=>{offset.current=undefined}}><GripVertical size={16}/></button>}
   {items.map((id,i)=>{
    const {label,Icon}=captureItems.find(t=>t.id===id)!
    const index=toolIds.indexOf(id)
    const choose=()=>{
     if(index>=0)setTool(!standalone&&selected===id?'':id)
     else if(id==='undo'||id==='redo')editor.current?.step(id==='redo')
     else if(id==='delete')editor.current?.del()
     else submit(id)
    }
    const divider=i>0&&((id==='undo'&&draw.includes(items[i-1]))||
     (actions.some(a=>a.id===id)&&!actions.some(a=>a.id===items[i-1])))
    return [divider&&<i key={'sep-'+id}/>,<button key={id} disabled={disabled} title={label} aria-label={label}
     className={index>=0&&index===tool||id==='ask'?'chosen':''} onClick={choose}><Icon size={17}/></button>]
   })}
   {standalone&&<button title="完成" onClick={()=>submit('done')}><Check size={17}/></button>}
   <button title="取消" onClick={onCancel}><X size={17}/></button>
   </div>
   {draw.length>0&&<div className="ask-row palette">
    {['#ff514b','#ffa828','#16b987','#4788ff','#ffffff','#191919'].map(s=><button aria-label={s} key={s} style={{background:s}} onClick={()=>setColor(s)}/>)}
    <input aria-label="颜色" type="color" value={color} onChange={e=>setColor(e.target.value)}/>
    <input aria-label="粗细" type="range" min="1" max="12" value={size} onChange={e=>setSize(+e.target.value)}/>
   </div>}
   {error}
  </div>
 </div>
}
