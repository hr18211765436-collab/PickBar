import type {Box} from './capture'
export function createEditor(canvas: HTMLCanvasElement, base: HTMLCanvasElement, doubleClick:()=>void,source?:HTMLImageElement,initial?:Box,onCrop?:(r:Box)=>void): {
 select(tool:number,color:string,width:number):void
 resize(r:Box):void
 hasMarks():boolean
 drawing():boolean
 dismiss():boolean
 step(redo:boolean):void
 del():void
 exportPNG():string
 dispose():void
}
