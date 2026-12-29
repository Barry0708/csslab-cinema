import {useLayoutEffect,useRef} from 'react'
import type {CSSProperties} from 'react'
export const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const spring='cubic-bezier(.25,1.5,.4,1)'
const order=['vote','duel','history','club']
type Spot={x:number,y:number}

// Tiles glide to their new place when the order changes. New tiles fade in.
// Positions come from offsetLeft/Top, so running animations never skew them.
export function useFlip(view:string){
 const wall=useRef<HTMLDivElement>(null),before=useRef({view:'',width:0,spots:new Map<string,Spot>()})
 useLayoutEffect(()=>{
  const el=wall.current
  if(!el){before.current={view:'',width:0,spots:new Map()};return}
  const old=before.current,width=el.clientWidth,same=old.view===view,spots=new Map<string,Spot>(),still=calm()
  const way=old.view?Math.sign(order.indexOf(view)-order.indexOf(old.view)):0
  let fresh=0
  for(const tile of el.children as Iterable<HTMLElement>){
   const id=tile.dataset.id
   if(!id)continue
   const spot={x:tile.offsetLeft,y:tile.offsetTop},was=same?old.spots.get(id):undefined
   spots.set(id,spot)
   if(still)continue
   if(!was){
    // Duel posters charge in from both sides; other tabs sweep in the way you moved.
    const n=fresh++,from=view==='duel'?`translateX(${n%2?120:-120}px) rotate(${n%2?9:-9}deg)`:way?`translateX(${way*90}px) rotate(${way*3}deg)`:'translateY(46px) scale(.9)'
    tile.animate([{opacity:0,transform:from},{opacity:1,offset:.45},{opacity:1,transform:'none'}],{duration:620,delay:Math.min(n,10)*45,easing:spring,fill:'backwards'})
   }else if(old.width===width&&(was.x!==spot.x||was.y!==spot.y)){
    const now=new DOMMatrix(getComputedStyle(tile).transform)
    tile.getAnimations().forEach(a=>a.cancel())
    tile.animate([{transform:`translate(${was.x-spot.x+now.e}px,${was.y-spot.y+now.f}px)`},{transform:'none'}],{duration:640,easing:spring})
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

// The vote count jumps when it changes.
export function Count({n}:{n:number}){
 const el=useRef<HTMLElement>(null),last=useRef(n)
 useLayoutEffect(()=>{
  if(last.current!==n&&!calm()){
   const up=n>last.current?-1:1
   el.current?.animate([{transform:'none'},{transform:`translateY(${up*9}px) scale(1.35)`,offset:.35},{transform:'none'}],{duration:480,easing:'ease-out'})
  }
  last.current=n
 },[n])
 return <b ref={el}>{n} 票</b>
}

// Characters land one after another. Screen readers get the whole title.
export function Headline({text}:{text:string}){
 return <h1 aria-label={text} key={text}>{[...text].map((c,i)=><i key={i} aria-hidden="true" style={{'--i':i} as CSSProperties}>{c}</i>)}</h1>
}

// Embers fly out of an element, then remove themselves.
export function sparks(from:HTMLElement,count:number,corner=false){
 if(calm())return
 const box=from.getBoundingClientRect(),wide=corner?0:box.width*.8
 for(let i=0;i<count;i++){
  const dot=document.createElement('span'),size=4+Math.random()*5
  dot.className='spark'
  dot.style.cssText=`left:${(corner?box.right-24:box.left+box.width/2)+(Math.random()-.5)*wide}px;top:${corner?box.top+24:box.top+box.height/2}px;width:${size}px;height:${size}px`
  document.body.append(dot)
  const angle=Math.random()*Math.PI*2,reach=38+Math.random()*62,x=Math.cos(angle)*reach,y=Math.sin(angle)*reach-24
  dot.animate([{transform:'scale(1)',opacity:1},{transform:`translate(${x}px,${y}px) scale(.9)`,opacity:1,offset:.45},{transform:`translate(${x*1.25}px,${y+46}px) scale(0)`,opacity:0}],{duration:620+Math.random()*320,easing:'cubic-bezier(.15,.7,.4,1)'}).onfinish=()=>dot.remove()
 }
}

export function hop(el:HTMLElement,burst=false){
 if(calm())return
 el.animate([{transform:'scale(1)'},{transform:'scale(.93)',offset:.2},{transform:'scale(1.045)',offset:.55},{transform:'scale(1)'}],{duration:440,easing:'ease-out'})
 if(burst)sparks(el,12,true)
}

// Dialogs grow out of the spot that was just pressed.
let press={x:0,y:0,at:-1e4}
addEventListener('pointerdown',e=>{press={x:e.clientX,y:e.clientY,at:e.timeStamp}},{capture:true,passive:true})
export function grow(el:HTMLElement|null){
 if(!el||performance.now()-press.at>600)return
 el.style.setProperty('--ox',(press.x-innerWidth/2)*.6+'px')
 el.style.setProperty('--oy',(press.y-innerHeight/2)*.6+'px')
}
