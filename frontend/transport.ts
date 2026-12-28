export async function apiFetch(path:string,options:RequestInit={}){
 const base=(window as any).CSSLAB_API
 if(typeof base!=='string'||!base.startsWith('https://'))throw Error('Backend URL not configured')
 const token=sessionStorage.getItem('csslab-session')
 const headers=new Headers(options.headers)
 if(token)headers.set('Authorization','Bearer '+token)
 const res=await fetch(new URL(path,base),{...options,headers,credentials:'omit',redirect:'error'})
 const next=res.headers.get('X-Club-Session')
 if(next!==null){if(next)sessionStorage.setItem('csslab-session',next);else sessionStorage.removeItem('csslab-session')}
 return res
}
