import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {hash,random} from '../server/onboarding-core.js';
import {createHandler} from '../server/worker.js';
test('only the client shell allows same-origin framing and all client data endpoints require a session',async()=>{
 const f=intakeFixture(),handler=createHandler({now:()=>f.now}),requests=[];
 f.env.ASSETS={fetch:async request=>{requests.push(new URL(request.url).pathname);return new Response('<html>Private dashboard shell</html>',{headers:{'Content-Type':'text/html'}});}};
 const shell=await handler(new Request('https://coaching.example/client'),f.env);
 assert.equal(shell.status,200);assert.equal(requests[0],'/client.html');
 assert.match(shell.headers.get('X-Robots-Tag'),/noindex/);
 assert.match(shell.headers.get('Cache-Control'),/no-store/);
 assert.match(shell.headers.get('Content-Security-Policy'),/(?:^|;\s*)frame-ancestors 'self'(?:;|$)/);
 for(const path of ['/admin','/onboarding/contract','/cancel']){
  const page=await handler(new Request('https://coaching.example'+path),f.env);
  assert.equal(page.status,200,path);
  assert.match(page.headers.get('Content-Security-Policy'),/(?:^|;\s*)frame-ancestors 'none'(?:;|$)/,path);
 }
 const privateResponse=await f.api('client/bootstrap',{});assert.equal(privateResponse.status,401);
 const adminResponse=await f.api('admin/plans/saved-plans',{});assert.equal(adminResponse.status,401);
});
test('client session identity cannot be replaced with a request body client id',async()=>{const f=intakeFixture();f.env.ONBOARDING_DB.sqlite.exec("INSERT INTO coaching_clients(id,name,email,created_at,status,updated_at) VALUES ('client-a','Alex','alex@example.com',1,'active',1),('client-b','Other','other@example.com',1,'active',1);INSERT INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES ('client-a',1,'{}','{}',1,'Coach'),('client-b',1,'{}','{}',1,'Coach')");const token=random();await f.env.ONBOARDING_DB.prepare('INSERT INTO planner_sessions(token_hash,client_id,created_at,expires_at,last_activity_at) VALUES (?1,?2,?3,?4,?3)').bind(await hash(token),'client-a',f.now,f.now+100000).run();const result=await f.api('client/bootstrap',{clientId:'client-b'},false,{Cookie:'mg_client='+token});assert.equal(result.status,200);assert.equal(result.body.profile.clientId,'client-a');assert.equal(result.body.profile.name,'Alex');const forbidden=await f.api('client/profile',{clientId:'client-b',revision:0,enabled:true,guides:{overview:'Spoofed'}},false,{Cookie:'mg_client='+token});assert.equal(forbidden.status,409);assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT guides FROM planner_profiles WHERE client_id='client-b'").first()).guides,'{}');});
