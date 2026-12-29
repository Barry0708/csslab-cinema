import {env} from 'cloudflare:workers'
import {searchMovies,lookup} from '../movies'
import {verifyGoogle} from '../google'
import {hash,random,cookie} from '../session'
import {derive} from './route'
import {load,transaction,rows,find,upsert,remove,apply,nextId,type State,type Row,type Change} from '../sheets-store'

const reply=(data:unknown,status=200,raw?:string)=>Response.json(data,{status,headers:{'Cache-Control':'private,no-store',...(raw===undefined?{}:{'X-Club-Session':raw})}})
const fail=(message:string)=>reply({error:message},400)
const now=()=>new Date().toISOString()
const vars=env as unknown as {GOOGLE_CLIENT_ID?:string,GOOGLE_ADMIN_EMAIL?:string,NOTIFICATION_KEY?:string,DISCORD_WEBHOOK_URL?:string,FRONTEND_URL:string,FRONTEND_ORIGIN:string}
const googleEnabled=()=>!!vars.GOOGLE_CLIENT_ID&&/^[^@]+@gs\.ncku\.edu\.tw$/.test(vars.GOOGLE_ADMIN_EMAIL||'')
const nameOf=(s:State,m:Row)=>{const g=rows(s,'google_accounts').find(g=>g.member===m.id);return g&&String(m.name).startsWith('google:')?String(g.email).split('@')[0]:m.name}
const emailOf=(s:State,id:number)=>rows(s,'google_accounts').find(g=>g.member===id)?.email||null
async function avatarHash(email?:string|null){
 if(!email)return null
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email.trim().toLowerCase()))
 return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
