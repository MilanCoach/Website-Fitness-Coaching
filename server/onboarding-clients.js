import {stripeMode} from './billing-stripe.js';
export async function listClients(env,now){
 const invites=(await env.ONBOARDING_DB.prepare("SELECT id,client_id,kind,email,name,created_at,expires_at,status,submission_id,(SELECT s.created_at FROM onboarding_submissions s WHERE s.id=onboarding_invites.submission_id) AS submitted_at,started_at,json_extract(snapshot,'$.startDate') AS start_date FROM onboarding_invites ORDER BY created_at,id").all()).results||[];
 const submissions=(await env.ONBOARDING_DB.prepare('SELECT id,invite_id,client_id,kind,email,name,created_at,payment_route,payment_status,contract_state,current,archive_requested_at,archived_at,superseded_at,payment_event_at FROM onboarding_submissions ORDER BY created_at,id').all()).results||[];
 const events=(await env.ONBOARDING_DB.prepare('SELECT client_id,subject_id,kind,created_at,actor,detail FROM onboarding_events ORDER BY created_at,id').all()).results||[];
 const downloads=(await env.ONBOARDING_DB.prepare("SELECT id,submission_id,created_at,expires_at,used_at,revoked_at,manual_requested_at,otp_sent_at,otp_expires_at FROM onboarding_downloads WHERE scope='email' ORDER BY created_at").all()).results||[];
 const replacements=(await env.ONBOARDING_DB.prepare("SELECT client_id,status FROM onboarding_replacements WHERE status<>'complete'").all()).results||[];
 const syncReceipts=(await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_sync_receipts').all()).results||[];
 const metadata=(await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients').all()).results||[];
 const publishedPlans=(await env.ONBOARDING_DB.prepare('SELECT v.client_id,v.kind,v.id,v.title,v.sequence,v.published_at FROM planner_versions v WHERE NOT EXISTS(SELECT 1 FROM planner_versions newer WHERE newer.client_id=v.client_id AND newer.kind=v.kind AND newer.sequence>v.sequence)').all()).results||[];
 const billing=(await env.ONBOARDING_DB.prepare('SELECT client_id,status,payment_method,method_summary,next_payment_at,next_payment_amount,cancel_at FROM billing_accounts WHERE mode=?1').bind(stripeMode(env)).all()).results||[];
 const exemptions=(await env.ONBOARDING_DB.prepare('SELECT client_id,state,version,last_error FROM billing_payment_exemptions WHERE mode=?1').bind(stripeMode(env)).all()).results||[];
 const clients=new Map();
 const applicants=(await env.ONBOARDING_DB.prepare("SELECT a.*,c.name AS referral_name FROM coaching_applicants a LEFT JOIN referral_pending r ON r.client_id=a.client_id AND r.expires_at>?1 LEFT JOIN referral_codes k ON k.code=r.code LEFT JOIN referral_people p ON p.id=k.person_id LEFT JOIN coaching_clients c ON c.id=p.client_id AND c.deleted_at IS NULL WHERE a.deleted_at IS NULL AND (a.status='applicant' OR (a.status='invited' AND a.booking_state='confirmed' AND a.appointment_at>?1)) AND a.expires_at>?1 ORDER BY a.created_at DESC").bind(now).all()).results||[];
 const portalSetups=(await env.ONBOARDING_DB.prepare('SELECT id,client_id,created_at,expires_at,code_requested_at,code_expires_at,used_at,revoked_at FROM planner_enrolments WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at>?1').bind(now).all()).results||[];
 const get=(id,name,email)=>{if(!clients.has(id))clients.set(id,{id,name,email,invites:[],submissions:[],events:[],downloads:[],archivePending:false});return clients.get(id);};
 for(const invite of invites){const client=get(invite.client_id,invite.name,invite.email);client.invites.push({...invite,status:invite.status==='active'&&invite.expires_at<=now?'expired':invite.status});if(invite.kind==='contract'){client.name=invite.name;client.email=invite.email;}}
 for(const row of submissions){const client=get(row.client_id,row.name,row.email);client.submissions.push({...row,macSync:syncReceipts.find(receipt=>receipt.submission_id===row.id)||null});if(row.kind==='contract'){client.name=row.name;client.email=row.email;}}
 for(const event of events)clients.get(event.client_id)?.events.push(event);
 for(const download of downloads){const row=submissions.find(row=>row.id===download.submission_id);if(row)clients.get(row.client_id)?.downloads.push({...download,kind:row.kind});}
 for(const replacement of replacements)if(clients.has(replacement.client_id))clients.get(replacement.client_id).archivePending=true;
 for(const client of clients.values()){
  const meta=metadata.find(item=>item.id===client.id);if(meta)Object.assign(client,{...meta,id:client.id,name:client.name,email:client.email,lifecycle:meta.status});else client.lifecycle='onboarding';client.billing=billing.find(item=>item.client_id===client.id)||null;
  const exemption=exemptions.find(item=>item.client_id===client.id);client.paymentExemption={enabled:exemption?.state==='enabled',pending:exemption?.state==='enabling',version:exemption?.version||0,error:exemption?.last_error||null};
  client.contract=client.submissions.findLast(row=>row.kind==='contract'&&row.current===1)||null;
  client.portalSetups=portalSetups.filter(row=>row.client_id===client.id);
  client.questionnaire=client.submissions.findLast(row=>row.kind==='questionnaire'&&row.current===1)||null;
  client.publishedPlans=publishedPlans.filter(row=>row.client_id===client.id);client.publishedPlanKinds=client.publishedPlans.map(row=>row.kind);
  client.reviewedDocumentIds=client.events.filter(event=>event.kind==='document_reviewed').map(event=>event.subject_id);
  client.contractInvite=client.invites.findLast(row=>row.kind==='contract')||null;
  client.coachingStart=client.invites.find(row=>row.id===client.contract?.invite_id)?.start_date||client.contractInvite?.start_date||null;
  client.questionnaireInvite=client.invites.findLast(row=>row.kind==='questionnaire')||null;
  client.lastAt=Math.max(...client.invites.map(row=>row.created_at),...client.submissions.map(row=>row.created_at),0);
  for(const invite of client.invites){if(!client.events.some(event=>event.subject_id===invite.id&&event.kind==='invitation_issued'))client.events.push({subject_id:invite.id,kind:'invitation_issued',created_at:invite.created_at,detail:invite.kind});if(invite.started_at&&!client.events.some(event=>event.subject_id===invite.id&&event.kind==='invitation_started'))client.events.push({subject_id:invite.id,kind:'invitation_started',created_at:invite.started_at,detail:invite.kind});}
  for(const row of client.submissions)if(!client.events.some(event=>event.subject_id===row.id&&event.kind==='document_submitted'))client.events.push({subject_id:row.id,kind:'document_submitted',created_at:row.created_at,detail:row.kind});
  client.events.sort((a,b)=>a.created_at-b.created_at);
 }
 return {clients:[...clients.values()].filter(client=>!client.deleted_at).sort((a,b)=>b.lastAt-a.lastAt),applicants};
}
