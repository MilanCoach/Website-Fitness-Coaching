import {clean,fail,json,hashBytes} from './onboarding-core.js';
import {validateNutritionMedia,mediaHeaders} from './nutrition-media.js';
const kinds=new Set(['agreement','referral','price','discount','pause','cancellation']);
const publicRow=({object_key,sha256,...row})=>row;

export function createPrivateEvidence({store,now=()=>Date.now(),validate=validateNutritionMedia}){
 return {async admin(env,action,input,owner){
  if(!['evidence-list','evidence-upload','evidence-file','evidence-delete'].includes(action))return null;
  const client=await store.client(env,input.clientId),db=env.ONBOARDING_DB;
  if(action==='evidence-list'){const rows=(await db.prepare('SELECT * FROM admin_agreement_evidence WHERE client_id=?1 AND (?2=\'all\' OR kind=?2) ORDER BY created_at DESC,id').bind(client.id,input.kind||'all').all()).results||[];return json({files:rows.map(publicRow)});}
  if(action==='evidence-upload'){
   const kind=input.kind||'agreement';if(!kinds.has(kind))fail('invalid_request');
   if(typeof input.data!=='string'||input.data.length>14*1024*1024||input.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))fail('invalid_request');
   let bytes;try{bytes=Uint8Array.from(atob(input.data),character=>character.charCodeAt(0));}catch{fail('invalid_request');}
   if(!bytes.length||bytes.length>10*1024*1024)fail('file_too_large',413);
   const count=await db.prepare('SELECT COUNT(*) AS n FROM admin_agreement_evidence WHERE client_id=?1').bind(client.id).first();if(count.n>=200)fail('upload_limit',413);
   const file=await validate({name:input.name,mime:input.mime,bytes,kind:'attachment'}),id=crypto.randomUUID(),key='private-evidence/'+client.id+'/'+id;
   await env.ONBOARDING_FILES.put(key,file.bytes,{httpMetadata:{contentType:file.mime}});
   try{await db.prepare('INSERT INTO admin_agreement_evidence(id,client_id,kind,reference,note,name,mime,size,object_key,sha256,created_at,created_by) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)').bind(id,client.id,kind,clean(input.reference||'',200),clean(input.note||'',2000),file.originalName||input.name,file.mime,file.bytes.length,key,await hashBytes(file.bytes),now(),owner).run();}catch(error){await env.ONBOARDING_FILES.delete(key);throw error;}
   return json({id,private:true});
  }
  const row=await db.prepare('SELECT * FROM admin_agreement_evidence WHERE id=?1 AND client_id=?2').bind(input.id||'',client.id).first();if(!row)fail('not_found',404);
  if(action==='evidence-delete'){await env.ONBOARDING_FILES.delete(row.object_key);await db.prepare('DELETE FROM admin_agreement_evidence WHERE id=?1 AND client_id=?2').bind(row.id,client.id).run();return json({deleted:true});}
  const file=await env.ONBOARDING_FILES.get(row.object_key);if(!file)fail('not_found',404);return new Response(file.body,{headers:mediaHeaders(row,{download:true})});
 }};
}
