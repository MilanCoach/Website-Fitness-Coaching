import {stripeClient,stripeMode,stripeId,collect} from './billing-stripe.js';
import {accountFor} from './billing-store.js';
import {withBillingLock,fencedStripe} from './billing-lock.js';
import {activateReadyClients} from './client-lifecycle.js';
import {fail,clean,hash} from './onboarding-core.js';
import {paymentExemptionCopy} from '../assets/coaching/payment-exemption.js';

export async function paymentExemption(env,clientId){
 const row=await env.ONBOARDING_DB.prepare('SELECT * FROM billing_payment_exemptions WHERE client_id=?1 AND mode=?2').bind(clientId,stripeMode(env)).first();
 return {enabled:row?.state==='enabled',pending:row?.state==='enabling',blocked:row?.state==='enabled'||row?.state==='enabling',version:row?.version||0,enabledAt:row?.enabled_at||null,updatedAt:row?.updated_at||null,error:row?.last_error||null};
}
export async function paymentExemptionPeriods(env,clientId){
 return (await env.ONBOARDING_DB.prepare('SELECT started_at,ended_at FROM billing_payment_exemption_periods WHERE client_id=?1 AND mode=?2 ORDER BY started_at').bind(clientId,stripeMode(env)).all()).results||[];
}
function auditStatements(env,{id,clientId,owner,action,detail,result,stamp}){
 return [
  env.ONBOARDING_DB.prepare('INSERT INTO billing_audit(id,client_id,mode,actor,action,created_at,input,result) VALUES(?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(id) DO NOTHING').bind(id,clientId,stripeMode(env),owner,action,stamp,JSON.stringify({reason:detail}),JSON.stringify(result)),
  env.ONBOARDING_DB.prepare('INSERT INTO onboarding_events(id,event_key,client_id,subject_id,kind,created_at,actor,detail) VALUES(?1,?2,?3,?3,?4,?5,?6,?7) ON CONFLICT(event_key) DO NOTHING').bind(crypto.randomUUID(),id,clientId,action,stamp,owner,detail)
 ];
}
export async function assertBillingAllowed(env,clientId){
 const exemption=await paymentExemption(env,clientId);
 if(exemption.blocked)fail(exemption.pending?'payment_exemption_pending':'payment_exempt',409);
 return exemption;
}
export function restartBillingSnapshot(snapshot,exemption,stamp){
 if(!exemption.version||exemption.blocked)return snapshot;
 const today=new Date(stamp).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
 return {...snapshot,startDate:snapshot.startDate>today?snapshot.startDate:today,offer:{...(snapshot.offer||{monthlyMinor:snapshot.monthlyFee||20000}),assessmentMinor:0}};
}
export async function exemptionSnapshot(env,clientId,snapshot){
 const exemption=await paymentExemption(env,clientId);
 if(exemption.pending)fail('payment_exemption_pending',409);
 if(!exemption.enabled)return snapshot;
 const copy=paymentExemptionCopy('en'),result=structuredClone(snapshot);
 result.paymentExempt=true;result.paymentExemptionVersion=exemption.version;
 result.sections[0].paragraphs.unshift(copy.contractNotice);
 result.sections[1].paragraphs=result.sections[1].paragraphs.map((text,index,items)=>items[index-1]==='Billing'?copy.enabled:text);
 result.consents=result.consents.map(consent=>consent.id==='accept'?{...consent,label:copy.accept}:consent);
 delete result.hash;result.hash=await hash(JSON.stringify(result));return result;
}

