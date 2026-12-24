import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createApplicationInbox} from '../server/application-inbox.js';
import {createAdminReminders} from '../server/admin-reminders.js';
import {questionnaireDocumentModel} from '../server/onboarding-pdf-master.js';
import {normaliseQuestionnaireAnswers} from '../assets/onboarding/questionnaire-state.js';
import {dateOfBirthControl} from '../assets/onboarding/date-input.js';
import {clientWebsiteOrigin,normaliseClientMailLink} from '../server/client-address.js';
import {administratorRoute} from '../server/admin-routing.js';
import {claimSession} from '../assets/session-owner.js';
import {readFile} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';

test('missing answers retain every base question and no default units, zero or No selections',()=>{
 const model=questionnaireDocumentModel({data:{identity:{},answers:{}},createdAt:Date.UTC(2026,11,24)}),rows=model.sections.flatMap(section=>section.rows);
 for(const id of ['goals','experience','sex','heightCm','weightKg','conditionsYes','allergiesYes','medicationsYes','trainingLocation','trainingEquipment','sessions','sessionMinutes','diet','mealPlan','equipment','calories','foodBudget','weightTrend','anythingElse'])assert(rows.some(row=>row.id===id),id);
 for(const id of ['conditionsYes','allergiesYes','medicationsYes']){const row=rows.find(row=>row.id===id);assert.deepEqual(row.options.map(option=>option.value),['no','yes']);assert.deepEqual(row.selected,[]);assert.equal(row.unanswered,true);}
 assert.equal(rows.find(row=>row.id==='calories').value,undefined);assert.equal(rows.find(row=>row.id==='heightCm').value,undefined);
});
test('No, private discussion and deselected Other independently suppress stale historical details',()=>{
 const input={conditionsYes:'no',conditions:'stale injury',allergiesYes:'yes',allergies:'Lactose',medicationsYes:'no',medications:'stale medication',diet:'none',otherDiet:'stale diet',noSessionPreference:true,sessions:4,unlimitedTime:true,sessionMinutes:60,trainingLocation:['gym'],trainingEquipment:'stale equipment'};
 const clean=normaliseQuestionnaireAnswers(input);assert.equal(clean.conditions,'');assert.equal(clean.allergies,'Lactose');assert.equal(clean.medications,'');assert.equal(clean.otherDiet,'');assert.equal(clean.trainingEquipment,'');assert.equal(clean.sessions,'');assert.equal(clean.sessionMinutes,'');assert.equal(input.conditions,'stale injury');
 const model=questionnaireDocumentModel({data:{identity:{},answers:{...input,discussHealth:true}},createdAt:Date.UTC(2026,11,24)}),rows=model.sections.flatMap(section=>section.rows);
 for(const id of ['conditionsYes','allergiesYes','medicationsYes']){const row=rows.find(row=>row.id===id);assert.deepEqual(row.selected,[]);assert.equal(row.value,'Discuss privately');}
 assert(!JSON.stringify(model).includes('Lactose'));assert(!JSON.stringify(model).includes('stale'));
 const legacy=normaliseQuestionnaireAnswers({diet:'Other',otherDiet:'Pescatarian'});assert.equal(legacy.otherDiet,'Pescatarian');
});
test('keyboard birth-date entry keeps ISO storage and rejects impossible or underage dates',t=>{
 const dom=new JSDOM('<label for="birthDate">Date of birth</label><input id="birthDate" value="1998-06-15">'),previous=globalThis.document;globalThis.document=dom.window.document;t.after(()=>{globalThis.document=previous;dom.window.close();});
 const hidden=document.querySelector('#birthDate'),input=dateOfBirthControl(hidden,{min:'1926-12-24',max:'2010-12-24'});
 input.value='15061998';input.dispatchEvent(new dom.window.Event('input'));assert.equal(hidden.value,'1998-06-15');assert.equal(input.checkValidity(),true);
 input.value='31/02/1998';input.dispatchEvent(new dom.window.Event('input'));assert.equal(hidden.value,'');assert.equal(input.checkValidity(),false);
 input.value='24/12/2012';input.dispatchEvent(new dom.window.Event('input'));assert.equal(input.checkValidity(),false);
});
test('client email links use the public origin and the old administrator route preserves private fragments in the browser',async()=>{
 const env={DOMAIN_ADMIN_ORIGIN:'https://admin.milangrubor.com',DOMAIN_PUBLIC_ORIGIN:'https://milangrubor.com',ONBOARDING_ORIGIN:'https://admin.milangrubor.com'};
 assert.equal(clientWebsiteOrigin(env),'https://milangrubor.com');assert.equal(normaliseClientMailLink('https://admin.milangrubor.com/onboarding/contract#token=example-private-link',env),'https://milangrubor.com/onboarding/contract#token=example-private-link');
 assert.equal(normaliseClientMailLink('https://checkout.stripe.com/example',env),'https://checkout.stripe.com/example');
 const response=await administratorRoute(new Request('https://admin.milangrubor.com/onboarding/contract'),env,()=>{throw new Error('Must redirect');});assert.equal(response.status,302);assert.equal(response.headers.get('Location'),'https://milangrubor.com/onboarding/contract');
});
test('declining is private, separate from archive, and can be reconsidered',async()=>{
 const f=intakeFixture(),id=crypto.randomUUID();await f.env.ONBOARDING_DB.prepare("INSERT INTO coaching_applicants(id,client_id,request_hash,name,email,contact_method,created_at,updated_at,expires_at) VALUES(?1,?2,?3,'Camille','camille@example.com','whatsapp_messaging',?4,?4,?5)").bind(id,crypto.randomUUID(),crypto.randomUUID(),f.now,f.now+86400000).run();
 const inbox=createApplicationInbox({now:()=>f.now});let result=await inbox.update(f.env,{id,status:'contacted'},'Coach');assert.equal(result.application.contact_outcome,'happened');
 result=await inbox.update(f.env,{id,status:'declined',note:'Different expectations.'},'Coach');assert.equal(result.application.review_status,'declined');assert.equal(result.application.note,'Different expectations.');assert.equal(f.emails.length,0);
 result=await inbox.update(f.env,{id,status:'contacted'},'Coach');assert.equal(result.application.decision,null);assert.equal(result.application.note,'Different expectations.');
});
test('90-day reminder cleanup is idempotent and preserves occurrence limits and the next pending item',async()=>{
 const f=intakeFixture(),id='client-reminder-review',rule='rule-review',day=86400000;
 await f.env.ONBOARDING_DB.prepare("INSERT INTO coaching_clients(id,name,email,created_at,status,updated_at) VALUES(?1,'Camille','camille@example.com',?2,'onboarding',?2)").bind(id,f.now-150*day).run();
 const config={trigger:'date',startAt:f.now-150*day,time:'09:00',offsetDays:0,intervalDays:7,cadence:'completion',endAt:null,endAfterDays:null,maxOccurrences:3};
 await f.env.ONBOARDING_DB.prepare("INSERT INTO admin_reminder_rules(id,client_id,title,note,config,enabled,revision,created_at,updated_at,updated_by,change_token) VALUES(?1,?2,'Message client','',?3,1,1,?4,?4,'Coach','seed')").bind(rule,id,JSON.stringify(config),f.now-150*day).run();
 for(let ordinal=0;ordinal<2;ordinal++)await f.env.ONBOARDING_DB.prepare("INSERT INTO admin_reminder_items(id,client_id,rule_id,ordinal,source_key,source,title,note,due_at,status,completed_at,created_at,updated_at,updated_by) VALUES(?1,?2,?3,?4,?5,?6,'Private reminder','Old private note',?7,'done',?7,?7,?7,'Coach')").bind('old-'+ordinal,id,rule,ordinal,'date:'+ordinal,JSON.stringify({at:f.now-120*day}),f.now-120*day+ordinal*day).run();
 const reminders=createAdminReminders({now:()=>f.now,store:{}});await reminders.cleanup(f.env);await reminders.cleanup(f.env);let state=await reminders.state(f.env);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT completed_count FROM admin_reminder_progress WHERE rule_id=?1').bind(rule).first()).completed_count,2);assert.equal(state.items.length,1);assert.equal(state.items[0].ordinal,2);assert.equal(state.items[0].status,'pending');
 await reminders.admin(f.env,'reminder-item',{id:state.items[0].id,revision:state.items[0].revision,action:'done'},'Coach');state=await reminders.state(f.env);assert.equal(state.items.length,1);assert.equal(state.items[0].status,'done');
});
test('a second tab signs out the first without focus reclaim or clearing the new owner',()=>{
 const channels=new Map(),storage=new Map();function win(){const window=new EventTarget();window.document=new EventTarget();window.crypto=crypto;window.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};window.BroadcastChannel=class{constructor(key){this.key=key;const set=channels.get(key)||new Set();set.add(this);channels.set(key,set);}postMessage(value){for(const other of channels.get(this.key))if(other!==this)other.onmessage?.({data:value});}close(){channels.get(this.key).delete(this);}};return window;}
 const one=win(),two=win();let replaced=0;const first=claimSession('test',()=>replaced++,{win:one}),second=claimSession('test',()=>assert.fail('Second owner must stay active'),{win:two});assert.equal(replaced,1);assert.equal(first.active,false);assert.equal(second.active,true);one.dispatchEvent(new Event('focus'));assert.equal(second.active,true);first.dispose();assert.equal(second.active,true);second.dispose();
});

