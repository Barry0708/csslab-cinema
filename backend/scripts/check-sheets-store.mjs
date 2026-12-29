import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

const originalFetch=globalThis.fetch;
const source=(await fs.readFile(new URL('../src/sheets-store.ts',import.meta.url),'utf8'))
  .replace("import {env} from 'cloudflare:workers'","const env={SHEETS_GATEWAY_URL:'https://script.google.com/macros/s/test/exec',SHEETS_GATEWAY_TOKEN:'test'}");
const store=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
let revision=0,events=[];
globalThis.fetch=async (_url,options)=>{
 const body=JSON.parse(options.body);
 assert.equal(body.token,'test');
 if(body.action==='read')return Response.json({ok:true,revision,records:[['members','1',JSON.stringify({id:1,name:'admin',active:1})]],events});
 if(body.action==='commit'){
  if(body.revision!==revision)return Response.json({ok:false,error:'conflict'});
  events.push(JSON.stringify(body.changes));revision++;
  return Response.json({ok:true,revision});
 }
 throw Error('Unexpected action');
};
try{
 const old=await store.load();
 assert.equal(store.find(old,'members',1).name,'admin');
 await store.commit(old,[store.upsert('choices',{round:1,member:1,film:2})]);
 await assert.rejects(store.commit(old,[store.upsert('choices',{round:1,member:1,film:3})]),/conflict/);
 await store.transaction(async s=>({changes:[store.upsert('choices',{round:1,member:1,film:3}),store.remove('choices','1:1:2')],result:true}));
 const latest=await store.load();
 assert.equal(latest.revision,2);
 assert.equal(store.rows(latest,'choices').length,1);
 assert.equal(store.find(latest,'choices','1:1:3').film,3);
 console.log('Sheets store read, commit, conflict, and vote replacement verified');
}finally{globalThis.fetch=originalFetch}
