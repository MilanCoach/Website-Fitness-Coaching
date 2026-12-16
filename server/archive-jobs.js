import {fail,hash,random} from './onboarding-core.js';

export function createArchiveJobs({now=()=>Date.now()}={}) {
 const db=env=>env.ONBOARDING_DB;
 const visible=row=>row?{id:row.id,state:row.state,requestedAt:row.requested_at,startedAt:row.started_at,completedAt:row.completed_at,leaseUntil:row.lease_until,result:row.result?JSON.parse(row.result):null}:null;
 async function status(env){return {job:visible(await db(env).prepare('SELECT * FROM archive_verification_jobs ORDER BY requested_at DESC,rowid DESC LIMIT 1').first())};}
 async function request(env,owner){
  await db(env).prepare("INSERT INTO archive_verification_jobs(id,state,requested_at,requested_by) VALUES(?1,'queued',?2,?3) ON CONFLICT DO NOTHING").bind(crypto.randomUUID(),now(),owner).run();
  return status(env);
 }
 async function claim(env){
  const token=random(),row=await db(env).prepare("UPDATE archive_verification_jobs SET state='running',started_at=?1,lease_hash=?2,lease_until=?3 WHERE id=(SELECT id FROM archive_verification_jobs WHERE state='queued' OR (state='running' AND lease_until<?1) ORDER BY requested_at LIMIT 1) RETURNING *").bind(now(),await hash(token),now()+90*60000).first();
  return row?{job:visible(row),leaseToken:token}:{job:null};
 }
 async function complete(env,input){
  if(typeof input.leaseToken!=='string'||input.leaseToken.length!==64)fail('archive_lease_invalid',409);
  const source=input.result||{},result={};
  for(const key of ['archiveVerified','submissions','copied','existing','blocked','failed','confirmationPending','legacyPending']){const value=source[key]??0;if(!Number.isSafeInteger(value)||value<0)fail('archive_result_invalid');result[key]=value;}
  const passed=input.passed===true&&!result.blocked&&!result.failed&&!result.confirmationPending&&!result.legacyPending;
  const row=await db(env).prepare("UPDATE archive_verification_jobs SET state=?1,completed_at=?2,result=?3,lease_hash=NULL,lease_until=0 WHERE id=?4 AND state='running' AND lease_hash=?5 AND lease_until>=?2 RETURNING id").bind(passed?'passed':'failed',now(),JSON.stringify(result),input.id,await hash(input.leaseToken)).first();
  if(!row)fail('archive_lease_invalid',409);return {ok:true};
 }
 return {status,request,claim,complete};
}
