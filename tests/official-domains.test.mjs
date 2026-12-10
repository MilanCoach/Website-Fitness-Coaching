import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,access} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {domainRoute} from '../server/domain-routing.js';
import {prepareDomainConfig,prepareDomainPair,addresses} from '../scripts/official-domain-plan.mjs';
import {prepareDomains} from '../scripts/prepare-official-domains.mjs';
import {deploymentClientOrigin} from '../scripts/deploy-all.mjs';
import {createHandler} from '../server/worker.js';

const config=(name)=>({name,keep_vars:true,vars:{ONBOARDING_ORIGIN:'https://'+name+'.workers.dev',CLIENT_PORTAL_ORIGIN:'https://'+name+'.workers.dev',BILLING_ENVIRONMENT:name==='sandbox'?'test':'live',ONBOARDING_ACCESS_AUD:'existing-audience',TURNSTILE_SITE_KEY:'existing-widget',MAIL_FROM:'info@milangrubor.com',NYLAS_GRANT_ID:'existing-calendar'},assets:{directory:'./dist',binding:'ASSETS',run_worker_first:['/api/*']},d1_databases:[{binding:'ONBOARDING_DB',database_id:name+'-clients'},{binding:'ANALYTICS_DB',database_id:name+'-analytics'}],r2_buckets:[{binding:'ONBOARDING_FILES',bucket_name:name+'-files'}]});

test('preparation adds exact hosts, preserves resource identity and never switches client credentials',()=>{
 const live=config('live'),sandbox=config('sandbox'),before=structuredClone(live),[a,b]=prepareDomainPair(live,sandbox);
 assert.deepEqual(live,before);
 assert.equal(a.config.name,live.name);
 assert.deepEqual(a.config.d1_databases,live.d1_databases);
 assert.deepEqual(a.config.r2_buckets,live.r2_buckets);
 assert.equal(a.config.vars.CLIENT_PORTAL_ORIGIN,live.vars.CLIENT_PORTAL_ORIGIN);
 assert.equal(a.config.vars.ONBOARDING_ORIGIN,addresses.live.website);
 for(const key of ['ONBOARDING_ACCESS_AUD','TURNSTILE_SITE_KEY','MAIL_FROM','NYLAS_GRANT_ID'])assert.equal(a.config.vars[key],live.vars[key]);
 assert.deepEqual(a.config.routes.map(route=>route.pattern),['milangrubor.com','www.milangrubor.com','app.milangrubor.com','admin.milangrubor.com']);
 assert.deepEqual(b.config.routes.map(route=>route.pattern),['sandbox.milangrubor.com','sandbox.app.milangrubor.com','sandbox.admin.milangrubor.com']);
 assert.equal(a.config.assets.run_worker_first,true);
 assert.ok(a.review.accessDestinations.some(item=>item.uri==='live.workers.dev/api/onboarding/admin'));
 assert.ok(a.review.accessDestinations.some(item=>item.uri==='milangrubor.com/api/onboarding/admin'));
 assert.ok(!b.review.turnstileHosts.includes('milangrubor.com'));
 assert.deepEqual(prepareDomainConfig(a.config,'live').config,a.config);
});

test('a shared sandbox, conflicting route or already-started client switch blocks preparation',()=>{
 const live=config('live'),sandbox=config('sandbox');
 sandbox.d1_databases=live.d1_databases;
 assert.throws(()=>prepareDomainPair(live,sandbox),/separate/);
 assert.throws(()=>prepareDomainConfig({...live,routes:['milangrubor.com']},'live'),/conflicts/);
 assert.throws(()=>prepareDomainConfig({...live,vars:{...live.vars,DOMAIN_MIGRATION_STAGE:'client'}},'live'),/already in progress/);
 assert.throws(()=>prepareDomainConfig({...live,vars:{...live.vars,CLIENT_PORTAL_ORIGIN:'https://app.milangrubor.com'}},'live'),/already on an official domain/);
});

