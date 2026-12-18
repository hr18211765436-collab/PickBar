import type {AppConfig,Center} from '../types'
export const initialCenter:Center={profiles:[],routes:{},prompts:{},defaultModel:'',legacyVision:true,record:true,days:30}
export const tasks:Record<string,string>={ask:'对话',translate:'翻译',explain:'解释',summarize:'总结',search:'搜索',polish:'润色',ocr_translate:'截图翻译',ocr_explain:'截图解释',ocr_extract:'OCR',image_ask:'图片对话'}
export const imageTask=(id:string)=>id.startsWith('ocr_')||id==='image_ask'
export function choices(cfg?:AppConfig){
 return [{id:'doubao',label:'豆包',vision:true},{id:'open_ai_compatible',label:cfg?.openai.model||'自定义 API',vision:cfg?.center?.legacyVision!==false},
 ...(cfg?.center?.profiles||[]).map(p=>({id:p.id,label:p.name,vision:p.vision}))]
}
export function resolveModel(cfg:AppConfig|undefined,task:string){
 return cfg?.center?.routes[task]||cfg?.center?.defaultModel||cfg?.backend||'doubao'
}
