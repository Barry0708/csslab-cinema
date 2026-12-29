// The Apps Script gateway serializes revisions with LockService. The sheet is
// private; only this Worker knows the shared gateway token.
import {env} from 'cloudflare:workers'

export type Table = 'members'|'google_accounts'|'sessions'|'passes'|'pool'|'rounds'|'choices'|'reviews'|'member_avatars'|'hooks'|'films'|'votes'|'ballots'
export type Row = Record<string,any>
export type Change = {table:Table,key:string,value?:Row}
export type State = {revision:number,tables:Record<Table,Map<string,Row>>}
const names:Table[]=['members','google_accounts','sessions','passes','pool','rounds','choices','reviews','member_avatars','hooks','films','votes','ballots']

function config(){
 const vars=env as unknown as {SHEETS_GATEWAY_URL?:string,SHEETS_GATEWAY_TOKEN?:string}
 if(!vars.SHEETS_GATEWAY_URL||!vars.SHEETS_GATEWAY_TOKEN)throw Error('Sheets gateway is not configured')
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(vars.SHEETS_GATEWAY_URL))throw Error('Invalid Sheets gateway URL')
 return {url:vars.SHEETS_GATEWAY_URL,token:vars.SHEETS_GATEWAY_TOKEN}
}
async function gateway(action:string,fields:Record<string,unknown>={}):Promise<any>{
 const {url,token}=config()
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
  body:JSON.stringify({token,action,...fields}),redirect:'follow',signal:AbortSignal.timeout(20000)})
 if(!res.ok)throw Error('Sheets gateway HTTP '+res.status)
 const data=await res.json() as any
 if(!data||data.ok!==true)throw Error(data?.error==='conflict'?'conflict':'Sheets gateway failed')
 return data
}
export function key(table:Table,row:Row):string{
 switch(table){
  case 'google_accounts':return String(row.sub)
  case 'sessions':case 'passes':return String(row.token)
  case 'choices':return [row.round,row.member,row.film].join(':')
  case 'ballots':return [row.round,row.member].join(':')
  case 'films':return [row.week,row.key].join(':')
  case 'votes':return [row.week,row.uid].join(':')
  case 'reviews':return [row.film,row.member].join(':')
  case 'member_avatars':return String(row.member)
  default:return String(row.id)
 }
}
export async function load(_fresh=false):Promise<State>{
 const data=await gateway('read')
 const tables=Object.fromEntries(names.map(n=>[n,new Map<string,Row>()])) as State['tables']
 for(const [table,id,json] of data.records as [Table,string,string][]){
  if(!names.includes(table))continue
  tables[table].set(String(id),JSON.parse(json))
 }
 for(const item of data.events as string[]){
  const changes=JSON.parse(item) as Change[]
  for(const c of changes){
   if(!names.includes(c.table))continue
   if(c.value===undefined)tables[c.table].delete(c.key)
   else tables[c.table].set(c.key,c.value)
  }
 }
 return {revision:Number(data.revision),tables}
}
export async function commit(state:State,changes:Change[]):Promise<void>{
 if(!changes.length)return
 await gateway('commit',{revision:state.revision,changes})
}
export function rows(s:State,t:Table):Row[]{return [...s.tables[t].values()]}
export function find(s:State,t:Table,id:string|number):Row|undefined{return s.tables[t].get(String(id))}
export function upsert(t:Table,value:Row):Change{return {table:t,key:key(t,value),value}}
export function remove(t:Table,id:string|number):Change{return {table:t,key:String(id)}}
export function nextId(s:State,t:'members'|'pool'|'rounds'):number{
 // Existing SQLite IDs remain intact. New IDs are safe integers and unique
 // across concurrent Worker isolates without a shared counter.
 const id=Date.now()*1000+Math.floor(Math.random()*1000)
 return Math.max(id,...rows(s,t).map(r=>Number(r.id)+1))
}
export function apply(s:State,changes:Change[]):State{
 const tables=Object.fromEntries(names.map(n=>[n,new Map(s.tables[n])])) as State['tables']
 for(const c of changes)c.value===undefined?tables[c.table].delete(c.key):tables[c.table].set(c.key,c.value)
 return {revision:s.revision,tables}
}
export async function transaction<T>(fn:(s:State)=>Promise<{changes:Change[],result:T}>):Promise<T>{
 // Compare-and-swap retries revalidate the operation against fresh state.
 for(let attempt=0;attempt<4;attempt++){
  const s=await load(true)
  const {changes,result}=await fn(s)
  if(!changes.length)return result
  try{await commit(s,changes);return result}
  catch(e){if(!(e instanceof Error)||e.message!=='conflict'||attempt===3)throw e}
 }
 throw Error('Sheets transaction conflict')
}
