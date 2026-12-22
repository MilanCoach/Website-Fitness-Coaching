// Option changes event.key on macOS, so use the physical number key instead.
export function mainTabShortcutIndex(event,{mac=false}={}) {
 // Firefox also reports macOS Option as AltGraph; it is a valid shortcut here.
 if(!event.altKey||event.ctrlKey||event.metaKey||event.defaultPrevented||event.repeat||event.isComposing||(!mac&&event.getModifierState?.('AltGraph')))return -1;
 const match=/^Digit([0-9])$/.exec(event.code||'')||(!event.code&&/^([0-9])$/.exec(event.key||''));
 if(!match)return -1;
 const digit=Number(match[1]),position=digit===0?9:digit-1;
 return position+(event.shiftKey?10:0);
}

export function mainTabShortcut(index,{mac=false}={}) {
 const shifted=index>=10,number=(index%10+1)%10;
 return {aria:'Alt+'+(shifted?'Shift+':'')+number,label:(mac?'Option':'Alt')+' + '+(shifted?'Shift + ':'')+number};
}

export function bindMainTabShortcuts({document,tabs,mac=/Mac|iPhone|iPad/.test(document.defaultView?.navigator?.platform||globalThis.navigator?.platform||'')}) {
 const editing=element=>element?.closest?.('input,textarea,select,[role="textbox"],[role="combobox"],[role="spinbutton"],[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]');
 function keydown(event) {
  const index=mainTabShortcutIndex(event,{mac});
  if(index<0||editing(event.target)||editing(document.activeElement)||document.querySelector('dialog[open],[aria-modal="true"]:not([hidden])'))return;
  const target=tabs()[index];
  if(!target||target.disabled||target.hidden||target.getAttribute('aria-disabled')==='true')return;
  event.preventDefault();
  target.click();
 }
 function refresh() {
  tabs().forEach((tab,index)=>{
   if(!tab||index>=20)return;
   const shortcut=mainTabShortcut(index,{mac});
   tab.setAttribute('aria-keyshortcuts',shortcut.aria);
   const label=tab.getAttribute('aria-label')||tab.textContent.trim();
   tab.title=label+' · '+shortcut.label;
  });
 }
 document.addEventListener('keydown',keydown);
 refresh();
 return {refresh,dispose(){document.removeEventListener('keydown',keydown);}};
}
