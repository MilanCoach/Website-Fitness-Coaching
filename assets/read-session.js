// Only explicitly listed reads belong here. Commands are never replayed.
export const clientReads=new Set(['bootstrap','version','training-state','training-item','schedule-state','schedule-calendar','day','week','notifications','notification-preferences','notification-target','documents','referrals','account','passkeys','devices','templates','foods','nutrition-foods','nutrition-shopping','checkin-submission','checkin-list']);
export const adminReads=new Set(['admin/list','admin/status','admin/client','admin/manifest','admin/applications/list','admin/enquiries/list','admin/checkins/list','admin/checkins/detail','admin/checkins/question-settings','admin/billing/dashboard','admin/billing/client','admin/requests/list','admin/cancellations/list','admin/cancellation-followups/get','admin/plans/review-queue','admin/plans/workspace-state','admin/referrals/dashboard','admin/referrals/client','admin/referrals/attribution','admin/retention-tasks','admin/inbox/counts','admin/plans/bootstrap','admin/plans/client','admin/plans/onboarding-note','admin/plans/activity','admin/plans/portal-state','admin/plans/sync-diagnostics','admin/plans/workouts']);
export const syncMessage=language=>({en:'Sync failed, retrying automatically',de:'Synchronisierung fehlgeschlagen, erneuter Versuch erfolgt automatisch',fr:'Échec de la synchronisation, nouvelle tentative automatique',sr:'Sinhronizacija nije uspela, ponovni pokušaj je automatski'})[String(language).split('-')[0]]||'Sync failed, retrying automatically';
export const transientReadError=error=>!error?.status&&!error?.code||error?.status>=500||error?.status===429||['service_unavailable','billing_temporarily_unavailable'].includes(error?.code);
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;

export function createReadSession({transport,isRead=()=>true,onStatus=()=>{},onRecovered=()=>{},delays=[500,1500,3000],backgroundDelays=[5000,10000,30000,60000,120000,300000],timeout=5000,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const records=new Map();let generation=0,closed=false;
 const notify=()=>onStatus([...records.values()].some(row=>row.failed));
 const keyFor=(action,body)=>action+':'+JSON.stringify(stable(body));
 function schedule(row){
  if(closed||row.timer||row.generation!==generation)return;
  const delay=backgroundDelays[Math.min(row.backgroundAttempt++,backgroundDelays.length-1)];
  row.timer=setTimer(()=>{row.timer=null;void run(row,true).catch(()=>{});},delay);row.timer?.unref?.();
 }
 async function attempt(row){
  let timer;
  try{return await Promise.race([Promise.resolve().then(()=>transport(row.action,structuredClone(row.body))),new Promise((_,reject)=>{timer=setTimer(()=>reject(Object.assign(new Error('Data request timed out'),{name:'TimeoutError'})),timeout);})]);}
  finally{clearTimer(timer);}
 }
 function run(row,background=false){
  if(row.flight)return row.flight;
  row.flight=(async()=>{
   const attempts=background?1:delays.length+1;let invalidations=0;
   for(let index=0;index<attempts;index++){
    if(index)await sleep(delays[index-1]);
    if(closed||row.generation!==generation)throw Object.assign(new Error('Session ended'),{code:'session_ended'});
    try{
     const revision=row.revision,value=await attempt(row);
     if(closed||row.generation!==generation)throw Object.assign(new Error('Session ended'),{code:'session_ended'});
     if(revision!==row.revision&&invalidations++<3){index--;continue;}
     const recovered=row.failed,previous=row.value;
     row.value=structuredClone(value);row.hasValue=true;row.valid=true;row.failed=false;row.error=null;row.backgroundAttempt=0;notify();
     if(recovered)queueMicrotask(()=>{if(!closed&&row.generation===generation)onRecovered({action:row.action,body:row.body,value:structuredClone(value),previous});});
     return structuredClone(value);
    }catch(error){
     if(closed||row.generation!==generation)throw error;
     row.error=error;
     if(!transientReadError(error)){row.failed=false;notify();throw error;}
     if(index===attempts-1){row.failed=true;notify();schedule(row);if(row.hasValue)return structuredClone(row.value);throw error;}
    }
   }
  })().finally(()=>{row.flight=null;});
  return row.flight;
 }
 async function request(action,body={}, {fresh=false,stale=false}={}){
  if(!isRead(action,body))return transport(action,body);
  const key=keyFor(action,body);let row=records.get(key);
  if(!row){row={action,body:structuredClone(body),generation,revision:0,valid:false,hasValue:false,failed:false,backgroundAttempt:0,timer:null,flight:null};records.set(key,row);}
  if(!fresh&&row.valid)return structuredClone(row.value);
  if(row.timer&&!fresh){if(row.hasValue)return structuredClone(row.value);throw row.error;}
  if(fresh&&row.timer){clearTimer(row.timer);row.timer=null;}
  const work=run(row);
  if(stale&&row.hasValue){void work.catch(()=>{});return structuredClone(row.value);}
  return structuredClone(await work);
 }
 function invalidate(actions=null){for(const row of records.values())if(!actions||(typeof actions==='function'?actions(row.action):actions.includes(row.action))){row.valid=false;row.revision++;}}
 function reset(){generation++;for(const row of records.values())clearTimer(row.timer);records.clear();notify();}
 return {request,refresh:(action,body={})=>request(action,body,{fresh:true,stale:false}),invalidate,seed(action,body,value){const row=records.get(keyFor(action,body));if(row){row.value=structuredClone(value);row.hasValue=true;}},peek:(action,body={})=>{const row=records.get(keyFor(action,body));return row?.hasValue?structuredClone(row.value):undefined;},failed:()=>[...records.values()].some(row=>row.failed),reset,dispose(){reset();closed=true;}};
}
