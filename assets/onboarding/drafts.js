const database=()=>new Promise((resolve,reject)=>{
 const request=indexedDB.open('milan-client-drafts-v1',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('drafts',{keyPath:'id'});
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});
const transaction=async(mode,action)=>{
 const db=await database();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('drafts',mode),store=tx.objectStore('drafts');let result;
  const req=action(store);if(req)req.onsuccess=()=>{result=req.result;};
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
};
export const invitationHash=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
export async function sweepExpired(){
 const rows=await transaction('readonly',s=>s.getAll());const expired=rows.filter(r=>r.expiresAt<=Date.now());
 for(const row of expired)await transaction('readwrite',s=>s.delete(row.id));
}
export async function clearDraft(id){
 const rows=await transaction('readonly',s=>s.getAllKeys());for(const key of rows)if(key===id||String(key).startsWith(id+':'))await transaction('readwrite',s=>s.delete(key));
}
export const checkinDraftId=inviteId=>invitationHash('checkin:'+inviteId);
export async function checkinDraftStore(inviteId,keyHex,expiresAt){
 const id=await checkinDraftId(inviteId),store=await draftStore(id,keyHex,expiresAt);
 if(await store.load())return store;
 // Earlier versions keyed drafts by a rotating access token. Recover only a draft
 // that authenticates with this invitation's AES key, then re-encrypt its files.
 const rows=await transaction('readonly',s=>s.getAll());
 for(const row of rows.filter(row=>/^[a-f0-9]{64}$/.test(row.id)&&row.id!==id&&row.expiresAt>Date.now())){
  const previous=await draftStore(row.id,keyHex,expiresAt);let saved;
  try{saved=await previous.load();}catch{continue;}
  if(!saved)continue;
  for(const meta of saved.files||[]){const file=await previous.loadFile(meta);if(!file)throw new Error('A saved draft attachment is missing.');await store.saveFile(meta.id,file);}
  await store.save(saved);await previous.clear();break;
 }
 return store;
}
export async function draftStore(id,keyHex,expiresAt){
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(keyHex.match(/../g),b=>parseInt(b,16)),'AES-GCM',false,['encrypt','decrypt']);
 let closed=false;
 const write=async(suffix,bytes)=>{
  if(closed||Date.now()>=expiresAt)throw new Error('Draft expired');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id+suffix)},key,bytes);

  if(closed||Date.now()>=expiresAt)return;
  await transaction('readwrite',s=>s.put({id:id+suffix,expiresAt,iv,data}));
  if(closed)await clearDraft(id);
 };
 const read=async suffix=>{
  if(closed||Date.now()>=expiresAt)return null;
  const row=await transaction('readonly',s=>s.get(id+suffix));if(!row||row.expiresAt<=Date.now())return null;
  return crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:new TextEncoder().encode(id+suffix)},key,row.data);
 };
 return {
  async save(data){await write('',new TextEncoder().encode(JSON.stringify(data)));},
  async load(){const bytes=await read('');return bytes?JSON.parse(new TextDecoder().decode(bytes)):null;},
  async saveFile(id,file){await write(':file:'+id,await file.arrayBuffer());},
  async loadFile(meta){const bytes=await read(':file:'+meta.id);return bytes?new File([bytes],meta.name,{type:meta.type,lastModified:meta.lastModified}):null;},
  async removeFile(fileId){await transaction('readwrite',s=>s.delete(id+':file:'+fileId));},
  async clear(){closed=true;await clearDraft(id);}
 };
}
