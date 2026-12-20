import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createIntakeMail} from '../server/onboarding-mail.js';
import {REVIEWED_EMAILS} from '../server/email-copy.js';
import {publicReviewedMessage} from '../server/email-policy.js';
import {ensureCancellationFollowup} from '../server/cancellation-followups.js';
import {random,hash} from '../server/onboarding-core.js';
import {bookingFixture,isBookingMail} from './booking-management-fixture.mjs';
import {EMAIL_TEMPLATES} from '../server/email-templates.js';
async function signed(){const f=intakeFixture(),inv=await f.invite(),result=await f.api('submit',f.contract(inv.token));assert.equal(result.status,201);const client=(await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients LIMIT 1').first());return{f,result,client};}
test('completed contracts arrive once as the actual PDF; form invitations and immediate downloads remain',async()=>{
 const {f,result}=await signed(),copies=f.emails.filter(m=>m.subject==='Your completed coaching contract');assert.equal(copies.length,1);const mail=copies[0];assert.equal(mail.attachments.length,1);assert.equal(mail.attachments[0].contentType,'application/pdf');assert.match(Buffer.from(mail.attachments[0].content,'base64').toString(),/^%PDF-/);assert.equal(/onboarding\/download|#receipt=/.test(mail.body),false);
 assert.equal((await f.api('receipt',{receipt:result.body.receipt})).status,200);const again=await f.api('submit',f.contract('not-a-token'));assert.equal(again.status,410);
 assert.equal((await f.env.ONBOARDING_DB.prepare("SELECT COUNT(*) AS n FROM onboarding_downloads WHERE scope='email'").first()).n,0);
 const submission=await f.env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE kind='contract'").first();const manifest=JSON.parse(new TextDecoder().decode(f.objects.get(submission.manifest_key))),file=manifest.files.find(x=>x.id==='document');assert.deepEqual(Buffer.from(mail.attachments[0].content,'base64'),Buffer.from(f.objects.get(file.key)));
 await f.service.cleanup(f.env);assert.equal(f.emails.filter(m=>m.subject==='Your completed coaching contract').length,1);
});
test('questionnaire completion sends a plain receipt with no copy, answer, link or attachment',async()=>{
 const {f,client}=await signed();await f.api('admin/questionnaire',{clientId:client.id,approve:true},true);const token=f.newestToken(),submitted=await f.api('submit',{token,attempt:random(),accurate:true,attachments:[],answers:{goals:'PRIVATE HEALTH ANSWER'}});assert.equal(submitted.status,201,JSON.stringify(submitted));
 const message=f.emails.find(m=>m.subject==="I've received your questionnaire");assert.ok(message);assert.equal(message.attachments,undefined);assert.equal(/<a\b|onboarding\/download|PRIVATE HEALTH ANSWER|#receipt=/.test(message.body),false);assert.equal((await f.api('receipt',{receipt:submitted.body.receipt})).status,200);
});
test('retired senders never send, including obsolete messages already queued before deployment',async()=>{
 const {f}=await signed(),messages=[];const mail=createIntakeMail({now:()=>f.now,fetch:async(url,input)=>{messages.push(JSON.parse(input.body));return Response.json({success:true});}});
 for(const kind of ['checkinInvitation','billingPortal','invitationRevoked','mandateReady','mandateSigned','paymentOwner']){
  await mail.enqueue(f.env,'new-'+kind,kind,'client@example.com',{});
  await f.env.ONBOARDING_DB.prepare('INSERT INTO onboarding_mail(id,payload,created_at,expires_at) VALUES(?1,?2,?3,?4)').bind('old-'+kind,JSON.stringify({kind,to:'client@example.com',variables:{}}),f.now,f.now+864e5).run();
 }
 await mail.drain(f.env);assert.equal(messages.length,0);
 for(const path of ['download-code','verify-download-code','admin/manual-download-code','admin/prepare-download','admin/renew-download'])assert.equal((await f.api(path,{},path.startsWith('admin/'))).status,404);
});
test('shared owner notices contain no client data in body, subject, reply-to or send data',async()=>{
 const {f}=await signed(),messages=[],mail=createIntakeMail({now:()=>f.now,fetch:async(url,input)=>{messages.push(JSON.parse(input.body));return Response.json({success:true});}});
 for(const kind of ['deliveryProblem','paymentProblemOwner','cancellationOwner','billingRequestOwner','submissionOwner','manualMessageReady'])await mail.enqueue(f.env,'privacy-'+kind,kind,f.env.MAIL_TO,{clientName:'PRIVATE CLIENT',email:'private@example.net',code:'123456',actionUrl:'https://example.net/?client=PRIVATE',urgentTaskCount:2});
 await mail.drain(f.env);assert.equal(messages.length,6);for(const m of messages){assert.equal(/PRIVATE|private@example|123456|\?client=/.test(JSON.stringify(m)),false);assert.equal(m.data,undefined);assert.equal(m.reply,f.env.MAIL_FROM);assert.ok(m.body.includes('/admin'));}
 const publicMail=publicReviewedMessage('enquiryOwner',{to:f.env.MAIL_TO,reply:'private@example.net',data:{name:'PRIVATE CLIENT',message:'PRIVATE MESSAGE'}},f.env);assert.equal(/PRIVATE|private@example/.test(JSON.stringify(publicMail)),false);
});
test('invoice copies are opt-in and attach the same issued PDF while payment is pending',async()=>{
 const {f,client}=await signed(),messages=[],pdf=new TextEncoder().encode('%PDF-1.7\nReal issued invoice bytes');let downloads=0;
 const mail=createIntakeMail({now:()=>f.now,fetch:async(url,input)=>{if(String(url).startsWith('https://pay.stripe.com/')){downloads++;return new Response(pdf);}messages.push(JSON.parse(input.body));return Response.json({success:true});}});
 const {storeSnapshot}=await import('../server/billing-store.js'),{clientNotifications}=await import('../server/client-notifications.js'),{createPortalDocuments}=await import('../server/portal-documents.js');
 await storeSnapshot(f.env,'invoice',{id:'in_issued',number:'TEST',status:'open',created:f.now/1000,total:18000,currency:'eur',invoice_pdf:'https://pay.stripe.com/invoice/test/pdf'},client.id,f.now);
 await mail.enqueue(f.env,'invoice-default','invoiceIssued',client.email,{clientId:client.id,invoiceId:'in_issued'});await mail.drain(f.env);assert.equal(messages.length,0);
 await clientNotifications(f.env,client.id,'notification-preferences-save',{revision:0,preferences:{invoiceEmail:true}},f.now);
 const docs=createPortalDocuments({fetch:async()=>{downloads++;return new Response(pdf);}});const opened=await docs.file(f.env,client.id,{id:'in_issued',kind:'invoice'});assert.deepEqual(new Uint8Array(await opened.arrayBuffer()),pdf);
 await mail.enqueue(f.env,'invoice-opted-in','invoiceIssued',client.email,{clientId:client.id,invoiceId:'in_issued'});await mail.drain(f.env);assert.equal(messages.length,1);assert.deepEqual(Buffer.from(messages[0].attachments[0].content,'base64'),Buffer.from(pdf));assert.match(messages[0].body,/Payment is pending/);assert.doesNotMatch(messages[0].body,/payment was successful/i);assert.equal(downloads,1);
 await clientNotifications(f.env,client.id,'notification-preferences-save',{revision:1,preferences:{invoiceEmail:false}},f.now);
 await mail.enqueue(f.env,'invoice-opted-out','invoiceIssued',client.email,{clientId:client.id,invoiceId:'in_issued'});await mail.drain(f.env);assert.equal(messages.length,1);
});
test('personal confirmation requires the coach draft, supports an escaped personal paragraph, and sends once',async()=>{
 const {f,client}=await signed();await ensureCancellationFollowup(f.env,{id:'notice-test',clientId:client.id,email:client.email,name:client.name,endDate:'2027-01-31'},f.now);
 assert.equal((await f.api('admin/cancellation-followups/send',{id:'notice-test'},true)).status,400);
 assert.equal((await f.api('admin/cancellation-followups/send',{id:'notice-test',personalNote:'Personal <b>words</b> {{unsafe}}',reasonKnown:true})).status,401);
 const input={id:'notice-test',personalNote:'Personal <b>words</b> {{unsafe}}',reasonKnown:true};assert.equal((await f.api('admin/cancellation-followups/send',input,true)).status,200);assert.equal((await f.api('admin/cancellation-followups/send',input,true)).status,200);
 const sent=f.emails.filter(m=>m.subject==='Your coaching cancellation is confirmed');assert.equal(sent.length,1);assert.ok(sent[0].body.indexOf("You won't be charged")<sent[0].body.indexOf('Personal &lt;b&gt;words'));assert.match(sent[0].body,/&#123;&#123;unsafe&#125;&#125;/);assert.equal(sent[0].body.includes('feedback-button'),false);
 const token=/#feedback=([a-f0-9]{64})/.exec(sent[0].body)[1];assert.equal((await f.api('feedback/view',{token})).body.askLeavingReason,false);assert.equal((await f.api('feedback/submit',{token,rating:5,message:'PRIVATE FEEDBACK',reason:'SHOULD NOT STORE'})).status,200);
 const saved=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellation_followups WHERE id=?1').bind(input.id).first();assert.equal(saved.feedback_message,'PRIVATE FEEDBACK');assert.equal(saved.leaving_reason,'');assert.equal(f.emails.some(m=>JSON.stringify(m).includes('PRIVATE FEEDBACK')),false);
});
test('a withdrawn invitation is explained on opening and sends no separate notification',async()=>{
 const f=intakeFixture(),inv=await f.invite(),before=f.emails.length;assert.equal((await f.api('admin/revoke',{id:inv.invite.id},true)).status,200);assert.equal(f.emails.length,before);assert.equal((await f.api('view',{token:inv.token})).body.code,'invitation_unavailable');
});
test('authenticated dashboard call cancellation requires a personal reason and sends that exact escaped text',async()=>{
 const f=bookingFixture(),intake=intakeFixture();Object.assign(f.env,{ONBOARDING_FILES:intake.env.ONBOARDING_FILES,ONBOARDING_ADMIN_PASSWORD:intake.env.ONBOARDING_ADMIN_PASSWORD,ONBOARDING_ORIGIN:'https://coaching.example'});
 await f.book();const row=f.env.ANALYTICS_DB.sqlite.prepare('SELECT id FROM managed_bookings').get(),body={managedId:row.id,attempt:crypto.randomUUID(),inviteToReschedule:true,reason:'A personal <reason>\nFrom me.'};
 const request=(authenticated=true,values=body)=>new Request('https://coaching.example/api/onboarding/admin/cancel-call',{method:'POST',headers:{Origin:'https://coaching.example','Content-Type':'application/json',...(authenticated?{Authorization:'Bearer '+f.env.ONBOARDING_ADMIN_PASSWORD}:{})},body:JSON.stringify(values)});
 assert.equal((await f.handle(request(false),f.env)).status,401);
 assert.equal((await f.handle(request(true,{...body,reason:''}),f.env)).status,400);
 const result=await f.handle(request(),f.env);assert.equal(result.status,200,await result.clone().text());
 const email=f.emails.findLast(m=>isBookingMail(m,EMAIL_TEMPLATES.bookingCancelledGuest));assert.ok(email);assert.ok(email.body.includes('A personal &lt;reason&gt;<br>From me.'));assert.equal(f.emails.some(m=>m.to===f.env.MAIL_TO&&m.body.includes('A personal')),false);
});
