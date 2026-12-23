import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {administratorRoute} from '../server/admin-routing.js';
import {administratorURL} from '../server/admin-address.js';
import {isAdministratorPage, administratorPath} from '../assets/admin/address.js';
import {safeOwnerVariables, publicReviewedMessage} from '../server/email-policy.js';
import {applicationDashboardURL} from '../server/application-inbox.js';
import {enquiryDashboardURL} from '../server/enquiry-inbox.js';
import {createHandler} from '../server/worker.js';
import {intakeFixture} from './onboarding-fixture.mjs';

const env = {DOMAIN_ADMIN_ORIGIN:'https://admin.milangrubor.com', DOMAIN_PUBLIC_ORIGIN:'https://milangrubor.com', ONBOARDING_ORIGIN:'https://milangrubor.com'};

test('the real administrator HTML boots at the dedicated root and preserves root navigation', async () => {
  const handler = createHandler(), config = {...env, ASSETS:{fetch:async () => new Response(await readFile(new URL('../onboarding.html',import.meta.url)),{headers:{'Content-Type':'text/html; charset=utf-8','Content-Length':'999','ETag':'old'}})}};
  const response = await administratorRoute(new Request(env.DOMAIN_ADMIN_ORIGIN+'/?sign_in=123'),config,next=>handler(next,config));
  assert.equal(response.status,200); assert.equal(response.headers.get('Location'),null); assert.equal(response.headers.get('ETag'),null);
  const dom = new JSDOM(await response.text(),{url:env.DOMAIN_ADMIN_ORIGIN+'/?sign_in=123#view=payments'});
  assert.ok(dom.window.document.querySelector('#app'));
  assert.equal(isAdministratorPage(dom.window.document,dom.window.location),true);
  const base = administratorPath(dom.window.location,dom.window.document);
  dom.window.history.replaceState(null,'',base+'#view=inbox&tab=applications');
  assert.equal(dom.window.location.href,env.DOMAIN_ADMIN_ORIGIN+'/#view=inbox&tab=applications');
  dom.window.close();
});

test('old page aliases return to the administrator root without replaying form submissions',async()=>{
  for(const origin of [env.DOMAIN_PUBLIC_ORIGIN,env.DOMAIN_ADMIN_ORIGIN])for(const path of ['/admin','/admin/','/admin.html','/onboarding/admin']){
    const response=await administratorRoute(new Request(origin+path+'?lang=fr'),env,()=>assert.fail('alias must not invoke application'));
    assert.equal(response.status,302);assert.equal(response.headers.get('Location'),env.DOMAIN_ADMIN_ORIGIN+'/?lang=fr');
    assert.equal((await administratorRoute(new Request(origin+path,{method:'POST',body:'private'}),env,()=>assert.fail())).status,421);
  }
});

test('administrator API calls keep their original origin, method, headers and body',async()=>{
  let called=0;
  const request=new Request(env.DOMAIN_ADMIN_ORIGIN+'/api/onboarding/admin/list',{method:'POST',headers:{Origin:env.DOMAIN_ADMIN_ORIGIN,'Content-Type':'application/json','Cf-Access-Jwt-Assertion':'unchanged-test-value'},body:'{"filter":"active"}'});
  const response=await administratorRoute(request,env,async next=>{called++;assert.equal(next,request);assert.equal(next.headers.get('Origin'),env.DOMAIN_ADMIN_ORIGIN);assert.equal(next.headers.get('Cf-Access-Jwt-Assertion'),'unchanged-test-value');assert.equal(await next.text(),'{"filter":"active"}');return Response.json({ok:true});});
  assert.equal(called,1);assert.deepEqual(await response.json(),{ok:true});
});

test('moving an API onto the administrator hostname keeps Access mandatory',async()=>{
  const f=intakeFixture(),config={...f.env,...env,ONBOARDING_REQUIRE_ACCESS:'true',ONBOARDING_ACCESS_ISSUER:'https://coaching-team.cloudflareaccess.com',ONBOARDING_ACCESS_AUD:'existing-audience'};
  const request=new Request(env.DOMAIN_ADMIN_ORIGIN+'/api/onboarding/admin/list',{method:'POST',headers:{Origin:env.DOMAIN_ADMIN_ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+f.env.ONBOARDING_ADMIN_PASSWORD},body:'{}'});
  const response=await administratorRoute(request,config,next=>f.service.route(next,config));
  assert.equal(response.status,401);assert.equal((await response.json()).code,'unauthorised');
});

test('administrator sign-out retains a root sign-in link and public sign-out keeps its legacy route',async()=>{
  const handle=async()=>new Response('<html><body></body></html>',{headers:{'Content-Type':'text/html'}});
  const response=await administratorRoute(new Request(env.DOMAIN_ADMIN_ORIGIN+'/onboarding/signed-out?reason=logout'),env,handle);
  const dom=new JSDOM(await response.text(),{url:env.DOMAIN_ADMIN_ORIGIN+'/onboarding/signed-out?reason=logout'});
  assert.equal(administratorPath(dom.window.location,dom.window.document),'/');
  const publicDom=new JSDOM('<html></html>',{url:env.DOMAIN_PUBLIC_ORIGIN+'/onboarding/signed-out'});
  assert.equal(administratorPath(publicDom.window.location,publicDom.window.document),'/admin');
  dom.window.close();publicDom.window.close();
});

test('dedicated administration does not publish client APIs or affect unrelated hostnames',async()=>{
  for(const path of ['/api/onboarding/client/auth-options','/api/onboarding/sync/status','/api/book','/client']){
    assert.equal((await administratorRoute(new Request(env.DOMAIN_ADMIN_ORIGIN+path),env,()=>assert.fail())).status,404);
  }
  assert.equal(await administratorRoute(new Request('https://admin.milangrubor.com.attacker.example/'),env,()=>assert.fail()),null);
  assert.equal(await administratorRoute(new Request(env.DOMAIN_PUBLIC_ORIGIN+'/'),env,()=>assert.fail()),null);
});

test('owner, application and enquiry alerts link directly to the configured administrator domain',()=>{
  const id='12345678-1234-1234-1234-123456789abc';
  assert.equal(administratorURL(env),env.DOMAIN_ADMIN_ORIGIN+'/');
  assert.equal(safeOwnerVariables(env,'new_booking').dashboardUrl,env.DOMAIN_ADMIN_ORIGIN+'/');
  assert.equal(applicationDashboardURL(env,id),env.DOMAIN_ADMIN_ORIGIN+'/#view=applications&id='+id);
  assert.equal(enquiryDashboardURL(env,id),env.DOMAIN_ADMIN_ORIGIN+'/#view=inbox&tab=enquiries&id='+id);
  const message=publicReviewedMessage('bookingOwner',{to:'coach@example.com'},env);
  assert.ok(message.body.includes(env.DOMAIN_ADMIN_ORIGIN+'/'));assert.equal(message.body.includes('milangrubor.com/admin'),false);
  assert.equal(administratorURL({ONBOARDING_ORIGIN:'https://legacy.example'}),'https://legacy.example/admin');
});
