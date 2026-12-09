import {fail} from './onboarding-core.js';
import {recordEvent} from './onboarding-events.js';

export async function reviewDocument(env,id,owner,at=Date.now(),detail='Reviewed by coach') {
 const row=await env.ONBOARDING_DB.prepare("SELECT id,client_id,kind FROM onboarding_submissions WHERE id=?1 AND kind IN ('contract','questionnaire')").bind(id).first();
 if(!row)fail('document_not_available',404);
 await recordEvent(env,{clientId:row.client_id,subjectId:row.id,kind:'document_reviewed',actor:owner,at,detail,key:'document-reviewed:'+row.id});
 return {ok:true};
}

export async function reviewEarlierDocuments(env,clientId,kind,owner,at=Date.now()) {
 if(!['questionnaire','checkin'].includes(kind))return;
 const kinds=kind==='questionnaire'?['contract']:['contract','questionnaire'];
 const rows=(await env.ONBOARDING_DB.prepare("SELECT id,kind FROM onboarding_submissions WHERE client_id=?1 AND current=1 AND kind IN ('contract','questionnaire')").bind(clientId).all()).results||[];
 for(const row of rows)if(kinds.includes(row.kind))await reviewDocument(env,row.id,owner,at,'Reviewed when sending '+kind);
}
