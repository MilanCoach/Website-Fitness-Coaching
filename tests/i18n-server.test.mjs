import test from 'node:test';
import assert from 'node:assert/strict';
import {REVIEWED_EMAILS,reviewedEmail} from '../server/email-copy.js';
import {EMAIL_TRANSLATIONS,localizedEmailSpec} from '../server/email-locale.js';
import {publicReviewedMessage,emailLanguageLinks} from '../server/email-policy.js';
import {templateMessage} from '../server/email.js';
import {bookingTemplateMessage} from '../server/booking-emails.js';
import {formatDate,formatDateRange,formatMeetingTime} from '../server/email-copy-data.js';
import {createHandler} from '../server/worker.js';
import {bookingFixture,tokenFrom} from './booking-management-fixture.mjs';
import {createIntakeMail} from '../server/onboarding-mail.js';
import {intakeFixture} from './onboarding-fixture.mjs';
import {billingFixture} from './billing-fixture.mjs';

const tokens=body=>(body.match(/{{[\s\S]*?}}|{%[\s\S]*?%}/g)||[]).sort();
test('all approved email source text has German, French and Latin Serbian translations without changing template variables',()=>{
 const known=new Set(EMAIL_TRANSLATIONS.map(row=>row[0])),brand=new Set(['.','Milan Grubor','Milan','WhatsApp:','+49 1520 4380224']);
 for(const [key,spec]of Object.entries(REVIEWED_EMAILS)){
  const text=[spec.subject,...spec.body.replace(/<style>[\s\S]*?<\/style>/,'').split(/(<[^>]*>|{%[\s\S]*?%})/g)];
  for(const part of text){const value=part.trim();if(value&&!value.startsWith('<')&&!value.startsWith('{%')&&!/^{{[^}]+}}$/.test(value)&&!brand.has(value))assert.ok(known.has(value),key+': '+value);}
  for(const language of ['de','fr','sr']){const localized=localizedEmailSpec(spec,language);assert.deepEqual(tokens(localized.body),tokens(spec.body));assert.equal(localized.subject.includes('{{')||localized.subject!==spec.subject,true,key);assert.match(localized.body,new RegExp('<html lang="'+(language==='sr'?'sr-Latn':language)+'">'));}
 }
 for(const row of EMAIL_TRANSLATIONS)assert.equal(row.length,4);
});
test('email interpolation keeps names, personal notes, reasons and links verbatim and escaped',()=>{
 const mail=reviewedEmail('cancellationProcessed',{language:'de',firstName:'Save <name>',endDate:'3. Januar 2027',personalNote:'Best wishes,\n<private> {{unsafe}}',feedbackUrl:'https://example.test/feedback?x=1&y=2',monogramUrl:''});
 assert.equal(mail.subject,'Deine Coaching-Kündigung ist bestätigt');assert.match(mail.body,/Best wishes,<br>&lt;private&gt; &#123;&#123;unsafe&#125;&#125;/);assert.match(mail.body,/Save &lt;name&gt;/);assert.match(mail.body,/x=1&amp;y=2/);
 const source=publicReviewedMessage('enquiryReceipt',{to:'x@example.test',data:{recipientName:'Private User',language:'sr',isWhatsapp:true}},{});assert.match(source.body,/Zdravo Private,/);assert.match(source.subject,/Primio sam/);
 const direct=templateMessage('enquiryReceipt',{to:'x@example.test',data:{recipientName:'Private User',language:'fr',isWhatsapp:false}},{});assert.equal(direct.template,undefined);assert.match(direct.body,/Je l’ai reçu/);
});
test('localized booking verification sends the rendered translation even without hosted templates',()=>{
 const mail=bookingTemplateMessage({}, {templateKey:'bookingVerification',to:'x@example.test',url:'https://example.test/#token=private',data:{language:'de',guestName:'<Guest>',bookingTime:'3. Januar 2027',contactLabel:'25 minutes via Zoom'}});
 assert.equal(mail.template,undefined);assert.equal(mail.subject,'Bestätige deine Buchung');assert.match(mail.body,/Hallo &lt;Guest&gt;,/);assert.match(mail.body,/25 Minuten per Zoom/);assert.match(mail.body,/#token=private/);
});
test('dates respect recipient language and calendar validation, and email links carry language only on the owned origin',()=>{
 assert.match(formatDate('2027-01-03',{language:'de'}),/Januar/);assert.match(formatDateRange('2027-01-03','2027-02-04','sr').startDate,/januar/);assert.throws(()=>formatDate('2027-02-31',{language:'de'}));assert.match(formatMeetingTime('2027-01-03T13:00:00Z','Europe/Berlin','','fr'),/janvier/);
 const data=emailLanguageLinks({language:'de',actionUrl:'https://coaching.example/onboarding#token=private',feedbackUrl:'https://billing.stripe.com/private'},{ONBOARDING_ORIGIN:'https://coaching.example'});assert.match(data.actionUrl,/\?lang=de#token=private$/);assert.equal(data.feedbackUrl,'https://billing.stripe.com/private');
});
test('new booking locale survives guest rescheduling and owner cancellation with the personal reason preserved',async()=>{
 const f=bookingFixture(),start=new Date(f.now+864e5).toISOString();
 const created=await f.api('/api/book',{name:'Test Guest',email:'client@example.com',message:'Test booking',website:'',start,timeZone:'Europe/Berlin',language:'fr'});assert.equal(created.status,201);
 const confirmation=f.emails.find(mail=>mail.subject==='Ton appel avec Milan est réservé');assert.ok(confirmation);assert.match(confirmation.body,/décembre/);
 const href=/href="([^"]+)"[^>]*>Changer l’horaire/.exec(confirmation.body)?.[1];assert.ok(href);const token=tokenFrom(href.replaceAll('&amp;','&'));
 assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT language FROM managed_booking_languages').get().language,'fr');
 const changed=await f.api('/api/booking/reschedule',{token,...f.future(2)});assert.equal(changed.status,200);assert.ok(f.emails.some(mail=>mail.subject==='L’horaire de ton appel a changé'));
 const row=f.env.ANALYTICS_DB.sqlite.prepare('SELECT id FROM managed_bookings').get();
 const cancelled=await f.api('/api/booking/cancel',{token:f.newestLinks().ownerToken,password:f.env.BOOKING_ADMIN_PASSWORD,reason:'Private <reason>',inviteToReschedule:false});assert.equal(cancelled.status,200);
 const cancellation=f.emails.findLast(mail=>mail.subject==='Ton appel a été annulé');assert.ok(cancellation);assert.match(cancellation.body,/Private &lt;reason&gt;/);assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT language FROM managed_booking_languages WHERE managed_id=?').get(row.id).language,'fr');
});
test('queued client email follows the current profile language rather than the language when it was queued',async()=>{
 const f=intakeFixture(),inv=await f.invite();const signed=await f.api('submit',f.contract(inv.token));assert.equal(signed.status,201);
 const client=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients LIMIT 1').first();const profile=await f.env.ONBOARDING_DB.prepare('SELECT preferences FROM planner_profiles WHERE client_id=?1').bind(client.id).first();
 await f.env.ONBOARDING_DB.prepare('UPDATE planner_profiles SET preferences=?1 WHERE client_id=?2').bind(JSON.stringify({...JSON.parse(profile.preferences),language:'de'}),client.id).run();
 const sent=[],mail=createIntakeMail({now:()=>f.now,fetch:async(url,input)=>{sent.push(JSON.parse(input.body));return Response.json({success:true});}});
 await mail.enqueue(f.env,'localized-plan','planReady',client.email,{language:'fr',actionUrl:'https://coaching.example/client'});await mail.drain(f.env);
 assert.equal(sent.length,1);assert.equal(sent[0].subject,'Dein Coaching-Plan ist fertig');assert.match(sent[0].body,/<html lang="de">/);
 await mail.enqueue(f.env,'localized-contact','contactVerification','new-address@example.com',{clientId:client.id,code:'123456'});await mail.drain(f.env);assert.equal(sent[1].to,'new-address@example.com');assert.match(sent[1].body,/Bestätige deine E-Mail-Adresse/);
});
test('booking cleanup removes language records with the expired booking',async()=>{
 const f=bookingFixture();await f.book();assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM managed_booking_languages').get().n,1);
 f.setNow(f.now+40*864e5);await f.handle.retryBookingChanges(f.env);
 assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM managed_bookings').get().n,0);assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM managed_booking_languages').get().n,0);
});
test('onboarding preserves selected interface language separately from the coaching conversation language',async()=>{
 const f=intakeFixture(),inv=await f.invite(),body=f.contract(inv.token);body.identity.coachingLanguage='fr';body.language='de';const signed=await f.api('submit',body);assert.equal(signed.status,201);
 const client=await f.env.ONBOARDING_DB.prepare('SELECT id,language FROM coaching_clients LIMIT 1').first(),profile=await f.env.ONBOARDING_DB.prepare('SELECT preferences FROM planner_profiles WHERE client_id=?1').bind(client.id).first();assert.equal(client.language,'de');assert.equal(JSON.parse(profile.preferences).language,'de');
 const submission=await f.env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE kind='contract' AND current=1").first(),record=JSON.parse(new TextDecoder().decode(f.objects.get('submissions/'+submission.id+'/record.json')));assert.equal(record.interfaceLanguage,'de');assert.equal(record.data.identity.coachingLanguage,'fr');assert.ok(f.emails.some(mail=>mail.subject==='Dein abgeschlossener Coaching-Vertrag'));
});
test('malformed public and onboarding language fields fail before side effects',async()=>{
 const booking=bookingFixture();const handle=createHandler({fetch:booking.fetch,now:()=>booking.now,turnstileVerify:async()=>true}),invalid=await handle(booking.request('/api/book',{name:'Test Guest',email:'client@example.com',message:'Test booking',website:'',start:new Date(booking.now+864e5).toISOString(),timeZone:'Europe/Berlin',language:{toString:1}}),booking.env);assert.equal(invalid.status,400);assert.equal(booking.emails.length,0);
 const f=intakeFixture(),inv=await f.invite();const submitted=await f.api('submit',{...f.contract(inv.token),language:['de']});assert.equal(submitted.status,400);assert.equal(submitted.body.field,'language');
});

test('Stripe Checkout uses the interface locale and preserves it when returning to the site',async()=>{
 const f=await billingFixture();const checkout=language=>f.payments.checkout(f.env,f.row,f.record.snapshot,'https://coaching.example',f.submitted.body.receipt,'sepa_debit',language);
 await checkout('de');assert.equal(f.models.sessions[0].locale,'de');assert.match(f.models.sessions[0].success_url,/\?lang=de#payment=/);
 await checkout('fr');assert.equal(f.models.sessions[0].status,'expired');assert.equal(f.models.sessions[1].locale,'fr');assert.equal(f.models.customers.length,1);
 await checkout('sr');assert.equal(f.models.sessions[2].locale,'en');assert.match(f.models.sessions[2].success_url,/\?lang=sr#payment=/);
});
