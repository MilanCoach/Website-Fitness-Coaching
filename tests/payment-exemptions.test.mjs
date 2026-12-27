import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {billingFixture} from './billing-fixture.mjs';
import {paymentExemption} from '../server/payment-exemptions.js';
import {activateReadyClients} from '../server/client-lifecycle.js';
import {createReferrals} from '../server/referrals.js';
import {notifyClient} from '../server/client-notifications.js';
import {paymentExemptionCard} from '../assets/admin/payment-exemption.js';
import {applyContractExemption} from '../assets/onboarding/payment-exemption.js';
import {bankPaymentSummary} from '../server/coaching-bank-payments.js';
import {PDFDocument} from 'pdf-lib';

const owner='owner@example.com';
async function freeInvitation(f){
 f.options.modernContracts=true;
 const result=await f.api('admin/invite',{email:'client@example.com',name:'Client Example',startDate:'2026-12-25',approve:true,paymentExempt:true},true);
 assert.equal(result.status,201,JSON.stringify(result));
 return {clientId:result.body.clientId,token:f.newestToken()};
}
async function freeContract(f,invitation){
 const view=await f.api('view',{token:invitation.token});assert.equal(view.status,200,JSON.stringify(view));
 const input=f.contract(invitation.token,{paymentExemptionVersion:view.body.paymentExemption.version,paymentMethodPreference:'none',stripeRecurringConsent:false,consents:{accept:true,privacy:true,whatsapp:true,health:true,media:true}});
 const sent=await f.api('submit',input);assert.equal(sent.status,201,JSON.stringify(sent));
 const receipt=await f.api('receipt',{receipt:sent.body.receipt});assert.equal(receipt.status,200,JSON.stringify(receipt));
 return {sent:sent.body,receipt:receipt.body,input};
}
const state=f=>paymentExemption(f.env,f.row.client_id);
const enable=f=>f.payments.exemptions.update(f.env,{clientId:f.row.client_id,enabled:true},owner);

test('only an authenticated administrator can assign the reserved payment label',async()=>{
 const f=intakeFixture(),invitation=await f.invite();
 const denied=await f.api('admin/billing/payment-exemption',{clientId:invitation.invite.clientId,enabled:true});assert.ok([401,403].includes(denied.status));
 assert.equal((await paymentExemption(f.env,invitation.invite.clientId)).enabled,false);
 const forged=await f.api('submit',f.contract(invitation.token,{paymentExempt:true,paymentMethodPreference:'none',stripeRecurringConsent:false,consents:{accept:true,privacy:true,whatsapp:true,health:true,media:true}}));
 assert.equal(forged.status,400);assert.equal(forged.body.code,'payment_method_required');
 assert.equal((await paymentExemption(f.env,invitation.invite.clientId)).enabled,false);
});

