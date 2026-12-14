import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {syncSubmissions,syncRequest} from '../scripts/mac-sync-engine.mjs';
import {docxBytes} from './fixtures/docx.mjs';
import {DOCX_MIME} from '../assets/planner/nutrition/upload-policy.js';
import {intakeFixture} from './onboarding-fixture.mjs';
import {random,hash} from '../server/onboarding-core.js';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {permanentQuestions,graphRange,trainingSeries,nutritionSeries,completion} from '../assets/check-in/model.js';
import {dueCheckin} from '../assets/check-in/schedule.js';

const scores=()=>Object.fromEntries(permanentQuestions().map(q=>[q.id,4]));
async function fixture(){const f=intakeFixture(),inv=await f.invite();assert.equal((await f.api('submit',f.contract(inv.token))).status,201);const clientId=inv.invite.clientId,planner=createCoachingPlanner({now:()=>f.now,mail:{enqueue:async()=>{}}});return {...f,clientId,planner};}
async function send(f,end='2026-12-04'){const sent=await f.api('admin/checkins/send',{clientId:f.clientId,periodEnd:end,periodDays:7},true);assert.equal(sent.status,201,JSON.stringify(sent));return {id:sent.body.id,token:f.newestToken()};}
test('default six ratings, selective temporary questions, once-only removal notices and current-only restoration',async()=>{
 const f=await fixture();assert.equal((await f.api('admin/checkins/questions',{clientId:f.clientId,temporary:{taste:{count:1}}},true)).status,200);
 const a=await send(f),view=await f.api('view',{token:a.token});assert.equal(view.body.configuration.questions.length,7);assert.equal(view.body.configuration.questions.some(q=>q.id==='ease'),false);
 const b=await send(f,'2026-12-05'),next=await f.api('view',{token:b.token});assert.equal(next.body.configuration.questions.length,6);assert.deepEqual(next.body.configuration.removed.map(q=>q.id),['taste']);
 assert.deepEqual(completion(next.body.configuration,{scores:scores(),restored:['taste']}),{answered:6,total:7,percent:6/7*100});
 const c=await send(f,'2026-12-06'),third=await f.api('view',{token:c.token});assert.deepEqual(third.body.configuration.removed,[]);
 assert.equal((await f.api('submit',{token:b.token,attempt:random(),accurate:true,checkin:{scores:scores(),restored:['taste']},attachments:[]})).body.code,'checkin_incomplete');
 assert.equal((await f.api('submit',{token:b.token,attempt:random(),accurate:true,checkin:{scores:{...scores(),taste:5},restored:['taste']},attachments:[]})).status,201);
 const rules=await f.api('admin/checkins/question-settings',{clientId:f.clientId},true);assert.equal(rules.body.temporary.taste.count,1);
});
test('draft ownership and optimistic writes, complete submission snapshots, idempotent recovery and private review separation',async()=>{
 const f=await fixture(),a=await send(f),draft={scores:scores(),sectionNotes:{overall:{text:'A useful note',voices:[],files:[]}},ui:{days:true},restored:[]};
 const saved=await f.api('checkin-draft-save',{token:a.token,draft,revision:0});assert.equal(saved.status,200);assert.equal((await f.api('checkin-draft-save',{token:a.token,draft,revision:0})).body.code,'planner_conflict');assert.equal((await f.api('view',{token:a.token})).body.draft.ui.days,true);
 await f.planner.training.save(f.env,f.clientId,{kind:'weight',id:'w1',operationId:random(),revision:0,value:{date:'2026-12-03',recordedAt:Date.parse('2026-12-03T08:00Z'),valueKg:80}},'client:'+f.clientId);
 const attempt=random(),sent=await f.api('submit',{token:a.token,attempt,accurate:true,checkin:draft,attachments:[]});assert.equal(sent.status,201,JSON.stringify(sent));assert.equal((await f.api('recover',{token:a.token,attempt})).status,200);
 const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_checkins').first();assert.equal(row.average_kg,80);
 const first=await f.planner.checkinService.submission(f.env,f.clientId,row.submission_id);assert.equal(first.checkin.sectionNotes.overall.text,'A useful note');assert.equal(first.checkin.configuration.questions.length,6);
 await f.planner.training.save(f.env,f.clientId,{kind:'weight',id:'w1',operationId:random(),revision:1,value:{date:'2026-12-03',recordedAt:Date.parse('2026-12-03T08:00Z'),valueKg:90}},'client:'+f.clientId);
 assert.equal((await f.planner.checkinService.submission(f.env,f.clientId,row.submission_id)).checkin.automaticSnapshot.weights[0].valueKg,80);
 await f.api('admin/checkins/review',{id:row.submission_id,notes:'Private coaching note',feedback:'Well done this week.'},true);const client=await f.planner.checkinService.submission(f.env,f.clientId,row.submission_id);assert.equal(client.feedback,'Well done this week.');assert.equal(JSON.stringify(client).includes('Private coaching note'),false);assert.equal((await f.planner.checkinService.list(f.env,f.clientId)).previous[0].status,'feedback');
 await assert.rejects(()=>f.planner.checkinService.submission(f.env,'another-client',row.submission_id));
});
test('check-in uploads share local validation but cannot be used in nutrition requests or another check-in',async()=>{
 const f=await fixture(),a=await send(f);let scanned=0;f.env.NUTRITION_SCANNER={fetch:async(url,input)=>{scanned++;throw new Error('The removed scanner must not be called');}};
 const upload=await f.api('checkin-upload',{token:a.token,name:'notes.txt',mime:'text/plain',kind:'file',data:btoa('A private text attachment.'),retainedIds:[]});assert.equal(upload.status,201,JSON.stringify(upload));assert.equal(scanned,0);
 const attachment=upload.body,b=await send(f,'2026-12-05');assert.equal((await f.api('checkin-media',{token:b.token,id:attachment.id})).status,404);
 const attempt=random(),body={scores:scores(),sectionNotes:{training:{text:'',voices:[],files:[{id:attachment.id,name:'My notes',description:'Session context'}]}}};
 assert.equal((await f.api('submit',{token:b.token,attempt:random(),accurate:true,checkin:body,attachments:[]})).body.code,'attachment_scan_required');
 const accepted=await f.api('submit',{token:a.token,attempt,accurate:true,checkin:body,attachments:[]});assert.equal(accepted.status,201,JSON.stringify(accepted));
 const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_checkins').first();
 const detail=await f.api('admin/checkins/detail',{id:row.submission_id},true);assert.equal(detail.body.files.find(row=>row.id.startsWith('attachment-')).scanState,'validated');
});
test('training compares matched first working sets rather than volume or exercise mix, and bodyweight needs a same-day record',()=>{
 const period={start:'2026-12-07',end:'2026-12-13'},range=graphRange(period),session=(date,weight,reps=10,extras=[])=>({id:date,date,status:'complete',exercises:[{exerciseId:'press',type:'weighted',muscleGroups:['chest'],setRows:[{type:'warmup',completed:true,weightKg:1,reps:5},{id:date,type:'normal',completed:true,weightKg:weight,reps},{type:'normal',completed:true,weightKg:999,reps:20}]},...extras]});
 const records={training:{sessions:[session('2026-12-01',100),session('2026-12-08',110)]},weights:[]},series=trainingSeries(records,range);assert.ok(Math.abs(series.difference-10)<.0001);assert.equal(series.comparable,1);assert.ok(Math.abs(trainingSeries(records,range,'chest').difference-10)<.0001);assert.equal(trainingSeries(records,range,'back').difference,null);
 assert.equal(trainingSeries({training:{sessions:[session('2026-12-08',110)]}},range).difference,null);
 const bw=date=>({id:date,date,status:'complete',exercises:[{exerciseId:'pullup',type:'bodyweight',setRows:[{type:'normal',completed:true,reps:10,weightKg:10}]}]});assert.equal(trainingSeries({training:{sessions:[bw('2026-12-01'),bw('2026-12-08')]}},range).difference,null);
});
test('nutrition averages ignore missing and unconfirmed days, ranges anchor to the report, and recurrence respects client time zones',()=>{
 const period={start:'2026-12-07',end:'2026-12-13'},range=graphRange(period);assert.deepEqual(range.plot,{start:'2026-11-30',end:'2026-12-13'});
 const series=nutritionSeries({weights:[{date:'2026-12-01',valueKg:80},{date:'2026-12-08',valueKg:79},{date:'2026-12-09',valueKg:null}]},'bodyweight',range);assert.equal(series.difference,-1);assert.equal(series.points.length,2);
 const custom=graphRange(period,{start:'2026-12-04',end:'2026-12-06'});assert.deepEqual(custom.previous,{start:'2026-12-01',end:'2026-12-03'});
 const due=dueCheckin({nextDate:'2026-12-01',time:'09:00',days:7,timeZone:'Pacific/Auckland',catchUp:true},Date.parse('2026-12-14T20:01Z'));assert.equal(due.date,'2026-12-01');assert.equal(due.nextDate,'2026-12-08');
});

