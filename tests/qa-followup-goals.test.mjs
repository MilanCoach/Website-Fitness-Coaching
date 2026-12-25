import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan,normalisePlan,clone} from '../assets/planner/model.js';
import {upgradeDay,goalsFor,dayTotals} from '../assets/planner/nutrition/core.js';

test('the coach target remains the daily goal with multiple meal templates',()=>{
 const meal={id:'breakfast',name:'Breakfast',ingredients:[{id:'oats',food:{id:'oats',name:'Oats',nutrients:{kcal:370,protein:13,carbs:60,fat:7}},quantity:150,unit:'g'}]};
 const plan=normalisePlan({...emptyPlan(),targets:{kcal:2000,protein:150,carbs:200,fat:60,fibre:30},dayTemplates:[{id:'training',name:'Training day',meals:[meal]},{id:'rest',name:'Rest day',meals:[{...clone(meal),id:'rest-breakfast'}]}],defaultTemplateId:'training'});
 const baseline={id:'coach-v2',plan},before=clone(baseline),day=upgradeDay({date:'2026-12-25',targets:clone(plan.targets),meals:[],revision:0},baseline);
 assert.equal(dayTotals(day).kcal.value,555);
 day.meals[0].ingredients[0].quantity=100;
 day.meals[0].ingredients[0].food.nutrients.kcal=766;
 assert.equal(dayTotals(day).kcal.value,766);
 assert.equal(goalsFor(day).kcal,2000);
 assert.equal(goalsFor(day).kcal-dayTotals(day).kcal.value,1234);
 day.source.templateId='rest';
 assert.equal(goalsFor(day).kcal,2000);
 assert.equal(goalsFor(day).protein,150);
 assert.deepEqual(baseline,before,'reading goals must not change the issued plan');
});

test('dated targets and explicit zero survive without substituting a later plan',()=>{
 const day={targets:{kcal:2000,protein:0},baseline:{plan:{mode:'targets',targets:{kcal:2500,protein:180}}}};
 assert.equal(goalsFor(day).kcal,2000);
 assert.equal(goalsFor(day).protein,0);
 assert.equal(goalsFor({targets:{},baseline:null}).kcal,null);
});