test('a selected new client follows the contract and questionnaire flow without Stripe or a fictitious payment',async()=>{
 const f=intakeFixture(),invitation=await freeInvitation(f),{sent,receipt}=await freeContract(f,invitation);
 assert.equal(receipt.paymentExemption.enabled,true);assert.equal(receipt.paymentStatus,'exempt');assert.equal(receipt.contractState,'provider_pending');
 assert.equal(await f.env.ONBOARDING_DB.prepare('SELECT * FROM billing_accounts').first(),null);
 let list=await f.api('admin/list',{},true);assert.equal(list.body.clients[0].lifecycle,'onboarding');
 const accepted=await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true);assert.equal(accepted.status,200,JSON.stringify(accepted));
 const freeCheckout=await f.api('checkout',{receipt:sent.receipt});assert.equal(freeCheckout.status,200,JSON.stringify(freeCheckout));assert.equal(freeCheckout.body.paymentStatus,'exempt');
 assert.equal((await f.api('admin/list',{},true)).body.clients[0].lifecycle,'onboarding','The questionnaire remains required.');
 const questionnaire=await f.api('admin/questionnaire',{clientId:invitation.clientId},true);assert.equal(questionnaire.status,201,JSON.stringify(questionnaire));
 const submitted=await f.api('submit',{token:f.newestToken(),attempt:'1'.repeat(64),accurate:true,identity:f.contract('').identity,attachments:[],answers:{goals:'Improve strength',experience:'1to2',sex:'M',heightCm:191,weightKg:80,discussHealth:true,trainingLocation:['gym'],gym:'My gym',sessions:3,sessionMinutes:60,availabilityRestrictions:'No Tuesdays'}});
 assert.equal(submitted.status,201,JSON.stringify(submitted));
 list=await f.api('admin/list',{},true);assert.equal(list.body.clients[0].lifecycle,'onboarding','A completed questionnaire does not start coaching before its agreed date.');f.setNow(Date.parse('2026-12-25T00:00:00+01:00'));list=await f.api('admin/list',{},true);assert.equal(list.body.clients[0].lifecycle,'active');assert.equal(list.body.clients[0].paymentExemption.enabled,true);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT COUNT(*) AS n FROM onboarding_submissions WHERE payment_status='paid'").first()).n,0);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM referral_invoice_applications').first()).n,0);
});

test('exemption is scoped to the selected client and Stripe environment',async()=>{
 const f=intakeFixture(),selected=await freeInvitation(f),other=await f.invite('other@example.com');
 assert.equal((await paymentExemption(f.env,selected.clientId)).enabled,true);assert.equal((await paymentExemption(f.env,other.invite.clientId)).enabled,false);
 assert.equal((await paymentExemption({...f.env,STRIPE_SECRET_KEY:'sk_live_fixture'},selected.clientId)).enabled,false);
});

test('an exemption change requires the client to reload the contract before submitting',async()=>{
 const f=intakeFixture(),invitation=await freeInvitation(f),view=(await f.api('view',{token:invitation.token})).body;
 const removed=await f.api('admin/billing/payment-exemption',{clientId:invitation.clientId,enabled:false,version:view.paymentExemption.version},true);assert.equal(removed.status,200);
 const result=await f.api('submit',f.contract(invitation.token,{paymentExemptionVersion:view.paymentExemption.version}));assert.equal(result.status,409);assert.equal(result.body.code,'payment_exemption_changed_reload');
});

test('the invitation checkbox can remove the exemption while replacing an unaccepted offer',async()=>{
 const f=intakeFixture(),invitation=await freeInvitation(f);await freeContract(f,invitation);
 const replacement=await f.api('admin/invite',{clientId:invitation.clientId,email:'client@example.com',name:'Client Example',startDate:'2026-12-25',approve:true,replaceOffer:true,paymentExempt:false},true);
 assert.equal(replacement.status,201,JSON.stringify(replacement));assert.equal((await paymentExemption(f.env,invitation.clientId)).enabled,false);
 const view=(await f.api('view',{token:f.newestToken()})).body;assert.equal(view.snapshot.paymentExempt,undefined);assert.equal(view.paymentExemption.version,2);
});

test('payment exemption still requires every guardian approval and authority check',async()=>{
 const f=intakeFixture(),invitation=await freeInvitation(f),body=f.contract(invitation.token,{paymentExemptionVersion:1,paymentMethodPreference:'none',stripeRecurringConsent:false,consents:{accept:true,privacy:true,whatsapp:true,health:true,media:true}});
 body.identity.birthDate='2009-01-15';body.identity.guardianName='First Guardian';body.identity.guardianEmail='guardian@example.com';
 const result=await f.api('submit',body);assert.equal(result.status,201,JSON.stringify(result));const receipt=(await f.api('receipt',{receipt:result.body.receipt})).body;
 assert.equal(receipt.contractState,'guardian_pending');assert.equal((await f.api('checkout',{receipt:result.body.receipt})).status,409);
 await activateReadyClients(f.env,f.now,invitation.clientId);assert.equal((await f.api('admin/list',{},true)).body.clients[0].lifecycle,'onboarding');
});

