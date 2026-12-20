import test from 'node:test';
import assert from 'node:assert/strict';
import {billingFixture} from './billing-fixture.mjs';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCancellations} from '../server/coaching-cancellations.js';
import {createIntakeMail} from '../server/onboarding-mail.js';
import {createBillingSync} from '../server/billing-sync.js';
import {ensureAccount} from '../server/billing-store.js';
import {feeAt,schedulePlan} from '../server/billing-plan.js';
import {contractRows} from '../server/billing-scope.js';
import {random} from '../server/onboarding-core.js';
import {berlinTimestamp} from '../assets/coaching/billing-rules.js';
import {memoryD1} from './d1-helper.mjs';
import {readdirSync,readFileSync} from 'node:fs';
const owner='coach@example.com',origin='https://coaching.example';

test('a public cancellation reversed by agreement stays reversed after its original end date',async()=>{
 const f=await billingFixture();await f.authorise();f.activate();await f.payments.sync.reconcile(f.env,f.row.client_id);
 const service=createCancellations({now:()=>f.now,mail:createIntakeMail({now:()=>f.now}),payments:f.payments});
 const notice=await service.receive(f.env,{attempt:random(),name:f.row.name,email:f.row.email,reference:f.row.id,type:'ordinary'},origin);
 const verificationJob=await f.env.ONBOARDING_DB.prepare('SELECT payload FROM onboarding_mail WHERE id=?1').bind('cancel-identity-'+notice.id).first();const verificationToken=new URLSearchParams(new URL(JSON.parse(verificationJob.payload).variables.actionUrl).hash.slice(1)).get('verify');await service.verify(f.env,{token:verificationToken},origin);
 const before=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellations WHERE id=?1').bind(notice.id).first();
 assert.equal(before.status,'processed');
 const undo=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'undo_cancellation',input:{consentReference:'Client email agreeing to continue'}},owner);
 await f.payments.management.confirm(f.env,{token:undo.token},owner);
 const after=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellations WHERE id=?1').bind(notice.id).first();
 assert.equal(after.status,'reversed');assert.equal(after.operation_id,before.operation_id);assert.equal(after.reversed_operation_id,undo.id);assert.equal(after.statement,before.statement);
 await assert.rejects(service.admin(f.env,'preview',{id:notice.id},owner),{code:'request_not_available'});
 await assert.rejects(service.admin(f.env,'confirm',{id:notice.id,token:random()},owner),{code:'request_not_available'});
 await f.env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET status='active' WHERE id=?1").bind(f.row.client_id).run();
 f.setNow(Date.parse(before.calculated_end+'T12:00Z')+86400000);delete f.env.STRIPE_SECRET_KEY;await f.service.cleanup(f.env);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT status FROM coaching_clients WHERE id=?1').bind(f.row.client_id).first()).status,'active');
});

test('a distant cancellation sends Stripe exactly the confirmed final timestamp',async()=>{
 const f=await billingFixture();await f.authorise();f.activate();await f.payments.sync.reconcile(f.env,f.row.client_id);
 const operation=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'cancel',input:{endDate:'2027-12-31'}},owner);
 assert.equal(operation.preview.cancellation.endDate,'2027-12-31');assert.equal(operation.preview.schedule.phases.at(-1).end_date,berlinTimestamp('2028-01-01','00:00'));
 await f.payments.management.confirm(f.env,{token:operation.token},owner);assert.equal(f.models.subscriptions[0].cancel_at,operation.preview.cancelAt);
 await assert.rejects(f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'cancel',input:{endDate:'2040-12-31'}},owner),{code:'too_many_price_periods'});
});

