// Index the frozen frame once, off the pointer event path. Only geometry leaves this worker.
import type {Box} from './capture'
import type {Line} from './panels'
self.onmessage=({data:bitmap}:MessageEvent<ImageBitmap>)=>{
 const {width:w,height:h}=bitmap
 const canvas=new OffscreenCanvas(w,h)
 const g=canvas.getContext('2d')!
 g.drawImage(bitmap,0,0)
 bitmap.close()
 const data=g.getImageData(0,0,w,h).data
 function diff(a:number,b:number){
  return Math.max(Math.abs(data[a]-data[b]),Math.abs(data[a+1]-data[b+1]),Math.abs(data[a+2]-data[b+2]))
 }
 function lines(vertical:boolean){
  const output:Line[]=[]
  const across=vertical?4:w*4,along=vertical?w*4:4
  const count=vertical?w:h,len=vertical?h:w,min=vertical?13:22
  for(let pos=1;pos<count;pos++){
   let start=0,last=-4,hits=0
   for(let j=0,i=pos*across;j<=len;j++,i+=along){
    // A flat colour on either side distinguishes a border from photo texture.
    if(j<len&&diff(i,i-across)>=5&&(j===0||diff(i,i-along)<=4||diff(i-across,i-across-along)<=4)){
     if(!hits)start=j
     hits++;last=j
    }else if(hits&&(j-last>2||j===len)){
     const span=last-start+1
     if(span>=min&&hits>=span*.78)output.push({pos,start,end:last+1})
     hits=0
    }
   }
  }
  if(output.length>12000)output.sort((a,b)=>(b.end-b.start)-(a.end-a.start)).length=12000
  return output
 }
 // Keep individual runs as well as paragraphs. Short labels can be the only
 // visible structure in an otherwise borderless table cell or toolbar.
 function textRegions(){
  const rows:(Box&{hits:number})[]=[]
  for(let y=0;y<h;y+=2){
   let start=-1,last=0,count=0
   for(let x=1;x<=w;x++){
    const i=(y*w+x)*4
    if(x<w&&diff(i,i-4)>32){
     if(start<0)start=x
     last=x;count++
    }else if(start>=0&&(x-last>14||x===w)){
     if(count>=4&&last-start>=6){
      let prev
      for(let j=rows.length-1;j>=Math.max(0,rows.length-64);j--){
       const b=rows[j]
       if(b.y+b.h>=y-2&&Math.min(last,b.x+b.w)-Math.max(start,b.x)>=3){
        prev=b;break
       }
      }
      if(prev){
       const right=Math.max(prev.x+prev.w,last)
       prev.x=Math.min(prev.x,start);prev.w=right-prev.x;prev.h=y+2-prev.y
       prev.hits+=count
      }else rows.push({x:start,y,w:last-start,h:2,hits:count})
     }
     start=-1;count=0
    }
   }
  }
  const runs:Box[]=[]
  const blocks:(Box&{lines:number;lineH:number})[]=[]
  for(const row of rows){
   if(row.h<6||row.h>48)continue
   if(row.h>=8&&row.w>=row.h*.55&&row.hits>=row.h*2.5&&runs.length<4096){
    // Check for whitespace above and below. Dense image texture should not
    // fragment a photo into a series of tiny selectable strips.
    let clean=0,total=0
    for(const yy of [row.y-2,row.y+row.h+1]){
     if(yy<0||yy>=h)continue
     for(let xx=row.x;xx<row.x+row.w;xx+=3){
      const i=(yy*w+xx)*4
      if(diff(i,i-4)<18)clean++
      total++
     }
    }
    if(total&&clean>=total*.88){
     const pad=Math.max(2,Math.round(row.h*.2))
     runs.push({x:row.x-2,y:row.y-pad,w:row.w+4,h:row.h+2*pad})
    }
   }
   if(row.w<34)continue
   const prev=blocks.slice(-12).reverse().find(b=>{
    const gap=row.y-b.y-b.h
    return gap>=0&&gap<=Math.max(18,b.lineH*1.3)&&Math.abs(row.x-b.x)<=Math.max(18,b.lineH*2)
   })
   if(prev){
    const right=Math.max(prev.x+prev.w,row.x+row.w)
    prev.lineH=Math.max(prev.lineH,row.h)
    prev.x=Math.min(prev.x,row.x);prev.w=right-prev.x;prev.h=row.y+row.h-prev.y;prev.lines++
   }else blocks.push({...row,lines:1,lineH:row.h})
  }
  const paragraphs=blocks.filter(b=>b.lines>=3&&b.w>=90).slice(0,512).map(b=>({x:b.x-5,y:b.y-4,w:b.w+10,h:b.h+8}))
  return {blocks:paragraphs,runs}
 }
 self.postMessage({vertical:lines(true),horizontal:lines(false),...textRegions()})
 self.close()
}
