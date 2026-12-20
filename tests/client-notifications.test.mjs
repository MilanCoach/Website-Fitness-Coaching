import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes,hkdfSync,createDecipheriv,generateKeyPairSync,createPublicKey,verify} from 'node:crypto';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {intakeFixture} from './onboarding-fixture.mjs';
import {clientNotifications,notifyClient,notificationSettings} from '../server/client-notifications.js';
import {refreshClientNotifications,drainClientPush,runClientNotifications} from '../server/notification-scheduler.js';
import {notificationDefaults,notificationPreferences,inQuietHours,notificationText} from '../assets/coaching/notification-model.js';
import {encryptPush,vapidAuthorization,validateSubscription} from '../server/web-push.js';

const b64=value=>Buffer.from(value).toString('base64url');
function pushKeys(){const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=privateKey.export({format:'jwk'}),raw=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]);return {PUSH_VAPID_PUBLIC_KEY:b64(raw),PUSH_VAPID_PRIVATE_KEY:jwk.d,publicKey};}
function browserSubscription(){const pair=createECDH('prime256v1');pair.generateKeys();return {pair,subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/'+crypto.randomUUID(),keys:{p256dh:b64(pair.getPublicKey()),auth:b64(randomBytes(16))}}};}
async function fixture(){const f=intakeFixture(),inv=await f.invite(),id=inv.invite.clientId,db=f.env.ONBOARDING_DB;await db.prepare("INSERT INTO planner_profiles(client_id,enabled,preferences,guides,revision,updated_at,updated_by) VALUES(?1,1,?2,'{}',1,?3,'test')").bind(id,JSON.stringify({language:'en',homeSchedule:{weightDaily:true,workouts:[],cardio:{}}}),f.now).run();Object.assign(f.env,pushKeys());return {...f,id,db,get now(){return f.now;}};}
async function save(f,patch){const old=await notificationSettings(f.env,f.id);return (await clientNotifications(f.env,f.id,'notification-preferences-save',{revision:old.revision,preferences:patch},f.now)).json();}
async function subscribe(f,at=f.now-1000){const value=browserSubscription();await clientNotifications(f.env,f.id,'push-subscribe',{subscription:value.subscription},at);return value;}

test('preferences have quiet optional defaults, reject invalid values, and detect concurrent edits',async()=>{
 for(const name of ['workouts','meals','weight','cardio','prs','streaks','referrals'])assert.equal(notificationDefaults[name],false);
 assert.throws(()=>notificationPreferences({workoutTime:'25:00'}));assert.throws(()=>notificationPreferences({timeZone:'not/a/zone'}));assert.throws(()=>notificationPreferences({timeZone:undefined}));assert.throws(()=>notificationPreferences({unknown:true}));
 const f=await fixture();await save(f,{weight:true,weightTime:'08:15'});await assert.rejects(clientNotifications(f.env,f.id,'notification-preferences-save',{revision:0,preferences:{meals:true}},f.now),{code:'planner_conflict'});assert.equal((await notificationSettings(f.env,f.id)).preferences.weight,true);
 const summer=Date.parse('2026-07-01T20:00Z'),winter=Date.parse('2026-12-01T20:00Z');assert.equal(inQuietHours(notificationDefaults,summer),true);assert.equal(inQuietHours(notificationDefaults,winter),true);assert.equal(inQuietHours(notificationDefaults,Date.parse('2026-12-01T10:00Z')),false);
 assert.match(notificationText({type:'plan',data:{kind:'training'}})[1],/I’ve/);assert.doesNotMatch(notificationText({type:'plan',data:{}})[1],/Milan|Open MG/i);
});
test('reading an alert never resolves its task; other accounts cannot read it or its target',async()=>{
 const f=await fixture();await notifyClient(f.env,{id:'task',clientId:f.id,type:'payment',action:'billing',requiresAction:true},f.now);
 await clientNotifications(f.env,f.id,'notification-state',{id:'task',state:'read'},f.now);let row=await f.db.prepare('SELECT * FROM client_notifications WHERE id=\'task\'').first();assert.ok(row.read_at);assert.equal(row.resolved_at,null);
 await clientNotifications(f.env,f.id,'notification-state',{id:'task',state:'dismiss'},f.now);assert.equal((await f.db.prepare("SELECT resolved_at FROM client_notifications WHERE id='task'").first()).resolved_at,null);await clientNotifications(f.env,f.id,'notification-state',{id:'task',state:'restore',dismissedAt:f.now,wasUnread:false},f.now+1000);
 await assert.rejects(clientNotifications(f.env,'another-client','notification-target',{id:'task'},f.now),{code:'not_found'});
 await clientNotifications(f.env,f.id,'notification-read-all',{},f.now);row=await f.db.prepare('SELECT * FROM client_notifications WHERE id=\'task\'').first();assert.equal(row.resolved_at,null);
});
test('optional reminders are generated once and disappear as tasks when the corresponding log is completed',async()=>{
 const f=await fixture();await refreshClientNotifications(f.env,f.id,f.now);assert.equal((await f.db.prepare("SELECT COUNT(*) AS n FROM client_notifications WHERE type='weightReminder'").first()).n,0);
 await save(f,{weight:true,weightTime:'08:00'});await refreshClientNotifications(f.env,f.id,f.now);await refreshClientNotifications(f.env,f.id,f.now);const item=await f.db.prepare("SELECT * FROM client_notifications WHERE type='weightReminder'").first();assert.ok(item);
 await f.db.prepare("INSERT INTO training_items(client_id,kind,id,snapshot,revision,state,date,deleted,updated_at,operation_id) VALUES(?1,'weight','weight-1',?2,1,'',?3,0,?4,'weight-operation')").bind(f.id,JSON.stringify({valueKg:81.5,date:'2026-12-05',recordedAt:f.now}),'2026-12-05',f.now).run();await refreshClientNotifications(f.env,f.id,f.now);assert.ok((await f.db.prepare('SELECT resolved_at FROM client_notifications WHERE id=?1').bind(item.id).first()).resolved_at);
});
test('subscriptions reject arbitrary URLs and another account cannot take over an endpoint',async()=>{
 const f=await fixture(),browser=await subscribe(f);await assert.rejects(validateSubscription({...browser.subscription,endpoint:'https://127.0.0.1/push'}));await assert.rejects(validateSubscription({...browser.subscription,endpoint:'https://fcm.googleapis.com.evil.example/push'}));
 await assert.rejects(clientNotifications(f.env,'another-client','push-subscribe',{subscription:browser.subscription},f.now),{code:'push_subscription_in_use'});
});
test('Web Push payloads decrypt independently and VAPID signatures verify with the configured public key',async()=>{
 const {pair,subscription}=browserSubscription(),value=await validateSubscription(subscription),message={body:'Open the app to see the details.'},body=Buffer.from(await encryptPush(value,message)),salt=body.subarray(0,16),keyLength=body[20],publicKey=body.subarray(21,21+keyLength),ciphertext=body.subarray(21+keyLength),secret=pair.computeSecret(publicKey);
 const ikm=hkdfSync('sha256',secret,Buffer.from(subscription.keys.auth,'base64url'),Buffer.concat([Buffer.from('WebPush: info\0'),pair.getPublicKey(),publicKey]),32),cek=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16),nonce=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12),decipher=createDecipheriv('aes-128-gcm',cek,nonce);decipher.setAuthTag(ciphertext.subarray(-16));const plain=Buffer.concat([decipher.update(ciphertext.subarray(0,-16)),decipher.final()]);assert.equal(plain.at(-1),2);assert.deepEqual(JSON.parse(plain.subarray(0,-1).toString()),message);assert.equal(body.readUInt32BE(16),4096);
 const env=pushKeys(),auth=await vapidAuthorization(env,subscription.endpoint),token=auth.match(/t=([^,]+)/)[1],parts=token.split('.');assert.equal(verify('sha256',Buffer.from(parts[0]+'.'+parts[1]),{key:env.publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(parts[2],'base64url')),true);assert.equal(JSON.parse(Buffer.from(parts[1],'base64url')).aud,'https://fcm.googleapis.com');
});
test('quiet hours delay delivery; retries, read state, duplicate cron calls and expired endpoints are handled',async()=>{
 const f=await fixture(),browser=await subscribe(f);await notifyClient(f.env,{id:'published',clientId:f.id,type:'plan',data:{kind:'training'},action:'training'},f.now);
 let calls=0;const fetch=async()=>{calls++;return new Response('',{status:201});};await drainClientPush(f.env,{at:f.now+120000,fetch});assert.equal(calls,1);await drainClientPush(f.env,{at:f.now+180000,fetch});assert.equal(calls,1);
 const night=Date.parse('2026-12-05T22:00Z');await notifyClient(f.env,{id:'night',clientId:f.id,type:'feedback',action:'checkins'},night);await drainClientPush(f.env,{at:night+120000,fetch});assert.equal(calls,1);await drainClientPush(f.env,{at:Date.parse('2026-12-06T09:00Z'),fetch});assert.equal(calls,2);
 await notifyClient(f.env,{id:'gone',clientId:f.id,type:'payment',action:'billing'},night+24*3600000);await drainClientPush(f.env,{at:Date.parse('2026-12-07T09:00Z'),fetch:async()=>new Response('',{status:410})});assert.ok((await f.db.prepare('SELECT disabled_at FROM client_push_subscriptions WHERE endpoint=?1').bind(browser.subscription.endpoint).first()).disabled_at);
});
test('a queued reminder is cancelled after completion and opt-out is checked at send time',async()=>{
 const f=await fixture();await subscribe(f);await save(f,{weight:true,weightTime:'08:00'});await refreshClientNotifications(f.env,f.id,f.now);
 await save(f,{weight:false});let calls=0;await drainClientPush(f.env,{at:f.now+120000,fetch:async()=>{calls++;return new Response('',{status:201});}});assert.equal(calls,0);
 await runClientNotifications(f.env,{at:f.now+180000,fetch:async()=>new Response('',{status:201})});assert.ok(await f.db.prepare("SELECT value FROM coaching_settings WHERE key='notification_generation_cursor'").first());
});
test('service worker opens only app URLs, shows a visible alert and preserves the exact notification destination',async()=>{
 const listeners={},shown=[],opened=[],messages=[],worker={location:{origin:'https://app.example'},navigator:{setAppBadge:async()=>{}},registration:{showNotification:async(...value)=>shown.push(value)},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)},addEventListener:(name,fn)=>listeners[name]=fn};
 const source=readFileSync(new URL('../assets/pwa/sw.js',import.meta.url),'utf8').replace('__PWA_BUILD__','test').replace('__PWA_ASSETS__','[]');vm.runInNewContext(source,{self:worker,URL,Request,Date,Number,String,Set,caches:{}});
 let pending;listeners.push({data:{json:()=>({title:'Your plan is updated',body:'Open the app.',url:'/#view=updates&notification=plan%3Aone',notificationId:'plan:one'})},waitUntil:value=>pending=value});await pending;assert.equal(shown[0][1].body,'Open the app.');const notice={data:shown[0][1].data,close(){}};listeners.notificationclick({notification:notice,waitUntil:value=>pending=value});await pending;assert.match(opened[0],/notification=plan%3Aone/);
 worker.clients.matchAll=async()=>[{url:'https://app.example/',focus:async()=>{},postMessage:value=>messages.push(value)}];listeners.notificationclick({notification:notice,waitUntil:value=>pending=value});await pending;assert.equal(messages[0].notificationId,'plan:one');
});
test('enabling push before the selected check-in time still delivers an already-issued pending check-in once',async()=>{
 const f=await fixture(),issued=Date.parse('2026-12-05T07:00Z'),enabled=Date.parse('2026-12-05T10:00Z');
 await f.db.prepare("INSERT INTO onboarding_invites(id,client_id,kind,token_hash,draft_key,email,name,snapshot,status,created_at,expires_at,approved_by) VALUES('pending-checkin',?1,'checkin',?2,'draft','client@example.com','Client',?3,'active',?4,?5,'test')").bind(f.id,'a'.repeat(64),JSON.stringify({checkinWeek:{start:'2026-11-29',end:'2026-12-05'}}),issued,issued+7*86400000).run();
 await subscribe(f,enabled);let calls=0;const fetch=async()=>{calls++;return new Response('',{status:201});};await drainClientPush(f.env,{at:Date.parse('2026-12-05T12:00Z'),fetch});await refreshClientNotifications(f.env,f.id,enabled);await drainClientPush(f.env,{at:Date.parse('2026-12-05T12:10Z'),fetch});assert.equal(calls,0);await drainClientPush(f.env,{at:Date.parse('2026-12-05T17:05Z'),fetch});assert.equal(calls,1);
 await f.db.prepare("UPDATE onboarding_invites SET status='submitted' WHERE id='pending-checkin'").run();await refreshClientNotifications(f.env,f.id,Date.parse('2026-12-05T18:00Z'));assert.ok((await f.db.prepare("SELECT resolved_at FROM client_notifications WHERE id='checkin:pending-checkin'").first()).resolved_at);
});
test('a provider failure retries with backoff and reading the item cancels its retry',async()=>{
 const f=await fixture();await subscribe(f);await notifyClient(f.env,{id:'retry-one',clientId:f.id,type:'payment',action:'billing'},f.now);let calls=0;
 await drainClientPush(f.env,{at:f.now+120000,fetch:async()=>{calls++;return new Response('',{status:503});}});let delivery=await f.db.prepare("SELECT * FROM client_push_deliveries WHERE notification_id='retry-one'").first();assert.equal(delivery.attempts,1);assert.ok(delivery.available_at>f.now+120000);assert.equal(delivery.sent_at,null);
 await clientNotifications(f.env,f.id,'notification-state',{id:'retry-one',state:'read'},f.now+180000);await drainClientPush(f.env,{at:delivery.available_at,fetch:async()=>{calls++;return new Response('',{status:201});}});delivery=await f.db.prepare("SELECT * FROM client_push_deliveries WHERE notification_id='retry-one'").first();assert.equal(calls,1);assert.ok(delivery.cancelled_at);
});
test('simultaneous cron workers acquire a single send lease',async()=>{
 const f=await fixture();await subscribe(f);await notifyClient(f.env,{id:'concurrent-one',clientId:f.id,type:'payment',action:'billing'},f.now);let calls=0;const fetch=async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,10));return new Response('',{status:201});};await Promise.all([drainClientPush(f.env,{at:f.now+120000,fetch}),drainClientPush(f.env,{at:f.now+120000,fetch})]);assert.equal(calls,1);
});
test('review grouping respects separate review and plan preferences',async()=>{
 const f=await fixture();await subscribe(f);await save(f,{reviews:false});await notifyClient(f.env,{id:'group-plan',clientId:f.id,type:'plan',action:'training',data:{kind:'training'}},f.now);await notifyClient(f.env,{id:'group-review',clientId:f.id,type:'feedback',action:'checkins'},f.now+1);let calls=0;await drainClientPush(f.env,{at:f.now+120000,fetch:async()=>{calls++;return new Response('',{status:201});}});assert.equal(calls,1);assert.ok((await f.db.prepare("SELECT sent_at FROM client_push_deliveries WHERE notification_id='group-plan'").first()).sent_at);
});
test('opening one plan normally does not suppress a different unread plan in the same publication group',async()=>{
 const f=await fixture();await subscribe(f);
 for(const [id,kind,at]of [['nutrition-old','nutrition',f.now],['training-new','training',f.now+1]])await f.db.prepare('INSERT INTO planner_versions(id,client_id,kind,sequence,title,plan,author,published_at,request_id,manifest_key) VALUES(?1,?2,?3,1,?3,?4,\'coach\',?5,?1,\'fixture\')').bind(id,f.id,kind,JSON.stringify({kind,routines:[],meals:[],language:'en'}),at).run();
 await f.db.prepare('INSERT INTO planner_version_views(client_id,version_id,first_opened_at) VALUES(?1,\'training-new\',?2)').bind(f.id,f.now+1000).run();let calls=0;await drainClientPush(f.env,{at:f.now+120000,fetch:async()=>{calls++;return new Response('',{status:201});}});assert.equal(calls,1);assert.ok((await f.db.prepare("SELECT sent_at FROM client_push_deliveries WHERE notification_id='plan:nutrition-old'").first()).sent_at);
});
