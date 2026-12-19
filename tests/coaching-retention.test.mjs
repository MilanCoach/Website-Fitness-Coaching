import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,mkdir,symlink,realpath} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {intakeFixture} from './onboarding-fixture.mjs';import {createClientDeletion} from '../server/client-deletion.js';import {createCoachingRetention} from '../server/coaching-retention.js';
import {openArchive} from '../scripts/mac-sync-layout.mjs';import {purgeArchivedCopies} from '../scripts/mac-sync-retention.mjs';

test('30/90-day retention removes expired coaching data while preserving contracts and another client',async()=>{
 const f=intakeFixture();f.options.modernContracts=true;const invited=await f.invite();const submitted=await f.api('submit',f.contract(invited.token,{consents:{accept:true,privacy:true,whatsapp:true,health:true,media:true}}));assert.equal(submitted.status,201,JSON.stringify(submitted));
 const contract=f.env.ONBOARDING_DB.sqlite.prepare("SELECT * FROM onboarding_submissions WHERE kind='contract'").get();await f.api('admin/accept-contract',{id:contract.id,confirm:true},true);
 await f.api('admin/questionnaire',{clientId:contract.client_id},true);const token=f.newestToken(),identity=f.contract(token).identity;
 const q=await f.api('submit',{token,attempt:'a'.repeat(64),identity,accurate:true,attachments:[],answers:{goals:'Improve strength',experience:'1to2',sex:'M',heightCm:180,weightKg:80,discussHealth:true,trainingLocation:['gym'],gym:'My gym',sessions:3,sessionMinutes:60}});assert.equal(q.status,201,JSON.stringify(q));
 const row=f.env.ONBOARDING_DB.sqlite.prepare("SELECT * FROM onboarding_submissions WHERE kind='questionnaire'").get(),manifestKey=row.manifest_key,manifest=JSON.parse(new TextDecoder().decode(f.objects.get(manifestKey))),mediaKey='submissions/'+row.id+'/attachments/photo.jpg';
 f.objects.set(mediaKey,new Uint8Array([1,2,3]));manifest.files.push({id:'attachment-0',key:mediaKey,name:'photo.jpg'});f.objects.set(manifestKey,new TextEncoder().encode(JSON.stringify(manifest)));
 f.objects.set('another-client/keep.txt',new Uint8Array([9]));
 await f.api('admin/client-status',{clientId:contract.client_id,status:'left'},true);const ended=f.now;
 const retention=createCoachingRetention({now:()=>f.now,clientDeletion:createClientDeletion({now:()=>f.now})});
 f.setNow(ended+31*864e5);await retention.cleanup(f.env);assert(!f.objects.has(mediaKey));assert(f.objects.has('submissions/'+row.id+'/record.json'));assert(f.objects.has('submissions/'+contract.id+'/record.json'));
 const tasks=await retention.tasks(f.env);assert.equal(tasks.length,1);assert(tasks[0].local_pending>0);
 f.setNow(ended+91*864e5);await retention.cleanup(f.env);assert(!f.objects.has('submissions/'+row.id+'/record.json'));assert(f.objects.has('submissions/'+contract.id+'/record.json'));assert(f.objects.has('another-client/keep.txt'));
 assert.equal(f.env.ONBOARDING_DB.sqlite.prepare('SELECT id FROM onboarding_submissions WHERE id=?1').get(row.id),undefined);assert(f.env.ONBOARDING_DB.sqlite.prepare('SELECT id FROM onboarding_submissions WHERE id=?1').get(contract.id));
});

test('Mac retention clears every registered old version while preserving contracts, other clients and newer records',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'mg-retention-'));t.after(()=>rm(root,{recursive:true,force:true}));const layout=await openArchive(root),locations={};
 for(const [id,kind,clientId,stamp]of [['old-a','questionnaire','a',1000],['old-b','questionnaire','a',1500],['contract','contract','a',1000],['other','questionnaire','b',1000],['new','questionnaire','a',3000]]){
  const bytes=Buffer.from('%PDF-1.4 '+id),file={id:'document',name:'test.pdf',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},manifest={id,clientId,clientName:clientId,kind,createdAt:stamp,files:[file]},plan=await layout.prepare(manifest,file);locations[id]=path.join(plan.directory,plan.filename);await writeFile(locations[id],bytes);await layout.verify(plan,locations[id]);
 }
 await layout.save();const count=await purgeArchivedCopies(root,{scope:'health',clientId:'a',cutoffAt:2000});assert.equal(count,2);
 for(const id of ['old-a','old-b'])await assert.rejects(readFile(locations[id]),{code:'ENOENT'});
 for(const id of ['contract','other','new'])assert((await readFile(locations[id])).length>0);
 const catalogue=(await openArchive(root)).catalogue;assert(!catalogue.submissions['old-a']);assert(catalogue.submissions.contract);
});

test('archive paths stay relative when the selected root is a filesystem alias',async t=>{
 const temporary=await mkdtemp(path.join(os.tmpdir(),'mg-retention-alias-'));t.after(()=>rm(temporary,{recursive:true,force:true}));
 const actual=path.join(await realpath(temporary),'Actual archive'),alias=path.join(temporary,'Chosen archive');await mkdir(actual);await symlink(actual,alias);
 const bytes=Buffer.from('%PDF-1.4 alias regression'),file={id:'document',name:'test.pdf',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 const manifest={id:'old',clientId:'client',clientName:'Alias client',kind:'questionnaire',createdAt:1000,files:[file]},layout=await openArchive(alias),plan=await layout.prepare(manifest,file),location=path.join(plan.directory,plan.filename);
 await writeFile(location,bytes);await layout.verify(plan,location);await layout.save();
 assert.equal(layout.root,actual);
 const relative=layout.catalogue.submissions.old.directory;assert(!path.isAbsolute(relative));assert(!relative.split(path.sep).includes('..'));
 const reopened=await openArchive(actual),same=await reopened.prepare(manifest,file);assert.equal(path.join(same.directory,same.filename),location);
 assert.equal(await purgeArchivedCopies(alias,{scope:'health',clientId:'client',cutoffAt:2000}),1);
 await assert.rejects(readFile(location),{code:'ENOENT'});
});

test('retention still refuses paths and inner symlinks that lead outside the selected archive',async t=>{
 const temporary=await mkdtemp(path.join(os.tmpdir(),'mg-retention-boundary-'));t.after(()=>rm(temporary,{recursive:true,force:true}));
 const root=path.join(await realpath(temporary),'Archive'),outside=path.join(await realpath(temporary),'Outside');await mkdir(root);await mkdir(outside);
 const bytes=Buffer.from('%PDF-1.4 must be kept'),file={id:'document',name:'test.pdf',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 const manifest={id:'old',clientId:'client',clientName:'Client',kind:'questionnaire',createdAt:1000,files:[file]},layout=await openArchive(root),plan=await layout.prepare(manifest,file);
 const external=path.join(outside,plan.filename);await writeFile(external,bytes);await symlink(outside,path.join(root,'inner-link'));
 for(const [directory,message]of [['../Outside',/leaves the configured folder/],['inner-link',/directory changed/]]){
  layout.catalogue.submissions.old.directory=directory;await layout.save();
  await assert.rejects(purgeArchivedCopies(root,{scope:'health',clientId:'client',cutoffAt:2000}),message);
  assert.deepEqual(await readFile(external),bytes);
 }
});
