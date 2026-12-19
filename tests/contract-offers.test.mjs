import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {validateAnswers,snapshot} from '../server/onboarding-core.js';
import {periodAt,normaliseOffer,firstInvoiceParts,pauseCreditPlan,cancellationPlan,cycleTimestamp} from '../assets/coaching/billing-rules.js';
import {initialPhases} from '../server/billing-stripe.js';
const consent={accept:true,privacy:true,whatsapp:true,health:true,media:false};
async function offer(f){f.options.modernContracts=true;const invited=await f.invite();const submitted=await f.api('submit',f.contract(invited.token,{consents:consent}));assert.equal(submitted.status,201,JSON.stringify(submitted));const receipt=await f.api('receipt',{receipt:submitted.body.receipt});assert.equal(receipt.status,200,JSON.stringify(receipt));return {submitted,receipt:receipt.body};}

test('new contract remains an offer; payment is blocked until explicit provider acceptance email with PDF',async()=>{
 const f=intakeFixture(),{submitted,receipt}=await offer(f);
 assert.equal(receipt.contractState,'provider_pending');assert.equal(receipt.paymentToken,null);assert.equal(receipt.paymentRoute,null);
 assert(!f.emails.some(mail=>mail.attachments?.length));
 const attempted=await f.api('checkout',{receipt:submitted.body.receipt});assert.equal(attempted.status,409);
 const accepted=await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true);assert.equal(accepted.status,200,JSON.stringify(accepted));
 const updated=await f.api('receipt',{receipt:submitted.body.receipt});assert.equal(updated.body.contractState,'complete');assert.equal(updated.body.paymentRoute,'stripe');assert(updated.body.paymentToken);
 assert(f.emails.some(mail=>mail.body?.includes('I accept your coaching offer')&&mail.attachments?.length===1));
 const messages=f.emails.length;await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true);assert.equal(f.emails.length,messages);
});
test('withdrawn or expired offers cannot become payable contracts',async()=>{
 for(const action of ['withdraw','expire']){
  const f=intakeFixture(),{submitted,receipt}=await offer(f);
  if(action==='withdraw'){const result=await f.api('withdraw-offer',{receipt:submitted.body.receipt});assert.equal(result.status,200);}
  else f.setNow(f.now+8*864e5);
  const accepted=await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true);assert.equal(accepted.status,410,JSON.stringify(accepted));
  const row=await f.env.ONBOARDING_DB.prepare('SELECT payment_access_hash,acceptance_sent_at FROM onboarding_submissions WHERE id=?1').bind(receipt.id).first();assert.equal(row.acceptance_sent_at,null);assert.equal(row.payment_access_hash,null);
 }
});
test('new price schedule uses continuous 30-day cycles and conserves pause credits across cycles',()=>{
 const offer=normaliseOffer({monthlyMinor:20000,promotionalMinor:18000,assessmentMinor:5000,billingCycleDays:30});
 assert.deepEqual(firstInvoiceParts(offer),{total:18000,assessment:5000,support:13000});
 assert.deepEqual(periodAt('2027-01-10','2027-02-08',offer),{index:0,start:'2027-01-10',end:'2027-02-08',until:'2027-02-09'});
 assert.equal(periodAt('2027-01-10','2027-03-11',offer).index,2);
 const credit=pauseCreditPlan({coachingStart:'2027-01-10',start:'2027-03-04',end:'2027-03-18',offer,noticeDate:'2027-02-15'});assert.equal(credit.totalCredit,9000);assert.equal(credit.periods.length,2);
 assert.throws(()=>pauseCreditPlan({coachingStart:'2027-01-10',start:'2027-03-04',end:'2027-03-19',offer}),/pause_requires_15_or_30_days/);
 const full=pauseCreditPlan({coachingStart:'2027-01-10',start:'2027-04-04',end:'2027-05-03',offer});assert.equal(full.totalCredit,18000);
 assert.equal(cancellationPlan({coachingStart:'2027-01-10',receivedDate:'2027-01-20',offer}).endDate,'2027-02-08');
 assert.equal(cycleTimestamp('2027-03-10',1,offer)-cycleTimestamp('2027-03-10',0,offer),30*86400);
});
test('questionnaire enforces height/weight, supports personal availability and clears deferred health on the server',async()=>{
 const snap=await snapshot({},'2027-01-10','Coach',Date.parse('2026-12-19T12:00Z'));
 const input={goals:'Improve strength and feel better',experience:'1to2',sex:'F',heightCm:170,weightKg:70,discussHealth:true,conditionsYes:'yes',conditions:'This must be discarded',allergies:'Discard this too',trainingLocation:['gym','home'],gym:'My gym',trainingEquipment:'Dumbbells',sessions:3,sessionMinutes:60,availabilityRestrictions:'No Tuesdays; rotating shifts'};
 const result=validateAnswers(input,{health:true},snap.questionnaireSections);assert.equal(result.conditions,'');assert.equal(result.allergies,'');assert.equal(result.availabilityRestrictions,input.availabilityRestrictions);
 assert.throws(()=>validateAnswers({...input,heightCm:''},{health:true},snap.questionnaireSections),error=>error.field==='heightCm');
 assert.throws(()=>validateAnswers({...input,trainingLocation:['other'],elsewhere:''},{health:true},snap.questionnaireSections),error=>error.field==='elsewhere');
});
test('guardian approval leaves a minor’s offer pending until the coach verifies authority and accepts',async()=>{
 const f=intakeFixture();f.options.modernContracts=true;const invitation=await f.invite(),body=f.contract(invitation.token,{consents:consent});body.identity.birthDate='2009-01-15';body.identity.guardianName='First Guardian';body.identity.guardianEmail='guardian@example.com';
 const result=await f.api('submit',body);assert.equal(result.status,201,JSON.stringify(result));const receipt=(await f.api('receipt',{receipt:result.body.receipt})).body;
 assert.equal(receipt.contractState,'guardian_pending');assert.equal((await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true)).status,409);
 const token=f.newestToken('guardian@example.com'),approval=await f.api('submit',{token,attempt:'b'.repeat(64),name:'First Guardian',phone:'+4915201234567',approve:true,authorityConfirmed:true,authority:'sole'});assert.equal(approval.status,201,JSON.stringify(approval));
 assert.equal((await f.api('receipt',{receipt:result.body.receipt})).body.contractState,'provider_pending');
 assert.equal((await f.api('admin/accept-contract',{id:receipt.id,confirm:true},true)).body.code,'guardian_authority_verification_required');
 assert.equal((await f.api('admin/accept-contract',{id:receipt.id,confirm:true,guardianAuthorityConfirmed:true},true)).status,200);
 assert.equal((await f.api('receipt',{receipt:result.body.receipt})).body.contractState,'complete_verified');
});
test('Stripe uses 30-day prices, with onboarding included exactly once and ongoing launch pricing retained',async()=>{
 const prices=[],stripe={prices:{async list({lookup_keys}){return {data:prices.filter(p=>lookup_keys.includes(p.lookup_key))};},async create(input){const p={id:'price_'+prices.length,...input};prices.push(p);return p;}}};
 const env={STRIPE_COACHING_PRODUCT_ID:'prod_coaching',STRIPE_ASSESSMENT_PRODUCT_ID:'prod_assessment'},offer=normaliseOffer({monthlyMinor:20000,promotionalMinor:18000,assessmentMinor:5000,billingCycleDays:30}),phases=await initialPhases(stripe,env,offer,'2027-03-10',{});
 const price=id=>prices.find(p=>p.id===id);
 assert.equal(price(phases[0].items[0].price).unit_amount,13000);assert.equal(price(phases[0].add_invoice_items[0].price).unit_amount,5000);assert.equal(price(phases[1].items[0].price).unit_amount,18000);assert.equal(phases[1].add_invoice_items,undefined);
 for(const p of prices.filter(p=>p.recurring))assert.deepEqual(p.recurring,{interval:'day',interval_count:30});
 assert.equal(phases[0].end_date-phases[0].start_date,30*86400);assert.equal(phases[1].start_date,phases[0].end_date);
});
