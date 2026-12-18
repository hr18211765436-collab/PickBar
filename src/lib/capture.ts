export type Point={x:number;y:number}
export type Box=Point&{w:number;h:number}
export type Scene={screens:Box[];windows:{rect:Box;children:Box[];owner?:Box}[];cursor?:[number,number];previous?:Box}
export const switches={auto:'自动窗口识别',deep:'深度控件识别',content:'内容区域识别',snap:'边缘自动吸附',size:'显示选区尺寸',zoom:'像素放大镜'}
export type Options=Record<keyof typeof switches,boolean>&{double:string}
export const defaults:Options={auto:true,deep:true,content:true,snap:true,size:true,zoom:true,double:'ocr_translate'}
export const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
export const area=(r:Box)=>r.w*r.h
export const inside=(r:Box,p:Point,t=0)=>p.x>=r.x-t&&p.y>=r.y-t&&p.x<r.x+r.w+t&&p.y<r.y+r.h+t
export const same=(a:Box,b:Box,t=0)=>Math.abs(a.x-b.x)<=t&&Math.abs(a.y-b.y)<=t&&Math.abs(a.w-b.w)<=t&&Math.abs(a.h-b.h)<=t
export function clip(a:Box,b:Box){
 const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y)
 return {x,y,w:Math.min(a.x+a.w,b.x+b.w)-x,h:Math.min(a.y+a.h,b.y+b.h)-y}
}
export function candidates(scene:Scene,desktop:Box,p:Point,extra:Box[],k:number){
 const screen=scene.screens.find(s=>inside(s,p))||desktop
 const index=scene.windows.findIndex(v=>inside(v.rect,p))
 const root=scene.windows[index]
 const win=root?clip(root.rect,desktop):screen
 const parts=[...(root?.children||[]),...extra].filter(r=>inside(r,p)).map(r=>clip(r,win))
 const levels:Box[]=[]
 const parents=root?.owner?[clip(root.owner,desktop)]:[]
 for(const r of [...parts,win,...parents,screen,desktop].sort((a,b)=>area(a)-area(b))){
  if(r.w>=6&&r.h>=6&&!levels.some(b=>same(b,r,2)))levels.push(r)
 }
 const best=levels.find(r=>r.w>=100*k&&r.h>=48*k&&area(r)>=9000*k*k&&area(r)<=area(win)&&inside(r,p))||win
 return {screen,index,win,levels,best}
}
// Probe broad, continuous colour transitions on a reduced copy of the frozen frame.
// Ignore isolated glyph strokes and edges without support on both axes.
export function edgeProbe(image:HTMLImageElement){
 const scale=Math.min(1,1600/image.naturalWidth,1000/image.naturalHeight)
 const c=document.createElement('canvas')
 const w=c.width=Math.round(image.naturalWidth*scale),h=c.height=Math.round(image.naturalHeight*scale)
 const g=c.getContext('2d',{willReadFrequently:true})!
 g.drawImage(image,0,0,w,h)
 const data=g.getImageData(0,0,w,h).data
 const diff=(a:number,b:number)=>Math.max(Math.abs(data[a]-data[b]),Math.abs(data[a+1]-data[b+1]),Math.abs(data[a+2]-data[b+2]))
 function find(x:number,y:number,d:number,vertical:boolean){
  const step=vertical?w*4:4,along=vertical?4:w*4
  const start=vertical?y:x,end=vertical?h:w,other=vertical?x:y
  const span=Math.min(vertical?32:18,other,(vertical?w:h)-other-1)
  if(span<4)return
  for(let i=start+d*3;i>=2&&i<end-2;i+=d){
   const offset=(y*w+x)*4+(i-start)*step
   let score=0
   for(let j=-span;j<=span;j+=2){
    const a=offset+j*along
    if(diff(a-step,a+step)>15)score++
   }
   if(score>span*.69)return Math.round((i+(d>0?1:0))/scale)
  }
 }
 return (p:Point):Box[]=>{
  const x=Math.floor(p.x*scale),y=Math.floor(p.y*scale)
  const a=find(x,y,-1,false),b=find(x,y,-1,true),u=find(x,y,1,false),v=find(x,y,1,true)
  return a!=null&&b!=null&&u!=null&&v!=null&&u-a>=48&&v-b>=32?[{x:a,y:b,w:u-a,h:v-b}]:[]
 }
}
export const handles=['nw','n','ne','e','se','s','sw','w']
export function move(r:Box,dx:number,dy:number,b:Box):Box{
 return {...r,x:clamp(r.x+dx,0,b.w-r.w),y:clamp(r.y+dy,0,b.h-r.h)}
}
export type Drag={from:Point;kind:string;old?:Box;lockX?:number;lockY?:number}
export function snapPoint(p:Point,edges:Box[],threshold:number){
 const q={...p}
 for(const axis of ['x','y'] as const){
  let distance=threshold+1
  for(const r of edges){
   if(!inside(r,p,threshold+1))continue
   for(const value of [r[axis],r[axis]+(axis==='x'?r.w:r.h)]){
    const gap=Math.abs(value-p[axis])
    if(gap<distance){q[axis]=value;distance=gap}
   }
  }
 }
 return q
}
export function adjust(d:Drag,p:Point,b:Box,edges:Box[],threshold:number,shift:boolean){
 const {kind,from,old}=d
 function snap(pos:number,axis:'x'|'y',size=0){
  const key=axis==='x'?'lockX':'lockY'
  if(!threshold){d[key]=undefined;return pos}
  const last=d[key]
  if(last!==undefined&&Math.abs(last-pos)<=threshold*1.6)return last
  let nearest=threshold+1
  d[key]=undefined
  for(const r of edges){
   const other=axis==='x'?'y':'x'
   if(p[other]<r[other]-threshold||p[other]>r[other]+(axis==='x'?r.h:r.w)+threshold)continue
   for(const side of [r[axis],r[axis]+(axis==='x'?r.w:r.h)]){
    for(const val of [side,side-size]){
     if(Math.abs(val-pos)<nearest){nearest=Math.abs(val-pos);d[key]=val}
    }
   }
  }
  return d[key]??pos
 }
 if(old&&kind==='move'){
  const x=snap(old.x+p.x-from.x,'x',old.w),y=snap(old.y+p.y-from.y,'y',old.h)
  return move(old,x-old.x,y-old.y,b)
 }
 const fresh=kind==='new'||!old
 const x=fresh?from.x:old.x+(kind.includes('w')?old.w:0)
 const y=fresh?from.y:old.y+(kind.includes('n')?old.h:0)
 let X=!fresh&&!/[ew]/.test(kind)?x+old.w:clamp(snap(p.x,'x'),0,b.w)
 let Y=!fresh&&!/[ns]/.test(kind)?y+old.h:clamp(snap(p.y,'y'),0,b.h)
 if(shift&&(fresh||kind.length===2)){
  const ratio=fresh?1:old.w/old.h,dx=X>=x?1:-1,dy=Y>=y?1:-1
  const w=Math.min(Math.max(Math.abs(X-x),Math.abs(Y-y)*ratio),dx>0?b.w-x:x,(dy>0?b.h-y:y)*ratio)
  X=x+dx*Math.round(w);Y=y+dy*Math.round(w/ratio)
 }
 return {x:Math.min(x,X),y:Math.min(y,Y),w:Math.abs(X-x),h:Math.abs(Y-y)}
}
