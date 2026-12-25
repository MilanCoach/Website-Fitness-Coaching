import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {e,safe} from './ui.js';
import {icon} from './icons.js';
let current=null,serial=0;
export const dismissHomeMenu=()=>current?.close();
export function openHomeMenu({anchor,items,focus=true}){
 if(!anchor)return null;
 if(current?.anchor===anchor){current.close();return null;}dismissHomeMenu();
 const node=e('div',{class:'planner home-context-menu',role:'menu',id:'home-menu-'+(++serial),'data-guide':'home-menu-popup','aria-label':anchor.getAttribute('aria-label')||_mgText("Home menu")});
 if(typeof node.showPopover==='function')node.setAttribute('popover','manual');
 const controls=[];
 for(const item of items){
  if(item.separator){node.append(e('hr',{role:'separator'}));continue;}
  const control=e('button',{type:'button',role:'menuitem','data-menu-item':item.id,onclick:safe(async()=>{close();await item.onSelect();})},icon(item.icon),e('span',{},item.label));controls.push(control);node.append(control);
 }
 document.body.append(node);anchor.setAttribute('aria-haspopup','menu');anchor.setAttribute('aria-controls',node.id);anchor.setAttribute('aria-expanded','true');
 function position(){
  if(!anchor.isConnected){close();return;}
  const r=anchor.getBoundingClientRect(),viewport=window.visualViewport,left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0,width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
  const w=Math.min(244,width-24),h=node.getBoundingClientRect().height||260;
  Object.assign(node.style,{width:w+'px',left:Math.max(left+12,Math.min(left+width-w-12,r.right-w))+'px',top:Math.max(top+8,Math.min(top+height-h-12,r.bottom+7))+'px'});
 }
 function close({returnFocus=false}={}){
  if(current?.node!==node)return;current=null;document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true);window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);window.visualViewport?.removeEventListener('resize',position);
  try{node.hidePopover?.();}catch{}node.remove();anchor.setAttribute('aria-expanded','false');if(returnFocus&&anchor.isConnected)anchor.focus({preventScroll:true});
 }
 function outside(event){if(!node.contains(event.target)&&!anchor.contains(event.target)&&!event.target.closest('.app-guide-card,[data-guide-review]'))close();}
 function keys(event){
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close({returnFocus:true});return;}
  if(event.key==='Tab'){close();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();const at=controls.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?controls.length-1:(at+(event.key==='ArrowDown'?1:-1)+controls.length)%controls.length;controls[next]?.focus({preventScroll:true});
 }
 current={node,anchor,close};try{node.showPopover?.();}catch{}position();
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true);window.addEventListener('resize',position);document.addEventListener('scroll',position,true);window.visualViewport?.addEventListener('resize',position);
 if(focus)controls[0]?.focus({preventScroll:true});return current;
}
