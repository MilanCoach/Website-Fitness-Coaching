import test from 'node:test';
import assert from 'node:assert/strict';
import {apiErrorMessage,isAdminSessionEnded,makeApiError,saveProfileDraft} from '../assets/planner/errors.js';

test('only actual administrator authentication errors end an admin session',()=>{
 const a='admin/plans/setup-invitation';
 assert.equal(isAdminSessionEnded(a,{status:401},{code:'client_sign_in_required'}),false);
 assert.equal(isAdminSessionEnded(a,{status:401},{code:'passkey_verification_failed'}),false);
 assert.equal(isAdminSessionEnded(a,{status:401},{}),false);
 assert.equal(isAdminSessionEnded(a,{status:409},{code:'portal_access_disabled'}),false);
 assert.equal(isAdminSessionEnded(a,{status:401},{code:'unauthorised'}),true);
 assert.equal(isAdminSessionEnded(a,{status:0,type:'opaqueredirect'},{}),true);
 assert.equal(isAdminSessionEnded('view',{status:302},{}),false);
});
test('actionable messages, code preservation and unknown errors',()=>{
 assert.match(apiErrorMessage({code:'portal_access_disabled'}),/save client settings/);
 assert.match(apiErrorMessage({code:'planner_conflict'},{action:'admin/plans/profile'}),/reopen Client access & Home/);
 const error=makeApiError({code:'client_sign_in_required',requestId:'abc'},{action:'admin/plans/setup-invitation',status:401});
 assert.equal(error.code,'client_sign_in_required');assert.equal(error.status,401);assert.equal(error.requestId,'abc');assert.doesNotMatch(error.message,/administrator session has ended/i);
 assert.equal(apiErrorMessage({code:'planner_invalid_input',field:'Enter a valid quantity.'}),'Enter a valid quantity.');
 assert.equal(apiErrorMessage({code:'custom_existing'},{messages:{custom_existing:'Existing clear message.'}}),'Existing clear message.');
 assert.match(apiErrorMessage({code:'unknown_future_code'},{status:409}),/Review the latest information.*reference: unknown_future_code/);
 assert.doesNotMatch(apiErrorMessage({code:'<script>'}),/<script>/);
 assert.equal(typeof apiErrorMessage({code:'constructor'}),'string');
});
test('repeated saves use the new revision and preserve nested form bindings',async()=>{
 const draft={revision:0,enabled:true,guides:{overview:'initial'},preferences:{language:'en'}},guides=draft.guides;let revision=0;
 const api=async(action,input)=>{assert.equal(action,'profile');assert.equal(input.revision,revision);return {...input,revision:++revision};};
 await saveProfileDraft(api,draft);guides.overview='updated';await saveProfileDraft(api,draft);
 assert.equal(draft.revision,2);assert.equal(draft.guides,guides);assert.equal(draft.guides.overview,'updated');
});
test('genuine revision conflict keeps draft and its revision unchanged',async()=>{
 const draft={revision:2,guides:{overview:'unsaved'}};
 await assert.rejects(saveProfileDraft(async()=>{throw makeApiError({code:'planner_conflict'},{action:'admin/plans/profile',status:409});},draft),{code:'planner_conflict'});
 assert.equal(draft.revision,2);assert.equal(draft.guides.overview,'unsaved');
});

test('admin transport displays client authorization errors without relabeling them',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../assets/onboarding/app.js',import.meta.url),'utf8');
 const start=source.indexOf('async function api(action,body={},admin=false){'),end=source.indexOf('\nconst opening=',start);
 assert.ok(start>=0&&end>start,'Expected API function in onboarding source');
 const response={ok:false,status:401,type:'basic',json:async()=>({code:'client_sign_in_required'})};
 const api=new Function('fetch','isAdminSessionEnded','makeApiError','errorText','getLanguage',source.slice(start,end)+'\nreturn api;')(async()=>response,isAdminSessionEnded,makeApiError,{},()=> 'en');
 await assert.rejects(api('admin/plans/setup-invitation'),error=>error.code==='client_sign_in_required'&&/client is not eligible/i.test(error.message));
 response.json=async()=>({code:'unauthorised'});
 await assert.rejects(api('admin/plans/setup-invitation'),{code:'unauthorised'});
});
