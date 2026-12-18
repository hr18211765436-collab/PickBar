import {useEffect,useRef,useState} from 'react'
import {Activity,Code,Eye,EyeOff,GripVertical,Pencil,Plus,Star,Trash2,X} from 'lucide-react'
import {invoke} from '@tauri-apps/api/core'
import type {Account,AppConfig,Center,Profile,Probe} from '../types'
import {choices,tasks} from '../lib/models'
import '../styles/models.css'

const providers:Record<string,[string,string]>={
 custom:['自定义',''],openai:['OpenAI','https://api.openai.com/v1'],
 deepseek:['DeepSeek','https://api.deepseek.com/v1'],volcengine:['火山方舟','https://ark.cn-beijing.volces.com/api/v3'],
 qwen:['通义千问','https://dashscope.aliyuncs.com/compatible-mode/v1'],
 gemini:['Gemini','https://generativelanguage.googleapis.com/v1beta/openai'],
 zhipu:['智谱','https://open.bigmodel.cn/api/paas/v4'],siliconcloud:['硅基流动','https://api.siliconflow.cn/v1'],
 openrouter:['OpenRouter','https://openrouter.ai/api/v1'],ollama:['Ollama','http://localhost:11434/v1'],
 lmstudio:['LM Studio','http://localhost:1234/v1']
}
function providerOf(a:Account){
 return a.provider||Object.keys(providers).find(k=>providers[k][1]===a.baseUrl.replace(/\/$/,''))||'custom'
}
async function measure(run:()=>Promise<unknown>):Promise<Probe>{
 const start=Date.now()
 let msg='连接成功',ok=true
 try{await run()}catch(e){msg=String(e);ok=false}
 return {msg,ok,ms:Date.now()-start,at:Date.now()}
}
function request(a:Account,model:string|null){
 return invoke<Metadata[]>('model_request',{baseUrl:a.baseUrl.trim(),key:a.key??null,account:a.id,model})
}
type Props={cfg:AppConfig;save:(cfg:AppConfig)=>Promise<void>;loggedIn:boolean;openAccount:()=>void;probe:()=>Promise<void>}
type Commit=(patch:Partial<Center>)=>Promise<void>
export function ModelManager({cfg,save,loggedIn,openAccount,probe}:Props){
 const c=cfg.center,rows=choices(cfg,true),ids=rows.map(m=>m.id)
 const [editing,edit]=useState<Profile|null>()
 const [busy,setBusy]=useState('')
 const [error,fail]=useState('')
 const [over,hover]=useState('')
 const latest=useRef(cfg)
 latest.current=cfg
 const commit:Commit=async patch=>{
  const current=latest.current
  await save({...current,center:{...current.center,...patch}})
 }
 function update(patch:Partial<Center>){
  fail('')
  void commit(patch).catch(e=>fail(String(e)))
 }
 async function test(id:string,p?:Profile,a?:Account){
  setBusy(id)
  if(!p||!a){
   await probe().catch(e=>fail(String(e)))
   setBusy('')
   return
  }
  const result=await measure(()=>request(a,p.api.model))
  if(latest.current.center===c)update({probes:{...c.probes,[id]:result}})
  setBusy('')
 }
 function move(id:string,target:string){
  const order=ids.filter(k=>k!==id)
  if(id===target||!ids.includes(target))return
  order.splice(ids.indexOf(target),0,id)
  update({order})
 }
 const at=(x:number,y:number)=>document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-model]')?.dataset.model||''
 return <>
  <div className="sc-row model-heading"><h2>模型管理</h2><button className="btn sc-dark" onClick={()=>edit(null)}><Plus size={15}/>添加模型</button></div>
  {error&&<p role="alert">{error}</p>}
  <section className="card sc-list model-list">{rows.map(({id,label},i)=>{
   const p=c.profiles.find(v=>v.id===id),a=c.accounts.find(v=>v.id===p?.account)
   const provider=a?providerOf(a):'doubao'
   const on=!c.disabled.includes(id),star=c.defaultModel===id,r=c.probes[id]
   const info=p?[providers[provider]?.[0],p.vision?'文字和图片':'文字',p.thinking&&'思考',!p.nonstream&&'流式'].filter(Boolean).join(' · '):
    (loggedIn?'已登录':'未登录')+' · 文字和图片'
   return <div key={id} data-model={id} className={over===id?'drop':''}>
    <button className="icon-btn model-handle" title={'拖动'+label} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
     onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))hover(at(e.clientX,e.clientY))}}
     onPointerUp={e=>{hover('');move(id,at(e.clientX,e.clientY))}} onPointerCancel={()=>hover('')}
     onKeyDown={e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();move(id,ids[i+(e.key==='ArrowUp'?-1:1)])}}}><GripVertical size={16}/></button>
    <span className="model-logo">{provider==='custom'?<Code size={20}/>:<img alt="" src={new URL(`../assets/providers/${provider}.svg`,import.meta.url).href}/>}</span>
    <b>{label}{star&&'（默认）'}<small>{info}</small></b>
    <span className={'model-dot '+(r?r.ok?'ok':'bad':'')} title={r?new Date(r.at).toLocaleString()+' · '+r.ms+' ms · '+r.msg:'尚未测试'}/>
    <button className="icon-btn" title={star?'默认模型':'设为默认'} disabled={star||!on} onClick={()=>update({defaultModel:id})}><Star size={16} fill={star?'currentColor':'none'}/></button>
    <button className={'icon-btn '+(busy===id?'testing':'')} disabled={!!busy} title="测试连接" onClick={()=>void test(id,p,a)}><Activity size={16}/></button>
    <button className="icon-btn" title="编辑模型" onClick={()=>p?edit(p):openAccount()}><Pencil size={16}/></button>
    <button role="switch" aria-label={'启用'+label} aria-checked={on} className={'switch'+(on?' on':'')} disabled={star} title={star?'请先更换默认模型':on?'停用':'启用'}
     onClick={()=>update({disabled:on?[...c.disabled,id]:c.disabled.filter(k=>k!==id)})}/>
   </div>
  })}</section>
  {editing!==undefined&&<Editor c={c} p={editing} commit={commit} close={()=>edit(undefined)}/>}
 </>
}

