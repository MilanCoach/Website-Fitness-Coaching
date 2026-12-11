import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {PrivateVault,localRecord} from '../assets/pwa/vault.js';
import {pwaFixture,origin} from './pwa-fixture.mjs';
import {random} from '../assets/pwa/crypto.js';
globalThis.location=new URL(origin);
test('personal snapshots and pending operations persist only as ciphertext and reopening needs a passkey',async()=>{
 await localRecord.clear();const f=await pwaFixture(),authorization=await f.register(),prf=crypto.getRandomValues(new Uint8Array(32)),salt=random(),vault=new PrivateVault(),oldNow=Date.now;
 Date.now=()=>f.now;
 try{
  await vault.prepare({credentialId:f.credentialId,prf,authorization,signingPrivateKey:await crypto.subtle.exportKey('jwk',f.deviceKeys.privateKey),label:'Phone',testChallenge:authorization.testChallenge,id:f.installationId,salt});
  assert.equal(vault.unlocked,false);assert.equal(vault.state,null);
  await vault.restore(prf);await vault.enable(await f.assertion(authorization.testChallenge));await vault.remember('bootstrap',{}, {profile:{name:'Private Client'},current:{},versions:[]});await vault.remember('checkin-draft',{inviteId:'test'},{data:{notes:'Private draft'}});assert.equal(vault.meta.draftCount,1);await vault.queue('review',{note:'Sensitive private note'},{id:'pending'},'review:one');
  const stored=await localRecord.get('private');assert.ok(!JSON.stringify(stored).includes('Sensitive'));assert.ok(!JSON.stringify(await localRecord.get('installation')).includes('Private Client'));
  vault.lock();const reopened=new PrivateVault();await reopened.init();assert.equal(reopened.unlocked,false);assert.equal(reopened.pending,1);await reopened.restore(prf);assert.equal(reopened.cached('bootstrap').profile.name,'Private Client');assert.equal(reopened.state.queue[0].payload.note,'Sensitive private note');
  reopened.lock();for(let i=0;i<3;i++)await reopened.failure(new Error('Bad assertion'));await assert.rejects(reopened.restore(prf),/Sign in online/);
  assert.deepEqual(await localRecord.get('private'),stored);await reopened.failure({name:'NotAllowedError'});assert.equal(reopened.meta.failures,3);
  await reopened.restore(prf,{online:true});assert.equal(reopened.pending,1);assert.equal(reopened.meta.failures,0);
 }finally{Date.now=oldNow;await localRecord.clear();}
});
