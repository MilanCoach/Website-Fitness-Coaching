import {nutritionText as _mgText, nutritionMessage as _mgFormat} from '../planner/nutrition/locale.js';
import {aesKey,b64,bytes,clockState,encryptionKey,random,seal,unseal,verifyAuthorization,verifyAssertion} from './crypto.js';
import {diaryTotals} from '../planner/model.js';
import {hasRecordedIntake,monthSummary} from '../planner/nutrition/core.js';

const database=()=>new Promise((resolve,reject)=>{const request=indexedDB.open('mg-coaching-private-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('records');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
async function transaction(mode,work){const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('records',mode),store=tx.objectStore('records');let result;try{const request=work(store);if(request)request.onsuccess=()=>result=request.result;}catch(error){tx.abort();reject(error);return;}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error(_mgText("Local storage was interrupted")));});}finally{db.close();}}
export const localRecord={get:key=>transaction('readonly',store=>store.get(key)),set:(key,value)=>transaction('readwrite',store=>store.put(value,key)),clear:()=>transaction('readwrite',store=>store.clear())};
export class PrivateVault {
 key=null; state=null; meta=null; writes=Promise.resolve(); mono=null;
 async init(){this.meta=await localRecord.get('installation')||null;return this.meta;}
 get unlocked(){return !!this.key;}
 get enabled(){return !!this.meta?.tested;}
 get pending(){return this.state?.queue.length||this.meta?.pendingCount||0;}
 async prepare({credentialId,prf,authorization,signingPrivateKey,label,testChallenge,id,salt}){
  if(this.meta)throw new Error(_mgText("This installation already has encrypted data. Unlock or explicitly remove it first."));
  const raw=crypto.getRandomValues(new Uint8Array(32)),key=await aesKey(raw),wrapKey=await encryptionKey(prf,salt);
  this.meta={v:1,id,salt,credentialId,label,publicKey:authorization.publicKey,testChallenge,tested:false,failures:0,requiresOnline:false,clock:{wall:Date.now()},clockOffset:authorization.serverNow-Date.now(),pendingCount:0,wrappedKey:await seal(wrapKey,{key:b64(raw)},id+':key')};raw.fill(0);
  this.key=key;this.state={authorization:authorization.token,signingPrivateKey,testChallenge,testAssertion:null,cache:{},queue:[],account:null};
  await this.persist();this.lock();return this.meta;
 }
 async restore(prf,{online=false}={}){
  if(!this.meta)throw new Error(_mgText("Set up offline access while connected first."));
  if(!online&&(this.meta.requiresOnline||this.meta.failures>=3))throw new Error(_mgText("Sign in online to unlock this installation. Your encrypted changes are preserved."));
  const wrapKey=await encryptionKey(prf,this.meta.salt),wrapped=await unseal(wrapKey,this.meta.wrappedKey,this.meta.id+':key'),raw=bytes(wrapped.key),key=await aesKey(raw);raw.fill(0);
  const encrypted=await localRecord.get('private'),state=await unseal(key,encrypted,this.meta.id+':private');
  const clock=clockState(this.meta.clock,Date.now());if(clock.manipulated&&!online){this.meta.requiresOnline=true;await localRecord.set('installation',this.meta);throw Object.assign(new Error(_mgText("The device clock changed. Connect and sign in online.")),{name:'OfflineClockError'});}
  let claims;try{claims=await verifyAuthorization(state.authorization,this.meta.publicKey,{installationId:this.meta.id,credentialId:this.meta.credentialId,origin:location.origin,now:Date.now()+(this.meta.clockOffset||0),allowExpired:online});}catch(error){this.meta.requiresOnline=true;await localRecord.set('installation',this.meta);error.name='OfflineAuthorizationError';throw error;}
  this.key=key;this.state=state;this.claims=claims;this.mono={wall:Date.now(),mono:performance.now()};
  if(online){this.meta.requiresOnline=false;this.meta.failures=0;}return claims;
 }
 async validateAssertion(assertion,challenge){return verifyAssertion(assertion,{challenge,rpId:location.hostname,origin:location.origin,credentialId:this.meta.credentialId,publicKey:this.claims.credentialKey});}
 async failure(error){await this.writes.catch(()=>{});if(error?.code||['NotAllowedError','AbortError','NotSupportedError','SecurityError','OfflineAuthorizationError','OfflineClockError','OfflineCompatibilityError'].includes(error?.name))return;this.meta.failures=(this.meta.failures||0)+1;if(this.meta.failures>=3)this.meta.requiresOnline=true;await localRecord.set('installation',this.meta);}
 async persist(){
  if(!this.key||!this.state)return;
  const key=this.key,meta=structuredClone(this.meta),state=structuredClone(this.state);meta.pendingCount=state.queue.length;meta.draftCount=Object.keys(state.cache).filter(key=>key.startsWith('checkin-draft:')).length;
  const write=async()=>{const encrypted=await seal(key,state,meta.id+':private');await transaction('readwrite',store=>{store.put(encrypted,'private');store.put(meta,'installation');});};
  this.writes=this.writes.then(write,write);await this.writes;this.meta.pendingCount=meta.pendingCount;this.meta.draftCount=meta.draftCount;
 }
 async touch(){if(!this.unlocked)return;const checked=clockState(this.mono||{},Date.now(),performance.now());if(checked.manipulated){this.meta.requiresOnline=true;await this.persist();throw new Error(_mgText("The device clock changed. Sign in online."));}this.mono=checked;this.meta.clock={wall:Math.max(this.meta.clock?.wall||0,Date.now())};this.meta.lastActivity=Date.now();await this.persist();}
 lock(){this.key=null;this.state=null;this.claims=null;this.mono=null;}
 async erase(){await this.writes;this.lock();await localRecord.clear();this.meta=null;}
 async enable(assertion){this.meta.tested=true;this.meta.failures=0;this.state.testAssertion=assertion;await this.touch();}
 async renew(authorization){if(!this.unlocked)throw new Error(_mgText("Unlock first"));await verifyAuthorization(authorization.token,this.meta.publicKey,{installationId:this.meta.id,credentialId:this.meta.credentialId,origin:location.origin,now:authorization.serverNow});this.state.authorization=authorization.token;this.meta.clock={wall:Date.now()};this.meta.clockOffset=authorization.serverNow-Date.now();this.meta.requiresOnline=false;this.meta.failures=0;await this.persist();}
 cacheKey(action,body){return action+':'+JSON.stringify(action==='day'?{date:body?.date}:body);}
 cached(action,body={}){return this.state?.cache[this.cacheKey(action,body)];}
 async remember(action,body,result){if(!this.unlocked||!this.enabled)return;this.state.cache[this.cacheKey(action,body)]=structuredClone(result);await this.persist();}
 async queue(action,payload,result,target){
  if(!this.unlocked||!this.enabled)throw new Error(_mgText("Enable offline access first"));
  const previous=structuredClone(this.state);this.state.queue.push({id:random(),action,payload:structuredClone(payload),target,state:'pending'});if(result!==undefined)this.optimistic(action,payload,result);
  try{await this.persist();}catch(cause){this.state=previous;throw Object.assign(new Error(_mgText("Your device could not save these changes. Keep this screen open, free some device storage, then try saving again.")),{code:'local_persistence_failed',cause});}
 }
 optimistic(action,payload,result){
  this.state.editEpoch=(this.state.editEpoch||0)+1;
  const boot=this.cached('bootstrap');
  if(action==='training-save'){
   const data=this.cached('training-state'),fields={session:'sessions',template:'templates',draft:'drafts',exercise:'exercises',pin:'pins',request:'requests',weight:'bodyWeights',cardio:'cardioLogs'};
   if(data){if(payload.kind==='template'){data.archivedTemplates=(data.archivedTemplates||[]).filter(row=>row.id!==payload.id);if(payload.deleted)data.archivedTemplates.push(structuredClone(result));}if(payload.kind==='session'&&payload.value.legacyIdentities?.length){const hidden=new Set(payload.value.legacyIdentities);data.legacy=data.legacy.filter(row=>!hidden.has(row.identity));}if(payload.kind==='settings')data.settings=structuredClone(result);else{const field=fields[payload.kind];data[field]=(data[field]||[]).filter(row=>row.id!==payload.id);if(!payload.deleted)data[field].push(structuredClone(result));}}
   this.state.cache[this.cacheKey('training-item',{kind:payload.kind,id:payload.id})]=structuredClone(result);
  }

  if(action==='personal-save'&&boot){
   if(payload.source==='own'){boot.personalPlans=(boot.personalPlans||boot.ownPlan&&[boot.ownPlan]||[]).filter(row=>row.id!==result.id);boot.personalPlans.push(structuredClone(result));if(result.id===boot.ownPlan?.id)boot.ownPlan=structuredClone(result);}
   else boot.personalPlan=structuredClone(result);
  }
  if(action==='personal-delete'&&boot){boot.personalPlans=(boot.personalPlans||[]).filter(row=>row.id!==payload.id);if(boot.personalPlan?.id===payload.id)boot.personalPlan=null;if(boot.ownPlan?.id===payload.id)boot.ownPlan=null;}
  if(action==='review'&&boot){boot.reviews=(boot.reviews||[]).filter(row=>row.status!=='pending');boot.reviews.unshift({...structuredClone(result),...structuredClone(payload),status:'pending'});}
  if(action==='nutrition-shopping-save')this.state.cache[this.cacheKey('nutrition-shopping',{})]=structuredClone(result);
  if(action==='profile'&&boot)boot.profile=structuredClone(result);
  if(action==='day-save'){this.state.cache[this.cacheKey('day',{date:payload.day.date})]=structuredClone(result);for(const [key,summary]of Object.entries(this.state.cache))if(key.startsWith('week:')){const row=summary.days?.find(row=>row.date===payload.day.date);if(row){row.day=structuredClone(result);row.totals=hasRecordedIntake(result)?diaryTotals(result):null;row.status=row.totals?'with-entries':'unlogged';summary.daysWithEntries=monthSummary(summary.days).days;}}}
  if(action==='save-template'&&boot){const template={...result,kind:payload.kind,title:payload.snapshot.name,snapshot:payload.snapshot};boot.templates=boot.templates.filter(row=>row.id!==result.id);boot.templates.push(template);this.state.cache[this.cacheKey('templates',{})]={templates:boot.templates};if(payload.kind==='food'){const foods=this.cached('nutrition-foods')||{foods:[],recent:[]};foods.foods=(foods.foods||[]).filter(row=>row.id!==result.id);foods.foods.push({id:result.id,revision:result.revision,food:payload.snapshot});this.state.cache[this.cacheKey('nutrition-foods',{})]=foods;}}
 }
}
