type Movie={original?:string,director?:string,title:string,year:string,summary:string,poster:string,link:string,trailer:string}
type Meta={director?:string[]|string,imdb_id?:string,id?:string,name:string,year?:string,releaseInfo?:string,poster?:string,description?:string,trailers?:{source:string,type:string}[],trailerStreams?:{ytId:string,title:string}[]}
async function json<T>(url:string):Promise<T|undefined>{
 try{const r=await fetch(url,{signal:AbortSignal.timeout(4200),headers:{'User-Agent':'CSSLABCinema/1.0 (https://barry0708.github.io/csslab-cinema/)'}});if(r.ok)return await r.json() as T}catch{}
}
const base='https://v3-cinemeta.strem.io/'
const encode=encodeURIComponent
function youtube(m?:Meta){
 const t=m?.trailers?.find(v=>/trailer/i.test(v.type))?.source||m?.trailerStreams?.find(v=>/trailer|預告/i.test(v.title))?.ytId||m?.trailers?.[0]?.source
 return t&&/^[\w-]{11}$/.test(t)?'https://www.youtube.com/watch?v='+t:''
}
async function catalog(term:string){
 const r=await json<{metas:Meta[]}>(base+'catalog/movie/top/search='+encode(term)+'.json')
 return (r?.metas||[]).slice(0,8).map(m=>({title:m.name,year:String(m.year||m.releaseInfo||'').slice(0,4),summary:m.description||'',link:'https://www.imdb.com/title/'+(m.imdb_id||m.id)+'/',poster:m.poster||'',trailer:youtube(m)}))
}
async function local(term:string,region="TW"){
 const d=await json<{results:Record<string,string>[]}>('https://itunes.apple.com/search?media=movie&entity=movie&country='+region+'&limit=8&term='+encode(term))
 return (d?.results||[]).map(x=>({director:x.artistName||"",title:x.trackName,year:x.releaseDate?.slice(0,4)||'',poster:x.artworkUrl100||'',summary:x.longDescription||x.shortDescription||'',link:x.trackViewUrl||'',trailer:''}))
}
async function translated(term:string){
 if(!/[一-鿿]/.test(term))return []
 const d=await json<{query:{pages:{langlinks?:{title:string}[]}[]}}>('https://zh.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=langlinks&lllang=en&redirects=1&converttitles=1&titles='+encode([term,term+' (電影)'].join('|')))
 const en=d?.query?.pages?.flatMap(p=>p.langlinks||[])[0]?.title?.replace(/ \([^)]*film\)$/,'')
 if(!en)return []
 const items=await catalog(en)
 return items.filter(x=>x.title.toLowerCase()===en.toLowerCase()).map(x=>({...x,title:term}))
}
export async function searchMovies(term:string){
 const lists=await Promise.allSettled([local(term),translated(term),catalog(term),local(term,"HK"),wikiMovies(term)])
 const out:Movie[]=[]
 for(const l of lists)if(l.status==='fulfilled')for(const m of l.value){
 if(!/[一-鿿]/.test(m.title))continue
 const prior=out.find(x=>x.title===m.title&&x.year===m.year)
 if(!prior){out.push(m);continue}
 if(!prior.summary||!/[一-鿿]/.test(prior.summary)&&/[一-鿿]/.test(m.summary))prior.summary=m.summary
 if(m.link.includes('imdb.com/'))prior.link=m.link
 prior.trailer||=m.trailer
 prior.poster||=m.poster
 }
 for(const item of out)if(item.summary&&!/[一-鿿]/.test(item.summary))item.original=item.summary
 await Promise.all(out.map(async item=>{const zh=await chinese(item.summary,true);item.summary=zh||item.summary}))
 return out
}
export async function lookup(title:string,year:string,link:string){
 let fallback:Partial<Movie>={}
 let id=link.match(/^https:\/\/www\.imdb\.com\/title\/(tt\d+)/)?.[1]
 if(!id){
 const d=await json<{d:{id:string,y:number,l:string}[]}>('https://v3.sg.media-imdb.com/suggestion/x/'+encode(title)+'.json')
 id=d?.d?.find(m=>/^tt\d+$/.test(m.id)&&(!year||String(m.y)===year)&&m.l.toLowerCase()===title.toLowerCase())?.id
 }
 if(!id){
 const list=await searchMovies(title)
 const matches=list.filter(m=>m.title.toLowerCase()===title.toLowerCase()&&(!year||year===m.year))
 fallback=matches.find(m=>m.summary)||{}
 const found=matches.find(m=>m.link.includes('imdb.com'))
 id=found?.link.match(/(tt\d+)/)?.[1]
 }
 if(!id)return fallback
 const m=(await json<{meta:Meta}>(base+'meta/movie/'+id+'.json'))?.meta
 const summary=await chinese(fallback.summary||m?.description||"",true)
 return {director:Array.isArray(m?.director)?m.director.join("、"):m?.director||fallback.director||"",original:fallback.original||m?.description||'',summary,trailer:youtube(m),poster:m?.poster||'',link:'https://www.imdb.com/title/'+id+'/'}
}

