import {hash} from './onboarding-core.js';
// Called inside the existing billing lease. A failed provider update fails the
// reconciliation and is retried by billing_reconcile_jobs, without rewriting PDFs.
export async function syncBillingContact(env,clientId,customerId,stripe){
 const c=await env.ONBOARDING_DB.prepare('SELECT name,email,whatsapp_phone,contact_revision FROM coaching_clients WHERE id=?1').bind(clientId).first();
 if(!c||!c.contact_revision)return c;
 const input={name:c.name,email:c.email,...(c.whatsapp_phone?{phone:c.whatsapp_phone}:{})};
 await stripe.customers.update(customerId,input,{idempotencyKey:'verified-contact:'+customerId+':'+c.contact_revision+':'+(await hash(JSON.stringify(input))).slice(0,16)});
 return c;
}