test('aliases preserve queries, retain fragment inheritance and never intercept the old client',async()=>{
 const {config:prepared}=prepareDomainConfig(config('live'),'live'),env=prepared.vars;
 for(const [url,target,status]of [
  ['https://app.milangrubor.com/?lang=de','https://live.workers.dev/client?lang=de',302],
  ['https://milangrubor.com/client.html?lang=fr','https://live.workers.dev/client?lang=fr',302],
  ['https://admin.milangrubor.com/','https://milangrubor.com/admin',302],
  ['https://www.milangrubor.com/faq?ref=CODE','https://milangrubor.com/faq?ref=CODE',308]
 ]){
  const response=domainRoute(new Request(url),env);
  assert.equal(response.status,status);
  assert.equal(response.headers.get('Location'),target);
  assert.equal(new URL(response.headers.get('Location')).hash,'');
  assert.equal(response.headers.get('Cache-Control'),'no-store');
 }
 assert.equal(domainRoute(new Request('https://live.workers.dev/client'),env),null);
 assert.equal(domainRoute(new Request('https://live.workers.dev/api/onboarding/client/auth-options',{method:'POST'}),env),null);
 assert.equal(domainRoute(new Request('https://milangrubor.com/app'),env),null);
 assert.equal(domainRoute(new Request('https://milangrubor.com/client'),{}),null);
 assert.equal(domainRoute(new Request('https://app.milangrubor.com/'),{...env,DOMAIN_MIGRATION_STAGE:'client'}),null);
 for(const address of [addresses.live.app,addresses.live.admin,addresses.live.www]){
  const response=domainRoute(new Request(address+'//attacker.example/path'),env);
  assert.notEqual(new URL(response.headers.get('Location')).hostname,'attacker.example');
 }
});

test('aliases never replay mutations or serve an installable PWA before the coordinated switch',async()=>{
 const env=prepareDomainConfig(config('live'),'live').config.vars;
 for(const host of ['https://app.milangrubor.com','https://www.milangrubor.com','https://admin.milangrubor.com'])assert.equal(domainRoute(new Request(host+'/api/onboarding/client/auth-options',{method:'POST',body:'{}'}),env).status,421);
 for(const file of ['/manifest.webmanifest','/sw.js','/assets/main.js','/api/security-config'])assert.equal(domainRoute(new Request(addresses.live.app+file),env).status,503);
 assert.equal(domainRoute(new Request(addresses.live.app),{...env,CLIENT_PORTAL_ORIGIN:addresses.live.app}).status,503);
 assert.equal(domainRoute(new Request(addresses.live.app),{...env,DOMAIN_PUBLIC_ORIGIN:'http://invalid.example'}).status,503);
});

test('the website continues serving assets and same-origin security configuration with held client origin',async()=>{
 const env={...prepareDomainConfig(config('live'),'live').config.vars,ASSETS:{fetch:async()=>new Response('Public website',{headers:{'Content-Type':'text/html'}})}},worker=createHandler();
 const serve=request=>domainRoute(request,env)||worker(request,env);
 assert.equal(await (await serve(new Request(addresses.live.website))).text(),'Public website');
 const settings=await (await serve(new Request(addresses.live.website+'/api/security-config'))).json();
 assert.equal(settings.hostname,'milangrubor.com');
 assert.equal(settings.siteKey,'existing-widget');
 assert.equal(settings.adminAuth.accessRequired,true);
});

test('deployment retains the separate configured client origin',()=>{
 const source=config('live');source.vars.ONBOARDING_ORIGIN=addresses.live.website;
 assert.equal(deploymentClientOrigin(source),'https://live.workers.dev');
 delete source.vars.CLIENT_PORTAL_ORIGIN;
 assert.equal(deploymentClientOrigin(source),addresses.live.website);
 source.vars.CLIENT_PORTAL_ORIGIN='https://app.milangrubor.com/client';
 assert.throws(()=>deploymentClientOrigin(source),/exact HTTPS/);
});

test('local preparation writes separate reviewable copies and keeps originals byte-for-byte',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'domain-preparation-test-'));
 try{
  const live='// existing local configuration\n'+JSON.stringify(config('live')),sandbox=JSON.stringify(config('sandbox'));
  await writeFile(path.join(directory,'wrangler.jsonc'),live);
  await assert.rejects(prepareDomains(directory,'prepare'),/existing local sandbox/);
  await assert.rejects(access(path.join(directory,'wrangler.domains.live.jsonc')));
  await writeFile(path.join(directory,'wrangler.test.jsonc'),sandbox);
  await prepareDomains(directory,'plan');
  await assert.rejects(access(path.join(directory,'domain-setup-review.json')));
  const report=await prepareDomains(directory,'prepare');
  assert.equal(report.clientSwitch,'HELD_FOR_PWA_AND_PASSKEY_RELEASE');
  assert.equal(await readFile(path.join(directory,'wrangler.jsonc'),'utf8'),live);
  assert.equal(await readFile(path.join(directory,'wrangler.test.jsonc'),'utf8'),sandbox);
  assert.equal(JSON.parse(await readFile(path.join(directory,'wrangler.domains.live.jsonc'),'utf8')).vars.CLIENT_PORTAL_ORIGIN,'https://live.workers.dev');
  await assert.rejects(prepareDomains(directory,'prepare'),/already exists/);
 }finally{await rm(directory,{recursive:true,force:true});}
});