test('invoice delivery remains deduplicated after sent mail bodies and outbox rows expire',async()=>{
 const f=await billingFixture();await f.authorise();await (await import('../server/client-notifications.js')).clientNotifications(f.env,f.row.client_id,'notification-preferences-save',{revision:0,preferences:{invoiceEmail:true}},f.now);f.activate();const deliveries=[];
 const mail=createIntakeMail({now:()=>f.now,fetch:async(url,input)=>{if(String(url).includes('/invoice/')&&String(url).endsWith('/pdf'))return new Response('%PDF-1.7\nPaid invoice fixture');deliveries.push(JSON.parse(input.body));return Response.json({success:true});}}),sync=createBillingSync({now:()=>f.now,client:()=>f.stripe,mail});
 await sync.reconcile(f.env,f.row.client_id);await mail.drain(f.env);
 f.setNow(f.now+8*86400000);await mail.drain(f.env);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT COUNT(*) n FROM onboarding_mail WHERE id LIKE 'invoice-issued-%'").first()).n,0);
 await sync.reconcile(f.env,f.row.client_id);await mail.drain(f.env);
 assert.equal(deliveries.filter(item=>item.subject?.startsWith('Your coaching invoice')).length,1);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT COUNT(*) n FROM onboarding_mail_deliveries WHERE id LIKE 'invoice-issued-%'").first()).n,1);
});

test('a new agreement excludes old prices, pauses and pending adjustments while preserving history',async()=>{
 const f=await billingFixture();await f.authorise();f.activate();await f.payments.sync.reconcile(f.env,f.row.client_id);
 const change=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'price',input:{amount:150,effectiveDate:'2027-01-25',consentReference:'Previous agreement'}},owner);await f.payments.management.confirm(f.env,{token:change.token},owner);
 const pause=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'pause',input:{start:'2027-02-01',end:'2027-02-15'}},owner);await f.payments.management.confirm(f.env,{token:pause.token},owner);
 await f.env.ONBOARDING_DB.prepare("UPDATE billing_accounts SET status='canceled'").run();
 const account=await ensureAccount(f.env,{client_id:f.row.client_id,id:'new-contract'},{startDate:'2027-03-25',offer:{monthlyMinor:22000}},f.now+1000);
 const history=(await f.env.ONBOARDING_DB.prepare('SELECT * FROM billing_price_changes').all()).results;
 assert.equal(history.length,1);assert.equal(history[0].contract_id,f.row.id);assert.equal(feeAt(account,history,'2027-04-25'),22000);
 for(const table of ['billing_price_changes','billing_pauses','billing_adjustments'])assert.deepEqual(await contractRows(f.env,table,account),[]);
 const plan=await schedulePlan(f.stripe,f.env,account,{changes:history,now:berlinTimestamp('2027-03-25','12:00')*1000});
 assert.equal((await f.stripe.prices.retrieve(plan.phases.at(-1).items[0].price)).unit_amount,22000);
 assert.equal((await f.payments.reports.detail(f.env,f.row.client_id)).prices.length,0);
});

test('month-specific payment and invoice lists use the same Berlin month as their totals',async()=>{
 const f=await billingFixture();await f.authorise();f.activate();f.activate({index:1});await f.payments.sync.reconcile(f.env,f.row.client_id);
 const december=await f.payments.reports.dashboard(f.env,'2026-12'),january=await f.payments.reports.dashboard(f.env,'2027-01');
 assert.equal(december.metrics.gross,20000);assert.deepEqual(december.payments.map(row=>row.id),['ch_0']);assert.deepEqual(december.invoices.map(row=>row.id),['in_0']);
 assert.deepEqual(january.payments.map(row=>row.id),['ch_1']);assert.deepEqual(january.invoices.map(row=>row.id),['in_1']);
});

test('130-account fallback reconciliation drains within three five-minute runs and retries a persisted failure',async()=>{
 const f=intakeFixture(),seen=new Set();let active=0,maximum=0,failOnce=true;
 const list=()=>({async *[Symbol.asyncIterator](){}}),stripe={customers:{async retrieve(id){active++;maximum=Math.max(maximum,active);await new Promise(setImmediate);active--;if(id==='customer-0'&&failOnce){failOnce=false;throw new Error('Temporary provider failure');}seen.add(id);return {id,email:'client@example.com',invoice_settings:{}};}},invoices:{list},charges:{list},payouts:{list},balanceTransactions:{list},refunds:{list}};
 for(let i=0;i<130;i++){await f.env.ONBOARDING_DB.prepare("INSERT INTO coaching_clients(id,name,email,created_at,updated_at) VALUES(?1,'Test Client',?2,1,1)").bind('client-'+i,'person'+i+'@example.com').run();await f.env.ONBOARDING_DB.prepare('INSERT INTO billing_accounts(client_id,mode,customer_id,contract_id,coaching_start,offer,created_at,updated_at) VALUES(?1,\'test\',?2,?3,\'2026-12-25\',?4,1,1)').bind('client-'+i,'customer-'+i,'contract-'+i,JSON.stringify({monthlyMinor:20000})).run();}
 const service=()=>createBillingSync({now:()=>f.now,client:()=>stripe,mail:{enqueue:async()=>{}}});
 const first=await service().periodic(f.env,{force:true});assert.equal(first.pending,81);assert.equal(first.failed,1);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT attempts FROM billing_reconcile_jobs WHERE client_id='client-0'").first()).attempts,1);
 f.setNow(f.now+5*60000);assert.equal((await service().periodic(f.env)).pending,31);
 f.setNow(f.now+5*60000);assert.equal((await service().periodic(f.env)).pending,0);
 assert.equal(seen.size,130);assert.equal(maximum,4);
});

