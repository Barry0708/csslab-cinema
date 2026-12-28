const endpoint='https://api.mymemory.translated.net/get'
const maxBytes=450
const bytes=(text:string)=>new TextEncoder().encode(text).length
export function hasChinese(text:string){return /[\u3400-\u9fff]/.test(text)&&!/[\u3040-\u30ff]/.test(text)}
export function chunkText(text:string){
 const sentences=text.match(/[^.!?。！？]+[.!?。！？]?\s*|[.!?。！？]+\s*/g)??[text]
 const chunks:string[]=[]
 let current=''
 for(const sentence of sentences){
  if(bytes(current+sentence)<=maxBytes){current+=sentence;continue}
  if(current.trim())chunks.push(current.trim())
  current=''
  for(const ch of sentence){
   if(bytes(current+ch)>maxBytes){if(current.trim())chunks.push(current.trim());current=''}
   current+=ch
  }
 }
 if(current.trim())chunks.push(current.trim())
 return chunks
}
function decodeEntities(text:string){
 // Decode only common/numeric HTML entities; do not interpret returned markup.
 return text.replace(/&(?:amp|quot|lt|gt|apos|#\d+|#x[\da-f]+);/gi,m=>{
  const named:Record<string,string>={'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&apos;':"'"}
  if(named[m])return named[m]
  const n=m.startsWith('&#x')?parseInt(m.slice(3,-1),16):Number(m.slice(2,-1))
  return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):m
 })
}
export async function translateToZhTw(text:string,sourceLang='en'){
 const original=text?.trim()
 if(!original||hasChinese(original))return text
 const cacheKey='csslab-zh-tw:'+sourceLang+':'+original
 try{const cached=localStorage.getItem(cacheKey);if(cached)return cached}catch{}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000)
 try{
  const parts:string[]=[]
  for(const chunk of chunkText(original)){
   const params=new URLSearchParams({q:chunk,langpair:sourceLang+'|zh-TW'})
   const res=await fetch(endpoint+'?'+params,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'})
   if(!res.ok)throw Error('translation HTTP')
   const data=await res.json(),translated=String(data?.responseData?.translatedText??'').trim()
   if(String(data?.responseStatus)!=='200'||!translated||/QUERY LENGTH LIMIT|INVALID LANGUAGE|YOU USED ALL AVAILABLE|MYMEMORY WARNING|MYMEMORY.*LIMIT/i.test(translated))throw Error('translation rejected')
   parts.push(decodeEntities(translated))
  }
  const result=parts.join(' ').trim()
  if(!hasChinese(result))return text
  try{localStorage.setItem(cacheKey,result)}catch{}
  return result
 }catch{return text}finally{clearTimeout(timer)}
}
