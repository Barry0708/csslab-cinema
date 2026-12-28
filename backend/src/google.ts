const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))
const decodeJSON=(s:string)=>JSON.parse(new TextDecoder().decode(decode(s)))
let keys: JsonWebKey[]=[]
let expiry=0
async function keyFor(kid:string){
 if(Date.now()>=expiry||!keys.some(k=>(k as any).kid===kid)){
  const res=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(5000)})
  if(!res.ok)throw Error('Google keys unavailable')
  keys=(await res.json() as {keys:JsonWebKey[]}).keys
  const maxAge=Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300)
  expiry=Date.now()+Math.min(maxAge,3600)*1000
 }
 const key=keys.find(k=>(k as any).kid===kid&&k.kty==='RSA'&&(k as any).alg==='RS256')
 if(!key)throw Error('Unknown Google key')
 return crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify'])
}
export async function verifyGoogle(token:string,clientId:string){
 if(!token||token.length>12000)throw Error('Invalid Google token')
 const parts=token.split('.')
 if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error('Invalid Google token')
 const [h,p,s]=parts,header=decodeJSON(h),claims=decodeJSON(p)
 if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>100)throw Error('Invalid Google token')
 const now=Math.floor(Date.now()/1000)
 if(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||(claims.azp&&claims.azp!==clientId)||!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||claims.iat<now-3600||!/^\d{1,255}$/.test(claims.sub)||! /^[a-f0-9]{64}$/.test(claims.nonce))throw Error('Invalid Google token')
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',await keyFor(header.kid),decode(s),new TextEncoder().encode(h+'.'+p)))throw Error('Invalid Google signature')
 const email=typeof claims.email==='string'?claims.email.toLowerCase():''
 if(claims.email_verified!==true||claims.hd!=='gs.ncku.edu.tw'||! /^[a-z0-9._+%-]{1,128}@gs\.ncku\.edu\.tw$/.test(email))throw Error('Domain not allowed')
 return {sub:String(claims.sub),email,nonce:String(claims.nonce),name:email.split('@')[0]}
}
