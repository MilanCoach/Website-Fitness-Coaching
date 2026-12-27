import {e} from '../planner/ui.js';
import {designText} from './design-copy.js';

/** Displacement, rather than velocity or starting position, determines deletion. */
export const swipeCommitted=(displacement,width)=>width>0&&displacement>=width*.30;
export function undoNotice(language,restore){
 document.querySelector('.training-undo-notice')?.remove();
 const box=e('div',{class:'training-undo-notice training-strong',role:'status'},e('span',{},designText('deleted',language))),button=e('button',{type:'button'},designText('undo',language));
 let used=false;button.onclick=async()=>{if(used)return;used=true;button.disabled=true;try{await restore();box.remove();}catch(error){used=false;button.disabled=false;box.querySelector('span').textContent=error.message;}};box.append(button);(document.querySelector('dialog.training-workout-sheet[open]')||document.body).append(box);const timer=setTimeout(()=>box.remove(),8000);timer.unref?.();
}
export function swipeDelete(surface,{remove,language='en',widthElement=null}={}){
 if(surface.dataset.swipeBound)return;surface.dataset.swipeBound='true';
 const frame=e('div',{class:'training-swipe-frame'}),back=e('div',{class:'training-swipe-delete','aria-hidden':'true'},designText('releaseDelete',language));surface.before(frame);frame.append(back,surface);surface.classList.add('training-swipe-surface');
 let start=null,swiping=false,field=null,suppressUntil=0,removing=false;
 const width=()=>widthElement?.clientWidth||surface.closest('.training-sheet-scroll,.portal-content,.planner-dialog')?.clientWidth||frame.clientWidth;
 const reset=()=>{surface.style.transition='transform 180ms ease';surface.style.transform='';frame.classList.remove('training-swipe-active','training-swipe-armed');start=null;swiping=false;};
 surface.addEventListener('pointerdown',event=>{if(event.button!==0||removing)return;start={x:event.clientX,y:event.clientY};swiping=false;field=event.target.closest('input,textarea');surface.style.transition='none';if(field){event.preventDefault();surface.setPointerCapture?.(event.pointerId);}event.stopPropagation();});
 surface.addEventListener('dragstart',event=>event.preventDefault());
 surface.addEventListener('pointermove',event=>{if(!start)return;const dx=event.clientX-start.x,dy=event.clientY-start.y;if(!swiping&&Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){reset();return;}if(!swiping&&dx< -12&&Math.abs(dx)>Math.abs(dy)*1.25){swiping=true;surface.setPointerCapture?.(event.pointerId);}if(!swiping)return;event.preventDefault();event.stopPropagation();const amount=Math.max(0,-dx);frame.classList.add('training-swipe-active');frame.classList.toggle('training-swipe-armed',swipeCommitted(amount,width()));surface.style.transform='translateX(-'+Math.min(amount,frame.clientWidth)+'px)';});
 surface.addEventListener('pointerup',async event=>{if(!start)return;const commit=swiping&&swipeCommitted(start.x-event.clientX,width()),moved=swiping;if(moved){event.preventDefault();event.stopPropagation();suppressUntil=Date.now()+500;}if(commit){removing=true;surface.style.transition='transform 160ms ease';surface.style.transform='translateX(-'+frame.clientWidth+'px)';setTimeout(async()=>{try{await remove();}catch(error){reset();surface.dispatchEvent(new CustomEvent('training-gesture-error',{bubbles:true,detail:error}));}finally{removing=false;}},160);}else{reset();if(!moved&&field){field.focus({preventScroll:true});field.select?.();}}start=null;field=null;});
 surface.addEventListener('pointercancel',reset);surface.addEventListener('touchmove',event=>{if(swiping)event.preventDefault();},{passive:false});surface.addEventListener('click',event=>{if(Date.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
 return frame;
}

/** Mouse dragging and touch holding share the same drop semantics. */
export function pointerReorder(root,{selector,describe,onDrop,onFolderMove}={}){
 let start=null,target=null,ghost=null,timer=null,suppressUntil=0;
 const clear=()=>{clearTimeout(timer);ghost?.remove();ghost=null;target?.classList.remove('training-dragging');root.querySelectorAll('.training-drop-target').forEach(node=>node.classList.remove('training-drop-target'));start=null;target=null;};
 const begin=event=>{if(!target)return;ghost=e('div',{class:'training-drag-preview training-strong'},describe(target));document.body.append(ghost);ghost.style.left=event.clientX-70+'px';ghost.style.top=event.clientY-30+'px';target.classList.add('training-dragging');target.setPointerCapture?.(event.pointerId);};
 root.addEventListener('pointerdown',event=>{if(event.button!==0||event.target.closest('[data-template-menu],[data-folder-menu],[data-swipe-bound]'))return;target=event.target.closest(selector);if(!target||!root.contains(target))return;start={x:event.clientX,y:event.clientY,type:event.pointerType,id:event.pointerId};if(event.pointerType!=='mouse')timer=setTimeout(()=>{if(start)begin(event);},430);});
 root.addEventListener('pointermove',event=>{if(!start)return;const distance=Math.abs(event.clientX-start.x)+Math.abs(event.clientY-start.y);if(!ghost){if(start.type==='mouse'&&distance>7)begin(event);else if(start.type!=='mouse'&&distance>12){clear();return;}}if(!ghost)return;event.preventDefault();ghost.style.left=event.clientX-70+'px';ghost.style.top=event.clientY-30+'px';root.querySelectorAll('.training-drop-target').forEach(node=>node.classList.remove('training-drop-target'));const zone=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-folder-id]');zone?.classList.add('training-drop-target');const scroll=root.closest('#portal')||root.closest('.portal-content,.client-portal')||root.parentElement,r=scroll.getBoundingClientRect();if(event.clientY>Math.min(r.bottom,scroll.querySelector('.portal-nav')?.getBoundingClientRect().top||r.bottom)-45)scroll.scrollTop+=14;if(event.clientY<r.top+45)scroll.scrollTop-=14;},{passive:false});
 root.addEventListener('pointerup',async event=>{if(!start)return;const from=target,zone=ghost?document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-folder-id]'):null,dragged=!!ghost;if(dragged){suppressUntil=Date.now()+500;event.preventDefault();event.stopPropagation();}clear();if(dragged&&zone){try{if(from.dataset.folderDrag)await onFolderMove(from.dataset.folderDrag,zone.dataset.folderId);else await onDrop(from.dataset.templateId,from.dataset.templateKind,zone.dataset.folderId);}catch(error){root.dispatchEvent(new CustomEvent('training-gesture-error',{bubbles:true,detail:error}));}}});
 root.addEventListener('pointercancel',clear);root.addEventListener('touchmove',event=>{if(ghost)event.preventDefault();},{passive:false});root.addEventListener('click',event=>{if(Date.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
}
