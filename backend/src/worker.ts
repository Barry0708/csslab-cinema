import {GET,POST,settle,initialize} from './api/route'
import {GET as sheetsGET,POST as sheetsPOST,settleSheets} from './api/sheets-route'
import {env} from 'cloudflare:workers'
const useSheets=()=>(env as unknown as {SHEETS_BACKEND_ENABLED?:string}).SHEETS_BACKEND_ENABLED==='1'
export default {
 async fetch(req:Request){
  if(new URL(req.url).pathname!=='/api')return new Response('Not found',{status:404})
  if(req.headers.get('Origin')!==env.FRONTEND_ORIGIN)return new Response('Forbidden',{status:403})
  const headers={'Access-Control-Allow-Origin':env.FRONTEND_ORIGIN,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Expose-Headers':'X-Club-Session','Vary':'Origin','Cache-Control':'private,no-store'}
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
  try{
   if(!['GET','POST'].includes(req.method))return new Response(null,{status:405,headers})
   if(req.method==='POST'&&(env as unknown as {MIGRATION_READ_ONLY?:string}).MIGRATION_READ_ONLY==='1')
    return Response.json({error:'資料搬遷中，請稍後再試'},{status:503,headers})
   if(req.method==='POST'&&Number(req.headers.get('content-length'))>262144)return new Response(null,{status:413,headers})
   const r=await (useSheets()?(req.method==='GET'?sheetsGET:sheetsPOST)(req):(req.method==='GET'?GET:POST)(req))
   const h=new Headers(r.headers);for(const [k,v] of Object.entries(headers))h.set(k,v as string)
   return new Response(r.body,{status:r.status,headers:h})
  }catch(e){console.error('Request failed');return Response.json({error:'處理失敗，請稍後再試'},{status:500,headers})}
 },
 async scheduled(){
  if(useSheets())await Promise.all([settleSheets(0,false),settleSheets(0,true)])
  else{await initialize();await Promise.all([settle(0,false),settle(0,true)])}
 }
}