test('real offer, acceptance attachment and private download retain separate document states',async()=>{
 const f=intakeFixture();f.options.modernContracts=true;f.options.realPDF=true;
 f.env.ASSETS={fetch:async request=>{try{return new Response(await readFile(new URL('..'+new URL(request.url).pathname,import.meta.url)));}catch{return new Response('Not found',{status:404});}}};
 const invitation=await f.invite(),sent=await f.api('submit',f.contract(invitation.token,{stripeRecurringConsent:false,consents:{accept:true,privacy:true,health:true,media:false,whatsapp:true}}));assert.equal(sent.status,201,JSON.stringify(sent));
 let receipt=(await f.api('receipt',{receipt:sent.body.receipt})).body;
 const download=async file=>{const response=await f.service.route(new Request('https://coaching.example/api/onboarding/file',{method:'POST',headers:{Origin:'https://coaching.example','Content-Type':'application/json'},body:JSON.stringify({receipt:sent.body.receipt,file:file.id})}),f.env);assert.equal(response.status,200);return new Uint8Array(await response.arrayBuffer());};
 const offerFile=receipt.files.find(file=>file.name.endsWith('.pdf')),offerBytes=await download(offerFile),offer=await PDFDocument.load(offerBytes);assert.equal(offer.getSubject(),'Offer awaiting provider acceptance');assert.equal(f.emails.some(mail=>mail.attachments?.length),false);
 const accepted=await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true);assert.equal(accepted.status,200,JSON.stringify(accepted));receipt=(await f.api('receipt',{receipt:sent.body.receipt})).body;
 const final=await download(receipt.files.find(file=>file.id==='contract-final'));assert.equal((await PDFDocument.load(final)).getSubject(),'Accepted contract');assert(f.emails.some(mail=>mail.attachments?.length===1));
 assert.deepEqual(await download(receipt.files.find(file=>file.id==='submitted-offer')),offerBytes);
});
