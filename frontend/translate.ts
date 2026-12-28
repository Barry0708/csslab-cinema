import {useEffect,useState} from 'react'
const hasChinese=(text:string)=>/[\u3400-\u9fff]/.test(text)
export const needsChinese=(text?:string)=>!!text?.trim()&&!hasChinese(text)
const done=new Map<string,string>(),running=new Map<string,Promise<string>>()

async function request(text:string){
 // A form body, because long synopses do not fit in a URL.
 const res=await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-TW&dt=t',{method:'POST',body:new URLSearchParams({q:text}),credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)})
 if(!res.ok)throw Error('Translation failed')
 const parts=(await res.json() as [[string|null][]|null])[0]||[]
 const zh=parts.map(part=>part[0]||'').join('').trim()
 if(!hasChinese(zh))throw Error('Translation failed')
 done.set(text,zh)
 return zh
}
// Resolves to Traditional Chinese, or rejects when the translation is unavailable.
export function toChinese(text:string){
 const ready=done.get(text)
 if(ready)return Promise.resolve(ready)
 let job=running.get(text)
 if(!job){job=request(text).finally(()=>running.delete(text));running.set(text,job)}
 return job
}
// Shows the source text until the Chinese is ready, and keeps it if translating fails.
export function useChinese(text=''){
 const [result,setResult]=useState({text:'',zh:'',failed:false})
 const needed=needsChinese(text)
 useEffect(()=>{
  if(!needed||done.has(text))return
  let live=true
  toChinese(text).then(zh=>{if(live)setResult({text,zh,failed:false})},()=>{if(live)setResult({text,zh:'',failed:true})})
  return()=>{live=false}
 },[text,needed])
 const current=result.text===text?result:undefined
 const zh=needed?done.get(text)||current?.zh||'':''
 return {text:zh||text,translated:!!zh,state:!needed||zh?'ready':current?.failed?'failed':'loading'}
}