test('upgrading populated databases retains financial history, mail tombstones and prior cancellation reversals',async()=>{
 const db=memoryD1(),directory=new URL('../migrations/onboarding/',import.meta.url);
 for(const name of readdirSync(directory).filter(name=>name.endsWith('.sql')&&name<'0011').sort())db.sqlite.exec(readFileSync(new URL(name,directory),'utf8'));
 for(const [id,created]of [['old',1000],['new',3000]])await db.prepare("INSERT INTO onboarding_submissions(id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key) VALUES(?1,?1,'returning','contract','Client','client@example.com',?2,'manifest',?1,?2,?1,'result')").bind(id,created).run();
 await db.prepare("INSERT INTO billing_accounts(client_id,mode,contract_id,coaching_start,offer,created_at,updated_at) VALUES('returning','test','new','2027-03-25','{\"monthlyMinor\":22000}',1000,3000)").run();
 await db.prepare("INSERT INTO billing_price_changes(id,client_id,mode,effective_date,offer,consent_reference,operation_id,created_at) VALUES('old-price','returning','test','2027-01-25','{\"monthlyMinor\":15000}','Old agreement','price-op',1500)").run();
 await db.prepare("INSERT INTO billing_pauses(id,client_id,mode,start_date,end_date,operation_id,created_at,created_by) VALUES('old-pause','returning','test','2027-02-01','2027-02-15','pause-op',1500,'Coach')").run();
 await db.prepare("INSERT INTO billing_adjustments(id,client_id,mode,source_id,kind,period_start,period_end,amount,description,created_at) VALUES('old-credit','returning','test','old-pause','pause','2027-01-25','2027-02-24',1000,'Old pause',1500)").run();
 await db.prepare("INSERT INTO coaching_cancellations(id,request_hash,client_id,name,email,contract_reference,type,received_at,statement,status,processed_at) VALUES('notice','notice','returning','Client','client@example.com','new','ordinary',3900,'Original immutable notice','processed',4000)").run();
 await db.prepare("INSERT INTO billing_operations(id,token_hash,client_id,mode,kind,input,preview,fingerprint,approved_by,created_at,expires_at,state,completed_at) VALUES('undo','undo','returning','test','undo_cancellation','{}','{}','fixture','Coach',5000,6000,'complete',5000)").run();
 await db.prepare("INSERT INTO onboarding_mail(id,payload,created_at,expires_at,sent_at) VALUES('old-delivery','{}',1000,2000,1100)").run();
 db.sqlite.exec(readFileSync(new URL('0011_audit_correctness.sql',directory),'utf8'));
 for(const table of ['billing_price_changes','billing_pauses','billing_adjustments'])assert.equal((await db.prepare('SELECT contract_id FROM '+table).first()).contract_id,'old');
 const notice=await db.prepare('SELECT * FROM coaching_cancellations').first();assert.equal(notice.contract_id,'new');assert.equal(notice.status,'reversed');assert.equal(notice.reversed_operation_id,'undo');assert.equal(notice.statement,'Original immutable notice');
 await db.prepare('DELETE FROM onboarding_mail').run();await db.prepare("INSERT INTO onboarding_mail(id,payload,created_at,expires_at) VALUES('old-delivery','{}',7000,8000)").run();assert.equal((await db.prepare('SELECT COUNT(*) n FROM onboarding_mail').first()).n,0);
});
