// Long press activates a compact reorder mode. Normal taps still open meals.
export function mealReordering(container,{meals,changed,render}){
 let timer,active=null,startY=0,startX=0,before=null,opened=[];
 const cancelTimer=()=>{clearTimeout(timer);timer=null;};
 const cleanup=()=>{cancelTimer();container.classList.remove('meals-reordering');for(const card of container.children){card.classList.remove('meal-dragging','meal-drop-before','meal-drop-after');card.open=opened.includes(card.dataset.mealId);}active=null;};
 container.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.target.closest('.meal-menu'))return;
  const heading=event.target.closest('summary');if(!heading||!container.contains(heading))return;
  const card=heading.closest('[data-meal-id]');startY=event.clientY;startX=event.clientX;
  timer=setTimeout(()=>{if(!card.isConnected)return;active=card;opened=[...container.children].filter(row=>row.open).map(row=>row.dataset.mealId);container.classList.add('meals-reordering');for(const row of container.children)row.open=false;card.classList.add('meal-dragging');container.setPointerCapture?.(event.pointerId);before=card.nextElementSibling;},450);
 });
 container.addEventListener('pointermove',event=>{
  if(!active){if(Math.abs(event.clientY-startY)>8||Math.abs(event.clientX-startX)>8)cancelTimer();return;}
  event.preventDefault();const rows=[...container.children].filter(row=>row!==active);before=rows.find(row=>{const box=row.getBoundingClientRect();return event.clientY<box.top+box.height/2;})||null;
  for(const row of container.children)row.classList.remove('meal-drop-before','meal-drop-after');if(before)before.classList.add('meal-drop-before');else rows.at(-1)?.classList.add('meal-drop-after');
 },{passive:false});
 container.addEventListener('pointerup',event=>{
  cancelTimer();if(!active)return;event.preventDefault();
  // Suppress the synthetic click following a hold, including a rename button click.
  container.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();},{once:true,capture:true});
  const values=meals(),from=values.findIndex(row=>row.id===active.dataset.mealId),item=values[from],beforeId=before?.dataset.mealId;values.splice(from,1);const to=beforeId?values.findIndex(row=>row.id===beforeId):values.length;values.splice(to<0?values.length:to,0,item);const restored=[...opened];cleanup();changed();render(restored);
 });
 container.addEventListener('pointercancel',()=>{if(active)cleanup();else cancelTimer();});
 container.addEventListener('lostpointercapture',()=>{if(active)cleanup();});
}
