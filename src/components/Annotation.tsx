import {useLayoutEffect,useRef,useState} from 'react'
import {Square,ArrowUpRight,Minus,Pencil,Type,Grid3X3,Move,Undo2,Redo2,Trash2,Languages,ScanText,Lightbulb,MessageSquareText,Plus,X,Check} from 'lucide-react'
import {createEditor} from '../lib/editor'

const tools=[Square,ArrowUpRight,Minus,Pencil,Type,Grid3X3,()=> <span style={{fontSize:19}}>①</span>,Move]
const names=['矩形','箭头','直线','画笔','文字','马赛克','编号','移动']
const actions=[Languages,ScanText,Lightbulb,MessageSquareText,Plus]
const ids=['ocr_translate','ocr_extract','ocr_explain','ask','append']
type Props={
 rect:{x:number;y:number;w:number;h:number}
 image:HTMLImageElement
 disabled?:boolean
 standalone?:boolean
 onSubmit:(action:string,png:string)=>void
 onCancel:()=>void
}
export function Annotation({rect,image,disabled,standalone,onSubmit,onCancel}:Props){
 const canvas=useRef<HTMLCanvasElement>(null)
 const editor=useRef<ReturnType<typeof createEditor>|null>(null)
 const [tool,setTool]=useState(0)
 const [color,setColor]=useState('#ff514b')
 const [size,setSize]=useState(4)
 const [error,setError]=useState('')
 const submit=(id:string)=>{
  if(disabled||!editor.current)return
  try{onSubmit(id,editor.current.exportPNG())}catch{setError('合成失败，请重新框选')}
 }
 const trigger=useRef(submit)
 trigger.current=submit
 useLayoutEffect(()=>{
  const c=canvas.current!,base=document.createElement('canvas')
  const sx=image.naturalWidth/innerWidth,sy=image.naturalHeight/innerHeight
  base.width=c.width=standalone?image.naturalWidth:Math.round(rect.w*sx)
  base.height=c.height=standalone?image.naturalHeight:Math.round(rect.h*sy)
  base.getContext('2d')!.drawImage(image,standalone?0:Math.round(rect.x*sx),standalone?0:Math.round(rect.y*sy),c.width,c.height,0,0,c.width,c.height)
  const instance=createEditor(c,base,()=>trigger.current(standalone?'done':'ocr_translate'))
  editor.current=instance
  const key=(e:KeyboardEvent)=>{
   if(e.target instanceof HTMLTextAreaElement)return
   if(e.key==='Enter'){e.preventDefault();trigger.current(standalone?'done':'ocr_translate')}
   if(e.key==='Delete')instance.del()
   if(e.ctrlKey&&['y','z'].includes(e.key)){e.preventDefault();instance.step(e.shiftKey||e.key==='y')}
  }
  window.addEventListener('keydown',key)
  return ()=>{instance.dispose();editor.current=null;window.removeEventListener('keydown',key)}
 },[image,rect,standalone])
 useLayoutEffect(()=>editor.current?.select(tool,color,size),[tool,color,size,rect])
 const width=Math.min(innerWidth-16,standalone?424:550)
 const left=Math.max(8,Math.min(innerWidth-width-8,rect.x+rect.w-width))
 const top=rect.y+rect.h+96<=innerHeight?rect.y+rect.h+6:rect.y>96?rect.y-92:Math.max(5,innerHeight-94)
 return <div className="editor-area" onMouseDown={e=>e.stopPropagation()}>
  <canvas ref={canvas} style={{position:'fixed',left:rect.x,top:rect.y,width:rect.w,height:rect.h,touchAction:'none'}}/>
  <div className="ask-tools" style={{left,top,width}}>
   <div className="ask-row">
   {tools.map((Icon,i)=><button key={i} title={names[i]} className={tool===i?'chosen':''} onClick={()=>setTool(i)}><Icon size={17}/></button>)}
   <i/>
   <button title="撤销" onClick={()=>editor.current?.step(false)}><Undo2 size={16}/></button>
   <button title="重做" onClick={()=>editor.current?.step(true)}><Redo2 size={16}/></button>
   <button title="删除" onClick={()=>editor.current?.del()}><Trash2 size={16}/></button>
   <i/>
   {standalone?<button title="完成" onClick={()=>submit('done')}><Check size={17}/></button>:actions.map((Icon,i)=><button key={i} disabled={disabled} title={['识图翻译','提取文字','解释','引用提问','追加到提问'][i]} className={i===3?'chosen':''} onClick={()=>submit(ids[i])}><Icon size={17}/></button>)}
   <button title="取消" onClick={onCancel}><X size={17}/></button>
   </div>
   <div className="ask-row palette">
    {['#ff514b','#ffa828','#16b987','#4788ff','#ffffff','#191919'].map(s=><button aria-label={s} key={s} style={{background:s}} onClick={()=>setColor(s)}/>)}
    <input aria-label="颜色" type="color" value={color} onChange={e=>setColor(e.target.value)}/>
    <input aria-label="粗细" type="range" min="1" max="12" value={size} onChange={e=>setSize(+e.target.value)}/>
    {error}
   </div>
  </div>
 </div>
}
