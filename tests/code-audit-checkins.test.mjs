import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {random,hash} from '../server/onboarding-core.js';
import {checkinDraftStore,draftStore,invitationHash} from '../assets/onboarding/drafts.js';

// Small browser-storage fixture; encryption and application draft logic remain real.
function indexedDatabase(){
 const rows=new Map();let created=false;
 const db={close(){},createObjectStore(){created=true;},transaction(){const tx={objectStore(){const op=work=>{const request={};queueMicrotask(()=>{try{request.result=work();request.onsuccess?.();tx.oncomplete?.();}catch(error){tx.error=error;tx.onerror?.();}});return request;};return {get:id=>op(()=>rows.get(id)),put:row=>op(()=>rows.set(row.id,row)),delete:id=>op(()=>rows.delete(id)),getAll:()=>op(()=>[...rows.values()]),getAllKeys:()=>op(()=>[...rows.keys()])};}};return tx;}};
 return {open(){const request={};queueMicrotask(()=>{request.result=db;if(!created)request.onupgradeneeded?.();request.onsuccess?.();});return request;}};
}
test('dashboard links and the emailed link reopen the same encrypted draft, including legacy attachments',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));await f.api('admin/checkins/send',{clientId:inv.invite.clientId,weekStart:'2026-11-30'},true);
 const original=(await f.api('view',{token:f.newestToken()})).body,session=random();
 await f.env.ONBOARDING_DB.prepare('INSERT OR IGNORE INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES(?1,1,\'{}\',\'{}\',1,\'Coach\')').bind(inv.invite.clientId).run();
 await f.env.ONBOARDING_DB.prepare('INSERT INTO planner_sessions(token_hash,client_id,created_at,expires_at,last_activity_at) VALUES(?1,?2,?3,?4,?3)').bind(await hash(session),inv.invite.clientId,f.now,f.now+100000).run();
 const open=()=>f.api('client/checkin-link',{},false,{Cookie:'mg_client='+session});const a=await open(),b=await open();assert.notEqual(a.body.url,b.body.url);
 const token=url=>new URLSearchParams(new URL(url).hash.slice(1)).get('token'),views=await Promise.all([a,b].map(link=>f.api('view',{token:token(link.body.url)})));
 assert.ok(views.every(view=>view.body.inviteId===original.inviteId&&view.body.draftKey===original.draftKey));
 globalThis.indexedDB=indexedDatabase();const expiry=Date.now()+86400000;
 const legacy=await draftStore(await invitationHash('a-previous-dashboard-token'),original.draftKey,expiry),meta={id:'training-file',name:'training.txt',type:'text/plain',lastModified:1};
 await legacy.saveFile(meta.id,new File(['Squat 80kg'],meta.name,{type:meta.type,lastModified:1}));await legacy.save({data:{notes:'Saved progress'},files:[meta]});
 const resumed=await checkinDraftStore(views[0].body.inviteId,views[0].body.draftKey,expiry);assert.equal((await resumed.load()).data.notes,'Saved progress');assert.equal(await(await resumed.loadFile(meta)).text(),'Squat 80kg');assert.equal(await legacy.load(),null);
 const reopened=await checkinDraftStore(views[1].body.inviteId,views[1].body.draftKey,expiry);assert.equal((await reopened.load()).data.notes,'Saved progress');
 const unrelated=await checkinDraftStore('another-invitation',random(),expiry);assert.equal(await unrelated.load(),null);await resumed.clear();assert.equal(await reopened.load(),null);
});

test('manual WhatsApp schedules expose a valid preference and remain manual after an unchanged submission',async()=>{
 const f=intakeFixture(),inv=await f.invite();const body=f.contract(inv.token);body.consents.whatsapp=true;await f.api('submit',body);
 // Even with API mode selected globally, an explicitly manual schedule stays manual.
 const schedule={clientId:inv.invite.clientId,enabled:true,nextDate:'2026-12-06',intervalDays:1,time:'09:00',channel:'whatsapp_manual'};
 assert.equal((await f.api('admin/checkins/schedule',schedule,true)).status,200);
 const sent=await f.api('admin/checkins/send',{clientId:inv.invite.clientId,periodEnd:'2026-12-04'},true),message=await f.api('admin/checkins/manual-message',{id:sent.body.id},true),token=new URLSearchParams(new URL(message.body.actionUrl).hash.slice(1)).get('token');
 const view=(await f.api('view',{token})).body;assert.equal(view.preferredChannel,'whatsapp');
 assert.equal((await f.api('submit',{token,attempt:random(),accurate:true,checkin:{scores:{trainingEnjoyment:4,activity:4,nutrition:4,sleep:4,feel:4,coaching:4},accurate:true,preferredChannel:view.preferredChannel,weights:{text:''}},attachments:[]})).status,201);
 const next=await f.api('admin/checkins/send',{clientId:inv.invite.clientId,periodEnd:'2026-12-05'},true);assert.equal(next.status,201);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT delivery_channel FROM onboarding_invites WHERE id=?1').bind(next.body.id).first()).delivery_channel,'whatsapp_manual');
});

test('coach review opens submitted check-ins at the 62, 63 and 90 day boundaries',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));
 for(const days of [62,63,90]){
  assert.equal((await f.api('admin/checkins/send',{clientId:inv.invite.clientId,periodEnd:'2026-12-04',periodDays:days},true)).status,201);
  const token=f.newestToken(),submitted=await f.api('submit',{token,attempt:random(),accurate:true,checkin:{scores:{trainingEnjoyment:4,activity:4,nutrition:4,sleep:4,feel:4,coaching:4},accurate:true,weights:{text:'82kg 04.12'},preferredChannel:'email'},attachments:[]});assert.equal(submitted.status,201);
  const row=await f.env.ONBOARDING_DB.prepare('SELECT submission_id FROM coaching_checkins ORDER BY rowid DESC LIMIT 1').first(),review=await f.api('admin/checkins/detail',{id:row.submission_id},true);
  assert.equal(review.status,200,JSON.stringify(review));assert.equal(review.body.nutrition.days.length,days);
 }
});
