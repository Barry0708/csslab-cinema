import {useEffect,useRef,useState} from 'react'
import {MessageCircle,SmilePlus} from 'lucide-react'
import {Avatar} from './page'
import {hop} from './motion'
import {apiFetch} from './transport'
export type Reaction={emoji:string,names:string[],mine:boolean}
export type Reply={id:number,member:number|null,name:string,avatar?:string|null,body:string,created:string,author:boolean,mine:boolean}
type Target={id?:number,film:number,anonymous?:number,reactions?:Reaction[],replies?:Reply[]}
const labels:Record<string,string>={'👍':'推','❤️':'喜歡','😂':'好笑','😮':'驚訝','😢':'感動'}
const stamp=new Intl.DateTimeFormat('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Taipei'})
const folded=3
export function Feedback({review,own,admin,onMember,onChange}:{review:Target,own:boolean,admin:boolean,onMember:(id:number)=>void,onChange:()=>void}){
 const {id,reactions=[],replies=[]}=review
 // A tap shows at once; the next load from the server replaces it.
 const [tapped,Tap]=useState<Record<string,boolean>>({}),[picking,Pick]=useState(false),[writing,Write]=useState(false),[all,All]=useState(false),[busy,B]=useState(false),[error,E]=useState('')
 const sending=useRef(new Set<string>())
 useEffect(()=>{Tap(old=>Object.fromEntries(Object.entries(old).filter(([emoji])=>sending.current.has(emoji))))},[review.reactions])
 // An older backend sends no id: leave the review as it was.
 if(id===undefined)return null
 async function send(action:string,extra:object){
  E('')
  try{
   const res=await apiFetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:review.film,review:id,...extra})})
   if(res.ok)return true
   E((await res.json() as {error?:string}).error||'處理失敗，請稍後再試')
  }catch{E('連線失敗，請再試一次')}
  return false
 }
 async function react(emoji:string,on:boolean){
  if(sending.current.has(emoji))return
  sending.current.add(emoji);Tap(old=>({...old,[emoji]:on}));Pick(false)
  const ok=await send('react',{emoji,on:Number(on)})
  sending.current.delete(emoji)
  if(!ok)Tap(({[emoji]:_,...rest})=>rest)
  onChange()
 }
 const chips=reactions.map(r=>{const on=tapped[r.emoji]??r.mine;return {...r,on,count:r.names.length+Number(on)-Number(r.mine)}})
 const chip=(r:typeof chips[number],full=false)=><button type="button" key={r.emoji} className="chip" aria-pressed={r.on} aria-label={labels[r.emoji]+(r.count?'，'+r.count+' 人':'')} title={r.names.join('、')||labels[r.emoji]} onClick={e=>{hop(e.currentTarget,!r.on);react(r.emoji,!r.on)}}><i aria-hidden="true">{r.emoji}</i>{(full||r.emoji==='👍')&&labels[r.emoji]}{!full&&r.count>0&&<b>{r.count}</b>}</button>
 const visible=all?replies:replies.slice(-folded)
 return <div className="feedback">
 <div className="chips">{chips.filter(r=>r.emoji==='👍'||r.count>0).map(r=>chip(r))}
 {chips.some(r=>r.emoji!=='👍'&&!r.count)&&<button type="button" className="chip" aria-label="加上表情" aria-expanded={picking} onClick={()=>Pick(!picking)}><SmilePlus/></button>}
 <button type="button" className="chip" aria-expanded={writing} onClick={()=>{Write(!writing);E('')}}><MessageCircle/>回覆</button></div>
 {picking&&<div className="chips picker">{chips.filter(r=>r.emoji!=='👍'&&!r.count).map(r=>chip(r,true))}</div>}
 {replies.length>0&&<div className="replies">
 {replies.length>folded&&<button type="button" className="fold" aria-expanded={all} onClick={()=>All(!all)}>{all?'收合回覆':'查看全部 '+replies.length+' 則回覆'}</button>}
 {visible.map(r=><div className="reply" key={r.id}>
 <Avatar hash={r.avatar} name={r.name} size={22}/>
 <div><div className="line">{r.member?<button type="button" className="name-link" onClick={()=>onMember(r.member!)}>{r.name}</button>:<b>{r.name}</b>}{r.author&&r.member&&<em>作者</em>}{!r.member&&r.mine&&<small>（你）</small>}<time>{stamp.format(new Date(r.created))}</time>
 {(r.mine||admin)&&<button type="button" className="fold" disabled={busy} onClick={async()=>{if(!confirm('刪除這則回覆？'))return;B(true);await send('unreply',{id:r.id});B(false);onChange()}}>刪除</button>}</div>
 <p>{r.body}</p></div></div>)}</div>}
 {writing&&<form className="row" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;B(true);const ok=await send('reply',Object.fromEntries(new FormData(form)));B(false);if(ok){Write(false);onChange()}}}>
 <textarea autoFocus required name="body" rows={2} maxLength={500} aria-label="回覆內容" placeholder={own&&review.anonymous?'會以「匿名作者」顯示':'寫下你的回覆'}/><button className="gold" disabled={busy}>{busy?'送出中…':'送出'}</button></form>}
 {error&&<p role="alert">{error}</p>}
 </div>
}
