import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {createIntakeMail} from '../server/onboarding-mail.js';
import {saveProfileDraft} from '../assets/planner/errors.js';

// Uses the repository's existing real database fixture, not a new schema.
function fixture(){
 const f=intakeFixture();
 f.env.ONBOARDING_DB.sqlite.exec("INSERT INTO coaching_clients(id,name,email,created_at,status,updated_at,whatsapp_phone,whatsapp_verified_phone,whatsapp_verified_at) VALUES ('client-a','Alex Example','alex@example.com',1,'active',1,'+33612345678','+33612345678',1)");
 f.env.CLIENT_PORTAL_ORIGIN='https://sandbox.app.milangrubor.com';f.env.DOMAIN_MIGRATION_STAGE='pwa';
 const planner=createCoachingPlanner({now:()=>f.now,mail:createIntakeMail({now:()=>f.now,fetch:async()=>{throw new Error('Plunk unavailable');}})});
 const api=async(action,input={})=>{const response=await planner.admin(f.env,action,{...input,clientId:'client-a'},'Coach','https://sandbox.milangrubor.com');return response.json();};
 return {f,planner,api};
}
test('disabled portal has its own error, then manual invitation works after saving',async()=>{
 const {api}=fixture();const input={identityVerified:true,delivery:'manual'};
 await assert.rejects(api('setup-invitation',input),{code:'portal_access_disabled',status:409});
 const draft=(await api('bootstrap')).profile;draft.enabled=true;await saveProfileDraft(api,draft);
 const invitation=await api('setup-invitation',input);assert.equal(invitation.manualDelivery,true);assert.equal(invitation.emailQueued,false);
});
test('repeated profile saves succeed but an outdated competing edit is rejected',async()=>{
 const {api}=fixture(),draft=(await api('bootstrap')).profile;const stale=structuredClone(draft);
 draft.enabled=true;await saveProfileDraft(api,draft);draft.guides.overview='Second save';await saveProfileDraft(api,draft);
 assert.equal((await api('bootstrap')).profile.guides.overview,'Second save');
 await assert.rejects(api('profile',stale),{code:'planner_conflict',status:409});
});
