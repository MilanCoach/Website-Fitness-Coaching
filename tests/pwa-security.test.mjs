import test from 'node:test';
import assert from 'node:assert/strict';
import {pwaFixture,origin} from './pwa-fixture.mjs';
import {random,verifyAuthorization,verifyAssertion,bytes,seal,unseal,aesKey,encryptionKey,clockState,MAX_OFFLINE_MS} from '../assets/pwa/crypto.js';
import {emptyPlan,normalisePlan} from '../assets/planner/model.js';
import {createPlannerAuth} from '../server/planner-auth.js';

test('offline authorizations are signed, installation-bound and expire after seven days',async()=>{
 const f=await pwaFixture(),registration=await f.register(),publicKey=JSON.parse(f.env.PWA_OFFLINE_PUBLIC_JWK),options={installationId:f.installationId,credentialId:f.credentialId,origin,now:f.now};
 const claims=await verifyAuthorization(registration.token,publicKey,options);assert.equal(claims.exp-claims.iat,MAX_OFFLINE_MS);
 await assert.rejects(verifyAuthorization(registration.token,publicKey,{...options,installationId:random()}));
 await assert.rejects(verifyAuthorization(registration.token,publicKey,{...options,origin:'https://other.example'}));
 await assert.rejects(verifyAuthorization(registration.token,publicKey,{...options,now:f.now+MAX_OFFLINE_MS}));
 const broken=registration.token.slice(0,-3)+'AAA';await assert.rejects(verifyAuthorization(broken,publicKey,options));
 const row=await f.env.ONBOARDING_DB.prepare('SELECT payload FROM onboarding_mail WHERE id=?1').bind('device-'+f.installationId).first();assert.equal(JSON.parse(row.payload).kind,'deviceRegistered');assert.equal(JSON.parse(row.payload).to,'client-a@example.com');
});
test('offline assertions require a valid signature, exact challenge/origin and user verification',async()=>{
 const f=await pwaFixture(),challenge=random(),options={challenge,rpId:'app.coaching.example',origin,credentialId:f.credentialId,publicKey:f.credentialPublic};
 assert.equal(await verifyAssertion(await f.assertion(challenge),options),true);
 await assert.rejects(verifyAssertion(await f.assertion(challenge,{uv:false}),options));
 await assert.rejects(verifyAssertion(await f.assertion(challenge,{assertionOrigin:'https://evil.example'}),options));
 await assert.rejects(verifyAssertion(await f.assertion(random()),options));
 const broken=await f.assertion(challenge);broken.response.signature=broken.response.signature.slice(0,-3)+'AAA';await assert.rejects(verifyAssertion(broken,options));
});
test('registration requires a recent registered passkey; revoked devices need a manual restore',async()=>{
 const f=await pwaFixture();await assert.rejects(f.service.client(f.env,{...f.identity,credentialId:null},'device-register',{id:f.installationId,publicKey:f.devicePublic},origin),{code:'sign_in_again_for_devices'});
 const registration=await f.register();await f.confirm(registration);
 await f.service.admin(f.env,'device-revoke',{clientId:'client-a',id:f.installationId},'Coach');
 await assert.rejects(f.service.client(f.env,f.identity,'device-renew',await f.signed({}),origin),{code:'installation_revoked'});
 await assert.rejects(f.register(),{code:'installation_revoked'});
 await assert.rejects(f.service.admin(f.env,'device-restore',{clientId:'client-a',id:f.installationId},'Coach'),{code:'verify_client_identity_first'});
 const auth=createPlannerAuth({now:()=>f.now});await assert.rejects(auth.identity(new Request(origin+'/api/onboarding/client/bootstrap',{headers:{Cookie:'mg_client=test-session'}}),f.env),{code:'client_sign_in_required'});
 await f.service.admin(f.env,'device-restore',{clientId:'client-a',id:f.installationId,identityVerified:true},'Coach');await f.service.client(f.env,f.identity,'device-renew',await f.signed({}),origin);
});
test('sync retries are idempotent and conflicting writes never replace the server copy',async()=>{
 const f=await pwaFixture(),registration=await f.register();await f.confirm(registration);
 const plan=normalisePlan({...emptyPlan(),title:'Coach nutrition',targets:{kcal:2200,protein:160,carbs:240,fat:60}}),publication=await f.planner.store.publish(f.env,{clientId:'client-a',plan,requestId:random(),baseVersionId:null},'Coach',origin);
 const version=publication.version;const payload={source:'adjustments',baseVersionId:version.id,plan:{...plan,title:'My adjustments'},revision:0},operationId=random(),send=async(payload,id=operationId)=>f.service.client(f.env,f.identity,'device-sync',await f.signed({operationId:id,action:'personal-save',payload}),origin);
 const first=await send(payload),second=await send(payload);assert.deepEqual(first,second);assert.equal(first.revision,1);assert.equal((await f.planner.diary.personalPlan(f.env,'client-a')).revision,1);
 await assert.rejects(send({...payload,plan:{...plan,title:'Changed payload'}}),{code:'sync_operation_reused'});
 await assert.rejects(send({...payload,plan:{...plan,title:'Stale offline copy'}},random()),{code:'planner_conflict'});
 assert.equal((await f.planner.diary.personalPlan(f.env,'client-a')).plan.title,'My adjustments');assert.equal((await f.planner.store.latest(f.env,'client-a','nutrition')).plan.title,'Coach nutrition');
 const invalid=await f.signed({operationId:random(),action:'personal-save',payload});invalid.signature=random();await assert.rejects(f.service.client(f.env,f.identity,'device-sync',invalid,origin),{code:'installation_proof_invalid'});
});
test('PRF wrapping and authenticated encryption reject different keys and record substitution',async()=>{
 const secret=crypto.getRandomValues(new Uint8Array(32)),salt=random(),first=await encryptionKey(secret,salt),second=await encryptionKey(crypto.getRandomValues(new Uint8Array(32)),salt),value=await seal(first,{notes:'Private coaching data'},'installation-a:private');
 assert.ok(!JSON.stringify(value).includes('Private coaching data'));assert.deepEqual(await unseal(first,value,'installation-a:private'),{notes:'Private coaching data'});
 await assert.rejects(unseal(second,value,'installation-a:private'));await assert.rejects(unseal(first,value,'installation-b:private'));
 assert.equal(clockState({wall:100000},90000).manipulated,true);assert.equal(clockState({wall:100000,mono:5000},101000,6000).manipulated,false);
});

test('the integrated form gateway needs a valid session and cannot read another client’s invitation',async()=>{
 const f=await pwaFixture(),own=await f.api('admin/invite',{clientId:'client-a',email:'client-a@example.com',name:'Alex Example',startDate:'2026-12-25',approve:true},true);assert.equal(own.status,201);
 const token=f.newestToken('client-a@example.com'),body={formAction:'view',formBody:{token}},cookie={Cookie:'mg_client=test-session'};
 assert.equal((await f.api('client/form',body,false)).status,401);
 assert.equal((await f.api('client/form',body,false,cookie)).status,200);
 const other=await f.api('admin/invite',{clientId:'client-b',email:'client-b@example.com',name:'Other Example',startDate:'2026-12-25',approve:true},true);assert.equal(other.status,201);
 assert.equal((await f.api('client/form',{formAction:'view',formBody:{token:f.newestToken('client-b@example.com')}},false,cookie)).status,404);
 assert.equal((await f.api('client/form',{formAction:'admin/clients',formBody:{token}},false,cookie)).status,400);
 const registered=await f.register();await f.service.admin(f.env,'device-revoke',{clientId:'client-a',id:f.installationId},'Coach');
 assert.equal((await f.api('client/form',body,false,cookie)).status,401);
});
