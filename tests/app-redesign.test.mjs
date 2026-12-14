import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {greeting,homeSchedule,homeTasks,localDay,weekBounds,cardioMinutes,normaliseHomeEntry} from '../assets/planner/home-model.js';
import {appText} from '../assets/planner/app-locale.js';
import {pwaFixture,origin} from './pwa-fixture.mjs';
import {id} from '../assets/training/model.js';
import {createPortalDocuments} from '../server/portal-documents.js';
import {PrivateVault,localRecord} from '../assets/pwa/vault.js';
import {random} from '../assets/pwa/crypto.js';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
test('Home migration preserves populated workout records, receipts and the one-active-workout constraint',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE coaching_clients(id TEXT PRIMARY KEY);INSERT INTO coaching_clients VALUES(\'client-a\');');
  db.exec(await readFile(new URL('../migrations/onboarding/0016_training_logger.sql',import.meta.url),'utf8'));
  for(const kind of ['session','template','draft','exercise','pin','settings','request'])db.prepare('INSERT INTO training_items VALUES(?,?,?,?,?,?,?,?,?,?)').run('client-a',kind,kind,JSON.stringify({name:kind,notes:{client:'Preserve me'}}),7,kind==='session'?'active':'','2026-12-12',0,123,'original-'+kind);
  db.prepare('INSERT INTO training_operations VALUES(?,?,?,?,?)').run('client-a','operation','hash','{"revision":7}',123);
  const before=db.prepare('SELECT * FROM training_items ORDER BY kind').all(),receipts=db.prepare('SELECT * FROM training_operations').all();
  db.exec(await readFile(new URL('../migrations/onboarding/0017_home_progress.sql',import.meta.url),'utf8'));
  assert.deepEqual(db.prepare('SELECT * FROM training_items ORDER BY kind').all(),before);assert.deepEqual(db.prepare('SELECT * FROM training_operations').all(),receipts);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.throws(()=>db.prepare('INSERT INTO training_items VALUES(?,?,?,?,?,?,?,?,?,?)').run('client-a','session','second','{}',1,'active','',0,124,'second'));
  db.prepare('INSERT INTO training_items VALUES(?,?,?,?,?,?,?,?,?,?)').run('client-a','weight','weight','{"valueKg":80.5}',1,'','2026-12-12',0,124,'weight');assert.equal(db.prepare('SELECT COUNT(*) AS n FROM training_items').get().n,8);
 }finally{db.close();}
});
test('all local greeting boundaries use the first name and retain unicode',()=>{
 for(const [hour,key]of [[0,'late'],[4,'late'],[5,'morning'],[11,'morning'],[12,'afternoon'],[17,'afternoon'],[18,'evening'],[23,'evening']])assert.deepEqual(greeting('  Milan Grubor ',new Date(2026,11,12,hour)),{key,firstName:'Milan'});
 assert.equal(greeting('Éléonore Dupont').firstName,'Éléonore');assert.equal(greeting('').firstName,'');assert.equal(appText('fr','morning'),'Bonjour');
});
test('weekly cardio uses the local Monday boundary, ignores unfinished sets and static holds',()=>{
 const now=new Date(2026,11,13,23,59);assert.deepEqual(weekBounds(now),{start:'2026-12-07',end:'2026-12-14'});
 const state={cardioLogs:[{date:'2026-12-07',minutes:30},{date:'2026-12-13',minutes:15},{date:'2026-12-14',minutes:999},{date:'2026-12-12',minutes:999,deleted:true}],sessions:[{date:'2026-12-13',status:'complete',exercises:[{type:'distance',exerciseId:'mg:walking',setRows:[{seconds:600,completed:true},{seconds:600,completed:false}]},{type:'time',exerciseId:'mg:plank',setRows:[{seconds:60,completed:true}]}]},{date:'2026-12-13',status:'active',exercises:[{type:'distance',setRows:[{seconds:9999,completed:true}]}]}]};
 assert.equal(cardioMinutes(state,now),55);assert.equal(cardioMinutes(state,new Date(2026,11,14)),999);
});
test('Today tasks follow prescriptions and only complete on the relevant local day and template',()=>{
 const now=new Date(2026,11,12,9),date=localDay(now),schedule=homeSchedule({workouts:[{templateId:'push',weekdays:[6]},{templateId:'old',weekdays:[6]}]}),state={coachTemplates:[{id:'push',template:{name:'Push'}}],bodyWeights:[{date}],sessions:[{status:'complete',date,source:{kind:'coach',id:'pull'}}]};
 let tasks=homeTasks({schedule,state,now,checkins:[{id:'current'}]});assert.equal(tasks.length,3);assert.equal(tasks.find(row=>row.kind==='weight').complete,true);assert.equal(tasks.find(row=>row.kind==='workout').complete,false);assert.equal(tasks.find(row=>row.kind==='checkin').complete,false);
 state.sessions[0].source.id='push';tasks=homeTasks({schedule,state,now,checkinSummary:{last:{submittedAt:now.getTime()}}});assert.ok(tasks.every(row=>row.complete));
 assert.deepEqual(homeTasks({schedule:homeSchedule({weightDaily:false}),state:{},now}),[]);
});
test('Home entries reject invalid weights, durations and impossible dates',()=>{
 const now=Date.now(),date=localDay(now),value={recordedAt:now,date};
 assert.equal(normaliseHomeEntry('weight',{...value,valueKg:80.55555},now).valueKg,80.556);
 for(const valueKg of [-1,0,Infinity,1001,'no'])assert.throws(()=>normaliseHomeEntry('weight',{...value,valueKg},now));
 for(const minutes of [0,-5,Infinity,1441])assert.throws(()=>normaliseHomeEntry('cardio',{...value,minutes},now));
 assert.throws(()=>normaliseHomeEntry('weight',{...value,date:'2026-02-31',valueKg:80},now));
 assert.equal(homeSchedule().weightDaily,true);assert.equal(homeSchedule().cardio.weeklyMinutes,null);
});
test('weight and cardio saves are scoped, idempotent, revision checked and deletable',async()=>{
 const f=await pwaFixture(),value={date:localDay(f.now),recordedAt:f.now,valueKg:81.5},input={kind:'weight',id:id(),value,revision:0,operationId:id()};
 const first=await f.planner.training.save(f.env,'client-a',input,'client:client-a');assert.deepEqual(await f.planner.training.save(f.env,'client-a',input,'client:client-a'),first);
 assert.equal((await f.planner.training.state(f.env,'client-a')).bodyWeights[0].valueKg,81.5);assert.equal((await f.planner.training.state(f.env,'client-b')).bodyWeights.length,0);
 await assert.rejects(f.planner.training.save(f.env,'client-a',{...input,operationId:id()},'client:client-a'),{code:'planner_conflict'});
 await assert.rejects(f.planner.training.save(f.env,'client-a',{...input,revision:1,operationId:id()},'Coach'),{code:'training_logs_read_only'});
 await f.planner.training.save(f.env,'client-a',{...input,value:first,revision:1,deleted:true,operationId:id()},'client:client-a');assert.equal((await f.planner.training.state(f.env,'client-a')).bodyWeights.length,0);
});
test('profile preserves coach prescriptions and exercise language while food follows interface language',async()=>{
 const f=await pwaFixture(),previous=await f.planner.store.profile(f.env,'client-a'),coach=await f.planner.store.saveProfile(f.env,'client-a',{...previous,preferences:{...previous.preferences,homeSchedule:{cardio:{weeklyMinutes:150,bpmMin:120,bpmMax:135},workouts:[{templateId:'push',weekdays:[1,3,5]}]}}},'Coach',{admin:true});
 const client=await f.planner.store.saveProfile(f.env,'client-a',{...coach,preferences:{...coach.preferences,language:'de',foodLanguage:'fr',exerciseLanguage:'sr',theme:'black',homeSchedule:{weightDaily:false,cardio:{weeklyMinutes:9000}}}},'client:client-a');
 assert.equal(client.preferences.language,'de');assert.equal(client.preferences.foodLanguage,undefined);assert.equal(client.preferences.exerciseLanguage,'sr');assert.equal(client.preferences.theme,'black');assert.deepEqual(client.preferences.homeSchedule,coach.preferences.homeSchedule);
});
test('encrypted offline weight and cardio survive reopening and synchronize exactly once',async()=>{
 await localRecord.clear();const f=await pwaFixture(),registered=await f.register(),prf=crypto.getRandomValues(new Uint8Array(32)),oldNow=Date.now,oldLocation=globalThis.location;Date.now=()=>f.now;globalThis.location=new URL(origin);
 const vault=new PrivateVault();
 try{
  await vault.prepare({credentialId:f.credentialId,prf,authorization:registered,signingPrivateKey:await crypto.subtle.exportKey('jwk',f.deviceKeys.privateKey),label:'Phone',testChallenge:registered.testChallenge,id:f.installationId,salt:random()});await vault.restore(prf);await vault.enable(await f.assertion(registered.testChallenge));await f.confirm(registered);await vault.remember('training-state',{},await f.planner.training.state(f.env,'client-a'));
  for(const [kind,value]of [['weight',{valueKg:80.5}],['cardio',{minutes:25,activity:'Walking'}]]){const payload={kind,id:id(),value:{...value,date:localDay(f.now),recordedAt:f.now},revision:0,operationId:id()},response={...payload.value,id:payload.id,revision:1};await vault.queue('training-save',payload,response,'training:'+kind+':'+payload.id);}
  const ciphertext=JSON.stringify(await localRecord.get('private'));assert.ok(!ciphertext.includes('80.5'));assert.ok(!ciphertext.includes('Walking'));vault.lock();await vault.restore(prf);assert.equal(vault.cached('training-state').bodyWeights[0].valueKg,80.5);assert.equal(vault.cached('training-state').cardioLogs[0].minutes,25);
  for(const operation of vault.state.queue){const request=()=>f.signed({operationId:operation.id,action:operation.action,payload:operation.payload}),first=await f.service.client(f.env,f.identity,'device-sync',await request(),origin);assert.deepEqual(await f.service.client(f.env,f.identity,'device-sync',await request(),origin),first);}
  const state=await f.planner.training.state(f.env,'client-a');assert.equal(state.bodyWeights.length,1);assert.equal(state.cardioLogs.length,1);
 }finally{vault.lock();Date.now=oldNow;globalThis.location=oldLocation;await localRecord.clear();}
});
test('invoice document metadata excludes other clients, modes, drafts and lookalike download hosts',async()=>{
 const f=await pwaFixture();f.env.STRIPE_SECRET_KEY='sk_test_example';let n=0;
 for(const [client,mode,status,url]of [['client-a','test','paid','https://pay.stripe.com/invoice.pdf'],['client-b','test','paid','https://pay.stripe.com/other.pdf'],['client-a','live','paid','https://pay.stripe.com/live.pdf'],['client-a','test','draft','https://pay.stripe.com/draft.pdf'],['client-a','test','paid','https://evilstripe.com/invoice.pdf']]){const invoice={id:'in_'+n,total:18000,currency:'eur',number:'INV-'+n,invoice_pdf:url};await f.env.ONBOARDING_DB.prepare('INSERT INTO billing_snapshots(kind,id,mode,client_id,status,amount,currency,created_at,data,updated_at) VALUES(\'invoice\',?1,?2,?3,?4,18000,\'eur\',?5,?6,?5)').bind('in_'+n++,mode,client,status,f.now,JSON.stringify(invoice)).run();}
 const result=await createPortalDocuments().list(f.env,'client-a');assert.equal(result.invoices.length,2);assert.equal(result.invoices.filter(row=>row.url).length,1);assert.ok(result.invoices.every(row=>row.total===18000));assert.deepEqual((await createPortalDocuments().list(f.env,'client-b')).invoices.map(row=>row.id),['in_1']);
});
