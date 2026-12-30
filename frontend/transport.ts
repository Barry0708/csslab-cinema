function readClubSession(){const key="csslab-session";try{const old=sessionStorage.getItem(key);const saved=localStorage.getItem(key);if(old&&!saved)localStorage.setItem(key,old);sessionStorage.removeItem(key);return saved||old}catch{return sessionStorage.getItem(key)}}function writeClubSession(value:string){const key="csslab-session";try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);sessionStorage.removeItem(key)}catch{if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key)}}
export async function apiFetch(path:string,options:RequestInit={}){
 const base=(window as any).CSSLAB_API
 const ok=typeof base==='string'&&(base.startsWith('https://')||/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(base))
 if(!ok)throw Error('Backend URL not configured')
 const token=readClubSession()
 const headers=new Headers(options.headers)
 if(token)headers.set('Authorization','Bearer '+token)
 const res=await fetch(new URL(path,base),{...options,headers,credentials:'omit',redirect:'error'})
 const next=res.headers.get('X-Club-Session')
 if(next!==null){writeClubSession(next)}
 return res
}

export function liveSocket(){
 const token=readClubSession();if(!token||! /^[0-9a-f]{64}$/.test(token))return null
 const url=new URL('/live',(window as any).CSSLAB_API);url.protocol=url.protocol==='https:'?'wss:':'ws:'
 return new WebSocket(url,['csslab-live','auth.'+token])
}