async function avatar(s:State,id:number){return find(s,'member_avatars',id)?.hash||await avatarHash(emailOf(s,id))}
async function member(req:Request,s:State){
 const raw=cookie(req,'club')
 if(!raw)return null
 const session=find(s,'sessions',await hash(raw))
 if(!session||session.expires<=now())return null
 const m=find(s,'members',session.uid)
 if(!m||!m.active)return null
 const account=emailOf(s,m.id)
 if(googleEnabled()&&(!account||session.name!=='google'))return null
 const custom=find(s,'member_avatars',m.id)?.hash||null
 return {id:m.id,name:nameOf(s,m),account,avatar:custom||await avatarHash(account),hasCustomAvatar:!!custom}
}
const latest=(s:State,extra:boolean)=>rows(s,'rounds').filter(r=>(r.subset!=null)===extra).sort((a,b)=>b.id-a.id)[0]
const activePool=(s:State)=>rows(s,'pool').filter(p=>!p.removed&&!p.watched)
function leaders(s:State,rid:number){
 const valid=new Set(activePool(s).map(p=>p.id))
 const counts=new Map<number,number>()
 for(const c of rows(s,'choices'))if(c.round===rid&&valid.has(c.film))counts.set(c.film,(counts.get(c.film)||0)+1)
 const highest=Math.max(0,...counts.values())
 return [...counts].filter(([,n])=>n===highest).map(([id])=>id)
}
function eligible(s:State,p:Row,r?:Row){
 if(!r)return true
 if(r.subset){let ids:number[];try{ids=JSON.parse(r.subset)}catch{return false}if(!ids.includes(p.id))return false}
 return !r.parent||leaders(s,r.parent).includes(p.id)
}
function channel(s:State,extra:boolean){return rows(s,'rounds').filter(r=>(r.subset!=null)===extra)}
function displayVotes(s:State,extra:boolean){
 const rounds=new Map(channel(s,extra).map(r=>[r.id,r]))
 const all=new Map(rows(s,'rounds').map(r=>[r.id,r]))
 return rows(s,'choices').filter(c=>{
  const r=all.get(c.round)
  return r&&((rounds.has(c.round)&&['open','tie','closed'].includes(r.status))||(r.status==='done'&&r.winner===c.film))
 })
}
function validDay(day:string){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day}
const validTime=(at:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(at)
async function verifyPassword(password:string,stored:string){
 const [,n,salt]=String(stored||'').split(':')
 if(!salt||!password)return false
 const calculated=await derive(password,salt,Number(n))
 let diff=calculated.length^stored.length
 for(let i=0;i<stored.length;i++)diff|=stored.charCodeAt(i)^calculated.charCodeAt(i)
 return diff===0
}
const unpack=(v:string)=>Uint8Array.from(atob(v),c=>c.charCodeAt(0))
async function hookKey(){
 if(!vars.NOTIFICATION_KEY)throw Error('Missing notification key')
 return crypto.subtle.importKey('raw',unpack(vars.NOTIFICATION_KEY),'AES-GCM',false,['encrypt','decrypt'])
}
async function decryptHook(payload:string){
 const b=unpack(payload)
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},await hookKey(),b.slice(12)))
}
const validHook=(url:string)=>/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[\w.-]{20,}$/.test(url)
type DiscordChannel={id:string,name:string,url:string}
async function discordChannels(s:State):Promise<DiscordChannel[]>{
 const payload=find(s,'hooks',1)?.payload
 if(payload==='v2:disabled')return []
 if(payload?.startsWith('v3:')){
  const channels=JSON.parse(await decryptHook(payload.slice(3)))
  if(!Array.isArray(channels)||channels.length>6||channels.some((c:DiscordChannel)=>!validHook(c.url)))throw Error('Invalid channels')
  return channels
 }
 const configured=String(vars.DISCORD_WEBHOOK_URL||'').trim()
 if(configured&&!payload?.startsWith('v2:'))return [{id:'legacy',name:'電影會公告頻道',url:configured}]
 if(!payload)return []
 return [{id:'legacy',name:'電影會公告頻道',url:(await decryptHook(payload.startsWith('v2:')?payload.slice(3):payload)).trim()}]
}
async function encryptedChannels(channels:DiscordChannel[]){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await hookKey(),new TextEncoder().encode(JSON.stringify(channels)))
 return 'v3:'+btoa(String.fromCharCode(...iv,...new Uint8Array(encrypted)))
}
async function notify(s:State,rid:number){
 try{
  const r=find(s,'rounds',rid)
  if(!r||r.status==='tie')return
  const p=r.winner?find(s,'pool',r.winner):null
  const label=r.parent?'平票對決':r.subset?'限定對決':'電影投票'
  let description=r.status==='open'?'請大家前往電影會網站投票！':r.status==='runoff'?'最高票平手：'+leaders(s,r.id).map(id=>'《'+find(s,'pool',id)?.title+'》').join('、')+'\n已自動開啟平票對決，請大家再投一次（每人一票）。':p?'勝出電影：《'+p.title+'》':'本輪無人投票。'
  if(r.status==='open'&&r.deadline)description+='\n截止時間：<t:'+Math.floor(Date.parse(r.deadline)/1000)+':F>'
  if(r.status==='open'&&(r.subset||r.parent))description+='\n候選電影：'+activePool(s).filter(p=>eligible(s,p,r)).map(p=>'《'+p.title+'》').join('、')
  if(r.screening)description+='\n觀影日期：'+r.screening+' '+(r.showtime||'時間待定')+'（台灣時間）'
  const embed:any={title:'🎬 CSSLAB電影會｜'+label+(r.status==='open'?'開始':'結束'),description:description.slice(0,3900),url:vars.FRONTEND_URL,color:r.status==='open'?15105570:r.status==='runoff'?15844367:5763719}
  if(r.status==='closed'&&p){
   embed.title='🏆 CSSLAB電影會｜'+label+'結果'
   embed.description='**勝出電影：《'+p.title+'》**\n\n**電影簡介**\n'+String(p.summary||'暫無電影簡介').slice(0,3800)
   if(/^https:\/\/(?:[\w.-]+\.mzstatic\.com|images\.metahub\.space|image\.tmdb\.org|m\.media-amazon\.com)\//.test(p.poster||''))embed.image={url:p.poster}
  }
  for(const c of await discordChannels(s))if(validHook(c.url))await fetch(c.url+'?wait=true',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({embeds:[embed],allowed_mentions:{parse:[]}})}).catch(()=>null)
 }catch{console.warn('Discord notification failed')}
}
export async function settleSheets(manual=0,extra=false){
 const changed=await transaction(async s=>{
  const r=channel(s,extra).filter(r=>r.status==='open'&&((r.deadline&&r.deadline<=now())||r.id===manual)).sort((a,b)=>a.id-b.id)[0]
  if(!r)return {changes:[],result:0}
  const winners=leaders(s,r.id)
  const status=winners.length===0?'empty':winners.length===1?'closed':!r.parent&&!r.subset?'runoff':'tie'
  const changes:Change[]=[upsert('rounds',{...r,status,ended:r.deadline&&r.deadline<=now()?r.deadline:now(),winner:winners.length===1?winners[0]:null})]
  if(status==='runoff'&&!rows(s,'rounds').some(x=>x.parent===r.id))changes.push(upsert('rounds',{id:nextId(s,'rounds'),status:'open',winner:null,started:now(),ended:null,deadline:null,parent:r.id,subset:r.subset,screening:r.screening,showtime:r.showtime}))
  return {changes,result:r.id as number}
 })
 if(changed)await notify(await load(true),changed)
 return !!changed
}
export async function GET(req:Request){
 let s=await load()
 const params=new URL(req.url).searchParams
 const me=await member(req,s)
 if(!me){
  if(googleEnabled()&&params.has('google')){
   const nonce=random()
   await transaction(async s=>({changes:[upsert('passes',{token:'google:'+await hash(nonce),member:null,expires:Date.now()+600000})],result:null}))
   return reply({me:null,google:{clientId:vars.GOOGLE_CLIENT_ID,nonce}})
  }
  return reply({me:null,googleOnly:googleEnabled()})
 }
 const term=params.get('search')?.trim().slice(0,100)
 if(term)return reply({list:await searchMovies(term)})
 const detail=params.get('details')?.trim().slice(0,100)
 if(detail)return reply(await lookup(detail,params.get('year')||'',params.get('link')||''))
 if(rows(s,'rounds').some(r=>r.status==='open'&&r.deadline&&r.deadline<=now())){
  await settleSheets(0,false)
  await settleSheets(0,true)
  s=await load()
 }
 const extra=params.get('extra')==='1',current=latest(s,extra)
 if(params.has('voters')){
  const id=Number(params.get('voters'))||0
  const names=displayVotes(s,extra).filter(c=>c.film===id).map(c=>find(s,'members',c.member)).filter(Boolean).map(m=>nameOf(s,m!))
  return reply({names})
 }
 if(params.has('members')){
  const members=await Promise.all(rows(s,'members').filter(m=>m.active).map(async m=>({id:m.id,name:nameOf(s,m),avatar:await avatar(s,m.id),nominations:rows(s,'pool').filter(p=>p.author===m.id&&!p.removed).length,reviews:rows(s,'reviews').filter(r=>r.member===m.id&&!r.anonymous&&!find(s,'pool',r.film)?.removed).length})))
  members.sort((a,b)=>b.nominations-a.nominations||b.reviews-a.reviews||a.id-b.id)
  return reply({members})
 }
 if(params.has('member')){
  const id=Number(params.get('member'))||0,m=find(s,'members',id)
  if(!m||!m.active)return fail('找不到這位成員')
  const nominations=rows(s,'pool').filter(p=>p.author===id&&!p.removed).sort((a,b)=>b.id-a.id).map(p=>p.id)
  const reviews=rows(s,'reviews').filter(r=>r.member===id&&!r.anonymous&&!find(s,'pool',r.film)?.removed).sort((a,b)=>String(b.updated).localeCompare(String(a.updated))).map(r=>({film:r.film,score:r.score}))
  const votes=rows(s,'choices').filter(c=>c.member===id).map(c=>{const r=find(s,'rounds',c.round),p=find(s,'pool',c.film);return r&&p&&!p.removed&&r.status!=='cancelled'&&{round:r.id,status:r.status,started:r.started,parent:r.parent,extra:r.subset?1:0,film:c.film}}).filter(Boolean).sort((a:any,b:any)=>b.round-a.round)
  return reply({id,name:nameOf(s,m),avatar:await avatar(s,id),nominations,ratings:reviews.filter(r=>r.score),reviewCount:reviews.length,votes})
 }
 const films=rows(s,'pool').filter(p=>!p.removed).sort((a,b)=>String(b.watched||'').localeCompare(String(a.watched||''))||b.id-a.id).map(p=>({...p,name:nameOf(s,find(s,'members',p.author)||{name:'',id:0}),eligible:eligible(s,p,current)?1:0}))
 const votes=await Promise.all(displayVotes(s,extra).map(async c=>({film:c.film,member:c.member===me.id?c.member:null,uid:c.member,name:nameOf(s,find(s,'members',c.member)||{name:'',id:0}),avatar:await avatar(s,c.member)})))
 const users=me.id===1?rows(s,'members').sort((a,b)=>a.id-b.id).map(m=>({id:m.id,name:nameOf(s,m),active:m.active,account:emailOf(s,m.id)})):[]
 const reviews=await Promise.all(rows(s,'reviews').sort((a,b)=>String(b.updated).localeCompare(String(a.updated))).map(async r=>({...r,member:r.anonymous&&r.member!==me.id?null:r.member,name:r.anonymous?'匿名':nameOf(s,find(s,'members',r.member)||{name:'',id:0}),avatar:r.anonymous?null:await avatar(s,r.member)})))
 let discord:any={channels:[]}
 if(me.id===1)try{discord={channels:(await discordChannels(s)).map(({id,name})=>({id,name}))}}catch{discord={channels:[],discordError:'無法解密既有通知設定，請確認 NOTIFICATION_KEY。'}}
 return reply({me,googleOnly:googleEnabled(),linked:discord.channels.length>0,...discord,films,round:current||{},votes,users,reviews})
}
async function limit(bucket:string){
 return transaction(async s=>{
  const current=find(s,'passes',bucket)
  const count=current&&current.expires>Date.now()?Number(current.member)-1:-1
  return {changes:[upsert('passes',{token:bucket,member:count,expires:Date.now()+300000})],result:count>=-25}
 })
}
function ballot(s:State,rid:number,uid:number){return rows(s,'choices').filter(c=>c.round===rid&&c.member===uid)}
function idle(s:State,extra:boolean){return !channel(s,extra).some(r=>['open','tie','closed'].includes(r.status))}
function cancelEmpty(s:State,changes:Change[]){
 const next=apply(s,changes)
 for(const r of rows(next,'rounds'))if(r.status==='open'&&!activePool(next).some(p=>eligible(next,p,r)))changes.push(upsert('rounds',{...r,status:'cancelled'}))
 return changes
}
export async function POST(req:Request){
 if(req.headers.get('content-type')!=='application/json'||req.headers.get('origin')!==vars.FRONTEND_ORIGIN)return fail('請從本站操作')
 const b=await req.json() as Record<string,any>
 const val=(field:string,length=100)=>typeof b[field]==='string'?b[field].trim().slice(0,length):''
 const action=String(b.action||''),id=Number(b.id)||0,rid=Number(b.round)||0,extra=Number(b.extra)===1
 const time=Date.now()
 if(action==='google'){
  if(!googleEnabled())return fail('Google 登入尚未設定')
  const bucket='limit:'+await hash((req.headers.get('cf-connecting-ip')||'unknown')+':'+Math.floor(time/300000))
  if(!await limit(bucket))return fail('嘗試次數過多，請五分鐘後再試')
  let identity
  try{identity=await verifyGoogle(String(b.credential||''),String(vars.GOOGLE_CLIENT_ID))}catch{return fail('僅限已驗證的 @gs.ncku.edu.tw Google 帳號登入，請重試')}
  const raw=random()
  const accepted=await transaction(async s=>{
   const pass=find(s,'passes','google:'+await hash(identity.nonce))
   if(!pass||pass.member!==null||pass.expires<=time)return {changes:[],result:false}
   const changes:Change[]=[remove('passes',pass.token)]
   let account=find(s,'google_accounts',identity.sub)
   let user=account?find(s,'members',account.member):undefined
   if(!user){
    if(identity.email===String(vars.GOOGLE_ADMIN_EMAIL).toLowerCase())user=find(s,'members',1)
    else{
     const internal='google:'+identity.sub
     user=rows(s,'members').find(m=>m.name===internal)
     if(!user){user={id:nextId(s,'members'),name:internal,secret:random(),active:1};changes.push(upsert('members',user))}
    }
    if(!user||!user.active)return {changes:[],result:false}
    account={sub:identity.sub,email:identity.email,member:user.id}
    changes.push(upsert('google_accounts',account))
   }
   if(!user?.active||account.email!==identity.email||(user.id===1&&identity.email!==String(vars.GOOGLE_ADMIN_EMAIL).toLowerCase()))return {changes:[],result:false}
   changes.push(upsert('sessions',{token:await hash(raw),uid:String(user.id),name:'google',expires:new Date(time+30*86400000).toISOString()}))
   return {changes,result:true}
  })
  return accepted?reply({},200,raw):fail('登入驗證已到期或帳號已停用，請重新整理')
 }
 if(googleEnabled()&&['login','join','change'].includes(action))return fail('請使用成大 Google 帳號登入')
 const password=typeof b.password==='string'?b.password:''
 if(['join','change'].includes(action)&&(password.length>1024||!password.trim()||password!==b.confirm))return fail('請確認密碼與再次輸入的密碼')
 if(['login','join','change'].includes(action)){
  const bucket='limit:'+await hash((req.headers.get('cf-connecting-ip')||val('name',24))+':'+Math.floor(time/300000))
  if(!await limit(bucket))return fail('嘗試次數過多，請五分鐘後再試')
 }
 if(action==='login'||action==='join'){
  const name=val('name',24)
  if(!name)return fail('請填寫帳號')
  const raw=random()
  let secret=''
  if(action==='join')secret=await derive(password)
  else{
   const s=await load(true),m=rows(s,'members').find(m=>m.name===name&&m.active)
   if(!m||!await verifyPassword(password,m.secret))return fail('帳號或密碼錯誤')
  }
  const result=await transaction(async s=>{
   let user:Row|undefined
   const changes:Change[]=[]
   if(action==='join'){
    if(rows(s,'members').some(m=>String(m.name).toLowerCase()===name.toLowerCase())||!find(s,'members',1))return {changes:[],result:false}
    user={id:nextId(s,'members'),name,secret,active:1}
    changes.push(upsert('members',user))
   }else user=rows(s,'members').find(m=>m.name===name&&m.active)
   if(!user)return {changes:[],result:false}
   changes.push(upsert('sessions',{token:await hash(raw),uid:String(user.id),name:user.name,expires:new Date(time+30*86400000).toISOString()}))
   return {changes,result:true}
  })
  return result?reply({},200,raw):fail(action==='join'?'此帳號已有人使用，請改用登入或換一個帳號':'登入失敗，請再試一次')
 }
 if(action==='change'){
  const s=await load(true),me=await member(req,s),record=me&&find(s,'members',me.id)
  if(!record)return fail('請重新登入')
  if(!b.old||!await verifyPassword(b.old,record.secret))return fail('原密碼錯誤')
  const secret=await derive(password),raw=random()
  const result=await transaction(async s=>{
   const current=find(s,'members',record.id)
   if(!current||current.secret!==record.secret)return {changes:[],result:false}
   const changes:Change[]=[upsert('members',{...current,secret})]
   for(const session of rows(s,'sessions'))if(String(session.uid)===String(current.id))changes.push(remove('sessions',session.token))
   changes.push(upsert('sessions',{token:await hash(raw),uid:String(current.id),name:current.name,expires:new Date(time+30*86400000).toISOString()}))
   return {changes,result:true}
  })
  return result?reply({},200,raw):fail('帳號已更新，請重新登入')
 }
 if(['start','deadline','cast','cancel','watch'].includes(action))await settleSheets(0,extra)
 const s=await load(true),me=await member(req,s)
 if(!me)return fail('請重新登入')
 const admin=me.id===1
 if(action==='logout'){
  await transaction(async s=>({changes:[remove('sessions',await hash(cookie(req,'club')))],result:null}))
  return reply({},200,'')
 }
 if(action==='discordTest'&&admin){
  try{
   const channelId=val('channelId',80)||'legacy'
   const channel=(await discordChannels(s)).find(c=>c.id===channelId)
   if(!channel)return fail('找不到通知頻道')
   const response=await fetch(channel.url+'?wait=true',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({embeds:[{title:'🎬 CSSLAB電影會｜通知連線測試',description:'這是正式網站的 Discord 通知測試，不代表投票開始。',url:vars.FRONTEND_URL,color:5763719}],allowed_mentions:{parse:[]}})})
   return reply({ok:response.ok,status:response.status},response.ok?200:502)
  }catch{return fail('無法讀取通知設定')}
 }
 if(admin&&['discord','discordAdd','discordRemove'].includes(action)){
  try{
   const channels=await discordChannels(s)
   let updated:DiscordChannel[]
   if(action==='discordRemove'){
    if(!channels.some(c=>c.id===val('channelId',80)))return fail('找不到通知頻道')
    updated=channels.filter(c=>c.id!==val('channelId',80))
   }else{
    const url=val('hook',500)
    if(!validHook(url))return fail('請使用 Discord 頻道的完整 Webhook 網址')
    if(channels.some(c=>c.url.split('/')[5]===url.split('/')[5]))return fail('此 Webhook 已經設定')
    if(channels.length>=6)return fail('最多可設定六個通知頻道')
    const check=await fetch(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(10000)})
    if(!check.ok)return fail('Discord 無法驗證 Webhook（HTTP '+check.status+'）')
    updated=[...channels,{id:random(),name:val('channelName',60)||'Webhook '+(channels.length+1),url}]
   }
   const payload=await encryptedChannels(updated)
   await transaction(async s=>({changes:[upsert('hooks',{id:1,payload})],result:null}))
   return reply({})
  }catch{return fail('無法加密或讀取 Webhook，請確認 NOTIFICATION_KEY。')}
 }
 if(action==='profile'){
  const name=val('name',24)
  if(!name||/^google:/i.test(name)||/[\u0000-\u001f\u007f]/.test(name))return fail('請填寫有效的顯示名稱')
  const ok=await transaction(async s=>{
   if(rows(s,'members').some(m=>m.id!==me.id&&String(m.name).toLowerCase()===name.toLowerCase()))return {changes:[],result:false}
   const m=find(s,'members',me.id)
   return {changes:m?[upsert('members',{...m,name})]:[],result:!!m}
  })
  return ok?reply({}):fail('這個名稱已有人使用，請換一個')
 }
 if(action==='gravatar'){
  const email=val('email',254).toLowerCase()
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail('請填寫有效的 Email 格式')
  const avatar=email?await avatarHash(email):await avatarHash(me.account)
  await transaction(async s=>({changes:[email?upsert('member_avatars',{member:me.id,hash:avatar}):remove('member_avatars',me.id)],result:null}))
  return reply({avatar,hasCustomAvatar:!!email})
 }
 if(action==='review'){
  const score=b.score?Number(b.score)*2:null,body=val('body',3000),anonymous=b.anonymous==='on'||b.anonymous==='1'||b.anonymous===true?1:0
  if(score!==null&&(!Number.isInteger(score)||score<1||score>10))return fail('請選擇 0.5 至 5 星')
  if(!body&&!score)return fail('請給分或寫下心得')
  const ok=await transaction(async s=>{
   const film=find(s,'pool',id)
   return {changes:film&&!film.removed&&film.watched?[upsert('reviews',{film:id,member:me.id,score,body,updated:now(),anonymous})]:[],result:!!film&&!film.removed&&!!film.watched}
  })
  return ok?reply({}):fail('只能評論已看電影')
 }
 if(action==='erase'){
  await transaction(async s=>({changes:[remove('reviews',id+':'+me.id)],result:null}))
  return reply({})
 }
 if(action==='add'||(action==='edit'&&admin)){
  const title=val('title'),year=val('year',4),summary=val('summary',4000),poster=val('poster',600),link=val('link',600),trailer=val('trailer',600)
  if(!title)return fail('請填寫片名')
  if(!/[一-鿿]/.test(title))return fail('請填寫中文片名')
  if(trailer&&!/^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(trailer))return fail('請輸入 YouTube HTTPS 連結')
  const original=summary&&!/[一-鿿]/.test(summary)?summary:val('original',4000)
  const data={title,year,director:val('director',200),summary:summary||original||'簡介待補',original,poster:/^https:\/\/(?:[\w.-]+\.mzstatic\.com|images\.metahub\.space|image\.tmdb\.org|m\.media-amazon\.com)\//.test(poster)?poster:'',link:/^https:\/\/(?:(?:itunes|tv)\.apple\.com|www\.imdb\.com)\//.test(link)?link:'',trailer}
  const ok=await transaction(async s=>{
   if(rows(s,'pool').some(p=>p.id!==id&&!p.removed&&String(p.title).toLowerCase()===title.toLowerCase()&&p.year===year))return {changes:[],result:false}
   const prior=action==='edit'?find(s,'pool',id):null
   if(action==='edit'&&!prior)return {changes:[],result:false}
   const film=prior?{...prior,...data}:{...data,id:nextId(s,'pool'),author:me.id,watched:null,watchTime:null,removed:0}
   return {changes:[upsert('pool',film)],result:true}
  })
  return ok?reply({}):fail('已有相同電影')
 }
 if(action==='cast'){
  if(!Array.isArray(b.ids)||b.ids.some((n:unknown)=>!Number.isSafeInteger(n)))return fail('選片無效')
  const ids=b.ids as number[]
  const ok=await transaction(async s=>{
   const r=find(s,'rounds',rid)
   if(!r||r.status!=='open'||(r.deadline&&r.deadline<=now())||(r.subset!=null)!==extra||((r.parent!=null||r.subset!=null)&&ids.length>1))return {changes:[],result:false}
   if(ids.length!==new Set(ids).size||ids.some(i=>{const p=find(s,'pool',i);return !p||p.removed||p.watched||!eligible(s,p,r)}))return {changes:[],result:false}
   const changes=ballot(s,rid,me.id).map(c=>remove('choices',c.round+':'+c.member+':'+c.film))
   for(const film of ids)changes.push(upsert('choices',{round:rid,member:me.id,film}))
   return {changes,result:true}
  })
  return ok?reply({}):fail('投票已結束、選片已變更或超過單選限制')
 }
 if(!admin)return fail('沒有操作權限')
 const day=val('screening',16),at=val('watchTime',8)
 if(day&&!validDay(day))return fail('日期無效')
 if(at&&!validTime(at))return fail('時間無效')
 const watched=day?day+'T'+(at||'12:00')+':00+08:00':now()
 let notifyId=0
 const ok=await transaction(async s=>{
  const r=find(s,'rounds',rid),p=find(s,'pool',id)
  let changes:Change[]=[]
  if(action==='redate'&&day&&p?.watched&&!p.removed)changes=[upsert('pool',{...p,watched,watchTime:at||null})]
  if(action==='decide'&&r?.status==='tie'&&leaders(s,rid).includes(id)){changes=[upsert('rounds',{...r,winner:id,status:'closed'})];notifyId=rid}
  if(action==='schedule'&&r?.status==='closed')changes=[upsert('rounds',{...r,screening:day||null,showtime:at||null})]
  if(action==='start'&&idle(s,extra)&&activePool(s).length){
   const ids=Array.isArray(b.ids)?[...new Set(b.ids.map(Number))]:[]
   if(extra&&(ids.length<2||ids.some(i=>!Number.isSafeInteger(i)||!activePool(s).some(p=>p.id===i))))return {changes:[],result:false}
   const deadline=b.deadline?new Date(b.deadline):null
   if(deadline&&(!Number.isFinite(deadline.getTime())||deadline.getTime()<=Date.now()))return {changes:[],result:false}
   const nr={id:nextId(s,'rounds'),status:'open',winner:null,started:now(),ended:null,deadline:deadline?.toISOString()||null,parent:null,subset:extra?JSON.stringify(ids):null,screening:day||null,showtime:at||null}
   changes=[upsert('rounds',nr)];notifyId=nr.id
  }
  if(action==='deadline'&&r?.status==='open'&&(!r.deadline||r.deadline>now())){
   const deadline=b.deadline?new Date(b.deadline):null
   if(deadline&&(!Number.isFinite(deadline.getTime())||deadline.getTime()<=Date.now()))return {changes:[],result:false}
   changes=[upsert('rounds',{...r,deadline:deadline?.toISOString()||null,showtime:Object.hasOwn(b,'watchTime')?at||null:r.showtime,screening:Object.hasOwn(b,'screening')?day||null:r.screening})]
  }
  if(action==='cancel'&&r&&['open','tie','closed'].includes(r.status))changes=[upsert('rounds',{...r,status:'cancelled',winner:null,ended:now()})]
  if(action==='watch'&&p&&!p.removed&&!p.watched&&r?.status==='closed'&&r.winner===id){
   changes=[upsert('pool',{...p,watched,watchTime:at||null})]
   for(const old of rows(s,'rounds'))if(old.status==='closed'&&old.winner===id)changes.push(upsert('rounds',{...old,status:'done'}))
   cancelEmpty(s,changes)
  }
  if(action==='remove'&&p&&!p.removed){
   changes=[upsert('pool',{...p,removed:1})]
   for(const old of rows(s,'rounds'))if(old.status==='closed'&&old.winner===id)changes.push(upsert('rounds',{...old,status:'cancelled'}))
   cancelEmpty(s,changes)
  }
  if(action==='toggle'&&id!==1){const user=find(s,'members',id);if(user)changes=[upsert('members',{...user,active:1-Number(user.active)})]}
  return {changes,result:changes.length>0}
 })
 if(action==='close')return await settleSheets(rid,extra)?reply({}):fail('投票狀態已變更，請重新整理')
 if(ok&&notifyId)await notify(await load(true),notifyId)
 return ok?reply({}):fail('請確認票數、投票狀態或是否已投票')
}