type Metadata={id:string;vision?:boolean|null;thinking?:boolean|null;stream?:boolean|null}
function capabilities(m:Metadata){
 return {vision:m.vision??/vision|gpt-4o|gpt-4\.1|gpt-5|gemini|[-_]vl|llava|pixtral/i.test(m.id),
 thinking:m.thinking??/reason|think|deepseek-r1|^o[134]|gpt-5/i.test(m.id),nonstream:m.stream===false}
}
const empty=():Account=>({id:crypto.randomUUID(),provider:'custom',baseUrl:'',hasKey:false})
function Editor({c,p,commit,close}:{c:Center;p:Profile|null;commit:Commit;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{dialog.current?.showModal()},[])
 const [a,set]=useState(()=>c.accounts.find(v=>v.id===p?.account)||empty())
 const original=c.accounts.find(v=>v.id===a.id)
 const shared=c.profiles.filter(v=>v.account===a.id&&v.id!==p?.id)
 const [name,rename]=useState(p?.name||'')
 const [model,identify]=useState(p?.api.model||'')
 const [caps,setCaps]=useState(p?{vision:p.vision,thinking:p.thinking,nonstream:p.nonstream}:capabilities({id:''}))
 const [visible,show]=useState(false),[secret,reveal]=useState('')
 const [list,load]=useState<Metadata[]>(),[query,search]=useState(''),[batch,select]=useState<string[]>([])
 const [error,fail]=useState(''),[busy,wait]=useState(false),[result,report]=useState<Probe>()
 function change(next:Account){
  set(next);show(false);reveal('');report(undefined);load(undefined);select([]);fail('');search('')
 }
 // Reuse a saved credential by reference. A new key never overwrites the source model.
 function reusable(provider:string,url?:string){
  if(p)return
  for(const id of c.order){
   const profile=c.profiles.find(m=>m.id===id)
   const saved=c.accounts.find(v=>v.id===profile?.account)
   if(saved?.hasKey&&providerOf(saved)===provider&&(url===undefined||saved.baseUrl===url))return saved
  }
 }
 function selectProvider(provider:string){
  const saved=provider==='custom'?undefined:reusable(provider)
  change(saved||{...empty(),provider,baseUrl:providers[provider][1]})
 }
 function updateUrl(baseUrl:string){
  const provider=providerOf(a)
  change(reusable(provider,baseUrl)||{...(p?a:empty()),provider,baseUrl,key:''})
 }
 function updateKey(key:string){
  const next=!p&&original?{...empty(),provider:providerOf(a),baseUrl:a.baseUrl}:a
  set({...next,key});report(undefined);load(undefined);select([]);reveal('')
 }
 function choose(m:Metadata){
  identify(m.id);setCaps(capabilities(m));report(undefined)
 }
 async function run(fn:()=>Promise<void>){
  wait(true);fail('')
  try{await fn()}catch(e){fail(String(e))}finally{wait(false)}
 }
 const changed=a.key!==undefined||a.baseUrl!==original?.baseUrl
 const selected=batch.length>1?batch:[model.trim()]
 async function submit(){
  if(p&&!c.profiles.some(v=>v.id===p.id))throw '模型已移除'
  if(!a.baseUrl.trim()||selected.some(id=>!id))throw '请填写接口地址和模型 ID'
  if(original?.hasKey&&a.key===''&&!confirm('保存后将清除这个账号的密钥，继续吗？'))return
  if(changed&&shared.length&&!confirm('本次修改将影响另外 '+shared.length+' 个共享模型，继续保存？'))return
  const profiles=[...c.profiles],order=[...c.order],probes={...c.probes}
  if(changed)for(const other of shared)delete probes[other.id]
  for(const key of selected){
   const id=p?.id||crypto.randomUUID()
   const flags=selected.length===1?caps:capabilities(list?.find(m=>m.id===key)||{id:key})
   const item={...flags,id,account:a.id,name:selected.length===1&&name.trim()||key,api:{model:key,baseUrl:'',apiKey:''}}
   if(p)profiles[profiles.findIndex(v=>v.id===p.id)]=item
   else {profiles.push(item);order.push(id)}
   if(changed||key!==p?.api.model||a.id!==p?.account)delete probes[id]
   if(result&&selected.length===1)probes[id]=result
  }
  const accounts=[...c.accounts.filter(v=>v.id!==a.id),{...a,provider:providerOf(a),baseUrl:a.baseUrl.trim()}].filter(v=>profiles.some(m=>m.account===v.id))
  await commit({profiles,accounts,order,probes});close()
 }
 async function remove(item:Profile){
  const bound=Object.keys(c.routes).filter(k=>c.routes[k]===item.id).map(k=>tasks[k]||k)
  const profiles=c.profiles.filter(v=>v.id!==item.id)
  const accounts=c.accounts.filter(v=>profiles.some(m=>m.account===v.id))
  if(!confirm('删除「'+item.name+'」？'+(accounts.length<c.accounts.length?'同时删除专属账号和密钥。':'')+(bound.length?'需重新分配的工具为 '+bound.join('、'):'')))return
  const probes={...c.probes};delete probes[item.id]
  await commit({profiles,accounts,order:c.order.filter(k=>k!==item.id),disabled:c.disabled.filter(k=>k!==item.id),probes});close()
 }
 return <dialog className="sc-dialog model-editor" ref={dialog} onCancel={e=>busy?e.preventDefault():close()}>
  <form onSubmit={e=>{e.preventDefault();void run(submit)}}><fieldset disabled={busy}>
   <div className="sc-row"><h3>{p?'编辑模型':'添加模型'}</h3><button className="icon-btn" type="button" title="关闭" onClick={close}><X size={17}/></button></div>
   <div className="model-fields">
    <label>服务商<select value={providerOf(a)} onChange={e=>selectProvider(e.target.value)}>
     {Object.entries(providers).map(([id,[title]])=><option key={id} value={id}>{title}</option>)}</select></label>
   </div>
   {p&&shared.length>0&&<small>另有 {shared.length} 个模型共享此地址和密钥</small>}
   <label>接口地址<input name="url" type="url" required placeholder="https://example.com/v1" value={a.baseUrl} onChange={e=>updateUrl(e.target.value)}/></label>
   <div>API Key<div className="sc-row">
    <input aria-label="API Key" autoComplete="off" type={visible?'text':'password'} placeholder={a.hasKey&&a.key===undefined?'••••••••••••':'未设置'} value={a.key??secret}
     onChange={e=>updateKey(e.target.value)}/>
    <button type="button" className="icon-btn" title={visible?'隐藏':'显示'} onClick={()=>void run(async()=>{
     if(!visible&&a.hasKey&&a.key===undefined)reveal(await invoke<string>('reveal_model_key',{id:a.id}))
     else reveal('')
     show(!visible)
    })}>{visible?<EyeOff size={16}/>:<Eye size={16}/>}</button>
    <button type="button" className="icon-btn" title="清空" onClick={()=>{updateKey('');show(false)}}><X size={16}/></button>
   </div></div>
   {original?.hasKey&&a.baseUrl!==original.baseUrl&&!a.key&&<small>地址已变更，保存将清除原密钥。</small>}
   <label htmlFor="model-id">模型 ID</label><div className="sc-row"><input id="model-id" name="model" aria-label="模型 ID" value={batch.length>1?'已选择 '+batch.length+' 个模型':model} readOnly={batch.length>1} placeholder="手动输入或获取模型" onChange={e=>{select([]);choose({id:e.target.value})}}/>
    <button className="btn" type="button" disabled={!a.baseUrl} onClick={()=>void run(async()=>{
     const items=await request(a,null)
     if(!items.length)throw '没有可用的模型，请手动填写'
     load(items);select([]);search('')
    })}>获取模型</button></div>
   {list&&<div className="model-options"><input placeholder="搜索模型" value={query} onChange={e=>search(e.target.value)}/>
    {list.filter(m=>m.id.toLowerCase().includes(query.toLowerCase())).map(m=><label key={m.id}>
     <input type={p?'radio':'checkbox'} checked={batch.includes(m.id)} onChange={e=>{
      const ids=p?[m.id]:e.target.checked?[...batch,m.id]:batch.filter(k=>k!==m.id)
      select(ids);choose(list.find(v=>v.id===ids[0])||{id:''})
     }}/>{m.id}</label>)}</div>}
   {batch.length<=1&&<><label>显示名称<input name="name" value={name} placeholder="默认使用模型 ID" onChange={e=>rename(e.target.value)}/></label>
   <div className="model-flags">{(['vision','thinking','nonstream'] as const).map(k=>{
    const enabled=k==='nonstream'?!caps[k]:caps[k]
    const label={vision:'图片输入',thinking:'思考',nonstream:'流式输出'}[k]
    return <label key={k}>{label}<button type="button" role="switch" aria-label={label} aria-checked={enabled}
     className={'switch'+(enabled?' on':'')} onClick={()=>setCaps({...caps,[k]:!caps[k]})}/></label>
   })}</div></>}
   {result&&<p role={result.ok?'status':'alert'}>{result.msg} · {result.ms} ms</p>}
   {error&&<p role="alert">{error}</p>}
   <div className="sc-row model-actions">
    {p&&<button type="button" title="删除模型" className="icon-btn model-delete" disabled={c.defaultModel===p.id} onClick={()=>void run(()=>remove(p))}><Trash2 size={16}/></button>}
    <button type="button" className="btn" disabled={!model||!a.baseUrl||batch.length>1} onClick={()=>void run(async()=>report(await measure(()=>request(a,model.trim()))))}>测试连接</button>
    <span className="sc-grow"/><button type="button" className="btn" onClick={close}>取消</button>
    <button className="btn sc-dark">{busy?'处理中…':batch.length>1?'添加 '+batch.length+' 个模型':'保存'}</button>
   </div>
  </fieldset></form>
 </dialog>
}
