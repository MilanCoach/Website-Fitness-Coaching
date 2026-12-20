import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {billingFixture} from './billing-fixture.mjs';
import {createBillingSync} from '../server/billing-sync.js';
import {storeSnapshot} from '../server/billing-store.js';
import {clientNotifications,notificationSettings} from '../server/client-notifications.js';
import {createPortalDocuments} from '../server/portal-documents.js';
import {invoicePDF} from '../server/invoice-documents.js';
import {documentsPage} from '../assets/planner/documents.js';
import {planDocumentMetadata,planDocumentSummary} from '../assets/planner/document-model.js';
const pdf=new TextEncoder().encode('%PDF-1.7\nIssued invoice bytes');
async function fixture(){const f=intakeFixture(),inv=await f.invite();return {...f,id:inv.invite.clientId,get now(){return f.now;}};}
const invoice=(id,at,status='open')=>({id,number:'2026-'+id,invoice_pdf:'https://pay.stripe.com/invoice/'+id+'/pdf',status,created:at/1000,status_transitions:{finalized_at:at/1000},total:18000,currency:'eur'});
test('invoice issuance creates one exact notice before payment, updates its status without resetting read state and keeps it in Documents',async()=>{
 const f=await fixture();await storeSnapshot(f.env,'invoice',invoice('in_one',f.now),f.id,f.now);
 let result=await (await clientNotifications(f.env,f.id,'notifications',{},f.now)).json(),notice=result.items.find(row=>row.type==='invoice');assert.equal(notice.entity_id,'in_one');assert.equal(notice.data.status,'open');assert.equal(notice.read_at,null);
 await clientNotifications(f.env,f.id,'notification-state',{id:notice.id,state:'read'},f.now+1000);
 await storeSnapshot(f.env,'invoice',invoice('in_one',f.now,'paid'),f.id,f.now+2000);await storeSnapshot(f.env,'invoice',invoice('in_draft',f.now,'draft'),f.id,f.now+2000);
 result=await (await clientNotifications(f.env,f.id,'notifications',{},f.now+2000)).json();assert.equal(result.items.filter(row=>row.type==='invoice').length,1);assert.equal(result.items[0].data.status,'paid');assert.equal(result.items[0].read_at,f.now+1000);
 assert.equal((await createPortalDocuments().list(f.env,f.id)).invoices[0].id,'in_one');
});
test('invoice PDFs and targets are scoped to client and Stripe mode, cached once, and reject lookalike or redirected hosts',async()=>{
 const f=await fixture();await storeSnapshot(f.env,'invoice',invoice('in_one',f.now),f.id,f.now);let calls=0;
 const fetch=async()=>{calls++;return new Response(pdf);};assert.deepEqual((await invoicePDF(f.env,f.id,'in_one',{fetch})).bytes,pdf);assert.deepEqual((await invoicePDF(f.env,f.id,'in_one',{fetch})).bytes,pdf);assert.equal(calls,1);
 await assert.rejects(invoicePDF(f.env,'somebody-else','in_one',{fetch}),{code:'invoice_not_available'});
 await assert.rejects(clientNotifications(f.env,'somebody-else','notification-target',{id:'invoice:test:in_one'},f.now),{code:'not_found'});
 f.env.STRIPE_SECRET_KEY='sk_live_example';await assert.rejects(invoicePDF(f.env,f.id,'in_one',{fetch}),{code:'invoice_not_available'});f.env.STRIPE_SECRET_KEY='sk_test_fake';
 for(const [id,url]of [['evil','https://evilstripe.com/invoice.pdf'],['redirect','https://pay.stripe.com/redirect']])await storeSnapshot(f.env,'invoice',{...invoice(id,f.now),invoice_pdf:url},f.id,f.now);
 await assert.rejects(invoicePDF(f.env,f.id,'evil',{fetch}),{code:'invoice_not_available'});
 await assert.rejects(invoicePDF(f.env,f.id,'redirect',{fetch:async()=>new Response(null,{status:302,headers:{location:'https://untrusted.example/invoice.pdf'}})}),{code:'invoice_pdf_unavailable'});
});
test('invoice email opt-in is independent, queues once on issue, ignores older invoices, and remembers the start through unrelated settings changes',async()=>{
 const f=await billingFixture();await f.authorise();const issued=f.activate({status:'open'}),clientId=f.row.client_id,jobs=[];
 const sync=createBillingSync({now:()=>f.now,client:()=>f.stripe,mail:{enqueue:async(...args)=>jobs.push(args)}});
 await sync.reconcile(f.env,clientId);assert.equal(jobs.filter(row=>row[2]==='invoiceIssued').length,0);
 await clientNotifications(f.env,clientId,'notification-preferences-save',{revision:0,preferences:{invoiceEmail:true,invoices:false,plans:false}},f.now+1000);
 await clientNotifications(f.env,clientId,'notification-preferences-save',{revision:1,preferences:{quiet:false}},f.now+2000);
 const preferences=await f.env.ONBOARDING_DB.prepare('SELECT * FROM client_notification_preferences WHERE client_id=?1').bind(clientId).first();assert.equal(preferences.invoice_email_enabled_at,f.now+1000);
 f.setNow(f.now+3000);f.models.invoices.push({...issued,id:'in_later',created:f.now/1000,status_transitions:{finalized_at:f.now/1000}});await sync.reconcile(f.env,clientId);
 const sent=jobs.filter(row=>row[2]==='invoiceIssued');assert.equal(sent.length,1);assert.equal(sent[0][4].invoiceId,'in_later');assert.equal(sent[0][4].invoiceStatus,'open');assert.equal((await notificationSettings(f.env,clientId)).preferences.invoices,false);
});
test('dismissing a task only dismisses its notice; Undo is owner-scoped and expires',async()=>{
 const f=await fixture();await storeSnapshot(f.env,'invoice',invoice('in_one',f.now),f.id,f.now);const id='invoice:test:in_one';
 await clientNotifications(f.env,f.id,'notification-state',{id,state:'dismiss'},f.now);
 await assert.rejects(clientNotifications(f.env,'other','notification-state',{id,state:'restore',dismissedAt:f.now,wasUnread:true},f.now+1000),{code:'not_found'});
 await clientNotifications(f.env,f.id,'notification-state',{id,state:'restore',dismissedAt:f.now,wasUnread:true},f.now+1000);let row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM client_notifications WHERE id=?1').bind(id).first();assert.equal(row.read_at,null);assert.equal(row.dismissed_at,null);
 await clientNotifications(f.env,f.id,'notification-state',{id,state:'dismiss'},f.now+2000);await assert.rejects(clientNotifications(f.env,f.id,'notification-state',{id,state:'restore',dismissedAt:f.now+2000,wasUnread:true},f.now+33000),{code:'notification_restore_expired'});
});
const plan=(amount=100,food='oats')=>({kind:'nutrition',title:'Balanced menu',targets:{kcal:2500,protein:180},meals:[{id:'breakfast',name:'Breakfast',ingredients:[{id:'ingredient',food:{id:food,name:food,nutrients:{kcal:370}},quantity:amount,unit:'g'}]}]});
test('meal histories distinguish portions from additions/removals and omit protein from summaries',()=>{
 const base={kind:'nutrition',plan:plan()},portions={kind:'nutrition',plan:plan(120)},ingredients={kind:'nutrition',plan:plan(120,'rice')};
 assert.equal(planDocumentMetadata(base).change,'initialMenu');assert.equal(planDocumentMetadata(portions,base).change,'portions');assert.equal(planDocumentMetadata(ingredients,base).change,'ingredientChanges');
 const summary=planDocumentSummary({...portions,summary:planDocumentMetadata(portions,base)});assert.equal(summary,'Portion adjustments · 2,500 kcal');assert.doesNotMatch(summary,/protein|180/i);
});
test('Documents groups the questionnaire with contracts, exposes full-row current plan targets and saves ranked history with a Current label beside its header',async t=>{
 const dom=new JSDOM('<body class="mg-client"><main id="portal"><div id="content"></div></main></body>',{url:'https://app.example'});for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,Node:dom.window.Node,localStorage:dom.window.localStorage}))Object.defineProperty(globalThis,key,{value,configurable:true});t.after(()=>dom.window.close());
 const versions=Array.from({length:5},(_,i)=>({id:'meal-'+i,kind:'nutrition',sequence:5-i,title:'Balanced menu',publishedAt:Date.now()-i*86400000,summary:{change:i===4?'initialMenu':'portions',calories:2500}}));versions.push({id:'training',kind:'training',sequence:3,title:'Strength foundation',publishedAt:Date.now(),summary:{change:'progression',sessions:3}});
 const root=document.querySelector('#content'),opened=[],downloaded=[];await documentsPage(root,{api:async()=>({documents:[{id:'questionnaire',kind:'questionnaire',createdAt:Date.now(),files:[{id:'document',name:'Questionnaire.pdf',mime:'application/pdf'}]}],versions,invoices:[],nextCursor:null}),open:async file=>opened.push(file),download:async file=>downloaded.push(file),back:()=>{}});
 assert.equal(root.querySelectorAll('.document-category-card').length,4);root.querySelector('.document-current-plan').click();await Promise.resolve();assert.equal(opened[0].id,'training');assert.equal(root.querySelector('.document-current-plan').textContent.includes('V3'),true);
 [...root.querySelectorAll('.document-category-card')].find(row=>row.textContent.startsWith('Meal plans')).click();assert.deepEqual([...root.querySelectorAll('[data-timeline-rank]')].map(row=>row.dataset.timelineRank),['0','1','2','3','3']);assert.equal(root.querySelector('.document-version-heading').textContent,'Version 5Current');assert.equal(root.querySelectorAll('.document-current-label').length,1);
 root.querySelector('.app-back-icon').click();[...root.querySelectorAll('.document-category-card')].find(row=>row.textContent.startsWith('Contractual documents')).click();assert.match(root.textContent,/Onboarding questionnaire/);root.querySelector('.app-document-open').click();await Promise.resolve();assert.equal(opened.at(-1).id,'questionnaire');root.querySelector('.app-document-download').click();assert.equal(downloaded.at(-1).id,'questionnaire');
});
