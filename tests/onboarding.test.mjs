import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { memoryD1 } from './d1-helper.mjs';
import { createOnboarding } from '../server/onboarding.js';
import { hash, random, validIBAN, validateIdentity, validateAnswers } from '../server/onboarding-core.js';
import { monthlyPeriod } from '../assets/onboarding/schema.js';
import { createIntakePayments } from '../server/onboarding-payment.js';
import Stripe from 'stripe';
import {PDFDocument,PDFName,PDFString} from 'pdf-lib';
const uploadPDF=await(async()=>{const pdf=await PDFDocument.create();pdf.addPage();return pdf.save();})();

export function intakeFixture(){
 let time=Date.parse('2026-12-05T12:00:00Z');const db=memoryD1();for(const file of readdirSync(new URL('../migrations/onboarding/',import.meta.url)).filter(file=>file.endsWith('.sql')).sort())db.sqlite.exec(readFileSync(new URL('../migrations/onboarding/'+file,import.meta.url),'utf8'));
 const objects=new Map(),emails=[],options={};
 const env={ONBOARDING_DB:db,ONBOARDING_FILES:{async put(key,body){if(options.failStorage)throw new Error('test failure');objects.set(key,new Uint8Array(await new Response(body).arrayBuffer()));},async get(key){const bytes=objects.get(key);if(!bytes)return null;return {body:new Response(bytes).body,async json(){return JSON.parse(new TextDecoder().decode(bytes));}};},async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])objects.delete(key);}},ONBOARDING_CONTENT_APPROVED:'true',ONBOARDING_ADMIN_PASSWORD:'only-for-tests-long-admin-password',ONBOARDING_SYNC_TOKEN:'only-for-tests-readonly-sync-token',PLUNK_API_KEY:'fake-plunk-key',ONBOARDING_PLUNK_TEMPLATES:'{}',MAIL_FROM:'owner@example.com',MAIL_TO:'owner@example.com',COACH_STREET:'Example 1',COACH_POSTCODE_CITY:'24103 Kiel',COACH_BACKUP_POLICY:'Test backup policy',COACH_INSURER:'Test insurer',COACH_INSURER_ADDRESS:'Test address',COACH_INSURANCE_SCOPE:'Test scope',SEVEN_API_KEY:'fake-seven-key',SEVEN_WHATSAPP_FROM:'4915204380224',SEVEN_WHATSAPP_TEMPLATE:'coaching_document_code',SEPA_CREDITOR_ID:'DE00ZZZ00000000000',STRIPE_SECRET_KEY:'sk_test_fake',STRIPE_WEBHOOK_SECRET:'whsec_fake',STRIPE_MONTHLY_PRICE_ID:'price_test',STRIPE_FIRST_MONTH_PRICE_ID:'price_first',STRIPE_ASSESSMENT_PRICE_ID:'price_assessment',ONBOARDING_ORIGIN:'https://coaching.example',REQUEST_LIMITER:{async limit(){return {success:true};}}};
 const pdf=async input=>{if(options.pdfGate)await options.pdfGate;if(options.realPDF)return(await import('../server/onboarding-pdf.js')).makePDF(input);return new TextEncoder().encode('%PDF-1.7\nTest '+input.kind+' '+input.submissionId);};
 const fetch=async(url,input)=>{if(url==='https://gateway.seven.io/api/waba/messages'){options.code=JSON.parse(input.body).components.body[0].text;options.whatsapp=JSON.parse(input.body);return Response.json({success:'100',sms_type:'WA',messages:[{success:!options.failWhatsApp}]});}assert.equal(url,'https://next-api.useplunk.com/v1/send');emails.push(JSON.parse(input.body));return Response.json({success:!options.failMail},{status:options.failMail?503:200});};
 const service=createOnboarding({now:()=>time,fetch,pdf});
 const request=(action,body,admin=false,headers={})=>new Request('https://coaching.example/api/onboarding/'+action,{method:'POST',headers:{Origin:'https://coaching.example','Content-Type':'application/json',...(admin?{Authorization:'Bearer '+env.ONBOARDING_ADMIN_PASSWORD}:{}),...headers},body:JSON.stringify(body)});
 const api=async(action,body={},admin=false,headers={})=>{const response=await service.route(request(action,body,admin,headers),env);return {status:response.status,body:await response.json()};};
 const newestToken=(address='client@example.com')=>{const email=emails.findLast(m=>m.to===address&&(m.body?.includes('#token=')||m.data?.actionUrl?.value?.includes('#token=')));return (email?.body||email?.data?.actionUrl?.value)?.match(/#token=([a-f0-9]{64})/)?.[1];};
 async function invite(email='client@example.com'){
  const result=await api('admin/invite',{email,name:'Client Example',startDate:'2026-12-25',approve:true},true);assert.equal(result.status,201,JSON.stringify(result));return {invite:result.body,token:newestToken(email)};
 }
 function contract(token,overrides={}){return {token,attempt:random(),identity:{name:'Client Example',birthDate:'1999-02-01',street:'Client Street 2',postcode:'75001',city:'Paris',country:'FR',email:'client@example.com',phone:'+33612345678'},consents:{accept:true,privacy:true,health:true,media:true},bankCountry:'DE',sepaCoreConfirmed:true,mandate:{holder:'Client Example',street:'Client Street 2',address:'75001 Paris, France',bank:'Test bank',iban:'DE89370400440532013000'},...overrides};}
 return {env,service,api,request,emails,objects,options,invite,contract,newestToken,setNow(value){time=value;},get now(){return time;}};
}
test('invitation opening never consumes the link or stores a client draft; completion consumes it atomically',async()=>{
 const f=intakeFixture(),inv=await f.invite();
 const first=await f.api('view',{token:inv.token}),again=await f.api('view',{token:inv.token});
 assert.equal(first.status,200);assert.equal(first.body.draftKey,again.body.draftKey);assert.equal(f.objects.size,0);
 const stored=await f.env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_invites').first();assert.equal(stored.token_hash,await hash(inv.token));assert.notEqual(stored.token_hash,inv.token);
 const body=f.contract(inv.token),result=await f.api('submit',body);assert.equal(result.status,201,JSON.stringify(result));
 assert.equal((await f.api('view',{token:inv.token})).status,410);assert.equal((await f.api('submit',body)).status,410);
 const used=await f.env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_invites').first();assert.equal(used.draft_key,null);
 assert.equal((await f.api('recover',{token:inv.token,attempt:body.attempt})).body.receipt,result.body.receipt);
 assert.equal((await f.api('recover',{token:inv.token,attempt:random()})).status,410);
 const receipt=await f.api('receipt',{receipt:result.body.receipt});assert.equal(receipt.status,200);assert.ok(receipt.body.files.some(f=>f.id==='mandate-unsigned'));assert.ok(!receipt.body.files.some(f=>f.ownerOnly));
});
test('the saved Plunk templates receive operational link variables without persisting contact fields',async()=>{
 const f=intakeFixture();delete f.env.ONBOARDING_PLUNK_TEMPLATES;
 const invite=await f.invite();assert.ok(invite.token);
 const message=f.emails[0];assert.equal(message.template,'1f26e6cf-d024-4be1-916c-1345ab9eef3d');
 assert.ok(message.data.actionUrl.value.includes('#token='));assert.equal(message.data.actionUrl.persistent,false);assert.ok(message.body.includes('Read and complete your contract'));
});
test('expiry and owner revocation remove the ability to unlock drafts and cannot be bypassed by browser dates',async()=>{
 const f=intakeFixture(),a=await f.invite();f.setNow(f.now+7*864e5+1);
 assert.equal((await f.api('view',{token:a.token})).status,410);await f.service.cleanup(f.env);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT draft_key FROM onboarding_invites WHERE id=?1').bind(a.invite.id).first()).draft_key,null);
 f.setNow(Date.parse('2026-12-05T12:00:00Z'));const b=await f.invite('other@example.com');
 assert.equal((await f.api('admin/revoke',{id:b.invite.id})).status,401);
 assert.equal((await f.api('admin/revoke',{id:b.invite.id},true)).status,200);
 assert.equal((await f.api('view',{token:b.token})).status,410);
});
test('a concurrent double submit creates exactly one acceptance and independent receipt',async()=>{
 const f=intakeFixture(),a=await f.invite();let release;f.options.pdfGate=new Promise(r=>release=r);
 const first=f.api('submit',f.contract(a.token));await new Promise(r=>setTimeout(r,20));
 const second=await f.api('submit',f.contract(a.token));assert.equal(second.status,409);release();assert.equal((await first).status,201);
 const rows=await f.env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_submissions').all();assert.equal(rows.results.length,1);
});
test('storage failure leaves the invitation usable; notification failure does not invalidate a committed document',async()=>{
 const f=intakeFixture(),a=await f.invite();f.options.failStorage=true;
 assert.equal((await f.api('submit',f.contract(a.token))).status,503);assert.equal((await f.api('view',{token:a.token})).status,200);
 f.options.failStorage=false;f.options.failMail=true;
 const result=await f.api('submit',f.contract(a.token));assert.equal(result.status,201);assert.equal((await f.api('receipt',{receipt:result.body.receipt})).status,200);
 assert.ok((await f.env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_mail WHERE sent_at IS NULL').all()).results.length>0);
});
test('the questionnaire waits for owner approval, prefills accepted identity, and records the absence of files',async()=>{
 const f=intakeFixture(),a=await f.invite(),result=await f.api('submit',f.contract(a.token));assert.equal(result.status,201);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_invites WHERE kind='questionnaire'").all()).results.length,0);
 const approved=await f.api('admin/questionnaire',{clientId:a.invite.clientId},true);assert.equal(approved.status,201);
 const token=f.newestToken(),view=await f.api('view',{token});assert.equal(view.body.identity.city,'Paris');assert.equal(view.body.permissions.health,true);
 const submitted=await f.api('submit',{token,attempt:random(),identity:view.body.identity,answers:{goals:'Improve strength',heightCm:191},accurate:true,attachments:[]});assert.equal(submitted.status,201,JSON.stringify(submitted));
 const manifest=await f.api('receipt',{receipt:submitted.body.receipt});assert.equal(manifest.body.files.length,1);assert.equal((await f.api('view',{token})).status,410);
});
test('file uploads validate size, extension and content, preserve filenames, and are inaccessible without authorization',async()=>{
 const f=intakeFixture(),a=await f.invite();await f.api('submit',f.contract(a.token));await f.api('admin/questionnaire',{clientId:a.invite.clientId},true);
 const token=f.newestToken(),attempt=random();
 async function upload(bytes,name,slot=0){const req=new Request('https://coaching.example/api/onboarding/upload',{method:'POST',headers:{Origin:'https://coaching.example','X-Invitation-Token':token,'X-Submission-Key':attempt,'X-File-Slot':String(slot),'X-File-Name':encodeURIComponent(name)},body:bytes});return f.service.route(req,f.env);}
 assert.equal((await upload(new Uint8Array(10*1024*1024+1),'large.pdf')).status,413);
 assert.equal((await upload('%PDF-test','bad.exe')).status,415);assert.equal((await upload('not a PDF','plan.pdf')).status,415);assert.equal((await upload('%PDF-test','plan.pdf',10)).status,400);
 assert.equal((await upload(uploadPDF,'my plan.pdf')).status,200);
 const submitted=await f.api('submit',{token,attempt,answers:{},attachments:[{slot:0,description:'My current training plan'}],accurate:true});assert.equal(submitted.status,201,JSON.stringify(submitted));
 const manifest=await f.api('receipt',{receipt:submitted.body.receipt});assert.equal(manifest.body.files[1].name,'my plan.pdf');assert.equal(manifest.body.files[1].description,'My current training plan');
 const response=await f.service.route(f.request('file',{receipt:submitted.body.receipt,file:'attachment-0'}),f.env);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),uploadPDF);
 assert.equal((await f.api('file',{receipt:random(),file:'attachment-0'})).status,410);
});
test('joint guardians must approve separately and their approvals complete the pinned contract',async()=>{
 const f=intakeFixture(),a=await f.invite();const body=f.contract(a.token);body.identity.birthDate='2009-01-15';body.identity.guardianName='First Guardian';body.identity.guardianEmail='first@example.com';
 const accepted=await f.api('submit',body);assert.equal(accepted.status,201);assert.equal(accepted.body.guardianPending,true);
 assert.equal((await f.api('admin/questionnaire',{clientId:a.invite.clientId},true)).status,409);
 const first=f.newestToken('first@example.com');assert.ok(first);
 const approval=await f.api('submit',{token:first,attempt:random(),name:'First Guardian',phone:'+4915201234567',approve:true,authorityConfirmed:true,authority:'joint',secondName:'Other Guardian',secondEmail:'second@example.com'});assert.equal(approval.status,201,JSON.stringify(approval));
 assert.equal((await f.api('admin/questionnaire',{clientId:a.invite.clientId},true)).status,409);
 const second=f.newestToken('second@example.com');assert.ok(second);
 assert.equal((await f.api('submit',{token:second,attempt:random(),name:'Other Guardian',phone:'+4915201234567',approve:true,authorityConfirmed:true})).status,201);
 const contract=await f.env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE kind='contract'").first();assert.equal(contract.contract_state,'complete');
 assert.equal((await f.api('admin/questionnaire',{clientId:a.invite.clientId},true)).status,201);
 const manifest=JSON.parse(new TextDecoder().decode(f.objects.get(contract.manifest_key)));assert.ok(manifest.files.some(f=>f.id==='contract-final'));
});
test('server payment routing prevents Stripe for SEPA accounts; a non-SEPA client must confirm no eligible account',async()=>{
 const f=intakeFixture(),a=await f.invite();const wrong=f.contract(a.token);wrong.paymentRoute='stripe';
 const result=await f.api('submit',wrong);assert.equal(result.status,201);assert.equal(result.body.paymentRoute,'sepa');
 assert.equal((await f.api('checkout',{receipt:result.body.receipt})).status,403);
 const b=await f.invite('international@example.com'),body=f.contract(b.token,{bankCountry:'US'});body.identity.email='international@example.com';
 assert.equal((await f.api('submit',body)).status,400);body.noSepaAccount=true;body.stripeRecurringConsent=true;assert.equal((await f.api('submit',body)).body.paymentRoute,'stripe');
});
test('sync credentials can read completed documents but cannot issue or revoke invitations',async()=>{
 const f=intakeFixture(),a=await f.invite();await f.api('submit',f.contract(a.token));
 const headers={Authorization:'Bearer '+f.env.ONBOARDING_SYNC_TOKEN};
 const request=new Request('https://coaching.example/api/onboarding/sync/list',{headers});const response=await f.service.route(request,f.env);assert.equal(response.status,200);assert.equal((await response.json()).submissions.length,1);
 assert.equal((await f.api('admin/revoke',{id:a.invite.id},false,headers)).status,401);
 const crossOrigin=f.request('view',{token:a.token},false,{Origin:'https://attacker.example'});assert.equal((await f.service.route(crossOrigin,f.env)).status,403);
});
test('only a provider-approved SEPA exception can enable Stripe for a bank inside the scheme',async()=>{
 const f=intakeFixture();assert.equal((await f.api('admin/invite',{email:'client@example.com',name:'Client',startDate:'2026-12-25',approve:true,sepaExceptionReason:'Bank confirmed it does not support SEPA Core Direct Debit.'},true)).status,201);
 const token=f.newestToken(),body=f.contract(token,{noSepaAccount:true,stripeRecurringConsent:true});const view=await f.api('view',{token});assert.ok(view.body.snapshot.sepaExceptionReason);
 const result=await f.api('submit',body);assert.equal(result.status,201);assert.equal(result.body.paymentRoute,'stripe');
});
test('monthly terms retain the original month-end anchor and validate IBAN checksums',()=>{
 assert.deepEqual(monthlyPeriod('2027-01-31'),{start:'2027-01-31',end:'2027-02-27'});
 assert.deepEqual(monthlyPeriod('2027-01-31',1),{start:'2027-02-28',end:'2027-03-30'});
 assert.equal(validIBAN('DE89370400440532013000'),true);assert.equal(validIBAN('DE00370400440532013000'),false);
});
test('revocation or expiry during PDF creation prevents the final acceptance commit',async()=>{
 for(const change of ['revoke','expire']){
  const f=intakeFixture(),inv=await f.invite();let release;f.options.pdfGate=new Promise(r=>release=r);
  const pending=f.api('submit',f.contract(inv.token));await new Promise(r=>setTimeout(r,15));
  if(change==='revoke')await f.api('admin/revoke',{id:inv.invite.id},true);else f.setNow(f.now+8*864e5);
  release();assert.equal((await pending).status,410);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_submissions').all()).results.length,0);
 }
});
test('reissued links replace the old capability and owner-verified AES PDFs retain their exact bytes',async()=>{
 const f=intakeFixture(),inv=await f.invite();assert.equal((await f.api('admin/reissue',{id:inv.invite.id},true)).status,201);const token=f.newestToken();assert.notEqual(token,inv.token);assert.equal((await f.api('view',{token:inv.token})).status,410);
 const result=await f.api('submit',f.contract(token));assert.equal(result.status,201);
 const row=await f.env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE kind='contract'").first();
 const bytes=new TextEncoder().encode('%PDF-1.7\nUNTOUCHED SIGNATURE BYTES\u0000\u00ff');
 const upload=flag=>new Request('https://coaching.example/api/onboarding/admin/signed-mandate',{method:'POST',headers:{Origin:'https://coaching.example',Authorization:'Bearer '+f.env.ONBOARDING_ADMIN_PASSWORD,'X-Submission-Id':row.id,'X-AES-Verified':String(flag)},body:bytes});
 assert.equal((await f.service.route(upload(false),f.env)).status,400);assert.equal((await f.service.route(upload(true),f.env)).status,200);
 const key=[...f.objects.keys()].find(key=>key.includes('/SEPA-Mandate-AES-'));assert.deepEqual(f.objects.get(key),bytes);
});
test('Stripe saves the card before a future start and schedules €150 + €50, then €200 monthly',async()=>{
 const f=intakeFixture(),inv=await f.invite();const body=f.contract(inv.token,{bankCountry:'US',noSepaAccount:true,stripeRecurringConsent:true});
 const result=await f.api('submit',body);assert.equal(result.status,201);
 const row=await f.env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE kind='contract'").first();
 const record=JSON.parse(new TextDecoder().decode(f.objects.get(`submissions/${row.id}/record.json`)));
 const calls=[];
 const mock=async(url,input)=>{
  const u=new URL(url),params=new URLSearchParams(input.body);calls.push({path:u.pathname,params});
  if(u.pathname.startsWith('/v1/prices/')){const id=u.pathname.split('/').at(-1);return Response.json({id,unit_amount:id==='price_test'?20000:id==='price_first'?15000:5000,currency:'eur',recurring:id==='price_assessment'?null:{interval:'month',interval_count:1}});}
  if(u.pathname==='/v1/customers')return Response.json({id:'cus_example'});
  if(u.pathname==='/v1/checkout/sessions')return Response.json({id:'cs_example',url:'https://checkout.stripe.com/test-example',expires_at:Math.floor(f.now/1000)+1800});
  if(u.pathname==='/v1/setup_intents/seti_example')return Response.json({id:'seti_example',status:'succeeded',payment_method:'pm_example'});
  if(u.pathname==='/v1/subscription_schedules'&&input.method==='GET')return Response.json({object:'list',data:[],has_more:false,url:'/v1/subscription_schedules'});
  if(u.pathname==='/v1/subscription_schedules')return Response.json({id:'sub_sched_example'});
  throw new Error('Unexpected Stripe call '+u.pathname);
 };
 const payments=createIntakePayments({now:()=>f.now,fetch:mock});await payments.checkout(f.env,row,record.snapshot,'https://coaching.example',result.body.receipt);
 const checkout=calls.find(c=>c.path==='/v1/checkout/sessions');assert.equal(checkout.params.get('mode'),'setup');assert.equal(checkout.params.get('payment_method_types[0]'),'card');
 const event={id:'evt_setup_example',created:Math.floor(f.now/1000),type:'checkout.session.completed',data:{object:{mode:'setup',customer:'cus_example',setup_intent:'seti_example',metadata:{onboarding_submission:row.id}}}};
 const webhook=payload=>{const text=JSON.stringify(payload);return new Request('https://coaching.example/api/onboarding/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':Stripe.webhooks.generateTestHeaderString({payload:text,secret:f.env.STRIPE_WEBHOOK_SECRET})},body:text});};
 const mail={async enqueue(){}};
 assert.equal((await payments.webhook(webhook(event),f.env,mail,'https://coaching.example')).status,200);
 const schedule=calls.find(c=>c.path==='/v1/subscription_schedules'&&c.params.has('phases[0][items][0][price]'));assert.equal(schedule.params.get('phases[0][items][0][price]'),'price_first');assert.equal(schedule.params.get('phases[0][add_invoice_items][0][price]'),'price_assessment');assert.equal(schedule.params.get('phases[1][items][0][price]'),'price_test');assert.equal(Number(schedule.params.get('start_date')),Date.parse('2026-12-25T12:00:00Z')/1000);
 assert.equal((await payments.webhook(webhook(event),f.env,mail,'https://coaching.example')).status,200);assert.equal(calls.filter(c=>c.path==='/v1/subscription_schedules'&&c.params.has('customer')).length,1);
 const failed={...event,id:'evt_failed',created:event.created+20,type:'invoice.payment_failed',data:{object:{metadata:{onboarding_submission:row.id}}}};
 const olderPaid={...event,id:'evt_paid_old',created:event.created+10,type:'invoice.paid',data:{object:{metadata:{onboarding_submission:row.id}}}};
 await payments.webhook(webhook(failed),f.env,mail,'https://coaching.example');await payments.webhook(webhook(olderPaid),f.env,mail,'https://coaching.example');
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT payment_status FROM onboarding_submissions WHERE id=?1').bind(row.id).first()).payment_status,'payment_failed');
 await assert.rejects(payments.webhook(new Request('https://coaching.example/api/onboarding/stripe-webhook',{method:'POST',headers:{'Stripe-Signature':'invalid'},body:'{}'}),f.env,mail,'https://coaching.example'),{code:'invalid_stripe_signature'});
});