const translations=new Map<string,string>()
export async function chinese(text:string,publicCatalog=false){
 if(!text||text.length>1800||/[\u3400-\u9fff]/.test(text))return text
 const cached=translations.get(text)
 if(cached)return cached
 const result=await json<[Array<[string]>]>('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-TW&dt=t&q='+encode(text.slice(0,1800)))
 let zh=Array.isArray(result?.[0])?result[0].map(part=>part?.[0]||'').join(''):''
 if(publicCatalog&&!/[一-鿿]/.test(zh)&&new TextEncoder().encode(text).length<=500){
 const alt=await json<{responseStatus:number,responseData?:{translatedText:string}}>('https://api.mymemory.translated.net/get?langpair=en%7Czh-TW&q='+encode(text))
 if(alt?.responseStatus===200)zh=alt.responseData?.translatedText||''
 }
 if(zh&&/[\u3400-\u9fff]/.test(zh)){
 if(translations.size>=200)translations.clear()
 translations.set(text,zh)
 return zh
 }
 return text
}
async function wikiMovies(term:string):Promise<Movie[]>{
 const wd='https://www.wikidata.org/w/api.php?format=json&'
 const [items,pages]=await Promise.all([
 json<{search:{id:string}[]}>(wd+'action=wbsearchentities&language=zh&limit=8&search='+encode(term)),
 json<{query:{pages:{pageprops?:{wikibase_item:string}}[]}}>('https://zh.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&generator=search&gsrlimit=6&prop=pageprops&ppprop=wikibase_item&gsrsearch='+encode(term+' 電影'))
 ])
 const ids=[...new Set([...(items?.search||[]).map(x=>x.id),...(pages?.query?.pages||[]).map(x=>x.pageprops?.wikibase_item)].filter(Boolean))]
 if(!ids.length)return []
 type Entity={labels:Record<string,{value:string}>,claims:Record<string,{mainsnak:{datavalue?:{value?:string|{time:string}}}}[]>}
 const result=await json<{entities:Record<string,Entity>}>(wd+'action=wbgetentities&props=labels|claims&languages=zh-tw|zh-hant|zh-hk|zh&ids='+ids.join('|'))
 const movies:Movie[]=[]
 for(const x of Object.values(result?.entities||{})){
 const title=['zh-tw','zh-hant','zh-hk','zh'].map(k=>x.labels?.[k]?.value).find(Boolean)
 const id=x.claims?.P345?.[0]?.mainsnak.datavalue?.value
 const date=x.claims?.P577?.[0]?.mainsnak.datavalue?.value
 if(!title||typeof id!=='string'||!/^tt\d+$/.test(id)||!x.claims.P57||!title.includes(term)&&!term.includes(title))continue
 movies.push({title,year:typeof date==='object'?date.time.slice(1,5):'',summary:'',link:'https://www.imdb.com/title/'+id+'/',poster:'https://images.metahub.space/poster/small/'+id+'/img',trailer:''})
 }
 return movies
}
