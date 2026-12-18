import {useEffect,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {Star,Trash2} from 'lucide-react'
import type {AppConfig,Center} from '../types'
import {listConversations,starConversation,removeConversations,watchHistory,Summary} from '../lib/conversations'

type Props={cfg:AppConfig;save:(next:AppConfig)=>Promise<void>;page:string}
export function SettingsCenter({cfg,save,page}:Props){
 const c=cfg.center
 const patch=(next:Partial<Center>)=>save({...cfg,center:{...c,...next}})
 const [error,fail]=useState('')
 const [items,setItems]=useState<Summary[]>([])
 const [query,search]=useState('')
 const [filter,setFilter]=useState(false)
 const refresh=()=>listConversations(c.days).then(setItems).catch(()=>fail('无法读取本地对话记录'))
 useEffect(()=>{
  if(page!=='data')return
  void refresh()
  return watchHistory(refresh)
 },[page,c.days])
 const visible=items.filter(i=>(!filter||i.star)&&i.search.includes(query.trim().toLowerCase()))
 const del=async(id?:string,all=false)=>{
  if(!confirm(id?'永久删除这条本地对话和其中的图片？':all?'删除全部本地对话，包括收藏和图片？':'删除全部未收藏的对话及图片？'))return
  await removeConversations(id,all);await refresh()
 }
 if(page!=='data')return null
 return <>
  <section className="card sc-list">
   <div><b>在本机保存对话<small>保存主动对话和追问，包含标注后的合成图片。关闭后保留已有记录。查词历史和生词本独立管理。</small></b><button role="switch" aria-checked={c.record} aria-label="记录对话" className={'switch '+(c.record?'on':'')} onClick={()=>void patch({record:!c.record})}/></div>
   <div><b>保留期限<small>仅清理未收藏的对话</small></b><select aria-label="保留期限" value={c.days} onChange={e=>{
    const days=Number(e.target.value)
    if(!days||(c.days&&days>=c.days)||confirm('缩短期限将立即清理超期的未收藏对话，继续吗？'))void patch({days})
   }}>{[7,30,90,0].map(d=><option key={d} value={d}>{d?d+' 天':'永久'}</option>)}</select></div>
  </section>
  <div className="sc-row"><input className="text-input sc-grow" placeholder="搜索对话内容" value={query} onChange={e=>search(e.target.value)}/><button className={'chip '+(filter?'active':'')} onClick={()=>setFilter(!filter)}>仅看收藏</button></div>
  {error&&<p>{error}</p>}
  <section className="card sc-list">{!visible.length&&<div>暂无匹配的对话</div>}{visible.map(i=><div key={i.id}>
   <button className="sc-link" title="恢复对话" onClick={()=>void invoke('restore_conversation',{id:i.id})}>{i.title}<small>{new Date(i.updated).toLocaleString()} · {i.count} 轮</small></button>
   <button className="icon-btn" title={i.star?'取消收藏':'收藏'} onClick={()=>void starConversation(i.id).then(refresh)}><Star size={16} fill={i.star?'currentColor':'none'}/></button>
   <button className="icon-btn" title="删除对话" onClick={()=>void del(i.id)}><Trash2 size={16}/></button>
  </div>)}</section>
  <div className="sc-row"><button className="btn" onClick={()=>void del()}>清除未收藏对话</button><button className="btn btn-danger" onClick={()=>void del(undefined,true)}>清空全部对话</button></div>
 </>
}
