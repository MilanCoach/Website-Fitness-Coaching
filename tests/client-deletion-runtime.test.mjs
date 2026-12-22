import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {intakeFixture} from './onboarding-fixture.mjs';

const quote=name=>'"'+name.replaceAll('"','""')+'"';

test('client removal completes in the Cloudflare D1 runtime and preserves signed records and other clients',async()=>{
 const f=intakeFixture(),invitation=await f.invite(),clientId=invitation.invite.clientId;
 const signed=await f.api('submit',f.contract(invitation.token));assert.equal(signed.status,201);
 const other=await f.invite('other@example.com');
 const contract=f.env.ONBOARDING_DB.sqlite.prepare("SELECT * FROM onboarding_submissions WHERE client_id=? AND kind='contract'").get(clientId);
 await f.env.ONBOARDING_DB.prepare("INSERT INTO planner_diaries(client_id,date,snapshot,revision,updated_at,updated_by) VALUES(?1,'2026-12-05','{}',1,?2,'Client')").bind(clientId,f.now).run();
 const bundle=await build({stdin:{contents:`import {createClientDeletion} from './server/client-deletion.js';const deletion=createClientDeletion({now:()=>${f.now}});export default {async fetch(request,env){try{const input=await request.json();return await deletion[new URL(request.url).pathname.slice(1)](env,input,'Coach');}catch(error){return Response.json({code:error.code||error.message},{status:error.status||503});}}};`,resolveDir:fileURLToPath(new URL('../',import.meta.url))},bundle:true,format:'esm',platform:'browser',write:false});
 const runtime=new Miniflare(convertV4MiniflareOptions({modules:true,compatibilityDate:'2026-11-08',script:bundle.outputFiles[0].text,d1Databases:['ONBOARDING_DB'],r2Buckets:['ONBOARDING_FILES']}));
 try{
  const db=await runtime.getD1Database('ONBOARDING_DB'),files=await runtime.getR2Bucket('ONBOARDING_FILES'),sqlite=f.env.ONBOARDING_DB.sqlite;
  const schema=sqlite.prepare("SELECT sql FROM sqlite_master WHERE type IN ('table','index') AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all();
  await db.batch(schema.map(row=>db.prepare(row.sql)));
  const inserts=[db.prepare('PRAGMA defer_foreign_keys = ON')];
  for(const {name}of sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()){
   for(const row of sqlite.prepare('SELECT * FROM '+quote(name)).all()){
    const columns=Object.keys(row);inserts.push(db.prepare('INSERT INTO '+quote(name)+' ('+columns.map(quote).join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...Object.values(row)));
   }
  }
  await db.batch(inserts);
  const triggers=sqlite.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' ORDER BY rowid").all();
  if(triggers.length)await db.batch(triggers.map(row=>db.prepare(row.sql)));
  for(const [key,value]of f.objects)await files.put(key,value);
  const call=async(action,input)=>{const response=await runtime.dispatchFetch('https://coaching.example/'+action,{method:'POST',body:JSON.stringify(input)});return {status:response.status,body:await response.json()};};
  const preview=await call('preview',{clientId});assert.equal(preview.status,200,JSON.stringify(preview));
  const input={id:preview.body.id,email:'client@example.com',safetySwitch:true};
  const removed=await call('confirm',input);assert.equal(removed.status,200,JSON.stringify(removed));assert.equal(removed.body.filesPending,false);
  assert.equal((await db.prepare('SELECT deleted_at FROM coaching_clients WHERE id=?').bind(clientId).first()).deleted_at,f.now);
  assert.equal(await db.prepare('SELECT client_id FROM planner_diaries WHERE client_id=?').bind(clientId).first(),null);
  assert.equal((await db.prepare('SELECT deleted_at FROM coaching_clients WHERE id=?').bind(other.invite.clientId).first()).deleted_at,null);
  assert.ok(await db.prepare('SELECT id FROM onboarding_submissions WHERE id=?').bind(contract.id).first());
  assert.deepEqual(new Uint8Array(await (await files.get('submissions/'+contract.id+'/record.json')).arrayBuffer()),f.objects.get('submissions/'+contract.id+'/record.json'));
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  assert.equal((await call('confirm',input)).status,200,'confirming the same request remains idempotent');
  const unsignedPreview=await call('preview',{clientId:other.invite.clientId});assert.equal(unsignedPreview.status,200);
  const unsigned=await call('confirm',{id:unsignedPreview.body.id,email:'other@example.com',safetySwitch:true});assert.equal(unsigned.status,200,JSON.stringify(unsigned));
  assert.equal((await db.prepare('SELECT deleted_at FROM coaching_clients WHERE id=?').bind(other.invite.clientId).first()).deleted_at,f.now);
 }finally{await runtime.dispose();}
});
