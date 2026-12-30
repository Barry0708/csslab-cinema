import {env, DurableObject} from 'cloudflare:workers'
function hub(){const ns=(env as any).LIVE_VOTES;return ns.get(ns.idFromName('club'))}
export async function publish(message:unknown){try{await hub().fetch('https://internal/publish',{method:'POST',body:JSON.stringify(message)})}catch{console.error('Live update failed')}}
export function connect(){return hub().fetch('https://internal/connect',{headers:{Upgrade:'websocket'}})}
export class LiveVotes extends DurableObject {
 async fetch(req:Request){
  const path=new URL(req.url).pathname
  if(path==='/connect'){
   const pair=new WebSocketPair();this.ctx.acceptWebSocket(pair[1]);pair[1].serializeAttachment({expires:Date.now()+300000});
   return new Response(null,{status:101,webSocket:pair[0],headers:{'Sec-WebSocket-Protocol':'csslab-live'}} as any)
  }
  if(path==='/publish'&&req.method==='POST'){
   const message=await req.text();const revoke=JSON.parse(message).revoke===true
   for(const socket of this.ctx.getWebSockets())try{if(revoke||socket.deserializeAttachment()?.expires<=Date.now())socket.close(1000,'Reconnect');else socket.send(message)}catch{}
   return new Response('ok')
  }
  return new Response('Not found',{status:404})
 }
 webSocketMessage(socket:WebSocket){socket.close(1008,'Read only')}
 webSocketClose(socket:WebSocket,code:number,reason:string){try{socket.close(code,reason)}catch{}}
}
