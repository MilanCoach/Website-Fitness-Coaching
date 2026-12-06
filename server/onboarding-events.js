export async function recordEvent(env,{clientId,subjectId=null,kind,at=Date.now(),actor=null,detail=null,key}){
 await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_events (id,event_key,client_id,subject_id,kind,created_at,actor,detail) VALUES (?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(event_key) DO NOTHING').bind(crypto.randomUUID(),key||kind+':'+subjectId,clientId,subjectId,kind,at,actor,detail).run();
}