test('applying the label stops a future Stripe schedule and survives late authorisation events',async()=>{
 const f=await billingFixture();await f.authorise();const sessions=f.models.sessions.length;
 const exemption=await enable(f);assert.equal(exemption.enabled,true);assert.equal(f.models.schedules[0].status,'canceled');
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT status FROM billing_accounts').first()).status,'payment_exempt');
 const calls=f.calls.length;assert.equal((await f.checkout()).paymentStatus,'exempt');assert.equal(f.calls.length,calls);assert.equal(f.models.sessions.length,sessions);
 await f.webhook('checkout.session.completed',{object:{...f.models.sessions[0],customer:'cus_fixture'}});
 assert.equal(f.models.schedules.length,1);assert.equal(f.models.schedules[0].status,'canceled');
});

test('an active subscription is stopped without refunding real payments or inflating revenue',async()=>{
 const f=await billingFixture();await f.authorise();f.activate();await f.payments.sync.reconcile(f.env,f.row.client_id);
 const before=await (await f.payments.reports.admin(f.env,'dashboard',{},owner,'https://coaching.example')).json();assert.ok(before.metrics.contractMrr>0);
 await enable(f);assert.equal(f.models.subscriptions[0].status,'canceled');assert.equal(f.models.creditNotes.length,0);
 await f.payments.sync.reconcile(f.env,f.row.client_id);
 const after=await (await f.payments.reports.admin(f.env,'dashboard',{},owner,'https://coaching.example')).json();
 assert.equal(after.metrics.contractMrr,0);assert.equal(after.metrics.revenueAfterRefunds,before.metrics.revenueAfterRefunds);assert.equal(after.metrics.refunds,0);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT payment_status FROM onboarding_submissions WHERE id=?1').bind(f.row.id).first()).payment_status,'exempt');
});

test('a released Stripe schedule is followed to its still-live subscription even before local reconciliation',async()=>{
 const f=await billingFixture();await f.authorise();f.activate();f.models.schedules[0].status='released';f.models.schedules[0].released_subscription=f.models.subscriptions[0].id;delete f.models.schedules[0].subscription;
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT subscription_id FROM billing_accounts').first()).subscription_id,null);
 await enable(f);assert.equal(f.models.subscriptions[0].status,'canceled');assert.equal((await state(f)).enabled,true);
});

test('unsettled invoices and in-flight collections must be resolved before exemption',async()=>{
 for(const pending of ['invoice','charge']){
  const f=await billingFixture();await f.authorise();f.activate(pending==='invoice'?{status:'open'}:{chargeStatus:'pending'});await f.payments.sync.reconcile(f.env,f.row.client_id);
  await assert.rejects(enable(f),{code:'payment_exemption_unsettled_payment'});assert.equal((await state(f)).blocked,false);assert.equal(f.models.subscriptions[0].status,'active');
 }
});

test('a lost Stripe cancellation response stays pending and retry completes it once',async()=>{
 const f=await billingFixture();await f.authorise();const cancel=f.stripe.subscriptionSchedules.cancel;let once=true;
 f.stripe.subscriptionSchedules.cancel=async(...args)=>{const result=await cancel(...args);if(once){once=false;throw Object.assign(new Error('Connection interrupted'),{code:'network_interrupted'});}return result;};
 await assert.rejects(enable(f),{code:'network_interrupted'});assert.equal((await state(f)).pending,true);
 await assert.rejects(f.checkout(),{code:'payment_exemption_pending'});
 await f.payments.exemptions.periodic(f.env);assert.equal((await state(f)).enabled,true);assert.equal(f.models.schedules.length,1);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT COUNT(*) AS n FROM billing_audit WHERE action='payment_exemption_enabled'").first()).n,1);
});

