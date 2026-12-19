import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {createArchiveJobs} from '../server/archive-jobs.js';
import {createCheckinTranscription} from '../server/checkin-transcription.js';
import {emptyPlan,normalisePlan,uid} from '../assets/planner/model.js';
import {templateForDate} from '../assets/planner/nutrition/day-templates.js';
import {normaliseHomeEntry} from '../assets/planner/home-model.js';
import {hashBytes} from '../server/onboarding-core.js';
import {syncSubmissions,syncRequest} from '../scripts/mac-sync-engine.mjs';
import {taskQueue} from '../assets/admin/workspace-data.js';
import {createApplicants} from '../server/applicants.js';

async function fixture(){const f=intakeFixture(),inv=await f.invite(),clientId=inv.invite.clientId,planner=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF test'),mail:{enqueue:async()=>{}}});return {...f,clientId,planner,inv};}
const api=(f,action,input={})=>f.api('admin/plans/'+action,input,true);
const ok=result=>{assert.equal(result.status,200,JSON.stringify(result));return result.body;};

test('follow-ups, snoozes and private notes survive reload and reject stale edits',async()=>{
 const f=await fixture(),followup=ok(await api(f,'followup-save',{title:'Ask about shoulder',clientId:f.clientId,dueAt:f.now+86400000,revision:0}));
 assert.equal(followup.revision,1);assert.equal(ok(await api(f,'workspace-state')).followups[0].title,'Ask about shoulder');
 assert.equal((await api(f,'followup-save',{id:followup.id,title:'Stale',dueAt:f.now,revision:0})).status,409);
 assert.equal((await api(f,'followup-save',{id:'missing',title:'Stale',dueAt:f.now,revision:5})).status,409);
 assert.equal(f.env.ONBOARDING_DB.sqlite.prepare("SELECT COUNT(*) AS n FROM admin_followups WHERE id='missing'").get().n,0);
 const snoozed=ok(await api(f,'task-snooze',{taskId:'followup:'+followup.id,untilAt:f.now+86400000,revision:0}));assert.equal(snoozed.revision,1);
 assert.equal((await api(f,'task-snooze',{taskId:snoozed.task_id,untilAt:f.now+90000000,revision:0})).status,409);
 ok(await api(f,'onboarding-note-save',{clientId:f.clientId,note:'Coach-only context',revision:0}));assert.equal(ok(await api(f,'onboarding-note',{clientId:f.clientId})).note,'Coach-only context');
 assert.equal((await api(f,'onboarding-note-save',{clientId:f.clientId,note:'Stale',revision:0})).status,409);
 assert.equal((await f.api('admin/plans/workspace-state')).status,401);
 const ctx={clients:[{id:f.clientId,name:'Client Example',lifecycle:'active',downloads:[],portalSetups:[],publishedPlanKinds:[]}],applicants:[],planReviews:[],checkinData:{checkins:[],awaiting:[]},requests:{pauses:[],cancellations:[]},billing:{accounts:[],invoices:[]},workspaceRecords:ok(await api(f,'workspace-state'))};
 // Queue timestamps use the real browser clock; use a future snooze for this assertion.
 ctx.workspaceRecords.snoozes[0].until_at=Date.now()+60000;assert.equal(taskQueue(ctx).find(row=>row.manual).snoozed,true);
});

test('contact changes require identity and verify the new email before committing',async()=>{
 const f=await fixture();assert.equal((await api(f,'contact-save',{clientId:f.clientId,revision:0,name:'Updated',email:'client@example.com',phone:''})).status,400);
 ok(await api(f,'contact-save',{clientId:f.clientId,revision:0,name:'Updated',email:'client@example.com',phone:'+4915204380224',identityVerified:true}));
 const requested=ok(await api(f,'contact-save',{clientId:f.clientId,revision:1,name:'Updated again',email:'new@example.com',phone:'+4915204380224',identityVerified:true}));assert.equal(requested.verificationRequired,true);
 assert.equal(ok(await api(f,'contact',{clientId:f.clientId})).client.email,'client@example.com');
 const message=f.emails.findLast(mail=>mail.to==='new@example.com'),code=message?.body?.match(/address: (\d{6})/)?.[1];assert.ok(code,JSON.stringify(message));
 assert.equal((await api(f,'contact-save',{clientId:f.clientId,revision:1,identityVerified:true,challengeId:requested.challengeId,code:'wrong'})).status,400);
 ok(await api(f,'contact-save',{clientId:f.clientId,revision:1,identityVerified:true,challengeId:requested.challengeId,code}));
 const client=ok(await api(f,'contact',{clientId:f.clientId})).client;assert.equal(client.email,'new@example.com');assert.equal(client.name,'Updated again');assert.equal(client.contact_revision,2);
 assert.equal((await api(f,'contact-save',{clientId:f.clientId,revision:1,identityVerified:true,challengeId:requested.challengeId,code})).status,409);
});

test('verified contact changes update future delivery without rewriting the signed record',async()=>{
 const f=await fixture(),submitted=await f.api('submit',f.contract(f.inv.token));assert.equal(submitted.status,201,JSON.stringify(submitted));const row=f.env.ONBOARDING_DB.sqlite.prepare("SELECT * FROM onboarding_submissions WHERE client_id=? AND kind='contract'").get(f.clientId),key='submissions/'+row.id+'/record.json',before=f.objects.get(key).slice();
 const pending=ok(await api(f,'contact-save',{clientId:f.clientId,revision:0,name:'Client Example',email:'changed@example.com',phone:'+33612345678',identityVerified:true})),email=f.emails.findLast(mail=>mail.to==='changed@example.com'),code=email.body.match(/address: (\d{6})/)[1];
 ok(await api(f,'contact-save',{clientId:f.clientId,revision:0,identityVerified:true,challengeId:pending.challengeId,code}));assert.deepEqual(f.objects.get(key),before);
 const renewed=await f.api('admin/send-contract-copy',{id:row.id,confirmRecipient:'changed@example.com'},true);assert.equal(renewed.status,200,JSON.stringify(renewed));assert.ok(f.emails.some(mail=>mail.to==='changed@example.com'&&mail.subject==='Your completed coaching contract'&&mail.attachments?.length===1));
 const questionnaire=await f.api('admin/questionnaire',{clientId:f.clientId},true);assert.equal(questionnaire.status,201,JSON.stringify(questionnaire));assert.equal(questionnaire.body.email,'changed@example.com');const view=await f.api('view',{token:f.newestToken('changed@example.com')});assert.equal(view.body.identity.email,'changed@example.com');assert.deepEqual(f.objects.get(key),before);
});

test('business defaults affect future invitations and preserve earlier snapshots',async()=>{
 const f=await fixture(),before=f.env.ONBOARDING_DB.sqlite.prepare('SELECT snapshot FROM onboarding_invites WHERE id=?').get(f.inv.invite.id).snapshot;
 const initial=ok(await api(f,'defaults')),values={...initial.values,monthlyMinor:19000,assessmentMinor:4000,responseHours:36,checkinChannel:'whatsapp_manual',street:'Changed street 3'};
 ok(await api(f,'defaults-save',{revision:0,values}));assert.equal((await api(f,'defaults-save',{revision:0,values})).status,409);
 const next=await f.invite('second@example.com'),snapshot=JSON.parse(f.env.ONBOARDING_DB.sqlite.prepare('SELECT snapshot FROM onboarding_invites WHERE id=?').get(next.invite.id).snapshot);
 assert.equal(snapshot.offer.monthlyMinor,19000);assert.equal(snapshot.offer.assessmentMinor,4000);assert.equal(snapshot.provider.street,'Changed street 3');assert.match(JSON.stringify(snapshot.sections),/within 36 hours/);
 assert.equal(f.env.ONBOARDING_DB.sqlite.prepare('SELECT snapshot FROM onboarding_invites WHERE id=?').get(f.inv.invite.id).snapshot,before);
});

test('personal invitation messages are saved and included as escaped email text',async()=>{
 const f=await fixture(),sent=await f.api('admin/invite',{email:'message@example.com',name:'Message Client',startDate:'2026-12-25',approve:true,personalMessage:'Welcome <Alex> & hello'},true);assert.equal(sent.status,201,JSON.stringify(sent));
 const snapshot=JSON.parse(f.env.ONBOARDING_DB.sqlite.prepare('SELECT snapshot FROM onboarding_invites WHERE id=?').get(sent.body.id).snapshot);assert.equal(snapshot.personalMessage,'Welcome <Alex> & hello');
 const {emailHTML}=await import('../server/onboarding-mail.js');assert.match(emailHTML('contractInvitation',{personalMessage:snapshot.personalMessage}),/Welcome &lt;Alex&gt; &amp; hello/);
});

test('an applicant’s private note follows the same client identity into onboarding',async()=>{
 const f=intakeFixture(),applicants=createApplicants({now:()=>f.now}),applicant=await applicants.receive(f.env,{name:'Applicant Example',email:'applicant@example.com',contactMethod:'video'},uid());
 ok(await api(f,'onboarding-note-save',{applicantId:applicant.id,note:'Discuss availability next time',revision:0}));
 await f.service.issue(f.env,{kind:'contract',clientId:applicant.client_id,name:applicant.name,email:applicant.email,startDate:'2026-12-25',approvedBy:'Coach',origin:'https://coaching.example'});
 assert.equal(ok(await api(f,'onboarding-note',{clientId:applicant.client_id})).note,'Discuss availability next time');
});

test('nutrition weekdays override default and explicit dates override weekdays',()=>{
 const p=emptyPlan();p.dayTemplates=[{id:'rest',name:'Rest',meals:[]},{id:'train',name:'Training',meals:[]}];p.defaultTemplateId='rest';p.weekdayAssignments={1:'train'};p.dayAssignments={'2026-12-14':'rest'};
 const plan=normalisePlan(p);assert.equal(templateForDate(plan,'2026-12-07').id,'train');assert.equal(templateForDate(plan,'2026-12-08').id,'rest');assert.equal(templateForDate(plan,'2026-12-14').id,'rest');assert.throws(()=>normalisePlan({...p,weekdayAssignments:{7:'train'}}));
});

test('manual heart rate stays optional and validates client and server entries',async()=>{
 const f=await fixture(),value={date:'2026-12-05',recordedAt:f.now,minutes:25,activity:'Walking'};assert.equal(normaliseHomeEntry('cardio',value,f.now).averageBpm,null);
 for(const averageBpm of [0,19,251,130.5,'no'])assert.throws(()=>normaliseHomeEntry('cardio',{...value,averageBpm},f.now));
 const saved=await f.planner.training.save(f.env,f.clientId,{kind:'cardio',id:uid(),operationId:uid(),revision:0,value:{...value,averageBpm:132}},'client:'+f.clientId);assert.equal(saved.averageBpm,132);assert.equal((await f.planner.training.state(f.env,f.clientId)).cardioLogs[0].averageBpm,132);
});

async function publishTraining(f){const plan=emptyPlan('training');plan.routines=[{id:'upper',name:'Upper',exercises:[{id:'press',name:'Bench Press',rir:2,setRows:[{reps:10}]}]}];return f.planner.store.publish(f.env,{clientId:f.clientId,plan:normalisePlan(plan),baseVersionId:null,requestId:uid(),publicationNote:'Keep two reps in reserve.'},'Coach','https://coaching.example');}

test('publication notes and RIR persist in immutable versions; first-open time is stable',async()=>{
 const f=await fixture(),published=await publishTraining(f),version=published.version;assert.equal(version.publicationNote,'Keep two reps in reserve.');assert.equal(version.plan.routines[0].exercises[0].rir,2);
 assert.equal((await f.planner.store.version(f.env,version.id,f.clientId)).publicationNote,version.publicationNote);
 f.planner.auth.identity=async()=>({client_id:f.clientId,status:'active'});const request=new Request('https://coaching.example/api/onboarding/client/seen');
 await f.planner.client(request,f.env,'seen',{kind:'training',id:version.id},'https://coaching.example');const first=ok(await api(f,'portal-state',{clientId:f.clientId})).views[0].first_opened_at;
 f.setNow(f.now+60000);await f.planner.client(request,f.env,'seen',{kind:'training',id:version.id},'https://coaching.example');assert.equal(ok(await api(f,'portal-state',{clientId:f.clientId})).views[0].first_opened_at,first);
 const other=await f.invite('other@example.com');assert.equal(ok(await api(f,'portal-state',{clientId:other.invite.clientId})).views.length,0);
});

test('coach workout moves have previews, durable dates, retry receipts and undo',async()=>{
 const f=await fixture();await publishTraining(f);const profile=await f.planner.store.profile(f.env,f.clientId);profile.preferences.homeSchedule={workouts:[{templateId:'upper',weekdays:[1]}]};await f.planner.store.saveProfile(f.env,f.clientId,profile,'Coach',{admin:true});
 const input={clientId:f.clientId,fromDate:'2026-12-07',toDate:'2026-12-08',templateId:'upper',timeZone:'Europe/Berlin',operationId:uid()},preview=ok(await api(f,'schedule-override-preview',input)),body={...input,revision:preview.revision,previewToken:preview.token};
 const moved=ok(await api(f,'schedule-override',body));assert.deepEqual(ok(await api(f,'schedule-override',body)),moved);
 let calendar=ok(await api(f,'schedule-calendar',{clientId:f.clientId,start:'2026-12-07',end:'2026-12-14'}));assert.deepEqual(calendar.days.filter(day=>day.workouts.length).map(day=>day.date),['2026-12-08','2026-12-14']);
 ok(await api(f,'schedule-override-undo',{clientId:f.clientId,id:input.operationId,revision:calendar.calendar.revision,timeZone:'Europe/Berlin'}));
 calendar=ok(await api(f,'schedule-calendar',{clientId:f.clientId,start:'2026-12-07',end:'2026-12-14'}));assert.deepEqual(calendar.days.filter(day=>day.workouts.length).map(day=>day.date),['2026-12-07','2026-12-14']);
 assert.equal((await api(f,'schedule-override-preview',{...input,fromDate:'2026-12-01'})).status,400);
});

test('one-off workout overrides survive later shifts and use the latest issued prescription',async()=>{
 const f=await fixture(),issued=await publishTraining(f),profile=await f.planner.store.profile(f.env,f.clientId);profile.preferences.homeSchedule={workouts:[{templateId:'upper',weekdays:[1]}]};await f.planner.store.saveProfile(f.env,f.clientId,profile,'Coach',{admin:true});
 const input={clientId:f.clientId,fromDate:'2026-12-07',toDate:'2026-12-08',templateId:'upper',timeZone:'Europe/Berlin',operationId:uid()},preview=ok(await api(f,'schedule-override-preview',input));ok(await api(f,'schedule-override',{...input,revision:preview.revision,previewToken:preview.token}));
 const saved=JSON.parse(f.env.ONBOARDING_DB.sqlite.prepare('SELECT snapshot FROM planner_schedule_state WHERE client_id=?').get(f.clientId).snapshot);saved.events.push({id:'later-client-shifts',effectiveDate:'2026-12-05',delta:2});f.env.ONBOARDING_DB.sqlite.prepare('UPDATE planner_schedule_state SET snapshot=? WHERE client_id=?').run(JSON.stringify(saved),f.clientId);
 const next=structuredClone(issued.version.plan);next.routines[0].exercises[0].rir=3;await f.planner.store.publish(f.env,{clientId:f.clientId,plan:next,baseVersionId:issued.version.id,requestId:uid()},'Coach','https://coaching.example');
 const calendar=ok(await api(f,'schedule-calendar',{clientId:f.clientId,start:'2026-12-07',end:'2026-12-10'})),workouts=calendar.days.flatMap(day=>day.workouts);assert.equal(workouts.length,1);assert.equal(workouts[0].date,'2026-12-08');assert.equal(workouts[0].sequence,2);assert.equal(workouts[0].template.exercises[0].rir,3);
});

test('admin undo reuses client scheduling safeguards and records the administrator',async()=>{
 const f=await fixture();await publishTraining(f);const profile=await f.planner.store.profile(f.env,f.clientId);profile.preferences.homeSchedule={workouts:[{templateId:'upper',weekdays:[1]}]};await f.planner.store.saveProfile(f.env,f.clientId,profile,'Coach',{admin:true});f.setNow(Date.parse('2026-12-08T12:00Z'));
 const state=await f.planner.scheduleChanges.state(f.env,f.clientId,{timeZone:'Europe/Berlin'}),input={choice:'move',noticeId:state.notice.id,timeZone:'Europe/Berlin',operationId:uid()},preview=await f.planner.scheduleChanges.preview(f.env,f.clientId,input);
 await f.planner.scheduleChanges.apply(f.env,f.clientId,{...input,revision:preview.revision,previewToken:preview.token});
 const undo={clientId:f.clientId,choice:'undo',actionId:input.operationId,timeZone:'Europe/Berlin',operationId:uid()},review=ok(await api(f,'schedule-preview',undo));ok(await api(f,'schedule-apply',{...undo,revision:review.revision,previewToken:review.token}));
 const saved=JSON.parse(f.env.ONBOARDING_DB.sqlite.prepare('SELECT snapshot FROM planner_schedule_state WHERE client_id=?').get(f.clientId).snapshot);assert.equal(saved.actions[0].undone,true);assert.equal(saved.actions[0].undoneBy,f.env.MAIL_TO);
});

test('both nutrition and training declines retain their client-visible explanation',async()=>{
 const f=await fixture(),issued=await publishTraining(f),state=await f.planner.training.state(f.env,f.clientId),entry=state.coachTemplates[0],source={kind:'coach',id:entry.id,versionId:issued.version.id,templateVersion:entry.templateVersion};
 await f.planner.training.save(f.env,f.clientId,{kind:'request',id:'request:upper',revision:0,operationId:uid(),value:{source,proposal:entry.template,note:'Can we change the workout?'}},'client:'+f.clientId);
 ok(await api(f,'training-resolve',{clientId:f.clientId,id:'request:upper',decision:'decline',reply:'Keep this version until the next check-in.'}));assert.equal((await f.planner.training.state(f.env,f.clientId)).requests[0].coachReply,'Keep this version until the next check-in.');
 const plan=normalisePlan(emptyPlan()),nutrition=await f.planner.store.publish(f.env,{clientId:f.clientId,plan,requestId:uid()},'Coach','https://coaching.example'),reviewId=uid();f.env.ONBOARDING_DB.sqlite.prepare('INSERT INTO planner_reviews(id,client_id,base_version_id,snapshot,note,submitted_at,submitted_by) VALUES(?,?,?,?,?,?,?)').run(reviewId,f.clientId,nutrition.version.id,JSON.stringify(plan),'Please change lunch',f.now,'client:'+f.clientId);
 ok(await api(f,'review-decline',{clientId:f.clientId,id:reviewId,reply:'Please try the current lunch first.'}));assert.equal(ok(await api(f,'bootstrap',{clientId:f.clientId})).reviews[0].coach_reply,'Please try the current lunch first.');
});

test('identity records remain admin-only and never replace the recovery confirmation',async()=>{
 const f=await fixture();ok(await api(f,'identity-check-save',{clientId:f.clientId,method:'Video call',note:'Confirmed with client',verified:true}));const checks=ok(await api(f,'identity-checks',{clientId:f.clientId})).checks;assert.equal(checks.length,1);assert.equal(checks[0].method,'Video call');assert.equal((await f.api('admin/plans/identity-checks',{clientId:f.clientId})).status,401);
 assert.equal((await api(f,'setup-invitation',{clientId:f.clientId})).status,400);
});

test('last-passkey revocation requires explicit recovery confirmation',async()=>{
 const f=await fixture();f.env.ONBOARDING_DB.sqlite.prepare('INSERT INTO planner_passkeys(id,client_id,public_key,counter,transports,device_type,backed_up,label,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run('key',f.clientId,'key',0,'[]','singleDevice',0,'Phone',f.now);
 const input={clientId:f.clientId,id:'key',identityVerified:true};assert.equal((await api(f,'revoke-passkey',input)).status,409);assert.equal(ok(await api(f,'revoke-passkey',{...input,confirmRecovery:true})).recoveryRequired,true);
 assert.equal(ok(await api(f,'passkeys',{clientId:f.clientId})).passkeys[0].revoked_at,f.now);
});

test('archive requests are authenticated, deduplicated and completed only by their claimed lease',async()=>{
 const f=await fixture(),jobs=createArchiveJobs({now:()=>f.now});const one=ok(await api(f,'archive-request')),two=ok(await api(f,'archive-request'));assert.equal(one.job.id,two.job.id);assert.equal(one.job.state,'queued');
 const claimed=await jobs.claim(f.env);assert.equal(claimed.job.state,'running');assert.equal((await jobs.claim(f.env)).job,null);
 await assert.rejects(jobs.complete(f.env,{id:one.job.id,leaseToken:'x'.repeat(64),passed:true}),error=>error.code==='archive_lease_invalid');
 await jobs.complete(f.env,{id:one.job.id,leaseToken:claimed.leaseToken,passed:true,result:{existing:4,archiveVerified:4}});assert.equal(ok(await api(f,'archive-status')).job.state,'passed');
 assert.equal((await f.api('admin/plans/archive-request')).status,401);
});

test('a queued dashboard job runs real full verification through Mac sync',async()=>{
 const f=await fixture(),submitted=await f.api('submit',f.contract(f.inv.token));assert.equal(submitted.status,201,JSON.stringify(submitted));
 const destination=await mkdtemp(path.join(os.tmpdir(),'workspace-archive-')),request=syncRequest({origin:'https://coaching.example',credential:f.env.ONBOARDING_SYNC_TOKEN,fetcher:(url,input)=>f.service.route(new Request(url,input),f.env)});
 try{
  ok(await api(f,'archive-request'));const result=await syncSubmissions({destination,request});assert.equal(result.failed,0);assert.ok(result.archiveVerified>0);assert.equal(ok(await api(f,'archive-status')).job.state,'passed');
  // A local-only historical archive file is verified too, even without a cloud manifest.
  const catalogue=JSON.parse(await readFile(path.join(destination,'.coaching-archive.json'),'utf8')),entry=Object.values(catalogue.submissions)[0],item=Object.values(entry.files)[0];f.env.ONBOARDING_DB.sqlite.prepare('UPDATE onboarding_submissions SET current=0 WHERE id=?').run(entry.manifest.id);await writeFile(path.join(destination,entry.directory,item.filename),'corrupt');
  ok(await api(f,'archive-request'));const broken=await syncSubmissions({destination,request});assert.ok(broken.failed>0);assert.equal(ok(await api(f,'archive-status')).job.state,'failed');
 }finally{await rm(destination,{recursive:true,force:true});}
});

test('transcription uses verified stored audio, caches results, and refuses unconfigured service',async()=>{
 const f=await fixture(),submissionId=uid(),bytes=new TextEncoder().encode('test audio'),digest=await hashBytes(bytes),file={id:'attachment-voice',key:'audio/voice.wav',name:'voice.wav',mime:'audio/wav',size:bytes.length,sha256:digest};
 // Use the same validation metadata as the sanitizer; an unvalidated attachment is rejected first.
 f.env.ONBOARDING_DB.sqlite.prepare('INSERT INTO onboarding_submissions(id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(submissionId,uid(),f.clientId,'checkin','Client','client@example.com',f.now,'test-manifest',uid(),f.now+1000,uid(),'test-result');
 await f.env.ONBOARDING_FILES.put('test-manifest',JSON.stringify({files:[file]}));await f.env.ONBOARDING_FILES.put(file.key,bytes);
 let calls=0;const transcribe=createCheckinTranscription({now:()=>f.now,fetch:async(url,input)=>{calls++;assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');assert.equal(input.body.get('model'),'gpt-transcribe');return Response.json({text:'My training went well.'});}});
 await assert.rejects(transcribe(f.env,'transcript-generate',{submissionId,attachmentId:file.id},'Coach'),error=>error.code==='attachment_not_available');assert.equal(calls,0);
 Object.assign(file,{sanitized:true,sanitizerVersion:'app-files-1',scanState:'validated'});await f.env.ONBOARDING_FILES.put('test-manifest',JSON.stringify({files:[file]}));
 await assert.rejects(transcribe(f.env,'transcript-generate',{submissionId,attachmentId:file.id},'Coach'),error=>error.code==='transcription_not_configured');f.env.OPENAI_API_KEY='fixture-only';
 const generated=await transcribe(f.env,'transcript-generate',{submissionId,attachmentId:file.id},'Coach');assert.equal((await generated.json()).text,'My training went well.');await transcribe(f.env,'transcript-generate',{submissionId,attachmentId:file.id},'Coach');assert.equal(calls,1);
});
