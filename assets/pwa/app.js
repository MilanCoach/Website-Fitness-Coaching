import {nutritionText as _mgText, nutritionMessage as _mgFormat} from '../planner/nutrition/locale.js';
import {pwaText as pt} from './locale.js';
import {loginScreen} from '../planner/app-controls.js';
import {RETRY_DELAYS,retryable,diagnosticFields} from './retry.js';
import {PrivateVault} from './vault.js';
import {assertion} from './passkeys.js';
import {IDLE_MS,b64,bytes,decode,random,sign,signingKey,verifyAuthorization} from './crypto.js';
import {e,button,p,safe,panel,confirm,showError} from '../planner/ui.js';
import {makeDiary} from '../planner/model.js';
import {upgradeDay,monthSummary,localDay} from '../planner/nutrition/core.js';
import {scheduleDate,addCalendarDays,workoutLogged} from '../planner/schedule-model.js';
import {templateForDate} from '../planner/nutrition/day-templates.js';

const disconnected=error=>error instanceof TypeError||error?.name==='TimeoutError'||error?.name==='NetworkError';
const cancel=error=>['NotAllowedError','AbortError'].includes(error?.name);
export function createPWA({root,transport,getBootstrap,clearPrivate,onOpen,onLogin,onRefresh}){
 const listeners=[];function listen(target,name,callback,options){target.addEventListener(name,callback,options);listeners.push([target,name,callback,options]);}
 const vault=new PrivateVault(),cover=e('section',{id:'pwa-cover',class:'pwa-cover',hidden:true,'aria-live':'polite'}),status=e('div',{class:'pwa-status',role:'status'});
 document.body.append(cover,status);let onlineAssertion=null,syncing=false,downloading=false,lastPersist=0,lastActivity=Date.now(),onlineRequired=false,opening=false,checkinDispose=null,onlineOnly=false,storageAvailable=true,writesInProgress=0,quietWrites=0,editorSaving=false,networkUnavailable=false,connectivityTimer=null,retryTimer=null,retryAttempt=0,statusTimer=null;
 let trainingSeed=null;const diagnostics=new Map();
 const connected=()=>navigator.onLine&&!networkUnavailable;
 const remoteTransport=transport;
 transport=async(...args)=>{try{const result=await remoteTransport(...args);if(args[0]==='training-state'&&!vault.enabled)trainingSeed=structuredClone(result);networkUnavailable=false;return result;}catch(error){if(disconnected(error)){networkUnavailable=true;announce();scheduleConnectivity();}throw error;}};
 function scheduleConnectivity(){if(connectivityTimer)return;connectivityTimer=setTimeout(()=>{connectivityTimer=null;void checkConnectivity();},5000);connectivityTimer.unref?.();}
 async function checkConnectivity(){
  if(!navigator.onLine||!networkUnavailable)return;
  try{const response=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!response.ok){scheduleConnectivity();return;}networkUnavailable=false;retryAttempt=0;announce();void synchronize().then(downloads);void sendDiagnostics();}catch{scheduleConnectivity();}
 }

 function writeActivity(value,quiet=false){writesInProgress=Math.max(0,writesInProgress+(value?1:-1));if(quiet)quietWrites=Math.max(0,quietWrites+(value?1:-1));announce();}
 async function report(operation,error,correlationId){
  const fields=diagnosticFields(operation,error,correlationId);diagnostics.set(correlationId,fields);if(vault.unlocked){vault.state.diagnostics=[...diagnostics.values()];try{await vault.persist();}catch{}}
  await sendDiagnostics();
 }
 async function sendDiagnostics(){if(!connected())return;for(const [id,body]of diagnostics){try{await transport('sync-diagnostic',body);diagnostics.delete(id);}catch{return;}}if(vault.unlocked){vault.state.diagnostics=[...diagnostics.values()];try{await vault.persist();}catch{}}}
 function scheduleRetry(){clearTimeout(retryTimer);const wait=RETRY_DELAYS[Math.min(retryAttempt,RETRY_DELAYS.length-1)];retryTimer=setTimeout(()=>{retryTimer=null;void synchronize();},wait);retryTimer.unref?.();}

 function announce(message){status.textContent=!connected()?pt("Offline"):message||((syncing&&vault.state?.queue?.some(row=>row.action!=='training-save')||writesInProgress>quietWrites||editorSaving)?pt("Saving…"):'');if(cover.hidden&&onlineRequired&&connected())status.append(button(pt(_mgText("Sign in")),safe(async()=>{await vault.persist();lock();}),'quiet'));}
 function saving(value){editorSaving=!!value;announce();}
 function concealed(value){document.documentElement.classList.toggle('mg-concealed',value);}
 function lock(message=null){
  draftMemory.clear();checkinDispose?.();checkinDispose=null;trainingSeed=null;onlineOnly=false;vault.lock();clearPrivate();onlineAssertion?.prf?.fill(0);onlineAssertion=null;cover.hidden=false;
  cover.replaceChildren(loginScreen({onUnlock:unlock,onRefresh:()=>lock(message),message:message||''}).screen);announce();
 }
 async function checkTime(){
  if(!vault.unlocked)return;
  const wall=Date.now(),previous=vault.meta.clock?.wall||0;
  if(wall<previous-5000){vault.meta.requiresOnline=true;await vault.persist();lock(pt(_mgText("Connect and sign in online")));return;}
  if(wall-lastActivity>=IDLE_MS){await vault.persist();lock();return;}
  try{await verifyAuthorization(vault.state.authorization,vault.meta.publicKey,{installationId:vault.meta.id,credentialId:vault.meta.credentialId,origin:location.origin,now:Date.now()+(vault.meta.clockOffset||0)});}catch{vault.meta.requiresOnline=true;await vault.persist();lock(pt(_mgText("Renew offline access online")));}
 }
 async function signed(action,body={}){if(!vault.unlocked)throw new Error(pt(_mgText("Unlock this installation first")));const message={installationId:vault.meta.id,...body,stamp:Date.now()+(vault.meta.clockOffset||0),nonce:random()},signature=await sign(JSON.stringify(message),await signingKey(vault.state.signingPrivateKey,'sign'));return transport(action,{...message,signature});}
 async function authorize(){
  try{const result=await signed('device-renew');await vault.renew(result);onlineRequired=false;return true;}catch(error){
   if(['client_sign_in_required','installation_revoked','installation_recovery_required','client_downloads_only'].includes(error.code)){vault.meta.requiresOnline=true;await vault.persist();lock(error.code==='client_sign_in_required'?pt(_mgText("Sign in online to sync")):pt(_mgText("Contact Milan to restore access")));throw error;}throw error;
  }
 }
 async function unlock(){
  if(opening)return false;opening=true;let response;
  const action=cover.querySelector('.app-login-unlock'),menu=cover.querySelector('.app-unlock-menu');if(action)action.disabled=true;if(menu)menu.inert=true;
  cover.querySelector('[data-portal-error]')?.remove();
  try{
   // Online sign-in and local decryption share the same server-challenge assertion.
   // Only a failed connection before requesting a passkey may fall back offline.
   let options,connectionError;
   if(connected())try{options=await transport('auth-options');}catch(error){if(!disconnected(error)&&!retryable(error))throw error;connectionError=error;}
   if(options){
    const credential=await onlineAuthentication(options.options),authenticated=await transport('auth-verify',{challengeId:options.challengeId,response:credential});
    await afterLogin(authenticated);history.replaceState(null,'','/');lastActivity=Date.now();cover.hidden=true;concealed(false);await onOpen();void downloads();return true;
   }
   if(!vault.meta?.tested||vault.meta.requiresOnline||vault.meta.failures>=3)throw connectionError||new Error(pt(_mgText("Connect to the internet to sign in.")));
   const challenge=random();response=await assertion({challenge,rpId:location.hostname,timeout:120000},{salt:vault.meta.salt,credentialId:vault.meta.credentialId});
   if(!response.prf)throw Object.assign(new Error(pt(_mgText("This passkey provider cannot unlock offline data here. Use online sign-in or a compatible provider."))),{name:'OfflineCompatibilityError'});
   await vault.restore(response.prf);await vault.validateAssertion(response.json,challenge);
   if(!vault.meta.tested){
    vault.lock();throw new Error(pt(_mgText("Complete the offline test in Settings before enabling offline access.")));
   }
   vault.meta.failures=0;lastActivity=Date.now();await vault.touch();await recoverWorkingNutrition();await recoverWorkingTraining();cover.hidden=true;concealed(false);await onOpen();void synchronize();
   return true;
  }catch(error){
   if(!cancel(error)&&vault.meta)await vault.failure(error);lock();if(!cancel(error))showError(error);return false;
  }
  finally{response?.prf?.fill(0);onlineAssertion?.prf?.fill(0);onlineAssertion=null;opening=false;if(action)action.disabled=false;if(menu)menu.inert=false;}
 }
 async function onlineAuthentication(options){const result=await assertion(options,{salt:vault.meta?.salt});onlineAssertion={...result,challenge:options.challenge};return result.json;}
 async function afterLogin(authenticated={}){
  onlineRequired=false;onlineOnly=true;lastActivity=Date.now();const authenticatedAssertion=onlineAssertion;onlineAssertion=null;
  try{
   if(vault.meta&&authenticatedAssertion?.json.id===vault.meta.credentialId&&authenticatedAssertion.prf){
    if(Number.isSafeInteger(authenticated.serverNow))vault.meta.clockOffset=authenticated.serverNow-Date.now();await vault.restore(authenticatedAssertion.prf,{online:true});await vault.validateAssertion(authenticatedAssertion.json,authenticatedAssertion.challenge);await authorize();await recoverWorkingNutrition();await recoverWorkingTraining();
   }
  }catch(error){vault.lock();throw error;}
  finally{authenticatedAssertion?.prf?.fill(0);}
 }
 async function setup(){
  if(!connected())throw new Error(pt(_mgText("Connect to the internet to set up offline access.")));
  if(!storageAvailable||!('serviceWorker'in navigator))throw new Error(pt(_mgText("This browser cannot prepare encrypted offline storage. You can continue online.")));
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error(pt(_mgText("Offline app files are still being prepared. Keep the app open and try again.")))),25000))]);
  if(vault.meta)throw new Error(pt(_mgText("Unlock the existing installation first. To replace it, use Remove local data after checking unsynchronized changes.")));
  const salt=random(),id=random(),options=await transport('auth-options'),result=await assertion(options.options,{salt});
  try{
   if(!result.prf)throw new Error(pt(_mgText("This browser and passkey provider did not return an encryption key. Online coaching remains available. See /app for compatible providers.")));
   await transport('auth-verify',{challengeId:options.challengeId,response:result.json});trainingSeed=await transport('training-state');
   const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),privateKey=await crypto.subtle.exportKey('jwk',keys.privateKey),publicKey=await crypto.subtle.exportKey('jwk',keys.publicKey),label=/iPhone|iPad/.test(navigator.userAgent)?pt(_mgText("Apple mobile device")):/Android/.test(navigator.userAgent)?pt(_mgText("Android device")):pt("Computer");
   const authorization=await transport('device-register',{id,publicKey,label});
   await navigator.storage?.persist?.().catch(()=>false);
   await vault.prepare({id,salt,credentialId:result.json.id,prf:result.prf,authorization,signingPrivateKey:privateKey,label,testChallenge:authorization.testChallenge});
   announce(pt(_mgText("Offline setup prepared. Complete the airplane-mode test.")));await testInstructions();
  }finally{result.prf?.fill(0);}
 }
 async function testInstructions(){return panel(pt(_mgText("Test offline unlocking")),(body)=>{
  body.append(p(pt(_mgText("Keep this screen open. Turn off Wi-Fi and mobile data, then test your passkey. This checks that your provider can unlock encryption without contacting the internet."))),p(pt(_mgText("Offline storage is enabled only after a successful test. You can turn connectivity back on afterwards.")),'muted'),button(pt(_mgText("Test while offline")),safe(async()=>{
   if(connected())throw new Error(pt(_mgText("Turn off Wi-Fi and mobile data first. Your browser still reports a network connection.")));

   // The challenge itself is public, but the authorization and signing key stay encrypted.
   const saved=vault.meta,nonce=saved.testChallenge,result=await assertion({challenge:nonce,rpId:location.hostname,timeout:120000},{salt:saved.salt,credentialId:saved.credentialId});
   try{
    if(!result.prf)throw new Error(pt(_mgText("This provider cannot unlock encrypted data offline. Connect again and use online sign-in.")));
    await vault.restore(result.prf);await vault.validateAssertion(result.json,nonce);
    await vault.enable(result.json);
    const bootstrap=getBootstrap();if(bootstrap)await vault.remember('bootstrap',{},bootstrap);if(trainingSeed){await vault.remember('training-state',{},trainingSeed);trainingSeed=null;}
    lastActivity=Date.now();body.replaceChildren(e('h2',{},pt(_mgText("Offline unlock passed"))),p(pt(_mgText("Your encrypted plans can now be saved on this installation. Turn connectivity back on to download all plan versions and renew access."))),button(pt("Continue"),()=>{document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());if(bootstrap)void onOpen();}));announce();
   }catch(error){if(!cancel(error)){await vault.failure(error);vault.lock();}throw error;}finally{result.prf?.fill(0);}
  })));
 });}
 function target(action,body){if(action==='nutrition-shopping-save')return 'shopping';if(action==='training-save')return 'training:'+body.kind+':'+body.id;if(action==='day-save')return 'day:'+body.day.date;if(action==='personal-save')return 'personal:'+(body.source==='own'?(body.id||'own'):'adjustments');if(action==='personal-delete')return 'personal:'+(body.id?.startsWith('personal:')?'adjustments':body.id);if(action==='profile')return 'profile';if(action==='save-template')return 'template:'+body.id;return action+':'+random();}
 function optimistic(action,body){if(action==='nutrition-shopping-save')return {list:structuredClone(body.list),revision:body.revision+1};
  if(action==='training-save')return {...structuredClone(body.value),id:body.id,revision:(body.revision||0)+1,deleted:!!body.deleted,updatedAt:Date.now()};
  if(action==='day-save')return {...body.day,revision:body.day.revision+1};
  if(action==='personal-save')return {id:body.id||(body.source==='own'?'own:':'personal:')+(vault.cached('bootstrap')?.profile.clientId||'local'),source:body.source,baseVersionId:body.baseVersionId,plan:body.plan,revision:(body.revision||0)+1};
  if(action==='personal-delete')return {ok:true,id:body.id};
  if(action==='profile')return {...body,revision:body.revision+1};
  if(action==='save-template')return {id:body.id,revision:(body.revision||0)+1};
  return {id:random(),status:'pending'};
 }
 function stageNutrition(body,marker){
  if(!vault.enabled||!vault.unlocked)return;
  const key=body.source==='day'?'day:'+body.day.date:body.source==='own'?'personal:'+body.id:'personal:adjustments';
  vault.state.workingNutrition||={};vault.state.workingNutrition[key]={body:structuredClone(body),marker};
  void vault.persist().catch(()=>showError(new Error(_mgText("Your device could not preserve this draft. Keep this screen open, free some device storage, then try saving again."))));
 }
 async function unstageNutrition(body,marker){
  if(!vault.unlocked)return;const key=body.source==='day'?'day:'+body.day.date:body.source==='own'?'personal:'+body.id:'personal:adjustments';if(vault.state.workingNutrition?.[key]?.marker===marker){delete vault.state.workingNutrition[key];await vault.persist();}
 }
 async function recoverWorkingNutrition(){
  if(!vault.unlocked)return;
  for(const [key,record]of Object.entries(vault.state.workingNutrition||{})){
   const body=structuredClone(record.body),boot=vault.cached('bootstrap'),queued=vault.state.queue.filter(op=>op.target===key).at(-1);let action,payload,current;
   if(body.source==='day'){action='day-save';current=vault.cached('day',{date:body.day.date});payload={day:{...body.day,revision:current?.revision||body.day.revision||0}};}
   else{action='personal-save';current=body.source==='own'?(boot?.personalPlans||[]).find(row=>row.id===body.id):boot?.personalPlan;payload={...body,revision:current?.revision||body.revision||0};}
   const content=value=>JSON.stringify(action==='day-save'?{...value?.day,revision:0}:value?.plan);
   if(!queued||content(queued.payload)!==content(payload))await vault.queue(action,payload,optimistic(action,payload),key);
   delete vault.state.workingNutrition[key];await vault.persist();
  }
 }
 function stageTraining(body,marker){
  if(!vault.enabled||!vault.unlocked)return;const key=target('training-save',body);vault.state.workingTraining||={};vault.state.workingTraining[key]={body:structuredClone(body),marker};
  void vault.persist().catch(()=>showError(new Error(_mgText("Your device could not preserve this workout. Keep this screen open, free some device storage, then try saving again."))));
 }
 async function unstageTraining(body,marker){if(!vault.unlocked)return;const key=target('training-save',body);if(vault.state.workingTraining?.[key]?.marker===marker){delete vault.state.workingTraining[key];await vault.persist();}}
 async function recoverWorkingTraining(){
  if(!vault.unlocked)return;
  for(const [key,record]of Object.entries(vault.state.workingTraining||{})){
   const payload=structuredClone(record.body),queued=vault.state.queue.filter(op=>op.target===key).at(-1),cached=vault.cached('training-item',{kind:payload.kind,id:payload.id});
   if(!queued||JSON.stringify(queued.payload.value)!==JSON.stringify(payload.value)||!!queued.payload.deleted!==!!payload.deleted){payload.revision=cached?.revision??payload.revision;await vault.queue('training-save',payload,optimistic('training-save',payload),key);}
   delete vault.state.workingTraining[key];await vault.persist();
  }
 }
 async function request(action,body={}){
  if(vault.meta?.tested&&!vault.unlocked&&!onlineOnly)throw new Error(_mgText("Unlock MG Coaching to continue."));
  if(!vault.enabled||!vault.unlocked){const writing=['personal-save','personal-delete','profile','day-save','review','nutrition-shopping-save','save-template','workout-import','workout-notes','training-save'].includes(action);if(writing)writeActivity(true,action==='training-save');try{return await transport(action,body);}finally{if(writing)writeActivity(false,action==='training-save');}}
  await checkTime();if(!vault.unlocked)throw new Error(_mgText("Unlock MG Coaching to continue."));
  if(['schedule-preview','schedule-apply','schedule-retrospective'].includes(action)){
   if(!connected()||onlineRequired)throw new Error(_mgText("Connect and sign in to adjust your schedule or open the missed workout."));
   await synchronize();if(vault.pending||syncing)throw new Error(_mgText("Let your saved changes finish syncing before continuing."));
   const result=await transport(action,body);
   if(action==='schedule-apply'){
    vault.state.editEpoch=(vault.state.editEpoch||0)+1;
    for(const key of Object.keys(vault.state.cache))if(key.startsWith('schedule-state:')||key.startsWith('week:')||key.startsWith('day:')&&JSON.parse(key.slice(4)).date>=result.effectiveDate)delete vault.state.cache[key];
    const status=await transport('schedule-state',{timeZone:body.timeZone||'UTC'});await vault.remember('schedule-state',{timeZone:body.timeZone||'UTC'},status);
   }
   return result;
  }
  if(['personal-save','personal-delete','profile','day-save','save-template','review','nutrition-shopping-save','training-save'].includes(action)){
   const payload=structuredClone(body);if((action==='save-template'||action==='personal-save'&&payload.source==='own')&&!payload.id)payload.id=random();
   const result=optimistic(action,payload);writeActivity(true,action==='training-save');try{await vault.queue(action,payload,result,target(action,payload));}finally{writeActivity(false,action==='training-save');}void synchronize();return result;
  }
  if(action==='notification-state'||action==='notification-read-all'){
   const prior=vault.cached('notifications',{}),ids=action==='notification-read-all'?(prior?.items||[]).map(row=>row.id):[body.id];
   let result;if(connected())result=await transport(action,body);else{if(body.state==='dismiss'||body.state==='restore')throw new Error(_mgText("Connect to dismiss or restore this notification."));vault.state.notificationReads||={};for(const id of ids)vault.state.notificationReads[id]='read';}
   for(const record of prior?.items||[])if(ids.includes(record.id)){if(body.state==='restore'){record.dismissed_at=null;if(body.wasUnread)record.read_at=null;}else{record.read_at||=result?.syncedAt||Date.now();if(body.state==='dismiss')record.dismissed_at=result?.syncedAt||Date.now();}}
   if(prior)await vault.remember('notifications',{},prior);else await vault.persist();return result||{ok:true};
  }
  const mutable=['billing-portal','referral-claim','notification-state','notification-read-all','notification-preferences-save','push-subscribe','push-unsubscribe','push-test','activity','personal-restore','seen','workout-import','workout-notes','revoke-passkey','register-options','register-verify','checkin-link','nutrition-upload','nutrition-review','nutrition-request-withdraw','nutrition-food-delete'];
  if(mutable.includes(action)){if(['activity','seen'].includes(action)&&!connected())return {ok:true};if(!connected())throw new Error(action==='activity'||action==='seen'?_mgText("This will refresh when online."):_mgText("Connect to the internet to complete this action. Your saved plans and food diary remain available offline."));const writing=!['activity','seen','checkin-link'].includes(action);if(writing)writeActivity(true,action==='training-save');try{const result=await transport(action,body);if(action==='notification-preferences-save'){const previous=vault.cached('notification-preferences',{})||{};await vault.remember('notification-preferences',{}, {...previous,...result});}if(action==='notification-state'){const prior=vault.cached('notifications',{});if(prior){const record=prior.items.find(row=>row.id===body.id);if(record){record.read_at||=Date.now();if(body.state==='dismiss')record.dismissed_at||=Date.now();await vault.remember('notifications',{},prior);}}}return result;}finally{if(writing)writeActivity(false,action==='training-save');}}
  const cached=vault.cached(action,body),readEpoch=vault.state.editEpoch||0;
  if(connected()&&!onlineRequired){
   try{const result=await transport(action,body);if(['bootstrap','day','templates','training-state','training-item','nutrition-shopping'].includes(action)&&(vault.state.editEpoch||0)!==readEpoch){const latest=vault.cached(action,body);if(latest!==undefined)return structuredClone(latest);}
    // Refreshing from the server must never replace unsynchronized personal edits.
    if(action==='bootstrap'&&vault.pending){const previous=vault.cached('bootstrap');if(previous){
     for(const key of ['personalPlan','ownPlan'])if(vault.state.queue.some(op=>op.target==='personal:'+(key==='ownPlan'?(previous.ownPlan?.id||'own'):'adjustments')))result[key]=previous[key];
     result.personalPlans=result.personalPlans||[];for(const operation of vault.state.queue.filter(op=>['personal-save','personal-delete'].includes(op.action))){const id=operation.payload.id||previous.personalPlan?.id;result.personalPlans=result.personalPlans.filter(row=>row.id!==id);const local=previous.personalPlans?.find(row=>row.id===id);if(local&&operation.action!=='personal-delete')result.personalPlans.push(local);if(operation.action==='personal-delete'&&result.personalPlan?.id===id)result.personalPlan=null;}
     if(vault.state.queue.some(op=>op.action==='review'))result.reviews=previous.reviews;
     if(vault.state.queue.some(op=>op.action==='profile'))result.profile=previous.profile;
    }}
    if(action==='training-state'&&vault.pending){
     const previous=vault.cached('training-state');
     const fields={session:'sessions',template:'templates',draft:'drafts',exercise:'exercises',pin:'pins',request:'requests',weight:'bodyWeights',cardio:'cardioLogs'};
     for(const operation of vault.state.queue.filter(op=>op.action==='training-save')){
      const payload=operation.payload;if(payload.kind==='settings'){result.settings=previous?.settings;continue;}
      const field=fields[payload.kind];result[field]=(result[field]||[]).filter(row=>row.id!==payload.id);const local=previous?.[field]?.find(row=>row.id===payload.id);if(local&&!payload.deleted)result[field].push(local);
     }
    }
    if(action==='training-item'&&vault.state.queue.some(op=>op.target==='training:'+body.kind+':'+body.id))return cached;
    if(action==='nutrition-shopping'&&vault.state.queue.some(op=>op.target==='shopping'))return cached;
    if(action==='day'&&vault.state.queue.some(op=>op.target==='day:'+body.date))return cached;
    if(action==='week'){
     // A month response can race a newer local save. Overlay only days still
     // pending, including edits staged before their encrypted queue write.
     for(const row of result.days||[])if(vault.state.queue.some(op=>op.target==='day:'+row.date)||vault.state.workingNutrition?.['day:'+row.date]){const local=vault.state.workingNutrition?.['day:'+row.date]?.body.day||vault.cached('day',{date:row.date});if(local){row.day=structuredClone(local);const summary=monthSummary([local]);row.totals=summary.days?summary.totals:null;row.status=summary.days?'with-entries':'unlogged';}}
     result.daysWithEntries=monthSummary(result.days).days;
    }
    if(action==='notifications'&&vault.state.notificationReads)for(const item of result.items||[])if(vault.state.notificationReads[item.id])item.read_at||=Date.now();await vault.remember(action,body,result);return result;
   }catch(error){if(retryable(error)&&cached!==undefined){scheduleRetry();return structuredClone(vault.cached(action,body)??cached);}if(!disconnected(error)){if(error.code==='client_sign_in_required'){onlineRequired=true;announce(_mgText("Sign in online to sync your encrypted changes."));}else if(['installation_revoked','installation_recovery_required'].includes(error.code)){await authorize();}else throw error;}}
  }
  if(action==='schedule-state'){
   const saved=cached||Object.entries(vault.state.cache).find(([key])=>key.startsWith('schedule-state:'))?.[1];
   if(saved){const result=structuredClone(saved),date=localDay(),entries=[...(saved.workouts||[]),...(saved.upcoming||[])],logs=vault.cached('training-state')?.sessions||[];result.today=date;result.workouts=entries.filter(row=>row.date===date);result.upcoming=entries.filter(row=>row.date>date);if(result.notice?.status==='pending'){result.notice.entries=result.notice.entries.filter(entry=>!workoutLogged(logs,result.notice.date,entry.id));if(!result.notice.entries.length)result.notice=null;}if(!result.notice){const yesterday=addCalendarDays(date,-1),missed=entries.filter(row=>row.date===yesterday&&!workoutLogged(logs,yesterday,row.id));if(missed.length)result.notice={id:yesterday,date:yesterday,status:'pending',entries:missed};}return result;}
   return {today:localDay(),timeZone:body.timeZone||'UTC',notice:null,workouts:[],upcoming:[]};
  }
  if(cached!==undefined)return structuredClone(cached);
  if(action==='day'){const boot=vault.cached('bootstrap'),calendar=Object.entries(vault.state.cache).find(([key])=>key.startsWith('schedule-state:'))?.[1]?.calendar,sourceDate=scheduleDate(body.date,calendar?.events),versions=boot?.versions?.filter(row=>row.kind==='nutrition'&&new Date(row.publishedAt).toLocaleDateString('sv-SE',{timeZone:body.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone})<=sourceDate)||[],meta=versions.sort((a,b)=>b.sequence-a.sequence)[0],plan=meta?vault.cached('version',{id:meta.id})?.version:boot?.current.nutrition;if(plan){const result={...upgradeDay({...makeDiary(plan,body.date),meals:[],assignedTemplateId:templateForDate(plan.plan,sourceDate).id,scheduleDate:sourceDate},plan),offlineDraft:true};if(action==='notifications'&&vault.state.notificationReads)for(const item of result.items||[])if(vault.state.notificationReads[item.id])item.read_at||=Date.now();await vault.remember(action,body,result);return result;}}
  if(action==='week'){const days=[];for(let date=body.start;date<=body.end;){const day=vault.cached('day',{date}),summary=day?monthSummary([day]):null;days.push({date,day:day||null,totals:summary?.days?summary.totals:null,status:summary?.days?'with-entries':'unlogged'});const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+1);date=d.toLocaleDateString('sv-SE');}return {start:body.start,end:body.end,days};}
  if(action==='training-item'){const data=vault.cached('training-state'),fields={session:'sessions',template:'templates',draft:'drafts',exercise:'exercises',pin:'pins',request:'requests',weight:'bodyWeights',cardio:'cardioLogs'};return body.kind==='settings'?data?.settings||null:data?.[fields[body.kind]]?.find(row=>row.id===body.id)||null;}
  if(action==='templates')return {templates:vault.cached('bootstrap')?.templates||[]};
  if(action==='foods')return {foods:[]};
  if(action==='nutrition-shopping')return {list:null,revision:0};
  throw new Error(pt(_mgText("This item has not been downloaded yet. Connect once to save it for offline use.")));
 }
 async function synchronize(){
  if(syncing||!connected()||!vault.enabled||!vault.unlocked||onlineRequired)return;clearTimeout(retryTimer);syncing=true;announce();
  let failedOperation='authorization',correlationId=vault.meta.id;
  try{
   await authorize();for(const id of Object.keys(vault.state.notificationReads||{})){try{await transport('notification-state',{id,state:'read'});}catch(error){if(error.code!=='not_found')throw error;}delete vault.state.notificationReads[id];await vault.persist();}for(const item of vault.state.diagnostics||[])diagnostics.set(item.correlationId,item);await sendDiagnostics();
   if(vault.state.testAssertion){await signed('device-confirm',{assertion:vault.state.testAssertion});if(!vault.unlocked)return;vault.state.testAssertion=null;await vault.persist();}
   while(vault.unlocked&&vault.state.queue.length){
    const operation=vault.state.queue[0];failedOperation=operation.action;correlationId=operation.id;
    if(operation.state==='conflict'){announce(pt(_mgText("Review your saved changes in Settings to finish saving.")));return;}
    try{
     const result=await signed('device-sync',{operationId:operation.id,action:operation.action,payload:operation.payload});
     if(!vault.unlocked)return;vault.state.queue.shift();if(!vault.state.queue.some(op=>op.target===operation.target))vault.optimistic(operation.action,operation.payload,result);await vault.persist();retryAttempt=0;
    }catch(error){if(['planner_conflict','plan_not_found','training_active_exists'].includes(error.code)){operation.state='conflict';await vault.persist();showError(new Error(pt(_mgText("This item changed on another device. Your local copy is preserved. Open Settings to choose which version to keep."))));void report(operation.action,error,operation.id);return;}throw error;}
   }
   retryAttempt=0;
  }catch(error){
   if(error.code==='local_persistence_failed')showError(error);
   else if(vault.unlocked&&!onlineRequired){retryAttempt++;if(retryAttempt>=RETRY_DELAYS.length)void (async()=>{if(disconnected(error)){try{const check=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!check.ok)return;}catch{return;}}await report(failedOperation,error,correlationId);})();if(retryable(error)||disconnected(error))scheduleRetry();else{const operation=vault.state.queue[0];if(operation){operation.state='conflict';await vault.persist();}void report(failedOperation,error,correlationId);showError(new Error(pt(_mgText("Your changes are preserved. Open Settings to review the saved item, or contact Milan."))));}}
  }finally{syncing=false;announce();}
 }
 async function onboardingRequest(action,body){
  if(connected()){
   writeActivity(true);let result;try{result=vault.enabled&&vault.unlocked?await signed('form',{formAction:action,formBody:body}):await transport('form',{formAction:action,formBody:body});}finally{writeActivity(false);}
   if(action==='view'||action==='checkin-records')await vault.remember('checkin-'+action,body,result);return result;
  }
  if(action==='view'||action==='checkin-records'){const saved=vault.cached('checkin-'+action,body);if(saved)return structuredClone(saved);}
  if(action==='started')return {ok:true};
  throw new Error(pt(_mgText("Your encrypted check-in draft stays on this device. Reconnect to submit it.")));
 }
 async function checkinContext(id){
  if(connected()){const link=await transport('checkin-link',{id}),token=new URLSearchParams(new URL(link.url).hash.slice(1)).get('token');await vault.remember('checkin-context',{id}, {token});await onboardingRequest('view',{token});return {token};}
  const context=vault.cached('checkin-context',{id});if(!context)throw new Error(pt(_mgText("Open this check-in once online to download it first.")));return context;
 }
 async function openCheckin(){
  const context=await checkinContext(),memory=new Map();let dispose;
  const get=(key,body)=>vault.enabled&&vault.unlocked?vault.cached(key,body):memory.get(key+JSON.stringify(body));
  const put=async(key,body,value)=>{if(vault.enabled&&vault.unlocked)await vault.remember(key,body,value);else memory.set(key+JSON.stringify(body),structuredClone(value));};
  try{await panel(pt(_mgText("Your check-in")),async(body)=>{
   const {startCheckin}=await import('../check-in/app.js');
   dispose=await startCheckin({app:body,api:onboardingRequest,token:context.token,clientMode:true,renderReceipt:async()=>{body.replaceChildren(e('h2',{},pt(_mgText("Check-in submitted"))),p(pt(_mgText("Your check-in reached Milan successfully. The submitted document is available in Your documents."))));await onRefresh();},storeFactory:async view=>{
    const draft={inviteId:view.inviteId};return {load:async()=>get('checkin-draft',draft),save:value=>put('checkin-draft',draft,value),saveFile:async(id,file)=>put('checkin-file',{...draft,id},{bytes:b64(await file.arrayBuffer())}),loadFile:async meta=>{const stored=get('checkin-file',{...draft,id:meta.id});return stored?new File([bytes(stored.bytes)],meta.name,{type:meta.type,lastModified:meta.lastModified}):null;},removeFile:async id=>{if(vault.unlocked){delete vault.state.cache[vault.cacheKey('checkin-file',{...draft,id})];await vault.persist();}},clear:async()=>{if(vault.unlocked){for(const key of Object.keys(vault.state.cache))if(key.startsWith('checkin-draft:')||key.startsWith('checkin-file:')&&key.includes(view.inviteId))delete vault.state.cache[key];await vault.persist();}}};
   }});checkinDispose=dispose;
  },{wide:true});}finally{dispose?.();checkinDispose=null;}
 }
 async function downloads(){
  if(downloading||!vault.enabled||!vault.unlocked||!connected())return;downloading=true;
  try{const boot=await request('bootstrap');for(const version of boot.versions)await request('version',{id:version.id});for(const version of Object.values(boot.current).filter(Boolean)){await file('file',{id:version.id,file:'document'});if(version.kind==='nutrition')await file('nutrition-pdf',{id:version.id,source:'coach'});}for(const plan of boot.personalPlans||[]){if(vault.state?.queue.some(operation=>operation.target==='personal:'+plan.id))continue;try{await file('nutrition-pdf',{id:plan.id,source:'personal',revision:plan.revision});}catch(error){if(error.code!=='planner_conflict')throw error;}}const training=await request('training-state');for(const entry of [...training.coachTemplates,...training.pastTemplates])await file('training-pdf',{id:entry.id,source:'coach',templateVersion:entry.templateVersion});for(const entry of training.templates)if(!vault.state.queue.some(op=>op.target==='training:template:'+entry.id))await file('training-pdf',{id:entry.id,source:'personal',revision:entry.revision});await request('templates');await request('foods');await request('day',{date:localDay()});if(boot.checkins.length)await checkinContext();await fetch('/assets/planner/ciqual-2025.json',{cache:'reload'});await fetch('/assets/planner/nutrition/usda-sr-2018.json',{cache:'reload'});announce(pt(_mgText("Plans downloaded for offline use.")));clearTimeout(statusTimer);statusTimer=setTimeout(()=>announce(),3000);}catch(error){if(!disconnected(error)&&connected())void report('download-plans',error,random());}finally{downloading=false;}
 }
 async function resolve(operation,useLocal){
  if(!connected())throw new Error(pt(_mgText("Connect to compare your saved change with the server.")));
  const matching=vault.state.queue.filter(op=>op.target===operation.target),latest=matching.at(-1),payload=structuredClone(latest.payload);
  if(!await confirm(useLocal?pt(_mgText("Keep my changes")):pt(_mgText("Use the server version")),useLocal?pt(_mgText("Replace your personal server copy with your latest offline changes? Your coach’s issued plan stays separate.")):pt(_mgText("Remove the pending changes for this item from this installation? Other pending changes are kept."))))return;
  let server;
  if(latest.action==='training-save')server=await transport('training-item',{kind:payload.kind,id:payload.id});else if(latest.action==='day-save')server=await transport('day',{date:payload.day.date});else if(latest.action==='personal-save'){const boot=await transport('bootstrap');server=payload.source==='own'?(boot.personalPlans||[]).find(row=>row.id===payload.id):boot.personalPlan;}else if(latest.action==='personal-delete'){const boot=await transport('bootstrap');server=boot.personalPlan?.id===payload.id?boot.personalPlan:(boot.personalPlans||[]).find(row=>row.id===payload.id);}else if(latest.action==='profile')server=(await transport('bootstrap')).profile;else if(latest.action==='nutrition-shopping-save')server=await transport('nutrition-shopping');else if(latest.action==='save-template')server=(await transport('templates')).templates.find(row=>row.id===payload.id);else throw new Error(pt(_mgText("Contact Milan to review this item. Your local change is preserved.")));
  if(useLocal){if(latest.action==='day-save')payload.day.revision=server?.revision||0;else payload.revision=server?.revision||0;}
  if(useLocal&&latest.action==='training-save'&&payload.kind==='session'&&payload.value.status==='active'&&!payload.deleted){
   const state=await transport('training-state'),other=state.sessions.find(row=>row.status==='active'&&row.id!==payload.id);
   if(other){if(!await confirm(pt(_mgText("Replace active workout")),pt(_mgText("Discard the other active workout and keep this saved workout instead?"))))return;const discard={kind:'session',id:other.id,value:other,revision:other.revision,deleted:true,operationId:random()};await vault.queue('training-save',discard,optimistic('training-save',discard),target('training-save',discard));}
  }
  vault.state.queue=vault.state.queue.filter(op=>op.target!==operation.target);
  if(useLocal)await vault.queue(latest.action,payload,optimistic(latest.action,payload),latest.target);else{if(latest.action==='nutrition-shopping-save')await vault.remember('nutrition-shopping',{},server);else if(latest.action==='training-save'){const state=await transport('training-state');await vault.remember('training-state',{},state);await vault.remember('training-item',{kind:payload.kind,id:payload.id},server);}else if(latest.action==='day-save')await vault.remember('day',{date:payload.day.date},server);else if(latest.action==='personal-save'){const boot=vault.cached('bootstrap');if(payload.source==='own'){boot.personalPlans=(boot.personalPlans||[]).filter(row=>row.id!==payload.id);if(server)boot.personalPlans.push(server);}else boot.personalPlan=server;}await vault.persist();}
  await synchronize();await onRefresh();
 }
 async function settings(content){
  const area=e('section',{class:'planner-home-card pwa-settings'},e('h2',{},pt(_mgText("Devices & offline access"))));content.append(area);
  area.append(p(vault.enabled?pt(_mgText("This installation has encrypted offline storage. Offline authorization lasts at most seven days and renews after an online authorization check.")):pt(_mgText("Offline access requires a compatible passkey and a successful airplane-mode test. Online coaching works without enabling it.")),'muted'));
  if(!vault.meta)area.append(button(pt(_mgText("Enable offline access")),safe(setup)));
  else if(!vault.meta.tested)area.append(button(pt(_mgText("Complete offline test")),safe(testInstructions)));
  else area.append(button(pt(_mgText("Download / refresh plans")),safe(downloads),'quiet'),button(pt(_mgText("Sync now")),safe(synchronize),'quiet'));
  for(const operation of vault.state?.queue.filter(row=>row.state==='conflict')||[])area.append(e('div',{class:'notice'},p(pt(_mgText("Your {item} changed on the server. Your offline copy is preserved."),{item:operation.target.split(':')[0]})),button(pt(_mgText("Keep my changes")),safe(()=>resolve(operation,true)),'quiet'),button(pt(_mgText("Use server version")),safe(()=>resolve(operation,false)),'quiet')));
  if(vault.meta)area.append(p(pt(_mgText("{count} unsynchronized changes stored on this device."),{count:vault.pending||0}),'muted'),button(pt(_mgText("Remove local data")),safe(async()=>{if(!await confirm(pt(_mgText("Remove local data")),vault.pending||vault.meta.draftCount?pt(_mgText("Unsynchronized changes or check-in drafts will be permanently lost. Remove this installation’s encrypted local data?")):pt(_mgText("Remove this installation’s downloaded plans and local encryption keys?"))))return;await vault.erase();lock(pt(_mgText("Local data removed")));}),'quiet'));
  if(connected()){try{const result=await transport('devices');for(const device of result.devices){const row=e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},device.label+(device.id===vault.meta?.id?pt(_mgText(" · this installation")):'')),p(pt(_mgText("Registered {registered} · Last online {online}"),{registered:new Date(device.created_at).toLocaleString(),online:new Date(device.last_online_at).toLocaleString()}),'muted'),p(pt(_mgText("Offline access until {date}"),{date:new Date(device.authorization_expires_at).toLocaleString()})+(device.revoked_at?pt(_mgText(" · Revoked; contact Milan to restore access")):''),'muted')));if(!device.revoked_at)row.append(button(pt("Revoke"),safe(async()=>{if(!await confirm(pt(_mgText("Revoke installation")),pt(_mgText("It will lose access when it reconnects. Existing offline authorization can last up to seven days. Only Milan can restore revoked access."))))return;await transport('device-revoke',{id:device.id});if(device.id===vault.meta?.id){vault.meta.requiresOnline=true;await vault.persist();lock(pt(_mgText("Contact Milan to restore access")));}else row.append(p(pt("Revoked.")));}),'quiet'));area.append(row);}}catch(error){area.append(p(error.message,'muted'));}}
 }
 async function file(action,body){
  const key='binary-'+action;if(['nutrition-pdf','training-pdf'].includes(action)&&body.source==='personal'&&vault.state?.queue.some(operation=>operation.target===(action==='training-pdf'?'training:template:':'personal:')+body.id)){await synchronize();if(vault.state?.queue.some(operation=>operation.target===(action==='training-pdf'?'training:template:':'personal:')+body.id))throw new Error(pt(_mgText("Your latest plan is still saving. Try downloading it again once saving finishes.")));}if(connected()){try{const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin'});if(!response.ok){const problem=await response.json().catch(()=>({}));throw Object.assign(new Error(response.status===401?pt(_mgText("Sign in online to download this file.")):response.status===409?pt(_mgText("Your latest plan is still saving. Try downloading it again once saving finishes.")):pt(_mgText("This file could not be downloaded. Try again when online."))),{code:problem.code||(response.status===401?'client_sign_in_required':'download_failed'),status:response.status});}const blob=await response.blob(),result={bytes:b64(await blob.arrayBuffer()),type:blob.type,name:response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'plan'};await vault.remember(key,body,result);return {blob,name:result.name};}catch(error){if(!disconnected(error))throw error;}}
  const cached=vault.cached(key,body);if(!cached)throw new Error(pt(_mgText("Download this file once while online to keep an encrypted offline copy.")));return {blob:new Blob([bytes(cached.bytes)],{type:cached.type}),name:cached.name};
 }
 function home(content){if(vault.meta&&!vault.meta.tested)content.prepend(e('div',{class:'notice'},p(pt(_mgText("Complete the airplane-mode test to enable offline plans."))),button(pt(_mgText("Test offline access")),safe(testInstructions),'quiet')));else if(!vault.meta)content.append(e('section',{class:'planner-home-card'},e('h2',{},pt(_mgText("Set up your app"))),p(pt(_mgText("Install the app and enable encrypted offline plans."))),button(pt(_mgText("Enable offline access")),safe(setup),'quiet'),e('a',{href:'/install',target:'_blank',rel:'noopener'},pt(_mgText("Installation instructions")))));}
 const activity=event=>{if(!event.isTrusted||document.hidden)return;lastActivity=Date.now();if(vault.unlocked){vault.meta.lastActivity=lastActivity;if(Date.now()-lastPersist>30000){lastPersist=Date.now();void vault.touch().catch(error=>{lock(error.message);});}}};
 for(const name of ['pointerdown','keydown','input','touchstart','wheel'])listen(document,name,activity,{passive:true});
 listen(document,'visibilitychange',()=>{if(document.hidden){concealed(true);if(vault.unlocked)void vault.persist();}else void (async()=>{await checkTime();if(vault.unlocked)vault.mono={wall:Date.now(),mono:performance.now()};concealed(false);void synchronize();})();});
 listen(window,'pagehide',()=>{trainingSeed=null;concealed(true);if(vault.unlocked)void vault.persist();vault.lock();clearPrivate();});
 listen(window,'pageshow',event=>{if(event.persisted){concealed(false);lock();void unlock();}});
 listen(window,'blur',()=>{concealed(true);if(vault.unlocked)void vault.persist();});
 listen(window,'focus',()=>{if(networkUnavailable)void checkConnectivity();if(!document.hidden)void (async()=>{await checkTime();if(vault.unlocked)vault.mono={wall:Date.now(),mono:performance.now()};concealed(false);void synchronize();})();});
 listen(window,'online',()=>{networkUnavailable=false;retryAttempt=0;void synchronize().then(downloads);void sendDiagnostics();announce();});
 listen(window,'offline',()=>announce());
 const timer=setInterval(()=>{if(!document.hidden)void checkTime();},10000);timer.unref?.();
 async function start(){
  try{await vault.init();}catch{storageAvailable=false;announce(pt(_mgText("Private browser storage is unavailable. Online coaching remains available.")));}
  if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>announce(pt(_mgText("Offline files could not be prepared. Online coaching remains available."))));
  if(new URLSearchParams(location.hash.slice(1)).has('setup'))await onLogin();
  else{lock();if(connected()||vault.meta?.tested)await unlock();}
 }
 const draftMemory=new Map();
 const readDraft=key=>structuredClone(vault.unlocked?vault.state.nutritionDrafts?.[key]||null:draftMemory.get(key)||null);
 const saveDraft=async(key,value)=>{if(vault.enabled&&vault.unlocked){vault.state.nutritionDrafts??={};if(value===null)delete vault.state.nutritionDrafts[key];else vault.state.nutritionDrafts[key]=structuredClone(value);await vault.persist();}else{if(value===null)draftMemory.delete(key);else draftMemory.set(key,structuredClone(value));}};
 return {dispose:()=>{draftMemory.clear();clearInterval(timer);clearTimeout(retryTimer);clearTimeout(statusTimer);clearTimeout(connectivityTimer);for(const [target,name,callback,options]of listeners)target.removeEventListener(name,callback,options);checkinDispose?.();vault.lock();cover.remove();status.remove();},start,unlock,request,saving,stageNutrition,unstageNutrition,stageTraining,unstageTraining,readDraft,saveDraft,onlineAuthentication,afterLogin,discardAuthentication:()=>{onlineAssertion?.prf?.fill(0);onlineAssertion=null;},settings,home,downloads,file,synchronize,openCheckin,checkinContext,checkinRequest:onboardingRequest,lock,vault,announce,isPending:()=>vault.pending>0,async signOut(){draftMemory.clear();if(vault.unlocked)await vault.persist();lock(pt(_mgText("Signed out")));}};
}
