import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';

test('a removal database failure returns a log reference, leaves the client intact and permits retry',async t=>{
 const f=intakeFixture(),inv=await f.invite(),db=f.env.ONBOARDING_DB;
 const preview=await f.api('admin/client-delete-preview',{clientId:inv.invite.clientId},true);assert.equal(preview.status,200);
 const logs=[];t.mock.method(console,'error',(...values)=>logs.push(values));
 const failure=t.mock.method(db,'batch',async()=>{throw new Error('D1_ERROR: simulated metadata failure');});
 const input={id:preview.body.id,email:'client@example.com',safetySwitch:true},removed=await f.api('admin/client-delete-confirm',input,true);
 assert.equal(removed.status,503);assert.equal(removed.body.code,'service_unavailable');assert.match(removed.body.requestId,/^[a-f0-9-]{36}$/);
 assert.equal(JSON.stringify(removed.body).includes('D1_ERROR'),false);
 const log=logs.find(values=>values[0]==='Client removal request failed');assert.ok(log);assert.equal(log[1].requestId,removed.body.requestId);assert.equal(log[1].path,'/api/onboarding/admin/client-delete-confirm');assert.match(log[1].message,/simulated metadata failure/);
 assert.equal(JSON.stringify(log).includes('client@example.com'),false);
 assert.equal(db.sqlite.prepare('SELECT deleted_at FROM coaching_clients WHERE id=?').get(inv.invite.clientId).deleted_at,null);
 assert.equal(db.sqlite.prepare('SELECT completed_at FROM client_deletion_requests WHERE id=?').get(preview.body.id).completed_at,null);
 failure.mock.restore();assert.equal((await f.api('admin/client-delete-confirm',input,true)).status,200);
});

test('removal uses documented batched schema statements and leaves Cloudflare internal tables alone',async t=>{
 const f=intakeFixture(),inv=await f.invite(),db=f.env.ONBOARDING_DB;
 db.sqlite.exec('CREATE TABLE _cf_test_metadata (id TEXT PRIMARY KEY, client_id TEXT)');
 const preview=await f.api('admin/client-delete-preview',{clientId:inv.invite.clientId},true),prepare=db.prepare.bind(db),queries=[];
 t.mock.method(db,'prepare',sql=>{assert.doesNotMatch(sql,/\bpragma_(?:table_info|foreign_key_list)\s*\(/i);queries.push(sql);return prepare(sql);});
 const removed=await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'client@example.com',safetySwitch:true},true);assert.equal(removed.status,200,JSON.stringify(removed));
 assert.ok(queries.some(sql=>sql.startsWith('PRAGMA table_info(')));assert.ok(queries.some(sql=>sql.startsWith('PRAGMA foreign_key_list(')));
 assert.ok(queries.every(sql=>!sql.includes('_cf_test_metadata')));
 assert.ok(db.sqlite.prepare("SELECT name FROM sqlite_master WHERE name='_cf_test_metadata'").get());
});