export function createPaymentExemptions({now=()=>Date.now(),fetch=globalThis.fetch,client=stripeClient}={}){
 async function checkUnsettled(stripe,customerId){
  const invoices=await collect(stripe.invoices.list({customer:customerId,limit:100})),charges=await collect(stripe.charges.list({customer:customerId,limit:100}));
  if(invoices.some(invoice=>['draft','open'].includes(invoice.status)&&(invoice.amount_remaining>0||invoice.total>0))||charges.some(charge=>['pending','processing'].includes(charge.status)))fail('payment_exemption_unsettled_payment',409);
 }
 async function finish(env,clientId,owner,lease){
  const mode=stripeMode(env),db=env.ONBOARDING_DB,row=await db.prepare('SELECT * FROM billing_payment_exemptions WHERE client_id=?1 AND mode=?2').bind(clientId,mode).first();
  if(row.state!=='enabling')return paymentExemption(env,clientId);
  const account=await accountFor(env,clientId);
  if(account?.customer_id){
   const stripe=fencedStripe(client(env,fetch),lease),key='payment-exempt:'+mode+':'+row.operation_id;
   const subscriptions=new Set(account.subscription_id?[account.subscription_id]:[]);
   if(account.schedule_id){const schedule=await stripe.subscriptionSchedules.retrieve(account.schedule_id);for(const candidate of [schedule.subscription,schedule.released_subscription])if(stripeId(candidate))subscriptions.add(stripeId(candidate));if(!['released','canceled','completed'].includes(schedule.status))await stripe.subscriptionSchedules.cancel(schedule.id,{invoice_now:false,prorate:false},{idempotencyKey:key+':schedule'});}
   // A released schedule can still have a live subscription. Check it independently.
   for(const id of subscriptions){const subscription=await stripe.subscriptions.retrieve(id);if(!['canceled','incomplete_expired'].includes(subscription.status))await stripe.subscriptions.cancel(subscription.id,{invoice_now:false,prorate:false},{idempotencyKey:key+':subscription:'+id});}
   const checkout=account.contract_id?await db.prepare('SELECT checkout_id FROM onboarding_checkout WHERE submission_id=?1').bind(account.contract_id).first():null;
   if(checkout?.checkout_id){const session=await stripe.checkout.sessions.retrieve(checkout.checkout_id);if(session.status==='open')await stripe.checkout.sessions.expire(session.id,{}, {idempotencyKey:key+':checkout'});}
   await checkUnsettled(stripe,account.customer_id);
  }
  await lease.refresh();
  await db.batch([
   db.prepare("UPDATE billing_payment_exemptions SET state='enabled',enabled_at=?1,last_error=NULL,updated_at=?1 WHERE client_id=?2 AND mode=?3 AND state='enabling'").bind(now(),clientId,mode),
   db.prepare('INSERT INTO billing_payment_exemption_periods(operation_id,client_id,mode,started_at) VALUES(?1,?2,?3,?4) ON CONFLICT(operation_id) DO NOTHING').bind(row.operation_id,clientId,mode,now()),
   db.prepare("UPDATE billing_accounts SET status='payment_exempt',next_payment_at=NULL,next_payment_amount=0,cancel_at=NULL,last_error=NULL,updated_at=?1,version=version+1 WHERE client_id=?2 AND mode=?3").bind(now(),clientId,mode),
   db.prepare("UPDATE onboarding_submissions SET payment_status='exempt' WHERE client_id=?1 AND kind='contract' AND current=1").bind(clientId),
   db.prepare("UPDATE client_notifications SET resolved_at=COALESCE(resolved_at,?1) WHERE client_id=?2 AND type='payment'").bind(now(),clientId),
   db.prepare("UPDATE billing_operations SET expires_at=?1 WHERE client_id=?2 AND mode=?3 AND state='preview'").bind(now(),clientId,mode),
   ...auditStatements(env,{id:'payment-exempt:'+row.operation_id,clientId,owner,action:'payment_exemption_enabled',detail:row.reason,result:{label:'payment_exempt'},stamp:now()})
  ]);
  await activateReadyClients(env,now(),clientId);
  return paymentExemption(env,clientId);
 }
 async function update(env,input,owner){
  if(typeof input.enabled!=='boolean'||typeof input.clientId!=='string')fail('invalid_request');
  const db=env.ONBOARDING_DB,mode=stripeMode(env),person=await db.prepare('SELECT id FROM coaching_clients WHERE id=?1 AND deleted_at IS NULL').bind(input.clientId).first();if(!person)fail('client_not_found',404);
  const reason=clean(input.reason||'Payment exemption selected by coach',1000),clientId=person.id;
  await db.prepare("INSERT INTO billing_payment_exemptions(client_id,mode,state,updated_at,updated_by) VALUES(?1,?2,'disabled',?3,?4) ON CONFLICT(client_id,mode) DO NOTHING").bind(clientId,mode,now(),owner).run();
  const leaseId=crypto.randomUUID(),acquired=await db.prepare('UPDATE billing_payment_exemptions SET lease_id=?1,lease_until=?2 WHERE client_id=?3 AND mode=?4 AND lease_until<=?5 RETURNING *').bind(leaseId,now()+120000,clientId,mode,now()).first();if(!acquired)fail('billing_busy',409);
  const ownLease={async refresh(){const row=await db.prepare('UPDATE billing_payment_exemptions SET lease_until=?1 WHERE client_id=?2 AND mode=?3 AND lease_id=?4 AND lease_until>?5 RETURNING client_id').bind(now()+120000,clientId,mode,leaseId,now()).first();if(!row)fail('billing_lease_expired',409);}};
  try{
   const account=await accountFor(env,clientId);
   const work=async billingLease=>{
    const lease={async refresh(){await ownLease.refresh();await billingLease?.refresh();}};
    const current=await paymentExemption(env,clientId);
    if(current.enabled===input.enabled&&!current.pending)return current;
    if(input.version!==undefined&&input.version!==current.version)fail('payment_exemption_changed',409);
    if(current.pending){if(!input.enabled)fail('payment_exemption_pending',409);return finish(env,clientId,owner,lease);}
    if(input.enabled){
     if(await db.prepare("SELECT id FROM billing_operations WHERE client_id=?1 AND mode=?2 AND state='committing' LIMIT 1").bind(clientId,mode).first())fail('billing_action_requires_completion',409);
     if(account&&!account.customer_id&&(account.schedule_id||account.subscription_id))fail('billing_account_requires_review',409);
     if(account?.customer_id){
      await checkUnsettled(client(env,fetch),account.customer_id);
     }
     await db.prepare("UPDATE billing_payment_exemptions SET state='enabling',version=version+1,operation_id=?1,enabled_at=?2,updated_at=?2,updated_by=?3,reason=?4,last_error=NULL WHERE client_id=?5 AND mode=?6").bind(crypto.randomUUID(),now(),owner,reason,clientId,mode).run();
     // Checkout may have created an account between the first lookup and the
     // pending flag. Serialise with it before touching an external schedule.
     if(!billingLease&&await accountFor(env,clientId))return withBillingLock(env,clientId,now,async freshLease=>finish(env,clientId,owner,{async refresh(){await ownLease.refresh();await freshLease.refresh();}}));
     return finish(env,clientId,owner,lease);
    }
    await lease.refresh();
    // Removing the label never recreates a subscription or charges the free interval.
    await db.batch([
     db.prepare("UPDATE billing_payment_exemptions SET state='disabled',version=version+1,updated_at=?1,updated_by=?2,last_error=NULL WHERE client_id=?3 AND mode=?4").bind(now(),owner,clientId,mode),
     db.prepare('UPDATE billing_payment_exemption_periods SET ended_at=?1 WHERE client_id=?2 AND mode=?3 AND ended_at IS NULL').bind(now(),clientId,mode),
     db.prepare("UPDATE billing_accounts SET status='not_started',schedule_id=NULL,subscription_id=NULL,next_payment_at=NULL,next_payment_amount=NULL,cancel_at=NULL,last_error=NULL,updated_at=?1,version=version+1 WHERE client_id=?2 AND mode=?3").bind(now(),clientId,mode),
     db.prepare("UPDATE onboarding_submissions SET payment_status='not_started',stripe_subscription=NULL,stripe_schedule=NULL WHERE client_id=?1 AND kind='contract' AND current=1 AND payment_status='exempt'").bind(clientId),
     db.prepare('DELETE FROM onboarding_checkout WHERE submission_id IN (SELECT id FROM onboarding_submissions WHERE client_id=?1)').bind(clientId),
     db.prepare("UPDATE billing_adjustments SET state='cancelled' WHERE client_id=?1 AND mode=?2 AND state='planned'").bind(clientId,mode),
     ...auditStatements(env,{id:'payment-exempt-removed:'+clientId+':'+mode+':'+(current.version+1),clientId,owner,action:'payment_exemption_disabled',detail:'New payment authorisation required; free periods remain free.',result:{paymentAuthorisationRequired:true},stamp:now()})
    ]);
    return paymentExemption(env,clientId);
   };
   return account?await withBillingLock(env,clientId,now,work):await work(null);
  }catch(error){await db.prepare("UPDATE billing_payment_exemptions SET last_error=?1 WHERE client_id=?2 AND mode=?3 AND state='enabling'").bind(error.code||'payment_exemption_incomplete',clientId,mode).run();throw error;}
  finally{await db.prepare('UPDATE billing_payment_exemptions SET lease_until=0,lease_id=NULL WHERE client_id=?1 AND mode=?2 AND lease_id=?3').bind(clientId,mode,leaseId).run();}
 }
 async function periodic(env){
  const rows=(await env.ONBOARDING_DB.prepare("SELECT e.client_id,e.updated_by FROM billing_payment_exemptions e JOIN coaching_clients c ON c.id=e.client_id AND c.deleted_at IS NULL WHERE e.mode=?1 AND e.state='enabling' AND e.lease_until<=?2 ORDER BY e.updated_at LIMIT 8").bind(stripeMode(env),now()).all()).results||[];
  for(const row of rows)await update(env,{clientId:row.client_id,enabled:true},row.updated_by).catch(()=>{});
 }
 return {update,periodic};
}
