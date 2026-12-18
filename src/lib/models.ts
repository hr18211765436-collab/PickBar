import type {AppConfig,Center} from '../types'
export const initialCenter:Center={unified:false,order:[],disabled:[],accounts:[],probes:{},profiles:[],routes:{},prompts:{},defaultModel:'',legacyVision:true,record:true,days:30}
export const tasks:Record<string,string>={ask:'对话',translate:'翻译',explain:'解释',summarize:'总结',search:'搜索',polish:'润色',ocr_translate:'截图翻译',ocr_explain:'截图解释',ocr_extract:'OCR',image_ask:'图片对话'}
export const imageTask=(id:string)=>id.startsWith('ocr_')||id==='image_ask'
export function choices(cfg?:AppConfig,all=false){
 const c=cfg?.center
 const rows=[{id:'doubao',label:'豆包',vision:true},
 ...(!c?.unified?[{id:'open_ai_compatible',label:cfg?.openai.model||'自定义 API',vision:c?.legacyVision!==false}]:[]),
 ...(c?.profiles||[]).map(p=>({id:p.id,label:p.name||p.api.model,vision:p.vision}))]
 const order=c?.order||[]
 const rank=(id:string)=>order.includes(id)?order.indexOf(id):order.length
 return rows.map(m=>{
  const same=rows.filter(v=>v.label===m.label)
  if(same.length===1||m.id==='doubao')return m
  const p=c?.profiles.find(v=>v.id===m.id)
  const a=c?.accounts?.find(v=>v.id===p?.account)
  return {...m,label:m.label+' · '+(a?.provider||'API')+' '+(same.indexOf(m)+1)}
 }).filter(m=>all||!c?.disabled?.includes(m.id)).sort((a,b)=>rank(a.id)-rank(b.id))
}
export function resolveModel(cfg:AppConfig|undefined,task:string){
 return cfg?.center?.routes[task]||cfg?.center?.defaultModel||cfg?.backend||'doubao'
}
