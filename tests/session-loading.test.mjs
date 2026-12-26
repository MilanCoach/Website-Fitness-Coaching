import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createReadSession,syncMessage} from '../assets/read-session.js';
import {captureView,restoreView} from '../assets/view-state.js';
import {formDraft,clearSessionDrafts} from '../assets/session-drafts.js';
import {interfaceShell} from '../server/interface-shell.js';
import {interfaceBootstrapSource} from '../assets/interface-loader.js';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const settle=async()=>{for(let n=0;n<80;n++)await Promise.resolve();};
function clock(){const tasks=[];return {tasks,setTimer(fn,delay){const task={fn,delay,active:true};tasks.push(task);return task;},clearTimer(task){if(task)task.active=false;},next(delay){const task=tasks.find(task=>task.active&&task.delay===delay);assert.ok(task,'Scheduled delay '+delay);task.active=false;task.fn();}};}

test('reads coalesce, cache independently of object key order, and return independent copies',async()=>{
 let calls=0,resolve;const cache=createReadSession({transport:async()=>{calls++;return new Promise(done=>resolve=done);}});
 const first=cache.request('day',{date:'2026-12-26',zone:'UTC'}),second=cache.request('day',{zone:'UTC',date:'2026-12-26'});await settle();assert.equal(calls,1);resolve({items:[1]});const a=await first,b=await second;a.items.push(2);assert.deepEqual(b,{items:[1]});assert.deepEqual(await cache.request('day',{date:'2026-12-26',zone:'UTC'}),{items:[1]});assert.equal(calls,1);cache.dispose();
});

test('initial failure gets exactly three spaced retries, then unlimited capped background retries and recovery',async()=>{
 const timer=clock(),pauses=[],statuses=[],recovered=[];let calls=0,fail=true;
 const cache=createReadSession({transport:async()=>{calls++;if(fail)throw new TypeError('Offline');return {ok:true};},sleep:async ms=>pauses.push(ms),setTimer:timer.setTimer,clearTimer:timer.clearTimer,onStatus:value=>statuses.push(value),onRecovered:value=>recovered.push(value)});
 await assert.rejects(cache.request('bootstrap'),/Offline/);assert.equal(calls,4);assert.deepEqual(pauses,[500,1500,3000]);assert.equal(cache.failed(),true);
 for(const delay of [5000,10000,30000,60000,120000,300000,300000,300000]){timer.next(delay);await settle();}
 assert.equal(calls,12);assert.equal(cache.failed(),true);fail=false;timer.next(300000);await settle();assert.equal(calls,13);assert.equal(cache.failed(),false);assert.equal(statuses.at(-1),false);assert.equal(recovered.length,1);assert.deepEqual(await cache.request('bootstrap'),{ok:true});cache.dispose();
});

test('cached data remains usable during failures and a late response from a previous session is ignored',async()=>{
 const timer=clock();let fail=false;
 const cache=createReadSession({transport:async()=>{if(fail)throw new TypeError('Offline');return {value:42};},sleep:async()=>{},setTimer:timer.setTimer,clearTimer:timer.clearTimer});
 await cache.request('training-state');fail=true;cache.invalidate();assert.deepEqual(await cache.request('training-state'),{value:42});await settle();assert.equal(cache.failed(),true);cache.dispose();
 let resolve;const other=createReadSession({transport:()=>new Promise(done=>resolve=done)});const pending=other.request('bootstrap');await settle();other.reset();resolve({private:'previous client'});await assert.rejects(pending,{code:'session_ended'});assert.equal(other.peek('bootstrap'),undefined);other.dispose();
});

test('mutations, authentication and validation failures are never retried',async()=>{
 const timer=clock();let calls=0;const cache=createReadSession({transport:async()=>{calls++;throw Object.assign(new Error('Unavailable'),{status:503});},isRead:action=>action==='bootstrap',sleep:async()=>{},setTimer:timer.setTimer,clearTimer:timer.clearTimer});
 await assert.rejects(cache.request('training-save',{operationId:'same-id'}));assert.equal(calls,1);assert.equal(timer.tasks.length,0);cache.dispose();
 for(const status of [401,403,409,422]){let count=0;const cache=createReadSession({transport:async()=>{count++;throw Object.assign(new Error('Invalid'),{status});},sleep:async()=>{}});await assert.rejects(cache.request('bootstrap'));assert.equal(count,1);assert.equal(cache.failed(),false);cache.dispose();}
});

test('a read invalidated while in flight cannot overwrite the result of a local edit',async()=>{
 let resolve,calls=0;const cache=createReadSession({transport:async()=>{calls++;return calls===1?new Promise(done=>resolve=done):{version:2};}});
 const work=cache.request('bootstrap');await settle();cache.invalidate();resolve({version:1});assert.deepEqual(await work,{version:2});assert.deepEqual(cache.peek('bootstrap'),{version:2});assert.equal(calls,2);cache.dispose();
});

