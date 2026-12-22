import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {bindMainTabShortcuts,mainTabShortcutIndex} from '../assets/admin/shortcuts.js';
import {destinations} from '../assets/admin/workspace-data.js';

test('Option numbers use physical keys, including macOS symbols and overflow tabs',()=>{
 assert.equal(mainTabShortcutIndex({altKey:true,code:'Digit1',key:'¡'}),0);
 assert.equal(mainTabShortcutIndex({altKey:true,code:'Digit0',key:'≠'}),9);
 assert.equal(mainTabShortcutIndex({altKey:true,shiftKey:true,code:'Digit1',key:'⁄'}),10);
 for(const change of [{ctrlKey:true},{metaKey:true},{isComposing:true},{repeat:true},{defaultPrevented:true},{getModifierState:()=>true}])assert.equal(mainTabShortcutIndex({altKey:true,code:'Digit2',...change}),-1);
 assert.equal(mainTabShortcutIndex({altKey:false,code:'Digit1'}),-1);
});

test('dashboard shortcuts follow visible order, retain normal click handling, protect editors and dispose cleanly',()=>{
 const dom=new JSDOM('<nav></nav><input><textarea></textarea><select><option>One</option></select><div contenteditable="true"><span>Edit</span></div><dialog></dialog>');
 const {document,KeyboardEvent}=dom.window,selected=[],nav=document.querySelector('nav');
 for(const [view,label]of [...destinations,['settings','Settings']]){
  const button=document.createElement('button');button.textContent=label;button.addEventListener('click',()=>selected.push(view));nav.append(button);
 }
 const tabs=()=>[...nav.children],binding=bindMainTabShortcuts({document,tabs,mac:true});
 const press=(target,code,extra={})=>{const event=new KeyboardEvent('keydown',{altKey:true,code,key:'¡',bubbles:true,cancelable:true,...extra});target.dispatchEvent(event);return event;};
 assert.equal(press(document,'Digit2').defaultPrevented,true);assert.equal(selected.at(-1),'inbox');
 press(document,'Digit0');assert.equal(selected.at(-1),'payments');
 press(document,'Digit1',{shiftKey:true});assert.equal(selected.at(-1),'referrals');
 press(document,'Digit2',{shiftKey:true});assert.equal(selected.at(-1),'settings');
 assert.equal(tabs()[10].getAttribute('aria-keyshortcuts'),'Alt+Shift+1');assert.match(tabs()[10].title,/Option \+ Shift \+ 1/);
 const before=selected.length;
 for(const target of document.querySelectorAll('input,textarea,select,[contenteditable] span'))assert.equal(press(target,'Digit1').defaultPrevented,false);
 document.querySelector('input').focus();press(document,'Digit1');document.activeElement.blur();
 const dialog=document.querySelector('dialog');dialog.setAttribute('open','');press(document,'Digit1');dialog.removeAttribute('open');
 tabs()[0].disabled=true;press(document,'Digit1');tabs()[0].disabled=false;
 assert.equal(press(document,'Digit9',{shiftKey:true}).defaultPrevented,false);
 assert.equal(selected.length,before);
 binding.dispose();press(document,'Digit1');assert.equal(selected.length,before);dom.window.close();
});

test('Firefox on macOS reports Option as AltGraph and still opens every dashboard tab',()=>{
 const dom=new JSDOM('<nav></nav><input>');
 const {document,KeyboardEvent}=dom.window,selected=[],nav=document.querySelector('nav');
 Object.defineProperty(dom.window.navigator,'platform',{value:'MacIntel'});
 const entries=[...destinations,['settings','Settings']];
 for(const [view,label]of entries){
  const button=document.createElement('button');button.textContent=label;button.addEventListener('click',()=>selected.push(view));nav.append(button);
 }
 const tabs=()=>[...nav.children],binding=bindMainTabShortcuts({document,tabs});
 try{
  const press=(target,index)=>{
   const number=(index%10+1)%10;
   const event=new KeyboardEvent('keydown',{altKey:true,modifierAltGraph:true,code:'Digit'+number,key:index>=10?'⁄':'¢',shiftKey:index>=10,bubbles:true,cancelable:true});
   assert.equal(event.getModifierState('AltGraph'),true);
   assert.equal(event.ctrlKey,false);
   target.dispatchEvent(event);return event;
  };
  // Start with the reported Option+4 failure, then cover the entire mapping.
  for(const index of [3,...entries.keys()]){
   assert.equal(press(document,index).defaultPrevented,true,entries[index][1]);
   assert.equal(selected.at(-1),entries[index][0]);
  }
  assert.match(tabs()[3].title,/Option \+ 4/);
  const count=selected.length;
  assert.equal(press(document.querySelector('input'),3).defaultPrevented,false);
  assert.equal(selected.length,count);
 } finally {binding.dispose();dom.window.close();}
});
