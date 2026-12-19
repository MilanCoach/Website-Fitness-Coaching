import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createOnboarding} from '../server/onboarding.js';
import {createAdminWorkspace} from '../server/admin-workspace.js';

test('retired transcript endpoints return not found without external requests, even with an API key',async()=>{
 const f=intakeFixture(),requests=[];
 f.env.OPENAI_API_KEY='fixture-only';
 f.env.CHECKIN_TRANSCRIPTION_MODEL='fixture-only';
 const service=createOnboarding({now:()=>f.now,fetch:async(...args)=>{requests.push(args);throw new Error('Unexpected external request');}});
 for(const action of ['transcript-list','transcript-generate']){
  const response=await service.route(f.request('admin/checkins/'+action,{submissionId:'old-checkin',attachmentId:'attachment-voice'},true),f.env);
  assert.equal(response.status,404);
  assert.deepEqual(await response.json(),{code:'not_found'});
 }
 assert.deepEqual(requests,[]);
});

test('fresh databases have no transcription tables and workspace cleanup succeeds',async()=>{
 const f=intakeFixture();
 assert.deepEqual(f.env.ONBOARDING_DB.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'checkin_transcri%'").all(),[]);
 await createAdminWorkspace({now:()=>f.now}).cleanup(f.env);
});

test('upgrade migration removes stored transcripts and leases while retaining check-ins and audio',async()=>{
 const f=intakeFixture(),{invite}=await f.invite(),db=f.env.ONBOARDING_DB.sqlite;
 const historical=await readFile(new URL('../migrations/onboarding/0022_workspace_operations.sql',import.meta.url),'utf8');
 db.exec(historical.slice(historical.indexOf('CREATE TABLE checkin_transcripts')));
 db.prepare('INSERT INTO onboarding_submissions(id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run('checkin',invite.id,invite.clientId,'checkin','Client','client@example.com',f.now,'manifest','receipt',f.now+1000,'request','result');
 db.prepare('INSERT INTO checkin_transcripts(submission_id,attachment_id,digest,text,model,created_at,created_by) VALUES(?,?,?,?,?,?,?)').run('checkin','attachment-voice','digest','Previously generated text','old-model',f.now,'Coach');
 db.prepare('INSERT INTO checkin_transcription_leases(job_key,token,expires_at) VALUES(?,?,?)').run('job','token',f.now+60000);
 const audio=new Uint8Array([1,2,3]);
 await f.env.ONBOARDING_FILES.put('audio/voice.wav',audio);
 const migration=await readFile(new URL('../migrations/onboarding/0031_remove_transcription.sql',import.meta.url),'utf8');
 db.exec(migration);
 assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'checkin_transcri%'").all(),[]);
 assert.equal(db.prepare("SELECT kind FROM onboarding_submissions WHERE id='checkin'").get().kind,'checkin');
 assert.deepEqual(f.objects.get('audio/voice.wav'),audio);
 db.exec(migration);
 await createAdminWorkspace({now:()=>f.now}).cleanup(f.env);
});
