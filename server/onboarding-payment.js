import Stripe from 'stripe';
import { fail, json, boundedBytes } from './onboarding-core.js';

export function createIntakePayments({now=()=>Date.now(),fetch=globalThis.fetch}={}){
 const client=env=>{if(!env.STRIPE_SECRET_KEY)fail('stripe_setup_required',503);return new Stripe(env.STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(fetch),maxNetworkRetries:1,timeout:15000});};
 async function verifyPrices(stripe,env){
  const definitions=[[env.STRIPE_MONTHLY_PRICE_ID,20000,true],[env.STRIPE_FIRST_MONTH_PRICE_ID,15000,true],[env.STRIPE_ASSESSMENT_PRICE_ID,5000,false]];
  for(const [id,amount,recurring]of definitions){if(!id)fail('stripe_setup_required',503);const p=await stripe.prices.retrieve(id);if(p.unit_amount!==amount||p.currency!=='eur'||(recurring?(p.recurring?.interval!=='month'||p.recurring?.interval_count!==1):!!p.recurring))fail('invalid_stripe_price',503);}
 }
 async function checkout(env,submission,snapshot,origin,receipt){
  if(submission.payment_route!=='stripe')fail('stripe_only_without_sepa',403);
  if(!submission.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
  if(snapshot.startDate<new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}))fail('start_date_passed',409);
  if(submission.stripe_subscription||submission.stripe_schedule)fail('subscription_already_created',409);
  const db=env.ONBOARDING_DB;
  await db.prepare('INSERT INTO onboarding_checkout (submission_id) VALUES (?1) ON CONFLICT DO NOTHING').bind(submission.id).run();
  const row=await db.prepare('SELECT * FROM onboarding_checkout WHERE submission_id=?1').bind(submission.id).first();
  if(row.checkout_url&&row.expires_at>now())return {url:row.checkout_url};
  const acquired=await db.prepare('UPDATE onboarding_checkout SET lease_until=?1 WHERE submission_id=?2 AND lease_until<=?3 RETURNING *').bind(now()+60000,submission.id,now()).first();
  if(!acquired)fail('payment_preparing',409);
  try{
   const stripe=client(env),url=origin+'/onboarding/download#receipt='+receipt;
   await verifyPrices(stripe,env);
   let customer=submission.stripe_customer;
   if(!customer){const created=await stripe.customers.create({email:submission.email,name:submission.name,metadata:{onboarding_submission:submission.id}},{idempotencyKey:'onboarding-customer-'+submission.id});customer=created.id;await db.prepare('UPDATE onboarding_submissions SET stripe_customer=?1 WHERE id=?2').bind(customer,submission.id).run();}

   const session=await stripe.checkout.sessions.create({
    mode:'setup',payment_method_types:['card'],customer,currency:'eur',
    client_reference_id:submission.id,metadata:{onboarding_submission:submission.id},
    setup_intent_data:{metadata:{onboarding_submission:submission.id}},
    custom_text:{submit:{message:`Save your card for coaching: €200 on ${snapshot.startDate}, then €200 monthly until cancelled under your contract. The first €200 includes €50 assessment and €150 support. No charge is taken today if your agreed start is later.`}},
    success_url:url,cancel_url:url,locale:'en',expires_at:Math.floor(now()/1000)+1800
   },{idempotencyKey:'onboarding-checkout-'+submission.id+'-'+row.attempt});
   await db.prepare('UPDATE onboarding_checkout SET checkout_id=?1,checkout_url=?2,expires_at=?3,lease_until=0,attempt=attempt+1 WHERE submission_id=?4').bind(session.id,session.url,session.expires_at*1000,submission.id).run();
   return {url:session.url};
  }catch(e){await db.prepare('UPDATE onboarding_checkout SET lease_until=0 WHERE submission_id=?1').bind(submission.id).run();throw e;}
 }
 async function setupSchedule(env,obj,submission,stripe){
  if(submission.stripe_schedule)return;
  if(!obj.setup_intent||obj.customer!==submission.stripe_customer)fail('invalid_stripe_session',400);
  const intent=await stripe.setupIntents.retrieve(obj.setup_intent);
  if(intent.status!=='succeeded'||!intent.payment_method)fail('stripe_setup_not_complete',409);

  let existing=null;
  for await(const candidate of stripe.subscriptionSchedules.list({customer:obj.customer,limit:100})){
   if(candidate.metadata?.onboarding_submission!==submission.id)continue;
   if(existing)fail('multiple_stripe_schedules_require_review',409);
   existing=candidate;
  }
  if(existing){await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET stripe_schedule=?1,payment_status=?2 WHERE id=?3').bind(existing.id,existing.status==='canceled'?'cancelled':'scheduled',submission.id).run();return;}
  const record=await (await env.ONBOARDING_FILES.get(`submissions/${submission.id}/record.json`)).json();
  const start=record.snapshot.startDate,today=new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
  if(start<today){await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET payment_status='setup_needs_review' WHERE id=?1").bind(submission.id).run();return;}
  const metadata={onboarding_submission:submission.id};
  const startsAt=Math.floor(Date.parse(start+'T12:00:00Z')/1000);
  const schedule=await stripe.subscriptionSchedules.create({
   customer:obj.customer,start_date:startsAt>now()/1000?startsAt:'now',end_behavior:'release',metadata,
   default_settings:{collection_method:'charge_automatically',default_payment_method:typeof intent.payment_method==='string'?intent.payment_method:intent.payment_method.id},
   phases:[
    {duration:{interval:'month',interval_count:1},items:[{price:env.STRIPE_FIRST_MONTH_PRICE_ID,quantity:1}],add_invoice_items:[{price:env.STRIPE_ASSESSMENT_PRICE_ID,quantity:1}],metadata,proration_behavior:'none'},
    {duration:{interval:'month',interval_count:1},items:[{price:env.STRIPE_MONTHLY_PRICE_ID,quantity:1}],metadata,proration_behavior:'none'}
   ]
  },{idempotencyKey:'onboarding-schedule-'+submission.id});
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET stripe_schedule=?1,payment_status='scheduled' WHERE id=?2").bind(schedule.id,submission.id).run();
 }
 async function webhook(request,env,mail,origin){
  if(!env.STRIPE_WEBHOOK_SECRET)fail('stripe_setup_required',503);
  const bytes=await boundedBytes(request,1024*1024);let event;
  try{event=await client(env).webhooks.constructEventAsync(new TextDecoder().decode(bytes),request.headers.get('Stripe-Signature')||'',env.STRIPE_WEBHOOK_SECRET,300,Stripe.createSubtleCryptoProvider());}catch{fail('invalid_stripe_signature',400);}
  const db=env.ONBOARDING_DB;
  if(await db.prepare('SELECT id FROM onboarding_stripe_events WHERE id=?1').bind(event.id).first())return json({ok:true});
  const obj=event.data.object,meta=obj.metadata||obj.parent?.subscription_details?.metadata||{};
  let submissionId=meta.onboarding_submission||obj.parent?.subscription_details?.metadata?.onboarding_submission;
  const subscriptionId=typeof obj.subscription==='string'?obj.subscription:obj.subscription?.id||obj.parent?.subscription_details?.subscription;
  if(!submissionId&&subscriptionId){const s=await db.prepare('SELECT id FROM onboarding_submissions WHERE stripe_subscription=?1').bind(subscriptionId).first();submissionId=s?.id;}
  const sub=submissionId?await db.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND payment_route='stripe'").bind(submissionId).first():null;
  if(sub&&event.type==='checkout.session.completed'&&obj.mode==='setup')await setupSchedule(env,obj,sub,client(env));
  let status=null;
  if(event.type==='invoice.paid')status='paid';
  if(event.type==='invoice.payment_failed')status='payment_failed';
  if(event.type==='invoice.payment_action_required')status='authentication_required';
  if(event.type==='customer.subscription.deleted')status='cancelled';
  if(sub){
   const updates=[db.prepare('INSERT INTO onboarding_stripe_events (id,created_at) VALUES (?1,?2) ON CONFLICT DO NOTHING').bind(event.id,now())];
   if(event.type.startsWith('customer.subscription.'))updates.push(db.prepare('UPDATE onboarding_submissions SET stripe_subscription=?1 WHERE id=?2').bind(obj.id,sub.id));
   if(subscriptionId)updates.push(db.prepare('UPDATE onboarding_submissions SET stripe_subscription=?1 WHERE id=?2').bind(subscriptionId,sub.id));
   if(status)updates.push(db.prepare('UPDATE onboarding_submissions SET payment_status=?1,payment_event_at=?2 WHERE id=?3 AND payment_event_at<=?2').bind(status,event.created,sub.id));
   await db.batch(updates);
   await mail.enqueue(env,'payment-'+event.id,'paymentOwner',env.MAIL_TO,{actionUrl:origin+'/onboarding/admin'});
   if(['payment_failed','authentication_required'].includes(status)&&obj.hosted_invoice_url?.startsWith('https://invoice.stripe.com/'))await mail.enqueue(env,'payment-client-'+event.id,'paymentAction',sub.email,{actionUrl:obj.hosted_invoice_url});
  }else await db.prepare('INSERT INTO onboarding_stripe_events (id,created_at) VALUES (?1,?2) ON CONFLICT DO NOTHING').bind(event.id,now()).run();
  return json({ok:true});
 }
 return {checkout,webhook};
}
