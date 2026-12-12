import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOGUE,exerciseMetadata,searchExercises} from '../assets/training/catalogue.js';
import {columns,template,exerciseDefinition,startWorkout,normaliseSession,id} from '../assets/training/model.js';
import {compactSeconds,durationText,restRemaining} from '../assets/training/rest.js';
import {homeSchedule,cardioMinutes,normaliseHomeEntry,localDay,cardioPrescription} from '../assets/planner/home-model.js';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan} from '../assets/planner/model.js';
const find=name=>CATALOGUE.find(row=>row.name===name);
test('muscle filters include significant movers and categories remain independent of weight modes',()=>{
 assert.deepEqual(find('Deadlift').muscleGroups,['glutes','hamstrings']);assert.deepEqual(find('Chest press (machine)').muscleGroups,['chest','triceps']);assert.deepEqual(find('Chest fly (machine)').muscleGroups,['chest']);
 assert.ok(searchExercises([],'',{muscleGroup:'hamstrings'}).some(row=>row.name==='Deadlift'));assert.ok(!searchExercises([],'',{muscleGroup:'triceps'}).some(row=>row.name==='Chest fly (machine)'));
 assert.ok(searchExercises([],'',{category:'bodyweight'}).every(row=>row.category==='bodyweight'));
 const weighted=exerciseDefinition({id:'mine',name:'Weighted push-up',type:'weighted',category:'bodyweight',muscleGroups:['chest','triceps','chest']});assert.equal(weighted.type,'weighted');assert.equal(weighted.category,'bodyweight');assert.deepEqual(weighted.muscleGroups,['chest','triceps']);assert.throws(()=>exerciseDefinition({...weighted,category:'invalid'}));
 assert.deepEqual(columns('bodyweight'),['reps']);assert.deepEqual(columns('weighted'),['weightKg','reps']);assert.deepEqual(exerciseMetadata({name:'Deadlift'}).muscleGroups,['glutes','hamstrings']);
});
test('compact timers format elapsed hours and only explicit end timestamps count down',()=>{
 assert.equal(compactSeconds('100'),60);assert.equal(compactSeconds('130'),90);assert.equal(compactSeconds('1:30'),90);assert.equal(compactSeconds('90'),90);assert.throws(()=>compactSeconds('oops'));
 assert.equal(durationText(90), '1:30');assert.equal(durationText(3601),'1:00:01');assert.equal(durationText(-5),'0:00');assert.equal(restRemaining(null,0),0);assert.equal(restRemaining({endAt:10000},1000),9);assert.equal(restRemaining({paused:true,remaining:45},100000),45);
});
test('legacy template snapshots retain their fields and new bodyweight metadata survives logging',()=>{
 const old=template({id:'old',name:'Push',exercises:[{id:'bench',name:'Chest press (machine)',type:'weighted',setRows:[{id:'s',reps:8,weightKg:40}]}]});assert.equal(Object.hasOwn(old,'cardio'),false);assert.equal(Object.hasOwn(old.exercises[0],'category'),false);assert.equal(Object.hasOwn(old.exercises[0],'muscleGroups'),false);
 const source={kind:'personal',id:'push',template:template({name:'Push',exercises:[{...find('Push-up'),setRows:[{id:'s',reps:12}]}],cardio:{minutes:20,activity:'Walking'}})},workout=startWorkout(source,[],Date.now());workout.timer={exerciseId:workout.exercises[0].id,setId:'s',durationSeconds:90,endAt:Date.now()+90000,remaining:null,paused:false};const saved=normaliseSession(workout);assert.equal(saved.exercises[0].type,'bodyweight');assert.equal(saved.exercises[0].category,'bodyweight');assert.deepEqual(saved.exercises[0].muscleGroups,['chest','triceps']);assert.equal(saved.timer.setId,'s');assert.equal(saved.cardio.minutes,20);
});
test('cardio totals combine manual logs and completed workout seconds without unconfirmed sets',()=>{
 const now=new Date(2026,11,12),date=localDay(now),manual=normaliseHomeEntry('cardio',{recordedAt:now.getTime(),date,minutes:20,sessionId:'session',templateId:'push'},now.getTime());assert.equal(manual.sessionId,'session');assert.equal(homeSchedule().cardio.weeklyMinutes,null);
 assert.equal(cardioMinutes({cardioLogs:[manual],sessions:[{date,status:'complete',exercises:[{type:'time',category:'cardio',setRows:[{completed:true,seconds:600},{completed:false,seconds:999}]}]}]},now),30);
});
test('server round trips prescriptions and custom mode edits without rewriting existing sessions',async()=>{
 const f=intakeFixture();f.env.ONBOARDING_DB.sqlite.exec("INSERT INTO coaching_clients(id,name,email,status,created_at,updated_at) VALUES ('client-a','Alex','alex@example.com','active',1,1)");const service=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF test')}),save=(kind,value,extra={})=>service.training.save(f.env,'client-a',{kind,id:value.id,value,revision:value.revision||0,operationId:id(),...extra},'client:client-a');
 const definition=await save('exercise',{id:'custom',name:'Push-up variation',type:'weighted',category:'bodyweight',muscleGroups:['chest','triceps']}),session=startWorkout(null,[],f.now);session.exercises=template({exercises:[{...definition,setRows:[{weightKg:10,reps:8}]}]}).exercises;const original=await save('session',session);await save('exercise',{...definition,type:'bodyweight'});assert.equal((await service.training.item(f.env,'client-a','session',original.id)).exercises[0].type,'weighted');
 const plan=emptyPlan('training');plan.routines=[template({id:'push',name:'Push',cardio:{minutes:20,bpmMin:120,bpmMax:135,activity:'Walking'},exercises:[]})];await service.store.publish(f.env,{clientId:'client-a',plan,requestId:id()},'Coach','https://example.com');assert.equal((await service.training.state(f.env,'client-a')).coachTemplates[0].template.cardio.minutes,20);
 const personal=await save('template',template({name:'Archive me'}));await save('template',personal,{deleted:true});const state=await service.training.state(f.env,'client-a');assert.ok(state.archivedTemplates.some(row=>row.id===personal.id));assert.equal(state.templates.length,0);
});

test('scheduled cardio prescriptions derive a weekly total while explicit targets take priority',()=>{
 const state={coachTemplates:[{id:'push',template:{cardio:{minutes:20,bpmMin:120,bpmMax:135,activity:'Walking'}}}]},scheduled={workouts:[{templateId:'push',weekdays:[1,3,5]}]};assert.equal(cardioPrescription(homeSchedule(scheduled),state).weeklyMinutes,60);assert.equal(cardioPrescription(homeSchedule({workouts:[],cardio:{}}),state).weeklyMinutes,null);assert.equal(cardioPrescription(homeSchedule({...scheduled,cardio:{weeklyMinutes:150}}),state).weeklyMinutes,150);assert.equal(cardioPrescription(homeSchedule(scheduled),state).activity,'Walking');
});
