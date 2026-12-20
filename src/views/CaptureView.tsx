import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {Annotation,Surface} from '../components/Annotation'
import {applyResolvedTheme,AppConfig,ScreenCaptureSession} from '../types'
import {Grid,Region,indexFrame,panelsAt} from '../lib/panels'
import {Box,Point,Drag,adjust,candidates,clamp,clip,defaults,handles,inside,move,preciseHit,same,snapPoint} from '../lib/capture'
import '../styles/capture.css'

type Gesture=Drag&{id:number;started:boolean;last?:Box;origin?:Point}
const cancel=()=>void invoke('cancel_screen_capture')
export function CaptureView(){
 const [session,setSession]=useState<ScreenCaptureSession>()
 const [config,configure]=useState<AppConfig>()
 const [error,fail]=useState('')
 const [ready,loaded]=useState(false)
 const [size,resize]=useState({w:innerWidth,h:innerHeight})
 const image=useRef<HTMLImageElement>(null)
 const surface=useRef<Surface|null>(null)
 const [box,display]=useState<Box>()
 const [locked,lock]=useState(false)
 const [moving,setMoving]=useState(false)
 const [lens,zoom]=useState<Point>()
 const [space,hold]=useState(false)
 const busy=useRef(false)
 const [sending,send]=useState(false)
 const opts={...defaults,...config?.center.captureSettings}
 const sx=(session?.width||size.w)/size.w,sy=(session?.height||size.h)/size.h
 const css=(r:Box)=>({x:r.x/sx,y:r.y/sy,w:r.w/sx,h:r.h/sy})
 const scene=session?.scene
 const lastScreen=useRef<Box>()
 useEffect(()=>{
  document.body.className='view-capture'
  void invoke<string>('get_effective_theme').then(applyResolvedTheme)
  void invoke<AppConfig>('get_config').then(configure)
  void invoke<ScreenCaptureSession>('get_capture_session').then(s=>s?setSession(s):cancel())
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('.capture-bg')?.getAttribute('data-ready'))cancel()}
  window.addEventListener('keydown',escape)
  const onResize=()=>resize({w:innerWidth,h:innerHeight})
  window.addEventListener('resize',onResize)
  return ()=>{window.removeEventListener('resize',onResize);window.removeEventListener('keydown',escape)}
 },[])

 useEffect(()=>{
  if(!ready||!session||!config)return
  const desktop={x:0,y:0,w:session.width,h:session.height}
  const data=session.scene||{screens:[desktop],windows:[]}
  const settings={...defaults,...config.center.captureSettings}
  const token=session.previewUrl
  const node=document.querySelector<HTMLElement>('.capture-overlay')!
  let pointer:Point={x:data.cursor?.[0]??0,y:data.cursor?.[1]??0}
  let current:Box|undefined,preview:Box|undefined,gesture:Gesture|undefined
  let lastClick:Point|undefined,clickTime=0
  let alt=false,pan=false,manual=false,dead=false,loading=false
  let windowOnly=false
  let extra:Region[]=[],deep:Region[]=[],index=-1,timer=0,frame=0,anchor=pointer
  let grid:Grid|undefined,stopIndex:(()=>void)|undefined
  let inspected:Point|undefined,inspectedIndex=-1
  let retryTimer=0
  const attempts=new Map<number,number>()
  const cache=new Map<number,Region[]>()
  if(settings.deep&&data.initial)cache.set(...data.initial)
  const px=()=>desktop.w/innerWidth
  const point=(e:MouseEvent)=>({x:clamp(Math.round(e.clientX*px()),0,desktop.w-1),y:clamp(Math.round(e.clientY*desktop.h/innerHeight),0,desktop.h-1)})
  const levels=()=>candidates(data,desktop,pointer,deep,extra,px())
  const monitor=()=>data.screens.find(s=>inside(s,pointer))||desktop
  const remember=(r:Box)=>{void invoke('remember_crop',{session:token,rect:r})}
  function commit(r:Box,history=true){
   if(r.w<2||r.h<2)return
   if(current&&history&&!same(current,r))surface.current?.editor.resize(r)
   current=r;preview=r;lastScreen.current=monitor();lock(true);display(r);fail('');remember(r)
   zoom(undefined)
  }
  undoCrop.current=r=>commit(r,false)
  function refresh(){
   if(current||gesture||alt||!settings.auto||manual||dead)return
   const hit=levels(),best=windowOnly?hit.win:hit.best
   if(preview&&same(preview,best,2))return
   // Do not trap a smaller label that starts flush with the cell boundary.
   if(preview&&inside(preview,pointer,2*px())&&!inside(preview,pointer)&&best.w*best.h>=preview.w*preview.h)return
   preview=best;display(best)
  }
  function schedule(){
   if(windowOnly||!settings.deep||timer||loading||index<0||current||dead||manual||alt||gesture)return
   if(inspectedIndex===index&&inspected&&pointer.x===inspected.x&&pointer.y===inspected.y){
    // Chromium may initialise accessibility only after the first request.
    // Limit retries per window, including when resting on empty background.
    const count=attempts.get(index)||0
    if(!retryTimer&&count<3&&!deep.some(r=>preciseHit(r,px()))){
     retryTimer=window.setTimeout(()=>{retryTimer=0;enrich()},count===1?65:140)
    }
    return
   }
   clearTimeout(retryTimer);retryTimer=0
   // Throttle rather than debounce. Continuous movement must not starve UIA.
   timer=window.setTimeout(enrich,16)
  }
  function enrich(){
   timer=0
   if(windowOnly||dead||gesture||current||manual||alt||!settings.auto||index<0||loading)return
   const at=pointer,root=index
   inspected=at;inspectedIndex=root
   attempts.set(root,(attempts.get(root)||0)+1)
   loading=true
   void invoke<Region[]>('inspect_capture',{session:token,index:root,...at}).then(rows=>{
    if(dead||!Array.isArray(rows))return
    const saved=cache.get(root)||[]
    const latest=rows.filter(r=>r.w>0&&r.h>0)
    cache.set(root,[...latest,...saved.filter(v=>!latest.some(r=>same(r,v)))].slice(0,256))
    if(root!==index||current||gesture)return
    deep=cache.get(root)!.filter(r=>inside(r,pointer))
    refresh()
   }).catch(()=>{}).finally(()=>{loading=false;schedule()})
  }
  function hover(){
   frame=0
   if(current||gesture||dead||!settings.auto)return
   if(settings.zoom)zoom(pointer)
   if(alt)return
   if(manual&&Math.hypot(pointer.x-anchor.x,pointer.y-anchor.y)<=5*px())return
   manual=false
   index=data.windows.findIndex(w=>inside(w.rect,pointer))
   deep=(cache.get(index)||[]).filter(r=>inside(r,pointer))
   const root=data.windows[index]?.rect
   extra=grid?panelsAt(grid,pointer,root?clip(root,desktop):monitor()):[]
   refresh()
   schedule()
  }
  if(settings.auto&&settings.content){
   try{
    stopIndex=indexFrame(image.current!,result=>{
     grid=result
     if(!dead&&!manual&&!current&&!gesture)hover()
    })
   }catch{ /* Native selection and manual drag remain available. */ }
  }
  function cycle(dir:number){
   if(!settings.auto||windowOnly||alt||gesture||surface.current&&(!surface.current.idle||surface.current.editor.hasMarks()))return
   const {levels:all,best}=levels()
   const r=current||preview||best
   let i=all.findIndex(v=>same(v,r,2))
   if(i<0)i=all.findIndex(v=>same(v,best,2))
   const next=all[clamp(i+dir,0,all.length-1)]
   if(!next)return
   manual=true;anchor=pointer
   if(current)commit(next)
   else {preview=next;display(next)}
  }
  function back(){
   if(busy.current)return
   if(gesture){
    gesture=undefined;setMoving(false);zoom(undefined);display(current||preview);hover();return
   }
   if(surface.current?.editor.dismiss())return
   if(current){
    lastClick=undefined;current=undefined;preview=undefined;manual=false;lock(false);display(undefined);hover()
   }else cancel()
  }
  function nearby(p:Point){
   const root=data.windows.find(w=>inside(w.rect,p,6*px()))
   const edges=[...data.screens,...(root?[root.rect,...root.children]:[]),...deep,...extra]
   return edges.map(r=>clip(r,desktop)).filter(r=>r.w>0&&r.h>0)
  }
  function down(e:PointerEvent){
   if(e.button!==0||busy.current||gesture||surface.current?.editor.drawing())return
   const el=e.target as HTMLElement
   if(el.closest('.ask-tools')||el.id==='annotation')return
   if(document.getElementById('annotation')){document.getElementById('annotation')?.blur();e.stopPropagation();return}
   pointer=point(e)
   const edge=el.dataset.edge
   const over=current&&inside(current,pointer)
   if(over&&!edge&&!pan&&!surface.current?.idle)return
   if(!current&&!manual)hover()
   const kind=edge||(over||pan&&current?'move':'new')
   const origin=kind==='new'&&settings.snap&&!e.altKey?snapPoint(pointer,nearby(pointer),5*px()):pointer
   gesture={from:pointer,origin,kind,old:current,id:e.pointerId,started:false}
   node.setPointerCapture(e.pointerId)
   e.preventDefault();e.stopPropagation()
  }
  function drag(e:PointerEvent){
   pointer=point(e)
   const d=gesture
   if(!d){
    if(!current&&!frame)frame=requestAnimationFrame(hover)
    return
   }
   if(d.id!==e.pointerId)return
   if(!d.started&&Math.hypot(pointer.x-d.from.x,pointer.y-d.from.y)<3*px())return
   d.started=true
   const edges=settings.snap&&!e.altKey?nearby(pointer):[]
   if(d.origin&&!e.altKey)d.from=d.origin
   const r=adjust(d,pointer,desktop,edges,edges.length?5*px():0,e.shiftKey)
   d.last=r
   display(r);setMoving(true)
   if(settings.zoom&&d.kind!=='move'){
    const nearest=(v:number,start:number,len:number)=>Math.abs(v-start)<Math.abs(v-start-len)?start:start+len
    zoom({x:/[we]|new/.test(d.kind)?nearest(pointer.x,r.x,r.w):pointer.x,y:/[ns]/.test(d.kind)?nearest(pointer.y,r.y,r.h):pointer.y})
   }
  }
  function up(e:PointerEvent){
   const d=gesture
   if(!d||d.id!==e.pointerId)return
   drag(e);gesture=undefined;zoom(undefined);setMoving(false)
   if(d.started){
    lastClick=undefined
    if(d.last&&d.last.w>=2&&d.last.h>=2)commit(d.last)
    else display(current||preview)
    return
   }
   if(d.kind==='new'){
    if(settings.auto&&!alt&&!e.altKey)commit(!current&&preview&&inside(preview,pointer)?preview:levels().best)
    else if(!current)display(undefined)
   }
   if(d.kind!=='move'&&d.kind!=='new'){lastClick=undefined;return}
   const now=performance.now()
   if(current&&lastClick&&now-clickTime<420&&Math.hypot(lastClick.x-pointer.x,lastClick.y-pointer.y)<5*px()){
    surface.current?.submit(settings.double);lastClick=undefined
   }else{lastClick=pointer;clickTime=now}
  }
  function key(e:KeyboardEvent){
   if(e.target instanceof HTMLTextAreaElement||busy.current)return
   if(e.key==='Escape'){e.preventDefault();if(!e.repeat)back();return}
   if(e.key==='Alt'){
    alt=true;e.preventDefault()
    if(!current&&!gesture){preview=undefined;display(undefined)}
    return
   }
   if(e.key===' '){e.preventDefault();pan=true;hold(true);return}
   if(gesture||surface.current?.editor.drawing()){e.preventDefault();return}
   if(e.key==='Tab'&&!current&&settings.auto&&!alt&&!e.ctrlKey&&!e.shiftKey){
    e.preventDefault()
    if(!e.repeat){windowOnly=!windowOnly;manual=false;preview=undefined;hover()}
    return
   }
   if(e.key==='Enter'){
    e.preventDefault()
    if(e.repeat)return
    if(!current&&preview)commit(preview)
    else if(current)surface.current?.submit('ocr_translate')
    return
   }
   if(e.target instanceof HTMLInputElement&&e.target.matches(':focus-visible'))return
   const k=e.key.toLowerCase()
   const {win,screen}=levels()
   if(k==='a'&&e.ctrlKey){e.preventDefault();commit(desktop)}
   else if(!e.ctrlKey&&!e.altKey&&!e.metaKey){
    if(k==='w')commit(win)
    if(k==='f')commit(screen)
    if(k==='r'&&data.previous)commit(data.previous)
    if(current&&k.startsWith('arrow')){
     e.preventDefault()
     const step=e.shiftKey?10:1
     commit(move(current,k==='arrowleft'?-step:k==='arrowright'?step:0,k==='arrowup'?-step:k==='arrowdown'?step:0,desktop))
    }
   }
  }
  function release(e:KeyboardEvent){
   if(e.key==='Alt'){alt=false;manual=false;hover()}
   if(e.key===' '){pan=false;hold(false)}
  }
  function wheel(e:WheelEvent){
   if((e.target as HTMLElement).closest('.ask-tools')||document.getElementById('annotation'))return
   e.preventDefault();pointer=point(e);if(e.deltaY)cycle(e.deltaY<0?1:-1)
  }
  function context(e:MouseEvent){e.preventDefault();back()}
  function lost(){if(gesture)back()}
  function blur(){pan=false;hold(false);alt=false;lost()}
  node.addEventListener('pointerdown',down,true)
  node.addEventListener('pointermove',drag)
  node.addEventListener('pointerup',up)
  node.addEventListener('lostpointercapture',lost)
  node.addEventListener('wheel',wheel,{passive:false})
  window.addEventListener('contextmenu',context)
  window.addEventListener('keydown',key,true)
  window.addEventListener('keyup',release)
  window.addEventListener('blur',blur)
  if(data.cursor)hover()
  return ()=>{
   dead=true;stopIndex?.();clearTimeout(timer);clearTimeout(retryTimer);cancelAnimationFrame(frame)
   node.removeEventListener('pointerdown',down,true)
   node.removeEventListener('pointermove',drag)
   node.removeEventListener('pointerup',up)
   node.removeEventListener('lostpointercapture',lost)
   node.removeEventListener('wheel',wheel)
   window.removeEventListener('contextmenu',context)
   window.removeEventListener('keydown',key,true)
   window.removeEventListener('keyup',release)
   window.removeEventListener('blur',blur)
  }
 },[ready,session,config])
 const undoCrop=useRef<(r:Box)=>void>(()=>{})
 async function submit(action:string,composite:string){
  if(!session||!box||busy.current||moving)return
  busy.current=true;send(true)
  try{await invoke('submit_screen_capture',{composite,action,anchorX:session.originX+Math.round(box.x+box.w/2),anchorY:session.originY+box.y+box.h})}
  catch(e){fail(String(e));busy.current=false;send(false)}
 }
 const r=box&&css(box)
 const viewport={x:0,y:0,w:size.w,h:size.h}
 const screenAt=(p:Point)=>clip(css(scene?.screens.find(s=>inside(s,p))||lastScreen.current||{x:0,y:0,w:size.w*sx,h:size.h*sy}),viewport)
 const screen=box?screenAt({x:box.x+box.w-1,y:box.y+box.h-1}):viewport
 const corner=box?screenAt(box):viewport
 return <div className={'capture-overlay'+(space?' panning':'')}>
  {session&&<img ref={image} crossOrigin="anonymous" src={session.previewUrl} className="capture-bg" draggable={false} alt=""
   onError={()=>fail('无法载入截图，请按 Esc 后重试')} onLoad={()=>{loaded(true);void invoke('show_capture_window')}} data-ready={ready&&config?'true':undefined}/>}
  {!r&&<div className="capture-dim-full"/>}
  {r&&box&&<>
   {locked&&image.current&&<Annotation order={config?.center.captureActions} rect={r} crop={box} screen={screen}
    double={opts.double} handle={surface} moving={moving} onCrop={b=>undoCrop.current(b)} image={image.current}
    disabled={sending} onSubmit={submit} onCancel={cancel}/>}
   <div className="capture-marquee" style={{left:r.x,top:r.y,width:r.w,height:r.h}}>
    {locked&&!moving&&handles.map(h=><i key={h} data-edge={h} style={{cursor:h+'-resize',left:h.includes('w')?0:h.includes('e')?'100%':'50%',top:h.includes('n')?0:h.includes('s')?'100%':'50%'}}/>)}
    {locked&&!moving&&['n','s','e','w'].map(h=><b key={h} data-edge={h} style={{cursor:h+'-resize'}}/>)}
   </div>
   {opts.size&&session&&<div className="capture-size-badge" data-origin={`${box.x+session.originX},${box.y+session.originY}`} style={{left:clamp(r.x,corner.x+3,corner.x+corner.w-185),top:r.y>=corner.y+28?r.y-26:corner.y+7}}>{box.w} × {box.h}</div>}
  </>}
  {lens&&image.current&&session&&<Loupe p={lens} origin={session} x={lens.x/sx} y={lens.y/sy} screen={screenAt(lens)} image={image.current}/>}
  {error&&<div className="capture-guide-pill">{error}</div>}
 </div>
}

