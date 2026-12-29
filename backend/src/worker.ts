import {connect,publish} from './realtime'
export {LiveVotes} from './realtime'
import {GET,POST,settle,initialize,member,liveVoteSnapshot} from './api/route'
import {env} from 'cloudflare:workers'
export default {
 async fetch(req:Request){
  if(new URL(req.url).pathname==='/live'){
   if(req.headers.get('Origin')!==env.FRONTEND_ORIGIN||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Forbidden',{status:403})
   const protocols=(req.headers.get('Sec-WebSocket-Protocol')||'').split(',').map(x=>x.trim())
   const token=protocols.find(x=>/^auth\.[0-9a-f]{64}$/.test(x))
   if(!token||!protocols.includes('csslab-live'))return new Response('Unauthorized',{status:401})
   const auth=new Request(req.url,{headers:{Authorization:'Bearer '+token.slice(5)}})
   if(!await member(auth))return new Response('Unauthorized',{status:401})
   return connect()
  }
  if(new URL(req.url).pathname!=='/api')return new Response('Not found',{status:404})
  if(req.headers.get('Origin')!==env.FRONTEND_ORIGIN)return new Response('Forbidden',{status:403})
  const headers={'Access-Control-Allow-Origin':env.FRONTEND_ORIGIN,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Expose-Headers':'X-Club-Session','Vary':'Origin','Cache-Control':'private,no-store'}
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
  try{
   if(!['GET','POST'].includes(req.method))return new Response(null,{status:405,headers})
   if(req.method==='POST'&&Number(req.headers.get('content-length'))>262144)return new Response(null,{status:413,headers})
   const action=req.method==='POST'?await req.clone().json().then((b:any)=>b.action).catch(()=>null):null
   const r=await (req.method==='GET'?GET:POST)(req)
   if(r.ok&&action&&action!=='discordTest'){
    try{await publish(action==='cast'?await liveVoteSnapshot():{type:'invalidate',revoke:['logout','toggle','change'].includes(action)})}catch{await publish({type:'invalidate'})}
   }
   const h=new Headers(r.headers);for(const [k,v] of Object.entries(headers))h.set(k,v as string)
   return new Response(r.body,{status:r.status,headers:h})
  }catch(e){console.error('Request failed');return Response.json({error:'處理失敗，請稍後再試'},{status:500,headers})}
 },
 async scheduled(){
  await initialize()
  await Promise.all([settle(0,false),settle(0,true)])
 }
}
