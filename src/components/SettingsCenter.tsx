import {useEffect,useState,useRef} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {Code,Image,MessageSquareText,Pencil,Plus,Sparkles,Star,Trash2} from 'lucide-react'
import type {AppConfig,Center,Profile} from '../types'
import {choices,tasks,imageTask,resolveModel} from '../lib/models'
import {listConversations,starConversation,removeConversations,watchHistory,Summary} from '../lib/conversations'

type Props={cfg:AppConfig;save:(next:AppConfig)=>Promise<void>;page:string;go:(page:string)=>void}
export function SettingsCenter({cfg,save,page,go}:Props){
 const c=cfg.center,models=choices(cfg)
 const patch=(next:Partial<Center>)=>save({...cfg,center:{...c,...next}})
 const [editing,edit]=useState<Profile>()
 const dialog=useRef<HTMLDialogElement>(null)
 const [error,fail]=useState('')
 const [task,select]=useState('global')
 const [draft,setDraft]=useState(c.prompts)
 const [items,setItems]=useState<Summary[]>([])
 const [query,search]=useState('')
 const [filter,setFilter]=useState(false)
 const refresh=()=>listConversations(c.days).then(setItems).catch(()=>fail('无法读取本地对话记录'))
 useEffect(()=>{
  if(page!=='data')return
  void refresh()
  return watchHistory(refresh)
 },[page,c.days])
 useEffect(()=>{if(editing)dialog.current?.showModal()},[editing?.id])
 const visible=items.filter(i=>(!filter||i.star)&&i.search.includes(query.trim().toLowerCase()))
 const del=async(id?:string,all=false)=>{
  if(!confirm(id?'永久删除这条本地对话和其中的图片？':all?'删除全部本地对话，包括收藏和图片？':'删除全部未收藏的对话及图片？'))return
  await removeConversations(id,all);await refresh()
 }
 const defaultId=c.defaultModel||cfg.backend
 function remove(p:Profile){
  if(!confirm('删除「'+p.name+'」？关联任务将跟随默认模型。若为默认模型，将恢复为豆包。'))return
  const routes=Object.fromEntries(Object.entries(c.routes).filter(([,v])=>v!==p.id))
  void patch({profiles:c.profiles.filter(v=>v.id!==p.id),defaultModel:defaultId===p.id?'doubao':defaultId,routes})
 }
 function start(p?:Profile){
  fail('');edit(p||{id:crypto.randomUUID(),name:'',vision:false,api:{baseUrl:'',model:'',apiKey:''}})
 }
 const modelOptions=(image=false)=>models.map(m=><option key={m.id} disabled={image&&!m.vision} value={m.id}>{m.label}</option>)
 if(page==='models')return <>
  <div className="sc-row"><span className="sc-grow">管理对话、划词和截图使用的模型。</span><button className="btn sc-dark" onClick={()=>start()}><Plus size={16}/>添加模型</button></div>
  <section className="card sc-list">
   <div><MessageSquareText/><b>默认模型</b><select aria-label="默认模型" value={defaultId} onChange={e=>void patch({defaultModel:e.target.value})}>{modelOptions()}</select></div>
   <div><Image/><b>图片任务<small>{Object.keys(tasks).filter(imageTask).some(k=>!models.find(m=>m.id===resolveModel(cfg,k))?.vision)?'请为图片任务选择支持图片的模型':'已分配支持图片的模型'}</small></b><button className="btn" onClick={()=>go('routes')}>任务分配</button></div>
  </section>
  <h3>我的模型 · {models.length}</h3>
  <section className="card sc-list">{models.map((m,i)=>{
   const p=c.profiles.find(x=>x.id===m.id)
   return <div key={m.id}>{i?<Code/>:<Sparkles/>}<b>{m.label}<small>{p?p.api.model+' · '+(m.vision?'文字和图片':'仅文字'):i?'原有兼容 API · '+(m.vision?'文字和图片':'仅文字'):'内置服务 · 文字和图片'}</small></b>
    {m.id===defaultId&&<span className="pill-badge neutral">默认</span>}
    {p?<><button className="icon-btn" title="编辑模型" onClick={()=>start(p)}><Pencil size={16}/></button><button className="icon-btn" title="删除模型" onClick={()=>remove(p)}><Trash2 size={16}/></button></>:<button className="btn" onClick={()=>go(i?'api':'account')}>{i?'配置':'账号'}</button>}
   </div>
  })}</section>
  <div className="field-desc">密钥沿用原版配置文件，在本机以明文保存。请勿分享配置文件。兼容 API 请先在「账号与接口」中配置。</div>
  <dialog ref={dialog} onCancel={()=>edit(undefined)} className="sc-dialog">{editing&&<form onSubmit={async e=>{
   e.preventDefault()
   const data=new FormData(e.currentTarget)
   const val=(s:string)=>String(data.get(s)||'').trim()
   const name=val('name'),baseUrl=val('url'),model=val('model'),apiKey=val('key')
   if(!name||!model||models.some(m=>m.id!==editing.id&&m.label===name))return fail('请填写完整并使用不同的显示名称')
   const url=new URL(baseUrl)
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return fail('请填写有效的 HTTP 或 HTTPS 接口地址，不含凭据和查询参数')
   if(editing.api.apiKey&&editing.api.apiKey===apiKey&&new URL(editing.api.baseUrl).origin!==url.origin)return fail('服务地址已更换，请清空原有密钥或输入新密钥')
   const next={...editing,name,vision:data.has('vision'),api:{baseUrl,model,apiKey}}
   const profiles=c.profiles.some(p=>p.id===next.id)?c.profiles.map(p=>p.id===next.id?next:p):[...c.profiles,next]
   await patch({profiles});dialog.current?.close();edit(undefined)
  }}>
   <h3>{editing.name?'编辑':'添加'}模型</h3>
   <label>显示名称<input autoFocus required maxLength={30} name="name" defaultValue={editing.name}/></label>
   <label>接口地址<input type="url" required name="url" placeholder="https://example.com/v1" defaultValue={editing.api.baseUrl}/></label>
   <label>模型 ID<input required name="model" defaultValue={editing.api.model}/></label>
   <label>API Key<input type="password" name="key" autoComplete="off" defaultValue={editing.api.apiKey}/></label>
   <label><input type="checkbox" name="vision" defaultChecked={editing.vision}/> 支持图片输入</label>
   {error&&<span role="alert">{error}</span>}
   <div className="sc-row"><button className="btn" type="button" onClick={()=>{dialog.current?.close();edit(undefined)}}>取消</button><button className="btn sc-dark">保存</button></div>
  </form>}</dialog>
 </>
 if(page==='routes')return <>
  <p>快捷操作使用以下模型。对话框中手动选择的模型优先，仅在当前对话生效。</p>
  {[false,true].map(image=><div key={String(image)}><h3>{image?'图片':'文字'}</h3><section className="card sc-list">
   {Object.entries(tasks).filter(([id])=>imageTask(id)===image).map(([id,label])=>{
    const m=models.find(x=>x.id===resolveModel(cfg,id))
    return <div key={id}><b>{label}<small>{!m||image&&!m.vision?'需要选择可用模型，当前任务无法发送':'当前使用 '+m.label}</small></b>
     <select aria-label={label} value={c.routes[id]||''} onChange={e=>void patch({routes:{...c.routes,[id]:e.target.value}})}>
      <option value="">跟随默认</option>{modelOptions(image)}
     </select></div>
   })}
  </section></div>)}
 </>
 if(page==='prompts')return <>
  <p>全局和任务要求会与内置指令一起发送。留空使用内置指令。</p>
  <div className="action-chips">{Object.entries({global:'全局',...tasks}).map(([id,name])=><button key={id} className={'chip '+(task===id?'active':'')} onClick={()=>select(id)}>{name}</button>)}</div>
  <textarea aria-label="提示词" rows={7} value={draft[task]||''} placeholder="输入希望模型遵循的要求…" onChange={e=>setDraft({...draft,[task]:e.target.value})}/>
  <div className="sc-row"><button className="btn" onClick={()=>setDraft({...draft,[task]:''})}>恢复默认</button><button className="btn sc-dark" onClick={()=>void patch({prompts:draft})}>保存全部提示词</button></div>
  <h3>附加要求预览</h3><section className="card sc-preview">{[draft.global,task!=='global'&&draft[task]].filter(Boolean).join('\n\n')||'仅使用内置指令'}</section>
 </>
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
