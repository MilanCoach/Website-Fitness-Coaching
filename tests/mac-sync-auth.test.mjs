import test from 'node:test';
import assert from 'node:assert/strict';
import {activateSyncCredential,syncIdentity,canReuseLegacyCredential} from '../scripts/mac-sync-auth.mjs';
const token='only-for-tests-new-sync-credential',old='only-for-tests-old-sync-credential',unauthorised=()=>Object.assign(new Error('unauthorised'),{status:401});
test('sync credentials are scoped to one website and a mismatched Worker configuration is rejected',()=>{
 const sandbox='https://milan-grubor-test-sandbox.gruborigor55.workers.dev',other='https://milan-grubor-test.gruborigor55.workers.dev';assert.notEqual(syncIdentity(sandbox,'milan-grubor-test-sandbox').service,syncIdentity(other,'milan-grubor-test').service);assert.equal(syncIdentity(sandbox+'/','milan-grubor-test-sandbox').origin,sandbox);assert.throws(()=>syncIdentity(sandbox,'milan-grubor-test'),/do not match/);assert.throws(()=>syncIdentity(sandbox+'/onboarding#token=private','milan-grubor-test-sandbox'),/without a path/);assert.equal(canReuseLegacyCredential({origin:other+'/'},sandbox),false);assert.equal(canReuseLegacyCredential({origin:sandbox+'/'},sandbox),true);assert.equal(canReuseLegacyCredential({origin:sandbox,credentialService:'scoped'},sandbox),false);
});
test('a new credential is saved securely before remote activation and delayed authentication is retried without rotation',async()=>{
 const calls=[];let checks=0,local;const result=await activateSyncCredential({save:async value=>{local=value;calls.push('save');},configure:async value=>{assert.equal(local,value);calls.push('configure');},check:async value=>{assert.equal(value,token);if(++checks<=3)throw unauthorised();return {protocol:2};},pause:async value=>calls.push(value),create:()=>token});assert.equal(result,token);assert.deepEqual(calls,['save','configure',1000,2000,4000]);assert.equal(checks,4);
});
test('a failed activation keeps its credential and a rerun reuses it without creating or replacing another token',async()=>{
 let saved,configured=0,created=0;const options={save:async value=>{saved=value;},configure:async()=>{configured++;},check:async()=>{throw unauthorised();},pause:async()=>{},create:()=>{created++;return token;}};await assert.rejects(activateSyncCredential(options),{code:'sync_activation_pending'});assert.equal(saved,token);assert.equal(created,1);const result=await activateSyncCredential({...options,saved,check:async value=>{assert.equal(value,token);return {protocol:2};}});assert.equal(result,token);assert.equal(created,1);assert.equal(configured,1);
});
test('a valid credential is reused and a legacy credential can move to a scoped slot without a remote secret update',async()=>{
 let stored;const result=await activateSyncCredential({legacy:old,save:async value=>{stored=value;},configure:async()=>assert.fail('unnecessary remote secret change'),check:async value=>{assert.equal(value,old);return {protocol:2};},create:()=>assert.fail('unnecessary token rotation')});assert.equal(result,old);assert.equal(stored,old);
});
test('configuration or database errors abort without replacing an existing credential or weakening authentication',async()=>{
 let saves=0,updates=0;await assert.rejects(activateSyncCredential({saved:token,save:async()=>{saves++;},configure:async()=>{updates++;},check:async()=>{throw Object.assign(new Error('Database needs updating'),{status:503,code:'sync_migration_required'});}}),{code:'sync_migration_required'});assert.equal(saves,0);assert.equal(updates,0);
});
