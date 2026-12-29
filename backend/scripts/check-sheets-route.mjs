import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

const originalFetch=globalThis.fetch;
const env={FRONTEND_ORIGIN:'https://barry0708.github.io',FRONTEND_URL:'https://barry0708.github.io/csslab-cinema/',SHEETS_GATEWAY_URL:'https://script.google.com/macros/s/test/exec',SHEETS_GATEWAY_TOKEN:'test'};
const hash=async value=>{
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
};
const raw='a'.repeat(64),other='b'.repeat(64);
const records=[
 ['members','1',{id:1,name:'admin',secret:'old',active:1}],
 ['members','2',{id:2,name:'member',secret:'old',active:1}],
 ['pool','1',{id:1,title:'電影甲',year:'2026',summary:'介紹',poster:'',link:'',trailer:'',author:1,watched:null,removed:0}],
 ['pool','2',{id:2,title:'電影乙',year:'2026',summary:'介紹',poster:'',link:'',trailer:'',author:1,watched:null,removed:0}],
 ['rounds','1',{id:1,status:'open',started:new Date().toISOString(),deadline:null,subset:null,parent:null}],
 ['sessions',await hash(raw),{token:await hash(raw),uid:'1',name:'admin',expires:'2099-01-01T00:00:00Z'}],
 ['sessions',await hash(other),{token:await hash(other),uid:'2',name:'member',expires:'2099-01-01T00:00:00Z'}]
].map(([table,key,row])=>[table,key,JSON.stringify(row)]);
let revision=0,events=[];
globalThis.fetch=async (_url,options)=>{
 const body=JSON.parse(options.body);
 if(body.action==='read')return Response.json({ok:true,revision,records,events});
 if(body.action==='commit'){
  if(body.revision!==revision)return Response.json({ok:false,error:'conflict'});
  events.push(JSON.stringify(body.changes));revision++;
  return Response.json({ok:true,revision});
 }
 throw Error('Unexpected gateway action');
};
const loadModule=async(path,imports)=>{
 let code=await fs.readFile(new URL(path,import.meta.url),'utf8');
 code=code.replace(/^import .*$/gm,'');
 code='const {'+Object.keys(imports).join(',')+'}=globalThis.__deps;\n'+stripTypeScriptTypes(code);
 globalThis.__deps=imports;
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
};
try{
 const store=await loadModule('../src/sheets-store.ts',{env});
 const api=await loadModule('../src/api/sheets-route.ts',{
  env,searchMovies:async()=>[],lookup:async()=>({}),verifyGoogle:async()=>{throw Error('unused')},
  hash,random:()=>crypto.randomUUID().replaceAll('-','').repeat(2),
  cookie:req=>{const a=req.headers.get('Authorization')||'';return a.startsWith('Bearer ')?a.slice(7):''},
  derive:async()=>'',...store,
 });
 const url='https://worker.example/api';
 const get=async token=>api.GET(new Request(url,{headers:{Authorization:'Bearer '+token}}));
 const post=async(token,body)=>api.POST(new Request(url,{method:'POST',headers:{Origin:env.FRONTEND_ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)}));
 const initial=await (await get(raw)).json();
 assert.equal(initial.films.length,2);
 assert.equal(initial.round.id,1);
 assert.equal((await post(raw,{action:'cast',round:1,ids:[1,2]})).status,200);
 const after=await (await get(other)).json();
 assert.equal(after.votes.length,2);
 assert.equal(after.votes[0].member,null);
 assert.equal((await post(raw,{action:'cast',round:1,ids:[2]})).status,200);
 assert.equal(store.rows(await store.load(),'choices').length,1);
 assert.equal((await post(raw,{action:'profile',name:'admin new'})).status,200);
 const profile=await api.GET(new Request(url+'?member=1',{headers:{Authorization:'Bearer '+other}}));
 assert.equal((await profile.json()).name,'admin new');
 assert.equal((await post(other,{action:'cast',round:1,ids:[1]})).status,200);
 assert.equal((await post(raw,{action:'close',round:1})).status,200);
 let state=await store.load();
 assert.equal(store.find(state,'rounds',1).status,'runoff');
 const child=store.rows(state,'rounds').find(r=>r.parent===1);
 assert.equal(child.status,'open');
 assert.equal((await post(raw,{action:'cast',round:child.id,ids:[1,2]})).status,400);
 assert.equal((await post(raw,{action:'cast',round:child.id,ids:[1]})).status,200);
 assert.equal((await post(raw,{action:'close',round:child.id})).status,200);
 assert.equal((await post(raw,{action:'watch',round:child.id,id:1,screening:'2026-12-31',watchTime:'19:30'})).status,200);
 assert.equal((await post(raw,{action:'review',id:1,score:5,body:'好看',anonymous:'1'})).status,200);
 const otherView=await (await get(other)).json();
 assert.equal(otherView.reviews[0].member,null);
 const ownView=await (await get(raw)).json();
 assert.equal(ownView.reviews[0].member,1);
 assert.equal((await post(other,{action:'start'})).status,400);
 console.log('Sheets API vote replacement, runoff, screening, anonymous review, and permissions verified');
}finally{globalThis.fetch=originalFetch}
