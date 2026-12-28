export const random=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')
export async function hash(value:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}
export function cookie(req:Request,_key:string){
 const auth=req.headers.get('Authorization')||''
 return /^Bearer [0-9a-f]{64}$/.test(auth)?auth.slice(7):''
}
