import {normaliseOffer} from '../assets/coaching/billing-rules.js';
import {clean,fail} from './onboarding-core.js';
import {BUSINESS} from '../assets/business-details.js';

export const DEFAULTS_KEY='admin-workspace-defaults';
const businessFields={street:'COACH_STREET',postcodeCity:'COACH_POSTCODE_CITY',phone:'COACH_PHONE',taxNumber:'COACH_TAX_NUMBER'};
export async function workspaceDefaults(env){
 const row=await env.ONBOARDING_DB.prepare('SELECT value FROM coaching_settings WHERE key=?1').bind(DEFAULTS_KEY).first(),saved=row?JSON.parse(row.value):null;
 const values={street:env.COACH_STREET||BUSINESS.street,postcodeCity:env.COACH_POSTCODE_CITY||BUSINESS.postcodeCity,phone:env.COACH_PHONE||BUSINESS.phone,taxNumber:env.COACH_TAX_NUMBER||'',monthlyMinor:20000,assessmentMinor:5000,responseHours:48,checkinChannel:'email',...saved?.values};
 if(values.businessDetailsVersion!==BUSINESS.version)Object.assign(values,{street:BUSINESS.street,postcodeCity:BUSINESS.postcodeCity,phone:BUSINESS.phone,businessDetailsVersion:BUSINESS.version});
 return {revision:saved?.revision||0,values};
}
export async function defaultsEnvironment(env){
 const {values}=await workspaceDefaults(env),result={...env,WORKSPACE_DEFAULTS:values};
 for(const [key,name]of Object.entries(businessFields))result[name]=values[key];
 return result;
}
export async function saveWorkspaceDefaults(env,input,owner,now){
 const previous=await workspaceDefaults(env);if(input.revision!==previous.revision)fail('planner_conflict',409);
 const values={};for(const key of Object.keys(businessFields))values[key]=clean(input.values?.[key]||'',300);
 for(const [key,max]of [['monthlyMinor',1000000],['assessmentMinor',5000],['responseHours',720]]){const value=Number(input.values?.[key]);if(!Number.isSafeInteger(value)||value<0||value>max||key==='responseHours'&&value<1)fail('invalid_defaults');values[key]=value;}
 if(!['email','whatsapp_manual','whatsapp'].includes(input.values?.checkinChannel))fail('invalid_delivery_channel');values.checkinChannel=input.values.checkinChannel;
 normaliseOffer({monthlyMinor:values.monthlyMinor,assessmentMinor:values.assessmentMinor});
 values.businessDetailsVersion=BUSINESS.version;
 if(values.monthlyMinor>25000&&!values.taxNumber&&!BUSINESS.vatId)fail('business_tax_number_required',409);
 const data={revision:previous.revision+1,values,updatedBy:owner,updatedAt:now};
 const row=await env.ONBOARDING_DB.prepare("INSERT INTO coaching_settings(key,value,updated_at) SELECT ?1,?2,?4 WHERE ?3=0 OR EXISTS(SELECT 1 FROM coaching_settings WHERE key=?1 AND json_extract(value,'$.revision')=?3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE json_extract(coaching_settings.value,'$.revision')=?3 RETURNING key").bind(DEFAULTS_KEY,JSON.stringify(data),input.revision,now).first();
 if(!row)fail('planner_conflict',409);return data;
}
