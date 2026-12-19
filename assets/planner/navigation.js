// Keep a single cover alive while the user changes their destination.
// Rendering is serial: an older response cannot overwrite the last chosen tab.
export function tabNavigation({cover,show,current,onError=()=>{},motion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches}={}){
 let requested=null,running=null,animation=null,phase='idle',cancelled=false;
 const nextFrame=()=>new Promise(resolve=>(window.requestAnimationFrame||setTimeout)(resolve));
 async function fade(opacity,duration){
  phase=opacity?'in':'out';cover.hidden=false;
  const start=Number(window.getComputedStyle(cover).opacity);
  cover.style.opacity=String(start);animation?.cancel();
  if(motion()||!cover.animate){cover.style.opacity=String(opacity);return;}
  const active=cover.animate([{opacity:start},{opacity}],{duration:duration*Math.abs(opacity-start),easing:opacity?'ease-out':'ease-in-out',fill:'forwards'});animation=active;
  try{await active.finished;if(animation===active){cover.style.opacity=String(opacity);active.cancel();animation=null;}}catch{/* A new tab smoothly reverses an outgoing fade. */}
 }
 async function drain(){
  try{
   while(requested!==null&&!cancelled){
    await fade(1,320);
    do{
     const next=requested;requested=null;phase='render';
     try{if(next!==current())await show(next);}catch(error){onError(error);}
    }while(requested!==null&&!cancelled);
    if(cancelled)break;
    // Let the new screen paint under the fully opaque cover before revealing it.
    if(cover.animate&&!motion()){await nextFrame();await nextFrame();}
    if(requested!==null)continue;
    await fade(0,700);
   }
  }finally{
   animation?.cancel();animation=null;cover.style.opacity='0';cover.hidden=true;phase='idle';running=null;
  }
 }
 function go(next){
  if(cancelled||next===(requested??current())&&phase==='idle')return running||Promise.resolve();
  requested=next;
  if(phase==='out'){
   // Freeze at the current opacity; drain() will fade back from that exact value.
   cover.style.opacity=window.getComputedStyle(cover).opacity;animation?.cancel();animation=null;
  }
  running??=drain();return running;
 }
 return {go,destination:()=>requested??current(),busy:()=>!!running,cancel(){cancelled=true;requested=null;animation?.cancel();cover.hidden=true;}};
}

export function tabSwipes({target=document,tabs,current,navigate,enabled=()=>true}={}){
 let start=null;
 const blocked=node=>!(node instanceof Element)||!!node.closest('input,textarea,select,a,dialog,summary,[contenteditable=true],[data-no-tab-swipe],.planner-tabs,.training-reordering,.meals-reordering')||!!node.closest('button')&&!node.closest('.portal-nav');
 function begin(event){
  start=null;if(!enabled()||event.touches.length!==1||document.querySelector('dialog[open]')||blocked(event.target)||!event.target.closest('#portal'))return;
  const point=event.touches[0];if(point.clientX<24||point.clientX>window.innerWidth-24)return;
  for(let node=event.target;node&&node!==target;node=node.parentElement)if(node.scrollWidth>node.clientWidth+1&&/auto|scroll/.test(getComputedStyle(node).overflowX))return;
  start={x:point.clientX,y:point.clientY,id:point.identifier};
 }
 function move(event){if(!start||event.touches.length!==1){start=null;return;}const point=event.touches[0],x=Math.abs(point.clientX-start.x),y=Math.abs(point.clientY-start.y);if(y>18&&y>x)start=null;}
 function end(event){
  const from=start;start=null;if(!from||!enabled())return;
  const point=[...event.changedTouches].find(point=>point.identifier===from.id);if(!point)return;
  const x=point.clientX-from.x,y=point.clientY-from.y,index=tabs.indexOf(current());
  if(Math.abs(x)<70||Math.abs(x)<Math.abs(y)*1.6||index<0)return;
  const next=tabs[index+(x<0?1:-1)];if(next)void navigate(next);
 }
 const reset=()=>{start=null;};
 target.addEventListener('touchstart',begin,{passive:true});target.addEventListener('touchmove',move,{passive:true});target.addEventListener('touchend',end,{passive:true});target.addEventListener('touchcancel',reset,{passive:true});
 return ()=>{target.removeEventListener('touchstart',begin);target.removeEventListener('touchmove',move);target.removeEventListener('touchend',end);target.removeEventListener('touchcancel',reset);};
}
