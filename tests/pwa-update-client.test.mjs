import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {MessageChannel} from 'node:worker_threads';
import {createPWAUpdater} from '../assets/pwa/update.js';

const until=async predicate=>{for(let i=0;i<200;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail('Expected update state was not reached');};
async function fixture(t,{controlled=true,waiting=true}={}){
 const dom=new JSDOM('<!doctype html><html><body><input id="draft"><input type="file"><dialog></dialog></body></html>',{url:'https://app.example/',pretendToBeVisual:true}),win=dom.window;
 win.MessageChannel=MessageChannel;
 const service=new win.EventTarget(),registration=new win.EventTarget(),next={version:2};let safe=true,permit=true,online=true,reloads=0,updates=0,attempts=0,registerOptions;
 Object.defineProperty(win.navigator,'serviceWorker',{value:service});Object.defineProperty(win.navigator,'onLine',{get:()=>online});service.controller=controlled?{version:1}:null;
 function message(type,ports=[]){const event=new win.MessageEvent('message',{data:{type},ports});Object.defineProperty(event,'source',{value:candidate});service.dispatchEvent(event);}
 const candidate=new win.EventTarget();candidate.state='installed';candidate.postMessage=(_request,ports)=>{
  attempts++;const channel=new MessageChannel();
  channel.port1.onmessage=event=>{
   channel.port1.close();
   if(event.data.safe&&permit){registration.waiting=null;service.controller=next;service.dispatchEvent(new win.Event('controllerchange'));}
   else message('MG_UPDATE_RELEASE');
   ports[0].postMessage({activated:event.data.safe&&permit});ports[0].close();
  };
  message('MG_UPDATE_PREPARE',[channel.port2]);
 };
 registration.waiting=waiting?candidate:null;registration.update=async()=>{updates++;};service.register=async(url,options)=>{registerOptions={url,...options};return registration;};
 const updater=createPWAUpdater({win,canReload:()=>safe,idleMs:0,checkMs:100000,retryMs:100000,reload:()=>{reloads++;}});await updater.initialized;
 t.after(()=>{updater.dispose();dom.window.close();});
 return {win,service,registration,candidate,updater,message,set safe(value){safe=value;},set permit(value){permit=value;},set online(value){online=value;},get reloads(){return reloads;},get updates(){return updates;},get attempts(){return attempts;},get registerOptions(){return registerOptions;}};
}

test('registration bypasses the HTTP cache and startup must finish before activation',async t=>{
 const f=await fixture(t);assert.deepEqual(f.registerOptions,{url:'/sw.js',scope:'/',updateViaCache:'none'});
 await f.updater.apply();assert.equal(f.attempts,0);
 f.updater.setReady();await until(()=>f.reloads===1);assert.equal(f.attempts,1);
 f.service.dispatchEvent(new f.win.Event('controllerchange'));await f.updater.apply();assert.equal(f.reloads,1);
});

test('a focused field, an open form, selected files and an application veto each defer the switch',async t=>{
 const f=await fixture(t),input=f.win.document.querySelector('#draft'),dialog=f.win.document.querySelector('dialog'),file=f.win.document.querySelector('input[type=file]');
 input.focus();input.value='Unsent text';f.updater.setReady();await f.updater.apply();assert.equal(f.attempts,0);assert.equal(input.value,'Unsent text');
 input.blur();dialog.open=true;await f.updater.apply();assert.equal(f.attempts,0);
 dialog.open=false;Object.defineProperty(file,'files',{configurable:true,value:[{name:'selected-photo.jpg'}]});await f.updater.apply();assert.equal(f.attempts,0);
 Object.defineProperty(file,'files',{value:[]});f.safe=false;await f.updater.apply();assert.equal(f.attempts,0);
 f.safe=true;await f.updater.apply();await until(()=>f.reloads===1);
});

test('a veto from another window releases the interface and a later attempt can succeed',async t=>{
 const f=await fixture(t);f.permit=false;await f.updater.setReady();assert.equal(f.attempts,1);assert.equal(f.win.document.documentElement.inert,false);
 assert.equal(f.reloads,0);f.permit=true;await f.updater.apply();await until(()=>f.reloads===1);
});

test('an offline app defers checks and immediately checks again on reconnect',async t=>{
 const f=await fixture(t);f.online=false;f.updater.setReady();const before=f.updates;await f.updater.check({force:true});assert.equal(f.updates,before);assert.equal(f.attempts,0);
 f.online=true;f.win.dispatchEvent(new f.win.Event('online'));await until(()=>f.updates>before);await until(()=>f.reloads===1);
});

test('first control never reloads and a later controller change respects a newly busy app',async t=>{
 const f=await fixture(t,{controlled:false,waiting:false});f.updater.setReady();f.service.controller={version:1};f.service.dispatchEvent(new f.win.Event('controllerchange'));await f.updater.apply();assert.equal(f.reloads,0);
 f.safe=false;f.service.controller={version:2};f.service.dispatchEvent(new f.win.Event('controllerchange'));await f.updater.apply();assert.equal(f.reloads,0);
 f.safe=true;await f.updater.apply();assert.equal(f.reloads,1);
});

test('a hidden window checks when it becomes visible and disposed listeners stop checking',async t=>{
 const f=await fixture(t,{waiting:false});Object.defineProperty(f.win.document,'hidden',{configurable:true,value:true});const before=f.updates;await f.updater.check({force:true});assert.equal(f.updates,before);
 Object.defineProperty(f.win.document,'hidden',{value:false});f.win.dispatchEvent(new f.win.Event('online'));await until(()=>f.updates>before);
 f.updater.dispose();const after=f.updates;f.win.dispatchEvent(new f.win.Event('online'));await f.updater.apply();assert.equal(f.updates,after);assert.equal(f.attempts,0);
});

test('the desktop host rechecks its frame before reloading the application',async t=>{
 const f=await fixture(t),frame=f.win.document.createElement('iframe');frame.id='mg-desktop-app';f.win.document.body.append(frame);let frameSafe=false;
 const child=createPWAUpdater({win:frame.contentWindow,ready:true,canReload:()=>frameSafe,idleMs:0,checkMs:100000,retryMs:100000});t.after(()=>child.dispose());
 await f.updater.setReady();assert.equal(f.attempts,0);
 frameSafe=true;await f.updater.apply();await until(()=>f.reloads===1);
});
