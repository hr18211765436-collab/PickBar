import type {AskRef} from '../components/Composer'
export type Turn={refs:AskRef[];id:string;question:string;answer:string;action:string;lang:string;channel:string;modelId?:string;recordable?:boolean}
export type Summary={id:string;title:string;updated:number;star:boolean;count:number;search:string}
const channel=new BroadcastChannel('asknow-conversations')
let db:Promise<IDBDatabase>|undefined
function database(){
 return db??=new Promise<IDBDatabase>((resolve,reject)=>{
  const open=indexedDB.open('asknow-conversations',1)
  open.onupgradeneeded=()=>{open.result.createObjectStore('meta');open.result.createObjectStore('turns')}
  open.onsuccess=()=>resolve(open.result)
  open.onerror=()=>reject(open.error)
 })
}
export function watchHistory(refresh:()=>void){
 channel.addEventListener('message',refresh)
 return ()=>channel.removeEventListener('message',refresh)
}
async function change(work:(meta:IDBObjectStore,turns:IDBObjectStore)=>void,notify=true){
 const data=await database()
 await new Promise<void>((resolve,reject)=>{
  const tx=data.transaction(['meta','turns'],'readwrite')
  tx.oncomplete=()=>resolve()
  tx.onabort=()=>reject(tx.error)
  work(tx.objectStore('meta'),tx.objectStore('turns'))
 })
 if(notify)channel.postMessage('changed')
}
export async function listConversations(days:number){
 const items:Summary[]=[]
 await change((meta,turns)=>{
  const all=meta.getAll()
  all.onsuccess=()=>all.result.forEach((row:Summary)=>{
   if(days&&!row.star&&row.updated<Date.now()-days*86400000){meta.delete(row.id);turns.delete(row.id)}
   else items.push(row)
  })
 },false)
 return items.sort((a,b)=>Number(b.star)-Number(a.star)||b.updated-a.updated)
}
export async function loadConversation(id:string){
 const data=await database()
 return new Promise<Turn[]|undefined>((resolve,reject)=>{
  const req=data.transaction('turns').objectStore('turns').get(id)
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
 })
}
export function saveConversation(id:string,rows:Turn[],create:boolean){
 return change((meta,turns)=>{
  const req=meta.get(id)
  req.onsuccess=()=>{
   if(!req.result&&!create)return
   if(!rows.length){meta.delete(id);turns.delete(id);return}
   const text=rows.flatMap(t=>[t.question,...t.refs.filter(r=>r.kind==='text').map(r=>r.value),t.answer]).filter(Boolean)
   const title=(rows.find(t=>t.question)?.question||text[0]||'图片对话').slice(0,70)
   meta.put({id,title,updated:Date.now(),count:rows.length,star:!!req.result?.star,search:text.join('\n').toLowerCase()},id)
   turns.put(rows,id)
  }
 })
}
export function starConversation(id:string){
 return change(meta=>{
  const req=meta.get(id)
  req.onsuccess=()=>{if(req.result)meta.put({...req.result,star:!req.result.star},id)}
 })
}
export function removeConversations(id?:string,all=false){
 return change((meta,turns)=>{
  const req=meta.openCursor()
  req.onsuccess=()=>{
   const c=req.result
   if(!c)return
   if(id?c.key===id:all||!c.value.star){turns.delete(c.key);c.delete()}
   c.continue()
  }
 })
}
