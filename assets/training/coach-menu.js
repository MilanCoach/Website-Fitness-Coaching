import {e,safe} from '../planner/ui.js';
const active=new WeakMap();
/** Compact, viewport-anchored menu shared by coach pointer and keyboard actions. */
export function coachMenu({anchor,point,title,items}){
 const doc=anchor.ownerDocument,win=doc.defaultView;active.get(doc)?.close();anchor.setAttribute('aria-haspopup','menu');anchor.setAttribute('aria-expanded','true');
 const menu=e('div',{class:'coach-popover-menu',role:'menu','aria-label':title,tabindex:-1},e('div',{class:'coach-popover-title'},title));let closed=false;
 const close=(focus=true)=>{if(closed)return;closed=true;anchor.setAttribute('aria-expanded','false');menu.remove();doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('keydown',keys,true);win.removeEventListener('resize',resize);if(active.get(doc)?.node===menu)active.delete(doc);if(focus&&anchor.isConnected)anchor.focus();};
 const outside=event=>{if(!menu.contains(event.target)&&!anchor.contains(event.target))close(false);},resize=()=>close(false);
 const controls=()=>[...menu.querySelectorAll('button:not(:disabled)')];
 const keys=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}const shortcut=items.find(item=>item&&!item.disabled&&item.key&&((event.metaKey||event.ctrlKey)&&/⌘|Ctrl/.test(item.key)&&item.key.endsWith(event.key.toUpperCase())||event.altKey&&item.key==='Alt '+({ArrowUp:'↑',ArrowDown:'↓'}[event.key]||'?')||item.key==='⌫'&&['Delete','Backspace'].includes(event.key)));if(shortcut){event.preventDefault();event.stopPropagation();[...menu.querySelectorAll('button')][items.filter(Boolean).indexOf(shortcut)]?.click();return;}if(!menu.contains(doc.activeElement)||!['ArrowDown','ArrowUp','Home','End','Tab'].includes(event.key))return;if(event.key==='Tab'){close(false);return;}event.preventDefault();const rows=controls(),at=rows.indexOf(doc.activeElement);rows[event.key==='Home'?0:event.key==='End'?rows.length-1:(at+(event.key==='ArrowDown'?1:-1)+rows.length)%rows.length]?.focus();};
 for(const item of items){if(!item){menu.append(e('hr'));continue;}const row=e('button',{type:'button',role:'menuitem',class:item.danger?'danger':'',disabled:!!item.disabled,onclick:safe(async()=>{close();await item.run();})},e('span',{},item.label),item.key?e('kbd',{},item.key):null);menu.append(row);}
 doc.body.append(menu);const bounds=anchor.getBoundingClientRect(),width=menu.getBoundingClientRect().width,height=menu.getBoundingClientRect().height,x=point?.x??bounds.left,y=point?.y??bounds.bottom+5;
 menu.style.left=Math.max(8,Math.min(x,win.innerWidth-width-8))+'px';menu.style.top=Math.max(8,Math.min(y,win.innerHeight-height-8))+'px';
 doc.addEventListener('pointerdown',outside,true);doc.addEventListener('keydown',keys,true);win.addEventListener('resize',resize);const handle={node:menu,close};active.set(doc,handle);controls()[0]?.focus();return handle;
}