test('a collection created during cancellation cannot be hidden behind a successful exemption',async()=>{
 const f=await billingFixture();await f.authorise();const cancel=f.stripe.subscriptionSchedules.cancel;
 f.stripe.subscriptionSchedules.cancel=async(...args)=>{const result=await cancel(...args);f.models.invoices.push({id:'in_racing',status:'open',total:20000,amount_remaining:20000});return result;};
 await assert.rejects(enable(f),{code:'payment_exemption_unsettled_payment'});assert.equal((await state(f)).pending,true);
 f.models.invoices[0].status='paid';f.models.invoices[0].amount_remaining=0;await f.payments.exemptions.periodic(f.env);assert.equal((await state(f)).enabled,true);
});

test('an accepted free offer includes the exemption in its real downloadable PDF',async()=>{
 const f=intakeFixture(),invitation=await freeInvitation(f);f.options.realPDF=true;
 f.env.ASSETS={async fetch(request){const path=new URL(request.url).pathname;if(!path.startsWith('/assets/onboarding/'))return new Response('',{status:404});return new Response(readFileSync(new URL('..'+path,import.meta.url)));}};
 const {receipt}=await freeContract(f,invitation),row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1').bind(receipt.id).first(),manifest=JSON.parse(new TextDecoder().decode(f.objects.get(row.manifest_key))),file=manifest.files.find(file=>file.id==='document'),pdf=await PDFDocument.load(f.objects.get(file.key));
 assert.ok(pdf.getPageCount()>1);assert.match(pdf.getTitle(),/offer/i);
 const record=JSON.parse(new TextDecoder().decode(f.objects.get('submissions/'+row.id+'/record.json')));
 assert.equal(record.data.stripeRecurringConsent,false);assert.match(record.snapshot.sections[0].paragraphs[0],/exempt from payment/);
 assert.equal((await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true)).status,200);
 const final=JSON.parse(new TextDecoder().decode(f.objects.get(row.manifest_key))).files.find(file=>file.id==='contract-final');assert.ok(final);assert.ok((await PDFDocument.load(f.objects.get(final.key))).getPageCount()>1);
});

test('legacy bank accounts do not accrue fees for an exemption interval after its removal',()=>{
 const record={snapshot:{startDate:'2026-04-10',offer:{monthlyMinor:20000}}},payments=[{period_start:'2026-04-10',amount:20000}];
 const summary=bankPaymentSummary(record,payments,'2026-06-15',{exemptions:[{from:'2026-05-10',through:'2026-06-09'}]});
 assert.equal(summary.outstanding,20000);assert.equal(summary.currentFee,20000);assert.equal(summary.nextDate,'2026-06-10');
});

test('removing the label never charges free periods and allows fresh authorisation from today',async()=>{
 const f=await billingFixture();await f.authorise();await enable(f);const oldSession=structuredClone(f.models.sessions[0]);
 f.setNow(Date.parse('2027-03-01T10:00:00Z'));const before=f.calls.length;
 const disabled=await f.payments.exemptions.update(f.env,{clientId:f.row.client_id,enabled:false,version:(await state(f)).version},owner);assert.equal(disabled.enabled,false);assert.equal(f.calls.length,before);
 await f.webhook('checkout.session.completed',{object:{...oldSession,customer:'cus_fixture'}});assert.equal(f.models.schedules.length,1);
 await f.webhook('checkout.session.expired',{object:{...oldSession,status:'expired',customer:'cus_fixture'}});
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT status FROM billing_accounts').first()).status,'not_started','An expired checkout from the old paid period cannot rewrite the restarted account.');
 await f.authorise();assert.equal(f.models.schedules.length,2);assert.equal(f.models.schedules[1].phases[0].start_date,Math.floor(Date.parse('2027-03-01T11:00:00Z')/1000));
 assert.equal(f.models.schedules[1].phases[0].add_invoice_items,undefined,'The waived initial onboarding is not collected later.');
 assert.equal(f.models.invoices.length,0,'No backdated invoice was created.');
});

