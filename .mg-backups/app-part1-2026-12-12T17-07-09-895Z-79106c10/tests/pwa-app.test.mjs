import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {PrivateVault,localRecord} from '../assets/pwa/vault.js';
import {createPWA} from '../assets/pwa/app.js';
import {b64,bytes,random} from '../assets/pwa/crypto.js';
import {normalisePlan,emptyPlan} from '../assets/planner/model.js';
import {pwaFixture,origin} from './pwa-fixture.mjs';

async function until(predicate){for(let i=0;i<1000;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,1));}assert.fail('Expected app state was not reached');}
test('the app unlocks and edits without network requests, conceals on background, then syncs through the authorized device',async()=>{
 await localRecord.clear();const f=await pwaFixture(),registered=await f.register(),prf=crypto.getRandomValues(new Uint8Array(32)),salt=random(),dateNow=Date.now;let online=false,controller,serverUnavailable=false;
 const dom=new JSDOM('<!doctype html><html><body><main id="portal"></main></body></html>',{url:origin});for(const name of ['window','document','Node','location','Event','CustomEvent','history'])globalThis[name]=dom.window[name];
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{get onLine(){return online;},userAgent:'Test browser',credentials:{get:async options=>{assert.equal(options.publicKey.userVerification,'required');const json=await f.assertion(b64(options.publicKey.challenge));return {id:json.id,rawId:bytes(json.rawId).buffer,type:json.type,authenticatorAttachment:'platform',response:Object.fromEntries(Object.entries(json.response).map(([k,v])=>[k,v?bytes(v).buffer:null])),getClientExtensionResults:()=>({prf:{results:{first:prf.slice().buffer}}})};}}}});
 Date.now=()=>f.now;
 try{
  const plan=normalisePlan({...emptyPlan(),title:'Offline nutrition'}),publication=await f.planner.store.publish(f.env,{clientId:'client-a',plan,requestId:random()},'Coach',origin),version=publication.version;
  const vault=new PrivateVault();await vault.prepare({credentialId:f.credentialId,prf:prf.slice(),authorization:registered,signingPrivateKey:await crypto.subtle.exportKey('jwk',f.deviceKeys.privateKey),label:'Phone',testChallenge:registered.testChallenge,id:f.installationId,salt});await vault.restore(prf);await vault.enable(await f.assertion(registered.testChallenge));
  await vault.remember('bootstrap',{}, {profile:{clientId:'client-a',name:'Private Client'},current:{nutrition:version,training:null},versions:[version],templates:[],checkins:[],personalPlan:null});vault.lock();
  const calls=[],root=document.querySelector('#portal');
  controller=createPWA({root,transport:async(action,body)=>{calls.push(action);assert.ok(online,'No API requests are allowed during the offline test');if(serverUnavailable)throw Object.assign(new Error('Temporary service failure'),{code:'service_unavailable',status:503});if(action==='bootstrap')return structuredClone(controller.vault.cached('bootstrap'));return f.service.client(f.env,f.identity,action,body,origin);},getBootstrap:()=>null,clearPrivate:()=>root.replaceChildren(),onOpen:async()=>{const data=await controller.request('bootstrap');root.textContent=data.profile.name;},onLogin:async()=>{root.textContent='Online sign-in required';},onRefresh:async()=>{}});
  await controller.start();assert.equal(root.textContent,'');assert.match(document.querySelector('#pwa-cover').textContent,/Unlock/);assert.deepEqual(calls,[]);
  [...document.querySelectorAll('button')].find(button=>button.textContent==='Unlock with your passkey').click();await until(()=>root.textContent==='Private Client');assert.deepEqual(calls,[]);
  const result=await controller.request('personal-save',{source:'adjustments',baseVersionId:version.id,plan:{...plan,title:'Local edit'},revision:0});assert.equal(result.revision,1);assert.equal(controller.vault.pending,1);assert.deepEqual(calls,[]);
  Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new dom.window.Event('visibilitychange'));assert.equal(document.documentElement.classList.contains('mg-concealed'),true);
  Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new dom.window.Event('visibilitychange'));await until(()=>!document.documentElement.classList.contains('mg-concealed'));
  window.dispatchEvent(new dom.window.Event('blur'));assert.equal(document.documentElement.classList.contains('mg-concealed'),true);window.dispatchEvent(new dom.window.Event('focus'));await until(()=>!document.documentElement.classList.contains('mg-concealed'));
  online=true;await controller.synchronize();assert.equal(controller.vault.pending,0);assert.ok(calls.includes('device-sync'));assert.equal((await f.planner.diary.personalPlan(f.env,'client-a')).plan.title,'Local edit');
  // A working edit is encrypted before the network queue is flushed. Reopening
  // recovers it even when the previous page closed between the two operations.
  const serverDraft=await f.planner.diary.personalPlan(f.env,'client-a');online=false;
  controller.stageNutrition({source:'adjustments',baseVersionId:version.id,plan:{...plan,title:'Staged before close'},revision:serverDraft.revision},7);await controller.vault.writes;controller.lock();
  [...document.querySelectorAll('button')].find(button=>button.textContent==='Unlock with your passkey').click();await until(()=>root.textContent==='Private Client');assert.equal(controller.vault.pending,1);
  assert.equal(controller.vault.cached('bootstrap').personalPlan.plan.title,'Staged before close');online=true;await controller.synchronize();assert.equal((await f.planner.diary.personalPlan(f.env,'client-a')).plan.title,'Staged before close');
  serverUnavailable=true;controller.lock();[...document.querySelectorAll('button')].find(button=>button.textContent==='Unlock with your passkey').click();await until(()=>root.textContent==='Private Client');assert.equal(document.querySelector('[data-portal-error],.planner-toast,.notice.error'),null);serverUnavailable=false;await controller.synchronize();
  f.setNow(f.now+60*60000);window.dispatchEvent(new dom.window.Event('focus'));await until(()=>!controller.vault.unlocked);assert.equal(root.textContent,'');
  window.dispatchEvent(new dom.window.Event('pagehide'));assert.equal(controller.vault.unlocked,false);assert.equal(root.textContent,'');assert.ok(await localRecord.get('private'));
 }finally{controller?.dispose();Date.now=dateNow;dom.window.close();await localRecord.clear();}
});