function Loupe({p,x,y,screen,image,origin}:{p:Point;x:number;y:number;screen:Box;image:HTMLImageElement;origin:ScreenCaptureSession}){
 const ref=useRef<HTMLCanvasElement>(null)
 const color=useRef<HTMLSpanElement>(null)
 const u=clamp(p.x,0,origin.width-1),v=clamp(p.y,0,origin.height-1)
 useLayoutEffect(()=>{
  const g=ref.current!.getContext('2d',{willReadFrequently:true})!
  g.imageSmoothingEnabled=false;g.clearRect(0,0,135,81)
  g.drawImage(image,u-7,v-4,15,9,0,0,135,81)
  const [r,gc,b]=g.getImageData(67,40,1,1).data
  const rgb=`rgb(${r}, ${gc}, ${b})`
  color.current!.textContent=rgb
  ref.current!.parentElement!.style.setProperty('--sample',rgb)
 },[u,v,image])
 const left=x+155<screen.x+screen.w?x+16:x-153
 const top=y+150<screen.y+screen.h?y+16:y-148
 return <div className="crop-lens" style={{left,top}}>
  <canvas ref={ref} width={135} height={81}/>
  <div>({u+origin.originX}, {v+origin.originY})</div>
  <span ref={color}/>
 </div>
}