test('repeated grants and stale administrator views cannot toggle another state',async()=>{
 const f=await billingFixture();await f.authorise();const first=await enable(f);const calls=f.calls.length;
 assert.equal((await enable(f)).version,first.version);assert.equal(f.calls.length,calls);
 await assert.rejects(f.payments.exemptions.update(f.env,{clientId:f.row.client_id,enabled:false,version:0},owner),{code:'payment_exemption_changed'});assert.equal((await state(f)).enabled,true);
});

test('payment reminders and referral credit consumption stop for the exempt account',async()=>{
 const f=await billingFixture();await f.authorise();await notifyClient(f.env,{id:'old-payment',clientId:f.row.client_id,type:'payment',action:'billing'},f.now);
 await enable(f);assert.ok((await f.env.ONBOARDING_DB.prepare("SELECT resolved_at FROM client_notifications WHERE id='old-payment'").first()).resolved_at);
 await notifyClient(f.env,{id:'new-payment',clientId:f.row.client_id,type:'payment',action:'billing'},f.now);assert.equal(await f.env.ONBOARDING_DB.prepare("SELECT id FROM client_notifications WHERE id='new-payment'").first(),null);
 const r=createReferrals({now:()=>f.now}),before=await r.summary(f.env,f.row.client_id);await f.payments.sync.reconcile(f.env,f.row.client_id);assert.equal((await r.summary(f.env,f.row.client_id)).balance,before.balance);
 await assert.rejects(f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'retry',input:{}},owner),{code:'payment_exempt'});
});

function domEnvironment(t,html){
 const dom=new JSDOM(html,{url:'https://coaching.example/onboarding/contract'}),keys=['window','document','Node','HTMLElement'],previous=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const key of keys)Object.defineProperty(globalThis,key,{value:key==='window'?dom.window:key==='document'?dom.window.document:dom.window[key],configurable:true,writable:true});
 t.after(()=>{dom.window.close();for(const [key,value]of previous){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}});return dom;
}
test('the real contract form removes payment consent and displays zero amounts for exempt clients',t=>{
 const dom=domEnvironment(t,readFileSync(new URL('../assets/onboarding/contract-layout.html',import.meta.url),'utf8')),form=dom.window.document.querySelector('#document-form');
 const state={},controls={form,submit:form.querySelector('#accept-button'),refresh(){}};applyContractExemption({view:{snapshot:{paymentExempt:true}},state},controls);
 assert.equal(form.querySelector('#stripe-recurring'),null);assert.equal(state.stripeRecurringConsent,false);assert.equal(state.paymentMethodPreference,'none');
 assert.match(controls.submit.textContent,/no payment required/i);assert.equal(form.querySelectorAll('[data-exemption-notice]').length,1);
 controls.refresh();assert.equal(form.querySelectorAll('[data-exemption-notice]').length,1);assert.ok(['summary-price','order-price','order-first-payment'].every(id=>form.querySelector('#'+id).textContent.includes('0.00')));assert.equal(form.querySelector('[data-start-date]').textContent,'');
});
test('the coach adds and removes the account label through the authenticated billing action',async t=>{
 const dom=domEnvironment(t,'<!doctype html><main></main>'),calls=[],client={id:'selected-client',paymentExemption:{enabled:false,version:0}},ctx={confirmPanel:async()=>true,mutate:async(...args)=>calls.push(args),error:error=>{throw error;}};
 const card=paymentExemptionCard(ctx,client);dom.window.document.querySelector('main').append(card);card.querySelector('button').click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls[0][0],'admin/billing/payment-exemption');assert.deepEqual(calls[0][1],{clientId:'selected-client',enabled:true,version:0});
 const active=paymentExemptionCard(ctx,{...client,paymentExemption:{enabled:true,version:1}});active.querySelector('button').click();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls[1][1],{clientId:'selected-client',enabled:false,version:1});
});
