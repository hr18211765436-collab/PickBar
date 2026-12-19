/// <reference types="vite/client" />
import EdgeWorker from './edges.worker?worker&inline'
import type {Box,Point} from './capture'
export type Line={pos:number;start:number;end:number}
export type Grid={vertical:Line[];horizontal:Line[];blocks:Box[];runs:Box[]}
export type Region=Box&{control?:boolean;panel?:boolean;label?:boolean;run?:boolean}

export function indexFrame(image:HTMLImageElement,callback:(grid:Grid)=>void){
 const w=image.naturalWidth,h=image.naturalHeight
 const scale=Math.min(1,Math.sqrt(8500000/(w*h)))
 const width=Math.round(w*scale),height=Math.round(h*scale)
 let closed=false
 const worker=new EdgeWorker()
 worker.onmessage=({data}:MessageEvent<Grid>)=>{
  if(closed)return
  function restore(lines:Line[],across:number,along:number){
   for(const s of lines){
    s.pos=Math.round(s.pos*across)
    s.start=Math.round(s.start*along)
    s.end=Math.round(s.end*along)
   }
  }
  restore(data.vertical,w/width,h/height)
  restore(data.horizontal,h/height,w/width)
  for(const b of [...data.blocks,...data.runs]){
   b.x=Math.round(b.x*w/width);b.w=Math.round(b.w*w/width)
   b.y=Math.round(b.y*h/height);b.h=Math.round(b.h*h/height)
  }
  callback(data)
 }
 worker.onerror=e=>{e.preventDefault();worker.terminate()}
 void createImageBitmap(image,{resizeWidth:width,resizeHeight:height,resizeQuality:'low'}).then(bitmap=>{
  if(closed)bitmap.close()
  else worker.postMessage(bitmap,[bitmap])
 }).catch(()=>worker.terminate())
 return ()=>{closed=true;worker.terminate()}
}

// Divide the window using separators that span most of the current pane.
// Window edges complete open panels such as sidebars and browser toolbars.
function split(lines:Line[],point:number,lo:number,hi:number,start:number,end:number){
 let a=lo,b=hi
 for(const l of lines){
  if(l.pos<=lo+3||l.pos>=hi-3)continue
  const coverage=(Math.min(end,l.end)-Math.max(start,l.start))/(end-start)
  // An inset highlighted row is not a divider across the entire navigation pane.
  if(coverage<.75||coverage<.95&&l.start>start+4&&l.end<end-4)continue
  if(l.pos<=point)a=Math.max(a,l.pos)
  else b=Math.min(b,l.pos)
 }
 return b-a>=16?[a,b]:[lo,hi]
}

export function panelsAt(grid:Grid,p:Point,root:Box):Region[]{
 const regions:Region[]=[]
 const {x,y}=p
 const vertical=grid.vertical.filter(l=>l.pos>=root.x&&l.pos<=root.x+root.w&&l.start<=y+6&&l.end>=y-6)
 const horizontal=grid.horizontal.filter(l=>l.pos>=root.y&&l.pos<=root.y+root.h&&l.start<=x+6&&l.end>=x-6)
 let left=root.x,top=root.y,right=root.x+root.w,bottom=root.y+root.h
 for(let i=0;i<6;i++){
  const [a,b]=split(vertical,x,left,right,top,bottom)
  const [c,d]=split(horizontal,y,top,bottom,left,right)
  if(a===left&&b===right&&c===top&&d===bottom)break
  left=a;right=b;top=c;bottom=d
  if(right-left>=24&&bottom-top>=16)regions.push({x:left,y:top,w:right-left,h:bottom-top,panel:true})
 }
 // Match opposing runs of similar extent. Allow rounded ends, a missing edge,
 // and interruptions caused by icons or text inside a card.
 function boxes(pair:Line[],sides:Line[],u:number,v:number,flip:boolean){
  const before=pair.filter(l=>l.pos<=v).sort((a,b)=>b.pos-a.pos).slice(0,18)
  const after=pair.filter(l=>l.pos>v).sort((a,b)=>a.pos-b.pos).slice(0,18)
  for(const a of before){
   for(const b of after){
    const length=b.pos-a.pos
    if(length<15||Math.abs(a.start-b.start)>12||Math.abs(a.end-b.end)>12)continue
    let lo=Math.min(a.start,b.start),hi=Math.max(a.end,b.end)
    const allowance=Math.min(24,Math.max(6,length*.32,(hi-lo)*.04))
    let l:Line|undefined,r:Line|undefined
    for(const s of sides){
     if(s.start<a.pos-allowance&&s.end>b.pos+allowance)continue
     if(s.start>a.pos+allowance||s.end<b.pos-allowance||s.end-s.start<length*.35)continue
     if(s.pos<=u&&Math.abs(s.pos-lo)<=allowance&&(!l||Math.abs(s.pos-lo)<Math.abs(l.pos-lo)))l=s
     if(s.pos>u&&Math.abs(s.pos-hi)<=allowance&&(!r||Math.abs(s.pos-hi)<Math.abs(r.pos-hi)))r=s
    }
    if(!l&&!r)continue
    if((!l||!r)&&Math.abs((l||r)!.end-(l||r)!.start-length)>allowance)continue
    lo=l?.pos??lo;hi=r?.pos??hi
    if(u<lo||u>=hi||hi-lo<15||Math.min(a.end-a.start,b.end-b.start)<.58*(hi-lo))continue
    if(length>4*(hi-lo)&&[l,r].some(s=>s&&(s.start<a.pos-8||s.end>b.pos+8)))continue
    const box=flip?{x:a.pos,y:lo,w:length,h:hi-lo}:{x:lo,y:a.pos,w:hi-lo,h:length}
    if(box.w>=22&&box.h>=16)regions.push({...box,panel:true})
    break
   }
  }
 }
 boxes(horizontal,vertical,x,y,false)
 boxes(vertical,horizontal,y,x,true)
 for(const r of regions.slice()){
  const [a,b]=split(vertical,x,r.x,r.x+r.w,r.y,r.y+r.h)
  const [c,d]=split(horizontal,y,r.y,r.y+r.h,r.x,r.x+r.w)
  if(b-a>=24&&d-c>=16&&(b-a<r.w||d-c<r.h))regions.push({x:a,y:c,w:b-a,h:d-c,panel:true})
 }
 for(const b of grid.blocks){
  if(x<b.x||y<b.y||x>=b.x+b.w||y>=b.y+b.h)continue
  if(b.x<root.x||b.y<root.y||b.x+b.w>root.x+root.w||b.y+b.h>root.y+root.h)continue
  // Keep the full chat bubble or code panel when its border already fits the text.
  if(!regions.some(r=>r.w*r.h<=b.w*b.h*3))regions.push(b)
 }
 for(const b of grid.runs){
  if(x<b.x||y<b.y||x>=b.x+b.w||y>=b.y+b.h)continue
  if(b.x<root.x-2||b.y<root.y-2||b.x+b.w>root.x+root.w+2||b.y+b.h>root.y+root.h+2)continue
  regions.push({...b,run:true})
 }
 return regions
}
