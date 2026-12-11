import {PrivateVault} from './vault.js';
import {assertion} from './passkeys.js';
import {IDLE_MS,b64,bytes,decode,random,sign,signingKey,verifyAuthorization} from './crypto.js';
import {e,button,p,safe,panel,confirm,showError} from '../planner/ui.js';
import {makeDiary} from '../planner/model.js';

const disconnected=error=>error instanceof TypeError||error?.name==='TimeoutError'||error?.name==='NetworkError';
const cancel=error=>['NotAllowedError','AbortError'].includes(error?.name);
export function createPWA({root,transport,getBootstrap,clearPrivate,onOpen,onLogin,onRefresh}){
 const listeners=[];function listen(target,name,callback,options){target.addEventListener(name,callback,options);listeners.push([target,name,callback,options]);}
 const vault=new PrivateVault(),cover=e('section',{id:'pwa-cover',class:'pwa-cover',hidden:true,'aria-live':'polite'}),status=e('div',{class:'pwa-status',role:'status'});
 document.body.append(cover,status);let onlineAssertion=null,syncing=false,downloading=false,lastPersist=0,lastActivity=Date.now(),onlineRequired=false,opening=false,checkinDispose=null,onlineOnly=false,storageAvailable=true;
 function announce(message){status.textContent=message||(!navigator.onLine?'Offline':vault.pending?vault.pending+' changes stored on this device':'Up to date');if(onlineRequired&&navigator.onLine)status.append(button('Sign in',safe(async()=>{await vault.persist();lock();cover.hidden=true;await onLogin();}),'quiet'));}
 function concealed(value){document.documentElement.classList.toggle('mg-concealed',value);}
 function lock(message='Unlock MG Coaching'){
  checkinDispose?.();checkinDispose=null;onlineOnly=false;vault.lock();clearPrivate();onlineAssertion?.prf?.fill(0);onlineAssertion=null;cover.hidden=false;cover.replaceChildren(e('div',{class:'pwa-lock-card'},e('img',{src:'/assets/pwa/icon.svg',alt:'',width:80,height:80}),e('h1',{},message),p('Your encrypted local changes stay on this device.','muted'),vault.meta?.tested&&!vault.meta.requiresOnline?button('Unlock with your passkey',safe(unlock)):null,button('Sign in online',safe(async()=>{if(!navigator.onLine)throw new Error('Connect to the internet to sign in online.');cover.hidden=true;onlineRequired=true;await onLogin();}),'quiet'),e('a',{href:'mailto:info@milangrubor.com?subject=MG%20Coaching%20access'},'Lost your passkey? Contact Milan')));announce();
 }
 async function checkTime(){
  if(!vault.unlocked)return;
  const wall=Date.now(),previous=vault.meta.clock?.wall||0;
  if(wall<previous-5000){vault.meta.requiresOnline=true;await vault.persist();lock('Connect and sign in online');return;}
  if(wall-lastActivity>=IDLE_MS){await vault.persist();lock();return;}
  try{await verifyAuthorization(vault.state.authorization,vault.meta.publicKey,{installationId:vault.meta.id,credentialId:vault.meta.credentialId,origin:location.origin,now:Date.now()+(vault.meta.clockOffset||0)});}catch{vault.meta.requiresOnline=true;await vault.persist();lock('Renew offline access online');}
 }
 async function signed(action,body={}){if(!vault.unlocked)throw new Error('Unlock this installation first');const message={installationId:vault.meta.id,...body,stamp:Date.now()+(vault.meta.clockOffset||0),nonce:random()},signature=await sign(JSON.stringify(message),await signingKey(vault.state.signingPrivateKey,'sign'));return transport(action,{...message,signature});}
 async function authorize(){
  try{const result=await signed('device-renew');await vault.renew(result);onlineRequired=false;return true;}catch(error){
   if(['client_sign_in_required','installation_revoked','installation_recovery_required','client_downloads_only'].includes(error.code)){vault.meta.requiresOnline=true;await vault.persist();lock(error.code==='client_sign_in_required'?'Sign in online to sync':'Contact Milan to restore access');throw error;}throw error;
  }
 }
 async function unlock(){
  if(opening)return;opening=true;let response;
  try{
   const challenge=random();response=await assertion({challenge,rpId:location.hostname,timeout:120000},{salt:vault.meta.salt,credentialId:vault.meta.credentialId});
   if(!response.prf)throw Object.assign(new Error('This passkey provider cannot unlock offline data here. Use online sign-in or a compatible provider.'),{name:'OfflineCompatibilityError'});
   await vault.restore(response.prf);await vault.validateAssertion(response.json,challenge);
   if(!vault.meta.tested){
    vault.lock();throw new Error('Complete the offline test in Settings before enabling offline access.');
   }
   if(navigator.onLine)await authorize();
   vault.meta.failures=0;lastActivity=Date.now();await vault.touch();cover.hidden=true;concealed(false);await onOpen();void synchronize();
  }catch(error){if(!cancel(error)){await vault.failure(error);vault.lock();lock();cover.querySelector('.pwa-lock-card')?.append(p(error.message,'notice error'));throw error;}}
  finally{response?.prf?.fill(0);opening=false;}
 }
 async function onlineAuthentication(options){const result=await assertion(options,{salt:vault.meta?.salt});onlineAssertion={...result,challenge:options.challenge};return result.json;}
 async function afterLogin(authenticated={}){
  onlineRequired=false;onlineOnly=true;lastActivity=Date.now();
  if(vault.meta&&onlineAssertion?.json.id===vault.meta.credentialId&&onlineAssertion.prf){
   try{if(Number.isSafeInteger(authenticated.serverNow))vault.meta.clockOffset=authenticated.serverNow-Date.now();await vault.restore(onlineAssertion.prf,{online:true});await vault.validateAssertion(onlineAssertion.json,onlineAssertion.challenge);await authorize();cover.hidden=true;concealed(false);}catch(error){vault.lock();throw error;}
   finally{onlineAssertion.prf.fill(0);onlineAssertion=null;}
  }else if(onlineAssertion){onlineAssertion.prf?.fill(0);onlineAssertion=null;}
 }
 async function setup(){
  if(!navigator.onLine)throw new Error('Connect to the internet to set up offline access.');
  if(!storageAvailable||!('serviceWorker'in navigator))throw new Error('This browser cannot prepare encrypted offline storage. You can continue online.');
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Offline app files are still being prepared. Keep the app open and try again.')),25000))]);
  if(vault.meta)throw new Error('Unlock the existing installation first. To replace it, use Remove local data after checking unsynchronized changes.');
  const salt=random(),id=random(),options=await transport('auth-options'),result=await assertion(options.options,{salt});
  try{
   if(!result.prf)throw new Error('This browser and passkey provider did not return an encryption key. Online coaching remains available. See /app for compatible providers.');
   await transport('auth-verify',{challengeId:options.challengeId,response:result.json});
   const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),privateKey=await crypto.subtle.exportKey('jwk',keys.privateKey),publicKey=await crypto.subtle.exportKey('jwk',keys.publicKey),label=/iPhone|iPad/.test(navigator.userAgent)?'Apple mobile device':/Android/.test(navigator.userAgent)?'Android device':'Computer';
   const authorization=await transport('device-register',{id,publicKey,label});
   await navigator.storage?.persist?.().catch(()=>false);
   await vault.prepare({id,salt,credentialId:result.json.id,prf:result.prf,authorization,signingPrivateKey:privateKey,label,testChallenge:authorization.testChallenge});
   announce('Offline setup prepared. Complete the airplane-mode test.');await testInstructions();
  }finally{result.prf?.fill(0);}
 }
 async function testInstructions(){return panel('Test offline unlocking',(body)=>{
  body.append(p('Keep this screen open. Turn off Wi-Fi and mobile data, then test your passkey. This checks that your provider can unlock encryption without contacting the internet.'),p('Offline storage is enabled only after a successful test. You can turn connectivity back on afterwards.','muted'),button('Test while offline',safe(async()=>{
   if(navigator.onLine)throw new Error('Turn off Wi-Fi and mobile data first. Your browser still reports a network connection.');

   // The challenge itself is public, but the authorization and signing key stay encrypted.
   const saved=vault.meta,nonce=saved.testChallenge,result=await assertion({challenge:nonce,rpId:location.hostname,timeout:120000},{salt:saved.salt,credentialId:saved.credentialId});
   try{
    if(!result.prf)throw new Error('This provider cannot unlock encrypted data offline. Connect again and use online sign-in.');
    await vault.restore(result.prf);await vault.validateAssertion(result.json,nonce);
    await vault.enable(result.json);
    const bootstrap=getBootstrap();if(bootstrap)await vault.remember('bootstrap',{},bootstrap);
    lastActivity=Date.now();body.replaceChildren(e('h2',{},'Offline unlock passed'),p('Your encrypted plans can now be saved on this installation. Turn connectivity back on to download all plan versions and renew access.'),button('Continue',()=>{document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());if(bootstrap)void onOpen();}));announce();
   }catch(error){if(!cancel(error)){await vault.failure(error);vault.lock();}throw error;}finally{result.prf?.fill(0);}
  })));
 });}
 function target(action,body){if(action==='day-save')return 'day:'+body.day.date;if(action==='personal-save')return 'personal:'+(body.source||'adjustments');if(action==='save-template')return 'template:'+body.id;return action+':'+random();}
 function optimistic(action,body){
  if(action==='day-save')return {...body.day,revision:body.day.revision+1};
  if(action==='personal-save')return {id:(body.source==='own'?'own:':'personal:')+(vault.cached('bootstrap')?.profile.clientId||'local'),source:body.source,baseVersionId:body.baseVersionId,plan:body.plan,revision:(body.revision||0)+1};
  if(action==='save-template')return {id:body.id,revision:(body.revision||0)+1};
  return {id:random(),status:'pending'};
 }
 async function request(action,body={}){
  if(vault.meta?.tested&&!vault.unlocked&&!onlineOnly)throw new Error('Unlock MG Coaching to continue.');
  if(!vault.enabled||!vault.unlocked)return transport(action,body);
  await checkTime();if(!vault.unlocked)throw new Error('Unlock MG Coaching to continue.');
  if(['personal-save','day-save','save-template','review'].includes(action)){
   const payload=structuredClone(body);if(action==='save-template'&&!payload.id)payload.id=random();
   const result=optimistic(action,payload);await vault.queue(action,payload,result,target(action,payload));announce();void synchronize();return result;
  }
  const mutable=['activity','personal-restore','profile','seen','workout-import','workout-notes','revoke-passkey','register-options','register-verify','checkin-link'];
  if(mutable.includes(action)){if(['activity','seen'].includes(action)&&!navigator.onLine)return {ok:true};if(!navigator.onLine)throw new Error(action==='activity'||action==='seen'?'This will refresh when online.':'Connect to the internet to complete this action. Your saved plans and food diary remain available offline.');return transport(action,body);}
  const cached=vault.cached(action,body);
  if(navigator.onLine&&!onlineRequired){
   try{const result=await transport(action,body);
    // Refreshing from the server must never replace unsynchronized personal edits.
    if(action==='bootstrap'&&vault.pending){const previous=vault.cached('bootstrap');if(previous){for(const key of ['personalPlan','ownPlan'])if(vault.state.queue.some(op=>op.target==='personal:'+(key==='ownPlan'?'own':'adjustments')))result[key]=previous[key];}}
    if(action==='day'&&vault.state.queue.some(op=>op.target==='day:'+body.date))return cached;
    await vault.remember(action,body,result);return result;
   }catch(error){if(!disconnected(error)){if(error.code==='client_sign_in_required'){onlineRequired=true;announce('Sign in online to sync your encrypted changes.');}else if(['installation_revoked','installation_recovery_required'].includes(error.code)){await authorize();}else throw error;}}
  }
  if(cached!==undefined)return structuredClone(cached);
  if(action==='day'){const boot=vault.cached('bootstrap'),plan=boot?.current.nutrition;if(plan){const result={...makeDiary(plan,body.date),meals:[],offlineDraft:true};await vault.remember(action,body,result);return result;}}
  if(action==='templates')return {templates:vault.cached('bootstrap')?.templates||[]};
  if(action==='foods')return {foods:[]};
  throw new Error('This item has not been downloaded yet. Connect once to save it for offline use.');
 }
 async function synchronize(){
  if(syncing||!navigator.onLine||!vault.enabled||!vault.unlocked||onlineRequired)return;syncing=true;
  try{
   await authorize();
   if(vault.state.testAssertion){await signed('device-confirm',{assertion:vault.state.testAssertion});if(!vault.unlocked)return;vault.state.testAssertion=null;await vault.persist();}
   while(vault.unlocked&&vault.state.queue.length){
    const operation=vault.state.queue[0];if(operation.state==='conflict'){announce('A saved change needs your review in Settings.');return;}
    try{
     const result=await signed('device-sync',{operationId:operation.id,action:operation.action,payload:operation.payload});
     if(!vault.unlocked)return;vault.state.queue.shift();if(!vault.state.queue.some(op=>op.target===operation.target))vault.optimistic(operation.action,operation.payload,result);await vault.persist();announce();
    }catch(error){if(error.code==='planner_conflict'){operation.state='conflict';await vault.persist();announce('A saved change needs your review in Settings.');return;}throw error;}
   }
   announce();
  }catch(error){if(!disconnected(error))announce(error.message);}finally{syncing=false;}
 }
 async function onboardingRequest(action,body){
  if(navigator.onLine){
   const result=vault.enabled&&vault.unlocked?await signed('form',{formAction:action,formBody:body}):await transport('form',{formAction:action,formBody:body});
   if(action==='view')await vault.remember('checkin-view',body,result);return result;
  }
  if(action==='view'){const saved=vault.cached('checkin-view',body);if(saved)return structuredClone(saved);}
  if(action==='started')return {ok:true};
  throw new Error('Your encrypted check-in draft stays on this device. Reconnect to submit it.');
 }
 async function checkinContext(){
  if(navigator.onLine){const link=await transport('checkin-link'),token=new URLSearchParams(new URL(link.url).hash.slice(1)).get('token');await vault.remember('checkin-context',{}, {token});await onboardingRequest('view',{token});return {token};}
  const context=vault.cached('checkin-context');if(!context)throw new Error('Open this check-in once online to download it first.');return context;
 }
 async function openCheckin(){
  const context=await checkinContext(),memory=new Map();let dispose;
  const get=(key,body)=>vault.enabled&&vault.unlocked?vault.cached(key,body):memory.get(key+JSON.stringify(body));
  const put=async(key,body,value)=>{if(vault.enabled&&vault.unlocked)await vault.remember(key,body,value);else memory.set(key+JSON.stringify(body),structuredClone(value));};
  try{await panel('Your check-in',async(body)=>{
   const {startCheckin}=await import('../check-in/app.js');
   dispose=await startCheckin({app:body,api:onboardingRequest,token:context.token,clientMode:true,renderReceipt:async()=>{body.replaceChildren(e('h2',{},'Check-in submitted'),p('Your check-in reached Milan successfully. The submitted document is available in Your documents.'));await onRefresh();},storeFactory:async view=>{
    const draft={inviteId:view.inviteId};return {load:async()=>get('checkin-draft',draft),save:value=>put('checkin-draft',draft,value),saveFile:async(id,file)=>put('checkin-file',{...draft,id},{bytes:b64(await file.arrayBuffer())}),loadFile:async meta=>{const stored=get('checkin-file',{...draft,id:meta.id});return stored?new File([bytes(stored.bytes)],meta.name,{type:meta.type,lastModified:meta.lastModified}):null;},removeFile:async id=>{if(vault.unlocked){delete vault.state.cache[vault.cacheKey('checkin-file',{...draft,id})];await vault.persist();}},clear:async()=>{if(vault.unlocked){for(const key of Object.keys(vault.state.cache))if(key.startsWith('checkin-draft:')||key.startsWith('checkin-file:')&&key.includes(view.inviteId))delete vault.state.cache[key];await vault.persist();}}};
   }});checkinDispose=dispose;
  },{wide:true});}finally{dispose?.();checkinDispose=null;}
 }
 async function downloads(){
  if(downloading||!vault.enabled||!vault.unlocked||!navigator.onLine)return;downloading=true;
  try{const boot=await request('bootstrap');for(const version of boot.versions)await request('version',{id:version.id});for(const version of Object.values(boot.current).filter(Boolean))for(const format of ['document','spreadsheet'])await file('file',{id:version.id,file:format});await request('templates');await request('foods');await request('day',{date:new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})});if(boot.checkins.length)await checkinContext();await fetch('/assets/planner/ciqual-2025.json',{cache:'reload'});announce('Plans downloaded for offline use.');}catch(error){announce(error.message);}finally{downloading=false;}
 }
 async function resolve(operation,useLocal){
  if(!navigator.onLine)throw new Error('Connect to compare your saved change with the server.');
  const matching=vault.state.queue.filter(op=>op.target===operation.target),latest=matching.at(-1),payload=structuredClone(latest.payload);
  if(!await confirm(useLocal?'Keep my changes':'Use the server version',useLocal?'Replace your personal server copy with your latest offline changes? Your coach’s issued plan stays separate.':'Remove the pending changes for this item from this installation? Other pending changes are kept.'))return;
  let server;
  if(latest.action==='day-save')server=await transport('day',{date:payload.day.date});else if(latest.action==='personal-save'){const boot=await transport('bootstrap');server=boot[payload.source==='own'?'ownPlan':'personalPlan'];}else if(latest.action==='save-template')server=(await transport('templates')).templates.find(row=>row.id===payload.id);else throw new Error('Contact Milan to review this item. Your local change is preserved.');
  if(useLocal){if(latest.action==='day-save')payload.day.revision=server?.revision||0;else payload.revision=server?.revision||0;}
  vault.state.queue=vault.state.queue.filter(op=>op.target!==operation.target);
  if(useLocal)await vault.queue(latest.action,payload,optimistic(latest.action,payload),latest.target);else{if(latest.action==='day-save')await vault.remember('day',{date:payload.day.date},server);else if(latest.action==='personal-save'){const boot=vault.cached('bootstrap');boot[payload.source==='own'?'ownPlan':'personalPlan']=server;}await vault.persist();}
  await synchronize();await onRefresh();
 }
 async function settings(content){
  const area=e('section',{class:'planner-home-card pwa-settings'},e('h2',{},'Devices & offline access'));content.append(area);
  area.append(p(vault.enabled?'This installation has encrypted offline storage. Offline authorization lasts at most seven days and renews after an online authorization check.':'Offline access requires a compatible passkey and a successful airplane-mode test. Online coaching works without enabling it.','muted'));
  if(!vault.meta)area.append(button('Enable offline access',safe(setup)));
  else if(!vault.meta.tested)area.append(button('Complete offline test',safe(testInstructions)));
  else area.append(button('Download / refresh plans',safe(downloads),'quiet'),button('Sync now',safe(synchronize),'quiet'));
  for(const operation of vault.state?.queue.filter(row=>row.state==='conflict')||[])area.append(e('div',{class:'notice'},p('Your '+operation.target.split(':')[0]+' changed on the server. Your offline copy is preserved.'),button('Keep my changes',safe(()=>resolve(operation,true)),'quiet'),button('Use server version',safe(()=>resolve(operation,false)),'quiet')));
  if(vault.meta)area.append(p((vault.pending||0)+' unsynchronized changes stored on this device.','muted'),button('Remove local data',safe(async()=>{if(!await confirm('Remove local data',vault.pending||vault.meta.draftCount?'Unsynchronized changes or check-in drafts will be permanently lost. Remove this installation’s encrypted local data?':'Remove this installation’s downloaded plans and local encryption keys?'))return;await vault.erase();lock('Local data removed');}),'quiet'));
  if(navigator.onLine){try{const result=await transport('devices');for(const device of result.devices){const row=e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},device.label+(device.id===vault.meta?.id?' · this installation':'')),p('Registered '+new Date(device.created_at).toLocaleString()+' · Last online '+new Date(device.last_online_at).toLocaleString(),'muted'),p('Offline access until '+new Date(device.authorization_expires_at).toLocaleString()+(device.revoked_at?' · Revoked; contact Milan to restore access':''),'muted')));if(!device.revoked_at)row.append(button('Revoke',safe(async()=>{if(!await confirm('Revoke installation','It will lose access when it reconnects. Existing offline authorization can last up to seven days. Only Milan can restore revoked access.'))return;await transport('device-revoke',{id:device.id});if(device.id===vault.meta?.id){vault.meta.requiresOnline=true;await vault.persist();lock('Contact Milan to restore access');}else row.append(p('Revoked.'));}),'quiet'));area.append(row);}}catch(error){area.append(p(error.message,'muted'));}}
 }
 async function file(action,body){
  const key='binary-'+action;if(navigator.onLine){try{const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin'});if(!response.ok)throw Object.assign(new Error('The download needs an online sign-in.'),{code:response.status===401?'client_sign_in_required':'download_failed'});const blob=await response.blob(),result={bytes:b64(await blob.arrayBuffer()),type:blob.type,name:response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'plan'};await vault.remember(key,body,result);return {blob,name:result.name};}catch(error){if(!disconnected(error))throw error;}}
  const cached=vault.cached(key,body);if(!cached)throw new Error('Download this file once while online to keep an encrypted offline copy.');return {blob:new Blob([bytes(cached.bytes)],{type:cached.type}),name:cached.name};
 }
 function home(content){if(vault.meta&&!vault.meta.tested)content.prepend(e('div',{class:'notice'},p('Complete the airplane-mode test to enable offline plans.'),button('Test offline access',safe(testInstructions),'quiet')));else if(!vault.meta)content.append(e('section',{class:'planner-home-card'},e('h2',{},'MG Coaching on your device'),p('Install the app and enable encrypted offline plans.'),button('Enable offline access',safe(setup),'quiet'),e('a',{href:'/install',target:'_blank',rel:'noopener'},'Installation instructions')));}
 const activity=event=>{if(!event.isTrusted||document.hidden)return;lastActivity=Date.now();if(vault.unlocked){vault.meta.lastActivity=lastActivity;if(Date.now()-lastPersist>30000){lastPersist=Date.now();void vault.touch().catch(error=>{lock(error.message);});}}};
 for(const name of ['pointerdown','keydown','input','touchstart','wheel'])listen(document,name,activity,{passive:true});
 listen(document,'visibilitychange',()=>{if(document.hidden){concealed(true);if(vault.unlocked)void vault.persist();}else void (async()=>{await checkTime();if(vault.unlocked)vault.mono={wall:Date.now(),mono:performance.now()};concealed(false);void synchronize();})();});
 listen(window,'pagehide',()=>{concealed(true);if(vault.unlocked)void vault.persist();vault.lock();clearPrivate();});
 listen(window,'pageshow',event=>{if(event.persisted){concealed(false);if(vault.meta?.tested)lock();else void onLogin();}});
 listen(window,'blur',()=>{concealed(true);if(vault.unlocked)void vault.persist();});
 listen(window,'focus',()=>{if(!document.hidden)void (async()=>{await checkTime();if(vault.unlocked)vault.mono={wall:Date.now(),mono:performance.now()};concealed(false);void synchronize();})();});
 listen(window,'online',()=>{void synchronize().then(downloads);});
 listen(window,'offline',()=>announce());
 const timer=setInterval(()=>{if(!document.hidden)void checkTime();},10000);timer.unref?.();
 async function start(){
  try{await vault.init();}catch{storageAvailable=false;announce('Private browser storage is unavailable. Online coaching remains available.');}
  if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>announce('Offline files could not be prepared. Online coaching remains available.'));
  if(vault.meta?.tested&&!new URLSearchParams(location.hash.slice(1)).has('setup'))lock();else await onLogin();
 }
 return {dispose:()=>{clearInterval(timer);for(const [target,name,callback,options]of listeners)target.removeEventListener(name,callback,options);checkinDispose?.();vault.lock();cover.remove();status.remove();},start,request,onlineAuthentication,afterLogin,discardAuthentication:()=>{onlineAssertion?.prf?.fill(0);onlineAssertion=null;},settings,home,downloads,file,synchronize,openCheckin,lock,vault,announce,isPending:()=>vault.pending>0,async signOut(){if(vault.unlocked)await vault.persist();lock('Signed out');}};
}