test('overdue periods remain available through scoped app access after the private invitation expires',async()=>{
 const f=await fixture(),a=await send(f);f.setNow(Date.parse('2026-12-20T12:00Z'));
 assert.equal((await f.api('view',{token:a.token})).status,410);
 const token='c1e7c1e7c1e7c1e7'+random().slice(0,48);
 await f.env.ONBOARDING_DB.prepare('INSERT INTO planner_checkin_access(token_hash,invite_id,client_id,expires_at) VALUES(?1,?2,?3,?4)').bind(await hash(token),a.id,f.clientId,Date.parse('2026-12-21T12:00Z')).run();
 const view=await f.api('view',{token});assert.equal(view.status,200);assert.equal(view.body.snapshot.checkinWeek.end,'2026-12-04');
 const result=await f.api('submit',{token,attempt:random(),accurate:true,checkin:{scores:scores()},attachments:[]});assert.equal(result.status,201,JSON.stringify(result));
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT week_end FROM coaching_checkins').first()).week_end,'2026-12-04');
});

test('a DOCX check-in attachment remains downloadable and syncs to its proper file format',async()=>{
 const f=await fixture(),invite=await send(f),upload=await f.api('checkin-upload',{token:invite.token,name:'training.docx',mime:DOCX_MIME,kind:'file',data:Buffer.from(docxBytes()).toString('base64'),retainedIds:[]});assert.equal(upload.status,201,JSON.stringify(upload));
 const result=await f.api('submit',{token:invite.token,attempt:random(),accurate:true,checkin:{scores:scores(),sectionNotes:{training:{text:'',voices:[],files:[{id:upload.body.id,name:'Training notes'}]}}},attachments:[]});assert.equal(result.status,201,JSON.stringify(result));
 const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_checkins').first(),detail=await f.api('admin/checkins/detail',{id:row.submission_id},true),file=detail.body.files.find(file=>file.id.startsWith('attachment-'));
 assert.equal(file.mime,DOCX_MIME);assert.equal(file.scanState,'validated');assert.equal(file.sanitizerVersion,'app-files-1');
 const download=await f.service.route(f.request('admin/file',{id:row.submission_id,file:file.id},true),f.env);assert.equal(download.status,200);assert.match(download.headers.get('Content-Disposition'),/training\.docx/);
 const root=await mkdtemp(path.join(os.tmpdir(),'coaching-docx-'));try{
  const request=syncRequest({origin:'https://coaching.example',credential:f.env.ONBOARDING_SYNC_TOKEN,fetcher:(url,input)=>f.service.route(new Request(url,input),f.env)}),synced=await syncSubmissions({destination:root,request});assert.equal(synced.failed,0,JSON.stringify(synced));assert.equal(synced.blocked,0);assert.equal(synced.byKind.checkin,1);
  const saved=await readFile(path.join(root,'Client Example','Check-ins','05-12-2026','training-05-12-2026.docx'));assert.equal(saved.length,file.size);
 }finally{await rm(root,{recursive:true,force:true});}
});