test('a hanging data read has a finite deadline for every attempt',async()=>{
 const timer=clock();let calls=0;const cache=createReadSession({transport:()=>{calls++;return new Promise(()=>{});},timeout:1234,sleep:async()=>{},setTimer:timer.setTimer,clearTimer:timer.clearTimer});
 const work=cache.request('bootstrap');const rejection=assert.rejects(work,{name:'TimeoutError'});await settle();for(let n=0;n<4;n++){timer.next(1234);await settle();}await rejection;assert.equal(calls,4);assert.equal(cache.failed(),true);cache.dispose();
});

test('filter state survives a necessary redraw without replaying editable plan fields',()=>{
 const dom=new JSDOM('<div id="root"><input type="search" aria-label="Search"><select aria-label="Activity filter"><option value="coaching">Coaching</option><option value="all">All</option></select><div data-planner-editing="true"><select><option>Draft</option></select></div><details><summary>More</summary></details></div>');const root=dom.window.document.querySelector('#root');root.scrollTop=240;root.querySelector('input').value='Alex';root.querySelector('select').value='all';root.querySelector('details').open=true;const state=captureView(root);assert.equal(state.fields.length,2);const copy=root.cloneNode(true);root.replaceWith(copy);restoreView(copy,state);assert.equal(copy.scrollTop,240);assert.equal(copy.querySelector('input').value,'Alex');assert.equal(copy.querySelector('select').value,'all');assert.equal(copy.querySelector('details').open,true);dom.window.close();
});

test('cancelled forms restore their actual controller values and remain isolated by client',()=>{
 clearSessionDrafts();const dom=new JSDOM('<label>Note<textarea></textarea></label><input type="password" value="secret"><input type="file">');const root=dom.window.document.body;let current='';root.querySelector('textarea').addEventListener('input',event=>current=event.target.value);const draft=formDraft(root,'client-a');root.querySelector('textarea').value='Unfinished note';draft.remember();root.querySelector('textarea').value='';draft.restore();assert.equal(current,'Unfinished note');root.querySelector('textarea').value='';formDraft(root,'client-b').restore();assert.equal(root.querySelector('textarea').value,'');draft.clear();root.querySelector('textarea').value='';draft.restore();assert.equal(root.querySelector('textarea').value,'');clearSessionDrafts();dom.window.close();
});

test('the independent bootstrap is permitted by its exact CSP hash without allowing arbitrary inline scripts',async()=>{
 const source=new Response('<html><head><script type="module" src="/assets/pwa/entry.js"></script></head></html>');const {html,csp}=await interfaceShell(source,"script-src 'self'; style-src 'self'; frame-ancestors 'self'");const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];const hash=createHash('sha256').update(script).digest('base64');assert.ok(csp.includes("'sha256-"+hash+"'"));assert.ok(!csp.includes('unsafe-inline'));assert.match(script,/attempt<=5/);assert.match(script,/Ferme l’application, puis ouvre-la à nouveau\./);assert.match(csp,/frame-ancestors 'self'/);
});

test('six failed interface loads show only the translated close-and-open instruction and no button',async()=>{
 const dom=new JSDOM('<!doctype html><html lang="fr"><body><div>Broken interface</div></body></html>',{url:'https://coaching.example',runScripts:'outside-only'});await new Promise(done=>dom.window.document.addEventListener('DOMContentLoaded',done,{once:true}));
 let attempts=0;dom.window.loadModule=async()=>{attempts++;throw new Error('Missing module');};const script=new vm.Script('('+interfaceBootstrapSource+')('+JSON.stringify('/interface.js')+',{loadModule:window.loadModule})');
 dom.window.setTimeout=(fn,ms)=>{queueMicrotask(fn);return ms;};dom.window.clearTimeout=()=>{};
 await script.runInContext(dom.getInternalVMContext());assert.equal(attempts,6);assert.equal(dom.window.document.body.textContent,'Ferme l’application, puis ouvre-la à nouveau.');assert.equal(dom.window.document.querySelectorAll('button').length,0);dom.window.close();
});

test('sync failure copy exists in all four app languages',()=>{for(const language of ['en','de','fr','sr']){assert.ok(syncMessage(language));if(language!=='en')assert.notEqual(syncMessage(language),syncMessage('en'));}});

test('interface initialization also gets five spaced retries without importing a successful module again',async()=>{
 const dom=new JSDOM('<!doctype html><html lang="fr"><body></body></html>',{url:'https://coaching.example',runScripts:'outside-only'});await new Promise(done=>dom.window.document.addEventListener('DOMContentLoaded',done,{once:true}));let loads=0,starts=0;const pauses=[];
 dom.window.loadModule=async()=>{loads++;return {startInterface:async()=>{starts++;if(starts<6)throw new Error('Interface not ready');}};};
 dom.window.setTimeout=(fn,ms)=>{if(ms!==8000||starts===5){pauses.push(ms);queueMicrotask(fn);}return ms;};dom.window.clearTimeout=()=>{};
 const script=new vm.Script('('+interfaceBootstrapSource+')('+JSON.stringify('/interface.js')+',{loadModule:window.loadModule})');await script.runInContext(dom.getInternalVMContext());assert.equal(loads,1);assert.equal(starts,6);assert.deepEqual(pauses,[500,1000,2000,4000,8000]);assert.equal(dom.window.document.querySelector('[role=alert]'),null);dom.window.close();
});
