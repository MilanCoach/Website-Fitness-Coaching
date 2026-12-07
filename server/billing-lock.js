import {stripeMode} from './billing-stripe.js';
import {fail} from './onboarding-core.js';
export async function withBillingLock(env,clientId,now,work){
 const id=crypto.randomUUID(),mode=stripeMode(env),row=await env.ONBOARDING_DB.prepare('UPDATE billing_accounts SET lease_until=?1,lease_id=?2 WHERE client_id=?3 AND mode=?4 AND lease_until<=?5 RETURNING client_id').bind(now()+120000,id,clientId,mode,now()).first();if(!row)fail('billing_busy',409);
 const lease={id,async refresh(){const updated=await env.ONBOARDING_DB.prepare('UPDATE billing_accounts SET lease_until=?1 WHERE client_id=?2 AND mode=?3 AND lease_id=?4 AND lease_until>?5 RETURNING client_id').bind(now()+120000,clientId,mode,id,now()).first();if(!updated)fail('billing_lease_expired',409);}};
 try{return await work(lease);}finally{await env.ONBOARDING_DB.prepare('UPDATE billing_accounts SET lease_until=0,lease_id=NULL WHERE client_id=?1 AND mode=?2 AND lease_id=?3').bind(clientId,mode,id).run();}
}
export function fencedStripe(stripe,lease){
 const proxies=new WeakMap(),mutations=new Set(['create','update','del','cancel','pay','release','expire','finalizeInvoice','sendInvoice','attach','detach','voidInvoice']);
 const wrap=target=>{if(!target||typeof target!=='object')return target;if(proxies.has(target))return proxies.get(target);const proxy=new Proxy(target,{get(object,key){const value=Reflect.get(object,key);if(typeof value==='function'){if(mutations.has(key))return async(...args)=>{await lease.refresh();return value.apply(object,args);};return value.bind(object);}return value&&typeof value==='object'?wrap(value):value;}});proxies.set(target,proxy);return proxy;};return wrap(stripe);
}
