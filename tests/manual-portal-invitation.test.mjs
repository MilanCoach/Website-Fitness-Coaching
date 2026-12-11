import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {createIntakeMail} from '../server/onboarding-mail.js';

const appOrigin='https://sandbox.app.milangrubor.com';
const publicOrigin='https://sandbox.milangrubor.com';
function fixture(){
 const f=intakeFixture();
 f.env.ONBOARDING_DB.sqlite.exec("INSERT INTO coaching_clients(id,name,email,created_at,status,updated_at,whatsapp_phone,whatsapp_verified_phone,whatsapp_verified_at) VALUES ('client-a','Alex Example','alex@example.com',1,'active',1,'+33612345678','+33612345678',1);INSERT INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES ('client-a',1,'{}','{}',1,'Coach')");
 f.env.CLIENT_PORTAL_ORIGIN=appOrigin;f.env.DOMAIN_MIGRATION_STAGE='pwa';
 const mail=createIntakeMail({now:()=>f.now,fetch:async()=>{throw new Error('Plunk unavailable');}});
 const planner=createCoachingPlanner({now:()=>f.now,mail});
 const issue=(input={})=>planner.admin(f.env,'setup-invitation',{clientId:'client-a',identityVerified:true,...input},'Coach',publicOrigin);
 return {...f,planner,issue};
}
const token=invitation=>new URLSearchParams(new URL(invitation.url).hash.slice(1)).get('setup');
const queued=async(f,id)=>f.env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_mail WHERE id=?1').bind('portal-setup-'+id).first();
test('manual setup is independent of Plunk and uses the existing seven-day account-bound invitation',async()=>{
 const f=fixture();
 await assert.rejects(f.issue({delivery:'manual',identityVerified:false}),{code:'verify_client_identity_first'});
 const response=await f.issue({delivery:'manual'}),invitation=await response.json();
 assert.equal(response.status,201);assert.match(response.headers.get('Cache-Control'),/no-store/);
 assert.equal(invitation.manualDelivery,true);assert.equal(invitation.emailQueued,false);assert.equal(invitation.email,'alex@example.com');
 assert.equal(new URL(invitation.url).origin,appOrigin);assert.equal(new URL(invitation.url).pathname,'/');assert.match(token(invitation),/^[a-f0-9]{64}$/);
 assert.equal(invitation.expiresAt,f.now+7*86400000);assert.ok(!(await queued(f,invitation.id)));
 const row=await f.env.ONBOARDING_DB.prepare('SELECT token_hash,created_by FROM planner_enrolments WHERE id=?1').bind(invitation.id).first();
 assert.notEqual(row.token_hash,token(invitation));assert.equal(row.created_by,'Coach');
 const context=await f.planner.auth.setupContext(f.env,token(invitation));assert.equal(context.codeRequired,true);
 const next=await (await f.issue({delivery:'manual',recovery:true})).json();assert.equal(next.recovery,true);
 await assert.rejects(f.planner.auth.setupContext(f.env,token(invitation)),{code:'setup_invitation_unavailable'});
 assert.ok(!(await queued(f,next.id)));
});
test('the existing email option still queues the invitation normally',async()=>{
 const f=fixture(),invitation=await (await f.issue()).json();
 assert.equal(invitation.emailQueued,true);assert.ok(await queued(f,invitation.id));
 assert.equal(new URL(invitation.url).origin,appOrigin);
});
