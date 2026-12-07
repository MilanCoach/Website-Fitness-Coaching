import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quantity,grams,availableUnits,nutrition,nutrientText,shoppingList,portionMeal,normalisePlan,emptyPlan,referencePercent} from '../assets/planner/model.js';
import {strongImport} from '../assets/planner/strong-import.js';
const food=(id,extra={})=>({id,name:id,source:'test',state:'raw',nutrients:{kcal:100,protein:10,carbs:15,fat:2,fibre:4,calcium:null,...extra}});
const ingredient=(f,q=100,unit='g')=>({id:f.id,food:f,quantity:q,unit,swaps:[]});
test('fractions, decimals and verified food conversions retain exact metric meaning',()=>{
 for(const [input,expected]of [['half',.5],['1/2',.5],['1 1/2',1.5],['1½',1.5],['0,5',.5]])assert.equal(quantity(input),expected);
 assert.throws(()=>quantity('1/0'));assert.throws(()=>quantity('-2'));assert.equal(grams(ingredient(food('a'),1,'lb')),453.59237);
 const milk={...food('milk'),volumeStandard:'metric-240',conversions:{gPerML:1.03}};assert.ok(availableUnits(milk).includes('cup'));assert.ok(Math.abs(grams(ingredient(milk,.5,'cup'))-123.6)<1e-10);assert.throws(()=>grams(ingredient(food('banana'),.5,'piece')));
});
test('unknown and below-quantification nutrients never silently become zero or a complete total',()=>{
 const meals=[{ingredients:[ingredient(food('a')),ingredient(food('b',{calcium:100,iron:{qualifier:'lt',value:.2}}))]}],totals=nutrition(meals);
 assert.equal(totals.calcium.value,100);assert.equal(totals.calcium.partial,true);assert.match(nutrientText(totals.calcium),/partial/);assert.equal(totals.iron.value,null);assert.equal(totals.iron.bounded,1);assert.equal(referencePercent(totals.calcium,{value:800,source:'Configured reference'}),null);
 assert.equal(referencePercent({value:400,partial:false},{value:800,source:'Configured reference'}),50);assert.equal(nutrition([{ingredients:[ingredient(food('a'))]}]).calcium.value,null);
});
test('approved swaps use their specified quantities for nutrition and shopping, recipes remain independent',()=>{
 const original=ingredient(food('rice'),100);original.swaps=[{...ingredient(food('potato',{kcal:50}),240),id:'potato-swap'}];original.selectedSwap='potato-swap';const meal={id:'meal',name:'Dinner',ingredients:[original],servings:4};assert.equal(nutrition([meal]).kcal.value,120);assert.equal(shoppingList([{meals:[meal]},{meals:[meal]}])[0].grams,480);
 const portion=portionMeal(meal,.5);assert.equal(portion.ingredients[0].swaps[0].quantity,30);assert.equal(meal.ingredients[0].swaps[0].quantity,240);
});
test('plan validation rejects unsafe links and unverified portions and leaves optional training effort empty',()=>{
 const plan=emptyPlan('training');plan.routines=[{name:'Push',strongUrl:'https://link.strong.app/example',exercises:[{name:'Bench Press',instructions:{en:'Control the descent'}}]}];const result=normalisePlan(plan);assert.equal(result.routines[0].exercises[0].rest,'');assert.equal(result.routines[0].exercises[0].effort,'');plan.routines[0].strongUrl='javascript:alert(1)';assert.throws(()=>normalisePlan(plan));
});
test('German Strong headers import through review, require units, filter dates and detect duplicates and conflicts',()=>{
 const csv='Datum,Workout-Name,Dauer,Name der Übung,Reihenfolge festlegen,Gewicht,Wiederh.,Entfernung,Sekunden,RPE\n2026-12-01 20:00:00,"Push, A",1h,Chest Press,1,100,8,0,0,8\n2026-11-01 20:00:00,Push,1h,Chest Press,1,80,10,0,0,\n';assert.throws(()=>strongImport(csv),/kg or lb/);
 const result=strongImport(csv,{weightUnit:'lb',start:'2026-12-01',end:'2026-12-07'});assert.equal(result.sets.length,1);assert.equal(result.outsidePeriod,1);assert.equal(result.sets[0].weightKg,45.359237);const again=strongImport(csv,{weightUnit:'lb',start:'2026-12-01',end:'2026-12-07',existing:result.sets});assert.equal(again.duplicates,1);assert.equal(again.sets.length,0);const changed=strongImport(csv.replace(',100,8,',',110,8,'),{weightUnit:'lb',start:'2026-12-01',end:'2026-12-07',existing:result.sets});assert.equal(changed.conflicts.length,1);
});
test('the bundled Ciqual catalogue contains official bilingual foods with distinct states and unknown values',()=>{const catalogue=JSON.parse(readFileSync(new URL('../assets/planner/ciqual-2025.json',import.meta.url)));assert.equal(catalogue.foods.length,3484);assert.ok(catalogue.foods.every(f=>f.names.en&&f.names.fr));const carrot=catalogue.foods.find(f=>f.names.en==='Carrot, raw');assert.equal(carrot.state,'raw');assert.equal(carrot.category,'vegetable');assert.ok(catalogue.foods.some(f=>f.nutrients.vitaminD===null));assert.ok(catalogue.foods.some(f=>f.nutrients.iron?.qualifier==='lt'));});

test('repeated exercise blocks with reset set numbers are distinct while repeat imports deduplicate all sets',()=>{const text='Date,Workout Name,Exercise Name,Set Order,Weight,Reps\n2026-12-01 10:00:00,Legs,Single Leg Extension,1,60,8\n2026-12-01 10:00:00,Legs,Leg Curl,1,40,8\n2026-12-01 10:00:00,Legs,Single Leg Extension,1,55,7\n';const first=strongImport(text,{weightUnit:'kg'});assert.equal(first.sets.length,3);assert.equal(first.conflicts.length,0);assert.equal(first.sets[2].exerciseOccurrence,2);const again=strongImport(text,{weightUnit:'kg',existing:first.sets});assert.equal(again.duplicates,3);assert.equal(again.sets.length,0);});