test('invitations no longer depend on a draft approval switch',async()=>{
 const f=intakeFixture();f.env.ONBOARDING_CONTENT_APPROVED='false';
 const status=await f.api('admin/status',{},true);assert.ok(!status.body.missing.includes('contract_and_questionnaire_approval'));
 assert.ok((await f.invite()).token);
});
test('the short admin route serves the protected interface and old entry points redirect',async()=>{
 const f=intakeFixture();f.env.ASSETS={async fetch(){return new Response('<!doctype html><title>Client documents</title>');}};
 const page=await f.service.route(new Request('https://coaching.example/admin'),f.env);assert.equal(page.status,200);assert.equal(page.headers.get('Cache-Control'),'no-store');
 for(const path of ['/onboarding/admin','/onboarding/preview']){const response=await f.service.route(new Request('https://coaching.example'+path),f.env);assert.equal(response.status,302);assert.equal(response.headers.get('Location'),'https://coaching.example/admin');}
 assert.equal((await f.api('admin/list')).status,401);
});
test('telephone, separate WhatsApp and coaching language survive contract to questionnaire prefill',async()=>{
 const f=intakeFixture(),inv=await f.invite(),body=f.contract(inv.token);
 body.identity.whatsappSame=false;body.identity.whatsappPhone='+4915201234567';body.identity.coachingLanguage='fr';
 assert.equal((await f.api('submit',body)).status,201);await f.api('admin/questionnaire',{clientId:inv.invite.clientId},true);
 const view=await f.api('view',{token:f.newestToken()});assert.equal(view.body.identity.phone,'+33612345678');assert.equal(view.body.identity.whatsappPhone,'+4915201234567');assert.equal(view.body.identity.coachingLanguage,'fr');
 const legacy=f.contract('').identity;const result=validateIdentity(legacy,legacy.email,f.now);assert.equal(result.whatsappSame,true);assert.equal(result.whatsappPhone,legacy.phone);assert.equal(result.coachingLanguage,'en');
 assert.throws(()=>validateIdentity({...legacy,whatsappSame:false},legacy.email,f.now),{code:'invalid_phone',field:'whatsappPhone'});
 assert.throws(()=>validateIdentity({...legacy,coachingLanguage:'xx'},legacy.email,f.now),{code:'invalid_field'});
});
test('imperial inputs are retained and metric values are computed on the server',()=>{
 const result=validateAnswers({heightUnit:'ft-in',heightFeet:'6',heightInches:'3',heightCm:100,weightUnit:'lb',weightLb:'180',weightKg:1},{health:true});
 assert.equal(result.heightCm,190.5);assert.equal(result.heightFeet,6);assert.equal(result.heightInches,3);assert.equal(result.weightKg,81.6);assert.equal(result.weightLb,180);
 const metric=validateAnswers({heightUnit:'cm',heightCm:'191',weightUnit:'kg',weightKg:'83'},{health:true});assert.equal(metric.heightCm,191);assert.equal(metric.heightFeet,undefined);assert.equal(metric.weightKg,83);assert.equal(metric.weightLb,undefined);
 for(const answers of [{heightUnit:'ft-in',heightFeet:6,heightInches:12},{weightUnit:'lb',weightLb:-20},{heightUnit:'invalid'},{weightUnit:'invalid'}])assert.throws(()=>validateAnswers(answers,{health:true}),{code:'invalid_field'});
 const noConsent=validateAnswers({heightUnit:'ft-in',heightFeet:6,heightInches:3,weightUnit:'lb',weightLb:180},{health:false});assert.equal(noConsent.heightCm,undefined);assert.equal(noConsent.weightLb,undefined);
});
test('weekday selections, preference switches and conditional answers are validated',()=>{
 const result=validateAnswers({availableDays:['Mon','Wed'],diet:'Other',otherDiet:'Pescatarian',sessions:3,sessionMinutes:75},{health:true});assert.deepEqual(result.availableDays,['Mon','Wed']);assert.equal(result.sessions,3);assert.equal(result.sessionMinutes,75);assert.equal(result.otherDiet,'Pescatarian');
 const unlimited=validateAnswers({unlimitedDays:true,availableDays:[],noSessionPreference:true,sessions:99,unlimitedTime:true,sessionMinutes:9999,diet:'Vegan',otherDiet:'Stale answer',conditionsYes:'No',conditions:'Stale health detail'},{health:true});
 assert.equal(unlimited.availableDays.length,7);assert.equal(unlimited.sessions,'');assert.equal(unlimited.sessionMinutes,'');assert.equal(unlimited.otherDiet,'');assert.equal(unlimited.conditions,'');
 for(const answers of [{availableDays:['Fake']},{sessions:7},{sessions:1.5},{sessionMinutes:1000}])assert.throws(()=>validateAnswers(answers,{health:true}),{code:'invalid_field'});
});
test('admin sessions expire after five inactive minutes and polling does not extend them',async()=>{
 const f=intakeFixture(),login=await f.service.route(f.request('admin/login',{password:f.env.ONBOARDING_ADMIN_PASSWORD}),f.env);assert.equal(login.status,200);
 const cookie=login.headers.get('Set-Cookie').split(';')[0];assert.match(login.headers.get('Set-Cookie'),/HttpOnly/);
 const call=action=>f.api('admin/'+action,{},false,{Cookie:cookie});assert.equal((await call('list')).status,200);
 f.setNow(f.now+4*60000);assert.equal((await call('list')).status,200);f.setNow(f.now+60001);assert.equal((await call('list')).status,401);
 const renewed=await f.service.route(f.request('admin/login',{password:f.env.ONBOARDING_ADMIN_PASSWORD}),f.env),newCookie=renewed.headers.get('Set-Cookie').split(';')[0];
 f.setNow(f.now+4*60000);assert.equal((await f.api('admin/activity',{},false,{Cookie:newCookie})).status,200);f.setNow(f.now+4*60000);assert.equal((await f.api('admin/list',{},false,{Cookie:newCookie})).status,200);
 assert.equal((await f.api('admin/logout',{},false,{Cookie:newCookie})).status,200);assert.equal((await f.api('admin/list',{},false,{Cookie:newCookie})).status,401);
});
test('emailed copies require a one-use WhatsApp code and permit exactly one ZIP download',async()=>{
 const f=intakeFixture(),a=await f.invite(),result=await f.api('submit',f.contract(a.token));assert.equal(result.status,201);result.body.id=(await f.api('receipt',{receipt:result.body.receipt})).body.id;
 const message=f.emails.findLast(email=>email.body?.includes('one ZIP')&&email.to==='client@example.com');const token=message.body.match(/#receipt=([a-f0-9]{64})/)[1];assert.notEqual(token,result.body.receipt);
 const info=await f.api('receipt',{receipt:token});assert.equal(info.body.verificationRequired,true);assert.equal(info.body.files,undefined);
 assert.equal((await f.api('file',{receipt:token,file:'document'})).status,403);assert.equal((await f.api('bundle',{receipt:token})).status,403);
 assert.equal((await f.api('download-code',{receipt:token})).status,200);assert.match(f.options.code,/^\d{6}$/);assert.equal(f.options.whatsapp.to,'33612345678');assert.equal((await f.api('download-code',{receipt:token})).status,429);
 const code=f.options.code;assert.equal((await f.api('verify-download-code',{receipt:token,code:'abcdef'})).status,400);assert.equal((await f.api('verify-download-code',{receipt:token,code})).status,200);assert.equal((await f.api('verify-download-code',{receipt:token,code})).status,400);
 assert.equal((await f.api('receipt',{receipt:token})).body.singleUse,true);const response=await f.service.route(f.request('bundle',{receipt:token}),f.env);assert.equal(response.status,200);const zip=new Uint8Array(await response.arrayBuffer());assert.deepEqual([...zip.slice(0,4)],[80,75,3,4]);assert.ok(new TextDecoder().decode(zip).includes('-Contract.pdf'));
 assert.equal((await f.api('receipt',{receipt:token})).status,410);assert.equal((await f.api('bundle',{receipt:token})).status,410);assert.equal((await f.api('admin/manifest',{id:result.body.id},true)).status,200);
});
test('revoked copies and failed WhatsApp delivery never unlock documents',async()=>{
 const f=intakeFixture(),a=await f.invite(),result=await f.api('submit',f.contract(a.token));result.body.id=(await f.api('receipt',{receipt:result.body.receipt})).body.id;await f.api('admin/renew-download',{id:result.body.id},true);
 const token=f.emails.findLast(email=>email.body?.includes('one ZIP')&&email.to==='client@example.com').body.match(/#receipt=([a-f0-9]{64})/)[1];f.options.failWhatsApp=true;
 assert.equal((await f.api('download-code',{receipt:token})).status,503);assert.equal((await f.api('bundle',{receipt:token})).status,403);
 const row=await f.env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_downloads WHERE token_hash=?1').bind(await hash(token)).first();assert.equal((await f.api('admin/revoke-download',{id:row.id},true)).status,200);assert.equal((await f.api('receipt',{receipt:token})).status,410);
});
test('replacement questionnaires keep the cloud copy until the Mac acknowledges a verified archive',async()=>{
 const f=intakeFixture(),a=await f.invite();await f.api('submit',f.contract(a.token));await f.api('admin/questionnaire',{clientId:a.invite.clientId},true);const token=f.newestToken();const q=await f.api('submit',{token,attempt:random(),answers:{goals:'Improve strength'},accurate:true,attachments:[]});assert.equal(q.status,201);q.body.id=(await f.api('receipt',{receipt:q.body.receipt})).body.id;
 const before=(await f.env.ONBOARDING_DB.prepare("SELECT count(*) n FROM onboarding_invites WHERE kind='questionnaire'").first()).n;
 const requested=await f.api('admin/questionnaire',{clientId:a.invite.clientId},true);assert.equal(requested.body.archivePending,true);assert.ok(f.objects.has(`submissions/${q.body.id}/record.json`));assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT count(*) n FROM onboarding_invites WHERE kind='questionnaire'").first()).n,before);
 const auth={Authorization:'Bearer '+f.env.ONBOARDING_SYNC_TOKEN};const response=await f.service.route(new Request('https://coaching.example/api/onboarding/sync/manifest?submission='+q.body.id,{headers:auth}),f.env),manifest=await response.json();assert.ok(manifest.archiveRequestedAt);assert.ok(manifest.archiveDigest);
 assert.equal((await f.api('sync/archive-confirm',{submission:q.body.id,digest:'wrong'},false,auth)).status,409);assert.ok(f.objects.has(`submissions/${q.body.id}/record.json`));
 assert.equal((await f.api('sync/archive-confirm',{submission:q.body.id,digest:manifest.archiveDigest},false,auth)).status,200);assert.ok(!f.objects.has(`submissions/${q.body.id}/record.json`));assert.equal((await f.api('admin/manifest',{id:q.body.id},true)).status,404);assert.equal((await f.api('receipt',{receipt:q.body.receipt})).status,410);assert.equal((await f.api('view',{token:f.newestToken()})).status,200);
 const tombstone=await f.env.ONBOARDING_DB.prepare('SELECT current,superseded_at FROM onboarding_submissions WHERE id=?1').bind(q.body.id).first();assert.equal(tombstone.current,0);assert.ok(tombstone.superseded_at);
});
test('local identity checks reject obvious names, postcodes, phones and malformed email addresses',async()=>{
 const f=intakeFixture(),a=await f.invite();for(const update of [{name:'1234'},{postcode:'banana'},{city:'1234'},{street:'12'},{phone:'+49123'}]){const body=f.contract(a.token);Object.assign(body.identity,update);assert.equal((await f.api('submit',body)).status,400,JSON.stringify(update));}
 assert.equal((await f.api('admin/invite',{email:'bad..email@example.com',name:'Client',approve:true,startDate:'2026-12-25'},true)).status,400);
 const valid=f.contract(a.token);valid.identity.country='HK';valid.identity.postcode='';assert.equal((await f.api('submit',valid)).status,201);
});
test('Checkout retries reuse their exact Stripe payload and rotate the key when the request expires',async()=>{
 const f=intakeFixture(),a=await f.invite(),body=f.contract(a.token);body.identity.country='US';body.identity.postcode='10001';Object.assign(body,{bankCountry:'US',noSepaAccount:true,stripeRecurringConsent:true});await f.api('submit',body);
 const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions').first(),record=JSON.parse(new TextDecoder().decode(f.objects.get(`submissions/${row.id}/record.json`))),calls=[];let failCheckout=true;
 const mock=async(url,input)=>{const pathname=new URL(url).pathname;
  if(pathname.startsWith('/v1/prices/')){const id=pathname.split('/').at(-1);return Response.json({id,unit_amount:id==='price_test'?20000:id==='price_first'?15000:5000,currency:'eur',recurring:id==='price_assessment'?null:{interval:'month',interval_count:1}});}
  if(pathname==='/v1/customers')return Response.json({id:'cus_retry'});
  if(pathname==='/v1/checkout/sessions'){calls.push({body:input.body,key:new Headers(input.headers).get('idempotency-key')});if(failCheckout)return Response.json({error:{type:'idempotency_error',message:'Parameters differ from the original request.'}},{status:400,headers:{'request-id':'req_retry'}});return Response.json({id:'cs_retry',url:'https://checkout.stripe.com/retry',expires_at:Math.floor(f.now/1000)+1800});}
  throw new Error('Unexpected Stripe call');
 };
 const payments=createIntakePayments({now:()=>f.now,fetch:mock});await assert.rejects(payments.checkout(f.env,row,record.snapshot,'https://coaching.example',random()),{code:'stripe_request_conflict',requestId:'req_retry'});
 f.setNow(f.now+60000);failCheckout=false;await payments.checkout(f.env,row,record.snapshot,'https://coaching.example',random());assert.deepEqual(calls[0],calls[1]);
 f.setNow(f.now+40*60000);await payments.checkout(f.env,row,record.snapshot,'https://coaching.example',random());assert.notEqual(calls[2].key,calls[1].key);assert.notEqual(calls[2].body,calls[1].body);
});
test('PDF attachments reject hidden active content and configured scanners fail closed',async()=>{
 const {inspectUpload}=await import('../server/onboarding-uploads.js');
 const pdf=await PDFDocument.create();pdf.addPage();pdf.catalog.set(PDFName.of('OpenAction'),pdf.context.obj({S:'JavaScript',JS:PDFString.of('app.alert(1)')}));await assert.rejects(inspectUpload({},'plan.pdf',await pdf.save()),{code:'unsafe_pdf'});
 await assert.rejects(inspectUpload({UPLOAD_SCAN_REQUIRED:'true'},'plan.pdf',uploadPDF),{code:'scanner_setup_required'});
 const env={UPLOAD_SCAN_URL:'https://scanner.example/scan',UPLOAD_SCAN_TOKEN:'test-token'};
 await assert.rejects(inspectUpload(env,'plan.pdf',uploadPDF,async()=>Response.json({clean:true,sha256:'wrong'})),{code:'scanner_unavailable'});
 const passed=await inspectUpload(env,'plan.pdf',uploadPDF,async(url,input)=>Response.json({clean:true,sha256:input.headers['X-Content-SHA256'],engine:'Test scanner'}));assert.equal(passed.scanState,'clean');
});
test('notification retries preserve email links and housekeeping skips removed questionnaire files',async()=>{
 const f=intakeFixture(),a=await f.invite(),result=await f.api('submit',f.contract(a.token)),initialCount=f.emails.length;
 const link=f.emails.findLast(email=>email.body?.includes('one ZIP')&&email.to==='client@example.com').body.match(/#receipt=([a-f0-9]{64})/)[1];await f.service.cleanup(f.env);await f.service.cleanup(f.env);assert.equal(f.emails.length,initialCount);assert.equal((await f.api('receipt',{receipt:link})).status,200);assert.equal((await f.api('receipt',{receipt:result.body.receipt})).status,200);
 await f.api('admin/questionnaire',{clientId:a.invite.clientId},true);const token=f.newestToken(),submitted=await f.api('submit',{token,attempt:random(),answers:{},attachments:[],accurate:true}),id=(await f.api('receipt',{receipt:submitted.body.receipt})).body.id;await f.api('admin/questionnaire',{clientId:a.invite.clientId},true);
 const response=await f.service.route(new Request('https://coaching.example/api/onboarding/sync/manifest?submission='+id,{headers:{Authorization:'Bearer '+f.env.ONBOARDING_SYNC_TOKEN}}),f.env),manifest=await response.json();assert.equal((await f.api('sync/archive-confirm',{submission:id,digest:manifest.archiveDigest},false,{Authorization:'Bearer '+f.env.ONBOARDING_SYNC_TOKEN})).status,200);await f.service.cleanup(f.env);assert.ok(!f.objects.has(`submissions/${id}/record.json`));
});
