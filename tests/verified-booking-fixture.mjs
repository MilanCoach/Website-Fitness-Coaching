import {BOOKING_FLOW_SCHEMA} from '../server/booking-flow.js';
import {hash,random} from '../server/onboarding-core.js';

// Seed the email-verification stage for tests focused on provider creation, guards,
// notifications and recovery. Public hold/email transitions have dedicated tests.
export function verifiedBookingHandler(handler,clock) {
  return Object.assign(async(request,env,context)=>{
    if(new URL(request.url).pathname!=='/api/book'||request.method!=='POST'||request.headers.get('Origin')!==new URL(request.url).origin)return handler(request,env,context);
    let body;try{body=await request.clone().json();}catch{return handler(request,env,context);}
    const stamp=clock(),start=Date.parse(body.start),V=globalThis.CoachValidation;
    if(V.validateDetails(body)||body.website||!Number.isFinite(start)||start<=stamp||start>stamp+366*86400000||!env.ANALYTICS_DB?.batch)return handler(request,env,context);
    try{
      await env.ANALYTICS_DB.batch(BOOKING_FLOW_SCHEMA.map(sql=>env.ANALYTICS_DB.prepare(sql)));
      const token=random(),id=crypto.randomUUID();
      await env.ANALYTICS_DB.prepare("INSERT INTO public_slot_holds(id,token_hash,owner_hash,start_seconds,end_seconds,expires_at,state,payload,request_id,application_key,verify_hash,retry_hash,retry_until,created_at) VALUES (?1,?2,?3,?4,?5,?6,'awaiting_email',?7,?8,?8,?9,?10,?11,?12)")
        .bind(id,await hash(random()),await hash(random()),start/1000,start/1000+1500,stamp+3600000,JSON.stringify({...body,retryToken:random()}),'verified-fixture-'+id,await hash(token),await hash(random()),stamp+49*3600000,stamp).run();
      return handler(new Request(new URL('/api/booking/verify',request.url),{method:'POST',headers:{Origin:new URL(request.url).origin,'Content-Type':'application/json'},body:JSON.stringify({token})}),env,context);
    }catch(error){throw error;}
  },handler);
}
