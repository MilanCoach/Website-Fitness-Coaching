import {adminText as t,adminFormat as format} from './text.js';

export function onboardingState(client,stamp=Date.now()){
 const contract=client.contract,state=contract?.contract_state;
 const signed=state==='complete_verified'||state==='complete'&&!(client.invites||[]).some(row=>row.kind==='guardian');
 const start=client.coachingStart||client.contractInvite?.start_date;
 const today=new Date(stamp).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
 if(!signed)return {ready:false,label:t('Awaiting signed contract'),route:{view:'client',id:client.id,tab:'documents'}};
 if(!start)return {ready:false,label:t('Start date unavailable'),route:{view:'client',id:client.id,tab:'documents'}};
 if(start>today)return {ready:false,label:format('Starts {value1}',{value1:start}),route:{view:'client',id:client.id}};
 return {ready:true,label:t('Ready to start'),route:{view:'client',id:client.id}};
}

// Coach display preferences never update a client's profile or stored SI values.
export function adminUnits(storage=globalThis.localStorage){
 try{const saved=JSON.parse(storage.getItem('mg_admin_units')||'{}');return {weightUnit:saved.weightUnit==='lb'?'lb':'kg',massUnit:['g','oz','lb'].includes(saved.massUnit)?saved.massUnit:'g',distanceUnit:saved.distanceUnit==='mi'?'mi':'km'};}catch{return {weightUnit:'kg',massUnit:'g',distanceUnit:'km'};}
}
export function saveAdminUnits(patch,storage=globalThis.localStorage){const next={...adminUnits(storage),...patch};storage.setItem('mg_admin_units',JSON.stringify(next));return adminUnits(storage);}
export const displayedWeight=(kg,unit='kg')=>Number((kg/(unit==='lb'?.45359237:1)).toFixed(2));

export function recentViewLabel(page,client,checkin){
 if(checkin)return checkin.name+' · '+t('Check-in');
 if(!client)return t(page.view==='checkins'?'Check-in review':'First conversation');
 const key=page.planTab==='portal'?'App access':({versions:'Versions',requests:'Client changes',logs:'Current records'})[page.planTab]||({training:'Training',nutrition:'Nutrition',overview:'Overview',payments:'Billing',checkins:'Check-ins',records:'Current records',schedule:'Schedule',documents:'Documents',history:'Activity',library:'Client library',reminders:'Reminders'})[page.kind||page.tab]||'Overview';
 return client.name+' · '+t(key);
}
