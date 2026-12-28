import {useLayoutEffect,useRef} from 'react'
export const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const ease='cubic-bezier(.2,.8,.2,1)'
type Spot={x:number,y:number}

// Tiles glide to their new place when the order changes. New tiles fade in.
// Positions come from offsetLeft/Top, so running animations never skew them.
export function useFlip(view:string){
 const wall=useRef<HTMLDivElement>(null),before=useRef({view:'',width:0,spots:new Map<string,Spot>()})
 useLayoutEffect(()=>{
  const el=wall.current
  if(!el){before.current={view:'',width:0,spots:new Map()};return}
  const old=before.current,width=el.clientWidth,same=old.view===view,spots=new Map<string,Spot>(),still=calm()
  let fresh=0
  for(const tile of el.children as Iterable<HTMLElement>){
   const id=tile.dataset.id
   if(!id)continue
   const spot={x:tile.offsetLeft,y:tile.offsetTop},was=same?old.spots.get(id):undefined
   spots.set(id,spot)
   if(still)continue
   if(!was){
    tile.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:380,delay:Math.min(fresh++,10)*26,easing:ease,fill:'backwards'})
   }else if(old.width===width&&(was.x!==spot.x||was.y!==spot.y)){
    const now=new DOMMatrix(getComputedStyle(tile).transform)
    tile.getAnimations().forEach(a=>a.cancel())
    tile.animate([{transform:`translate(${was.x-spot.x+now.e}px,${was.y-spot.y+now.f}px)`},{transform:'none'}],{duration:460,easing:ease})
   }
  }
  before.current={view,width,spots}
 })
 return wall
}

// One underline that slides between the tabs.
export function TabLine({at}:{at:string}){
 const line=useRef<HTMLSpanElement>(null)
 useLayoutEffect(()=>{
  const el=line.current,tabs=el?.parentElement
  if(!el||!tabs)return
  const place=()=>{
   const tab=tabs.querySelector<HTMLElement>('.active')
   if(tab)el.style.transform=`translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth/100})`
  }
  place()
  const frame=requestAnimationFrame(()=>{el.dataset.on='1'})
  const watch=new ResizeObserver(place)
  watch.observe(tabs)
  for(const tab of tabs.querySelectorAll('button'))watch.observe(tab)
  return()=>{cancelAnimationFrame(frame);watch.disconnect()}
 },[at])
 return <span className="tab-line" ref={line} aria-hidden="true"/>
}
