export function createEditor(canvas: HTMLCanvasElement, base: HTMLCanvasElement, doubleClick:()=>void): {
 select(tool:number,color:string,width:number):void
 step(redo:boolean):void
 del():void
 exportPNG():string
 dispose():void
}
